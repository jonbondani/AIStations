import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/server.js';
const A = globalThis.AIS, K = 'clave-de-edicion-123', R = 'clave-de-consulta-123';
const plan = async (org = 'Talleres Ejemplo') => { const p = A.newProject({ gov: A.parseGov(await readFile(new URL('../ejemplo/gobernanza-ejemplo.json', import.meta.url), 'utf8')), answers: { months: 6, org } }); return p; };
async function up(opt = {}) { const dir = await mkdtemp(join(tmpdir(), 'ais-')), s = createApp({ dataDir: dir, ...opt }); await new Promise((r) => s.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${s.address().port}`; return { dir, base, port: s.address().port, stop: () => new Promise((r) => { s.closeAllConnections(); s.close(r); }), f: (p, o = {}) => fetch(base + p, { ...o, headers: { ...(o.key ? { Authorization: `Bearer ${o.key}` } : {}), 'Content-Type': 'application/json', ...o.headers }, body: o.body === undefined ? undefined : typeof o.body === 'string' ? o.body : JSON.stringify(o.body) }) }; }
const rpc = (s, method, params, key, id = 1) => s.f('/mcp', { method: 'POST', key, body: { jsonrpc: '2.0', id, method, params } }).then((r) => r.json());

test('guarda, detecta conflictos y borra', async () => {
  const s = await up(), p = await plan();
  let r = await s.f(`/api/projects/${p.id}`, { method: 'PUT', body: { base: 0, doc: p } }); assert.equal(r.status, 200); const a = await r.json(); assert.equal(a.rev, 1);
  a.org = 'Uno'; r = await s.f(`/api/projects/${p.id}`, { method: 'PUT', body: { base: 1, doc: a } }); assert.equal((await r.json()).rev, 2);
  r = await s.f(`/api/projects/${p.id}`, { method: 'PUT', body: { base: 1, doc: { ...a, org: 'Dos' } } }); assert.equal(r.status, 409); assert.equal((await r.json()).current.org, 'Uno');
  assert.equal((await (await s.f('/api/projects')).json()).length, 1); assert.deepEqual((await readdir(s.dir)), [`${p.id}.json`]);
  assert.equal((await s.f(`/api/projects/${p.id}`, { method: 'DELETE' })).status, 200); assert.equal((await s.f(`/api/projects/${p.id}`)).status, 404); await s.stop();
});
test('rechaza rutas, contenidos y orígenes no válidos', async () => {
  const s = await up();
  for (const x of ['/../package.json', '/server/server.js', '/data/x.json', '/api/projects/..%2f..%2fpackage', '/api/projects/A%20B']) assert.ok([400, 404].includes((await s.f(x)).status), x);
  assert.equal((await s.f('/api/projects/x', { method: 'PUT', body: '{' })).status, 400); assert.equal((await s.f('/api/projects/x', { method: 'PUT', body: { doc: { a: 1 } } })).status, 400);
  assert.equal((await s.f('/api/ping', { headers: { Origin: 'https://malo.example' } })).status, 403);
  const st = await new Promise((ok) => request({ port: s.port, host: '127.0.0.1', path: '/api/ping', headers: { Host: 'malo.example' } }, (r) => { r.resume(); ok(r.statusCode); }).end()); assert.equal(st, 421); await s.stop();
});
test('la clave de consulta no puede editar ni leer el documento completo', async () => {
  const s = await up({ token: K, readToken: R }), p = await plan(); const url = `/api/projects/${p.id}`;
  assert.equal((await s.f(url, { method: 'PUT', key: K, body: { base: 0, doc: p } })).status, 200);
  for (const [key, st] of [[undefined, 401], ['mala', 401], [R, 403]]) { assert.equal((await s.f(url, { key })).status, st); assert.equal((await s.f(url, { method: 'PUT', key, body: { base: 1, doc: p } })).status, st); assert.equal((await s.f(url, { method: 'DELETE', key })).status, st); }
  assert.equal((await s.f('/mcp', { method: 'POST', body: {} })).status, 401);
  const r = await rpc(s, 'tools/call', { name: 'estado_adopcion', arguments: {} }, R); assert.match(r.result.content[0].text, /Talleres Ejemplo/); await s.stop();
});
test('conector MCP completo por HTTP', async () => {
  const s = await up(), p = await plan();
  let r = await rpc(s, 'tools/call', { name: 'estado_adopcion', arguments: {} }); assert.equal(r.result.isError, true); assert.match(r.result.content[0].text, /ningún plano/);
  await s.f(`/api/projects/${p.id}`, { method: 'PUT', body: { base: 0, doc: p } });
  r = await rpc(s, 'initialize', { protocolVersion: '2025-03-26' }); assert.equal(r.result.protocolVersion, '2025-03-26'); r = await rpc(s, 'initialize', { protocolVersion: '1999' }); assert.equal(r.result.protocolVersion, '2025-06-18');
  assert.equal((await s.f('/mcp', { method: 'POST', body: { jsonrpc: '2.0', method: 'notifications/initialized' } })).status, 202); assert.equal((await s.f('/mcp')).status, 405);
  r = await rpc(s, 'tools/list'); assert.ok(r.result.tools.length === 7 && r.result.tools.every((t) => t.annotations.readOnlyHint));
  for (const t of r.result.tools) { const x = await rpc(s, 'tools/call', { name: t.name, arguments: t.name === 'ver_parada' ? { parada: 2 } : {} }); assert.equal(x.result.isError, false, t.name + JSON.stringify(x)); }
  assert.equal((await rpc(s, 'tools/call', { name: 'nada' })).error.code, -32602); assert.equal((await rpc(s, 'otro')).error.code, -32601); assert.equal((await (await s.f('/mcp', { method: 'POST', body: '{' })).json()).error.code, -32700); assert.equal((await (await s.f('/mcp', { method: 'POST', body: [] })).json()).error.code, -32600); await s.stop();
});
test('consulta por API y OpenAPI', async () => {
  const s = await up(), p = await plan(); await s.f(`/api/projects/${p.id}`, { method: 'PUT', body: { base: 0, doc: p } });
  const o = await (await s.f('/openapi.json')).json(); assert.equal(Object.keys(o.paths).length, 7); assert.equal(o.servers[0].url, s.base);
  const r = await (await s.f('/api/consulta/listar_paradas?linea=datos&estado=abiertas')).json(); assert.ok(r.datos.paradas.length && r.datos.paradas.every((x) => x.linea === 'Datos')); assert.equal((await (await s.f('/api/consulta/siguientes_pasos?cuantos=2')).json()).datos.pasos.length, 2); assert.equal((await s.f('/api/consulta/ver_parada')).status, 400); await s.stop();
});
test('conector por entrada estándar con un plano descargado', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ais-')), file = join(dir, 'p.json'); await writeFile(file, JSON.stringify(await plan('Desde archivo')));
  const c = spawn(process.execPath, [fileURLToPath(new URL('../server/mcp-stdio.js', import.meta.url))], { env: { ...process.env, AISTATIONS_FILE: file } }); let out = ''; c.stdout.on('data', (d) => (out += d));
  c.stdin.end(['{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}', '{"jsonrpc":"2.0","method":"notifications/initialized"}', '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"estado_adopcion","arguments":{}}}', 'basura'].join('\n') + '\n');
  await new Promise((r) => c.on('close', r)); const l = out.trim().split('\n').map((x) => JSON.parse(x)); assert.deepEqual(l.map((x) => x.id), [1, 2, null]); assert.match(l[1].result.content[0].text, /Desde archivo/);
});
test('no arranca abierto a la red sin clave', async () => {
  const c = spawn(process.execPath, [fileURLToPath(new URL('../server/server.js', import.meta.url))], { env: { ...process.env, HOST: '0.0.0.0', PORT: '0', AISTATIONS_TOKEN: '' } }); let e = ''; c.stderr.on('data', (d) => (e += d)); assert.equal(await new Promise((r) => c.on('close', r)), 1); assert.match(e, /AISTATIONS_TOKEN/);
});
test('sirve el generador de gobernanza solo si está y sin salir de su carpeta', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'gov-')); await writeFile(join(dir, 'index.html'), '<h1>Gobernanza</h1>'); await writeFile(join(dir, 'secreto.txt'), 'x');
  const s = await up({ govDir: dir }), n = await up({ govDir: join(dir, 'nada') });
  assert.equal((await (await s.f('/api/ping')).json()).gobernanza, true); assert.equal((await (await n.f('/api/ping')).json()).gobernanza, false);
  assert.match(await (await s.f('/gobernanza')).text(), /Gobernanza/); assert.equal((await n.f('/gobernanza/')).status, 404);
  for (const x of ['/gobernanza/secreto.txt', '/gobernanza/..%2fpackage.json', '/gobernanza/fonts/..%2f..%2fsecreto.ttf', '/gobernanza/fonts/no.ttf']) assert.equal((await s.f(x)).status, 404, x);
  await s.stop(); await n.stop();
});
test('abierto a todas las interfaces sin clave solo si se declara, y se cierra bien', async () => {
  const c = spawn(process.execPath, [fileURLToPath(new URL('../server/server.js', import.meta.url))], { env: { ...process.env, HOST: '0.0.0.0', PORT: '0', AISTATIONS_TOKEN: '', AISTATIONS_SIN_CLAVE: 'solo-este-equipo' } });
  await new Promise((r) => c.stdout.once('data', r)); const t = Date.now(); c.kill('SIGTERM'); assert.equal(await new Promise((r) => c.on('close', r)), 0); assert.ok(Date.now() - t < 2500);
});

// Servidor de AIStations: sirve la página, guarda los planos y publica el conector. Sin dependencias.
import { createServer } from 'node:http';
import { access, readFile } from 'node:fs/promises';
import { createHash, timingSafeEqual } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { handle } from './mcp.js';
import { fileStore, Conflict, validId } from './store.js';
const A = globalThis.AIS, ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILES = { '/': ['index.html', 'text/html'], '/index.html': ['index.html', 'text/html'], '/src/styles.css': ['src/styles.css', 'text/css'], '/ejemplo/gobernanza-ejemplo.json': ['ejemplo/gobernanza-ejemplo.json', 'application/json'], ...Object.fromEntries(['catalog', 'en', 'core', 'map', 'store', 'app'].map((f) => [`/src/${f}.js`, [`src/${f}.js`, 'text/javascript']])) };
const MAX = 2 * 1024 * 1024;
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
// El generador de gobernanza es una página suelta con su código dentro, por eso necesita una política más abierta.
const CSP_GOV = "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' data: blob: http: https:; worker-src blob:; frame-ancestors 'none'; base-uri 'none'";
const GOV_TYPES = { html: 'text/html', ttf: 'font/ttf', woff2: 'font/woff2' };
const same = (a, b) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

export function openapi(base) {
  const params = (t) => Object.entries(t.inputSchema.properties).map(([name, s]) => ({ name, in: 'query', required: (t.inputSchema.required || []).includes(name), description: s.description, schema: { type: s.type, ...(s.enum ? { enum: s.enum } : {}) } }));
  return { openapi: '3.1.0', info: { title: 'AIStations', version: A.VERSION, description: 'Estado de la adopción de IA. Solo lectura.' }, servers: [{ url: base }], security: [{ clave: [] }], components: { schemas: {}, securitySchemes: { clave: { type: 'http', scheme: 'bearer' } } },
    paths: Object.fromEntries(A.TOOLS.map((t) => [`/api/consulta/${t.name}`, { get: { operationId: t.name, summary: t.title, description: t.description.slice(0, 300), parameters: params(t), responses: { 200: { description: 'Respuesta', content: { 'application/json': { schema: { type: 'object', properties: { texto: { type: 'string' }, datos: { type: 'object', properties: {}, additionalProperties: true } } } } } } } } }])) };
}

export function createApp({ dataDir = join(ROOT, 'data'), token = '', readToken = '', publicUrl = '', govDir = '' } = {}) {
  const hasGov = async () => { if (!govDir) return false; try { await access(join(govDir, 'index.html')); return true; } catch { return false; } };
  const store = fileStore(dataDir), pub = publicUrl ? new URL(publicUrl) : null;
  const hostOk = (h) => { const n = String(h || '').replace(/:\d+$/, '').toLowerCase(); return ['localhost', '127.0.0.1', '[::1]'].includes(n) || (pub && pub.hostname === n); };
  const level = (req) => { // 2 = edita, 1 = consulta, 0 = nada
    if (!token && !readToken) return 2;
    const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || ''); if (!m) return token ? 0 : 2;
    if (token && same(m[1], token)) return 2; if (readToken && same(m[1], readToken)) return 1; return token ? 0 : 0;
  };
  const body = (req) => new Promise((ok, ko) => { let n = 0; const c = []; req.on('data', (d) => { n += d.length; if (n > MAX) { ko(Object.assign(new Error('El archivo es demasiado grande.'), { status: 413 })); req.destroy(); } else c.push(d); }); req.on('end', () => { try { ok(JSON.parse(Buffer.concat(c).toString('utf8'))); } catch { ko(Object.assign(new Error('El contenido no es un JSON válido.'), { status: 400 })); } }); req.on('error', ko); });
  return createServer(async (req, res) => {
    const send = (status, data, type = 'application/json', h = {}) => { res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...h }); res.end(data === null ? '' : type === 'application/json' && typeof data !== 'string' ? JSON.stringify(data) : data); };
    try {
      // Evita que una web abierta en el navegador llegue al servidor local haciéndose pasar por él.
      if (!hostOk(req.headers.host)) return send(421, { error: 'Dirección no admitida. Si publicas el servidor, indica PUBLIC_URL.' });
      const o = req.headers.origin; if (o) { let h = ''; try { h = new URL(o).host; } catch {} if (h !== req.headers.host && !(pub && h === pub.host)) return send(403, { error: 'Origen no admitido.' }); }
      const url = new URL(req.url, 'http://x'), path = url.pathname;
      if (FILES[path] && req.method === 'GET') { const [f, t] = FILES[path]; return send(200, await readFile(join(ROOT, f)), t, t === 'text/html' ? { 'Content-Security-Policy': CSP } : {}); }
      if (path === '/gobernanza' && req.method === 'GET') return send(302, null, 'text/plain', { Location: '/gobernanza/' });
      const gv = /^\/gobernanza\/((?:index|fonts\/[A-Za-z0-9_-]+)\.(html|ttf|woff2))?$/.exec(path);
      if (gv && req.method === 'GET') {
        if (!(await hasGov())) return send(404, 'Aquí no está instalado el generador de gobernanza. Indica su carpeta en GOBERNANZA.', 'text/plain');
        const f = gv[1] || 'index.html', t = GOV_TYPES[gv[2] || 'html'];
        try { return send(200, await readFile(join(govDir, f)), t, t === 'text/html' ? { 'Content-Security-Policy': CSP_GOV } : {}); } catch (e) { if (e.code === 'ENOENT') return send(404, { error: 'No existe.' }); throw e; }
      }
      if (path === '/api/ping') return send(200, { app: 'aistations', version: A.VERSION, locked: !!token, level: level(req), gobernanza: await hasGov() });
      const lv = level(req); if (!lv) return send(401, { error: 'Falta la clave de acceso o no es correcta.' }, 'application/json', { 'WWW-Authenticate': 'Bearer' });
      if (path === '/mcp') {
        if (req.method !== 'POST') return send(405, { error: 'El conector solo admite POST.' }, 'application/json', { Allow: 'POST' });
        let msg; try { msg = await body(req); } catch (e) { if (e.status === 413) throw e; return send(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON no válido.' } }); }
        const v = req.headers['mcp-protocol-version']; if (v && !['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'].includes(v)) return send(400, { error: 'Versión del protocolo no admitida.' });
        const r = await handle(msg, () => store.list()); return r ? send(200, r) : send(202, null);
      }
      const base = pub ? pub.origin : `http://${req.headers.host}`;
      if (path === '/openapi.json') return send(200, openapi(base));
      const q = /^\/api\/consulta\/([a-z_]+)$/.exec(path);
      if (q && req.method === 'GET') { try { const r = A.ask(q[1], Object.fromEntries(url.searchParams), await store.list()); return send(200, { texto: r.text, datos: r.data }); } catch (e) { if (e instanceof A.AskError) return send(400, { error: e.message }); throw e; } }
      if (lv < 2) return send(403, { error: 'Esta clave solo permite consultar.' });
      if (path === '/api/projects' && req.method === 'GET') return send(200, (await store.list()).map((p) => ({ id: p.id, org: p.org, pct: A.count(p.stops).pct, updatedAt: p.updatedAt })));
      const m = /^\/api\/projects\/([^/]+)$/.exec(path);
      if (m) {
        const id = m[1]; if (!validId(id)) return send(400, { error: 'Identificador no válido.' });
        if (req.method === 'GET') { const p = await store.get(id); return p ? send(200, p) : send(404, { error: 'No existe ese plano.' }); }
        if (req.method === 'PUT') { const b = await body(req); try { return send(200, await store.put(id, b && b.doc, +(b && b.base) || 0)); } catch (e) { if (e instanceof Conflict) return send(409, { error: 'Otra persona ha guardado antes.', current: e.current }); if (/plano|líneas/.test(e.message)) return send(400, { error: e.message }); throw e; } }
        if (req.method === 'DELETE') { await store.del(id); return send(200, { ok: true }); }
      }
      return send(404, { error: 'No existe.' });
    } catch (e) { if (!e.status) console.error('[servidor]', e); if (!res.headersSent) send(e.status || 500, { error: e.status ? e.message : 'Error interno. Mira la consola del servidor.' }); }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { PORT = '8090', HOST = '127.0.0.1', AISTATIONS_TOKEN: token = '', AISTATIONS_READ_TOKEN: readToken = '', AISTATIONS_DATA: dataDir, PUBLIC_URL: publicUrl = '', GOBERNANZA_DIR: govDir = '', AISTATIONS_SIN_CLAVE: open = '' } = process.env;
  // En un contenedor hay que escuchar en 0.0.0.0. Quien lo publica solo en este equipo lo declara aquí de forma expresa.
  const local = ['127.0.0.1', 'localhost', '::1'].includes(HOST) || open === 'solo-este-equipo';
  if ((!local || publicUrl || readToken) && token.length < 16) { console.error('Para usar una clave de consulta o abrir AIStations fuera de este equipo hace falta AISTATIONS_TOKEN con 16 caracteres o más.'); process.exit(1); }
  if (readToken && (readToken.length < 16 || readToken === token)) { console.error('AISTATIONS_READ_TOKEN debe tener 16 caracteres o más y ser distinta de AISTATIONS_TOKEN.'); process.exit(1); }
  const srv = createApp({ ...(dataDir ? { dataDir } : {}), token, readToken, publicUrl, govDir }), shown = HOST === '0.0.0.0' ? '127.0.0.1' : HOST;
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { srv.close(() => process.exit(0)); srv.closeIdleConnections(); setTimeout(() => process.exit(0), 3000).unref(); });
  srv.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `El puerto ${PORT} está ocupado. Prueba con PORT=8091 npm start` : e.message); process.exit(1); });
  srv.listen(+PORT, HOST, () => console.log(`AIStations: http://${shown}:${PORT}\nConector:   http://${shown}:${PORT}/mcp`));
}

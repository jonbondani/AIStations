import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../src/catalog.js';
import '../src/core.js';
const A = globalThis.AIS, T = '2027-02-15';
const raw = readFileSync(new URL('../ejemplo/gobernanza-ejemplo.json', import.meta.url), 'utf8');
const make = (x = {}) => A.newProject({ gov: A.parseGov(raw), answers: { start: '2027-01-04', months: 6, case: 'service', people: { spon: 'Ana', it: 'Luis' } }, ...x });

test('lee la exportación de gobernanza y el documento del navegador', () => {
  const g = A.parseGov(raw); assert.equal(g.org, 'Talleres Ejemplo S.L.'); assert.equal(g.profile.sector, 'industry');
  const d = A.parseGov({ v: 1, answers: { org: 'X', uses: ['finance'] }, manualRev: 4, controls: [{ id: 'gov-policy', status: 'done', appr: { by: 'a' } }, { id: 'b', status: 'na' }] });
  assert.deepEqual([d.compliance.pct, d.compliance.approved, d.manualRev], [100, 1, 4]);
});
test('rechaza archivos que no son una gobernanza con un mensaje útil', () => {
  for (const [v, re] of [['{', /JSON válido/], ['{"a":1}', /No reconozco/], ['{"schema":"otro/1"}', /no viene/], ['{"schema":"gobernanza-ia/9","controls":[]}', /no reconocido/], ['{"schema":"gobernanza-ia/1","controls":[]}', /no tiene controles/], ['{"schema":"aistations/1"}', /plano de AIStations/]]) assert.throws(() => A.parseGov(v), re);
});
test('la gobernanza rellena estados y solo añade paradas del perfil', () => {
  const p = make(), s = (id) => p.stops.find((x) => x.id === id);
  assert.equal(s('reglas').status, 'done'); assert.equal(s('sensibles').status, 'doing'); assert.equal(s('shadow').status, 'todo');
  assert.ok(s('pagos') && s('plantilla')); assert.ok(!s('avisoia') && !s('codigo') && !s('producto'));
  assert.equal(s('patrocinio').owner, 'Ana'); assert.match(s('proceso').todo, /«Servicio técnico y posventa»/); assert.ok(!JSON.stringify(p).includes('{caso}'));
});
test('lo respondido a mano manda sobre la gobernanza, también al actualizarla', () => {
  const p = make({ checks: { reglas: 'doing' } }), g = A.parseGov(raw); assert.equal(p.stops.find((x) => x.id === 'reglas').status, 'doing');
  g.controls.filter((c) => c.id === 'sec-shadow').forEach((c) => (c.status = 'done')); g.profile.uses.push('chatbot');
  const r = A.applyGov(p, g); assert.deepEqual(r.changes.map((c) => [c.id, c.from, c.to]), [['shadow', 'todo', 'done']]); assert.equal(p.stops.find((x) => x.id === 'reglas').status, 'doing'); assert.deepEqual(r.suggested.map((c) => c.id), ['avisoia']);
});
test('fechas, vencidas y porcentaje', () => {
  const p = make(); assert.equal(p.phases[0].start, '2027-01-04'); for (let i = 1; i < 5; i++) assert.equal(p.phases[i].start, A.addDays(p.phases[i - 1].end, 1));
  const s = A.stats(p, T); assert.equal(s.done + s.doing + s.todo, s.total); assert.equal(s.pct, Math.round((s.done / s.total) * 100)); assert.equal(s.late, p.stops.filter((x) => A.isOpen(x) && x.due < T).length); assert.ok(s.late > 0);
  p.stops[0].status = 'na'; assert.equal(A.stats(p, T).total, s.total - 1); assert.ok(A.isLate(A.next(p, 1, T)[0], T));
});
test('normalizar limpia datos peligrosos y arregla incoherencias', () => {
  const p = make(); p.stops[0].links = [{ t: 'x', u: 'javascript:alert(1)' }, { t: 'y', u: 'https://a.es' }]; p.stops[1].line = 'noexiste'; p.stops[2].n = p.stops[3].n; p.stops[4].rel = ['fantasma']; p.stops[5].status = 'raro'; p.stops.push({ ...p.stops[6] });
  const q = A.normalize(JSON.parse(JSON.stringify(p))); assert.deepEqual(q.stops[0].links.map((l) => l.u), ['https://a.es']); assert.equal(q.stops[1].line, 'rumbo'); assert.equal(new Set(q.stops.map((s) => s.n)).size, q.stops.length); assert.deepEqual(q.stops[4].rel, []); assert.equal(q.stops[5].status, 'todo'); assert.equal(q.stops.length, p.stops.length - 1);
  assert.deepEqual(A.normalize(q), q); assert.throws(() => A.normalize({}), /No es un plano/);
});
test('las consultas responden y avisan de los errores', () => {
  const p = make(), q = make(); q.org = 'Otra'; const ask = (n, a, l = [p]) => A.ask(n, a, l, T);
  for (const t of A.TOOLS) { const r = ask(t.name, t.name === 'ver_parada' ? { parada: '3' } : {}); assert.ok(r.text.length > 10 && !/undefined|null|NaN/.test(r.text), t.name); JSON.stringify(r.data); }
  assert.equal(ask('listar_paradas', { estado: 'vencidas' }).data.paradas.length, A.stats(p, T).late); assert.ok(ask('listar_paradas', { linea: 'datos', tramo: 'primera' }).data.paradas.every((s) => s.linea === 'Datos' && s.tramo === 'Primera ola'));
  assert.ok(ask('listar_paradas', { responsable: 'ana' }).data.paradas.length > 0); assert.equal(ask('ver_parada', { parada: 'línea base' }).data.id, 'valor');
  assert.throws(() => ask('ver_parada', {}), /Falta/); assert.throws(() => ask('ver_parada', { parada: 'zzz' }), /No encuentro/); assert.throws(() => ask('estado_adopcion', {}, [p, q]), /varios planos/); assert.equal(ask('estado_adopcion', { plano: 'otra' }, [p, q]).data.organizacion, 'Otra'); assert.throws(() => ask('borrar', {}), /No existe/); assert.throws(() => ask('estado_adopcion', {}, []), /ningún plano/); assert.throws(() => ask('listar_paradas', { estado: 'x' }), /admite/);
});
test('el registro de Shadow AI se limpia, se cuenta y se puede consultar', () => {
  const p = make(); const viejo = JSON.parse(JSON.stringify(p)); delete viejo.shadow; assert.deepEqual(A.normalize(viejo).shadow, []); assert.match(A.report(p, T), /aún no hay herramientas/);
  p.shadow = [{ id: 'a', tool: 'Chat', account: 'personal', data: 'confidential', cost: 20 }, { id: 'b', tool: 'Actas', account: 'raro', data: 'personal', cost: -5, decision: 'swap' }, { id: 'c', tool: 'Imagen', account: 'company', data: 'personal', cost: 30 }, { id: 'd', tool: '' }];
  const q = A.normalize(p); assert.equal(q.shadow[1].account, 'unknown'); assert.deepEqual(A.shadowStats(q), { total: 3, pend: 2, urgent: 1, noAlt: 1, cost: 50 }); assert.match(A.report(q, T), /3 herramientas apuntadas, 2 sin decidir y 1 de ellas/);
  const r = A.ask('listar_shadow_ai', { decision: 'swap' }, [q], T); assert.deepEqual(r.data.herramientas.map((h) => h.herramienta), ['Actas']); assert.match(r.text, /alternativa por definir/); assert.equal(A.ask('listar_shadow_ai', {}, [q], T).data.herramientas.filter((h) => h.urgente).length, 1);
  assert.ok(p.stops.some((s) => s.id === 'claves'));
});

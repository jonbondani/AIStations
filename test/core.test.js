import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../src/catalog.js';
import '../src/en.js';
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
test('el catálogo inglés está completo y cabe en la ficha', () => {
  assert.deepEqual(Object.keys(A.EN_CATALOG).sort(), A.CATALOG.map((c) => c.id).sort()); const seen = new Map();
  for (const c of A.CATALOG) { const e = A.EN_CATALOG[c.id]; assert.equal(e.length, 7, c.id); assert.equal(e[5].length, c.steps.length, c.id); assert.ok(e[0].length <= 28 && e[1].length <= 140 && e.flat().every((x) => x && x.length < 400), c.id);
    ['why', 'todo'].forEach((k, i) => assert.equal(/\{caso\}/.test(c[k]), /\{caso\}/.test(e[3 + i]), c.id)); c.steps.forEach((s, i) => assert.equal(s.includes('{caso}'), e[5][i].includes('{caso}'), c.id));
    [[c.name, e[0]], [c.title, e[1]], [c.q, e[2]], [c.why, e[3]], [c.todo, e[4]], ...c.steps.map((s, i) => [s, e[5][i]]), [c.done, e[6]]].forEach(([es, en]) => { assert.ok(!seen.has(en) || seen.get(en) === es, `${en} se repite`); seen.set(en, es); }); }
});
test('todas las frases del código están en inglés, con los mismos datos', () => {
  const holes = (s) => (s.match(/\{\d\}/g) || []).sort().join(); for (const [es, en] of Object.entries(A.EN)) assert.equal(holes(es), holes(en), es);
  for (const f of ['app', 'core', 'store', 'map']) for (const m of readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8').matchAll(/\btr\('((?:[^'\\]|\\.)*)'/g)) { const k = m[1].replace(/\\n/g, '\n').replace(/\\'/g, "'"); assert.ok(A.EN[k] || A.EN_DEMO[k], `${f}: ${k}`); }
});
test('un plano cambia de idioma y vuelve sin perder nada ni tocar lo escrito a mano', () => {
  const p = make(); p.stops[0].title = 'Título mío'; p.stops[1].note = 'Datos'; p.stops[2].steps[0].done = true; p.improvements = [{ id: 'x1', text: 'Compras', stop: '', status: 'idea', at: '' }]; const es = JSON.stringify(p);
  try {
    A.setLang('en'); A.localize(p); const s = (id) => p.stops.find((x) => x.id === id);
    assert.equal(p.lines[2].name, 'Data'); assert.equal(s('valor').title, 'Measure how work is done today'); assert.match(s('proceso').todo, /“Technical and after-sales service”/); assert.equal(p.stops[0].title, 'Título mío'); assert.equal(p.stops[1].note, 'Datos'); assert.equal(p.improvements[0].text, 'Compras'); assert.ok(p.stops[2].steps[0].done);
    assert.match(A.report(p, T), /# AI adoption at/); assert.doesNotMatch(A.report({ ...p, stops: p.stops.slice(1) }, T), /[áéíóúñ¿«]/); assert.equal(A.fmtDate('2027-01-05'), '5 Jan 2027');
    assert.equal(JSON.stringify(A.normalize(p)), JSON.stringify(p));
  } finally { A.setLang('es'); }
  assert.equal(JSON.stringify(A.localize(p)), es);
});
test('el conector responde en inglés si se le pide y no cambia nada', () => {
  const p = make(), es = JSON.stringify(p), r = A.ask('ver_parada', { parada: 'shadow', idioma: 'en' }, [p], T);
  assert.match(r.text, /Know what is already used without approval/); assert.match(r.text, /\*\*Steps:\*\*/); assert.equal(A.lang, 'es'); assert.equal(JSON.stringify(p), es); assert.match(A.ask('ver_parada', { parada: 'shadow' }, [p], T).text, /\*\*Pasos:\*\*/);
  assert.throws(() => A.ask('ver_parada', { idioma: 'en' }, [p], T), /Missing argument/); assert.equal(A.lang, 'es'); assert.throws(() => A.ask('listar_planos', { idioma: 'fr' }, [p], T), /admite/);
});

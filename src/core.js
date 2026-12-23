// Núcleo de AIStations. Lo usan la página y el conector, para que los dos den siempre la misma respuesta.
(() => {
  const A = (globalThis.AIS = globalThis.AIS || {});
  A.VERSION = '1.1.0';
  A.SCHEMA = 'aistations/1';
  A.STATUS = { todo: 'Sin empezar', doing: 'En marcha', done: 'Cerrada', na: 'No aplica' };
  A.IMP = { idea: 'Idea', plan: 'Planificada', done: 'Hecha' };
  A.METRICS = [['invited', 'Con acceso'], ['trained', 'Formadas'], ['active', 'Activas cada semana'], ['champions', 'Champions'], ['routine', 'Casos en rutina']];

  // Registro de Shadow AI: herramientas que se usan sin permiso, por equipo y nunca por persona.
  A.SH_ACC = { personal: 'Cuenta personal', company: 'Cuenta de empresa', key: 'Clave de API suelta', unknown: 'No se sabe' };
  A.SH_DATA = { none: 'Nada interno', internal: 'Información interna', confidential: 'Información confidencial', personal: 'Datos personales', unknown: 'No se sabe' };
  A.SH_DEC = { pend: 'Sin decidir', ok: 'Aprobar', swap: 'Sustituir', out: 'Retirar' };

  // ---------- utilidades ----------
  const str = (v, n = 400) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, n) : '');
  const arr = (v) => (Array.isArray(v) ? v : []);
  const slug = (v) => str(v, 60).toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) ? v : '');
  const num = (v) => (Number.isFinite(+v) && +v >= 0 && v !== '' && v !== null ? Math.min(Math.round(+v), 1e7) : 0);
  const norm = (s) => str(s, 400).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  A.norm = norm;
  A.today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  A.addDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
  A.fmtDate = (iso) => { if (!day(iso)) return ''; const [y, m, d] = iso.split('-').map(Number); return `${d} ${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][m - 1]} ${y}`; };
  A.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  A.safeUrl = (u) => { const s = str(u, 500).trim(); return /^https?:\/\/[^\s"'<>]+$/i.test(s) ? s : ''; };
  A.uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  A.plural = plural;

  // ---------- gobernanza ----------
  // Admite la exportación JSON (gobernanza-ia/1) y el documento que el generador guarda en el navegador.
  A.parseGov = (input) => {
    let o = input;
    if (typeof input === 'string') {
      try { o = JSON.parse(input.replace(/^﻿/, '')); } catch { throw new Error('El archivo no es un JSON válido. En el generador de gobernanza, entra en Buenas prácticas y descarga el JSON.'); }
    }
    if (!o || typeof o !== 'object') throw new Error('El archivo está vacío o no tiene el formato esperado.');
    if (o.schema === A.SCHEMA) throw new Error('Esto es un plano de AIStations, no una gobernanza. Impórtalo desde Ajustes.');
    const raw = o.answers && Array.isArray(o.controls);
    if (o.schema && !/^gobernanza-ia\//.test(o.schema)) throw new Error('El archivo no viene del generador de gobernanza de IA.');
    if (!raw && o.schema !== 'gobernanza-ia/1') throw new Error(o.schema ? `Formato ${str(o.schema, 40)} no reconocido. Esta versión lee gobernanza-ia/1.` : 'No reconozco este archivo. Hace falta el JSON que descarga el generador de gobernanza de IA.');
    const p = raw ? o.answers : o.profile || {};
    const ids = (v) => arr(v).map(slug).filter(Boolean).slice(0, 40);
    const ok = { pend: 1, prog: 1, done: 1, na: 1 };
    const controls = arr(o.controls).slice(0, 600).map((c) => ({
      id: slug(c.id), area: slug(c.area), title: str(c.title, 200), status: ok[c.status] ? c.status : 'pend', approved: raw ? !!(c.status === 'done' && c.appr) : !!c.approved
    })).filter((c) => c.id);
    if (!controls.length) throw new Error('La gobernanza no tiene controles. Termina antes su asistente y vuelve a exportarla.');
    const app = controls.filter((c) => c.status !== 'na'), done = app.filter((c) => c.status === 'done');
    return {
      org: str(raw ? o.answers.org : o.org, 120), updatedAt: str(o.updatedAt, 30), importedAt: new Date().toISOString(),
      manualRev: num(raw ? o.manualRev : o.manual && o.manual.rev),
      profile: { sector: slug(p.sector), size: slug(p.size), uses: ids(p.uses), data: ids(p.data), regions: ids(p.regions), frameworks: ids(p.frameworks), appetite: slug(p.appetite), model: slug(p.model) },
      compliance: { pct: app.length ? Math.round((done.length / app.length) * 100) : 0, applicable: app.length, done: done.length, approved: done.filter((c) => c.approved).length },
      controls
    };
  };

  const fits = (cond, prof) => !cond || Object.entries(cond).some(([k, v]) => arr(prof[k]).some((x) => v.includes(x)));
  A.applicable = (prof) => A.CATALOG.filter((c) => fits(c.cond, prof || {}));

  // Qué dice la gobernanza sobre una parada. null = no dice nada y hay que preguntar.
  A.evidence = (stop, gov) => {
    if (!gov) return null;
    const on = arr(stop.controls).map((id) => gov.controls.find((c) => c.id === id)).filter((c) => c && c.status !== 'na');
    if (!on.length) return null;
    const done = on.filter((c) => c.status === 'done').length, prog = on.filter((c) => c.status === 'prog').length;
    return { total: on.length, done, prog, status: done === on.length ? 'done' : done || prog ? 'doing' : 'todo', open: on.filter((c) => c.status !== 'done').map((c) => c.title) };
  };

  // ---------- proyecto ----------
  A.caseText = (a) => { const t = a && (a.caseText || (A.OPT.uses[a.case] || '')); return t ? `«${t}»` : 'el primer caso'; };
  const fill = (s, a) => str(s, 600).replace(/de \{caso\}/g, () => { const t = A.caseText(a); return t[0] === '«' ? `de ${t}` : 'del primer caso'; }).replace(/\{caso\}/g, () => A.caseText(a));
  const fromCatalog = (c, n, a) => ({
    id: c.id, n, line: c.line, phase: c.phase, ord: n, name: c.name, title: c.title, q: c.q, why: fill(c.why, a), todo: fill(c.todo, a),
    steps: c.steps.map((t) => ({ t: fill(t, a), done: false })), doneWhen: fill(c.done, a), role: c.role, owner: '', due: '', status: 'todo', manual: false, key: c.key,
    rel: c.rel.slice(), links: c.guides.map((g) => ({ t: A.GUIDES[g][0], u: A.GUIDES[g][1] })), controls: c.controls.slice(), note: '', custom: false
  });

  A.PACE = { 3: [2, 3, 3, 3, 2], 6: [4, 5, 6, 7, 4], 12: [7, 9, 12, 14, 10] };
  A.planPhases = (start, months) => {
    const w = A.PACE[months] || A.PACE[6]; let d = start;
    return A.PHASES.map(([id, name], i) => { const s = d, e = A.addDays(d, w[i] * 7 - 1); d = A.addDays(e, 1); return { id, name, start: s, end: e }; });
  };

  A.newProject = ({ answers = {}, gov = null, checks = {} }) => {
    const prof = gov ? gov.profile : answers, a = { ...answers };
    const phases = A.planPhases(day(a.start) || A.today(), +a.months || 6);
    const stops = A.applicable(prof).map((c, i) => fromCatalog(c, i + 1, a));
    for (const s of stops) {
      const ev = A.evidence(s, gov);
      if (checks[s.id] && A.STATUS[checks[s.id]]) { s.status = checks[s.id]; s.manual = true; } else if (ev) s.status = ev.status;
      s.owner = str((a.people || {})[s.role], 80);
      s.due = (phases.find((p) => p.id === s.phase) || {}).end || '';
    }
    return A.normalize({
      schema: A.SCHEMA, id: A.uid(), org: a.org || (gov && gov.org) || 'Mi organización', rev: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      answers: { sector: prof.sector, size: prof.size, uses: prof.uses, data: prof.data, regions: prof.regions, case: a.case, caseText: a.caseText, people: a.people, staff: a.staff, start: a.start, months: a.months },
      gov, lines: A.LINES.map(([id, name]) => ({ id, name })), phases, stops, improvements: [], shadow: [], metrics: [], hist: [], skipped: [],
      log: [{ at: new Date().toISOString(), t: gov ? 'Plano creado a partir de la gobernanza' : 'Plano creado' }]
    });
  };

  // Deja cualquier documento (guardado, importado o enviado por la red) en un formato seguro y completo.
  A.normalize = (o) => {
    if (!o || typeof o !== 'object' || o.schema !== A.SCHEMA) throw new Error('No es un plano de AIStations. Importa el archivo JSON que se descarga desde Ajustes.');
    const uniq = (list) => { const seen = new Set(); return list.filter((x) => x.id && !seen.has(x.id) && seen.add(x.id)); };
    const lines = uniq(arr(o.lines).slice(0, 8).map((l) => ({ id: slug(l && l.id), name: str(l && l.name, 40) || 'Línea' })));
    const phases = uniq(arr(o.phases).slice(0, 8).map((p) => ({ id: slug(p && p.id), name: str(p && p.name, 40) || 'Tramo', start: day(p && p.start), end: day(p && p.end) })));
    if (!lines.length || !phases.length) throw new Error('El plano no tiene líneas o tramos.');
    const L = new Set(lines.map((l) => l.id)), F = new Set(phases.map((p) => p.id));
    const stops = uniq(arr(o.stops).slice(0, 200).filter(Boolean).map((s) => ({
      id: slug(s.id), n: num(s.n), line: L.has(s.line) ? s.line : lines[0].id, phase: F.has(s.phase) ? s.phase : phases[0].id, ord: Number.isFinite(+s.ord) ? +s.ord : num(s.n),
      name: str(s.name, 28) || 'Parada', title: str(s.title, 140) || str(s.name, 140) || 'Parada', q: str(s.q, 300), why: str(s.why, 900), todo: str(s.todo, 900),
      steps: arr(s.steps).slice(0, 12).map((x) => ({ t: str(x && x.t, 300), done: !!(x && x.done) })).filter((x) => x.t), doneWhen: str(s.doneWhen, 400),
      role: A.ROLES[s.role] ? s.role : '', owner: str(s.owner, 80), due: day(s.due), status: A.STATUS[s.status] ? s.status : 'todo', manual: !!s.manual, key: !!s.key,
      rel: arr(s.rel).map(slug).filter(Boolean).slice(0, 12), links: arr(s.links).slice(0, 12).map((x) => ({ t: str(x && x.t, 120), u: A.safeUrl(x && x.u) })).filter((x) => x.u),
      controls: arr(s.controls).map(slug).filter(Boolean).slice(0, 20), note: str(s.note, 2000), custom: !!s.custom
    })));
    const used = new Set(); let max = stops.reduce((m, s) => Math.max(m, s.n), 0);
    for (const s of stops) { if (!s.n || used.has(s.n)) s.n = ++max; used.add(s.n); }
    const ids = new Set(stops.map((s) => s.id)); for (const s of stops) s.rel = s.rel.filter((r) => ids.has(r) && r !== s.id);
    let gov = null; if (o.gov) { try { gov = A.parseGov({ schema: 'gobernanza-ia/1', org: o.gov.org, updatedAt: o.gov.updatedAt, manual: { rev: o.gov.manualRev }, profile: o.gov.profile, controls: o.gov.controls }); gov.importedAt = str(o.gov.importedAt, 30); } catch { gov = null; } }
    const a = o.answers || {}, ppl = {}; for (const k in A.ROLES) if (a.people && a.people[k]) ppl[k] = str(a.people[k], 80);
    return {
      schema: A.SCHEMA, id: slug(o.id) || A.uid(), org: str(o.org, 120) || 'Mi organización', rev: num(o.rev) || 1, createdAt: str(o.createdAt, 30), updatedAt: str(o.updatedAt, 30),
      answers: { sector: slug(a.sector), size: slug(a.size), uses: arr(a.uses).map(slug), data: arr(a.data).map(slug), regions: arr(a.regions).map(slug), case: slug(a.case), caseText: str(a.caseText, 80), people: ppl, staff: num(a.staff), start: day(a.start), months: num(a.months) },
      gov, lines, phases, stops,
      improvements: uniq(arr(o.improvements).slice(0, 200).filter(Boolean).map((m) => ({ id: slug(m.id) || A.uid(), text: str(m.text, 400), stop: ids.has(m.stop) ? m.stop : '', status: A.IMP[m.status] ? m.status : 'idea', at: str(m.at, 30) }))).filter((m) => m.text),
      shadow: uniq(arr(o.shadow).slice(0, 200).filter(Boolean).map((h) => ({ id: slug(h.id) || A.uid(), tool: str(h.tool, 80), area: str(h.area, 80), use: str(h.use, 200), account: A.SH_ACC[h.account] ? h.account : 'unknown', data: A.SH_DATA[h.data] ? h.data : 'unknown', cost: num(h.cost), decision: A.SH_DEC[h.decision] ? h.decision : 'pend', alt: str(h.alt, 120), at: str(h.at, 30) }))).filter((h) => h.tool),
      metrics: arr(o.metrics).filter((m) => m && day(m.d)).map((m) => ({ d: m.d, ...Object.fromEntries(A.METRICS.map(([k]) => [k, num(m[k])])) })).sort((x, y) => (x.d < y.d ? -1 : 1)).slice(-60),
      hist: arr(o.hist).filter((h) => h && day(h.d)).map((h) => ({ d: h.d, pct: Math.min(100, num(h.pct)) })).slice(-120),
      skipped: arr(o.skipped).map(slug).filter(Boolean).slice(0, 100), log: arr(o.log).slice(0, 150).map((l) => ({ at: str(l && l.at, 30), t: str(l && l.t, 240) }))
    };
  };

  // Vuelve a leer la gobernanza: actualiza lo que no se haya tocado a mano y ofrece las paradas nuevas.
  A.applyGov = (p, gov) => {
    const changes = []; p.gov = gov;
    p.answers = { ...p.answers, ...gov.profile, case: p.answers.case };
    for (const s of p.stops) {
      const ev = A.evidence(s, gov); if (!ev || s.manual || ev.status === s.status) continue;
      changes.push({ id: s.id, n: s.n, title: s.title, from: s.status, to: ev.status }); s.status = ev.status;
    }
    return { changes, suggested: A.suggested(p) };
  };
  A.suggested = (p) => { const have = new Set([...p.stops.map((s) => s.id), ...p.skipped]), prof = p.gov ? p.gov.profile : p.answers; return A.applicable(prof).filter((c) => !have.has(c.id)); };
  A.addFromCatalog = (p, id) => {
    const c = A.CATALOG.find((x) => x.id === id); if (!c || p.stops.some((s) => s.id === id)) return null;
    const s = fromCatalog(c, A.nextN(p), p.answers); if (!p.lines.some((l) => l.id === s.line)) s.line = p.lines[0].id; if (!p.phases.some((f) => f.id === s.phase)) s.phase = p.phases[0].id;
    const ev = A.evidence(s, p.gov); if (ev) s.status = ev.status; s.owner = (p.answers.people || {})[s.role] || ''; s.due = (p.phases.find((f) => f.id === s.phase) || {}).end || '';
    p.stops.push(s); p.skipped = p.skipped.filter((x) => x !== id); return s;
  };
  A.nextN = (p) => p.stops.reduce((m, s) => Math.max(m, s.n), 0) + 1;

  // ---------- estado ----------
  const open = (s) => s.status === 'todo' || s.status === 'doing';
  A.isOpen = open;
  A.isLate = (s, t = A.today()) => open(s) && !!s.due && s.due < t;
  A.count = (stops, t = A.today()) => {
    const app = stops.filter((s) => s.status !== 'na'), c = (k) => app.filter((s) => s.status === k).length;
    return { total: app.length, done: c('done'), doing: c('doing'), todo: c('todo'), na: stops.length - app.length, late: app.filter((s) => A.isLate(s, t)).length, pct: app.length ? Math.round((c('done') / app.length) * 100) : 0 };
  };
  A.currentPhase = (p, t = A.today()) => {
    const dated = p.phases.find((f) => f.start && f.end && f.start <= t && t <= f.end); if (dated) return dated;
    return p.phases.find((f) => p.stops.some((s) => s.phase === f.id && open(s))) || p.phases[p.phases.length - 1];
  };
  A.next = (p, n = 5, t = A.today()) => {
    const pi = new Map(p.phases.map((f, i) => [f.id, i]));
    return p.stops.filter(open).sort((a, b) => A.isLate(b, t) - A.isLate(a, t) || pi.get(a.phase) - pi.get(b.phase) || b.key - a.key || (b.status === 'doing') - (a.status === 'doing') || a.n - b.n).slice(0, n);
  };
  // Urgente: sigue sin decidir y saca datos delicados por una cuenta que la empresa no controla.
  A.shUrgent = (h) => h.decision === 'pend' && (h.data === 'confidential' || h.data === 'personal') && h.account !== 'company';
  A.shadowStats = (p) => { const l = p.shadow; return { total: l.length, pend: l.filter((h) => h.decision === 'pend').length, urgent: l.filter(A.shUrgent).length, noAlt: l.filter((h) => h.decision === 'swap' && !h.alt).length, cost: l.reduce((m, h) => m + h.cost, 0) }; };
  A.stats = (p, t = A.today()) => {
    const all = A.count(p.stops, t), m = p.metrics[p.metrics.length - 1] || null, prev = p.metrics[p.metrics.length - 2] || null;
    return {
      ...all, phase: A.currentPhase(p, t), noOwner: p.stops.filter((s) => open(s) && !s.owner).length, key: p.stops.filter((s) => open(s) && s.key).length,
      lines: p.lines.map((l) => ({ ...l, ...A.count(p.stops.filter((s) => s.line === l.id), t) })), phases: p.phases.map((f) => ({ ...f, ...A.count(p.stops.filter((s) => s.phase === f.id), t) })),
      adoption: m ? { ...m, rate: m.invited ? Math.round((m.active / m.invited) * 100) : null, prev } : null,
      improvements: { total: p.improvements.length, idea: p.improvements.filter((i) => i.status === 'idea').length, plan: p.improvements.filter((i) => i.status === 'plan').length, done: p.improvements.filter((i) => i.status === 'done').length }
    };
  };
  A.snapshot = (p, t = A.today()) => { const pct = A.count(p.stops, t).pct, l = p.hist[p.hist.length - 1]; if (l && l.d === t) l.pct = pct; else p.hist.push({ d: t, pct }); p.hist = p.hist.slice(-120); };

  // ---------- consultas del conector ----------
  const nn = (s) => String(s.n).padStart(2, '0');
  A.nn = nn;
  const name = (list, id) => (list.find((x) => x.id === id) || {}).name || '';
  const row = (p, s, t) => `- ${nn(s)} ${s.title}. Estado: ${A.STATUS[s.status].toLowerCase()}. Línea: ${name(p.lines, s.line)}. Tramo: ${name(p.phases, s.phase)}. Responsable: ${s.owner || 'sin asignar'}.${s.due ? ` Fecha: ${s.due}${A.isLate(s, t) ? ' (vencida)' : ''}.` : ''}`;
  const brief = (p, s, t) => ({ numero: s.n, id: s.id, titulo: s.title, estado: s.status, linea: name(p.lines, s.line), tramo: name(p.phases, s.phase), responsable: s.owner, fecha: s.due, vencida: A.isLate(s, t), para_direccion: s.key });
  A.findStop = (p, ref) => {
    const r = norm(ref).trim(); if (!r) return null;
    if (/^\d+$/.test(r)) return p.stops.find((s) => s.n === +r) || null;
    return p.stops.find((s) => s.id === r) || p.stops.find((s) => norm(s.title) === r || norm(s.name) === r) || p.stops.find((s) => norm(s.title).includes(r) || norm(s.name).includes(r)) || null;
  };
  const pick = (list, ref) => { const r = norm(ref).trim(); return list.find((x) => x.id === r || norm(x.name) === r) || list.find((x) => norm(x.name).includes(r)); };

  A.report = (p, t = A.today()) => {
    const s = A.stats(p, t), o = [];
    o.push(`# Adopción de IA en ${p.org}`, `Datos guardados el ${str(p.updatedAt, 10) || 'sin fecha'}. Vencimientos calculados a ${t}.`, '');
    o.push(`**Avance:** ${s.pct} % (${s.done} de ${s.total} paradas cerradas, ${s.doing} en marcha, ${s.todo} sin empezar).`, `**Tramo actual:** ${s.phase.name}${s.phase.end ? `, hasta el ${s.phase.end}` : ''}.`, `**Atención:** ${plural(s.late, 'parada vencida', 'paradas vencidas')}, ${s.noOwner} sin responsable y ${s.key} pendientes de dirección.`);
    if (s.adoption) o.push(`**Personas (${s.adoption.d}):** ${A.METRICS.map(([k, l]) => `${l.toLowerCase()}: ${s.adoption[k]}`).join('; ')}.${s.adoption.rate === null ? '' : ` Usa la IA cada semana el ${s.adoption.rate} % de quienes tienen acceso.`}`); else o.push('**Personas:** aún no hay cifras de uso registradas.');
    const h = A.shadowStats(p); o.push(h.total ? `**Shadow AI:** ${plural(h.total, 'herramienta apuntada', 'herramientas apuntadas')}, ${h.pend} sin decidir y ${h.urgent} de ellas con datos delicados fuera de cuentas de la empresa. Gasto declarado: ${h.cost} € al mes.` : '**Shadow AI:** aún no hay herramientas apuntadas.');
    if (p.gov) o.push(`**Gobernanza:** ${p.gov.compliance.pct} % de controles implantados (${p.gov.compliance.done} de ${p.gov.compliance.applicable}), importada el ${str(p.gov.importedAt, 10)}.`);
    o.push('', '## Siguientes pasos', ...(A.next(p, 5, t).map((x) => row(p, x, t)).concat()), '', '## Avance por tramo', ...s.phases.map((f) => `- ${f.name}: ${f.pct} % (${f.done}/${f.total})${f.late ? `, ${plural(f.late, 'vencida', 'vencidas')}` : ''}`), '', '## Avance por línea', ...s.lines.map((l) => `- ${l.name}: ${l.pct} % (${l.done}/${l.total})`));
    return o.join('\n');
  };

  const S = (d, extra = {}) => ({ type: 'string', description: d, ...extra });
  const PLAN = { plano: S('Nombre o identificador del plano. Solo hace falta si hay más de uno.') };
  const tool = (n, title, description, props = {}, required = []) => ({ name: n, title, description, inputSchema: { type: 'object', properties: { ...props, ...PLAN }, required, additionalProperties: false }, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } });
  A.TOOLS = [
    { name: 'listar_planos', title: 'Planos disponibles', description: 'Lista las organizaciones con un plano de adopción de IA y su avance.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
    tool('estado_adopcion', 'Estado de la adopción', 'Resumen completo de cómo va la adopción de IA: avance, tramo actual, vencidas, personas que la usan, gobernanza y siguientes pasos. Úsala primero para cualquier pregunta general.'),
    tool('listar_paradas', 'Buscar paradas', 'Lista las decisiones (paradas) del plano, con filtros. Sirve para saber qué está vencido, qué lleva cada persona o qué falta en un tramo.', { estado: S('Estado de la parada.', { enum: ['todo', 'doing', 'done', 'na', 'abiertas', 'vencidas', 'sin_responsable', 'direccion'] }), linea: S('Nombre de la línea, por ejemplo "Datos".'), tramo: S('Nombre del tramo, por ejemplo "Primera ola".'), responsable: S('Nombre de la persona responsable.'), texto: S('Texto que buscar en el título o la pregunta.') }),
    tool('ver_parada', 'Ficha de una parada', 'Todo sobre una parada: pregunta, por qué importa, qué hay que hacer, pasos, responsable, fecha, notas, controles de gobernanza y mejoras.', { parada: S('Número, identificador o nombre de la parada.') }, ['parada']),
    tool('siguientes_pasos', 'Siguientes pasos', 'Lo más urgente, en orden: vencidas, tramo actual y decisiones de dirección.', { cuantos: { type: 'integer', minimum: 1, maximum: 20, description: 'Cuántos pasos devolver. Por defecto, 5.' } }),
    tool('cifras_adopcion', 'Cifras de uso', 'Evolución de personas con acceso, formadas y activas, champions y casos en rutina.'),
    tool('listar_mejoras', 'Mejoras', 'Ideas y mejoras apuntadas, con su estado.', { estado: S('Estado de la mejora.', { enum: ['idea', 'plan', 'done'] }) }),
    tool('listar_shadow_ai', 'Shadow AI', 'Herramientas de IA que se usan sin permiso: equipo, uso, tipo de cuenta, datos, gasto y decisión tomada.', { decision: S('Decisión sobre la herramienta.', { enum: ['pend', 'ok', 'swap', 'out'] }) })
  ];
  class AskError extends Error {}
  A.AskError = AskError;

  // Responde a una herramienta. `projects` es la lista de planos; devuelve { text, data }.
  A.ask = (tname, args, projects, t = A.today()) => {
    const a = args && typeof args === 'object' ? args : {}, def = A.TOOLS.find((x) => x.name === tname);
    if (!def) throw new AskError(`No existe la herramienta «${str(tname, 60)}».`);
    for (const k of def.inputSchema.required || []) if (a[k] === undefined || a[k] === '') throw new AskError(`Falta el dato «${k}».`);
    for (const k in a) { const d = def.inputSchema.properties[k]; if (!d) throw new AskError(`El dato «${str(k, 40)}» no existe. Admite: ${Object.keys(def.inputSchema.properties).join(', ') || 'ninguno'}.`); if (d.enum && !d.enum.includes(a[k])) throw new AskError(`«${k}» admite: ${d.enum.join(', ')}.`); }
    if (tname === 'listar_planos') return { text: projects.length ? projects.map((p) => `- ${p.org} (${p.id}): ${A.count(p.stops, t).pct} % de avance`).join('\n') : 'Todavía no hay ningún plano. Créalo en AIStations.', data: { planos: projects.map((p) => ({ id: p.id, organizacion: p.org, avance: A.count(p.stops, t).pct, actualizado: p.updatedAt })) } };
    if (!projects.length) throw new AskError('Todavía no hay ningún plano. Créalo en AIStations.');
    let p = projects[0];
    if (a.plano) { const r = norm(a.plano); p = projects.find((x) => x.id === r || norm(x.org) === r) || projects.find((x) => norm(x.org).includes(r)); if (!p) throw new AskError(`No encuentro el plano «${str(a.plano, 80)}». Hay: ${projects.map((x) => x.org).join(', ')}.`); }
    else if (projects.length > 1) throw new AskError(`Hay varios planos. Indica cuál en «plano»: ${projects.map((x) => `${x.org} (${x.id})`).join(', ')}.`);
    const s = A.stats(p, t), head = `Plano de ${p.org}, guardado el ${str(p.updatedAt, 10) || 'sin fecha'}.`;
    if (tname === 'estado_adopcion') return { text: A.report(p, t), data: { organizacion: p.org, actualizado: p.updatedAt, avance: s.pct, cerradas: s.done, en_marcha: s.doing, sin_empezar: s.todo, total: s.total, vencidas: s.late, sin_responsable: s.noOwner, pendientes_direccion: s.key, tramo_actual: s.phase.name, uso_semanal: s.adoption ? s.adoption.rate : null, gobernanza: p.gov ? p.gov.compliance.pct : null } };
    if (tname === 'listar_paradas') {
      let l = p.stops.slice().sort((x, y) => x.n - y.n); const e = a.estado;
      if (e) l = l.filter((x) => (e === 'abiertas' ? open(x) : e === 'vencidas' ? A.isLate(x, t) : e === 'sin_responsable' ? open(x) && !x.owner : e === 'direccion' ? open(x) && x.key : x.status === e));
      for (const [k, list, f] of [['linea', p.lines, 'line'], ['tramo', p.phases, 'phase']]) if (a[k]) { const m = pick(list, a[k]); if (!m) throw new AskError(`No encuentro «${str(a[k], 60)}». Hay: ${list.map((x) => x.name).join(', ')}.`); l = l.filter((x) => x[f] === m.id); }
      if (a.responsable) l = l.filter((x) => norm(x.owner).includes(norm(a.responsable)));
      if (a.texto) l = l.filter((x) => norm(`${x.title} ${x.name} ${x.q}`).includes(norm(a.texto)));
      return { text: `${head} ${plural(l.length, 'parada', 'paradas')}.\n${l.map((x) => row(p, x, t)).join('\n')}`, data: { paradas: l.map((x) => brief(p, x, t)) } };
    }
    if (tname === 'ver_parada') {
      const x = A.findStop(p, a.parada); if (!x) throw new AskError(`No encuentro la parada «${str(a.parada, 80)}». Usa listar_paradas para ver las que hay.`);
      const ev = A.evidence(x, p.gov), im = p.improvements.filter((i) => i.stop === x.id);
      return { text: [`# ${nn(x)} ${x.title}`, row(p, x, t).slice(2), '', `**Pregunta:** ${x.q}`, `**Por qué importa:** ${x.why}`, `**Qué hay que hacer:** ${x.todo}`, '', '**Pasos:**', ...x.steps.map((k) => `- [${k.done ? 'x' : ' '}] ${k.t}`), '', `**Se cierra cuando:** ${x.doneWhen}`, ev ? `**Gobernanza:** ${ev.done} de ${ev.total} controles implantados.${ev.open.length ? ` Faltan: ${ev.open.join('; ')}.` : ''}` : '', x.note ? `**Notas:** ${x.note}` : '', im.length ? `**Mejoras:** ${im.map((i) => `${i.text} (${A.IMP[i.status].toLowerCase()})`).join('; ')}` : ''].filter((v, i, l) => v !== '' || l[i - 1] !== '').join('\n').trim(), data: { ...brief(p, x, t), pregunta: x.q, por_que: x.why, que_hacer: x.todo, pasos: x.steps.map((k) => ({ texto: k.t, hecho: k.done })), se_cierra_cuando: x.doneWhen, notas: x.note } };
    }
    if (tname === 'siguientes_pasos') { const l = A.next(p, Math.min(20, Math.max(1, +a.cuantos || 5)), t); return { text: l.length ? `${head}\n${l.map((x) => `${row(p, x, t)} Primer paso: ${(x.steps.find((k) => !k.done) || { t: x.todo }).t}`).join('\n')}` : `${head} No queda ninguna parada abierta.`, data: { pasos: l.map((x) => brief(p, x, t)) } }; }
    if (tname === 'cifras_adopcion') return { text: p.metrics.length ? `${head}\n${p.metrics.slice(-12).map((m) => `- ${m.d}: ${A.METRICS.map(([k, l]) => `${l.toLowerCase()} ${m[k]}`).join(', ')}`).join('\n')}` : `${head} Todavía no se han registrado cifras de uso.`, data: { cifras: p.metrics.slice(-12).map((m) => ({ fecha: m.d, con_acceso: m.invited, formadas: m.trained, activas: m.active, champions: m.champions, casos_en_rutina: m.routine })) } };
    if (tname === 'listar_shadow_ai') {
      const l = p.shadow.filter((h) => !a.decision || h.decision === a.decision);
      return { text: l.length ? `${head}\n${l.map((h) => `- ${h.tool}${h.area ? ` (${h.area})` : ''}. Uso: ${h.use || 'sin detallar'}. Cuenta: ${A.SH_ACC[h.account].toLowerCase()}. Datos: ${A.SH_DATA[h.data].toLowerCase()}. Gasto: ${h.cost} € al mes. Decisión: ${A.SH_DEC[h.decision].toLowerCase()}${h.decision === 'swap' ? ` por ${h.alt || 'alternativa por definir'}` : ''}.${A.shUrgent(h) ? ' Urgente.' : ''}`).join('\n')}` : `${head} No hay herramientas apuntadas${a.decision ? ' con esa decisión' : ''}.`, data: { herramientas: l.map((h) => ({ herramienta: h.tool, equipo: h.area, uso: h.use, cuenta: h.account, datos: h.data, gasto_mes: h.cost, decision: h.decision, alternativa: h.alt, urgente: A.shUrgent(h) })) } };
    }
    const l = p.improvements.filter((i) => !a.estado || i.status === a.estado);
    return { text: l.length ? `${head}\n${l.map((i) => `- ${i.text} (${A.IMP[i.status].toLowerCase()}${i.stop ? `, parada ${nn(p.stops.find((x) => x.id === i.stop))}` : ''})`).join('\n')}` : `${head} No hay mejoras apuntadas.`, data: { mejoras: l.map((i) => ({ texto: i.text, estado: i.status, parada: i.stop })) } };
  };
})();

// Plano de metro: coloca las paradas de cualquier plano y lo dibuja en SVG.
(() => {
  const A = globalThis.AIS, esc = A.esc, tr = A.tr;
  const lift = 0.27;

  // Reparte las paradas en columnas. Dos paradas relacionadas de líneas vecinas y mismo tramo comparten columna: es un transbordo.
  A.layout = (p) => {
    const li = new Map(p.lines.map((l, i) => [l.id, i])), pos = {}, pairs = [], zones = []; let start = 0;
    for (const f of p.phases) {
      const here = p.stops.filter((s) => s.phase === f.id).sort((a, b) => a.ord - b.ord || a.n - b.n), grid = {}, at = (l, c) => grid[`${l}:${c}`], paired = {};
      const place = (s, c, o) => { const l = li.get(s.line); grid[`${l}:${c}`] = s; pos[s.id] = { c: start + c, l, o: o || 0 }; };
      for (const a of here) {
        const la = li.get(a.line); if (paired[a.id]) continue;
        const b = here.find((x) => !paired[x.id] && li.get(x.line) === la + 1 && (a.rel.includes(x.id) || x.rel.includes(a.id))); if (!b) continue;
        if (pairs.filter((q) => q[2] === f.id && pos[q[0]].l === la).length >= 1) continue; // un transbordo por pareja de líneas y tramo
        // Empieza por la columna que le toca por orden, para que los transbordos no adelanten a las demás.
        const rank = (s) => here.filter((x) => x.line === s.line).indexOf(s), most = Math.max(...p.lines.map((l) => here.filter((x) => x.line === l.id).length)), want = Math.max(rank(a), rank(b));
        const order = Array.from({ length: most }, (_, c) => c).sort((x, y) => Math.abs(x - want) - Math.abs(y - want) || x - y);
        for (let k = 0; ; k++) {
          const c = k < most ? order[k] : k;
          const bad = at(la, c) || at(la + 1, c) || at(la - 1, c) || [-1, 1].some((d) => [la, la + 1].some((l) => { const n = at(l, c + d); return n && paired[n.id]; }));
          if (bad) continue;
          place(a, c, lift); place(b, c, -lift); paired[a.id] = paired[b.id] = 1; pairs.push([a.id, b.id, f.id]); break;
        }
      }
      for (const s of here) {
        if (paired[s.id]) continue; const l = li.get(s.line);
        for (let c = 0; ; c++) { const below = at(l + 1, c); if (at(l, c) || (below && paired[below.id] && pos[below.id].o > 0)) continue; place(s, c); break; }
      }
      const n = Math.max(1, ...here.map((s) => pos[s.id].c - start + 1)); zones.push({ ...f, from: start, to: start + n - 1 }); start += n;
    }
    return { pos, pairs, zones, cols: start };
  };

  const wrap = (s, m, cut = 16) => { const o = ['']; for (const w of s.split(/\s+/)) { const c = o[o.length - 1]; if (c && (c + ' ' + w).length > m) o.push(w); else o[o.length - 1] = c ? c + ' ' + w : w; } return o.slice(0, 3).map((x) => (x.length > cut ? x.slice(0, cut - 1) + '…' : x)); };
  const tx = (ls, x, y, c, a, h) => `<text class="${c}" text-anchor="${a}">${ls.map((s, i) => `<tspan x="${x}" y="${y + i * h}">${esc(s)}</tspan>`).join('')}</text>`;
  const round = (q, r) => { let d = 'M' + q[0]; for (let i = 1; i < q.length - 1; i++) { const a = q[i - 1], b = q[i], c = q[i + 1], u = Math.hypot(b[0] - a[0], b[1] - a[1]), v = Math.hypot(c[0] - b[0], c[1] - b[1]); if (!u || !v) continue; const k = Math.min(r, u / 2, v / 2); d += `L${b[0] + ((a[0] - b[0]) * k) / u} ${b[1] + ((a[1] - b[1]) * k) / u}Q${b} ${b[0] + ((c[0] - b[0]) * k) / v} ${b[1] + ((c[1] - b[1]) * k) / v}`; } return d + (q.length > 1 ? 'L' + q[q.length - 1] : ''); };

  // Dibuja el plano en `svg`. Devuelve las posiciones en píxeles y los recorridos de los trenes.
  A.drawMap = (svg, p, { width, mini = false }) => {
    const { pos, pairs, zones, cols } = A.layout(p), nl = p.lines.length, zg = mini ? 4 : 16;
    const need = 206 + zones.length * zg + Math.max(0, cols - 1) * 70, hz = mini || width >= need;
    const W = mini ? Math.max(300, Math.min(width || 900, 1300)) : hz ? width : Math.max(width, 188 + (nl - 1) * 100);
    const lane = mini ? (W < 520 ? 24 : 34) : hz ? 112 : nl > 1 ? (W - 216) / (nl - 1) : 0, gap = hz ? zg : 58, top = mini ? 20 : hz ? 86 : 92, lead = mini ? 14 : hz ? 140 : top;
    const step = hz ? (W - lead - (mini ? 14 : 58) - (zones.length - 1) * gap) / Math.max(1, cols - 1) : 66;
    const H = hz ? top + (nl - 1) * lane + (mini ? 20 : 66) : top + (cols - 1) * step + (zones.length - 1) * gap + 50;
    const zi = (c) => zones.findIndex((z) => c <= z.to), M = (c) => lead + c * Math.min(step, 150) + zi(c) * gap, C = (l) => (hz ? top : 96) + l * lane, xy = (m, c) => (hz ? [m, c] : [c, m]);
    const P = {}; for (const s of p.stops) { const q = pos[s.id], m = M(q.c), c = C(q.l + q.o), [x, y] = xy(m, c); P[s.id] = { x, y, m, c, o: q.o, l: q.l, col: q.c }; }
    let o = ''; const bounds = [];
    zones.forEach((z, i) => {
      const a = M(z.from), b = M(z.to), e = i ? (a + M(zones[i - 1].to)) / 2 : 0; bounds.push({ id: z.id, from: e });
      if (mini) { if (i) o += `<path d="M${e} 4V${H - 4}" class="zl"/>`; return; }
      if (i) o += `<path d="${hz ? `M${e} 8V${H}` : `M0 ${e - 2}H${W}`}" class="zl"/>`;
      const fit = Math.max(9, Math.floor((b - a + step) / 8)), nm = hz ? wrap(z.name, fit, Math.max(16, fit)) : [z.name];
      o += `<g class="z" data-z="${esc(z.id)}" role="button" tabindex="0" aria-label="${tr('Filtrar tramo: {0}', esc(z.name))}">${hz ? `<rect x="${e}" y="2" width="${Math.max(60, Math.min(190, b - a + step - 8))}" height="40" fill="transparent"/>` + tx(nm.slice(0, 2), i ? e + 12 : 4, 20, '', 'start', 17) : `<rect x="0" y="${i ? e : 0}" width="200" height="34" fill="transparent"/>` + tx(nm, 0, i ? e + 18 : 18, '', 'start', 17)}</g>`;
    });
    const tracks = {};
    p.lines.forEach((l, n) => {
      const q = p.stops.filter((s) => s.line === l.id).map((s) => P[s.id]).sort((a, b) => a.m - b.m); if (!q.length) return;
      const v = [[q[0].x, q[0].y]];
      for (let i = 1; i < q.length; i++) { const a = q[i - 1], b = q[i], g = Math.abs(b.c - a.c), r = b.m - a.m, e = hz ? (mini ? 4 : 20) : 4; if (g > 1) { const s = b.o ? Math.max(0, r - g - e) : Math.min(e, Math.max(0, r - g)); v.push(xy(a.m + s, a.c), xy(Math.min(a.m + s + g, b.m), b.c)); } v.push([b.x, b.y]); }
      const w = v.filter((c, i) => !i || Math.hypot(c[0] - v[i - 1][0], c[1] - v[i - 1][1]) > 0.5);
      o += `<path class="l" data-l="${esc(l.id)}" style="--n:${n};stroke:var(--l${n})" pathLength="1" stroke-dasharray="1 0" d="${round(w, mini ? 6 : 15)}"/>`;
      if (!mini) { const f = q[0], k = wrap(l.name, hz ? 14 : 12); o += hz ? tx(k, f.m - 24, f.c + 5 - (k.length - 1) * 8.5, 't ln', 'end', 17) : tx(k, f.c + (f.o > 0 ? 14 : f.o < 0 ? -14 : 0), f.m - 24 - (k.length - 1) * 16, 't ln', f.o > 0 ? 'end' : f.o < 0 ? 'start' : 'middle', 16); }
      tracks[l.id] = n;
    });
    for (const [a, b] of pairs) o += `<g class="x" style="--n:${P[a].col}"><path d="M${P[a].x} ${P[a].y}L${P[b].x} ${P[b].y}" class="xo"/><path d="M${P[a].x} ${P[a].y}L${P[b].x} ${P[b].y}" class="xi"/></g>`;
    if (!mini) for (const id in tracks) o += `<g class="tn" data-t="${esc(id)}"><rect x="-13" y="-4.6" width="26" height="9.2" rx="4.6" style="stroke:var(--l${tracks[id]})"/></g>`;
    const boxes = []; const hit = (b) => boxes.reduce((n, c) => n + Math.max(0, Math.min(b[2], c[2]) - Math.max(b[0], c[0])) * Math.max(0, Math.min(b[3], c[3]) - Math.max(b[1], c[1])), 0);
    for (const id in P) boxes.push([P[id].x - 15, P[id].y - 15, P[id].x + 15, P[id].y + 15]);
    for (const s of p.stops.slice().sort((a, b) => Math.abs(P[b.id].o) - Math.abs(P[a.id].o) || P[a.id].col - P[b.id].col)) {
      const q = P[s.id], { x, y } = q, k = `var(--l${q.l})`; let label = '';
      if (!mini) {
        const opts = hz ? (q.o ? [q.o > 0] : [false, true]) : [q.o > 0]; let best = null;
        for (const alt of opts) {
          const ls = wrap(s.name, hz ? 12 : q.o ? 12 : lane < 114 ? 9 : 14), w = Math.max(...ls.map((t) => t.length)) * 6.9, h = ls.length * (hz ? 16 : 15);
          const bx = hz ? [x - w / 2, alt ? y - 19 - h : y + 17, x + w / 2, alt ? y - 19 : y + 19 + h] : alt ? [x - 19 - w, y - h / 2, x - 19, y + h / 2] : [x + 19, y - h / 2, x + 19 + w, y + h / 2];
          const c = hit(bx); if (!best || c < best.c) best = { c, bx, svg: hz ? tx(ls, x, alt ? y - 22 - (ls.length - 1) * 16 : y + 31, 't', 'middle', 16) : tx(ls, alt ? x - 19 : x + 19, y + 5 - (ls.length - 1) * 7.5, 't', alt ? 'end' : 'start', 15) };
        }
        boxes.push(best.bx); label = best.svg;
      }
      o += mini ? `<circle class="m st-${s.status}" style="--k:${k}" cx="${x}" cy="${y}" r="6.5"/>` : `<g class="s" data-i="${esc(s.id)}" style="--n:${q.col};--k:${k}" role="button" tabindex="0" aria-label="${A.nn(s)}, ${esc(s.title)}. ${A.STATUS[s.status]}. ${esc(p.lines[q.l].name)}"><circle class="hit" cx="${x}" cy="${y}" r="22"/><g class="d"><circle cx="${x}" cy="${y}" r="14.5" class="bg"/><circle cx="${x}" cy="${y}" r="12.5" class="dot st-${s.status}"/><text class="n st-${s.status}" x="${x}" y="${y + 4.4}">${A.nn(s)}</text></g>${label}</g>`;
    }
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); if (!mini) { svg.setAttribute('width', W); svg.setAttribute('height', H); } svg.innerHTML = o;
    return { P, hz, W, H, bounds, laneOf: (x, y) => Math.max(0, Math.min(nl - 1, Math.round(((hz ? y - top : x - 96) / (lane || 1))))), zoneOf: (x, y) => { const m = hz ? x : y; return bounds.filter((b) => m >= b.from).pop().id; }, orderOf: (x, y) => (hz ? x : y) };
  };
})();

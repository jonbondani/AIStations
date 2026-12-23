// Dónde se guardan los planos. Detecta el entorno: servidor propio, artefacto de Claude o solo este navegador.
(() => {
  const A = globalThis.AIS, tr = A.tr, KEY = 'aistations.';
  const ls = { get(k) { try { return JSON.parse(localStorage.getItem(KEY + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); return true; } catch { return false; } }, del(k) { try { localStorage.removeItem(KEY + k); } catch {} } };
  A.ls = ls;
  class StoreError extends Error { constructor(code, message, current) { super(message); this.code = code; this.current = current; } }
  A.StoreError = StoreError;

  const local = () => {
    const ids = () => ls.get('ids') || [];
    return { kind: 'local', async list() { return ids().map((id) => ls.get('p.' + id)).filter(Boolean).map((p) => ({ id: p.id, org: p.org })); }, async get(id) { const p = ls.get('p.' + id); return p ? A.normalize(p) : null; },
      async put(p) { const n = { ...p, rev: p.rev + 1, updatedAt: new Date().toISOString() }; if (!ls.set('p.' + p.id, n) || !ls.set('ids', [...new Set([...ids(), p.id])])) throw new StoreError('full', tr('El navegador no deja guardar más datos. Descarga el plano desde Ajustes.')); return n; },
      async del(id) { ls.del('p.' + id); ls.set('ids', ids().filter((x) => x !== id)); }, watch() { return () => {}; } };
  };

  const server = () => {
    let key = ''; try { key = sessionStorage.getItem(KEY + 'key') || ''; } catch {}
    const call = async (path, o = {}) => {
      let r; try { r = await fetch(path, { ...o, cache: 'no-store', headers: { ...(key ? { Authorization: 'Bearer ' + key } : {}), ...(o.body ? { 'Content-Type': 'application/json' } : {}) } }); } catch { throw new StoreError('offline', tr('No hay conexión con el servidor de AIStations.')); }
      const d = await r.json().catch(() => null); if (r.ok) return d;
      throw new StoreError({ 401: 'auth', 403: 'auth', 404: 'none', 409: 'conflict' }[r.status] || 'error', (d && d.error && tr(d.error)) || tr('El servidor ha respondido con un error {0}.', r.status), d && d.current);
    };
    return { kind: 'server', setKey(k) { key = k; try { sessionStorage.setItem(KEY + 'key', k); } catch {} }, list: () => call('api/projects'), async get(id) { try { return A.normalize(await call('api/projects/' + id)); } catch (e) { if (e.code === 'none') return null; throw e; } },
      put: (p, base) => call('api/projects/' + p.id, { method: 'PUT', body: JSON.stringify({ base, doc: p }) }), del: (id) => call('api/projects/' + id, { method: 'DELETE' }),
      watch(id, cb) { const f = async () => { if (document.hidden) return; try { const p = await this.get(id); if (p) cb(p); } catch {} }; addEventListener('focus', f); const t = setInterval(f, 30000); return () => { removeEventListener('focus', f); clearInterval(t); }; } };
  };

  // En un artefacto, cada plano es un documento de `projects` y su resumen en texto queda en `status`, para que Claude lo lea de un vistazo.
  const claudeDb = (db, canWrite) => {
    const wrapErr = (e) => new StoreError(e && e.code === 'invalid_argument' ? 'ro' : 'error', e && e.code === 'invalid_argument' ? tr('No tienes permiso para editar este plano.') : tr('No se ha podido guardar. Comprueba la conexión.'));
    const plain = (p) => JSON.parse(JSON.stringify(p));
    return { kind: 'claude', readOnly: canWrite === false, async list() { const s = await db.collection('projects').get(); return s.docs.map((d) => ({ id: d.id, org: String(d.data().org || '') })); },
      async get(id) { const s = await db.doc('projects/' + id).get(); return s.exists ? A.normalize(plain(s.data())) : null; },
      async put(p, base) { try { const cur = await db.doc('projects/' + p.id).get(); if (cur.exists && !cur.metadata.fromCache && cur.data().rev !== base) throw new StoreError('conflict', tr('Otra persona ha guardado antes.'), A.normalize(plain(cur.data()))); const n = { ...p, rev: base + 1, updatedAt: new Date().toISOString() }; await db.doc('projects/' + p.id).set(plain(n)); await db.doc('status/' + p.id).set({ organizacion: n.org, actualizado: n.updatedAt, informe: A.report(n) }); return n; } catch (e) { throw e instanceof StoreError ? e : wrapErr(e); } },
      async del(id) { try { await db.doc('projects/' + id).delete(); await db.doc('status/' + id).delete(); } catch (e) { throw wrapErr(e); } },
      watch(id, cb) { return db.doc('projects/' + id).onSnapshot((s) => { if (s.exists && !s.metadata.fromCache && !s.metadata.hasPendingWrites) { try { cb(A.normalize(plain(s.data()))); } catch {} } }, () => {}); } };
  };

  const timeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(undefined), ms))]);
  A.openStore = async () => {
    if (globalThis.claude && typeof claude.use === 'function') {
      const db = await timeout(claude.use('db'), 12000).catch(() => null);
      if (db) { const u = await timeout(claude.use('user'), 4000).catch(() => null); let w = null; try { w = u ? await timeout(u.can('data.write'), 4000) : null; } catch {} return claudeDb(db, w === undefined ? null : w); }
      return Object.assign(local(), { degraded: true });
    }
    if (/^https?:$/.test(location.protocol)) { try { const r = await timeout(fetch('api/ping', { cache: 'no-store' }), 2500), d = r && r.ok ? await r.json() : null; if (d && d.app === 'aistations') return Object.assign(server(), { gov: !!d.gobernanza }); } catch {} }
    return local();
  };

  // Gobernanzas guardadas por el generador en este mismo navegador (solo si comparten dirección web).
  A.foundGovs = () => {
    const out = []; try { const orgs = JSON.parse(localStorage.getItem('aigov.orgs') || '{}') || {}; for (const id of new Set(['main', ...Object.keys(orgs)])) { const v = localStorage.getItem(id === 'main' ? 'aigov.state' : `aigov.o.${id}.state`); if (!v) continue; try { const g = A.parseGov(v); out.push(g); } catch {} } } catch {} return out;
  };
})();

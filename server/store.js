// Un archivo JSON por plano. Escribe en un temporal y renombra, para no dejar nunca un archivo a medias.
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import '../src/catalog.js';
import '../src/en.js';
import '../src/core.js';
const A = globalThis.AIS;
export const validId = (id) => /^[a-z0-9_-]{1,60}$/.test(id);

export class Conflict extends Error { constructor(current) { super('conflict'); this.current = current; } }

export function fileStore(dir) {
  const path = (id) => join(dir, `${id}.json`);
  let queue = Promise.resolve();
  const serial = (fn) => { const r = queue.then(fn, fn); queue = r.catch(() => {}); return r; };
  const get = async (id) => { if (!validId(id)) return null; try { return A.normalize(JSON.parse(await readFile(path(id), 'utf8'))); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
  return {
    get,
    async list() {
      let files = []; try { files = await readdir(dir); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      const out = [];
      for (const f of files.filter((x) => x.endsWith('.json') && validId(x.slice(0, -5))).sort()) { try { const p = await get(f.slice(0, -5)); if (p) out.push(p); } catch (e) { console.error(`[datos] ${f}: ${e.message}`); } }
      return out;
    },
    // base = revisión que tenía quien guarda. Si otro ha guardado antes, se rechaza en lugar de pisarlo.
    put: (id, doc, base) => serial(async () => {
      const cur = await get(id), p = A.normalize({ ...doc, id });
      if (cur && cur.rev !== base) throw new Conflict(cur);
      p.rev = (cur ? cur.rev : 0) + 1; p.updatedAt = new Date().toISOString();
      await mkdir(dir, { recursive: true }); const tmp = `${path(id)}.${process.pid}.tmp`;
      await writeFile(tmp, JSON.stringify(p, null, 1), { mode: 0o600 }); await rename(tmp, path(id)); return p;
    }),
    del: (id) => serial(() => (validId(id) ? rm(path(id), { force: true }) : null))
  };
}

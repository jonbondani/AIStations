#!/usr/bin/env node
// Conector por entrada y salida estándar, para asistentes que arrancan los MCP como un programa (Claude Desktop, por ejemplo).
// Lee de la carpeta de datos o, con AISTATIONS_FILE, de un plano descargado desde Ajustes. No necesita el servidor arrancado.
import { createInterface } from 'node:readline';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle } from './mcp.js';
import { fileStore } from './store.js';
const { AISTATIONS_FILE: file, AISTATIONS_DATA: dir } = process.env;
const store = fileStore(dir || join(dirname(fileURLToPath(import.meta.url)), '..', 'data'));
const load = file ? async () => [globalThis.AIS.normalize(JSON.parse(await readFile(file, 'utf8')))] : () => store.list();
let chain = Promise.resolve();
createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return;
  chain = chain.then(async () => {
    let msg; try { msg = JSON.parse(line); } catch { process.stdout.write('{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"JSON no válido."}}\n'); return; }
    const r = await handle(msg, load); if (r) process.stdout.write(JSON.stringify(r) + '\n');
  }).catch((e) => console.error('[mcp]', e));
});

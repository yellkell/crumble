// Plays the ending in a bundled build that keeps the test hooks. usage: node tests/built.mjs <folder>
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';
import finale from './finale.mjs';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const root = process.argv[2];
const server = createServer(async (q, r) => {
  const path = new URL(q.url, 'http://x').pathname; const f = path === '/' ? 'index.html' : path.slice(1);
  try { const b = await readFile(join(root, f)); r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage(); const bad = []; page.on('pageerror', (e) => bad.push(String(e))); page.on('console', (m) => m.type() === 'error' && bad.push(m.text().slice(0, 200)));
  await page.goto(`http://127.0.0.1:${server.address().port}/?desktop`);
  for (const x of await finale({ frame: page, page })) console.log(JSON.stringify(x).slice(0, 260));
  console.log('errors:', JSON.stringify(bad));
} finally { await browser.close(); server.close(); }

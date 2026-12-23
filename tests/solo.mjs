// Opens public pages in a plain browser, with no dev server. usage: node tests/solo.mjs menu <url> | game <url>
import { chromium } from 'playwright';
const [what, url] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  if (what === 'menu') {
    const out = [];
    for (const [n, width, height] of [['m_desk', 1200, 700], ['m_phone', 390, 780]]) {
      const p = await browser.newPage({ viewport: { width, height } }); const bad = [];
      p.on('pageerror', (e) => bad.push(String(e))); p.on('response', (r) => r.status() >= 400 && bad.push(`${r.status()} ${r.url()}`));
      await p.goto(url, { waitUntil: 'load' }); await p.waitForTimeout(1200); await p.screenshot({ path: `tests/out/${n}.png` });
      const icon = await p.evaluate(() => document.querySelector('[data-app-id=crumble] img').naturalWidth);
      const order = await p.evaluate(() => [...document.querySelectorAll('#apps-grid > .app-card .app-name')].map((e) => e.textContent));
      if (url.startsWith('http')) { await p.click('[data-app-id=crumble]'); await p.waitForTimeout(2500); }
      out.push({ n, icon, order, bad, wentTo: browser.contexts().flatMap((c) => c.pages()).map((q) => q.url()) }); await p.close();
    }
    console.log(JSON.stringify(out, null, 1));
  } else {
    const { default: play } = await import('./live.mjs');
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    for (const x of await play({ page, url })) console.log(JSON.stringify(x).slice(0, 300));
  }
} finally { await browser.close(); }

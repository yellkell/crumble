import { ready } from './lib.mjs';
// Level the whole city on desktop, then photograph the ending stage by stage.
export const LEVEL = () => {
  const d = window.crumble;
  for (const b of d.city.buildings.filter((b) => !b.down)) for (let i = 0; i <= b.nx; i++) for (let k = 0; k <= b.nz; k++) d.explode(b.ox + i * 4, 2, b.oz + k * 4);
};
export default async ({ frame, page }) => {
  await page.setViewportSize({ width: 1280, height: 720 }); await ready({ frame }); const log = [];
  await frame.evaluate(() => { localStorage.removeItem('crumble.best'); window.crumbleFinale.best.score = window.crumbleFinale.best.seconds = 0; history.replaceState(null, '', '?desktop'); navigator.xr.dispatchEvent(new Event('devicechange')); });
  await frame.waitForFunction(() => document.getElementById('play').textContent === 'Play');
  await frame.addStyleTag({ content: 'body:not(.playing) #title{display:flex!important}' }); await frame.click('#play'); await frame.waitForTimeout(300);
  const st = (l) => frame.evaluate((l) => { const f = window.crumbleFinale, d = window.crumble; return { l, stage: f.stage, t: +f.t.toFixed(2), pace: +d.pace.toFixed(2), sec: +f.seconds.toFixed(1), shots: f.shots, score: Math.round(d.score), down: d.city.buildings.filter(b => b.down).length, bodies: d.bodyCount, trigger: f.trigger, best: { ...f.best } }; }, l).then((s) => log.push(s));
  // Two real shots start the clock.
  for (let i = 0; i < 2; i++) { await frame.evaluate(() => { window.crumblePlayer.mouse.firePressed = true; }); await frame.waitForTimeout(600); }
  await st('two shots');
  await frame.evaluate(LEVEL);
  await frame.waitForFunction(() => window.crumbleFinale.stage !== 'play', null, { timeout: 30000 }).catch(() => {});
  await st('last one down');
  for (const [n, t] of [['f0', 1], ['f1', 2.7], ['f2', 4.4], ['f2b', 6]]) { await frame.waitForFunction((t) => window.crumbleFinale.t > t, t); await st(n); await page.screenshot({ path: `tests/out/${n}.png` }); }
  await frame.waitForFunction(() => window.crumbleFinale.stage === 'page', null, { timeout: 15000 }).catch(() => {}); await frame.waitForTimeout(500);
  await st('page'); await page.screenshot({ path: 'tests/out/f3.png' });
  log.push(await frame.evaluate(() => ({ results: window.crumbleFinale.results, saved: localStorage.getItem('crumble.best'), label: document.getElementById('results').getAttribute('aria-label') })));
  // Y opens the site; a click closes the page without firing; R rebuilds and starts a fresh run.
  await frame.evaluate(() => { window.__opened = []; window.crumbleFinale.openSite = (here) => window.__opened.push(here ? 'same tab' : 'new tab'); });
  const click = () => frame.evaluate(async () => { const m = window.crumblePlayer.mouse; m.fire = m.firePressed = true; await new Promise((r) => setTimeout(r, 120)); m.fire = false; });
  const rockets = () => frame.evaluate(() => window.crumbleWeapons.rockets.filter((r) => r.live).length);
  await frame.waitForTimeout(500); await click(); await frame.waitForTimeout(80); log.push({ rocketsFromClosingClick: await rockets() }); await st('closed'); await page.screenshot({ path: 'tests/out/f4.png' });
  await click(); log.push({ rocketsFromNextClick: await rockets() });
  await frame.evaluate(() => window.crumbleFinale.open()); await frame.waitForTimeout(950); await page.keyboard.press('KeyY', { delay: 80 }); await frame.waitForTimeout(100); log.push(await frame.evaluate(() => ({ opened: window.__opened, page: document.body.className })));
  await frame.evaluate(() => window.crumbleFinale.open()); await frame.waitForTimeout(300); await page.keyboard.down('KeyR'); await frame.waitForTimeout(450); await page.screenshot({ path: 'tests/out/f5.png' }); await frame.waitForTimeout(400); await page.keyboard.up('KeyR');
  await frame.waitForTimeout(2200); await st('rebuilt'); await page.screenshot({ path: 'tests/out/f6.png' });
  log.push(await frame.evaluate(() => ({ cls: document.body.className, bestKept: localStorage.getItem('crumble.best') })));
  return log;
};

import { ready, stat } from './lib.mjs';
// Main-thread time per frame for the game's own systems, idle and mid-collapse.
export default async ({ frame }) => {
  await ready({ frame });
  await frame.evaluate(() => {
    window.__c = {};
    for (const [n, s] of [['destruction', window.crumble], ['player', window.crumblePlayer], ['weapons', window.crumbleWeapons]]) {
      const u = s.update.bind(s); window.__c[n] = [];
      s.update = (a, b) => { const t = performance.now(); u(a, b); window.__c[n].push(performance.now() - t); };
    }
  });
  const read = (l) => frame.evaluate((l) => { const o = { l }; for (const n in window.__c) { const a = window.__c[n].splice(0).sort((x, y) => x - y); o.frames = a.length; o[n] = ['avg ' + (a.reduce((p, q) => p + q, 0) / a.length).toFixed(2), 'p95 ' + a[(a.length * .95) | 0]?.toFixed(2), 'max ' + a[a.length - 1]?.toFixed(2)].join(', '); } return o; }, l);
  const log = [];
  await frame.waitForTimeout(2000); log.push(await read('idle'));
  for (const s of [[-10.3, 2, -14.5], [-14.5, 2, -10.3], [-10.4, 2, -10.4], [-18.5, 2, -10.3], [-10.3, 2, -18.5]]) { await frame.evaluate((s) => window.crumble.explode(...s), s); await frame.waitForTimeout(500); }
  log.push(await read('shots'));
  for (let i = 0; i < 4; i++) { await frame.waitForTimeout(1500); const s = await stat(frame, 's'); log.push({ ...(await read('collapse ' + i)), bodies: s.bodies, lost: s.lost }); }
  await frame.waitForTimeout(6000); await read(''); await frame.waitForTimeout(1500); const s = await stat(frame, 's'); log.push({ ...(await read('settled')), bodies: s.bodies });
  return log;
};

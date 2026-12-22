import { ready, stat } from './lib.mjs';
export default async ({ frame, page }) => {
  await ready({ frame });
  const log = [];
  await page.screenshot({ path: 'tests/out/b0.png' });
  const shots = [[-10.3, 2, -14.5], [-14.5, 2, -10.3], [-10.4, 2, -10.4], [-18.5, 2, -10.3], [-10.3, 2, -18.5]];
  for (let i = 0; i < shots.length; i++) {
    await frame.evaluate((s) => window.crumble.explode(...s), shots[i]);
    await frame.waitForTimeout(150);
    if (i === 2) await page.screenshot({ path: 'tests/out/b1.png' });
    await frame.waitForTimeout(450);
  }
  await page.screenshot({ path: 'tests/out/b2.png' }); log.push(await stat(frame, 'shots'));
  let k = 3;
  for (let i = 0; i < 30 && k < 6; i++) { await frame.waitForTimeout(500); const s = await stat(frame, 's' + i); log.push(s);
    if ((k === 3 && s.lost > 0.25) || (k === 4 && s.lost > 0.8) || (k === 5 && i > 16)) await page.screenshot({ path: `tests/out/b${k++}.png` }); }
  return log;
};

import { ready } from './lib.mjs';
export default async ({ frame, page }) => {
  await ready({ frame });
  await frame.evaluate(() => window.crumble.explode(-10, 5, -10));
  for (const [i, ms] of [[0, 40], [1, 130], [2, 350], [3, 900]]) { await frame.waitForTimeout(ms); await page.screenshot({ path: `tests/out/f${i}.png` }); }
  return 'done';
};

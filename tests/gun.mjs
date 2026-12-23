// The charge thrower on desktop, wide window and square.
import { ready } from './lib.mjs';
export default async ({ frame, page }) => {
  await ready({ frame });
  await frame.evaluate(() => { document.body.classList.add('playing'); window.crumblePlayer.keys.add('Digit2'); });
  await frame.waitForTimeout(900);
  await page.screenshot({ path: 'tests/out/gun_flat.png' });
};

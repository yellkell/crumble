import { ready } from './lib.mjs';
export default async ({ frame, page }) => {
  await ready({ frame });
  const out = [];
  const view = async (name, x, y, z, yaw, pitch, wait = 300) => {
    await frame.evaluate(([x, y, z, yaw, pitch]) => {
      const p = window.crumbleWorld.getSystem(window.crumble.constructor) && window.crumblePlayer;
      p.player.position.set(x, y, z); p.yaw = yaw; p.pitch = pitch; p.vel.set(0, 0, 0);
    }, [x, y, z, yaw, pitch]);
    await frame.waitForTimeout(wait);
    await page.screenshot({ path: `tests/out/${name}.png` });
    out.push(await frame.evaluate(() => window.crumblePlayer.player.position.toArray().map(v => +v.toFixed(2))));
  };
  await view('v0', 9, 0.15, 9, Math.PI / 4, 0.05);
  await view('v1', -2, 0, -4, 0.9, 0.35);
  await view('v2', -18, 21.6, -18, -Math.PI * 0.75, -0.45);
  await view('v3', 2, 0, 0, -0.75, 0.15);
  await view('v4', 0, 0, -4, Math.PI * 0.78, 0.3);
  await view('v5', -14, 3.8, -14, Math.PI * 0.4, 0);
  return out;
};

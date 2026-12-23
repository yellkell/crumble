// Desktop: views of the outer city from the ground, a roof and a high tower, plus the box count.
import { ready } from './lib.mjs';
export default async ({ frame, page }) => {
  await ready({ frame });
  const out = [];
  const v = [['t0', 8.6, 0.15, 8.6, 0.79, 0.12], ['t1', 0, 0, 30, 3.14, 0.2], ['t2', 40, 0.15, 40, -2.36, 0.35], ['t3', -16, 21.4, -16, 2.4, 0.0]];
  for (const [n, x, y, z, yaw, pitch] of v) {
    await frame.evaluate(([x, y, z, yaw, pitch]) => { const p = window.crumblePlayer; p.player.position.set(x, y, z); p.yaw = yaw; p.pitch = pitch; p.vel.set(0, 0, 0); }, [x, y, z, yaw, pitch]);
    await frame.waitForTimeout(350); await page.screenshot({ path: `tests/out/${n}.png` });
  }
  // On top of the nearest outer tower, looking back at the hotel, then outwards.
  const top = await frame.evaluate(async () => {
    const m = await import('/src/city/scenery.ts'); const p = window.crumblePlayer;
    const t = m.SKYLINE.filter((b) => b[3] > 5 && b[4] === 0.4).sort((a, b) => Math.hypot(a[0], a[2]) - Math.hypot(b[0], b[2]))[3];
    p.player.position.set(t[0] + 3, t[1] + 0.5, t[2] + 3); p.vel.set(0, 0, 0); p.yaw = Math.atan2(t[0], t[2]); p.pitch = -0.1;
    return { boxes: m.SKYLINE.length, tower: t.map((n) => +n.toFixed(1)) };
  });
  await frame.waitForTimeout(500); await page.screenshot({ path: 'tests/out/t4.png' });
  out.push(top, await frame.evaluate(() => ({ stood: window.crumblePlayer.player.position.y, ground: window.crumblePlayer.grounded })));
  await frame.evaluate(() => { window.crumblePlayer.yaw += 3.14; }); await frame.waitForTimeout(350); await page.screenshot({ path: 'tests/out/t5.png' });
  return out;
};

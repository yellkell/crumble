// The three rooftop signs up close, then a rocket's blast on the FF2 one.
import { ready } from './lib.mjs';
export default async ({ frame, page }) => {
  await ready({ frame });
  const view = async (name, x, y, z, yaw, pitch) => {
    await frame.evaluate(([x, y, z, yaw, pitch]) => {
      const p = window.crumblePlayer; p.player.position.set(x, y, z); p.yaw = yaw; p.pitch = pitch; p.vel.set(0, 0, 0);
    }, [x, y, z, yaw, pitch]);
    await frame.waitForTimeout(120);
    await page.screenshot({ path: `tests/out/${name}.png` });
  };
  await view('d0', 9, 0.15, 9, Math.PI / 4, 0.05);
  await view('d1', -24, 14, -2, 0.73, 0.02);
  await view('d2', 20, 10, -2, -0.84, 0.03);
  await view('d3', 0, 14, -4, -0.8, 0.12);
  const before = await frame.evaluate(() => { const d = window.crumble, c = d.city; const id = [...c.x.keys()].find((i) => c.batches[c.batch[i]].def.debris === 0xff5a1f); d.explode(c.x[id], c.y[id], c.z[id], 3.4, 190); return { id, status: c.status[id] }; });
  await view('d4', 20, 10, -2, -0.84, 0.03);
  await frame.waitForTimeout(700);
  await view('d5', 20, 10, -2, -0.84, 0.03);
  return [before, await frame.evaluate((id) => ({ after: window.crumble.city.status[id], names: window.crumble.city.buildings.map((b) => b.name) }), before.id)];
};

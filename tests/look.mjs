// Stills of the comic look: menu, weapons, a blast as it blooms, and a collapse.
import { ready } from './lib.mjs';
export default async ({ frame, page }) => {
  await frame.waitForFunction(() => !!window.crumble, null, { timeout: 30000 });
  await frame.waitForTimeout(1200);
  await page.screenshot({ path: 'tests/out/l_menu.png' });
  await ready({ frame });
  await frame.evaluate(() => { document.body.classList.add('playing'); });
  const view = (x, y, z, yaw, pitch) => frame.evaluate(([x, y, z, yaw, pitch]) => {
    const p = window.crumblePlayer; p.player.position.set(x, y, z); p.yaw = yaw; p.pitch = pitch; p.vel.set(0, 0, 0);
  }, [x, y, z, yaw, pitch]);
  const shot = (n) => page.screenshot({ path: `tests/out/l_${n}.png` });
  await view(5, 0, 5, 0.75, 0.16);
  await frame.waitForTimeout(300);
  await shot('rocket');
  await frame.evaluate(() => { for (const e of window.crumbleWeapons.queries.game.entities) window.crumblePlayer.keys.add('Digit2'); });
  await frame.waitForTimeout(700);
  await shot('thrower');
  await frame.evaluate(() => { const k = window.crumblePlayer.keys; k.delete('Digit2'); k.add('Digit1'); });
  await frame.waitForTimeout(300);
  await frame.evaluate(() => { window.crumblePlayer.keys.delete('Digit1'); window.crumble.explode(-10.4, 2, -14, 3.4, 190); });
  await frame.waitForTimeout(60);
  await shot('blast1');
  await frame.waitForTimeout(250);
  await shot('blast2');
  await frame.evaluate(() => { const d = window.crumble; for (let i = 0; i < 5; i++) d.explodeLater(0.1 + i * 0.35, -10.5 - (i % 3) * 4, 2, -10.5 - (i > 2 ? 4 : 0), 3.9, 290); });
  await frame.waitForTimeout(2600);
  await shot('fall1');
  await frame.waitForTimeout(900);
  await shot('fall2');
  return await frame.evaluate(() => ({ calls: window.crumbleWorld.renderer.info.render.calls, tris: window.crumbleWorld.renderer.info.render.triangles }));
};

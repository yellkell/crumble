// The bazooka's eyes at rest and through one shot. Time is stepped by hand so each frame is exact.
import { ready } from './lib.mjs';
export default async ({ frame, page }) => {
  await ready({ frame });
  await frame.evaluate(() => {
    document.body.classList.add('playing');
    const w = window.crumbleWeapons, e = w.eyes; e.__u = e.update.bind(e); e.blinkIn = e.glanceIn = 99;
    e.update = (dt, v) => { e.blinkIn = e.glanceIn = 99; if (e.__at !== undefined) e.since = e.__at; e.__u(0, v); };
  });
  const out = [];
  for (const [n, at] of [['rest', 9], ['shock', 0.12], ['squint', 0.7]]) {
    await frame.evaluate((at) => { window.crumbleWeapons.eyes.__at = at; }, at);
    await frame.waitForTimeout(150);
    await page.screenshot({ path: `tests/out/y_${n}.png` });
    out.push(await frame.evaluate((n) => {
      // Angle between where each eye points and where the viewer is.
      const w = window.crumbleWeapons, v = window.crumblePlayer.viewer, V = v.position.constructor, head = v.getWorldPosition(new V());
      return [n, ...w.eyes.eyes.map((e) => { const p = e.look.getWorldPosition(new V()), f = new V(0, 0, 1).applyQuaternion(e.look.getWorldQuaternion(v.quaternion.clone())); return +(f.angleTo(head.clone().sub(p)) * 57.3).toFixed(1); })].join(' ');
    }, n));
  }
  // A real click must set it off.
  await frame.evaluate(() => { const e = window.crumbleWeapons.eyes; e.update = e.__u; e.since = 9; const p = window.crumblePlayer; p.locked = true; p.mouse.fire = p.mouse.firePressed = true; });
  await frame.waitForTimeout(90);
  out.push(await frame.evaluate(() => { const p = window.crumblePlayer; p.mouse.fire = p.mouse.firePressed = false; return { shockAfterFiring: +window.crumbleWeapons.eyes.shock.toFixed(2) }; }));
  return out;
};

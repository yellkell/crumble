// How deep each eye sinks into the visible part of the bazooka through one shot, in millimetres, plus close-ups.
// The tank under an eye does not count: it is hidden inside the socket's rim.
import { ready } from './lib.mjs';
export default async ({ frame, page }) => {
  await ready({ frame });
  const out = await frame.evaluate(async () => {
    const A = await import('/src/systems/arsenal.ts'), e = window.crumbleWeapons.eyes, p = A.launcher().getAttribute('position');
    document.body.classList.add('playing');
    e.__u = e.update.bind(e); e.update = (dt, v) => { e.blinkIn = e.glanceIn = 99; e.since = e.__at ?? 9; e.__u(0, v); };
    const v = window.crumblePlayer.viewer.getWorldPosition(window.crumblePlayer.viewer.position.clone()), rows = [];
    for (const at of [9, 0.02, 0.06, 0.12, 0.2, 0.28, 0.34, 0.42, 0.6, 0.8, 1.1, 1.3]) {
      e.__at = at; e.update(0, v); let deep = 0;
      let fixed = 0;
      for (const eye of e.eyes) {
        const c = eye.look.position, r = (A.EYE.r + 0.003) * eye.look.scale.x;
        const out = Math.hypot(A.EYE.x, A.EYE.y), ax = (eye.side * A.EYE.x) / out, ay = A.EYE.y / out;
        for (let i = 0; i < p.count; i++) {
          const along = p.getX(i) * ax + p.getY(i) * ay;
          if (Math.hypot(p.getX(i) - along * ax, p.getY(i) - along * ay, p.getZ(i) - A.EYE.z) < 0.0443) continue;
          deep = Math.max(deep, r - Math.hypot(p.getX(i) - c.x, p.getY(i) - c.y, p.getZ(i) - c.z));
          fixed = Math.max(fixed, r - Math.hypot(p.getX(i) - eye.side * A.EYE.x, p.getY(i) - A.EYE.y, p.getZ(i) - A.EYE.z));
        }
      }
      rows.push(`${at}s size ${e.eyes[0].look.scale.x.toFixed(2)}: ${(deep * 1000).toFixed(1)} mm (${(fixed * 1000).toFixed(1)} if the eye stayed put)`);
    }
    return rows;
  });
  for (const [n, at, x, y, z] of [['s0', 9, -0.12, 0.32, 0.12], ['s1', 0.12, -0.12, 0.32, 0.12], ['s2', 0.7, -0.12, 0.32, 0.12], ['s3', 0.12, -0.42, 0.2, -0.2], ['s4', 0.12, 0.3, 0.3, 0.05], ['s5', 0.12, 0, 0.5, -0.15]]) {
    await frame.evaluate(([at, x, y, z]) => {
      const w = window.crumbleWorld, gun = window.crumbleWeapons.launcher, V = w.camera.position.constructor; window.crumbleWeapons.eyes.__at = at;
      w.__r ??= w.renderer.render.bind(w.renderer);
      const cam = w.camera.clone(false); cam.fov = 46; cam.updateProjectionMatrix();
      w.renderer.render = (s, c) => {
        if (c !== w.camera) return w.__r(s, c);
        cam.position.copy(gun.localToWorld(new V(x, y, z))); cam.up.set(0, 1, 0); cam.lookAt(gun.localToWorld(new V(0, 0.11, -0.215))); cam.updateMatrixWorld(true);
        return w.__r(s, cam);
      };
    }, [at, x, y, z]);
    await frame.waitForTimeout(150);
    await page.screenshot({ path: `tests/out/${n}.png` });
  }
  return out;
};

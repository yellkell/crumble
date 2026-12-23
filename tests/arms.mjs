// The weapon models on their own, from several sides, by orbiting a spare camera round the held gun.
import { ready } from './lib.mjs';
export default async ({ frame, page }) => {
  await ready({ frame });
  await frame.evaluate(() => document.body.classList.add('playing'));
  for (const [n, key] of [['rocket', 'Digit1'], ['thrower', 'Digit2']]) {
    await frame.evaluate((k) => { const s = window.crumblePlayer.keys; s.clear(); s.add(k); }, key);
    await frame.waitForTimeout(800);
    await page.screenshot({ path: `tests/out/a_${n}.png` });
    for (const [v, x, y, z] of [['left', -0.75, 0.22, 0.1], ['back', -0.3, 0.42, 0.75], ['front', -0.5, 0.2, -0.95]]) {
      await frame.evaluate(([x, y, z]) => {
        const w = window.crumbleWorld, gun = window.crumbleWeapons.launcher, V = w.camera.position.constructor;
        w.__r ??= w.renderer.render.bind(w.renderer);
        const cam = w.camera.clone(false); cam.fov = 50; cam.updateProjectionMatrix();
        w.renderer.render = (s, c) => {
          if (c !== w.camera) return w.__r(s, c);
          const at = gun.localToWorld(new V(0, 0, -0.08)); cam.position.copy(gun.localToWorld(new V(x, y, z - 0.08))); cam.up.set(0, 1, 0); cam.lookAt(at); cam.updateMatrixWorld(true);
          return w.__r(s, cam);
        };
      }, [x, y, z]);
      await frame.waitForTimeout(200);
      await page.screenshot({ path: `tests/out/a_${n}_${v}.png` });
    }
    await frame.evaluate(() => { const w = window.crumbleWorld; w.renderer.render = w.__r; });
  }
};

import { ready } from './lib.mjs';
import { LEVEL } from './finale.mjs';
// The ending inside the emulated headset. Enter VR first: npx iwsdk xr enter
export default async ({ frame, page }) => {
  await ready({ frame }); const log = [];
  await frame.waitForFunction(() => window.crumblePlayer.immersive, null, { timeout: 8000 });
  const shot = (n) => page.screenshot({ path: `tests/out/${n}.png` });
  await frame.evaluate(() => {
    const f = window.crumbleFinale, dev = window.IWER_DEVICE; f.best.score = 900000; f.best.seconds = 200;
    window.__opened = []; f.openSite = (here) => window.__opened.push([here ? 'same tab' : 'new tab', 'still in VR: ' + window.crumblePlayer.immersive]);
    dev.controllers.right.position.set(0.22, 1.35, -0.35); dev.controllers.left.position.set(-0.2, 1.3, -0.35);
    f.seconds = 154; f.shots = 37;
    // Point the right hand at a spot on the page, given in page pixels.
    window.__aim = (px, py) => {
      const m = f.page.mesh, V = m.position.constructor, Q = m.quaternion.constructor, rig = window.crumblePlayer.player;
      const at = m.localToWorld(new V((px / 1280 - 0.5) * 1.62, (0.5 - py / 1030) * 1.62 * 1030 / 1280, 0)); rig.worldToLocal(at);
      const c = dev.controllers.right, dir = at.sub(new V(c.position.x, c.position.y, c.position.z)).normalize();
      const q = new Q().setFromUnitVectors(new V(0, 0, -1), dir); c.quaternion.set(q.x, q.y, q.z, q.w);
    };
    window.__pull = async (ms = 120) => { const c = dev.controllers.right; c.updateButtonValue('trigger', 1); await new Promise((r) => setTimeout(r, ms)); c.updateButtonValue('trigger', 0); await new Promise((r) => setTimeout(r, 90)); };
  });
  await frame.evaluate(LEVEL);
  const st = (l) => frame.evaluate((l) => { const f = window.crumbleFinale, m = f.page.mesh; return { l, stage: f.stage, t: +f.t.toFixed(1), pointed: f.pointed, dot: f.dot.visible, size: m.userData.size, away: +m.position.distanceTo(window.crumblePlayer.viewer.getWorldPosition(m.position.clone())).toFixed(2), rockets: window.crumbleWeapons.rockets.filter((r) => r.live).length, opened: window.__opened, imm: window.crumblePlayer.immersive }; }, l).then((s) => log.push(s));
  await frame.waitForFunction(() => window.crumbleFinale.t > 5.2, null, { timeout: 25000 }); await shot('v1');
  await frame.waitForFunction(() => window.crumbleFinale.stage === 'page', null, { timeout: 9000 }); await frame.waitForTimeout(900); await st('page up');
  await frame.evaluate(() => window.__aim(400, 480)); await frame.waitForTimeout(150); await st('aim at score'); await shot('v2');
  await frame.evaluate(() => window.__pull()); await st('fired at page'); await frame.waitForTimeout(250); await shot('v3');
  await frame.evaluate(() => window.__pull()); await st('fired again');
  log.push(await tight({ frame }));
  await frame.evaluate(() => window.crumbleFinale.open()); await frame.waitForTimeout(900);
  await frame.evaluate(() => window.__aim(900, 898)); await frame.waitForTimeout(150); await st('aim at link'); await shot('v4');
  await frame.evaluate(() => window.__pull()); await frame.waitForTimeout(700); await st('pulled on link');
  return log;
};
/** Where the page goes when a wall is in the way, and what drawing it costs. */
export async function tight({ frame }) {
  return frame.evaluate(() => {
    const f = window.crumbleFinale, d = window.crumble, p = window.crumblePlayer, V = p.player.position.constructor, out = [];
    const head = () => p.viewer.getWorldPosition(new V());
    const fwd = new V(0, 0, -1).applyQuaternion(p.viewer.getWorldQuaternion(f.page.mesh.quaternion.clone())).setY(0).normalize();
    const keep = p.player.position.clone(); const h = head();
    d.raycast(h.x, h.y, h.z, fwd.x, fwd.y, fwd.z, 200, f.hit); const wall = f.hit.distance;
    for (const gap of [3, 1.6, 0.7]) {
      p.player.position.copy(keep).addScaledVector(fwd, wall - gap); p.player.updateMatrixWorld(true); f.place();
      const e = head(), to = f.page.mesh.position.clone().sub(e); const far = to.length();
      const blocked = d.raycast(e.x, e.y, e.z, to.x / far, to.y / far, to.z / far, far, f.hit);
      out.push({ gap, turned: Math.round(Math.acos(Math.min(1, to.clone().setY(0).normalize().dot(fwd))) * 57.3), away: +far.toFixed(2), size: +f.page.mesh.userData.size.toFixed(2), blocked });
    }
    p.player.position.copy(keep);
    const t = performance.now(); f.page.draw(f.results, f.page.prompts); f.page.update(3, false, true); out.push({ drawMs: +(performance.now() - t).toFixed(1) });
    return out;
  });
}

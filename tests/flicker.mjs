// Moves the viewpoint 2 mm per frame, as a head does in VR. tests/flicker.py marks pixels that jump.
import { ready } from './lib.mjs';
export default async ({ frame, page }) => {
  await ready({ frame });
  await frame.addStyleTag({ content: '#hud,#title,#cross{display:none!important}' });
  // x, y, z, yaw, pitch
  const views = [[8.6, 0.15, 8.6, 0.79, 0.12], [6, 0.15, 5, -0.5, 0.2], [-6, 0.15, 3, 1.1, 0.25], [2, 0.15, 6, 2.3, 0.3], [20, 0.15, 0, -0.6, 0.15], [-16, 21.4, -16, -1.2, -0.15]];
  for (let v = 0; v < views.length; v++) for (let i = 0; i < 8; i++) {
    await frame.evaluate(([x, y, z, yaw, pitch, i]) => { const p = window.crumblePlayer; p.vel.set(0, 0, 0); p.yaw = yaw; p.pitch = pitch; p.player.position.set(x + i * 0.002, y, z + i * 0.0013); }, [...views[v], i]);
    await frame.waitForTimeout(70);
    await page.screenshot({ path: `tests/out/fl${v}_${i}.png` });
  }
  return 'captured';
};

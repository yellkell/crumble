// Smallest gap between the dial and everything else on the bazooka, stalk aside, in millimetres.
import { ready } from './lib.mjs';
export default async ({ frame }) => {
  await ready({ frame });
  return frame.evaluate(async () => {
    const A = await import('/src/systems/arsenal.ts'); const G = A.GAUGE; const p = A.launcher().getAttribute('position');
    const c = Math.cos(-G.tilt), s = Math.sin(-G.tilt), r = 0.043 * G.size; let near = 9, on = 0;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) - G.x, y0 = p.getY(i) - G.y, z0 = p.getZ(i) - G.z; const y = y0 * c - z0 * s, z = y0 * s + z0 * c; const rad = Math.hypot(x, y);
      if (rad < r + 1e-4 && z > -0.0265 * G.size && z < 0.02 * G.size) { on++; continue; }
      const stalk = p.getX(i) < -0.045 && p.getY(i) > 0.045 && p.getZ(i) > 0.0 && p.getZ(i) < G.z; if (stalk) continue;
      near = Math.min(near, Math.hypot(Math.max(0, rad - r), Math.max(0, z - 0.02 * G.size, -0.026 * G.size - z)));
    }
    return { dialPoints: on, gapMm: Math.round(near * 1000) };
  });
};

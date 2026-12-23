// Time to draw one frame with the GPU work forced to finish. Compares versions; not a Quest number.
import { ready } from './lib.mjs';
export default async ({ frame }) => {
  await ready({ frame });
  return await frame.evaluate(async () => {
    const w = window.crumbleWorld, p = window.crumblePlayer, r = w.renderer, gl = r.getContext(), px = new Uint8Array(4), out = [];
    out.push({ gpu: (() => { const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; })() });
    for (const [n, x, y, z, yaw, pitch] of [['spawn', 8.6, 0.15, 8.6, 0.79, 0.12], ['street', -2, 0, -4, 0.9, 0.35], ['roof', -16, 21.4, -16, -1.2, -0.1]]) {
      p.player.position.set(x, y, z); p.yaw = yaw; p.pitch = pitch; p.vel.set(0, 0, 0);
      await new Promise((k) => setTimeout(k, 250));
      const t = [];
      for (let i = 0; i < 24; i++) { const a = performance.now(); r.render(w.scene, w.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - a); }
      t.sort((a, b) => a - b); out.push(`${n}: median ${t[12].toFixed(2)} ms, ${r.info.render.triangles} tris, ${r.info.render.calls} calls`);
    }
    return out;
  });
};

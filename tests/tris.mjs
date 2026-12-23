// Triangles per mesh, largest first, plus what one frame really draws with and without shadows.
import { ready } from './lib.mjs';
export default async ({ frame }) => {
  await ready({ frame });
  return await frame.evaluate(() => {
    const w = window.crumbleWorld; const out = [];
    w.scene.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      const g = o.geometry; const t = (g.index ? g.index.count : g.attributes.position.count) / 3;
      const n = o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry ? g.instanceCount : 1;
      let vis = true; for (let p = o; p; p = p.parent) vis = vis && p.visible;
      out.push({ n: o.name || o.parent?.name || '?', hull: o.material === window.crumble.outline, per: Math.round(t), inst: n, total: Math.round(t * n), cast: o.castShadow, vis });
    });
    out.sort((a, b) => b.total - a.total);
    const sum = (f) => out.filter((o) => o.vis && f(o)).reduce((a, o) => a + o.total, 0);
    return [{ all: sum(() => true), hulls: sum((o) => o.hull), casters: sum((o) => o.cast), info: w.renderer.info.render.triangles, calls: w.renderer.info.render.calls }, ...out.slice(0, 32).map((o) => `${o.total} = ${o.per} x ${o.inst} ${o.n}${o.hull ? ' [hull]' : ''}${o.cast ? ' cast' : ''}${o.vis ? '' : ' hidden'}`)];
  });
};

// Lists faces of different pieces that share a plane and overlap, but look different: these flicker.
import { ready } from './lib.mjs';
export default async ({ frame }) => {
  await ready({ frame });
  return frame.evaluate(() => {
    const city = window.crumble.city, faces = [];
    const push = (label, geo, m, tint) => {
      const p = geo.getAttribute('position'), n = geo.getAttribute('normal'), c = geo.getAttribute('color'), k = geo.getAttribute('aKind'), ix = geo.index;
      const end = Math.min(ix.count, geo.drawRange.count);
      for (let t = 0; t + 2 < end; t += 3) {
        const ids = [0, 1, 2].map((q) => ix.getX(t + q));
        const w = (i, w1, a) => { const x = a.getX(i), y = a.getY(i), z = a.getZ(i); return [m[0] * x + m[4] * y + m[8] * z + w1 * m[12], m[1] * x + m[5] * y + m[9] * z + w1 * m[13], m[2] * x + m[6] * y + m[10] * z + w1 * m[14]]; };
        const nn = w(ids[0], 0, n); let ax = -1; for (let q = 0; q < 3; q++) if (Math.abs(nn[q]) > 0.999) ax = q; if (ax < 0) continue;
        const v = ids.map((i) => w(i, 1, p)); const lo = [0, 1, 2].map((q) => Math.min(v[0][q], v[1][q], v[2][q])), hi = [0, 1, 2].map((q) => Math.max(v[0][q], v[1][q], v[2][q]));
        if (hi[ax] - lo[ax] > 1e-3) continue;
        faces.push({ label, ax, s: Math.sign(nn[ax]), d: lo[ax], lo, hi, col: [c.getX(ids[0]) * tint[0], c.getY(ids[0]) * tint[1], c.getZ(ids[0]) * tint[2]], k: k ? k.getX(ids[0]) : -1 });
        if (t % 6 === 0) t += 3; // second triangle of the quad covers the same rectangle
      }
    };
    for (let id = 0; id < city.count; id++) { const b = city.batches[city.batch[id]]; if (b.def.glass) continue; push(b.name + (city.building[id] >= 0 ? '#' + city.building[id] : ''), b.mesh.geometry, Array.from(city.home.subarray(id * 16, id * 16 + 16)), Array.from(city.tint.subarray(id * 3, id * 3 + 3))); }
    const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    window.crumbleWorld.scene.traverse((o) => { if (o.name === 'streets' || o.name === 'backdrop') push(o.name, o.geometry, I, [1, 1, 1]); });
    const map = new Map(); for (const f of faces) { const key = f.ax + '|' + f.s + '|' + Math.round(f.d / 0.004); (map.get(key) ?? map.set(key, []).get(key)).push(f); }
    const out = {}; let total = 0;
    for (const list of map.values()) { list.sort((a, b) => a.lo[(a.ax + 1) % 3] - b.lo[(b.ax + 1) % 3]);
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i], b = list[j], u = (a.ax + 1) % 3, v = (a.ax + 2) % 3; if (b.lo[u] >= a.hi[u]) break;
        const du = Math.min(a.hi[u], b.hi[u]) - Math.max(a.lo[u], b.lo[u]), dv = Math.min(a.hi[v], b.hi[v]) - Math.max(a.lo[v], b.lo[v]); if (du < 0.01 || dv < 0.01) continue;
        const dc = Math.abs(a.col[0] - b.col[0]) + Math.abs(a.col[1] - b.col[1]) + Math.abs(a.col[2] - b.col[2]);
        const key = [a.label, b.label].map((s) => s.replace(/#0/, ' hotel').replace(/#1/, ' lofts').replace(/#2/, ' tower').replace(/#3/, ' ochre').replace(/#4/, ' shop')).sort().join(' x ') + ' ' + 'xyz'[a.ax] + (a.s > 0 ? '+' : '-') + (dc > 0.02 || a.k !== b.k ? ' DIFFERENT' : ' same-colour');
        const e = out[key] ??= { n: 0, area: 0 }; e.n++; e.area += du * dv; total += du * dv; } }
    return [{ faces: faces.length, totalArea: +total.toFixed(1) }, ...Object.entries(out).sort((a, b) => b[1].area - a[1].area).slice(0, 60).map(([k, v]) => `${v.area.toFixed(1)} m2  n=${v.n}  ${k}`)];
  });
};

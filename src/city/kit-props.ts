import { type BufferGeometry, DodecahedronGeometry, IcosahedronGeometry, Matrix4, Vector3 } from '@iwsdk/core';
import { at, GeoBuilder, S } from './geo.js';

type V3 = [number, number, number];

const IRON = 0x2b2352;

/** Closed ring with rounded corners in the XZ plane. */
function ring(y: number, hw: number, z0: number, z1: number, r: number, n = 3): V3[] {
  const out: V3[] = [];
  const corners: [number, number, number][] = [[hw - r, z1 - r, 0], [-hw + r, z1 - r, 1], [-hw + r, z0 + r, 2], [hw - r, z0 + r, 3]];
  for (const [cx, cz, q] of corners) {
    for (let i = 0; i <= n; i++) {
      const a = (q + i / n) * (Math.PI / 2);
      out.push([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]);
    }
  }
  return out;
}

/** Half a car-body cross-section, mirrored into a closed ring in XY. */
function section(z: number, hw: number, yb: number, ys: number, crown = 0.05): V3[] {
  const half: [number, number][] = [
    [hw * 0.86, yb], [hw * 0.97, yb + 0.09], [hw, yb + (ys - yb) * 0.5], [hw * 0.985, ys - 0.13], [hw * 0.94, ys - 0.03],
    [hw * 0.8, ys + crown * 0.5], [hw * 0.4, ys + crown],
  ];
  return [
    ...half.map(([x, y]): V3 => [x, y, z]),
    ...half.slice().reverse().map(([x, y]): V3 => [-x, y, z]),
  ];
}

function wheels(g: GeoBuilder, spots: [number, number][], y: number, r: number): void {
  for (const [x, z] of spots) {
    const s = Math.sign(x);
    const m = new Matrix4().makeRotationZ(-s * Math.PI / 2).setPosition(x, y, z);
    g.lathe([[r * 0.62, 0.12], [r * 0.9, 0.12], [r, 0.07], [r, -0.1]], 14, 0, 0, 0, 0x2a2440, S.Stone, m);
    g.lathe([[0, 0.1], [r * 0.3, 0.08], [r * 0.64, 0.115]], 10, 0, 0, 0, 0xf4f8ff, S.Metal, m);
    // Shadowed arch with a flared lip.
    g.lathe([[0, 0.012], [r * 1.18, 0.012]], 14, -s * 0.0, 0, 0, 0x150d24, S.Smooth,
      new Matrix4().makeRotationZ(-s * Math.PI / 2).setPosition(s * 0.915, y, z));
  }
}

export const car = () => {
  const g = new GeoBuilder().loft([
    section(-2.24, 0.72, -0.34, -0.02, 0.02), section(-2.16, 0.85, -0.46, 0.09, 0.03), section(-1.95, 0.9, -0.5, 0.17),
    section(-1.3, 0.92, -0.52, 0.2), section(-0.2, 0.92, -0.52, 0.19), section(0.8, 0.92, -0.52, 0.17),
    section(1.35, 0.915, -0.52, 0.12), section(1.8, 0.89, -0.5, 0.05), section(2.1, 0.83, -0.46, -0.03), section(2.24, 0.68, -0.36, -0.12, 0.02),
  ], 0xffffff, S.Paint, { crease: 0.5 });
  // Greenhouse: painted shell with inset-looking panes laid just proud of it.
  const lo = { y: 0.16, hw: 0.82, z0: -1.72, z1: 1.02 };
  const hi = { y: 0.62, hw: 0.63, z0: -1.12, z1: 0.3 };
  g.loft([
    ring(lo.y, lo.hw, lo.z0, lo.z1, 0.16), ring(hi.y, hi.hw, hi.z0, hi.z1, 0.14),
    ring(0.7, 0.57, -1.02, 0.18, 0.14), ring(0.735, 0.4, -0.85, 0.0, 0.14),
  ], 0xffffff, S.Paint, { crease: 0.55 });
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const pane = (za0: number, za1: number, zb0: number, zb1: number) => {
    const [t0, t1] = [0.14, 0.9];
    const x0 = mix(lo.hw, hi.hw, t0) + 0.014;
    const x1 = mix(lo.hw, hi.hw, t1) + 0.014;
    const y0 = mix(lo.y, hi.y, t0);
    const y1 = mix(lo.y, hi.y, t1);
    g.quad([x0, y0, za1], [x0, y0, za0], [x1, y1, zb0], [x1, y1, zb1], 0x1d5fd0, S.Pane);
    g.quad([-x0, y0, za0], [-x0, y0, za1], [-x1, y1, zb1], [-x1, y1, zb0], 0x1d5fd0, S.Pane);
  };
  pane(-0.3, 0.7, -0.3, 0.2);
  pane(-1.36, -0.4, -0.98, -0.4);
  for (const s of [1, -1]) {
    const [t0, t1] = [0.1, 0.92];
    const e0 = s > 0 ? lo.z1 : lo.z0;
    const e1 = s > 0 ? hi.z1 : hi.z0;
    const w = (t: number) => mix(lo.hw, hi.hw, t) - 0.13;
    const z = (t: number) => mix(e0, e1, t) + s * 0.012;
    const y = (t: number) => mix(lo.y, hi.y, t) + 0.012;
    g.quad([-s * w(t0), y(t0), z(t0)], [s * w(t0), y(t0), z(t0)], [s * w(t1), y(t1), z(t1)], [-s * w(t1), y(t1), z(t1)], 0x1d5fd0, S.Pane);
  }
  // Sills, bumpers, lights, plates and mirrors.
  g.box(1.7, 0.16, 4.3, 0, -0.5, 0, 0x2a2440, S.Smooth)
    .box(1.5, 0.14, 0.16, 0, -0.36, 2.2, 0x3a3358, S.Smooth)
    .box(1.5, 0.16, 0.16, 0, -0.34, -2.2, 0x3a3358, S.Smooth)
    .box(0.86, 0.12, 0.06, 0, -0.19, 2.2, 0x1f1836, S.Metal)
    .box(0.42, 0.12, 0.03, 0, -0.36, 2.29, 0xfff0cc, S.Smooth)
    .box(0.42, 0.12, 0.03, 0, -0.12, -2.25, 0xfff0cc, S.Smooth);
  for (const s of [-1, 1]) {
    g.box(0.34, 0.13, 0.18, s * 0.6, -0.13, 2.13, 0xbfeaff, S.Pane)
      .box(0.16, 0.06, 0.03, s * 0.6, -0.13, 2.225, 0xfff6dc, S.Glow)
      .box(0.32, 0.12, 0.12, s * 0.62, 0.0, -2.18, 0xe8303f, S.Paint)
      .box(0.2, 0.12, 0.14, s * 0.99, 0.28, 0.62, 0xffffff, S.Paint)
      .box(0.03, 0.04, 0.2, s * 0.925, 0.06, 0.1, 0xffffff, S.Metal)
      .box(0.03, 0.04, 0.2, s * 0.925, 0.06, -0.92, 0xffffff, S.Metal);
  }
  wheels(g, [[-0.84, 1.42], [0.84, 1.42], [-0.84, -1.42], [0.84, -1.42]], -0.38, 0.34);
  return g.build();
};

/** Stand-ins for the shadow pass. */
export const carShadow = () => new GeoBuilder()
  .box(1.8, 0.6, 4.3, 0, -0.18, 0, 0xffffff)
  .taper(1.6, 2.7, 1.2, 1.2, 0.56, 0, 0.42, -0.35, 0xffffff);
export const vanShadow = () => new GeoBuilder()
  .box(2.0, 1.95, 3.3, 0, 0.62, -0.95, 0xffffff)
  .box(1.8, 1.5, 1.6, 0, 0.3, 1.4, 0xffffff)
  .box(1.8, 0.3, 4.8, 0, -0.5, 0, 0xffffff);
export const lampShadow = () => new GeoBuilder()
  .box(0.16, 6.6, 0.16, 0, 0, 0, 0xffffff)
  .box(0.1, 0.1, 1.3, 0, 3.4, 0.7, 0xffffff)
  .box(0.4, 0.14, 0.9, 0, 3.48, 1.55, 0xffffff);
export const treeShadow = () => {
  const g = new GeoBuilder().box(0.26, 3.6, 0.26, 0, -1.4, 0, 0xffffff);
  for (const [x, y, z, r] of [[0, 1.2, 0, 1.2], [0.8, 0.8, 0.1, 0.8], [-0.7, 0.85, 0.2, 0.85], [0.1, 1.95, -0.1, 0.75]]) {
    g.add(new IcosahedronGeometry(r, 0), at(x, y, z), 0xffffff, S.Foliage);
  }
  return g;
};

/** Delivery van. Box body takes the tint, cab stays white. */
export const van = () => {
  const g = new GeoBuilder()
    .soft(2.0, 1.95, 3.3, 0.06, 0, 0.62, -0.95, 0xffffff, S.Paint)
    .box(1.7, 1.5, 0.04, 0, 0.55, -2.61, 0xe0dcf0, S.Paint)
    .box(0.04, 1.5, 0.03, 0, 0.55, -2.64, 0x2a2440, S.Smooth)
    .box(0.03, 0.5, 2.6, 1.005, 0.75, -0.95, 0xe8303f, S.Paint)
    .box(0.03, 0.5, 2.6, -1.005, 0.75, -0.95, 0xe8303f, S.Paint)
    .loft([
      ring(-0.5, 0.94, 0.62, 2.5, 0.16), ring(0.24, 0.97, 0.62, 2.56, 0.2), ring(0.36, 0.95, 0.62, 2.36, 0.2),
      ring(1.12, 0.82, 0.62, 1.82, 0.18), ring(1.24, 0.72, 0.68, 1.66, 0.16),
    ], 0xffffff, S.Paint, { crease: 0.55 })
    .quad([-0.74, 0.44, 2.33], [0.74, 0.44, 2.33], [0.66, 1.05, 1.895], [-0.66, 1.05, 1.895], 0x1d5fd0, S.Pane)
    .soft(1.96, 0.2, 5.0, 0.05, 0, -0.52, 0, 0x2a2440, S.Smooth)
    .soft(1.86, 0.2, 0.16, 0.05, 0, -0.42, 2.56, 0x3a3358, S.Smooth)
    .box(0.9, 0.24, 0.05, 0, -0.1, 2.55, 0x1f1836, S.Metal);
  for (const s of [-1, 1]) {
    const x0 = s * 0.955;
    const x1 = s * 0.852;
    const f = (p: V3[]) => (s > 0 ? g.quad(p[1], p[0], p[3], p[2], 0x1d5fd0, S.Pane) : g.quad(p[0], p[1], p[2], p[3], 0x1d5fd0, S.Pane));
    f([[x0, 0.44, 0.9], [x0, 0.44, 2.0], [x1, 1.02, 1.68], [x1, 1.02, 0.9]]);
    g.soft(0.3, 0.18, 0.12, 0.04, s * 0.68, -0.08, 2.5, 0xbfeaff, S.Pane)
      .box(0.16, 0.08, 0.03, s * 0.68, -0.08, 2.57, 0xfff6dc, S.Glow)
      .box(0.12, 0.3, 0.04, s * 0.92, -0.1, -2.61, 0xe8303f, S.Paint)
      .soft(0.12, 0.3, 0.14, 0.03, s * 1.1, 0.55, 1.95, 0x3a3358, S.Smooth);
  }
  wheels(g, [[-0.86, 1.62], [0.86, 1.62], [-0.86, -1.6], [0.86, -1.6]], -0.36, 0.38);
  return g.build();
};

export const lamp = () => new GeoBuilder()
  .lathe([
    [0.26, -3.5], [0.26, -3.36], [0.19, -3.28], [0.17, -2.75], [0.12, -2.62], [0.13, -2.55], [0.085, -2.45],
    [0.065, 2.7], [0.1, 2.76], [0.1, 2.86], [0.06, 2.92],
  ], 10, 0, 0, 0, IRON, S.Paint)
  .tube([[0, 2.8, 0], [0, 3.25, 0.12], [0, 3.46, 0.6], [0, 3.48, 1.3]], 0.05, 6, IRON, S.Paint, 9)
  .tube([[0, 2.2, 0.03], [0, 2.75, 0.34], [0, 3.3, 0.5]], 0.028, 5, IRON, S.Paint, 6)
  .loft([ring(3.58, 0.1, 1.18, 1.9, 0.08), ring(3.52, 0.2, 1.1, 2.0, 0.12), ring(3.42, 0.21, 1.08, 2.02, 0.12)], IRON, S.Paint)
  .box(0.3, 0.03, 0.74, 0, 3.405, 1.55, 0xfff0cc, S.Glow)
  .build();

export const signal = () => {
  const g = new GeoBuilder()
    .lathe([[0.2, -2.3], [0.2, -2.18], [0.13, -2.08], [0.085, -1.9], [0.07, 2.1], [0.1, 2.14], [0, 2.24]], 10, 0, 0, 0, IRON, S.Paint)
    .box(0.62, 1.42, 0.05, 0, 1.5, 0.12, 0x1f1836, S.Smooth)
    .soft(0.38, 1.18, 0.26, 0.04, 0, 1.5, 0.25, 0xffc62e, S.Paint)
    .box(1.36, 0.32, 0.06, 0.46, 2.0, -0.02, 0x12a06a, S.Paint)
    .box(1.26, 0.03, 0.08, 0.46, 2.12, -0.02, 0xffffff, S.Paint)
    .box(1.26, 0.03, 0.08, 0.46, 1.88, -0.02, 0xffffff, S.Paint)
    .soft(0.3, 0.34, 0.18, 0.03, 0.22, 0.45, 0.0, 0x1f1836, S.Smooth)
    .box(0.12, 0.2, 0.03, 0.22, 0.45, 0.095, 0xffffff, S.Glow);
  const lights: [number, number, number][] = [[1.88, 0x8c1626, S.Paint], [1.5, 0x9c6a10, S.Paint], [1.12, 0x37ff8a, S.Glow]];
  for (const [y, c, k] of lights) {
    const m = new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, y, 0.37);
    g.lathe([[0.125, 0], [0.09, 0.045], [0, 0.055]], 12, 0, 0, 0, c, k, m);
    // Visor over each lens.
    for (let i = 0; i < 5; i++) {
      const a = (i / 4) * Math.PI;
      g.box(0.11, 0.02, 0.2, Math.cos(a) * 0.15, y + Math.sin(a) * 0.15, 0.46, 0x1f1836, S.Smooth, [0.12, 0, a + Math.PI / 2]);
    }
  }
  return g.build();
};

function clump(r: number, detail: number, seed: number): BufferGeometry {
  const g = new IcosahedronGeometry(r, detail);
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + 0.16 * Math.sin(v.x * 5.1 / r + seed) * Math.sin(v.y * 4.3 / r + seed * 2) + 0.12 * Math.sin(v.z * 6.7 / r + seed * 3);
    // Round shading hides the facets; the silhouette stays lumpy.
    n.setXYZ(i, v.x / r, v.y / r, v.z / r);
    p.setXYZ(i, v.x * k, v.y * k * 0.86, v.z * k);
  }
  return g;
}

export const tree = () => {
  const bark = 0x9a4f2a;
  const g = new GeoBuilder()
    .lathe([[0.27, -3], [0.19, -2.82], [0.15, -2.2], [0.13, -0.9], [0.1, 0.2]], 8, 0, 0, 0, bark, S.Stone)
    .tube([[0, -0.9, 0], [0.35, -0.3, 0.12], [0.85, 0.4, 0.32]], 0.06, 4, bark, S.Stone, 3)
    .tube([[0, -0.7, 0], [-0.32, -0.1, -0.16], [-0.8, 0.5, -0.4]], 0.06, 4, bark, S.Stone, 3)
    .tube([[0, -0.5, 0], [0.05, 0.2, 0.3], [0.1, 0.9, 0.7]], 0.05, 4, bark, S.Stone, 3);
  const from = g.mark;
  const leaves: [number, number, number, number, number, number][] = [
    [0, 1.05, 0, 1.12, 2, 0x7fdc3c], [0.92, 0.62, 0.38, 0.82, 2, 0x62c43a], [-0.86, 0.72, -0.42, 0.84, 2, 0x6fd03a],
    [0.12, 1.95, -0.16, 0.78, 2, 0xb2f04e], [0.4, 0.55, -0.9, 0.7, 1, 0x5cbc3a], [-0.36, 0.5, 0.92, 0.72, 1, 0x72d23c],
    [-0.62, 1.5, 0.42, 0.62, 1, 0x9ae648], [0.7, 1.45, -0.3, 0.6, 1, 0x92e044],
  ];
  leaves.forEach(([x, y, z, r, d, c], i) => g.add(clump(r, d, i * 1.7), at(x, y, z), c, S.Foliage).ball(x, y, z, r * 0.8, r * 0.7, r * 0.8));
  // Canopy darkens towards its underside.
  return g.paint(from, (_x, y) => 0.42 + 0.62 * Math.min(1, Math.max(0, (y + 0.2) / 2.2))).build();
};

export const hydrant = () => new GeoBuilder()
  .lathe([
    [0.2, -0.32], [0.2, -0.26], [0.14, -0.24], [0.13, 0.12], [0.18, 0.14], [0.18, 0.19], [0.14, 0.21], [0.13, 0.3], [0.08, 0.38],
    [0.045, 0.4], [0.045, 0.46], [0, 0.47],
  ], 12, 0, 0, 0, 0xff3b30, S.Paint)
  .lathe([[0.075, -0.24], [0.075, 0.24], [0, 0.25]], 8, 0, 0, 0, 0xffe14d, S.Paint, new Matrix4().makeRotationZ(Math.PI / 2).setPosition(0, 0.04, 0))
  .lathe([[0.09, 0], [0.09, 0.22], [0.05, 0.25], [0, 0.25]], 8, 0, 0, 0, 0xffe14d, S.Paint, new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0.02, 0))
  .build();

export const bench = () => {
  const g = new GeoBuilder();
  for (let i = 0; i < 4; i++) g.soft(1.9, 0.05, 0.11, 0.012, 0, 0.02, -0.2 + i * 0.13, 0xff9a3c, S.Wood);
  for (let i = 0; i < 3; i++) g.soft(1.9, 0.11, 0.045, 0.012, 0, 0.18 + i * 0.14, -0.3 - i * 0.035, 0xff9a3c, S.Wood, [-0.24, 0, 0]);
  for (const s of [-0.8, 0.8]) {
    g.tube([[s, 0.52, -0.42], [s, 0.05, -0.28], [s, -0.02, 0.2], [s, -0.42, 0.24]], 0.032, 5, IRON, S.Paint, 9)
      .tube([[s, 0.0, -0.22], [s, -0.42, -0.34]], 0.032, 5, IRON, S.Paint, 2)
      .tube([[s, 0.22, -0.32], [s, 0.25, 0.1], [s, 0.0, 0.2]], 0.028, 5, IRON, S.Paint, 6);
  }
  return g.build();
};

export const bin = () => new GeoBuilder()
  .lathe([[0.22, -0.48], [0.26, -0.44], [0.29, 0.22], [0.31, 0.24], [0.31, 0.3], [0.2, 0.42], [0.12, 0.44], [0.12, 0.36], [0, 0.36]], 12, 0, 0, 0, 0x12b0a0, S.Paint)
  .lathe([[0.3, -0.1], [0.305, -0.04]], 12, 0, 0, 0, 0xffe14d, S.Metal)
  .build();

export const mailbox = () => {
  const g = new GeoBuilder();
  const top: [number, number][] = [[-0.26, -0.36], [0.26, -0.36], [0.26, 0.36]];
  for (let i = 1; i < 8; i++) top.push([Math.cos((i / 8) * Math.PI) * 0.26, 0.36 + Math.sin((i / 8) * Math.PI) * 0.26]);
  top.push([-0.26, 0.36]);
  g.extrude(top, 0.56, null, 0x2f7bff, S.Paint);
  for (const x of [-0.2, 0.2]) for (const z of [-0.2, 0.2]) g.box(0.07, 0.28, 0.07, x, -0.48, z, 0x1c4fc0, S.Paint);
  return g.box(0.34, 0.06, 0.03, 0, 0.3, 0.29, 0x1f1836, S.Smooth)
    .box(0.4, 0.03, 0.06, 0, 0.35, 0.3, 0x1c4fc0, S.Paint)
    .box(0.3, 0.2, 0.02, 0, 0.05, 0.285, 0xfff0cc, S.Smooth)
    .build();
};

export const planter = () => {
  const g = new GeoBuilder()
    .taper(0.9, 0.9, 1.1, 1.1, 0.6, 0, -0.1, 0, 0xff8fb8, S.Stone)
    .box(1.18, 0.12, 1.18, 0, 0.24, 0, 0xffffff)
    .box(1.0, 0.04, 1.0, 0, 0.31, 0, 0x8a4b2a, S.Stone);
  const from = g.mark;
  g.add(clump(0.42, 1, 2), at(-0.16, 0.5, 0.1), 0x7fdc3c, S.Foliage).add(clump(0.38, 1, 5), at(0.24, 0.46, -0.16), 0x62c43a, S.Foliage);
  const bloom = [0xff3f7f, 0xffe14d, 0xffffff, 0xff3f7f, 0xff8a3c];
  bloom.forEach((c, i) => g.add(clump(0.1, 0, i), at(Math.cos(i * 2.4) * 0.34, 0.62 + (i % 2) * 0.1, Math.sin(i * 2.4) * 0.34), c, S.Foliage));
  return g.paint(from, (_x, y) => 0.6 + 0.5 * Math.min(1, y)).build();
};

export const waterTower = () => {
  const g = new GeoBuilder()
    .lathe([[0, -0.3], [1.35, -0.3], [1.35, 2.05]], 18, 0, 0, 0, 0xe88a3c, S.Wood)
    .lathe([[1.5, 2.0], [1.46, 2.1], [0.16, 2.95], [0.12, 3.15], [0, 3.2]], 18, 0, 0, 0, 0xe8303f, S.Smooth)
    .box(2.7, 0.16, 0.2, 0, -0.4, -0.75, 0x3a2f6e, S.Smooth).box(2.7, 0.16, 0.2, 0, -0.4, 0.75, 0x3a2f6e, S.Smooth)
    .box(0.2, 0.18, 2.7, -0.75, -0.55, 0, 0x3a2f6e, S.Smooth).box(0.2, 0.18, 2.7, 0.75, -0.55, 0, 0x3a2f6e, S.Smooth);
  for (const y of [0.05, 0.75, 1.45]) g.lathe([[1.36, y], [1.4, y + 0.02], [1.4, y + 0.08], [1.36, y + 0.1]], 18, 0, 0, 0, 0x2b2352, S.Metal);
  for (const x of [-0.85, 0.85]) for (const z of [-0.85, 0.85]) g.box(0.17, 1.85, 0.17, x, -1.52, z, 0x3a2f6e, S.Smooth);
  for (const s of [-0.85, 0.85]) {
    for (const a of [-1, 1]) {
      g.box(0.07, 2.2, 0.07, 0, -1.55, s, 0x3a2f6e, S.Smooth, [0, 0, a * 0.86]);
      g.box(0.07, 2.2, 0.07, s, -1.55, 0, 0x3a2f6e, S.Smooth, [a * 0.86, 0, 0]);
    }
  }
  // Ladder.
  for (const x of [-0.16, 0.16]) g.box(0.05, 3.9, 0.05, x, -0.4, 1.5, 0x3a2f6e, S.Smooth);
  for (let i = 0; i < 10; i++) g.box(0.36, 0.045, 0.045, 0, -2.2 + i * 0.4, 1.5, 0x3a2f6e, S.Smooth);
  return g.build();
};

export const aircon = () => {
  const g = new GeoBuilder()
    .soft(1.8, 0.95, 1.3, 0.04, 0, 0.02, 0, 0xe6e0fa, S.Smooth)
    .box(1.9, 0.12, 0.16, 0, -0.52, -0.45, 0x3a2f6e, S.Smooth).box(1.9, 0.12, 0.16, 0, -0.52, 0.45, 0x3a2f6e, S.Smooth);
  for (let i = 0; i < 6; i++) g.box(1.5, 0.05, 0.08, 0, -0.26 + i * 0.12, 0.66, 0x8d7fc2, S.Smooth, [0.6, 0, 0]);
  for (const x of [-0.44, 0.44]) {
    g.lathe([[0.4, 0.48], [0.4, 0.62], [0.34, 0.62], [0.34, 0.54], [0, 0.54]], 14, x, 0, 0, 0x6a5ca8, S.Smooth);
    for (let k = 0; k < 3; k++) g.box(0.6, 0.03, 0.1, x, 0.58, 0, 0x2b2352, S.Smooth, [0.3, (k * Math.PI) / 3, 0]);
  }
  return g.build();
};

/** Art-deco blade sign: stepped crown, gilt edges and a border of bulbs. */
export const hotelSign = () => {
  const red = 0xe8303f;
  const g = new GeoBuilder()
    .extrude([
      [-0.8, -4.0], [0.5, -4.0], [0.8, -3.6], [0.8, 3.3], [0.56, 3.3], [0.56, 3.7], [0.3, 3.7], [0.3, 4.1], [-0.34, 4.1], [-0.34, 3.9], [-0.8, 3.9],
    ], 0.36, null, red, S.Paint)
    .box(0.1, 7.5, 0.44, 0.8, -0.12, 0, 0xffe14d, S.Metal)
    .box(0.1, 7.9, 0.44, -0.8, -0.05, 0, 0xffe14d, S.Metal)
    .box(1.4, 0.09, 0.44, -0.12, -4.02, 0, 0xffe14d, S.Metal);
  for (const z of [0.185, -0.185]) g.box(1.2, 6.9, 0.03, 0, -0.15, z, 0xb31228, S.Paint);
  g.text('HOTEL', 1.02, 0, -0.15, 0.2, 0xffffff, { vertical: true, depth: 0.08 })
    .text('HOTEL', 1.02, 0, -0.15, -0.2, 0xffffff, { vertical: true, depth: 0.08, back: true });
  const bulbs: [number, number][] = [];
  for (let i = 0; i < 15; i++) bulbs.push([-0.68, -3.6 + i * 0.5], [0.68, -3.4 + i * 0.47]);
  for (let i = 0; i < 3; i++) bulbs.push([-0.3 + i * 0.3, -3.82], [-0.3 + i * 0.22, 3.86]);
  for (const [x, y] of bulbs) for (const s of [-1, 1]) {
    const m = new Matrix4().makeRotationX(s * Math.PI / 2).setPosition(x, y, s * 0.18);
    g.lathe([[0.055, 0], [0.05, 0.05], [0, 0.075]], 6, 0, 0, 0, 0xffe14d, S.Glow, m);
  }
  // Wall brackets.
  for (const y of [-2.6, 2.6]) g.box(0.5, 0.12, 0.12, -1.0, y, 0, 0x2b2352, S.Metal);
  return g.build();
};

/** Entrance canopy with the hotel's name on the fascia. */
export const hotelName = () => {
  const g = new GeoBuilder()
    .soft(8.4, 0.34, 1.7, 0.03, 0, -0.3, 0.42, 0x12a06a, S.Paint)
    .box(8.52, 0.08, 1.8, 0, -0.12, 0.42, 0xffe14d, S.Metal)
    .box(8.52, 0.06, 1.8, 0, -0.49, 0.42, 0xffe14d, S.Metal)
    .box(7.9, 0.03, 1.3, 0, -0.515, 0.42, 0xfff3b0, S.Glow)
    .box(6.4, 0.08, 0.1, 0, 0.0, 1.05, 0x2b2352, S.Metal)
    .text('HALCYON', 0.86, 0, 0.47, 1.0, 0xffe14d, { depth: 0.12, gap: 0.24, both: true });
  for (const x of [-3.7, 3.7]) g.tube([[x, -0.1, 1.1], [x, 1.1, -0.42]], 0.03, 5, 0xffe14d, S.Metal, 2);
  return g.build();
};

const board = (label: string, w: number, size: number, color: number) => () => new GeoBuilder()
  .box(w, 0.05, 0.06, 0, -size * 0.72, -0.01, 0xffe14d, S.Metal)
  .text(label, size, 0, 0, 0, color, { depth: 0.09, gap: 0.24 })
  .build();

export const bakerySign = board('BAKERY', 2.7, 0.36, 0xfff3b0);
export const bookSign = board('BOOKS', 2.4, 0.36, 0xfff3b0);
export const cafeSign = board('CAFE', 2.0, 0.36, 0xfff3b0);

export const officeName = () => {
  const g = new GeoBuilder().text('NORTHLINE', 1.15, 0, 0.72, -0.07, 0xffffff, { depth: 0.16, gap: 0.26, both: true });
  g.box(9.8, 0.1, 0.14, 0, 0.06, 0, 0x3a2f6e, S.Smooth);
  for (let i = 0; i < 7; i++) g.box(0.08, 0.5, 0.08, -4.5 + i * 1.5, -0.16, -0.12, 0x3a2f6e, S.Smooth);
  return g.build();
};

/** Angular lump of broken concrete, about one unit across. */
function lump(seed: number, sx: number, sy: number, sz: number): BufferGeometry {
  const g = new DodecahedronGeometry(0.55, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const h = Math.sin(Math.round(x * 50) * 12.9 + Math.round(y * 50) * 78.2 + Math.round(z * 50) * 37.7 + seed) * 43758.5;
    const k = 0.72 + 0.42 * (h - Math.floor(h));
    p.setXYZ(i, Math.max(-0.5, Math.min(0.5, x * k * sx)), Math.max(-0.46, Math.min(0.46, y * k * sy)), Math.max(-0.5, Math.min(0.5, z * k * sz)));
  }
  g.computeVertexNormals();
  return g;
}

export const rubbleA = () => new GeoBuilder().add(lump(1, 1.15, 1.05, 1.1), null, 0xffffff, S.Stone).build();

export const rubbleB = () => {
  const g = new GeoBuilder().extrude(
    [[-0.48, -0.3], [-0.12, -0.46], [0.34, -0.36], [0.5, 0.02], [0.3, 0.44], [-0.08, 0.36], [-0.44, 0.42]], 0.6, null, 0xffffff, S.Stone,
  );
  // Bent reinforcing bars.
  return g.tube([[-0.2, 0.1, 0.2], [-0.22, 0.12, 0.5], [-0.12, 0.3, 0.78]], 0.022, 4, 0xff6a2a, S.Smooth, 2)
    .tube([[0.2, -0.1, 0.2], [0.24, -0.1, 0.55], [0.4, -0.02, 0.7]], 0.022, 4, 0xff6a2a, S.Smooth, 2)
    .tube([[0.3, 0.1, -0.05], [0.62, 0.14, -0.05], [0.8, 0.3, 0.02]], 0.022, 4, 0xff6a2a, S.Smooth, 2)
    .build();
};

// Nods to yellkell's other games: FIRE FIGHT 2, PEPPERBALL LEAGUE and PAD WORK.
// Rooftop signs that stand on y = 0 and face +z.
import { type BufferGeometry, Matrix4 } from '@iwsdk/core';
import { GeoBuilder, S } from './geo.js';

const STEEL = 0xd8dcee, DARK = 0x2b2352, INK = 0x1a1026, AMBER = 0xffa81f, WHITE = 0xffffff, RED = 0xe8303f, GREEN = 0x3fae3a;
const flat = (x: number, y: number, z: number, s = 1) => new Matrix4().makeRotationX((s * Math.PI) / 2).setPosition(x, y, z);
type V3 = [number, number, number];

/** Legs carry on below y = 0, so signs clear the parapet. */
const CLEAR = 1.5;
const legs = (g: GeoBuilder, w: number, h: number) => {
  for (const x of [-w / 2, 0, w / 2]) g.box(0.16, h + CLEAR, 0.16, x, (h - CLEAR) / 2, 0, DARK, S.Smooth).box(0.12, (h + CLEAR) * 1.15, 0.12, x, (h - CLEAR) / 2, -0.75, DARK, S.Smooth, [0.5, 0, 0]);
  return g.box(w + 0.6, 0.16, 0.2, 0, h, 0, DARK, S.Smooth);
};

/** Cream letters and the bulb-ringed 2 from the FIRE FIGHT 2 icon. */
export const ffSign = (): BufferGeometry => {
  const g = legs(new GeoBuilder(), 7.4, 1.1);
  g.text('FF', 4.6, -1.35, 3.55, -0.2, 0xffe3bf, { depth: 0.5, both: true, gap: 0.16 });
  const X = 2.75, Y = 2.75;
  for (const s of [1, -1]) {
    g.lathe([[0, 0], [1.75, 0], [1.75, 0.34], [1.5, 0.42], [1.42, 0.3], [0, 0.3]], 32, 0, 0, 0, 0x3a2a35, S.Smooth, flat(X, Y, 0, s));
    g.lathe([[1.42, 0.31], [0, 0.31]], 32, 0, 0, 0, 0xff5a1f, S.Glow, flat(X, Y, 0, s));
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      g.lathe([[0.12, 0], [0.11, 0.09], [0, 0.15]], 7, 0, 0, 0, 0xfff0c0, S.Glow, flat(X + Math.cos(a) * 1.18, Y + Math.sin(a) * 1.18, s * 0.31, s));
    }
    g.text('2', 1.5, X, Y, s * 0.32, INK, { depth: 0.08, back: s < 0 });
  }
  return g.build();
};

const ring = (cx: number, cy: number, cz: number, r: number, tx: number, ty: number, n = 14): V3[] => {
  // Circle across the direction (tx, ty) in the xy plane.
  const l = Math.hypot(tx, ty) || 1;
  return Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, u = Math.cos(a) * r; return [cx - (ty / l) * u, cy + (tx / l) * u, cz + Math.sin(a) * r]; });
};
/** A curled pepper from its stalk to its tip, `size` long. */
function pepper(g: GeoBuilder, x: number, y: number, size: number, color: number): void {
  const spine = (t: number): [number, number] => [x + size * (0.42 - 0.9 * t + 0.1 * t * t), y + size * (0.24 - 0.62 * t * (1.15 - t) * 1.35 + 0.3 * t * t * t)];
  const rows: V3[][] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14, [px, py] = spine(t), [qx, qy] = spine(t + 0.01);
    rows.push(ring(px, py, 0, size * Math.max(0.006, 0.15 * Math.sqrt(Math.min(1, t * 5 + 0.35)) * (1 - t ** 2.2)), qx - px, qy - py));
  }
  g.loft(rows, color, S.Paint);
  const [sx, sy] = spine(0), cap: V3[][] = [];
  for (const [d, r] of [[-0.07, 0.115], [-0.02, 0.14], [0.03, 0.06], [0.05, 0.034], [0.12, 0.028], [0.19, 0.036]]) cap.push(ring(sx + size * d, sy + size * (d > 0 ? d * 0.9 : d * 0.5), 0, size * r, 1, 0.6));
  g.loft(cap, GREEN, S.Paint);
}

/** The heat ladder's seven peppers under one giant one, with the glowing ball. */
const HEAT = [0x7fdc3c, 0xb8e02c, 0xffd21f, 0xff8a1f, 0xff4a2a, 0xd1153a, 0xb03cff];
export const pepperSign = (): BufferGeometry => {
  const g = legs(new GeoBuilder(), 9.4, 0.9);
  g.box(10.4, 1.9, 0.4, 0, 1.95, 0, 0x171235, S.Paint).box(5.2, 0.14, 0.5, -2.6, 2.95, 0, 0x2fe0e8, S.Glow).box(5.2, 0.14, 0.5, 2.6, 2.95, 0, 0xff3f7a, S.Glow);
  g.text('PEPPERBALL', 1.05, 0, 2.15, 0.2, WHITE, { depth: 0.1, gap: 0.16 }).text('PEPPERBALL', 1.05, 0, 2.15, -0.2, WHITE, { depth: 0.1, gap: 0.16, back: true });
  HEAT.forEach((c, i) => g.box(1.1, 0.2, 0.46, -3.75 + i * 1.25, 1.27, 0, c, S.Glow));
  pepper(g, -0.7, 5.0, 5.4, RED);
  g.lathe(Array.from({ length: 13 }, (_, i): [number, number] => [Math.sin((i / 12) * Math.PI) * 0.85, -Math.cos((i / 12) * Math.PI) * 0.85]), 22, 3.7, 4.35, 0, 0xffd36b, S.Glow);
  for (const [i, dy] of [[0, 0.4], [1, 0], [2, -0.4]]) g.box(0.9 - Math.abs(dy) * 0.5, 0.1, 0.12, 2.3, 4.35 + dy, 0, 0xff8a1f, S.Glow);
  return g.build();
};

function face(g: GeoBuilder, z: number, k: number, y: number): void {
  for (const s of [-1, 1]) g.box(0.95 * k, 0.17 * k, 0.05, s * 0.82 * k, y + 0.62 * k, z, WHITE, S.Glow).box(0.72 * k, 0.45 * k, 0.05, s * 0.86 * k, y + 0.12 * k, z, WHITE, S.Glow);
  g.box(1.3 * k, 0.13 * k, 0.05, 0, y - 0.72 * k, z, WHITE, S.Glow);
}
/** PAD WORK's robot trainer in his amber ring. */
export const padSign = (): BufferGeometry => {
  const g = legs(new GeoBuilder(), 7, 0.9);
  g.box(8.4, 1.6, 0.4, 0, 1.75, 0, 0x14161f, S.Paint).box(8.4, 0.12, 0.5, 0, 2.6, 0, AMBER, S.Glow);
  g.text('PAD WORK', 1.05, 0, 1.75, 0.2, AMBER, { depth: 0.1, gap: 0.18 }).text('PAD WORK', 1.05, 0, 1.75, -0.2, AMBER, { depth: 0.1, gap: 0.18, back: true });
  const Y = 5.1;
  g.lathe(Array.from({ length: 11 }, (_, i): [number, number] => [3.0 + Math.cos((i / 10) * Math.PI * 2) * 0.17, Math.sin((i / 10) * Math.PI * 2) * 0.17]), 44, 0, 0, 0, AMBER, S.Glow, flat(0, Y, -0.5));
  g.lathe([[0.9, 2.6], [0.95, 2.75], [0.75, 2.8], [0.85, 2.9], [0.75, 3.0], [0.85, 3.1], [0.7, 3.2]], 20, 0, 0, 0, DARK, S.Smooth);
  g.box(3.0, 3.1, 1.9, 0, Y - 0.1, 0, 0x3a3f55, S.Smooth).box(3.3, 0.75, 2.1, 0, Y + 1.35, 0, STEEL, S.Metal).box(3.2, 0.85, 2.1, 0, Y - 1.45, 0, STEEL, S.Metal)
    .box(2.7, 0.22, 1.7, 0, Y + 1.83, 0, DARK, S.Smooth).box(0.2, 0.5, 0.2, 0, Y + 2.15, 0, STEEL, S.Metal);
  for (const s of [-1, 1]) g.box(0.6, 2.5, 1.5, s * 1.72, Y, 0, 0x23263a, S.Smooth).box(0.25, 1.4, 0.7, s * 2.1, Y, 0, STEEL, S.Metal);
  for (const s of [-1, 1]) g.box(2.6, 2.05, 0.1, 0, Y - 0.05, s * 0.98, 0x07090f, S.Smooth);
  face(g, 1.05, 0.78, Y); face(g, -1.05, 0.78, Y);
  return g.build();
};

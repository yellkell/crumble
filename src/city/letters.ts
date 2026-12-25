type P = [number, number];
type Poly = [P, P, P, P];

/** Glyphs one unit tall, made of convex quads listed counter-clockwise. */
export interface Glyph { w: number; polys: Poly[] }

const T = 0.19;

const rect = (x0: number, y0: number, x1: number, y1: number): Poly => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** Slanted stroke with level ends, from (xa, ya) up to (xb, yb). */
const slant = (xa: number, ya: number, xb: number, yb: number, t = T * 1.12): Poly =>
  [[xa - t / 2, ya], [xa + t / 2, ya], [xb + t / 2, yb], [xb - t / 2, yb]];

/** Elliptical ring sector, angles in turns, counter-clockwise from +X. */
function arc(cx: number, cy: number, rx: number, ry: number, from: number, to: number, n = 10): Poly[] {
  const out: Poly[] = [];
  const at = (a: number, inset: number): P =>
    [cx + Math.cos(a * Math.PI * 2) * (rx - inset), cy + Math.sin(a * Math.PI * 2) * (ry - inset)];
  for (let i = 0; i < n; i++) {
    const a = from + ((to - from) * i) / n;
    const b = from + ((to - from) * (i + 1)) / n;
    out.push([at(a, T), at(a, 0), at(b, 0), at(b, T)]);
  }
  return out;
}

const stem = (x = 0) => rect(x, 0, x + T, 1);

export const GLYPHS: Record<string, Glyph> = {
  '=': { w: 0.56, polys: [rect(0, 0.24, 0.56, 0.24 + T), rect(0, 0.57, 0.56, 0.57 + T)] },
  2: {
    w: 0.62,
    polys: [rect(0, 0, 0.62, T), [[0.02, T * 0.6], [0.25, T * 0.6], [0.6, 0.6], [0.42, 0.68]], ...arc(0.31, 0.7, 0.31, 0.3, -0.09, 0.48)],
  },
  A: { w: 0.78, polys: [slant(T * 0.56, 0, 0.39 - 0.02, 1), slant(0.78 - T * 0.56, 0, 0.39 + 0.02, 1), rect(0.2, 0.22, 0.58, 0.22 + T * 0.85)] },
  B: { w: 0.62, polys: [stem(), ...arc(0.3, 0.73, 0.29, 0.27, -0.25, 0.25), ...arc(0.32, 0.27, 0.3, 0.27, -0.25, 0.25), rect(T, 0, 0.32, T), rect(T, 0.81, 0.3, 1), rect(T, 0.42, 0.31, 0.58)] },
  C: { w: 0.72, polys: arc(0.4, 0.5, 0.4, 0.5, 0.12, 0.88, 16) },
  D: { w: 0.7, polys: [stem(), rect(T, 0, 0.28, T), rect(T, 1 - T, 0.28, 1), ...arc(0.28, 0.5, 0.42, 0.5, -0.25, 0.25, 12)] },
  E: { w: 0.56, polys: [stem(), rect(T, 0, 0.56, T), rect(T, 1 - T, 0.56, 1), rect(T, 0.5 - T / 2, 0.48, 0.5 + T / 2)] },
  F: { w: 0.54, polys: [stem(), rect(T, 1 - T, 0.54, 1), rect(T, 0.5 - T / 2, 0.46, 0.5 + T / 2)] },
  G: { w: 0.76, polys: [...arc(0.4, 0.5, 0.4, 0.5, 0.12, 0.92, 16), rect(0.42, 0.36, 0.76, 0.36 + T * 0.9), rect(0.76 - T, 0.14, 0.76, 0.36)] },
  H: { w: 0.7, polys: [stem(), stem(0.7 - T), rect(T, 0.5 - T / 2, 0.7 - T, 0.5 + T / 2)] },
  I: { w: T, polys: [stem()] },
  K: { w: 0.68, polys: [stem(), slant(0.57, 0, 0.24, 0.52), slant(0.24, 0.44, 0.56, 1)] },
  L: { w: 0.52, polys: [stem(), rect(T, 0, 0.52, T)] },
  M: { w: 0.9, polys: [stem(), stem(0.9 - T), [[0.45 - 0.09, 0.3], [0.45 + 0.09, 0.3], [T, 1], [T - 0.02, 0.98]], [[0.45 - 0.09, 0.3], [0.45 + 0.09, 0.3], [0.9 - T + 0.02, 0.98], [0.9 - T, 1]]] },
  N: { w: 0.72, polys: [stem(), stem(0.72 - T), [[0.72 - T, 0], [0.72 - T, 0.3], [T, 1], [T, 0.7]]] },
  O: { w: 0.84, polys: arc(0.42, 0.5, 0.42, 0.5, 0, 1, 22) },
  P: { w: 0.62, polys: [stem(), rect(T, 1 - T, 0.32, 1), rect(T, 0.4, 0.32, 0.4 + T * 0.9), ...arc(0.32, 0.7, 0.3, 0.3, -0.25, 0.25)] },
  R: { w: 0.64, polys: [stem(), rect(T, 1 - T, 0.32, 1), rect(T, 0.4, 0.32, 0.4 + T * 0.9), ...arc(0.32, 0.7, 0.3, 0.3, -0.25, 0.25), slant(0.53, 0, 0.32, 0.44)] },
  S: { w: 0.6, polys: [...arc(0.3, 0.725, 0.3, 0.275, 0.08, 0.75, 10), ...arc(0.3, 0.275, 0.3, 0.275, -0.42, 0.25, 10)] },
  T: { w: 0.62, polys: [rect(0.31 - T / 2, 0, 0.31 + T / 2, 1 - T), rect(0, 1 - T, 0.62, 1)] },
  U: { w: 0.7, polys: [rect(0, 0.36, T, 1), rect(0.7 - T, 0.36, 0.7, 1), ...arc(0.35, 0.36, 0.35, 0.36, 0.5, 1, 12)] },
  W: { w: 1.0, polys: [slant(0.26, 0, 0.1, 1), slant(0.26, 0, 0.5, 0.8), slant(0.74, 0, 0.5, 0.8), slant(0.74, 0, 0.9, 1)] },
  Y: { w: 0.74, polys: [rect(0.37 - T / 2, 0, 0.37 + T / 2, 0.46), slant(0.35, 0.44, 0.11, 1), slant(0.39, 0.44, 0.63, 1)] },
};

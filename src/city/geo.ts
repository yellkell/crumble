import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  Euler,
  Matrix4,
  Quaternion,
  ShapeUtils,
  TubeGeometry,
  Vector2,
  Vector3,
} from '@iwsdk/core';
import { GLYPHS } from './letters.js';

/** Surface kinds understood by the shared comic material (see `comic.ts`). */
export const S = {
  Stone: 0,
  /** Stone with a few block joints inked in. */
  Ashlar: 0.2,
  /** Stone that keeps its own colour on a tinted piece, such as cream trim on a pink building. */
  Trim: 0.4,
  Brick: 1,
  Windows: 2,
  WindowsRibbon: 2.1,
  WindowsPier: 2.2,
  Glow: 3,
  /** Flat lettering and its ink backing: unlit, and left out of outline shells. */
  Letter: 3.2,
  Asphalt: 4,
  Smooth: 5,
  Paint: 6,
  /** Painted on top of something else: shaded like it, but left out of outline shells. */
  Decal: 6.2,
  Metal: 7,
  Paving: 8,
  Pane: 9,
  Foliage: 10,
  Fabric: 11,
  Roofing: 12,
  Marking: 13,
  Wood: 14,
  Cloud: 15,
} as const;

type V3 = [number, number, number];
type V4 = [number, number, number, number];

/** Edge distance meaning "no ink line here". */
const FAR = 99;
const CLEAR: V4 = [FAR, FAR, FAR, FAR];

const FACES: [V3, V3, V3][] = [
  // normal, u axis, v axis
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];

const col = new Color();
const nrm = new Vector3();
const pnt = new Vector3();
const e1 = new Vector3();
const e2 = new Vector3();
const quat = new Quaternion();
const eul = new Euler();
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Distance from `r` to the line through `p` and `q`; FAR when they coincide. */
function lineDistance(p: V3, q: V3, r: V3): number {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
  if (l < 1e-5) return FAR;
  const [ax, ay, az] = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
  const [bx, by, bz] = [(q[0] - p[0]) / l, (q[1] - p[1]) / l, (q[2] - p[2]) / l];
  return Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
}

const INK_HEX = 0x1a1026;

/** Push every side of a convex counter-clockwise outline out by `e`. */
function grow(poly: [number, number][], e: number): [number, number][] {
  const n = poly.length;
  return poly.map(([x, y], i) => {
    const [ax, ay] = poly[(i + n - 1) % n];
    const [bx, by] = poly[(i + 1) % n];
    const la = Math.hypot(x - ax, y - ay) || 1;
    const lb = Math.hypot(bx - x, by - y) || 1;
    const [ux, uy] = [(y - ay) / la, -(x - ax) / la];
    const [vx, vy] = [(by - y) / lb, -(bx - x) / lb];
    const k = e / Math.max(0.45, 1 + ux * vx + uy * vy);
    return [x + (ux + vx) * k, y + (uy + vy) * k];
  });
}

export const at = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);

/** Accumulates primitives into one vertex-coloured geometry with metre-scale UVs. */
export class GeoBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private kind: number[] = [];
  private idx: number[] = [];
  /** Metres to the left, right, bottom and top edge of the face; the shader inks them. */
  private edge: number[] = [];
  private inking = true;
  /** Solid volumes: [min xyz, max xyz]. Faces pressed against or buried in one are dropped. */
  private readonly solids: number[][] = [];
  /** Round solids: centre and radii. */
  private readonly balls: number[][] = [];

  /** Faces added from here on get no ink lines along their edges. */
  plain(): this {
    this.inking = false;
    return this;
  }

  inked(): this {
    this.inking = true;
    return this;
  }

  private vert(p: ArrayLike<number>, n: ArrayLike<number>, u: number, v: number, kind: number, edge: V4 = CLEAR): number {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.uv.push(u, v);
    this.col.push(col.r, col.g, col.b);
    this.kind.push(kind);
    this.edge.push(edge[0], edge[1], edge[2], edge[3]);
    return this.pos.length / 3 - 1;
  }

  /** Declare a volume as filled, so faces hidden by it are not drawn. */
  solid(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): this {
    this.solids.push([x0, y0, z0, x1, y1, z1]);
    return this;
  }

  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number): this {
    this.balls.push([x, y, z, rx, ry, rz]);
    return this;
  }

  /** Index list without the triangles nobody can see. */
  private visible(): number[] {
    const out: number[] = [];
    const P = this.pos;
    const E = 1e-4;
    for (let i = 0; i < this.idx.length; i += 3) {
      const v = [this.idx[i], this.idx[i + 1], this.idx[i + 2]];
      e1.set(P[v[1] * 3] - P[v[0] * 3], P[v[1] * 3 + 1] - P[v[0] * 3 + 1], P[v[1] * 3 + 2] - P[v[0] * 3 + 2]);
      e2.set(P[v[2] * 3] - P[v[0] * 3], P[v[2] * 3 + 1] - P[v[0] * 3 + 1], P[v[2] * 3 + 2] - P[v[0] * 3 + 2]);
      nrm.crossVectors(e1, e2).normalize().multiplyScalar(0.002);
      // Step just off the face: still inside a solid means it is covered.
      const pts = v.map((k) => [P[k * 3] + nrm.x, P[k * 3 + 1] + nrm.y, P[k * 3 + 2] + nrm.z]);
      const hidden = this.solids.some((b) => pts.every((q) =>
        q[0] > b[0] - E && q[1] > b[1] - E && q[2] > b[2] - E && q[0] < b[3] + E && q[1] < b[4] + E && q[2] < b[5] + E))
        || this.balls.some((b) => pts.every((q) => ((q[0] - b[0]) / b[3]) ** 2 + ((q[1] - b[1]) / b[4]) ** 2 + ((q[2] - b[2]) / b[5]) ** 2 < 1));
      if (!hidden) out.push(v[0], v[1], v[2]);
    }
    return out;
  }

  box(
    w: number, h: number, d: number, x: number, y: number, z: number,
    color: number, kind: number = S.Stone, rot?: V3,
  ): this {
    col.setHex(color);
    if (rot) quat.setFromEuler(eul.set(rot[0], rot[1], rot[2]));
    const half = [w / 2, h / 2, d / 2];
    const c = [x, y, z];
    if (!rot) this.solid(x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2);
    for (const [n, u, v] of FACES) {
      const hu = Math.abs(dot(u, half));
      const hv = Math.abs(dot(v, half));
      const hn = Math.abs(dot(n, half));
      const ids: number[] = [];
      for (let i = 0; i < 4; i++) {
        const su = i === 0 || i === 3 ? -1 : 1;
        const sv = i < 2 ? -1 : 1;
        pnt.set(
          n[0] * hn + u[0] * su * hu + v[0] * sv * hv,
          n[1] * hn + u[1] * su * hu + v[1] * sv * hv,
          n[2] * hn + u[2] * su * hu + v[2] * sv * hv,
        );
        nrm.set(n[0], n[1], n[2]);
        if (rot) {
          pnt.applyQuaternion(quat);
          nrm.applyQuaternion(quat);
        }
        // UVs follow position, so courses line up between neighbouring boxes.
        ids.push(this.vert(
          [pnt.x + x, pnt.y + y, pnt.z + z], [nrm.x, nrm.y, nrm.z],
          su * hu + dot(u, c), sv * hv + dot(v, c), kind,
          this.inking ? [hu + su * hu, hu - su * hu, hv + sv * hv, hv - sv * hv] : CLEAR,
        ));
      }
      this.idx.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
    }
    return this;
  }

  /** Box with softened edges: corner normals blend across a small chamfer. */
  soft(
    w: number, h: number, d: number, r: number, x: number, y: number, z: number,
    color: number, kind: number = S.Smooth, rot?: V3,
  ): this {
    col.setHex(color);
    if (rot) quat.setFromEuler(eul.set(rot[0], rot[1], rot[2]));
    const half = [w / 2, h / 2, d / 2];
    const base = this.pos.length / 3;
    // Three vertices per corner, one on each face.
    const id = (sx: number, sy: number, sz: number, axis: number) =>
      base + ((sx > 0 ? 4 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 1 : 0)) * 3 + axis;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const s = [sx, sy, sz];
      for (let a = 0; a < 3; a++) {
        const p = s.map((v, i) => v * (half[i] - (i === a ? 0 : r)));
        const n = [0, 0, 0];
        n[a] = s[a];
        pnt.set(p[0], p[1], p[2]);
        nrm.set(n[0], n[1], n[2]);
        if (rot) {
          pnt.applyQuaternion(quat);
          nrm.applyQuaternion(quat);
        }
        this.vert([pnt.x + x, pnt.y + y, pnt.z + z], [nrm.x, nrm.y, nrm.z], p[0] + p[2] + x + z, p[1] + y, kind);
      }
    }
    const tri = (a: number, b: number, c: number, flip: boolean) =>
      this.idx.push(a, flip ? c : b, flip ? b : c);
    for (let a = 0; a < 3; a++) {
      const b = (a + 1) % 3;
      const c = (a + 2) % 3;
      const mk = (sa: number, sb: number, sc: number, axis: number) => {
        const s = [0, 0, 0];
        s[a] = sa;
        s[b] = sb;
        s[c] = sc;
        return id(s[0], s[1], s[2], axis);
      };
      for (const s of [-1, 1]) {
        const q = [mk(s, -1, -1, a), mk(s, 1, -1, a), mk(s, 1, 1, a), mk(s, -1, 1, a)];
        tri(q[0], q[1], q[2], s < 0);
        tri(q[0], q[2], q[3], s < 0);
      }
      // Chamfers along axis a.
      for (const sb of [-1, 1]) for (const sc of [-1, 1]) {
        const flip = sb * sc < 0;
        const q = [mk(-1, sb, sc, b), mk(1, sb, sc, b), mk(1, sb, sc, c), mk(-1, sb, sc, c)];
        tri(q[0], q[2], q[1], flip);
        tri(q[0], q[3], q[2], flip);
      }
    }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      tri(id(sx, sy, sz, 0), id(sx, sy, sz, 1), id(sx, sy, sz, 2), sx * sy * sz < 0);
    }
    return this;
  }

  /** Flat quad, counter-clockwise from outside. `sides` picks which of ab, bc, cd, da get an ink line. */
  quad(a: V3, b: V3, c: V3, d: V3, color: number, kind: number = S.Stone, sides = 15): this {
    col.setHex(color);
    const lines = this.inking ? sides : 0;
    e1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    e2.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    if (e2.lengthSq() < 1e-10) e2.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    nrm.crossVectors(e1, e2).normalize();
    const n: V3 = [nrm.x, nrm.y, nrm.z];
    const ax = Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2;
    const flat = Math.abs(n[1]) > 0.75;
    const off = (p: V3, q: V3, r: V3, bit: number) => (lines & bit ? lineDistance(p, q, r) : FAR);
    const ids = [a, b, c, d].map((p) => this.vert(
      p, n, flat ? p[0] : ax === 0 ? -p[2] * Math.sign(n[0]) : p[0] * (n[2] < 0 ? -1 : 1), flat ? -p[2] : p[1], kind,
      [off(d, a, p, 8), off(b, c, p, 2), off(a, b, p, 1), off(c, d, p, 4)],
    ));
    this.idx.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
    return this;
  }

  /** Four-sided frustum: `w0 x d0` at the bottom to `w1 x d1` at the top, top shifted by `dz`. */
  taper(
    w0: number, d0: number, w1: number, d1: number, h: number,
    x: number, y: number, z: number, color: number, kind: number = S.Smooth, dz = 0,
  ): this {
    const lo = y - h / 2;
    const hi = y + h / 2;
    const p = (s: number, t: number, top: boolean): V3 => top
      ? [x + (s * w1) / 2, hi, z + dz + (t * d1) / 2]
      : [x + (s * w0) / 2, lo, z + (t * d0) / 2];
    return this
      .quad(p(-1, 1, false), p(1, 1, false), p(1, 1, true), p(-1, 1, true), color, kind)
      .quad(p(1, -1, false), p(-1, -1, false), p(-1, -1, true), p(1, -1, true), color, kind)
      .quad(p(1, 1, false), p(1, -1, false), p(1, -1, true), p(1, 1, true), color, kind)
      .quad(p(-1, -1, false), p(-1, 1, false), p(-1, 1, true), p(-1, -1, true), color, kind)
      .quad(p(-1, 1, true), p(1, 1, true), p(1, -1, true), p(-1, -1, true), color, kind)
      .quad(p(-1, -1, false), p(1, -1, false), p(1, 1, false), p(-1, 1, false), color, kind);
  }

  /** Profile of [radius, height] pairs spun around Y. Corners over 40 degrees stay crisp. */
  lathe(
    profile: [number, number][], seg: number, x: number, y: number, z: number,
    color: number, kind: number = S.Smooth, matrix?: Matrix4,
  ): this {
    col.setHex(color);
    const n = profile.length - 1;
    const slope: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const dr = profile[i + 1][0] - profile[i][0];
      const dy = profile[i + 1][1] - profile[i][1];
      const l = Math.hypot(dr, dy) || 1;
      slope.push([dy / l, -dr / l]);
    }
    const normalAt = (s: number, end: number): [number, number] => {
      const o = s + (end ? 1 : -1);
      if (o < 0 || o >= n) return slope[s];
      const d = slope[s][0] * slope[o][0] + slope[s][1] * slope[o][1];
      if (d < 0.77) return slope[s];
      const nx = slope[s][0] + slope[o][0];
      const ny = slope[s][1] + slope[o][1];
      const l = Math.hypot(nx, ny) || 1;
      return [nx / l, ny / l];
    };
    for (let i = 0; i < n; i++) {
      const base = this.pos.length / 3;
      const len = Math.hypot(profile[i + 1][0] - profile[i][0], profile[i + 1][1] - profile[i][1]);
      const sharp = (o: number) => this.inking && o >= 0 && o < n && slope[i][0] * slope[o][0] + slope[i][1] * slope[o][1] < 0.55;
      const [lineLo, lineHi] = [sharp(i - 1), sharp(i + 1)];
      for (let k = 0; k < 2; k++) {
        const [r, h] = profile[i + k];
        const [nr, ny] = normalAt(i, k);
        for (let j = 0; j <= seg; j++) {
          const a = (j / seg) * Math.PI * 2;
          const s = Math.sin(a);
          const c = Math.cos(a);
          pnt.set(s * r + x, h + y, c * r + z);
          nrm.set(s * nr, ny, c * nr);
          if (matrix) {
            pnt.applyMatrix4(matrix);
            nrm.transformDirection(matrix);
          }
          this.vert([pnt.x, pnt.y, pnt.z], [nrm.x, nrm.y, nrm.z], (j / seg) * Math.PI * 2 * Math.max(r, 0.02), h + r, kind,
            [FAR, FAR, lineLo ? k * len : FAR, lineHi ? (1 - k) * len : FAR]);
        }
      }
      for (let j = 0; j < seg; j++) {
        const a = base + j;
        const b = a + seg + 1;
        this.idx.push(a, a + 1, b + 1, a, b + 1, b);
      }
    }
    return this;
  }

  /** Round rod through a list of points. */
  tube(points: V3[], radius: number, seg: number, color: number, kind: number = S.Smooth, steps = points.length * 3): this {
    const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
    return this.add(new TubeGeometry(curve, steps, radius, seg), null, color, kind);
  }

  /** Extrude a 2D outline (XY, counter-clockwise) along Z, centred on z = 0. */
  extrude(outline: [number, number][], depth: number, matrix: Matrix4 | null, color: number, kind: number = S.Smooth): this {
    const n = outline.length;
    const z = depth / 2;
    const put = ([x, y]: [number, number], pz: number): V3 => {
      pnt.set(x, y, pz);
      if (matrix) pnt.applyMatrix4(matrix);
      return [pnt.x, pnt.y, pnt.z];
    };
    for (let i = 0; i < n; i++) {
      const a = outline[i];
      const b = outline[(i + 1) % n];
      const turn = (p: [number, number], q: [number, number], r: [number, number]) => {
        const u = [q[0] - p[0], q[1] - p[1]];
        const v = [r[0] - q[0], r[1] - q[1]];
        return (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]) || 1);
      };
      // Lines run along the rims, and across wherever the outline turns a corner.
      const sides = 10 | (turn(outline[(i + n - 1) % n], a, b) < 0.86 ? 1 : 0) | (turn(a, b, outline[(i + 2) % n]) < 0.86 ? 4 : 0);
      this.quad(put(a, z), put(a, -z), put(b, -z), put(b, z), color, kind, sides);
    }
    col.setHex(color);
    const tris = ShapeUtils.triangulateShape(outline.map(([x, y]) => new Vector2(x, y)), []);
    for (const side of [1, -1]) {
      nrm.set(0, 0, side);
      if (matrix) nrm.transformDirection(matrix);
      const nn: V3 = [nrm.x, nrm.y, nrm.z];
      for (const t of tris) {
        const p = t.map((k) => put(outline[k], side * z));
        const rim = [0, 1, 2].map((e) => {
          const d = Math.abs(t[e] - t[(e + 1) % 3]);
          return this.inking && (d === 1 || d === n - 1);
        });
        const ids = t.map((k, v) => this.vert(p[v], nn, outline[k][0] * side, outline[k][1], kind, [
          rim[0] ? lineDistance(p[0], p[1], p[v]) : FAR, rim[1] ? lineDistance(p[1], p[2], p[v]) : FAR,
          rim[2] ? lineDistance(p[2], p[0], p[v]) : FAR, FAR,
        ]));
        this.idx.push(ids[0], side > 0 ? ids[1] : ids[2], side > 0 ? ids[2] : ids[1]);
      }
    }
    return this;
  }

  /**
   * Wall plate with a round-headed opening `2a` wide: open from `sill` to the
   * spring line, then arched by `rise`. `band` adds a raised surround.
   */
  archWall(
    w: number, y0: number, y1: number, z0: number, z1: number, a: number, sill: number, spring: number, rise: number,
    color: number, kind: number, band?: { width: number; out: number; color: number },
  ): this {
    const zc = (z0 + z1) / 2;
    const zd = z1 - z0;
    const jamb = w / 2 - a;
    this.plain().box(w, sill - y0, zd, 0, (y0 + sill) / 2, zc, color, kind);
    for (const s of [-1, 1]) this.box(jamb, y1 - sill, zd, s * (a + jamb / 2), (sill + y1) / 2, zc, color, kind);
    this.inked().solid(-w / 2, spring + rise, z0, w / 2, y1, z1);
    const n = 8;
    const p = (t: number, grow = 0): [number, number] =>
      [-Math.cos(t * Math.PI) * (a + grow), spring + Math.sin(t * Math.PI) * (rise + grow)];
    for (let i = 0; i < n; i++) {
      const [xa, ya] = p(i / n);
      const [xb, yb] = p((i + 1) / n);
      this.quad([xa, ya, z1], [xb, yb, z1], [xb, y1, z1], [xa, y1, z1], color, kind, band ? 0 : 1);
      this.quad([xb, yb, z0], [xa, ya, z0], [xa, y1, z0], [xb, y1, z0], color, kind, 0);
      this.quad([xa, ya, z0], [xb, yb, z0], [xb, yb, z1], [xa, ya, z1], color, kind, 0);
      if (!band) continue;
      const zo = z1 + band.out;
      const [ca, da] = p(i / n, band.width);
      const [cb, db] = p((i + 1) / n, band.width);
      this.quad([xa, ya, zo], [xb, yb, zo], [cb, db, zo], [ca, da, zo], band.color, S.Stone, 5);
      this.quad([ca, da, zo], [cb, db, zo], [cb, db, z1], [ca, da, z1], band.color, S.Stone, 0);
      this.quad([xa, ya, z1], [xb, yb, z1], [xb, yb, zo], [xa, ya, zo], band.color, S.Stone, 0);
    }
    this.quad([-a, y1, z1], [a, y1, z1], [a, y1, z0], [-a, y1, z0], color, kind, 0);
    if (band) {
      for (const s of [-1, 1]) {
        this.box(band.width, spring - sill, band.out, s * (a + band.width / 2), (sill + spring) / 2, z1 + band.out / 2, band.color);
      }
    }
    return this;
  }

  /** Moulding: a [z, y] outline (front to top to back) swept along X from `x0` to `x1`. */
  profile(points: [number, number][], x0: number, x1: number, color: number, kind: number = S.Stone): this {
    const n = points.length;
    for (let i = 0; i < n; i++) {
      const [za, ya] = points[i];
      const [zb, yb] = points[(i + 1) % n];
      this.quad([x0, ya, za], [x1, ya, za], [x1, yb, zb], [x0, yb, zb], color, kind, 5);
    }
    for (let i = 1; i < n - 1; i++) {
      const [a, b, c] = [points[0], points[i], points[i + 1]];
      this.quad([x1, a[1], a[0]], [x1, c[1], c[0]], [x1, b[1], b[0]], [x1, b[1], b[0]], color, kind, 0);
      this.quad([x0, a[1], a[0]], [x0, b[1], b[0]], [x0, c[1], c[0]], [x0, c[1], c[0]], color, kind, 0);
    }
    return this;
  }

  /** Skin over a stack of closed rings. Edges sharper than `crease` stay crisp. */
  loft(rings: V3[][], color: number, kind: number = S.Smooth, opts: { caps?: boolean; crease?: number } = {}): this {
    const { caps = true, crease = 0.6 } = opts;
    col.setHex(color);
    const n = rings[0].length;
    const m = rings.length - 1;
    const mid = rings.map((r) => r.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n, a[2] + p[2] / n] as V3, [0, 0, 0] as V3));
    const fn: Vector3[][] = [];
    let outward = 0;
    for (let i = 0; i < m; i++) {
      fn.push([]);
      for (let j = 0; j < n; j++) {
        const [a, b, c, d] = [rings[i][j], rings[i][(j + 1) % n], rings[i + 1][(j + 1) % n], rings[i + 1][j]];
        e1.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
        e2.set(d[0] - b[0], d[1] - b[1], d[2] - b[2]);
        const f = new Vector3().crossVectors(e1, e2).normalize();
        fn[i].push(f);
        outward += f.x * (a[0] + c[0] - mid[i][0] - mid[i + 1][0]) + f.y * (a[1] + c[1] - mid[i][1] - mid[i + 1][1]) +
          f.z * (a[2] + c[2] - mid[i][2] - mid[i + 1][2]);
      }
    }
    const flip = outward < 0;
    if (flip) for (const row of fn) for (const f of row) f.negate();
    const run: number[] = [0];
    for (let j = 0; j < n; j++) {
      const a = rings[Math.floor(m / 2)][j];
      const b = rings[Math.floor(m / 2)][(j + 1) % n];
      run.push(run[j] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    }
    let along = 0;
    for (let i = 0; i < m; i++) {
      const step = Math.hypot(mid[i + 1][0] - mid[i][0], mid[i + 1][1] - mid[i][1], mid[i + 1][2] - mid[i][2]);
      for (let j = 0; j < n; j++) {
        const f = fn[i][j];
        const line = (o: Vector3 | undefined, edge: boolean) => this.inking && (o ? o.dot(f) <= crease : edge);
        const [lb, lt, ll, lr] = [
          line(fn[i - 1]?.[j], caps), line(fn[i + 1]?.[j], caps), line(fn[i][(j + n - 1) % n], false), line(fn[i][(j + 1) % n], false),
        ];
        const corner = (ri: number, rj: number) => rings[ri][rj % n];
        const ids = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]].map(([ri, rj]) => {
          nrm.set(0, 0, 0);
          for (const di of [-1, 0]) for (const dj of [-1, 0]) {
            const g = fn[ri + di]?.[(rj + dj + n) % n];
            if (g && g.dot(f) > crease) nrm.add(g);
          }
          nrm.normalize();
          return this.vert(rings[ri][rj % n], [nrm.x, nrm.y, nrm.z], run[rj], along + (ri - i) * step, kind, [
            ll ? lineDistance(corner(i, j), corner(i + 1, j), corner(ri, rj)) : FAR,
            lr ? lineDistance(corner(i, j + 1), corner(i + 1, j + 1), corner(ri, rj)) : FAR,
            lb ? lineDistance(corner(i, j), corner(i, j + 1), corner(ri, rj)) : FAR,
            lt ? lineDistance(corner(i + 1, j), corner(i + 1, j + 1), corner(ri, rj)) : FAR,
          ]);
        });
        if (flip) this.idx.push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]);
        else this.idx.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
      }
      along += step;
    }
    if (!caps) return this;
    for (const end of [0, m]) {
      const r = rings[end];
      const c = mid[end];
      const o = mid[end ? m - 1 : 1];
      e1.set(r[0][0] - c[0], r[0][1] - c[1], r[0][2] - c[2]);
      e2.set(r[1][0] - c[0], r[1][1] - c[1], r[1][2] - c[2]);
      nrm.crossVectors(e1, e2).normalize();
      const back = nrm.x * (c[0] - o[0]) + nrm.y * (c[1] - o[1]) + nrm.z * (c[2] - o[2]) < 0;
      if (back) nrm.negate();
      const nn: V3 = [nrm.x, nrm.y, nrm.z];
      const reach = Math.min(...r.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])));
      const flat = Math.abs(nn[1]) > 0.75;
      const uvOf = (p: V3): [number, number] => [p[0], flat ? p[2] : p[1]];
      const hub = this.vert(c, nn, ...uvOf(c), kind, [FAR, FAR, this.inking ? reach : FAR, FAR]);
      const rim = r.map((p) => this.vert(p, nn, ...uvOf(p), kind, [FAR, FAR, this.inking ? 0 : FAR, FAR]));
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n;
        this.idx.push(hub, back ? rim[k] : rim[j], back ? rim[j] : rim[k]);
      }
    }
    return this;
  }

  /** Four outer walls standing on `y0`, with UVs that start at each wall's corner. */
  facade(w: number, h: number, d: number, x: number, y0: number, z: number, color: number, kind: number, u0: number, v0: number): this {
    const sides: [number, V3, V3, V3][] = [
      [w, [x - w / 2, y0, z + d / 2], [1, 0, 0], [0, 0, 1]], [w, [x + w / 2, y0, z - d / 2], [-1, 0, 0], [0, 0, -1]],
      [d, [x + w / 2, y0, z + d / 2], [0, 0, -1], [1, 0, 0]], [d, [x - w / 2, y0, z - d / 2], [0, 0, 1], [-1, 0, 0]],
    ];
    col.setHex(color);
    for (const [len, o, u, n] of sides) {
      const ids = [[0, 0], [len, 0], [len, h], [0, h]].map(([a, b]) => this.vert(
        [o[0] + u[0] * a, o[1] + b, o[2] + u[2] * a], n, u0 + a, v0 + b, kind, [a, len - a, b, h - b],
      ));
      this.idx.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
    }
    return this;
  }

  /** Append any Three primitive, transformed and tinted. */
  add(geometry: BufferGeometry, matrix: Matrix4 | null, color: number, kind: number = S.Smooth): this {
    if (matrix) geometry.applyMatrix4(matrix);
    col.setHex(color);
    const p = geometry.getAttribute('position');
    const n = geometry.getAttribute('normal');
    const base = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const [nx, ny, nz] = [n.getX(i), n.getY(i), n.getZ(i)];
      // Metre-scale UVs from whichever side the surface faces, so dots keep their size.
      const up = Math.abs(ny) > 0.7;
      const side = Math.abs(nx) > Math.abs(nz);
      this.vert([x, y, z], [nx, ny, nz], up || !side ? x : z, up ? z : y, kind);
    }
    const count = geometry.index ? geometry.index.count : p.count;
    for (let i = 0; i < count; i++) this.idx.push(base + (geometry.index ? geometry.index.getX(i) : i));
    geometry.dispose();
    return this;
  }

  /** Raised lettering facing +Z (or -Z when `back`), drawn from strokes. */
  text(
    str: string, size: number, x: number, y: number, z: number, color: number,
    opts: { vertical?: boolean; depth?: number; back?: boolean; both?: boolean; gap?: number } = {},
  ): this {
    const { vertical = false, depth = 0.06, back = false, both = false, gap = 0.2 } = opts;
    const dir = back ? -1 : 1;
    const widths = [...str].map((c) => (GLYPHS[c]?.w ?? 0.35) * size);
    const total = widths.reduce((a, b) => a + b, 0) + gap * size * (str.length - 1);
    let pen = -total / 2;
    const rows = str.length;
    const front = z + dir * depth;
    const step = dir * Math.min(0.035, depth * 0.3);
    const put = (pts: [number, number][], zf: number, c: number, turn: boolean) => {
      const f = pts.map(([px, py]): V3 => [px, py, zf]);
      if (turn) this.quad(f[3], f[2], f[1], f[0], c, S.Letter, 0);
      else this.quad(f[0], f[1], f[2], f[3], c, S.Letter, 0);
    };
    [...str].forEach((c, i) => {
      const glyph = GLYPHS[c];
      const cx = vertical ? 0 : pen + widths[i] / 2;
      const cy = vertical ? ((rows - 1) / 2 - i) * size * 1.26 : 0;
      pen += widths[i] + gap * size;
      if (!glyph) return;
      for (const poly of glyph.polys) {
        // Ink backing, fattened and dropped a little down and to the right, then the letter itself.
        const place = (q: [number, number][], ox: number, oy: number) => q.map(([px, py]): [number, number] =>
          [x + dir * (cx + (px - glyph.w / 2 + ox) * size), y + cy + (py - 0.5 + oy) * size]);
        const fat = place(grow(poly, 0.065), 0, 0);
        const drop = place(grow(poly, 0.065), 0.06, -0.06);
        const face = place(poly, 0, 0);
        put(face, front, color, false);
        put(fat, front - step, INK_HEX, false);
        put(drop, front - step, INK_HEX, false);
        if (!both) continue;
        put(face, front - step * 3, color, true);
        put(fat, front - step * 2, INK_HEX, true);
        put(drop, front - step * 2, INK_HEX, true);
      }
    });
    return this;
  }

  /** Move, turn or mirror every vertex added since `from`. */
  apply(from: number, matrix: Matrix4): this {
    this.solids.length = 0;
    for (let i = from; i < this.mark; i++) {
      pnt.set(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]).applyMatrix4(matrix);
      nrm.set(this.nor[i * 3], this.nor[i * 3 + 1], this.nor[i * 3 + 2]).transformDirection(matrix);
      this.pos.splice(i * 3, 3, pnt.x, pnt.y, pnt.z);
      this.nor.splice(i * 3, 3, nrm.x, nrm.y, nrm.z);
    }
    if (matrix.determinant() < 0) {
      for (let i = 0; i < this.idx.length; i += 3) {
        if (this.idx[i] >= from) [this.idx[i + 1], this.idx[i + 2]] = [this.idx[i + 2], this.idx[i + 1]];
      }
    }
    return this;
  }

  /** Vertex count so far; pair with `paint` to recolour what was added since. */
  get mark(): number {
    return this.pos.length / 3;
  }

  /** Multiply the colour of every vertex added since `from` by `fn(x, y, z)`. */
  paint(from: number, fn: (x: number, y: number, z: number) => number): this {
    for (let i = from; i < this.pos.length / 3; i++) {
      const k = fn(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]);
      for (let c = 0; c < 3; c++) this.col[i * 3 + c] *= k;
    }
    return this;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute('aEdge', new BufferAttribute(new Float32Array(this.edge), 4));
    g.setAttribute('aKind', new BufferAttribute(new Float32Array(this.kind), 1));
    g.setIndex(this.visible());
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/**
 * Shell that draws a shape's outline: same triangles, but every corner has one
 * averaged normal so the shell stays closed when the shader pushes it outwards.
 */
export function makeHull(source: BufferGeometry): BufferGeometry {
  const p = source.getAttribute('position');
  const n = source.getAttribute('normal');
  const index = new Map<string, number>();
  const pos: number[] = [];
  const nor: number[] = [];
  const remap = new Uint32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.round(p.getX(i) * 2000)},${Math.round(p.getY(i) * 2000)},${Math.round(p.getZ(i) * 2000)}`;
    let k = index.get(key);
    if (k === undefined) {
      k = pos.length / 3;
      index.set(key, k);
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(0, 0, 0);
    }
    nor[k * 3] += n.getX(i);
    nor[k * 3 + 1] += n.getY(i);
    nor[k * 3 + 2] += n.getZ(i);
    remap[i] = k;
  }
  for (let i = 0; i < nor.length; i += 3) {
    const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1;
    for (let k = 0; k < 3; k++) nor[i + k] /= l;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  const idx = source.index!;
  const kind = source.getAttribute('aKind');
  const tri: number[] = [];
  for (let i = 0; i < idx.count; i += 3) {
    const k = kind ? kind.getX(idx.getX(i)) : 0;
    if (Math.abs(k - S.Letter) < 0.05 || Math.abs(k - S.Decal) < 0.05) continue;
    const [a, b, c] = [remap[idx.getX(i)], remap[idx.getX(i + 1)], remap[idx.getX(i + 2)]];
    if (a !== b && b !== c && a !== c) tri.push(a, b, c);
  }
  g.setIndex(tri);
  return g;
}

/**
 * Append a plain stand-in that only the shadow pass draws. Both live in one
 * buffer; the mesh switches index range around the shadow draw.
 */
export function withShadow(main: BufferGeometry, proxy: BufferGeometry): { geometry: BufferGeometry; main: number; shadow: number } {
  const geometry = new BufferGeometry();
  const base = main.getAttribute('position').count;
  for (const name of Object.keys(main.attributes)) {
    const a = main.getAttribute(name);
    const b = proxy.getAttribute(name);
    const joined = new Float32Array(a.array.length + b.array.length);
    joined.set(a.array);
    joined.set(b.array, a.array.length);
    geometry.setAttribute(name, new BufferAttribute(joined, a.itemSize));
  }
  const ia = Array.from(main.index!.array);
  const ib = Array.from(proxy.index!.array, (i) => i + base);
  geometry.setIndex([...ia, ...ib]);
  geometry.setDrawRange(0, ia.length);
  return { geometry, main: ia.length, shadow: ib.length };
}

import { Matrix4 } from '@iwsdk/core';
import { GeoBuilder, S } from './geo.js';

/**
 * Façade pieces. Depths are measured from the column line and every layer has
 * its own, so no two visible surfaces ever share a plane (that is what makes
 * buildings flicker): wall face 0.30, piers 0.36, bases and capitals 0.41+.
 * Walls are placed 0.15 outside the line, so local z = depth - 0.15.
 */
export const BAY = 4;
export const STOREY = 3.5;
export const WALL_OFFSET = 0.15;
const HALF = STOREY / 2;
const Z0 = -0.15;
const Z1 = 0.15;

const LIME = 0xffc62e;
const LIME_HI = 0xfff0cc;
const BRICK = 0xffffff;
const TRIM = 0xfff0cc;
const BRONZE = 0x27348b;
const GILT = 0xffe14d;

/** Columns run 4 cm into the storey above, where the next base hides the joint. */
const shaft = (g: GeoBuilder, w: number, color: number, kind: number) => g.box(w, STOREY + 0.04, w, 0, 0.02, 0, color, kind);

export const interiorColumn = () => shaft(new GeoBuilder(), 0.5, 0xcabfe6, S.Stone)
  .box(0.62, 0.16, 0.62, 0, -HALF + 0.08, 0, 0x8d7fc2)
  .box(0.66, 0.12, 0.66, 0, HALF - 0.32, 0, 0xe3dcf5)
  .build();

export const hotelPier = () => shaft(new GeoBuilder(), 0.72, LIME_HI, S.Ashlar)
  .box(0.86, 0.36, 0.86, 0, -HALF + 0.18, 0, LIME)
  .box(0.8, 0.07, 0.8, 0, -HALF + 0.41, 0, LIME_HI)
  .box(0.8, 0.07, 0.8, 0, HALF - 0.66, 0, LIME_HI)
  .taper(0.76, 0.76, 0.94, 0.94, 0.16, 0, HALF - 0.44, 0, LIME_HI, S.Stone)
  .box(0.94, 0.1, 0.94, 0, HALF - 0.31, 0, LIME_HI)
  .build();

export const brickPier = () => shaft(new GeoBuilder(), 0.72, BRICK, S.Brick)
  .box(0.84, 0.3, 0.84, 0, -HALF + 0.15, 0, TRIM, S.Trim)
  .box(0.8, 0.07, 0.8, 0, -HALF + 0.335, 0, TRIM, S.Trim)
  .box(0.8, 0.14, 0.8, 0, HALF - 0.4, 0, BRICK, S.Brick)
  .box(0.88, 0.12, 0.88, 0, HALF - 0.27, 0, TRIM, S.Trim)
  .build();

export const officePier = () => shaft(new GeoBuilder(), 0.72, 0xf4f8ff, S.Smooth)
  .box(0.8, 0.22, 0.8, 0, -HALF + 0.11, 0, 0x27348b, S.Smooth)
  .box(0.3, STOREY - 0.14, 0.86, 0, 0.07, 0, 0xffffff, S.Smooth)
  .box(0.86, STOREY - 0.14, 0.3, 0, 0.07, 0, 0xffffff, S.Smooth)
  .build();

export const hotelWall = () => {
  const g = new GeoBuilder()
    .archWall(BAY, -HALF, HALF, Z0, Z1, 1.3, -0.8, 0.72, 0.5, LIME, S.Ashlar, { width: 0.2, out: 0.06, color: LIME_HI })
    // Keystone, sill and brackets.
    .extrude([[-0.13, 1.1], [0.13, 1.1], [0.21, 1.6], [-0.21, 1.6]], 0.14, new Matrix4().makeTranslation(0, 0, 0.21), LIME_HI, S.Stone)
    .box(3.0, 0.14, 0.34, 0, -0.85, 0.1, LIME_HI)
    .box(0.18, 0.22, 0.16, -1.2, -1.03, 0.22, LIME_HI)
    .box(0.18, 0.22, 0.16, 1.2, -1.03, 0.22, LIME_HI)
    .box(BAY, 0.14, 0.19, 0, -HALF + 0.07, 0.1, LIME_HI)
    // Cast bronze spandrel.
    .box(2.14, 0.5, 0.05, 0, -1.26, 0.17, 0xe8303f, S.Paint)
    .box(2.14, 0.06, 0.09, 0, -1.03, 0.185, 0xff6b5e, S.Paint)
    .box(2.14, 0.06, 0.09, 0, -1.49, 0.185, 0xff6b5e, S.Paint);
  for (let i = -2; i <= 2; i++) {
    g.box(0.2, 0.2, 0.05, i * 0.42, -1.26, 0.2, i % 2 ? 0xfff0cc : GILT, S.Paint, [0, 0, Math.PI / 4]);
  }
  // Window joinery, then curtains just inside the room.
  for (const x of [-1.25, -0.45, 0.45, 1.25]) g.box(0.08, 2.1, 0.1, x, 0.25, 0, BRONZE, S.Paint);
  g.box(2.6, 0.1, 0.12, 0, 0.66, 0, BRONZE, S.Paint).box(2.6, 0.08, 0.1, 0, -0.76, 0, BRONZE, S.Paint);
  for (const s of [-1, 1]) {
    g.box(0.46, 2.1, 0.07, s * 1.06, 0.25, -0.24, 0xe8303f, S.Fabric);
  }
  return g.build();
};

/** Hotel ground floor: tall glazed arches on a granite plinth. */
export const lobby = () => {
  const g = new GeoBuilder()
    .archWall(BAY, -HALF, HALF, Z0, Z1, 1.42, -1.4, 0.2, 0.95, LIME, S.Ashlar, { width: 0.18, out: 0.06, color: LIME_HI })
    .extrude([[-0.12, 1.02], [0.12, 1.02], [0.2, 1.56], [-0.2, 1.56]], 0.16, new Matrix4().makeTranslation(0, 0, 0.22), LIME_HI, S.Stone)
    .box(BAY, 0.34, 0.37, 0, -HALF + 0.17, 0.01, 0x27348b)
    .box(BAY, 0.1, 0.22, 0, HALF - 0.06, 0.09, LIME_HI);
  const brass = 0xffb800;
  for (const x of [-1.37, -0.72, 0, 0.72, 1.37]) g.box(x === 0 ? 0.09 : 0.07, x % 1.37 === 0 && x !== 0 ? 1.7 : 1.6, 0.1, x, -0.6, 0, brass, S.Metal);
  g.box(2.84, 0.12, 0.14, 0, 0.2, 0, brass, S.Metal).box(2.84, 0.16, 0.12, 0, -1.32, 0, brass, S.Metal);
  for (const a of [-0.9, -0.3, 0.3, 0.9]) {
    g.box(0.06, 1.0, 0.08, Math.sin(a) * 0.62, 0.2 + Math.cos(a) * 0.5, 0, brass, S.Metal, [0, 0, -a * 1.05]);
  }
  // Pull handles.
  for (const x of [-0.12, 0.12]) g.box(0.04, 0.6, 0.06, x, -0.55, 0.08, 0xffe14d, S.Metal);
  return g.build();
};

/** Timber shopfront. The instance tint is the paint colour. */
export const storefront = () => {
  const W = 0xffffff;
  const g = new GeoBuilder()
    .box(BAY, 0.62, 0.3, 0, 1.44, 0, 0xd8d8d8, S.Smooth)
    .box(0.5, 2.88, 0.3, -1.75, -0.31, 0, 0xd8d8d8, S.Smooth)
    .box(0.5, 2.88, 0.3, 1.75, -0.31, 0, 0xd8d8d8, S.Smooth)
    .box(3.0, 0.62, 0.24, 0, -1.44, 0, 0xc4c4c4, S.Smooth)
    .box(1.28, 0.34, 0.05, -0.7, -1.42, 0.135, W, S.Paint)
    .box(1.28, 0.34, 0.05, 0.7, -1.42, 0.135, W, S.Paint)
    .box(3.1, 0.08, 0.34, 0, -1.12, 0.04, W, S.Paint)
    // Fascia board with a small cornice; signs hang here.
    .box(3.24, 0.54, 0.16, 0, 1.32, 0.2, W, S.Paint)
    .box(3.24, 0.09, 0.3, 0, 1.63, 0.24, W, S.Paint)
    .box(3.24, 0.04, 0.24, 0, 1.56, 0.2, GILT, S.Trim)
    .box(3.24, 0.05, 0.2, 0, 1.03, 0.2, GILT, S.Trim);
  for (const s of [-1, 1]) {
    g.box(0.16, 2.6, 0.1, s * 1.54, -0.3, 0.18, W, S.Paint)
      .box(0.24, 0.24, 0.16, s * 1.54, -1.6, 0.18, W, S.Paint)
      .box(0.24, 0.12, 0.16, s * 1.54, 0.92, 0.18, W, S.Paint);
  }
  for (const x of [-1.46, -0.5, 0.5, 1.46]) g.box(0.08, 2.2, 0.12, x, 0, 0, 0xe4e4e4, S.Paint);
  g.box(2.9, 0.07, 0.12, 0, 0.42, 0, 0xe4e4e4, S.Paint);
  // Display shelf behind the glass.
  g.box(2.8, 0.06, 0.5, 0, -1.02, -0.42, 0xd97b2f, S.Trim);
  const goods = [0xff8a3c, 0xffe14d, 0xe8303f, 0x2fa4ff, 0xfff0cc, 0x7ddc3a, 0xff5fa2];
  goods.forEach((c, i) => g.box(0.24, 0.18 + (i % 3) * 0.1, 0.24, -1.14 + i * 0.38, -0.9 + (i % 3) * 0.05, -0.42, c, S.Trim));
  // Striped awning: canvas both sides, closed ends and a valance.
  const [yt, zt, yb, zb] = [1.0, 0.3, 0.52, 1.2];
  const x = 1.56;
  g.quad([-x, yb, zb], [x, yb, zb], [x, yt, zt], [-x, yt, zt], W, S.Fabric)
    .quad([-x, yt - 0.03, zt], [x, yt - 0.03, zt], [x, yb - 0.03, zb], [-x, yb - 0.03, zb], 0xb0b0b0, S.Fabric)
    .quad([-x, yb - 0.22, zb], [x, yb - 0.22, zb], [x, yb, zb], [-x, yb, zb], W, S.Fabric)
    .quad([x, yb - 0.22, zb - 0.01], [-x, yb - 0.22, zb - 0.01], [-x, yb, zb - 0.01], [x, yb, zb - 0.01], 0xb0b0b0, S.Fabric);
  for (const s of [-1, 1]) {
    const p: [number, number, number][] = [[s * x, yb, zt], [s * x, yb, zb], [s * x, yt, zt], [s * x, yt, zt]];
    g.quad(p[0], p[1], p[2], p[3], 0xd0d0d0, S.Smooth).quad(p[1], p[0], p[2], p[3], 0xd0d0d0, S.Smooth);
  }
  return g.build();
};

export const brickWall = () => {
  const g = new GeoBuilder()
    .archWall(BAY, -HALF, HALF, Z0, Z1, 0.95, -0.75, 0.96, 0.2, BRICK, S.Brick);
  // Voussoirs fan across the head, with a stone keystone.
  for (let i = -4; i <= 4; i++) {
    if (i === 0) continue;
    const x = i * 0.235;
    const y = 1.3 - (i * i) * 0.0105;
    g.box(0.2, 0.32, 0.08, x, y, 0.15, i % 2 ? 0xa9a3c4 : 0xe9e6f5, S.Stone, [0, 0, -i * 0.045]);
  }
  return g
    .extrude([[-0.12, 1.1], [0.12, 1.1], [0.17, 1.56], [-0.17, 1.56]], 0.14, new Matrix4().makeTranslation(0, 0, 0.18), TRIM, S.Trim)
    .box(2.3, 0.16, 0.4, 0, -0.81, 0.05, TRIM, S.Trim)
    .box(0.16, 0.14, 0.12, -0.98, -0.96, 0.2, TRIM, S.Trim)
    .box(0.16, 0.14, 0.12, 0.98, -0.96, 0.2, TRIM, S.Trim)
    .box(BAY, 0.13, 0.19, 0, -HALF + 0.3, 0.1, TRIM, S.Trim)
    // Pair of sashes.
    .box(0.1, 1.95, 0.1, -0.9, 0.2, -0.02, 0xffffff, S.Trim)
    .box(0.1, 1.95, 0.1, 0.9, 0.2, -0.02, 0xffffff, S.Trim)
    .box(0.14, 1.95, 0.12, 0, 0.2, -0.02, 0xffffff, S.Trim)
    .box(1.9, 0.08, 0.12, 0, 0.24, -0.02, 0xffffff, S.Trim)
    .box(1.9, 0.1, 0.1, 0, -0.7, -0.02, 0xffffff, S.Trim)
    .box(1.9, 0.26, 0.09, 0, 1.06, -0.02, 0xffffff, S.Trim)
    .box(0.05, 0.8, 0.07, -0.46, 0.62, -0.02, 0xffffff, S.Trim)
    .box(0.05, 0.8, 0.07, 0.46, 0.62, -0.02, 0xffffff, S.Trim)
    // Half-drawn blind and curtain.
    .box(0.82, 0.62, 0.03, -0.47, 0.82, -0.2, 0xffe9a8, S.Trim)
    .box(0.24, 1.8, 0.06, 0.78, 0.2, -0.22, 0xffb84d, S.Trim)
    .build();
};

export const officeWall = () => {
  const g = new GeoBuilder()
    .box(BAY, 0.86, 0.3, 0, -1.32, 0, 0x2fa4ff, S.Smooth)
    .box(BAY, 0.36, 0.3, 0, 1.57, 0, 0x2fa4ff, S.Smooth)
    .box(0.4, 2.28, 0.3, -1.8, 0.25, 0, 0x2fa4ff, S.Smooth)
    .box(0.4, 2.28, 0.3, 1.8, 0.25, 0, 0x2fa4ff, S.Smooth)
    // Back-painted glass spandrels.
    .box(1.02, 0.62, 0.03, -1.06, -1.33, 0.16, 0x123a8c, S.Pane)
    .box(1.02, 0.62, 0.03, 0, -1.33, 0.16, 0x123a8c, S.Pane)
    .box(1.02, 0.62, 0.03, 1.06, -1.33, 0.16, 0x123a8c, S.Pane)
    .box(3.26, 0.09, 0.4, 0, -0.9, 0.06, 0xf4f8ff, S.Smooth)
    // Sunshade blade.
    .box(3.26, 0.06, 0.56, 0, 1.36, 0.4, 0xffffff, S.Smooth)
    .box(0.08, 0.16, 0.5, -1.1, 1.44, 0.38, 0xf4f8ff, S.Smooth)
    .box(0.08, 0.16, 0.5, 1.1, 1.44, 0.38, 0xf4f8ff, S.Smooth);
  for (const x of [-1.6, -0.53, 0.53, 1.6]) g.box(0.09, 2.28, 0.16, x, 0.25, 0.02, 0x27348b, S.Smooth);
  g.box(3.2, 0.07, 0.12, 0, -0.35, 0, 0x27348b, S.Smooth);
  return g.build();
};

export const hotelCornice = () => {
  const g = new GeoBuilder().profile([
    [-0.14, -0.03], [0.17, -0.03], [0.17, 0.16], [0.25, 0.22], [0.25, 0.32], [0.42, 0.46], [0.5, 0.48], [0.5, 0.6],
    [0.12, 0.66], [0.12, 1.04], [0.18, 1.06], [0.18, 1.14], [-0.13, 1.16],
  ], -BAY / 2, BAY / 2, LIME_HI);
  for (let i = 0; i < 10; i++) g.box(0.2, 0.15, 0.17, -1.8 + i * 0.4, 0.385, 0.3, LIME);
  for (let i = 0; i < 4; i++) g.box(0.66, 0.2, 0.05, -1.5 + i, 0.85, 0.13, LIME);
  return g.build();
};

export const brickCornice = () => {
  const g = new GeoBuilder()
    .profile([[-0.14, -0.03], [0.165, -0.03], [0.165, 0.3], [0.25, 0.3], [0.25, 0.62], [-0.13, 0.62]], -BAY / 2, BAY / 2, BRICK, S.Brick)
    .profile([[-0.17, 0.61], [0.3, 0.61], [0.33, 0.66], [0.33, 0.73], [-0.17, 0.77]], -BAY / 2, BAY / 2, TRIM, S.Trim);
  for (let i = 0; i < 8; i++) g.box(0.22, 0.2, 0.12, -1.75 + i * 0.5, 0.2, 0.2, i % 2 ? 0xa9a3c4 : BRICK, S.Brick);
  return g.build();
};

export const officeCornice = () => new GeoBuilder()
  .profile([[-0.14, -0.03], [0.165, -0.03], [0.165, 0.72], [0.26, 0.74], [0.26, 0.86], [-0.14, 0.88]], -BAY / 2, BAY / 2, 0x2fa4ff, S.Smooth)
  .box(BAY - 0.02, 0.1, 0.06, 0, 0.3, 0.17, 0x27348b, S.Smooth)
  .build();

export const hotelCap = () => new GeoBuilder()
  .taper(0.98, 0.98, 1.34, 1.34, 0.5, 0, 0.21, 0, LIME_HI, S.Stone)
  .box(1.42, 0.17, 1.42, 0, 0.53, 0, LIME_HI)
  .box(0.84, 0.72, 0.84, 0, 0.9, 0, LIME)
  .box(0.98, 0.12, 0.98, 0, 1.3, 0, LIME_HI)
  .lathe([[0, 0], [0.26, 0], [0.24, 0.08], [0.12, 0.14], [0.2, 0.3], [0.26, 0.45], [0.2, 0.6], [0.08, 0.68], [0.06, 0.8], [0, 0.84]], 10, 0, 1.36, 0, LIME_HI, S.Stone)
  .build();

export const brickCap = () => new GeoBuilder()
  .box(0.92, 1.0, 0.92, 0, 0.46, 0, BRICK, S.Brick)
  .taper(1.12, 1.12, 0.9, 0.9, 0.16, 0, 1.03, 0, TRIM, S.Trim)
  .build();

export const officeCap = () => new GeoBuilder()
  .box(0.88, 0.96, 0.88, 0, 0.44, 0, 0xf4f8ff, S.Smooth)
  .box(0.96, 0.08, 0.96, 0, 0.94, 0, 0x27348b, S.Smooth)
  .build();

/** One landing of an iron fire escape, with the stair down to the next. */
export const fireEscape = () => {
  const c = 0x2b2352;
  const g = new GeoBuilder()
    .box(3.0, 0.06, 1.0, 0, 0, 0.62, c, S.Smooth)
    .box(3.0, 0.1, 0.06, 0, 1.0, 1.1, c, S.Smooth)
    .box(3.0, 0.06, 0.05, 0, 0.52, 1.1, c, S.Smooth)
    .box(3.06, 0.14, 0.05, 0, 0.02, 1.13, 0x4a3f86, S.Smooth);
  for (const x of [-1.47, 1.47]) {
    g.box(0.06, 0.1, 1.0, x, 1.0, 0.62, c, S.Smooth).box(0.05, 0.06, 1.0, x, 0.52, 0.62, c, S.Smooth);
    g.box(0.07, 0.07, 1.15, x * 0.9, -0.36, 0.6, c, S.Smooth, [-0.65, 0, 0]);
  }
  for (let i = 0; i <= 6; i++) g.box(0.05, 1.0, 0.05, -1.47 + i * 0.49, 0.52, 1.1, c, S.Smooth);
  // Stair stringers and treads.
  const a = Math.atan2(3.42, 2.3);
  for (const z of [0.42, 0.92]) g.box(4.1, 0.14, 0.05, 0.1, -1.72, z, c, S.Smooth, [0, 0, a]);
  for (let i = 0; i < 9; i++) g.box(0.24, 0.05, 0.5, 1.0 - i * 0.235, -0.36 - i * 0.345, 0.67, 0x4a3f86, S.Smooth);
  return g.build();
};

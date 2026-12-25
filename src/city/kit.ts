import { type BufferGeometry, IcosahedronGeometry } from '@iwsdk/core';
import { at, GeoBuilder, S } from './geo.js';
import * as F from './kit-facades.js';
import * as N from './kit-nods.js';
import * as P from './kit-props.js';

import { BAY, STOREY } from './kit-facades.js';

export { BAY, STOREY, WALL_OFFSET } from './kit-facades.js';

/** Local-space hole in a wall piece that shots and players can pass through. */
export interface Opening { x0: number; x1: number; y0: number; y1: number }

export interface MeshDef {
  build: () => BufferGeometry;
  opening?: Opening;
  /** Colour of the rubble and dust this piece makes. */
  debris: number;
  glass?: boolean;
  /** Metres the mesh is shifted down so its bounding box is centred on the piece. */
  lift?: number;
  /** Drawn with an ink outline around its silhouette. */
  outline?: boolean;
  /** Burns and blows up when hit. */
  fuel?: boolean;
  /** Simple stand-in for the shadow pass, or false to cast nothing. Defaults to the piece itself. */
  shadow?: false | (() => GeoBuilder);
}

const block = (w: number, h: number, d: number, y = 0, z = 0) => () => new GeoBuilder().box(w, h, d, 0, y, z, 0xffffff);

/** Wall plate with a square hole, plus one projecting ledge. */
const pierced = (a: number, y0: number, y1: number, ledge?: [number, number, number, number]) => () => {
  const h = STOREY / 2;
  const g = new GeoBuilder()
    .box(BAY, y0 + h, 0.3, 0, (y0 - h) / 2, 0, 0xffffff)
    .box(BAY, h - y1, 0.3, 0, (y1 + h) / 2, 0, 0xffffff)
    .box(BAY / 2 - a, y1 - y0, 0.3, -(a + BAY / 2) / 2, (y0 + y1) / 2, 0, 0xffffff)
    .box(BAY / 2 - a, y1 - y0, 0.3, (a + BAY / 2) / 2, (y0 + y1) / 2, 0, 0xffffff);
  if (ledge) g.box(ledge[0], 0.08, ledge[1], 0, ledge[2], ledge[3], 0xffffff);
  return g;
};

const slab = (finish: number, finishKind: number) => () => new GeoBuilder()
  .box(4, 0.24, 4, 0, 0, 0, 0xd6cbf0)
  .box(3.96, 0.03, 3.96, 0, 0.13, 0, finish, finishKind)
  .box(0.26, 0.26, 4, 0, -0.23, 0, 0xb9abe0)
  .box(4, 0.24, 0.26, 0, -0.22, 0, 0xb9abe0)
  .build();

/** Rooms put their partition on local -Z, which is always turned away from the street. */
const bedroom = () => new GeoBuilder()
  .box(3.3, 0.02, 2.6, 0, 0.03, 0.2, 0x7a5cff)
  .box(1.7, 0.36, 2.1, -0.6, 0.24, -0.1, 0xb8592a, S.Wood)
  .box(1.64, 0.24, 2.04, -0.6, 0.52, -0.1, 0xffffff, S.Stone)
  .box(1.7, 0.14, 1.3, -0.6, 0.62, 0.3, 0xff3f7f, S.Stone)
  .box(1.86, 1.2, 0.12, -0.6, 0.72, -1.2, 0x8a3f1e, S.Wood)
  .box(0.6, 0.18, 0.38, -1.02, 0.72, -0.88, 0xffffff, S.Stone)
  .box(0.6, 0.18, 0.38, -0.18, 0.72, -0.88, 0xffffff, S.Stone)
  .box(0.5, 0.55, 0.45, 0.75, 0.3, -1.0, 0xb8592a, S.Wood)
  .lathe([[0.1, 0.58], [0.03, 0.64], [0.03, 0.86]], 6, 0.75, 0, -1.0, 0xffc62e, S.Metal)
  .lathe([[0.2, 0.84], [0.12, 1.12], [0, 1.12]], 8, 0.75, 0, -1.0, 0xfff07a, S.Glow)
  .box(3.2, 3.0, 0.1, 0, 1.52, -1.6, 0x8fe3ff)
  .box(3.2, 0.16, 0.04, 0, 0.1, -1.53, 0xffffff)
  .box(0.98, 0.72, 0.05, -0.6, 1.85, -1.53, 0xffc62e, S.Wood)
  .box(0.84, 0.58, 0.02, -0.6, 1.85, -1.495, 0xff6b5e)
  .build();

const lounge = () => new GeoBuilder()
  .box(3.2, 0.02, 2.8, 0, 0.03, 0.1, 0xffc62e)
  .box(2.0, 0.34, 0.9, -0.2, 0.3, -0.8, 0x12b0a0, S.Stone)
  .box(2.0, 0.62, 0.26, -0.2, 0.68, -1.16, 0x12b0a0, S.Stone)
  .box(0.26, 0.5, 0.92, -1.28, 0.42, -0.8, 0x0d8c84, S.Stone)
  .box(0.26, 0.5, 0.92, 0.88, 0.42, -0.8, 0x0d8c84, S.Stone)
  .box(0.4, 0.4, 0.16, -0.8, 0.62, -0.96, 0xffe14d, S.Stone, [-0.3, 0.2, 0])
  .box(1.1, 0.06, 0.6, -0.1, 0.42, 0.35, 0xb8592a, S.Wood)
  .box(0.08, 0.4, 0.5, -0.55, 0.2, 0.35, 0xb8592a, S.Wood).box(0.08, 0.4, 0.5, 0.35, 0.2, 0.35, 0xb8592a, S.Wood)
  .lathe([[0.18, 0], [0.24, 0.42], [0, 0.42]], 8, 1.35, 0, 0.6, 0xe8303f, S.Stone)
  .add(new IcosahedronGeometry(0.42, 0), at(1.35, 0.85, 0.6), 0x7fdc3c, S.Foliage)
  .lathe([[0.16, 0], [0.03, 0.05], [0.03, 1.45]], 6, 1.35, 0, -1.1, 0x2b2352, S.Metal)
  .lathe([[0.26, 1.4], [0.16, 1.78], [0, 1.78]], 8, 1.35, 0, -1.1, 0xfff07a, S.Glow)
  .box(3.2, 3.0, 0.1, 0, 1.52, -1.6, 0xffb3d1)
  .box(3.2, 0.16, 0.04, 0, 0.1, -1.53, 0xffffff)
  .box(1.3, 0.8, 0.05, -0.2, 1.8, -1.53, 0x2b2352)
  .box(1.18, 0.68, 0.02, -0.2, 1.8, -1.495, 0x2fa4ff)
  .build();

const office = () => new GeoBuilder()
  .box(3.3, 0.02, 3.2, 0, 0.03, 0, 0x5b6fd6)
  .box(1.7, 0.05, 0.8, -0.7, 0.74, 0.5, 0xffc27a, S.Wood)
  .box(0.05, 0.72, 0.75, -1.5, 0.37, 0.5, 0x3a2f6e, S.Smooth).box(0.05, 0.72, 0.75, 0.1, 0.37, 0.5, 0x3a2f6e, S.Smooth)
  .box(0.66, 0.42, 0.04, -0.7, 1.08, 0.3, 0x1f1836, S.Smooth).box(0.6, 0.36, 0.03, -0.7, 1.08, 0.325, 0x9df5ff, S.Glow)
  .box(1.7, 0.05, 0.8, 0.7, 0.74, -0.8, 0xffc27a, S.Wood)
  .box(0.05, 0.72, 0.75, 1.5, 0.37, -0.8, 0x3a2f6e, S.Smooth).box(0.05, 0.72, 0.75, -0.1, 0.37, -0.8, 0x3a2f6e, S.Smooth)
  .box(0.66, 0.42, 0.04, 0.7, 1.08, -1.0, 0x1f1836, S.Smooth).box(0.6, 0.36, 0.03, 0.7, 1.08, -0.975, 0x9df5ff, S.Glow)
  .box(0.5, 0.1, 0.5, -0.7, 0.48, 1.15, 0xff6b5e, S.Stone).box(0.5, 0.6, 0.09, -0.7, 0.86, 1.4, 0xff6b5e, S.Stone)
  .box(0.5, 0.1, 0.5, 0.7, 0.48, -0.15, 0xff6b5e, S.Stone).box(0.5, 0.6, 0.09, 0.7, 0.86, 0.1, 0xff6b5e, S.Stone)
  .box(1.0, 1.4, 0.4, 1.2, 0.72, 1.25, 0xb9abe0, S.Smooth)
  .box(2.4, 0.06, 0.3, 0, 2.94, 0.6, 0xffffff, S.Glow).box(2.4, 0.06, 0.3, 0, 2.94, -0.9, 0xffffff, S.Glow)
  .build();

/** Every breakable mesh in the city. Each entry becomes one InstancedMesh. */
export const KIT = {
  column: { shadow: block(0.5, STOREY, 0.5), debris: 0xcabfe6, build: F.interiorColumn },
  hotelPier: { shadow: block(0.76, STOREY, 0.76), debris: 0xffc62e, build: F.hotelPier },
  brickPier: { shadow: block(0.76, STOREY, 0.76), debris: 0xffffff, build: F.brickPier },
  officePier: { shadow: block(0.8, STOREY, 0.8), debris: 0x9fd4ff, build: F.officePier },
  slab: { shadow: block(4, 0.28, 4), debris: 0xcabfe6, build: slab(0xff9f4a, S.Wood) },
  roof: { shadow: block(4, 0.28, 4), debris: 0xb9abe0, build: slab(0x9d90cc, S.Roofing) },
  hotelWall: { shadow: pierced(1.3, -0.8, 1.1, [3, 0.34, -0.86, 0.1]), debris: 0xffc62e, opening: { x0: -1.3, x1: 1.3, y0: -0.8, y1: 1.1 }, build: F.hotelWall },
  lobby: { shadow: pierced(1.42, -1.4, 1.0), debris: 0xffc62e, opening: { x0: -1.42, x1: 1.42, y0: -1.4, y1: 0.95 }, build: F.lobby },
  storefront: { shadow: pierced(1.5, -1.1, 1.1, [3.1, 1.1, 0.75, 0.7]), debris: 0xffffff, opening: { x0: -1.5, x1: 1.5, y0: -1.1, y1: 0.95 }, build: F.storefront },
  brickWall: { shadow: pierced(0.95, -0.75, 1.1, [2.3, 0.4, -0.82, 0.05]), debris: 0xffffff, opening: { x0: -0.95, x1: 0.95, y0: -0.75, y1: 1.1 }, build: F.brickWall },
  officeWall: { shadow: pierced(1.6, -0.88, 1.38, [3.26, 0.56, 1.36, 0.4]), debris: 0x9fd4ff, opening: { x0: -1.6, x1: 1.6, y0: -0.85, y1: 1.35 }, build: F.officeWall },
  // A unit pane, scaled per window.
  glass: { debris: 0xbfeaff, glass: true, build: () => new GeoBuilder().box(1, 1, 1, 0, 0, 0, 0xffffff, S.Smooth).build() },
  hotelCornice: { shadow: block(4, 0.7, 0.6, 0.3, 0.15), lift: 0.56, debris: 0xffc62e, build: F.hotelCornice },
  brickCornice: { shadow: block(4, 0.7, 0.4, 0.4, 0.06), lift: 0.37, debris: 0xffffff, build: F.brickCornice },
  officeCornice: { shadow: block(4, 0.9, 0.36, 0.42, 0.02), lift: 0.42, debris: 0x9fd4ff, build: F.officeCornice },
  hotelCap: { outline: true, lift: 0.7, debris: 0xffc62e, build: F.hotelCap },
  brickCap: { lift: 0.53, debris: 0xffffff, build: F.brickCap },
  officeCap: { lift: 0.46, debris: 0x9fd4ff, build: F.officeCap },
  fireEscape: { outline: true, debris: 0x4a3f86, build: F.fireEscape },
  bedroom: { shadow: false, debris: 0xff9fc4, build: bedroom },
  lounge: { shadow: false, debris: 0xffc27a, build: lounge },
  office: { shadow: false, debris: 0x9fd4ff, build: office },
  hotelSign: { shadow: block(1.6, 7.9, 0.36), outline: true, debris: 0xe8303f, build: P.hotelSign },
  hotelName: { shadow: block(8.4, 0.4, 1.7, -0.3, 0.42), outline: true, debris: 0x12a06a, build: P.hotelName },
  bakerySign: { shadow: false, outline: true, debris: 0xffe14d, build: P.bakerySign },
  bookSign: { shadow: false, outline: true, debris: 0xffe14d, build: P.bookSign },
  cafeSign: { shadow: false, outline: true, debris: 0xffe14d, build: P.cafeSign },
  officeName: { shadow: block(9.6, 1.1, 0.1, 0.7), outline: true, debris: 0x9fd4ff, build: P.officeName },
  ffSign: { lift: 2.9, shadow: block(8, 5.6, 0.5, 3.2), outline: true, debris: 0xff5a1f, fuel: true, build: N.ffSign },
  pepperSign: { lift: 3.5, shadow: block(10, 5.6, 0.5, 3.6), outline: true, debris: 0xe8303f, build: N.pepperSign },
  padSign: { lift: 4.1, shadow: block(5, 7.4, 1.5, 3.7), outline: true, debris: 0xffa81f, build: N.padSign },
  waterTower: { outline: true, debris: 0xe88a3c, build: P.waterTower },
  aircon: { outline: true, debris: 0xe6e0fa, build: P.aircon },
  car: { shadow: P.carShadow, outline: true, debris: 0xff6b5e, fuel: true, build: P.car },
  van: { shadow: P.vanShadow, outline: true, debris: 0xffffff, fuel: true, build: P.van },
  lamp: { shadow: P.lampShadow, outline: true, debris: 0x4a3f86, build: P.lamp },
  signal: { outline: true, debris: 0x4a3f86, build: P.signal },
  tree: { shadow: P.treeShadow, outline: true, debris: 0x7fdc3c, build: P.tree },
  hydrant: { outline: true, debris: 0xff3b30, build: P.hydrant },
  bench: { outline: true, debris: 0xff9a3c, build: P.bench },
  bin: { outline: true, debris: 0x12b0a0, build: P.bin },
  mailbox: { outline: true, debris: 0x2f7bff, build: P.mailbox },
  planter: { outline: true, debris: 0xff8fb8, build: P.planter },
  // Rubble. Unit-ish shapes scaled per fragment.
  rubbleA: { outline: true, debris: 0xcabfe6, build: P.rubbleA },
  rubbleB: { shadow: block(0.9, 0.8, 0.6), outline: true, debris: 0xcabfe6, build: P.rubbleB },
} satisfies Record<string, MeshDef>;

export type MeshName = keyof typeof KIT;

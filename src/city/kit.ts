import {
  type BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  Matrix4,
  TorusGeometry,
} from '@iwsdk/core';
import { GeoBuilder, S } from './geo.js';

export const BAY = 4;
export const STOREY = 3.5;

/** Local-space hole in a wall piece that shots and players can pass through. */
export interface Opening { x0: number; x1: number; y0: number; y1: number }

export interface MeshDef {
  build: () => BufferGeometry;
  opening?: Opening;
  /** Colour of the rubble and dust this piece makes. */
  debris: number;
  glass?: boolean;
}

const at = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);
const CREAM = 0xd2c3a3;
const CREAM_HI = 0xe6dabf;
const GREEN = 0x1f5a45;
const FRAME = 0x23201d;

const HALF = STOREY / 2;

/** Every breakable mesh in the city. Each entry becomes one InstancedMesh. */
export const KIT = {
  column: {
    debris: 0xb9b0a0,
    build: () => new GeoBuilder()
      .box(0.6, STOREY, 0.6, 0, 0, 0, CREAM)
      .box(0.78, 0.22, 0.78, 0, HALF - 0.14, 0, CREAM_HI)
      .box(0.74, 0.3, 0.74, 0, -HALF + 0.15, 0, CREAM_HI)
      .build(),
  },
  slab: {
    debris: 0x9d968a,
    build: () => new GeoBuilder()
      .box(BAY, 0.24, BAY, 0, 0, 0, 0xb3aca0)
      .box(BAY - 0.04, 0.03, BAY - 0.04, 0, 0.13, 0, 0x7a4a3a, S.Asphalt)
      .box(0.26, 0.24, BAY, 0, -0.22, 0, 0x9c958a)
      .box(BAY, 0.24, 0.26, 0, -0.22, 0, 0x9c958a)
      .build(),
  },
  roof: {
    debris: 0x8b857c,
    build: () => new GeoBuilder()
      .box(BAY, 0.26, BAY, 0, 0, 0, 0xaaa398)
      .box(BAY, 0.04, BAY, 0, 0.15, 0, 0x55524e, S.Asphalt)
      .box(0.26, 0.24, BAY, 0, -0.23, 0, 0x9c958a)
      .box(BAY, 0.24, 0.26, 0, -0.23, 0, 0x9c958a)
      .build(),
  },
  hotelWall: {
    debris: 0xd8cdb8,
    opening: { x0: -1.5, x1: 1.5, y0: -0.82, y1: 1.28 },
    build: () => {
      const g = new GeoBuilder()
        .box(BAY, 0.93, 0.36, 0, -1.285, 0, CREAM)
        .box(BAY, 0.47, 0.36, 0, 1.515, 0, CREAM)
        .box(0.5, 2.1, 0.36, -1.75, 0.23, 0, CREAM)
        .box(0.5, 2.1, 0.36, 1.75, 0.23, 0, CREAM)
        .box(0.42, STOREY, 0.16, -1.79, 0, 0.24, CREAM_HI)
        .box(0.42, STOREY, 0.16, 1.79, 0, 0.24, CREAM_HI)
        .box(3.16, 0.12, 0.3, 0, 1.36, 0.2, CREAM_HI)
        .box(3.3, 0.12, 0.34, 0, -0.86, 0.2, CREAM_HI)
        .box(2.7, 0.26, 0.05, 0, -1.3, 0.2, GREEN)
        .box(3.0, 0.08, 0.1, 0, 0.62, 0, FRAME, S.Smooth)
        .box(0.08, 2.1, 0.1, -1.46, 0.23, 0, FRAME, S.Smooth)
        .box(0.08, 2.1, 0.1, 1.46, 0.23, 0, FRAME, S.Smooth)
        .box(0.08, 2.1, 0.1, 0, 0.23, 0, FRAME, S.Smooth)
        .box(0.42, 1.95, 0.05, -1.2, 0.28, -0.14, 0xa8463a, S.Smooth)
        .box(0.42, 1.95, 0.05, 1.2, 0.28, -0.14, 0xa8463a, S.Smooth);
      for (let i = 0; i < 5; i++) g.box(0.12, 0.26, 0.03, -1.1 + i * 0.55, -1.3, 0.235, 0xc9a45a);
      return g.build();
    },
  },
  storefront: {
    debris: 0xcfc4ae,
    opening: { x0: -1.6, x1: 1.6, y0: -1.4, y1: 0.95 },
    build: () => new GeoBuilder()
      .box(BAY, 0.35, 0.36, 0, -1.575, 0, 0x3a3631)
      .box(BAY, 0.8, 0.36, 0, 1.35, 0, CREAM)
      .box(0.4, 2.35, 0.36, -1.8, -0.225, 0, CREAM)
      .box(0.4, 2.35, 0.36, 1.8, -0.225, 0, CREAM)
      .box(0.5, STOREY, 0.2, -1.75, 0, 0.26, CREAM_HI)
      .box(0.5, STOREY, 0.2, 1.75, 0, 0.26, CREAM_HI)
      .box(BAY, 0.56, 0.5, 0, 1.3, 0.32, GREEN, S.Smooth)
      .box(BAY, 0.05, 0.53, 0, 1.6, 0.32, 0xd0a85a, S.Smooth)
      .box(BAY, 0.05, 0.53, 0, 1.02, 0.32, 0xd0a85a, S.Smooth)
      .box(0.09, 2.35, 0.12, -1.55, -0.225, 0, 0xb08a45, S.Smooth)
      .box(0.09, 2.35, 0.12, 1.55, -0.225, 0, 0xb08a45, S.Smooth)
      .box(0.07, 2.35, 0.12, 0, -0.225, 0, 0xb08a45, S.Smooth)
      .build(),
  },
  brickWall: {
    debris: 0xa5533d,
    opening: { x0: -0.95, x1: 0.95, y0: -0.75, y1: 1.15 },
    build: () => new GeoBuilder()
      .box(BAY, 1.0, 0.36, 0, -1.25, 0, 0xa34a34, S.Brick)
      .box(BAY, 0.6, 0.36, 0, 1.45, 0, 0xa34a34, S.Brick)
      .box(1.05, 1.9, 0.36, -1.475, 0.2, 0, 0xa34a34, S.Brick)
      .box(1.05, 1.9, 0.36, 1.475, 0.2, 0, 0xa34a34, S.Brick)
      .box(2.3, 0.26, 0.44, 0, 1.26, 0.03, 0xddd3bf)
      .box(2.2, 0.14, 0.52, 0, -0.8, 0.05, 0xddd3bf)
      .box(BAY, 0.12, 0.42, 0, -1.68, 0.02, 0xc9bda6)
      .box(0.07, 1.9, 0.1, -0.91, 0.2, 0, 0xe9e4d8, S.Smooth)
      .box(0.07, 1.9, 0.1, 0.91, 0.2, 0, 0xe9e4d8, S.Smooth)
      .box(1.9, 0.08, 0.1, 0, 0.2, 0, 0xe9e4d8, S.Smooth)
      .box(0.3, 1.75, 0.04, -0.72, 0.24, -0.14, 0xdcd3bd, S.Smooth)
      .build(),
  },
  officeWall: {
    debris: 0xb7bcc0,
    opening: { x0: -1.95, x1: 1.95, y0: -0.85, y1: 1.35 },
    build: () => new GeoBuilder()
      .box(BAY, 0.9, 0.26, 0, -1.3, 0, 0xd3d8da)
      .box(BAY, 0.4, 0.26, 0, 1.55, 0, 0xd3d8da)
      .box(BAY, 0.05, 0.34, 0, -0.87, 0.02, 0x7f878c, S.Smooth)
      .box(BAY, 0.05, 0.34, 0, 1.36, 0.02, 0x7f878c, S.Smooth)
      .box(0.1, 2.2, 0.2, -1.95, 0.25, 0, 0x4c5358, S.Smooth)
      .box(0.1, 2.2, 0.2, 1.95, 0.25, 0, 0x4c5358, S.Smooth)
      .box(0.07, 2.2, 0.16, -0.66, 0.25, 0, 0x4c5358, S.Smooth)
      .box(0.07, 2.2, 0.16, 0.66, 0.25, 0, 0x4c5358, S.Smooth)
      .build(),
  },
  // A unit pane, scaled per window.
  glass: {
    debris: 0xcfe6ee,
    glass: true,
    build: () => new GeoBuilder().box(1, 1, 1, 0, 0, 0, 0xffffff, S.Smooth).build(),
  },
  cornice: {
    debris: 0xd8cdb8,
    build: () => {
      const g = new GeoBuilder()
        .box(BAY, 0.3, 0.7, 0, 0.1, 0.2, CREAM_HI)
        .box(BAY, 0.18, 0.95, 0, 0.32, 0.3, CREAM)
        .box(BAY, 0.4, 0.34, 0, 0.6, 0, CREAM);
      for (let i = 0; i < 8; i++) g.box(0.24, 0.24, 0.3, -1.75 + i * 0.5, -0.12, 0.38, CREAM_HI);
      return g.build();
    },
  },
  cap: {
    debris: 0xd8cdb8,
    build: () => new GeoBuilder()
      .box(1.2, 0.5, 1.2, 0, 0.18, 0, CREAM_HI)
      .box(0.8, 0.6, 0.8, 0, 0.6, 0, CREAM)
      .build(),
  },
  bedroom: {
    debris: 0xc7b394,
    build: () => new GeoBuilder()
      .box(1.7, 0.42, 2.1, -0.7, 0.21, 0.3, 0x5b3b26, S.Smooth)
      .box(1.64, 0.22, 2.04, -0.7, 0.52, 0.3, 0xeee7da, S.Smooth)
      .box(1.66, 0.12, 1.3, -0.7, 0.62, 0.68, 0x8d2f3c, S.Smooth)
      .box(1.8, 1.1, 0.1, -0.7, 0.55, -0.8, 0x472c1b, S.Smooth)
      .box(0.55, 0.16, 0.36, -1.12, 0.7, -0.5, 0xffffff, S.Smooth)
      .box(0.55, 0.16, 0.36, -0.28, 0.7, -0.5, 0xffffff, S.Smooth)
      .box(0.5, 0.55, 0.45, 0.6, 0.28, -0.55, 0x5b3b26, S.Smooth)
      .box(0.08, 0.3, 0.08, 0.6, 0.7, -0.55, 0xc9a45a, S.Smooth)
      .box(0.34, 0.26, 0.34, 0.6, 0.95, -0.55, 0xffd58a, S.Glow)
      .box(3.7, 3.0, 0.1, 0, 1.5, -1.7, 0xd9c7a4, S.Smooth)
      .box(0.9, 0.65, 0.05, -0.7, 1.75, -1.62, 0x2f5f73, S.Smooth)
      .build(),
  },
  lounge: {
    debris: 0xb79c78,
    build: () => new GeoBuilder()
      .box(2.0, 0.42, 0.85, 0, 0.3, 0.6, 0x2e6a5c, S.Smooth)
      .box(2.0, 0.6, 0.22, 0, 0.7, 0.95, 0x2e6a5c, S.Smooth)
      .box(0.22, 0.6, 0.85, -1.05, 0.45, 0.6, 0x275a4e, S.Smooth)
      .box(0.22, 0.6, 0.85, 1.05, 0.45, 0.6, 0x275a4e, S.Smooth)
      .box(1.1, 0.07, 0.6, 0, 0.42, -0.4, 0x6b4427, S.Smooth)
      .box(0.08, 0.4, 0.5, -0.45, 0.2, -0.4, 0x6b4427, S.Smooth)
      .box(0.08, 0.4, 0.5, 0.45, 0.2, -0.4, 0x6b4427, S.Smooth)
      .box(0.36, 0.4, 0.36, 1.4, 0.2, -0.9, 0xb5593a, S.Smooth)
      .add(new IcosahedronGeometry(0.42, 0), at(1.4, 0.8, -0.9), 0x3f7a3a)
      .box(0.1, 3.0, 3.7, -1.7, 1.5, 0, 0xc9b08a, S.Smooth)
      .build(),
  },
  office: {
    debris: 0xc9ccd0,
    build: () => new GeoBuilder()
      .box(1.7, 0.06, 0.8, -0.7, 0.74, 0.5, 0xd8c8a8, S.Smooth)
      .box(0.06, 0.74, 0.75, -1.5, 0.37, 0.5, 0x55595d, S.Smooth)
      .box(0.06, 0.74, 0.75, 0.1, 0.37, 0.5, 0x55595d, S.Smooth)
      .box(0.62, 0.38, 0.04, -0.7, 1.05, 0.3, 0x9fd0ff, S.Glow)
      .box(1.7, 0.06, 0.8, 0.7, 0.74, -0.8, 0xd8c8a8, S.Smooth)
      .box(0.06, 0.74, 0.75, 1.5, 0.37, -0.8, 0x55595d, S.Smooth)
      .box(0.62, 0.38, 0.04, 0.7, 1.05, -1.0, 0x9fd0ff, S.Glow)
      .box(0.5, 0.1, 0.5, -0.7, 0.48, 1.15, 0x23272b, S.Smooth)
      .box(0.5, 0.6, 0.08, -0.7, 0.8, 1.4, 0x23272b, S.Smooth)
      .box(1.0, 1.4, 0.4, 1.3, 0.7, 1.3, 0x8b9196, S.Smooth)
      .box(1.2, 0.05, 0.3, 0, 3.02, 0, 0xf4f8ff, S.Glow)
      .build(),
  },
  hotelSign: {
    debris: 0xb3271e,
    build: () => new GeoBuilder()
      .box(1.7, 8.2, 0.34, 0, 0, 0, 0xc02a1d, S.Smooth)
      .box(1.84, 0.12, 0.4, 0, 4.1, 0, 0xe9c77b, S.Smooth)
      .box(1.84, 0.12, 0.4, 0, -4.1, 0, 0xe9c77b, S.Smooth)
      .box(0.1, 8.2, 0.4, -0.87, 0, 0, 0xe9c77b, S.Smooth)
      .box(0.1, 8.2, 0.4, 0.87, 0, 0, 0xe9c77b, S.Smooth)
      .text('HOTEL', 1.16, 0, 0, 0.18, 0xfff1cf, true)
      .text('HOTEL', 1.16, 0, 0, -0.18, 0xfff1cf, true)
      .build(),
  },
  hotelName: {
    debris: 0x1f5a45,
    build: () => new GeoBuilder()
      .box(8.4, 1.15, 0.9, 0, 0, 0, GREEN, S.Smooth)
      .box(8.6, 0.09, 1.1, 0, 0.6, 0, 0xd0a85a, S.Smooth)
      .box(8.6, 0.09, 1.1, 0, -0.6, 0, 0xd0a85a, S.Smooth)
      .text('HALCYON', 0.72, 0, 0, 0.46, 0xffe3a3)
      .build(),
  },
  waterTower: {
    debris: 0x7a5a3c,
    build: () => {
      const g = new GeoBuilder()
        .add(new CylinderGeometry(1.35, 1.35, 2.3, 14), at(0, 0.9, 0), 0x8a6240, S.Stone, 4)
        .add(new ConeGeometry(1.55, 0.9, 14), at(0, 2.5, 0), 0x4e4a46)
        .add(new TorusGeometry(1.37, 0.04, 4, 16).rotateX(Math.PI / 2), at(0, 0.3, 0), 0x2b2b2b)
        .add(new TorusGeometry(1.37, 0.04, 4, 16).rotateX(Math.PI / 2), at(0, 1.4, 0), 0x2b2b2b);
      for (const [x, z] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) {
        g.box(0.14, 2.2, 0.14, x, -1.3, z, 0x3a3733, S.Smooth);
      }
      g.box(2.1, 0.1, 0.1, 0, -1.2, -0.9, 0x3a3733, S.Smooth).box(2.1, 0.1, 0.1, 0, -1.2, 0.9, 0x3a3733, S.Smooth);
      return g.build();
    },
  },
  aircon: {
    debris: 0xa7adb1,
    build: () => new GeoBuilder()
      .box(1.8, 1.1, 1.3, 0, 0, 0, 0xb7bdc1)
      .box(1.5, 0.75, 0.04, 0, 0.05, 0.66, 0x3c4246, S.Smooth)
      .add(new CylinderGeometry(0.42, 0.42, 0.14, 12), at(0, 0.6, 0), 0x565c60)
      .build(),
  },
  car: {
    debris: 0x6b6f73,
    build: () => {
      const g = new GeoBuilder()
        .box(1.84, 0.55, 4.5, 0, -0.12, 0, 0xffffff, S.Smooth)
        .box(1.86, 0.16, 4.62, 0, -0.38, 0, 0x2a2c2f, S.Smooth)
        .box(1.56, 0.5, 2.2, 0, 0.4, -0.15, 0x1a2229, S.Smooth)
        .box(1.48, 0.06, 1.7, 0, 0.67, -0.15, 0xffffff, S.Smooth)
        .box(0.08, 0.5, 0.1, -0.76, 0.4, -0.2, 0xffffff, S.Smooth)
        .box(0.08, 0.5, 0.1, 0.76, 0.4, -0.2, 0xffffff, S.Smooth)
        .box(0.4, 0.16, 0.05, -0.62, -0.02, 2.26, 0xfff4cf, S.Glow)
        .box(0.4, 0.16, 0.05, 0.62, -0.02, 2.26, 0xfff4cf, S.Glow)
        .box(0.4, 0.14, 0.05, -0.62, 0, -2.26, 0xd02418, S.Glow)
        .box(0.4, 0.14, 0.05, 0.62, 0, -2.26, 0xd02418, S.Glow);
      for (const [x, z] of [[-0.86, 1.42], [0.86, 1.42], [-0.86, -1.42], [0.86, -1.42]]) {
        g.add(new CylinderGeometry(0.34, 0.34, 0.24, 12).rotateZ(Math.PI / 2), at(x, -0.36, z), 0x17181a);
        g.add(new CylinderGeometry(0.17, 0.17, 0.26, 8).rotateZ(Math.PI / 2), at(x, -0.36, z), 0x9da3a8);
      }
      return g.build();
    },
  },
  lamp: {
    debris: 0x2e3236,
    build: () => new GeoBuilder()
      .add(new CylinderGeometry(0.07, 0.11, 7, 8), at(0, 0, 0), 0x22282a)
      .box(0.36, 0.5, 0.36, 0, -3.25, 0, 0x22282a, S.Smooth)
      .box(0.09, 0.09, 1.9, 0, 3.45, 0.9, 0x22282a, S.Smooth)
      .box(0.34, 0.14, 0.7, 0, 3.42, 1.8, 0x22282a, S.Smooth)
      .box(0.26, 0.04, 0.56, 0, 3.34, 1.8, 0xfff0cc, S.Glow)
      .build(),
  },
  signal: {
    debris: 0x2e3236,
    build: () => new GeoBuilder()
      .add(new CylinderGeometry(0.08, 0.1, 4.6, 8), at(0, 0, 0), 0x22282a)
      .box(0.42, 1.15, 0.34, 0, 1.6, 0.25, 0xd9a11d, S.Smooth)
      .box(0.22, 0.22, 0.05, 0, 1.96, 0.43, 0x5b1410, S.Smooth)
      .box(0.22, 0.22, 0.05, 0, 1.6, 0.43, 0x5a4310, S.Smooth)
      .box(0.22, 0.22, 0.05, 0, 1.24, 0.43, 0x37ff8a, S.Glow)
      .box(1.5, 0.34, 0.05, 0.5, 2.45, 0, 0x1d5a44, S.Smooth)
      .build(),
  },
  tree: {
    debris: 0x4f7a35,
    build: () => new GeoBuilder()
      .add(new CylinderGeometry(0.1, 0.18, 3.2, 7), at(0, -1.4, 0), 0x4b392b, S.Stone, 3)
      .box(0.09, 1.3, 0.09, 0.35, -0.1, 0.15, 0x4b392b, S.Stone, [0.35, 0, -0.6])
      .box(0.09, 1.3, 0.09, -0.35, 0, -0.1, 0x4b392b, S.Stone, [-0.2, 0, 0.6])
      .add(new IcosahedronGeometry(1.05, 0), at(0, 0.9, 0), 0x47692c, S.Stone, 3)
      .add(new IcosahedronGeometry(0.8, 0).rotateY(1), at(0.85, 0.45, 0.4), 0x3b5a26, S.Stone, 3)
      .add(new IcosahedronGeometry(0.78, 0).rotateX(1), at(-0.8, 0.6, -0.4), 0x527734, S.Stone, 3)
      .add(new IcosahedronGeometry(0.7, 0).rotateZ(1), at(0.1, 1.85, -0.2), 0x5f8439, S.Stone, 3)
      .add(new IcosahedronGeometry(0.62, 0).rotateY(2), at(0.35, 0.5, -0.85), 0x42632a, S.Stone, 3)
      .add(new IcosahedronGeometry(0.6, 0).rotateX(2), at(-0.4, 0.35, 0.85), 0x4b6f30, S.Stone, 3)
      .build(),
  },
  hydrant: {
    debris: 0xb8281c,
    build: () => new GeoBuilder()
      .add(new CylinderGeometry(0.16, 0.18, 0.62, 10), at(0, 0, 0), 0xc42b1e)
      .add(new CylinderGeometry(0.06, 0.17, 0.16, 10), at(0, 0.38, 0), 0xc42b1e)
      .box(0.5, 0.15, 0.15, 0, 0.1, 0, 0xd8d2c4, S.Smooth)
      .build(),
  },
  // Rubble. Unit-ish shapes scaled per fragment.
  rubbleA: {
    debris: 0xb0a898,
    build: () => new GeoBuilder()
      .box(0.92, 0.8, 0.84, 0, 0, 0, 0xffffff)
      .box(0.7, 0.62, 0.96, 0.06, 0.12, 0.02, 0xe4e0da, S.Stone, [0.32, 0.5, 0.16])
      .box(0.98, 0.5, 0.6, -0.04, -0.16, 0.04, 0xf2eee8, S.Stone, [0.2, -0.36, 0.28])
      .build(),
  },
  rubbleB: {
    debris: 0xb0a898,
    build: () => new GeoBuilder()
      .box(0.94, 0.9, 0.7, 0, 0, 0, 0xffffff)
      .box(0.74, 0.9, 0.94, 0.05, 0, 0, 0xe8e3dc, S.Stone, [0, 0.42, 0])
      .box(0.03, 0.05, 0.5, 0.28, 0.1, 0.62, 0x7a4326, S.Smooth, [0.2, 0.2, 0])
      .box(0.03, 0.05, 0.6, -0.2, -0.1, 0.6, 0x7a4326, S.Smooth, [-0.3, -0.1, 0])
      .box(0.5, 0.05, 0.03, 0.62, 0.15, -0.1, 0x7a4326, S.Smooth, [0, 0.3, 0.3])
      .build(),
  },
} satisfies Record<string, MeshDef>;

export type MeshName = keyof typeof KIT;

import {
  BackSide,
  DataTexture,
  DirectionalLight,
  LinearFilter,
  type Material,
  Mesh,
  MeshBasicMaterial,
  RepeatWrapping,
  RGBAFormat,
  SphereGeometry,
  SRGBColorSpace,
  UnsignedByteType,
  Vector3,
} from '@iwsdk/core';
import { GeoBuilder, S } from './geo.js';
import { GROUND_Y } from './city.js';

export const ROAD = 6;
export const SUN_DIR = new Vector3(0.8, 0.66, 0.2).normalize();

/** Roads, kerbs, markings and pavement, all in one draw call. */
export function buildStreets(material: Material): Mesh {
  const g = new GeoBuilder();
  const far = 170;
  g.box(far * 2, 0.2, far * 2, 0, -0.1, 0, 0x57585a, S.Asphalt);
  // Four pavement quadrants.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const w = far - ROAD;
      const cx = sx * (ROAD + w / 2);
      const cz = sz * (ROAD + w / 2);
      g.box(w, GROUND_Y, w, cx, GROUND_Y / 2, cz, 0xa9a59d);
      g.box(w, 0.02, 0.28, cx, GROUND_Y + 0.004, sz * (ROAD + 0.14), 0xc9c5bb);
      g.box(0.28, 0.02, w, sx * (ROAD + 0.14), GROUND_Y + 0.004, cz, 0xc9c5bb);
      // Paving joints near the junction.
      for (let i = 1; i < 14; i++) {
        g.box(0.03, 0.012, 4.2, sx * (ROAD + i * 3), GROUND_Y + 0.004, sz * (ROAD + 2.2), 0x7d7a74);
        g.box(4.2, 0.012, 0.03, sx * (ROAD + 2.2), GROUND_Y + 0.004, sz * (ROAD + i * 3), 0x7d7a74);
      }
    }
  }
  const white = 0xe9e6dc;
  const yellow = 0xe0ae2c;
  for (let i = 0; i < 9; i++) {
    const o = -4.9 + i * 1.22;
    g.box(0.62, 0.012, 2.6, o, 0.006, 8.0, white).box(0.62, 0.012, 2.6, o, 0.006, -8.0, white);
    g.box(2.6, 0.012, 0.62, 8.0, 0.006, o, white).box(2.6, 0.012, 0.62, -8.0, 0.006, o, white);
  }
  for (const s of [-1, 1]) {
    g.box(0.12, 0.012, 130, -0.14, 0.006, s * 76, yellow).box(0.12, 0.012, 130, 0.14, 0.006, s * 76, yellow);
    g.box(130, 0.012, 0.12, s * 76, 0.006, -0.14, yellow).box(130, 0.012, 0.12, s * 76, 0.006, 0.14, yellow);
    g.box(5.4, 0.012, 0.35, s * -3, 0.006, s * 10, white).box(0.35, 0.012, 5.4, s * 10, 0.006, s * 3, white);
  }
  for (const [x, z] of [[-2.6, 4], [3.4, -13], [18, 1.6], [-20, 1.4]]) {
    g.box(0.8, 0.012, 0.8, x, 0.006, z, 0x2f2f30, S.Smooth);
  }
  const mesh = new Mesh(g.build(), material);
  mesh.name = 'streets';
  mesh.receiveShadow = true;
  return mesh;
}

/** Indestructible skyline that closes off the streets. */
export function buildBackdrop(material: Material): Mesh {
  const g = new GeoBuilder();
  const palette = [0xb7b0a4, 0x9c5a44, 0xc3c9cc, 0x8f979c, 0xcbb489, 0x7e8b94, 0xa8a39b, 0xb06f4d];
  let seed = 77;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const tower = (x: number, z: number, w: number, d: number, h: number) => {
    const c = palette[Math.floor(rnd() * palette.length)];
    g.box(w, h, d, x, h / 2, z, c, S.Windows);
    g.box(w + 0.5, 0.9, d + 0.5, x, h + 0.2, z, 0x9b968c);
    g.box(w - 0.6, 0.3, d - 0.6, x, h + 0.62, z, 0x55524e, S.Asphalt);
    if (rnd() > 0.45) g.box(w * 0.4, 3, d * 0.4, x + (rnd() - 0.5) * w * 0.3, h + 2, z, 0x8a867e);
    if (rnd() > 0.75) g.box(0.25, 12, 0.25, x, h + 6, z, 0x3d4144, S.Smooth);
  };
  for (let ring = 0; ring < 3; ring++) {
    for (let i = -7; i <= 7; i++) {
      for (let j = -7; j <= 7; j++) {
        const r = Math.max(Math.abs(i), Math.abs(j));
        if (r !== 4 + ring) continue;
        const x = i * 17 + (rnd() - 0.5) * 3;
        const z = j * 17 + (rnd() - 0.5) * 3;
        if (Math.abs(x) < 15 || Math.abs(z) < 15) continue;
        tower(x, z, 12 + rnd() * 3, 12 + rnd() * 3, 13 + ring * 11 + rnd() * (18 + ring * 16));
      }
    }
  }
  // Cap the four street ends so the view never runs out to a bare horizon.
  for (const s of [-1, 1]) {
    tower(s * 118, 0, 16, 34, 34);
    tower(0, s * 118, 34, 16, 40);
  }
  const mesh = new Mesh(g.build(), material);
  mesh.name = 'backdrop';
  return mesh;
}

/** Baked sky: gradient, sun glow and fbm clouds in one equirect texture. */
export function buildSky(): Mesh {
  const w = 1024;
  const h = 256;
  const data = new Uint8Array(w * h * 4);
  const N = 64;
  let seed = 4127;
  const lattice = new Float32Array(N * N);
  for (let i = 0; i < lattice.length; i++) {
    seed = (seed * 16807) % 2147483647;
    lattice[i] = seed / 2147483647;
  }
  const noise = (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    let tx = x - x0;
    let ty = y - y0;
    tx = tx * tx * (3 - 2 * tx);
    ty = ty * ty * (3 - 2 * ty);
    const at = (i: number, j: number) => lattice[(j & (N - 1)) * N + (i & (N - 1))];
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
    return a + (b - a) * ty;
  };
  const fbm = (x: number, y: number) =>
    noise(x, y) * 0.5 + noise(x * 2.1 + 7, y * 2.1 + 3) * 0.26 +
    noise(x * 4.3 + 1, y * 4.3 + 9) * 0.15 + noise(x * 8.7, y * 8.7) * 0.09;
  for (let j = 0; j < h; j++) {
    const el = (j / (h - 1)) * (Math.PI / 2);
    const sy = Math.sin(el);
    const cy = Math.cos(el);
    for (let i = 0; i < w; i++) {
      // Matches SphereGeometry's UV layout.
      const az = (i / w) * Math.PI * 2;
      const dx = -Math.cos(az) * cy;
      const dz = Math.sin(az) * cy;
      const t = Math.pow(1 - sy, 2.2);
      let r = 66 + (196 - 66) * t;
      let g = 128 + (217 - 128) * t;
      let b = 206 + (236 - 206) * t;
      const sun = Math.max(0, dx * SUN_DIR.x + sy * SUN_DIR.y + dz * SUN_DIR.z);
      const glow = Math.pow(sun, 40) * 0.5 + Math.pow(sun, 900) * 2;
      // Project onto a cloud plane so clouds foreshorten towards the horizon.
      const k = 2.6 / (sy + 0.16);
      const n = fbm(dx * k + 20, dz * k + 20);
      let c = Math.min(1, Math.max(0, (n - 0.5) * 5));
      c *= Math.min(1, sy * 7);
      const shade = 0.86 + 0.14 * Math.min(1, Math.max(0, (0.72 - n) * 4));
      r += (250 * shade - r) * c * 0.92 + glow * 120;
      g += (249 * shade - g) * c * 0.92 + glow * 108;
      b += (250 * shade - b) * c * 0.92 + glow * 76;
      const o = (j * w + i) * 4;
      data[o] = Math.min(255, r);
      data[o + 1] = Math.min(255, g);
      data[o + 2] = Math.min(255, b);
      data[o + 3] = 255;
    }
  }
  const tex = new DataTexture(data, w, h, RGBAFormat, UnsignedByteType);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.magFilter = tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  // Upper hemisphere only; the ground hides the rest.
  const geo = new SphereGeometry(480, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2);
  const mesh = new Mesh(
    geo,
    new MeshBasicMaterial({ map: tex, side: BackSide, depthWrite: false, fog: false, toneMapped: false }),
  );
  mesh.name = 'sky';
  mesh.renderOrder = -10;
  mesh.position.y = -6;
  return mesh;
}

export function buildSun(mapSize: number): DirectionalLight {
  const sun = new DirectionalLight(0xffe2b8, 3.3);
  sun.name = 'sun';
  sun.position.copy(SUN_DIR).multiplyScalar(90).add(new Vector3(-6, 0, -6));
  sun.target.position.set(-6, 0, -6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mapSize, mapSize);
  const c = sun.shadow.camera;
  c.left = c.bottom = -46;
  c.right = c.top = 46;
  c.near = 10;
  c.far = 190;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.06;
  return sun;
}

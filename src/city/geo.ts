import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  Euler,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
  Vector3,
} from '@iwsdk/core';

/** Surface kinds understood by the shared city material. */
export const S = {
  Stone: 0,
  Brick: 1,
  Windows: 2,
  Glow: 3,
  Asphalt: 4,
  Smooth: 5,
} as const;

const FACES: [number[], number[], number[]][] = [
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
const quat = new Quaternion();
const eul = new Euler();

/** Accumulates boxes and primitives into one vertex-coloured geometry. */
export class GeoBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private kind: number[] = [];
  private idx: number[] = [];

  box(
    w: number, h: number, d: number,
    x: number, y: number, z: number,
    color: number,
    kind: number = S.Stone,
    rot?: [number, number, number],
  ): this {
    col.setHex(color);
    if (rot) quat.setFromEuler(eul.set(rot[0], rot[1], rot[2]));
    const half = [w / 2, h / 2, d / 2];
    for (const [n, u, v] of FACES) {
      const base = this.pos.length / 3;
      const hu = Math.abs(u[0] * half[0] + u[1] * half[1] + u[2] * half[2]);
      const hv = Math.abs(v[0] * half[0] + v[1] * half[1] + v[2] * half[2]);
      const hn = Math.abs(n[0] * half[0] + n[1] * half[1] + n[2] * half[2]);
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
        this.pos.push(pnt.x + x, pnt.y + y, pnt.z + z);
        this.nor.push(nrm.x, nrm.y, nrm.z);
        this.uv.push(su * hu + x + z, sv * hv + y);
        this.col.push(col.r, col.g, col.b);
        this.kind.push(kind);
      }
      this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    return this;
  }

  /** Append any Three primitive, transformed and tinted. */
  add(
    geometry: BufferGeometry, matrix: Matrix4 | null,
    color: number, kind: number = S.Smooth, uvScale = 1,
  ): this {
    const g = geometry.clone();
    if (matrix) g.applyMatrix4(matrix);
    col.setHex(color);
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const t = g.getAttribute('uv');
    const base = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.uv.push(t ? t.getX(i) * uvScale : 0, t ? t.getY(i) * uvScale : 0);
      this.col.push(col.r, col.g, col.b);
      this.kind.push(kind);
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    } else {
      for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    }
    g.dispose();
    geometry.dispose();
    return this;
  }

  /** Block letters on a 3x5 grid, facing +Z. */
  text(
    str: string, size: number, x: number, y: number, z: number,
    color: number, vertical = false, depth = 0.06,
  ): this {
    const px = size / 5;
    const step = vertical ? size * 1.32 : px * 4;
    const total = (str.length - 1) * step;
    for (let c = 0; c < str.length; c++) {
      const rows = FONT[str[c]];
      if (!rows) continue;
      const cx = vertical ? x : x - total / 2 + c * step;
      const cy = vertical ? y + total / 2 - c * step : y;
      for (let r = 0; r < 5; r++) {
        // Merge horizontal runs so a letter costs a handful of boxes.
        let run = 0;
        for (let q = 0; q <= 3; q++) {
          if (q < 3 && rows[r][q] === '#') {
            run++;
          } else if (run > 0) {
            const mid = q - run / 2 - 1.5;
            this.box(px * run, px * 1.02, depth, cx + mid * px, cy + (2 - r) * px, z, color, S.Glow);
            run = 0;
          }
        }
      }
    }
    return this;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute('aKind', new BufferAttribute(new Float32Array(this.kind), 1));
    g.setIndex(this.idx);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

const FONT: Record<string, string[]> = {
  A: ['###', '#.#', '###', '#.#', '#.#'],
  C: ['###', '#..', '#..', '#..', '###'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'],
  E: ['###', '#..', '##.', '#..', '###'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  L: ['#..', '#..', '#..', '#..', '###'],
  N: ['###', '#.#', '#.#', '#.#', '#.#'],
  O: ['###', '#.#', '#.#', '#.#', '###'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  Y: ['#.#', '#.#', '###', '.#.', '.#.'],
};

/** Tiling value-noise texture shared by every surface. */
export function makeNoiseTexture(size = 128): DataTexture {
  const data = new Uint8Array(size * size * 4);
  let seed = 9241;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const layers = [8, 16, 32, 64].map((n) => ({
    n,
    v: Array.from({ length: n * n * 3 }, rnd),
  }));
  const smooth = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const out = [0, 0, 0];
      let amp = 0.5;
      let sum = 0;
      for (const { n, v } of layers) {
        const fx = (x / size) * n;
        const fy = (y / size) * n;
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const tx = smooth(fx - x0);
        const ty = smooth(fy - y0);
        for (let c = 0; c < 3; c++) {
          const at = (i: number, j: number) => v[(((j % n) * n) + (i % n)) * 3 + c];
          const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
          const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
          out[c] += (a + (b - a) * ty) * amp;
        }
        sum += amp;
        amp *= 0.62;
      }
      const o = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) data[o + c] = Math.min(255, (out[c] / sum) * 255);
      data[o + 3] = rnd() * 255;
    }
  }
  const tex = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * One material for all opaque city geometry. Brick courses, backdrop windows
 * and grime are evaluated in the shader from metre-scale UVs, so no texture
 * has to be downloaded and nothing stretches when a piece is scaled.
 */
export function makeCityMaterial(noise: DataTexture): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNoise = { value: noise };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aKind;
        varying float vKind;
        varying vec2 vM;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vKind = aKind;
        vM = uv;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uNoise;
        varying float vKind;
        varying vec2 vM;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float cityRough = 0.88;
        {
          float k = vKind + 0.5;
          vec3 nz = texture2D(uNoise, vM * 0.13).rgb;
          float fine = texture2D(uNoise, vM * 0.9).g;
          if (k < 1.0) {
            diffuseColor.rgb *= 0.74 + 0.34 * nz.r + 0.16 * (fine - 0.5);
          } else if (k < 2.0) {
            vec2 b = vM / vec2(0.44, 0.15);
            vec2 w = fwidth(b);
            float row = floor(b.y);
            b.x += 0.5 * mod(row, 2.0);
            vec2 f = fract(b);
            float lod = clamp(max(w.x, w.y) * 1.4, 0.0, 1.0);
            vec2 e = smoothstep(vec2(0.0), vec2(0.05, 0.13) + w, f)
                   * smoothstep(vec2(0.0), vec2(0.05, 0.13) + w, 1.0 - f);
            float face = mix(e.x * e.y, 0.8, lod);
            float vary = mix(textureLod(uNoise, (floor(b) + 0.5) / 61.0, 0.0).a, 0.5, lod);
            vec3 brick = diffuseColor.rgb * (0.68 + 0.5 * vary);
            vec3 mortar = vec3(0.46, 0.42, 0.37);
            diffuseColor.rgb = mix(mortar, brick, face) * (0.78 + 0.4 * nz.r);
          } else if (k < 3.0) {
            vec2 c = vM / vec2(3.1, 3.5);
            vec2 w = fwidth(c);
            vec2 f = fract(c);
            float lod = clamp(max(w.x, w.y) * 1.6, 0.0, 1.0);
            vec2 e = smoothstep(vec2(0.14, 0.22), vec2(0.14, 0.22) + w, f)
                   * smoothstep(vec2(0.14, 0.18), vec2(0.14, 0.18) + w, 1.0 - f);
            float pane = mix(e.x * e.y, 0.45, lod);
            float id = textureLod(uNoise, (floor(c) + 0.5) / 53.0, 0.0).a;
            vec3 glass = mix(vec3(0.05, 0.08, 0.12), vec3(0.26, 0.36, 0.46), id * id);
            diffuseColor.rgb = mix(diffuseColor.rgb * (0.8 + 0.3 * nz.r), glass, pane);
            cityRough = mix(0.9, 0.3, pane);
          } else if (k < 4.0) {
            totalEmissiveRadiance += diffuseColor.rgb * 0.85;
          } else if (k < 5.0) {
            diffuseColor.rgb *= 0.66 + 0.42 * nz.g + 0.28 * (fine - 0.5);
            cityRough = 0.72 + 0.25 * nz.b;
          } else {
            cityRough = 0.42;
          }
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = cityRough;');
  };
  return mat;
}

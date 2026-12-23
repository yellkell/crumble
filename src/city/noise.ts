import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from '@iwsdk/core';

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

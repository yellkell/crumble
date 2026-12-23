import {
  CanvasTexture,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearMipmapLinearFilter,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
} from '@iwsdk/core';

/** Sound effects, spelled out. Order matches the cells of the atlas. */
const LIST = [
  'BOOM!', 'KA-POW!', 'BLAM!', 'WHAM!',
  'KRAK!', 'SNAP!', 'CRASH!', 'SMASH!',
  'KRUNCH!', 'THUD!', 'FWOOSH!', 'TINK!',
  'FLATTENED!', 'TICK TICK', 'ZIP!', 'POOF!',
] as const;
export type Word = (typeof LIST)[number];

export const BLASTS: readonly Word[] = ['BOOM!', 'KA-POW!', 'BLAM!', 'WHAM!'];
export const BREAKS: readonly Word[] = ['KRAK!', 'SNAP!'];
export const CRASHES: readonly Word[] = ['CRASH!', 'SMASH!', 'KRUNCH!', 'THUD!'];

export const INK = '#1a1026';
const COLS = 4;
const CELL_W = 512;
const CELL_H = 256;
/** Lettering fill, burst fill, burst rim. */
const INKS: [string, string, string][] = [
  ['#ffe14d', '#e8303f', '#ffffff'], ['#ffffff', '#ff5fa2', '#ffe14d'], ['#e8303f', '#ffe14d', '#ffffff'], ['#ffffff', '#2f7bff', '#ffe14d'],
  ['#ffffff', '#ff8a3c', '#ffe14d'], ['#2f7bff', '#ffffff', '#ffe14d'], ['#ffe14d', '#7a3cff', '#ffffff'], ['#ffffff', '#e8303f', '#ffe14d'],
  ['#e8303f', '#ffffff', '#2fb4ff'], ['#ffffff', '#12a06a', '#ffe14d'], ['#ff8a3c', '#ffffff', '#2fb4ff'], ['#ffffff', '#2fb4ff', '#ffffff'],
  ['#ffe14d', '#e8303f', '#ffffff'], ['#e8303f', '#ffffff', '#ffe14d'], ['#2f7bff', '#ffe14d', '#ffffff'], ['#ffffff', '#ff5fa2', '#ffffff'],
];

export function burst(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, spikes: number, depth: number, seed: number): void {
  g.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2 + seed;
    const h = Math.sin(i * 12.9898 + seed * 78.2) * 43758.5;
    const wobble = 0.86 + 0.14 * (h - Math.floor(h));
    const k = i % 2 ? 1 - depth : wobble;
    g.lineTo(cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k);
  }
  g.closePath();
}

export function dots(g: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, color: string): void {
  g.fillStyle = color;
  for (let j = 0; j * 9 < h; j++) {
    for (let i = 0; i * 18 < w; i++) {
      const y = y0 + j * 9;
      const r = 6.2 * Math.max(0, (y - y0) / h - 0.12);
      if (r < 0.6) continue;
      g.beginPath();
      g.arc(x0 + i * 18 + (j % 2) * 9, y, r, 0, 7);
      g.fill();
    }
  }
}

/** Comic lettering centred on the origin: each letter a little bigger in the middle, leaning and jostling. */
export function lettering(g: CanvasRenderingContext2D, word: string, maxWidth: number, maxSize: number, fill: string): void {
  const face = (px: number) => { g.font = `${px}px Bangers, Impact, sans-serif`; };
  face(maxSize);
  const fit = Math.min(1, maxWidth / g.measureText(word).width);
  const size = maxSize * fit;
  const u = maxSize / 132;
  g.save();
  g.lineJoin = 'round';
  g.textAlign = 'left';
  g.translate(0, size * 0.36);
  g.transform(1, -0.07, -0.12, 1, 0, 0);
  const letters = [...word];
  face(size);
  const widths = letters.map((c) => g.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + (letters.length - 1) * 3 * u;
  const pass = (paint: (c: string, x: number, y: number) => void) => {
    let x = -total / 2;
    letters.forEach((c, k) => {
      const mid = 1 - Math.abs((k + 0.5) / letters.length - 0.5) * 2;
      face(size * (0.9 + 0.2 * mid));
      paint(c, x, (k % 2 ? -1 : 1) * size * 0.035 + size * 0.05 * mid);
      x += widths[k] + 3 * u;
    });
  };
  g.strokeStyle = g.fillStyle = INK;
  g.lineWidth = (20 * fit + 4) * u;
  pass((c, x, y) => {
    g.strokeText(c, x + 7 * u, y + 8 * u);
    g.strokeText(c, x, y);
  });
  g.fillStyle = fill;
  pass((c, x, y) => g.fillText(c, x, y));
  g.restore();
}

function drawAtlas(canvas: HTMLCanvasElement): void {
  const g = canvas.getContext('2d')!;
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.lineJoin = 'round';
  LIST.forEach((word, i) => {
    const [fill, back, rim] = INKS[i];
    const cx = CELL_W / 2;
    const cy = CELL_H / 2;
    g.save();
    g.translate((i % COLS) * CELL_W, Math.floor(i / COLS) * CELL_H);
    g.beginPath();
    g.rect(0, 0, CELL_W, CELL_H);
    g.clip();
    // Two stacked bursts with a hard ink outline.
    burst(g, cx + 6, cy + 8, 244, 116, 13, 0.3, i);
    g.fillStyle = INK;
    g.fill();
    burst(g, cx, cy, 240, 112, 13, 0.3, i);
    g.fillStyle = rim;
    g.fill();
    g.lineWidth = 7;
    g.strokeStyle = INK;
    g.stroke();
    burst(g, cx, cy, 200, 90, 13, 0.24, i + 0.12);
    g.fillStyle = back;
    g.fill();
    g.save();
    g.clip();
    dots(g, 40, cy - 80, CELL_W, 180, 'rgba(26,16,38,0.28)');
    g.restore();
    g.translate(cx, cy);
    lettering(g, word, 372, 132, fill);
    g.restore();
  });
}

const MAX = 14;

/** Lettering that pops out of the action, one draw call for all of it. */
export class Words {
  readonly mesh: Mesh;
  private readonly geo = new InstancedBufferGeometry();
  private readonly aPos: InstancedBufferAttribute;
  private readonly aMisc: InstancedBufferAttribute;
  private readonly age = new Float32Array(MAX).fill(99);
  private readonly span = new Float32Array(MAX);
  private readonly size = new Float32Array(MAX);
  private readonly rise = new Float32Array(MAX);
  private next = 0;
  private live = 0;

  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = CELL_W * COLS;
    canvas.height = CELL_H * Math.ceil(LIST.length / COLS);
    const tex = new CanvasTexture(canvas);
    tex.colorSpace = SRGBColorSpace;
    tex.minFilter = LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    drawAtlas(canvas);
    // Redraw once the comic font has arrived.
    void document.fonts.load('100px Bangers').then(() => {
      drawAtlas(canvas);
      tex.needsUpdate = true;
    }).catch(() => undefined);

    const plane = new PlaneGeometry(1, 0.5);
    this.geo.setIndex(plane.index);
    this.geo.setAttribute('position', plane.getAttribute('position'));
    this.geo.setAttribute('uv', plane.getAttribute('uv'));
    this.aPos = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
    this.aMisc = new InstancedBufferAttribute(new Float32Array(MAX * 2), 2);
    this.aPos.setUsage(DynamicDrawUsage);
    this.aMisc.setUsage(DynamicDrawUsage);
    this.geo.setAttribute('aPos', this.aPos);
    this.geo.setAttribute('aMisc', this.aMisc);
    this.geo.instanceCount = MAX;
    const mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTex: { value: tex } },
      vertexShader: /* glsl */ `
        attribute vec4 aPos; attribute vec2 aMisc;
        varying vec2 vUv;
        void main() {
          vec3 cam = -transpose(mat3(viewMatrix)) * viewMatrix[3].xyz;
          vec3 to = cam - aPos.xyz;
          vec3 fwd = normalize(to);
          vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), fwd) + vec3(1e-5, 0.0, 0.0));
          vec3 up = cross(fwd, right);
          float s = sin(aMisc.x), c = cos(aMisc.x);
          vec2 q = mat2(c, s, -s, c) * position.xy * aPos.w;
          float col = mod(aMisc.y, ${COLS}.0);
          float row = floor(aMisc.y / ${COLS}.0);
          vUv = vec2((col + uv.x) / ${COLS}.0, 1.0 - (row + 1.0 - uv.y) / ${Math.ceil(LIST.length / COLS)}.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(aPos.xyz + right * q.x + up * q.y, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex;
        varying vec2 vUv;
        void main() {
          vec4 t = texture2D(uTex, vUv);
          if (t.a < 0.02) discard;
          gl_FragColor = t;
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new Mesh(this.geo, mat);
    this.mesh.name = 'words';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.visible = false;
  }

  /** `size` is the width of the lettering in metres. */
  show(word: Word, x: number, y: number, z: number, size: number, span = 0.95, rise = 0.8): void {
    const i = this.next++ % MAX;
    this.age[i] = 0;
    this.span[i] = span;
    this.size[i] = size;
    this.rise[i] = rise;
    this.aPos.setXYZW(i, x, y, z, 0.001);
    this.aMisc.setXY(i, (Math.random() - 0.5) * 0.5, LIST.indexOf(word));
    this.aMisc.needsUpdate = true;
    this.live = 1;
    this.mesh.visible = true;
  }

  update(dt: number): void {
    if (this.live === 0) return;
    this.live = 0;
    for (let i = 0; i < MAX; i++) {
      if (this.age[i] >= this.span[i]) continue;
      this.age[i] += dt;
      const t = this.age[i];
      const left = this.span[i] - t;
      // Slam in past full size, settle, then snap away.
      const pop = t < 0.09 ? (t / 0.09) * 1.28 : t < 0.2 ? 1.28 - ((t - 0.09) / 0.11) * 0.28 : 1 + (t - 0.2) * 0.06;
      const k = left <= 0 ? 0 : pop * Math.min(1, left / 0.12);
      this.aPos.setY(i, this.aPos.getY(i) + this.rise[i] * dt);
      this.aPos.setW(i, this.size[i] * k);
      this.live = 1;
    }
    this.aPos.needsUpdate = true;
    if (this.live === 0) this.mesh.visible = false;
  }

  clear(): void {
    this.age.fill(99);
    this.aPos.array.fill(0);
    this.aPos.needsUpdate = true;
    this.mesh.visible = false;
    this.live = 0;
  }
}

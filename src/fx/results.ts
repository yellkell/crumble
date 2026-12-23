import {
  CanvasTexture,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
} from '@iwsdk/core';
import { burst, dots, INK, lettering } from './words.js';

export interface Results {
  score: number;
  speedBonus: number;
  shotBonus: number;
  seconds: number;
  tonnes: number;
  shots: number;
  bestScore: number;
  bestSeconds: number;
  newScore: boolean;
  newTime: boolean;
}

/** What to press, which differs between headset and desktop. */
export interface Prompts { rebuild: string; stay: string; key: string }

const W = 1280;
const H = 1030;
/** Panel size in metres when it stands `READING` away. */
export const PANEL_W = 1.62;
export const PANEL_H = (PANEL_W * H) / W;
/** The yellkell.com strip, in canvas pixels. */
const LINK = { x: 80, y: 842, w: 1120, h: 112 };
const REBUILD = { x: 80, y: 704, w: 640, h: 108 };

export const clock = (seconds: number): string => {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const count = (n: number): string => Math.round(n).toLocaleString('en-US');

function sheet(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d')!];
}

function texture(canvas: HTMLCanvasElement): CanvasTexture {
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  return tex;
}

/** The results, drawn as one page of a comic. Shown on a floating panel in VR and as a page element on desktop. */
export class ResultsPage {
  readonly mesh: Mesh;
  readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly page: HTMLCanvasElement;
  private readonly p: CanvasRenderingContext2D;
  private readonly tex: CanvasTexture;
  private prompts: Prompts = { rebuild: '', stay: '', key: '' };
  private shown = '';

  constructor() {
    [this.canvas, this.g] = sheet(W, H);
    [this.page, this.p] = sheet(W, H);
    this.tex = texture(this.canvas);
    this.mesh = new Mesh(
      new PlaneGeometry(PANEL_W, PANEL_H),
      new MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, toneMapped: false }),
    );
    this.mesh.name = 'results-page';
    this.mesh.renderOrder = 20;
    this.mesh.visible = false;
  }

  /** True when a point on the panel, in metres from its centre, is over the yellkell.com strip. */
  static onLink(x: number, y: number): boolean {
    const px = (x / PANEL_W + 0.5) * W;
    const py = (0.5 - y / PANEL_H) * H;
    return px > LINK.x && px < LINK.x + LINK.w && py > LINK.y && py < LINK.y + LINK.h;
  }

  private text(g: CanvasRenderingContext2D, str: string, x: number, y: number, px: number, fill: string, ink = 0, maxWidth = Infinity): void {
    g.font = `${px}px Bangers, Impact, sans-serif`;
    const wide = g.measureText(str).width;
    if (wide > maxWidth) g.font = `${(px * maxWidth) / wide}px Bangers, Impact, sans-serif`;
    if (ink > 0) {
      g.lineWidth = ink;
      g.lineJoin = 'round';
      g.strokeStyle = INK;
      g.strokeText(str, x + ink * 0.2, y + ink * 0.3);
      g.strokeText(str, x, y);
    }
    g.fillStyle = fill;
    g.fillText(str, x, y);
  }

  /** An inked box whose corners are a little off square, with dots rising from its foot. */
  private box(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, tint = '', skew = 5): void {
    g.beginPath();
    g.moveTo(x, y + skew);
    g.lineTo(x + w, y);
    g.lineTo(x + w - skew, y + h);
    g.lineTo(x + skew, y + h - skew);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    if (tint) {
      g.save();
      g.clip();
      dots(g, x, y + h * 0.25, w, h * 0.75, tint);
      g.restore();
      g.beginPath();
      g.moveTo(x, y + skew);
      g.lineTo(x + w, y);
      g.lineTo(x + w - skew, y + h);
      g.lineTo(x + skew, y + h - skew);
      g.closePath();
    }
    g.lineWidth = 8;
    g.lineJoin = 'miter';
    g.strokeStyle = INK;
    g.stroke();
  }

  private badge(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
    g.save();
    g.translate(x, y);
    g.rotate(-0.05);
    burst(g, 0, 0, 190 * s, 72 * s, 15, 0.24, 3);
    g.fillStyle = '#e8303f';
    g.fill();
    g.lineWidth = 7;
    g.lineJoin = 'round';
    g.strokeStyle = INK;
    g.stroke();
    g.textAlign = 'center';
    this.text(g, 'NEW BEST!', 0, 19 * s, 54 * s, '#ffe14d', 12 * s);
    g.restore();
  }

  /** Lay out everything that stays put while the page is open. */
  draw(r: Results, prompts: Prompts): void {
    this.prompts = prompts;
    const g = this.p;
    g.clearRect(0, 0, W, H);
    g.textAlign = 'left';
    // The page and its shadow.
    g.fillStyle = INK;
    g.fillRect(52, 142, 1192, 876);
    g.fillStyle = '#fffaf0';
    g.fillRect(36, 126, 1192, 876);
    g.lineWidth = 12;
    g.lineJoin = 'miter';
    g.strokeStyle = INK;
    g.strokeRect(36, 126, 1192, 876);

    // Score.
    this.box(g, 80, 268, 640, 406, '#2fb4ff', 'rgba(26,16,38,0.2)');
    this.box(g, 80, 268, 176, 66, '#ffffff', '', 3);
    this.text(g, 'Score', 104, 320, 48, INK);
    g.textAlign = 'center';
    this.text(g, count(r.score), 400, r.newScore ? 466 : 480, 176, '#ffffff', 26, 560);
    if (r.newScore) this.badge(g, 400, 546, 0.86);
    else this.text(g, `Best: ${count(r.bestScore)}`, 400, 562, 54, '#ffe14d', 13, 560);
    this.box(g, 104, 600, 592, 58, '#ffe14d', '', 3);
    this.text(g, `Speed bonus ${count(r.speedBonus)}   Shot bonus ${count(r.shotBonus)}`, 400, 642, 35, INK, 0, 560);

    // Time, tonnes, shots.
    const rows: [string, string, string, string][] = [
      ['Time', clock(r.seconds), '#ff5fa2', r.newTime ? 'New best!' : `Best: ${clock(r.bestSeconds)}`],
      ['Tonnes', count(r.tonnes), '#ffb22e', ''],
      ['Shots', count(r.shots), '#7fdc3c', ''],
    ];
    rows.forEach(([name, value, fill, best], i) => {
      const y = 268 + i * 140;
      this.box(g, 750, y, 450, 126, fill, 'rgba(26,16,38,0.16)');
      g.textAlign = 'left';
      this.text(g, name, 778, y + (best ? 62 : 80), 48, INK);
      if (best) this.text(g, best, 778, y + 104, 36, r.newTime ? '#ffe14d' : INK, r.newTime ? 9 : 0);
      g.textAlign = 'right';
      this.text(g, value, 1174, y + 92, 82, '#ffffff', 16, 230);
    });

    // Keep playing.
    this.box(g, 750, REBUILD.y, 450, REBUILD.h, '#ffffff');
    g.textAlign = 'center';
    this.text(g, prompts.stay, 975, REBUILD.y + 70, 46, INK, 0, 410);

    // Title, bursting out of the top of the page.
    burst(g, 646, 136, 636, 132, 22, 0.24, 1.3);
    g.fillStyle = INK;
    g.fill();
    burst(g, 640, 128, 628, 126, 22, 0.24, 1.3);
    g.fillStyle = '#e8303f';
    g.fill();
    g.lineWidth = 9;
    g.lineJoin = 'round';
    g.strokeStyle = INK;
    g.stroke();
    g.save();
    g.translate(640, 124);
    lettering(g, 'TOTAL DEMOLITION!', 850, 132, '#ffe14d');
    g.restore();
    this.shown = '';
  }

  /** Put the page and its live parts together. `hold` runs from 0 to 10. */
  update(hold: number, pointed: boolean, inWorld: boolean): void {
    const key = `${hold}|${pointed}|${inWorld}`;
    if (key === this.shown) return;
    this.shown = key;
    const g = this.g;
    g.clearRect(0, 0, W, H);
    g.drawImage(this.page, 0, 0);
    const { x, y, w, h } = REBUILD;
    this.box(g, x, y, w, h, '#ffe14d');
    if (hold > 0) {
      g.fillStyle = '#7fdc3c';
      g.fillRect(x + 8, y + 9, ((w - 17) * hold) / 10, h - 18);
    }
    g.textAlign = 'center';
    this.text(g, hold > 0 ? 'Rebuilding...' : this.prompts.rebuild, x + w / 2, y + 76, 62, INK);

    this.box(g, LINK.x, LINK.y, LINK.w, LINK.h, pointed ? '#e8303f' : '#4a24b8');
    const say = 'Try more WebXR experiences at ';
    const site = 'yellkell.com';
    g.font = '52px Bangers, Impact, sans-serif';
    const a = g.measureText(say).width;
    const b = g.measureText(site).width;
    const extra = this.prompts.key ? 86 : 0;
    const left = LINK.x + (LINK.w - a - b - extra) / 2;
    const line = LINK.y + 74;
    g.textAlign = 'left';
    this.text(g, say, left, line, 52, '#ffffff');
    this.text(g, site, left + a, line, 52, '#ffe14d');
    g.fillStyle = '#ffe14d';
    g.fillRect(left + a, line + 9, b - 2, 5);
    if (this.prompts.key) {
      const kx = left + a + b + 28;
      g.beginPath();
      g.roundRect(kx, line - 48, 58, 60, 10);
      g.fillStyle = '#ffffff';
      g.fill();
      g.lineWidth = 6;
      g.strokeStyle = INK;
      g.stroke();
      g.textAlign = 'center';
      this.text(g, this.prompts.key, kx + 29, line - 1, 42, INK);
    }
    if (inWorld) this.tex.needsUpdate = true;
  }
}

/** TOTAL DEMOLITION! across the sky. */
export class SkySign {
  readonly mesh: Mesh;
  private age = 0;
  private left = 0;

  constructor(readonly width: number) {
    const [canvas, g] = sheet(1536, 768);
    const tex = texture(canvas);
    const paint = () => {
      g.clearRect(0, 0, 1536, 768);
      g.lineJoin = 'round';
      const star = (dx: number, dy: number, k: number, fill: string, line: number) => {
        burst(g, 762 + dx, 376 + dy, 744 * k, 362 * k, 21, 0.24, 0.4);
        g.fillStyle = fill;
        g.fill();
        g.lineWidth = line;
        g.strokeStyle = INK;
        g.stroke();
      };
      star(12, 15, 1, INK, 4);
      star(0, 0, 1, '#ffffff', 11);
      star(0, 0, 0.87, '#e8303f', 6);
      g.save();
      g.clip();
      dots(g, 0, 200, 1536, 560, 'rgba(26,16,38,0.24)');
      g.restore();
      g.save();
      g.translate(762, 238);
      lettering(g, 'TOTAL', 700, 224, '#ffffff');
      g.translate(0, 232);
      lettering(g, 'DEMOLITION!', 1120, 300, '#ffe14d');
      g.restore();
      tex.needsUpdate = true;
    };
    paint();
    // Drawn again once the comic font has arrived.
    void document.fonts.load('100px Bangers').then(paint).catch(() => undefined);
    this.mesh = new Mesh(new PlaneGeometry(width, width / 2), new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTex: { value: tex } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          // Sorted as if it hung 14 m away: hands and nearby rubble cover it, the skyline does not.
          vec4 near = projectionMatrix * vec4(0.0, 0.0, -14.0, 1.0);
          gl_Position.z = near.z / near.w * gl_Position.w;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex;
        varying vec2 vUv;
        void main() {
          gl_FragColor = texture2D(uTex, vUv);
          if (gl_FragColor.a < 0.02) discard;
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.name = 'sky-sign';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.visible = false;
  }

  show(seconds: number): void {
    this.age = 0;
    this.left = seconds;
    this.mesh.scale.setScalar(0.001);
    this.mesh.visible = true;
  }

  /** Shrink away soon, if it is still up. */
  dismiss(): void {
    this.left = Math.min(this.left, 0.25);
  }

  hide(): void {
    this.mesh.visible = false;
  }

  update(dt: number): void {
    if (!this.mesh.visible) return;
    this.age += dt;
    this.left -= dt;
    const t = this.age;
    const pop = t < 0.16 ? (t / 0.16) * 1.22 : t < 0.36 ? 1.22 - ((t - 0.16) / 0.2) * 0.22 : 1 + Math.sin((t - 0.36) * 2.2) * 0.012;
    this.mesh.scale.setScalar(Math.max(0.001, pop * Math.min(1, Math.max(0, this.left / 0.25))));
    if (this.left <= 0) this.mesh.visible = false;
  }
}

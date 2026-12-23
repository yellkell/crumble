import {
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  type Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  LinearMipmapLinearFilter,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  SRGBColorSpace,
  TetrahedronGeometry,
  Vector3,
} from '@iwsdk/core';
import { DOTS, flashes, INK } from '../city/comic.js';
import { GeoBuilder, S } from '../city/geo.js';
import { BLASTS, BREAKS, CRASHES, type Word, Words } from './words.js';

const m4 = new Matrix4();
const v3 = new Vector3();
const s3 = new Vector3();
const q4 = new Quaternion();
const rand = (a: number, b: number) => a + Math.random() * (b - a);

const enum P { Dust, Smoke, Fire, Spark, Star, Flare }
/** Cut-out shapes the billboard shader can draw. */
const enum Look { Puff, Flame, Star, Spark }

/**
 * Cartoon smoke, fire and bursts in a single draw call. Shapes are opaque
 * cut-outs with an ink rim: no sorting, no see-through overdraw.
 */
class Billboards {
  readonly mesh: Mesh;
  private n = 0;
  private readonly px: Float32Array;
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly span: Float32Array;
  private readonly size: Float32Array;
  private readonly grow: Float32Array;
  private readonly rot: Float32Array;
  private readonly spin: Float32Array;
  private readonly rgb: Float32Array;
  private readonly seed: Float32Array;
  private readonly type: Uint8Array;
  private readonly aPos: InstancedBufferAttribute;
  private readonly aCol: InstancedBufferAttribute;
  private readonly aMisc: InstancedBufferAttribute;
  private readonly geo: InstancedBufferGeometry;

  constructor(readonly max: number) {
    this.px = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.span = new Float32Array(max);
    this.size = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.rot = new Float32Array(max);
    this.spin = new Float32Array(max);
    this.rgb = new Float32Array(max * 3);
    this.seed = new Float32Array(max);
    this.type = new Uint8Array(max);
    const plane = new PlaneGeometry(1, 1);
    this.geo = new InstancedBufferGeometry();
    this.geo.setIndex(plane.index);
    this.geo.setAttribute('position', plane.getAttribute('position'));
    this.geo.setAttribute('uv', plane.getAttribute('uv'));
    const attr = (n: number) => {
      const a = new InstancedBufferAttribute(new Float32Array(max * n), n);
      a.setUsage(DynamicDrawUsage);
      return a;
    };
    this.geo.setAttribute('aPos', (this.aPos = attr(4)));
    this.geo.setAttribute('aCol', (this.aCol = attr(3)));
    this.geo.setAttribute('aMisc', (this.aMisc = attr(3)));
    this.geo.instanceCount = 0;
    const mat = new ShaderMaterial({
      // Smooth rims without blending, so the puffs still need no sorting.
      alphaToCoverage: true,
      uniforms: { uInk: { value: new Color(INK) } },
      vertexShader: /* glsl */ `
        attribute vec4 aPos; attribute vec3 aCol; attribute vec3 aMisc;
        varying vec2 vQ; varying vec2 vFlat; varying float vDist;
        // Per-puff values: interpolating the seed would add noise that the hash blows up into speckle.
        flat varying vec3 vCol; flat varying vec2 vLook; flat varying float vSize;
        void main() {
          // World-up billboards: rolling your head must not roll the smoke.
          vec3 cam = -transpose(mat3(viewMatrix)) * viewMatrix[3].xyz;
          vec3 to = cam - aPos.xyz;
          float dist = length(to);
          vec3 fwd = to / max(dist, 0.001);
          vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), fwd) + vec3(1e-5, 0.0, 0.0));
          vec3 up = cross(fwd, right);
          // Shrink puffs that would otherwise fill the view.
          float size = min(aPos.w, dist * 0.6) * smoothstep(0.35, 1.2, dist);
          float s = sin(aMisc.x), c = cos(aMisc.x);
          vQ = position.xy * 2.0;
          vFlat = mat2(c, s, -s, c) * vQ;
          vec2 q = vFlat * 0.5 * size;
          vCol = aCol;
          vLook = aMisc.yz;
          vSize = size;
          vDist = dist;
          gl_Position = projectionMatrix * viewMatrix * vec4(aPos.xyz + right * q.x + up * q.y, 1.0);
          // One depth for the whole puff: they stack like paper instead of slicing into each other.
          vec4 mid = projectionMatrix * viewMatrix * vec4(aPos.xyz, 1.0);
          if (mid.w > 0.05) gl_Position.z = mid.z / mid.w * gl_Position.w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uInk;
        varying vec2 vQ; varying vec2 vFlat; varying float vDist;
        // Per-puff values: interpolating the seed would add noise that the hash blows up into speckle.
        flat varying vec3 vCol; flat varying vec2 vLook; flat varying float vSize;
        ${DOTS}
        void main() {
          float look = vLook.x;
          float r = length(vQ);
          float a = atan(vQ.y, vQ.x) / 6.28318 + 0.5;
          float rim;
          if (look < 0.5) {
            // Ring of seven lobes, each a slightly different size.
            float k = a * 7.0;
            float id = floor(k);
            float lobe = (fract(k) - 0.5) * 0.8976;
            float big = 0.30 + 0.08 * fract(sin(id * 12.9 + vLook.y * 78.2) * 43758.5);
            rim = 0.60 * cos(lobe) + sqrt(max(big * big - 0.36 * sin(lobe) * sin(lobe), 0.0));
          } else {
            // Spikes of uneven length.
            float n = look < 1.5 ? 9.0 : look < 2.5 ? 13.0 : 4.0;
            float k = a * n;
            float id = floor(k);
            float tip = 0.74 + 0.26 * fract(sin(id * 12.9 + vLook.y * 78.2) * 43758.5);
            float inner = look < 1.5 ? 0.60 : look < 2.5 ? 0.50 : 0.26;
            rim = mix(tip, inner, abs(fract(k) - 0.5) * 2.0);
          }
          float gap = rim - r;
          float px = fwidth(r) * 0.6;
          float solid = clamp(gap / max(px * 1.6, 1e-5) + 0.5, 0.0, 1.0);
          if (solid < 0.02) discard;
          // Ink rim: pen width in the puff's own units, never more than a third of it.
          float line = min(0.0082 * vDist / max(vSize, 0.01), 0.26);
          vec3 c = vCol;
          if (look < 0.5) {
            float cover = clamp(0.45 - vFlat.y * 0.75 + vFlat.x * -0.35, 0.0, 0.85);
            c = mix(c, c * vec3(0.52, 0.44, 0.78), dots(vFlat * vSize * 0.5, 0.0125 * vDist, cover));
          } else if (look < 1.5) {
            c = r < rim * 0.42 ? vec3(1.0, 0.96, 0.55) : r < rim * 0.7 ? mix(vCol, vec3(1.0, 0.7, 0.02), 0.55) : vCol;
          } else if (look < 2.5) {
            float f = r / rim;
            c = f < 0.4 ? vec3(1.0) : f < 0.62 ? vec3(1.0, 0.8, 0.05) : f < 0.82 ? vec3(1.0, 0.32, 0.02) : vec3(0.8, 0.03, 0.05);
          }
          gl_FragColor = vec4(mix(c, uInk, 1.0 - smoothstep(line - px, line + px, gap)), solid);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new Mesh(this.geo, mat);
    this.mesh.name = 'billboards';
    this.mesh.frustumCulled = false;
  }

  spawn(
    type: P, x: number, y: number, z: number, vx: number, vy: number, vz: number,
    span: number, size: number, grow: number, r: number, g: number, b: number,
  ): void {
    // When full, overwrite a random old puff instead of dropping the new one.
    const i = this.n < this.max ? this.n++ : (Math.random() * this.max) | 0;
    this.px.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.life[i] = 0;
    this.span[i] = span;
    this.size[i] = size;
    this.grow[i] = grow;
    this.rot[i] = Math.random() * 6.28;
    this.spin[i] = rand(-0.35, 0.35);
    this.rgb.set([r, g, b], i * 3);
    this.seed[i] = Math.random();
    this.type[i] = type;
  }

  private move(from: number, to: number): void {
    for (let k = 0; k < 3; k++) {
      this.px[to * 3 + k] = this.px[from * 3 + k];
      this.vel[to * 3 + k] = this.vel[from * 3 + k];
      this.rgb[to * 3 + k] = this.rgb[from * 3 + k];
    }
    for (const a of [this.life, this.span, this.size, this.grow, this.rot, this.spin, this.seed]) a[to] = a[from];
    this.type[to] = this.type[from];
  }

  update(dt: number): void {
    const pos = this.aPos.array as Float32Array;
    const col = this.aCol.array as Float32Array;
    const misc = this.aMisc.array as Float32Array;
    for (let i = this.n - 1; i >= 0; i--) {
      this.life[i] += dt;
      if (this.life[i] >= this.span[i]) {
        this.n--;
        if (i !== this.n) this.move(this.n, i);
      }
    }
    for (let i = 0; i < this.n; i++) {
      const t = this.life[i] / this.span[i];
      const type = this.type[i];
      const drag = Math.exp(-dt * (type === P.Dust ? 1.5 : type === P.Spark ? 0.6 : type === P.Flare ? 1.7 : 2.4));
      const o = i * 3;
      this.vel[o] *= drag;
      this.vel[o + 1] = this.vel[o + 1] * drag +
        (type === P.Smoke ? 0.9 : type === P.Fire ? 2.2 : type === P.Spark ? -7 : type === P.Flare ? -4 : 0.05) * dt;
      this.vel[o + 2] *= drag;
      for (let k = 0; k < 3; k++) this.px[o + k] += this.vel[o + k] * dt;
      if (this.px[o + 1] < 0.1) this.px[o + 1] = 0.1;
      this.rot[i] += this.spin[i] * dt;
      // Puffs pop up, billow, then shrink to nothing: cut-outs cannot fade.
      const full = this.size[i] + this.grow[i] * (1 - Math.exp(-3 * t)) * 1.05;
      let look = Look.Puff;
      let k = Math.min(1, t * 10) * (1 - Math.max(0, (t - 0.45) / 0.55) ** 2);
      let cool = 1;
      if (type === P.Fire) {
        look = Look.Flame;
        k = Math.min(1, t * 14) * (1 - t * t);
        cool = 1 - 0.75 * t;
      } else if (type === P.Star) {
        look = Look.Star;
        k = t < 0.3 ? 0.35 + (t / 0.3) * 0.75 : 1.1 - ((t - 0.3) / 0.7) ** 3 * 1.1;
      } else if (type === P.Spark) {
        look = Look.Spark;
        k = 1 - t;
      } else if (type === P.Flare) {
        look = Look.Spark;
        k = Math.min(1, t * 9) * (1 - t ** 4);
      }
      pos[i * 4] = this.px[o];
      pos[i * 4 + 1] = this.px[o + 1];
      pos[i * 4 + 2] = this.px[o + 2];
      pos[i * 4 + 3] = full * k;
      col[o] = this.rgb[o];
      col[o + 1] = this.rgb[o + 1] * cool;
      col[o + 2] = this.rgb[o + 2] * cool;
      misc[o] = this.rot[i];
      misc[o + 1] = look;
      misc[o + 2] = this.seed[i];
    }
    this.geo.instanceCount = this.n;
    if (this.n > 0) {
      for (const a of [this.aPos, this.aCol, this.aMisc]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, this.n * a.itemSize);
        a.needsUpdate = true;
      }
    }
  }

  clear(): void {
    this.n = 0;
  }
}

/** Ballistic splinters that bounce once or twice, then shrink away. */
class Shards {
  readonly mesh: InstancedMesh;
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  private readonly axis: Float32Array;
  private readonly life: Float32Array;
  private readonly scale: Float32Array;
  private next = 0;
  private live = 0;

  constructor(readonly max: number, glass: boolean, material: Material) {
    const shape = new GeoBuilder();
    if (glass) shape.add(new TetrahedronGeometry(0.5), null, 0xffffff, S.Pane);
    else shape.box(1, 0.7, 0.8, 0, 0, 0, 0xffffff);
    this.mesh = new InstancedMesh(shape.build(), material, max);
    this.mesh.name = glass ? 'glass-shards' : 'shards';
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.instanceMatrix.array.fill(0);
    this.mesh.setColorAt(0, new Color(1, 1, 1));
    this.mesh.visible = false;
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.axis = new Float32Array(max * 4);
    this.life = new Float32Array(max);
    this.scale = new Float32Array(max * 3);
  }

  spawn(
    x: number, y: number, z: number, vx: number, vy: number, vz: number,
    sx: number, sy: number, sz: number, r: number, g: number, b: number, life: number,
  ): void {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    v3.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
    this.axis.set([v3.x, v3.y, v3.z, rand(4, 16)], i * 4);
    this.scale.set([sx, sy, sz], i * 3);
    this.life[i] = life;
    const c = this.mesh.instanceColor!.array;
    c[i * 3] = r;
    c[i * 3 + 1] = g;
    c[i * 3 + 2] = b;
    this.mesh.instanceColor!.needsUpdate = true;
    this.live = 1;
  }

  update(dt: number, time: number): void {
    if (this.live === 0) return;
    let live = 0;
    const arr = this.mesh.instanceMatrix.array;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const o = i * 3;
      if (this.life[i] <= 0) {
        arr.fill(0, i * 16, i * 16 + 16);
        live++;
        continue;
      }
      live++;
      this.v[o + 1] -= 9.81 * dt;
      for (let k = 0; k < 3; k++) this.p[o + k] += this.v[o + k] * dt;
      const floor = 0.04 + this.scale[o + 1] * 0.3;
      if (this.p[o + 1] < floor) {
        this.p[o + 1] = floor;
        this.v[o] *= 0.45;
        this.v[o + 2] *= 0.45;
        this.v[o + 1] = Math.abs(this.v[o + 1]) > 1.2 ? -this.v[o + 1] * 0.3 : 0;
        this.axis[i * 4 + 3] *= 0.35;
      }
      const shrink = Math.min(1, this.life[i] * 1.5);
      q4.setFromAxisAngle(
        v3.set(this.axis[i * 4], this.axis[i * 4 + 1], this.axis[i * 4 + 2]),
        i + time * this.axis[i * 4 + 3],
      );
      m4.compose(
        v3.set(this.p[o], this.p[o + 1], this.p[o + 2]), q4,
        s3.set(this.scale[o] * shrink, this.scale[o + 1] * shrink, this.scale[o + 2] * shrink),
      );
      m4.toArray(arr, i * 16);
    }
    this.live = live;
    this.mesh.visible = live > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
    this.mesh.instanceMatrix.array.fill(0);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.live = 0;
    this.mesh.visible = false;
  }
}

interface Fire { x: number; y: number; z: number; left: number; next: number; size: number }

/** Shade of each smoke puff: greys with a violet cast, so they sit in the palette. */
const grey = (k: number, out: Float32Array) => out.set([k, k * 0.94, k * 1.06]);
const tone = new Float32Array(3);

export class Fx {
  private readonly puffs: Billboards;
  private readonly shards: Shards;
  private readonly glass: Shards;
  private readonly decals: InstancedMesh;
  private readonly words = new Words();
  private decalNext = 0;
  private flashNext = 0;
  private readonly fires: Fire[] = [];
  private time = 0;
  private readonly quiet = new Float32Array(4);
  private readonly finale: { x: number; y: number; z: number; left: number }[] = [];
  /** Where the viewer is, so lettering can be sized and placed to be readable. */
  readonly eye = new Vector3();

  constructor(root: Group, private readonly quality: number, material: Material) {
    this.puffs = new Billboards(quality > 0.8 ? 620 : 260);
    this.shards = new Shards(quality > 0.8 ? 900 : 340, false, material);
    this.glass = new Shards(quality > 0.8 ? 500 : 180, true, material);
    const disc = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.decals = new InstancedMesh(
      disc,
      new MeshBasicMaterial({
        map: splat(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16, toneMapped: false,
      }),
      32,
    );
    this.decals.name = 'scorch-decals';
    this.decals.frustumCulled = false;
    this.decals.instanceMatrix.array.fill(0);
    this.decals.renderOrder = 2;
    root.add(this.puffs.mesh, this.shards.mesh, this.glass.mesh, this.decals, this.words.mesh);
  }

  private n(count: number): number {
    return Math.max(1, Math.round(count * this.quality));
  }

  /** Letter something, sized for the viewer's distance and pulled clear of the smoke. */
  say(word: Word, x: number, y: number, z: number, scale = 1, span?: number, reach = 5): void {
    v3.set(this.eye.x - x, this.eye.y - y, this.eye.z - z);
    const d = Math.max(1, v3.length());
    const pull = Math.min(d * (reach > 5 ? 0.6 : 0.35), reach) / d;
    const size = Math.min(16, Math.max(1.4, d * 0.24)) * scale;
    this.words.show(word, x + v3.x * pull, y + v3.y * pull + size * 0.22, z + v3.z * pull, size, span, size * 0.12);
  }

  private pick(list: readonly Word[], channel: number, gap: number, x: number, y: number, z: number, scale: number): void {
    if (this.quiet[channel] > 0) return;
    this.quiet[channel] = gap;
    this.say(list[(Math.random() * list.length) | 0], x, y, z, scale);
  }

  /** The big one, once the dust has started to settle. */
  flattened(x: number, y: number, z: number): void {
    this.finale.push({ x, y, z, left: 1.7 });
  }

  /** Drop any FLATTENED! still to come, so it cannot cover the ending. */
  hush(): void {
    this.finale.length = 0;
  }

  /** A column gives way. */
  krak(x: number, y: number, z: number): void {
    this.pick(BREAKS, 1, 0.45, x, y, z, 0.62);
  }

  /** Something heavy lands. */
  crash(x: number, y: number, z: number): void {
    this.pick(CRASHES, 2, 0.4, x, y + 1, z, 0.95);
  }

  explosion(x: number, y: number, z: number, s: number): void {
    const p = this.puffs;
    flashes[this.flashNext++ % 2].set(x, y + 0.5, z, 1.3 * s);
    for (let i = this.n(11); i--;) {
      const a = Math.random() * 6.28;
      const v = rand(2, 6) * s;
      grey(rand(0.16, 0.5), tone);
      p.spawn(
        P.Smoke, x, y, z, Math.cos(a) * v, rand(0, 4) * s, Math.sin(a) * v,
        rand(1.6, 3.4), rand(1, 2) * s, rand(2.2, 4) * s, tone[0], tone[1], tone[2],
      );
    }
    for (let i = this.n(10); i--;) {
      const a = Math.random() * 6.28;
      const e = rand(-0.3, 1);
      const v = rand(3, 9) * s;
      p.spawn(
        P.Fire, x, y, z, Math.cos(a) * v * (1 - Math.abs(e) * 0.5), e * v, Math.sin(a) * v * (1 - Math.abs(e) * 0.5),
        rand(0.35, 0.8), rand(1.3, 2.2) * s, rand(1, 2.4) * s, 1, rand(0.2, 0.42), 0.02,
      );
    }
    for (let i = this.n(16); i--;) {
      v3.set(rand(-1, 1), rand(-0.2, 1), rand(-1, 1)).normalize().multiplyScalar(rand(10, 24) * s);
      p.spawn(P.Spark, x, y, z, v3.x, v3.y, v3.z, rand(0.35, 0.8), rand(0.5, 1), 0, 1, 0.78, 0.05);
    }
    p.spawn(P.Star, x, y, z, 0, 0, 0, 0.34, 7 * s, 4 * s, 1, 0.8, 0.1);
    this.pick(BLASTS, 0, 0.16, x, y + 1.2 * s, z, 1.05);
  }

  /** One firework: a starburst and two rings of flying stars, in linear RGB. */
  firework(x: number, y: number, z: number, s: number, outer: ArrayLike<number>, inner: ArrayLike<number>): void {
    const p = this.puffs;
    p.spawn(P.Star, x, y, z, 0, 0, 0, 0.45, 9 * s, 7 * s, 1, 0.8, 0.1);
    for (let ring = 0; ring < 2; ring++) {
      const c = ring === 0 ? outer : inner;
      const n = this.n(ring === 0 ? 28 : 14);
      const speed = (ring === 0 ? 27 : 14) * s;
      for (let i = 0; i < n; i++) {
        // Evenly spread over a sphere, so it reads as a ball from anywhere.
        const h = 1 - (2 * i + 1) / n;
        const w = Math.sqrt(1 - h * h);
        const a = i * 2.39996 + ring;
        p.spawn(
          P.Flare, x, y, z, Math.cos(a) * w * speed, h * speed + 2, Math.sin(a) * w * speed,
          rand(1.5, 2.1), (ring === 0 ? 4.6 : 3.4) * s, 0, c[0], c[1], c[2],
        );
      }
    }
  }

  /** One twinkle of a climbing firework's tail. */
  spark(x: number, y: number, z: number, size: number): void {
    this.puffs.spawn(P.Flare, x + rand(-0.2, 0.2), y, z + rand(-0.2, 0.2), rand(-0.6, 0.6), -2, rand(-0.6, 0.6), 0.4, size, 0, 1, 0.75, 0.1);
  }

  /** Little starburst for muzzles and hooks. */
  pop(x: number, y: number, z: number, size: number): void {
    this.puffs.spawn(P.Star, x, y, z, 0, 0, 0, 0.13, size, size * 0.4, 1, 0.8, 0.1);
  }

  dust(x: number, y: number, z: number, size: number, count: number, spread: number, rise = 1): void {
    for (let i = this.n(count * 0.75); i--;) {
      const a = Math.random() * 6.28;
      const v = rand(0.6, 3.4) * Math.sqrt(size) * 0.8;
      const k = rand(0.78, 1);
      this.puffs.spawn(
        P.Dust, x + rand(-spread, spread), y + rand(-0.3, 0.6), z + rand(-spread, spread),
        Math.cos(a) * v, rand(0.2, 1.8) * rise, Math.sin(a) * v,
        rand(1.6, 4.2), size * rand(0.7, 1.2), size * rand(1, 1.9), k, k * 0.9, k * 0.74,
      );
    }
  }

  trail(x: number, y: number, z: number): void {
    const k = rand(0.85, 1);
    this.puffs.spawn(P.Smoke, x, y, z, rand(-0.3, 0.3), rand(-0.1, 0.4), rand(-0.3, 0.3), rand(0.5, 1.0), 0.32, 0.55, k, k, k);
    this.puffs.spawn(P.Fire, x, y, z, 0, 0, 0, 0.12, 0.55, 0.1, 1, 0.35, 0.02);
  }

  burst(
    x: number, y: number, z: number, hx: number, hy: number, hz: number,
    count: number, c: Color, dx: number, dy: number, dz: number, speed: number,
  ): void {
    for (let i = this.n(count); i--;) {
      const s = rand(0.07, 0.28);
      const k = rand(0.8, 1.1);
      this.shards.spawn(
        x + rand(-hx, hx), y + rand(-hy, hy), z + rand(-hz, hz),
        dx * speed * rand(0.2, 1) + rand(-2.5, 2.5), dy * speed * rand(0.2, 1) + rand(-0.5, 4), dz * speed * rand(0.2, 1) + rand(-2.5, 2.5),
        s * rand(0.7, 1.7), s, s * rand(0.7, 1.4), c.r * k, c.g * k, c.b * k, rand(3, 8),
      );
    }
  }

  shatterGlass(x: number, y: number, z: number, hx: number, hy: number, hz: number, dx: number, dy: number, dz: number): void {
    for (let i = this.n(11); i--;) {
      const s = rand(0.12, 0.4);
      this.glass.spawn(
        x + rand(-hx, hx), y + rand(-hy, hy), z + rand(-hz, hz),
        dx * rand(0.5, 4) + rand(-0.8, 0.8), dy + rand(-1, 1.5), dz * rand(0.5, 4) + rand(-0.8, 0.8),
        s, s * 1.3, s * 0.14, 0.4, 0.86, 1, rand(1.6, 3.6),
      );
    }
  }

  fire(x: number, y: number, z: number, seconds: number, size: number): void {
    if (this.fires.length >= 14) this.fires.shift();
    this.fires.push({ x, y, z, left: seconds, next: 0, size });
  }

  decal(x: number, y: number, z: number, size: number): void {
    const i = this.decalNext++ % 32;
    m4.compose(
      v3.set(x, y + 0.004 + (i % 8) * 0.0015, z),
      q4.setFromAxisAngle(s3.set(0, 1, 0), Math.random() * 6.28), s3.set(size, 1, size),
    );
    m4.toArray(this.decals.instanceMatrix.array, i * 16);
    this.decals.instanceMatrix.needsUpdate = true;
  }

  update(dt: number): void {
    this.time += dt;
    for (let i = 0; i < this.quiet.length; i++) this.quiet[i] -= dt;
    for (let i = this.finale.length - 1; i >= 0; i--) {
      const f = this.finale[i];
      if ((f.left -= dt) > 0) continue;
      this.finale.splice(i, 1);
      this.say('FLATTENED!', f.x, f.y, f.z, 2, 2.6, 17);
    }
    for (const f of flashes) f.w = Math.max(0, f.w - dt * 5.5);
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      f.left -= dt;
      f.next -= dt;
      if (f.left <= 0) {
        this.fires.splice(i, 1);
        continue;
      }
      if (f.next > 0) continue;
      f.next = 0.12 / this.quality;
      const k = Math.min(1, f.left / 2) * f.size;
      this.puffs.spawn(
        P.Fire, f.x + rand(-0.4, 0.4) * k, f.y, f.z + rand(-0.4, 0.4) * k, 0, rand(0.8, 2), 0,
        rand(0.4, 0.8), 0.9 * k, 0.5 * k, 1, 0.28, 0.02,
      );
      if (Math.random() < 0.35) {
        grey(rand(0.14, 0.3), tone);
        this.puffs.spawn(P.Smoke, f.x, f.y + k, f.z, rand(0, 0.5), rand(1.4, 2.4), rand(0, 0.4), rand(2, 3.6), 0.6 * k, 1.8 * k, tone[0], tone[1], tone[2]);
      }
    }
    this.puffs.update(dt);
    this.shards.update(dt, this.time);
    this.glass.update(dt, this.time);
    this.words.update(dt);
  }

  clear(): void {
    this.puffs.clear();
    this.shards.clear();
    this.glass.clear();
    this.words.clear();
    this.fires.length = 0;
    this.finale.length = 0;
    this.decals.instanceMatrix.array.fill(0);
    this.decals.instanceMatrix.needsUpdate = true;
  }
}

/** Ink splat with flung dots, for scorch marks on the ground. */
function splat(): CanvasTexture {
  const n = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#1a1026';
  g.beginPath();
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    const h = Math.sin(i * 91.7) * 43758.5;
    const r = i % 2 ? 58 + 10 * (h - Math.floor(h)) : 78 + 40 * (h - Math.floor(h));
    g.lineTo(n / 2 + Math.cos(a) * r, n / 2 + Math.sin(a) * r);
  }
  g.fill();
  for (let i = 0; i < 26; i++) {
    const h = Math.sin(i * 37.3) * 43758.5;
    const f = h - Math.floor(h);
    const a = i * 2.4;
    g.beginPath();
    g.arc(n / 2 + Math.cos(a) * (96 + f * 26), n / 2 + Math.sin(a) * (96 + f * 26), 2 + 4 * (1 - f), 0, 7);
    g.fill();
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  return tex;
}

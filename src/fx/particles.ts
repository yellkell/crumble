import {
  BoxGeometry,
  Color,
  CustomBlending,
  AddEquation,
  DataTexture,
  DynamicDrawUsage,
  type Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  Quaternion,
  RGBAFormat,
  ShaderMaterial,
  TetrahedronGeometry,
  UnsignedByteType,
  Vector3,
} from '@iwsdk/core';

const m4 = new Matrix4();
const v3 = new Vector3();
const s3 = new Vector3();
const q4 = new Quaternion();
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** 2x2 atlas of soft, lumpy puffs so billboards do not read as discs. */
function puffAtlas(): DataTexture {
  const tile = 64;
  const size = tile * 2;
  const data = new Uint8Array(size * size * 4);
  for (let t = 0; t < 4; t++) {
    const lumps = Array.from({ length: 9 }, () => {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 0.46;
      return [Math.cos(a) * r, Math.sin(a) * r, rand(0.26, 0.5)];
    });
    for (let y = 0; y < tile; y++) {
      for (let x = 0; x < tile; x++) {
        const u = (x + 0.5) / tile * 2 - 1;
        const v = (y + 0.5) / tile * 2 - 1;
        let d = 0;
        for (const [lx, ly, lr] of lumps) {
          const k = Math.max(0, 1 - Math.hypot(u - lx, v - ly) / lr);
          d += k * k * 0.8;
        }
        const edge = Math.max(0, 1 - Math.hypot(u, v));
        const a = Math.min(1, d) * Math.min(1, edge * 2.6);
        const o = (((t >> 1) * tile + y) * size + (t & 1) * tile + x) * 4;
        data[o] = data[o + 1] = data[o + 2] = 170 + 85 * Math.min(1, d * 0.8);
        data[o + 3] = a * 255;
      }
    }
  }
  const tex = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

const enum P { Dust, Smoke, Fire, Spark, Flash }

/** CPU-simulated billboards (dust, smoke, fire) drawn in a single call. */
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
  private readonly alpha: Float32Array;
  private readonly type: Uint8Array;
  private readonly variant: Uint8Array;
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
    this.alpha = new Float32Array(max);
    this.type = new Uint8Array(max);
    this.variant = new Uint8Array(max);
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
    this.geo.setAttribute('aCol', (this.aCol = attr(4)));
    this.geo.setAttribute('aMisc', (this.aMisc = attr(3)));
    this.geo.instanceCount = 0;
    const mat = new ShaderMaterial({
      uniforms: { uTex: { value: puffAtlas() } },
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        attribute vec4 aPos; attribute vec4 aCol; attribute vec3 aMisc;
        varying vec2 vUv; varying vec4 vCol; varying float vAdd; varying float vLit; varying float vHot;
        void main() {
          // World-up billboards: rolling your head must not roll the smoke.
          vec3 cam = -transpose(mat3(viewMatrix)) * viewMatrix[3].xyz;
          vec3 to = cam - aPos.xyz;
          float dist = length(to);
          vec3 fwd = to / max(dist, 0.001);
          vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), fwd) + vec3(1e-5, 0.0, 0.0));
          vec3 up = cross(fwd, right);
          float s = sin(aMisc.x), c = cos(aMisc.x);
          vec2 q = mat2(c, s, -s, c) * position.xy * aPos.w;
          vCol = aCol;
          // Fade out puffs that would otherwise fill the view.
          vCol.a *= smoothstep(0.3, 0.3 + aPos.w * 0.55, dist);
          // Cheap volume: sunlit crown, shaded belly.
          vHot = step(3.5, aMisc.z);
          float tile = aMisc.z - 4.0 * vHot;
          vLit = mix(0.62 + 0.62 * (q.y / max(aPos.w, 0.001) + 0.5), 1.0, vHot);
          vAdd = aMisc.y;
          vUv = (uv + vec2(mod(tile, 2.0), floor(tile / 2.0))) * 0.5;
          gl_Position = projectionMatrix * viewMatrix * vec4(aPos.xyz + right * q.x + up * q.y, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex;
        varying vec2 vUv; varying vec4 vCol; varying float vAdd; varying float vLit; varying float vHot;
        void main() {
          vec4 t = texture2D(uTex, vUv);
          float a = t.a * vCol.a;
          if (a < 0.004) discard;
          gl_FragColor = vec4(vCol.rgb * t.r * vLit, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          // Fire is authored in display colours: tone mapping would bleach it.
          vec3 hot = mix(vCol.rgb * vec3(0.95, 0.7, 0.5), vCol.rgb, smoothstep(0.25, 0.9, t.a));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, hot, vHot);
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vAdd));
        }`,
    });
    this.mesh = new Mesh(this.geo, mat);
    this.mesh.name = 'billboards';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  spawn(
    type: P, x: number, y: number, z: number, vx: number, vy: number, vz: number,
    span: number, size: number, grow: number, r: number, g: number, b: number, a: number,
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
    this.alpha[i] = a;
    this.type[i] = type;
    this.variant[i] = (Math.random() * 4) | 0;
  }

  private move(from: number, to: number): void {
    for (let k = 0; k < 3; k++) {
      this.px[to * 3 + k] = this.px[from * 3 + k];
      this.vel[to * 3 + k] = this.vel[from * 3 + k];
      this.rgb[to * 3 + k] = this.rgb[from * 3 + k];
    }
    for (const a of [this.life, this.span, this.size, this.grow, this.rot, this.spin, this.alpha]) a[to] = a[from];
    this.type[to] = this.type[from];
    this.variant[to] = this.variant[from];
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
      const drag = Math.exp(-dt * (type === P.Dust ? 1.5 : type === P.Spark ? 0.6 : 2.4));
      const o = i * 3;
      this.vel[o] *= drag;
      this.vel[o + 1] = this.vel[o + 1] * drag +
        (type === P.Smoke ? 0.9 : type === P.Fire ? 2.2 : type === P.Spark ? -7 : 0.05) * dt;
      this.vel[o + 2] *= drag;
      for (let k = 0; k < 3; k++) this.px[o + k] += this.vel[o + k] * dt;
      if (this.px[o + 1] < 0.1) this.px[o + 1] = 0.1;
      this.rot[i] += this.spin[i] * dt;
      const size = this.size[i] + this.grow[i] * (1 - Math.exp(-3 * t)) * 1.05;
      let fade = Math.min(1, t * 9) * (1 - t);
      let add = 0;
      let heat = 1;
      const hot = type >= P.Fire;
      if (type === P.Fire) {
        // Yellow, then orange, then a sooty red that hands over to the smoke.
        add = 0.45 * (1 - t);
        heat = 1 - t * 0.62;
        fade = Math.min(1, t * 20) * (1 - t * t);
      } else if (type === P.Spark || type === P.Flash) {
        add = 1;
        fade = (1 - t) * (1 - t);
      }
      pos[i * 4] = this.px[o];
      pos[i * 4 + 1] = this.px[o + 1];
      pos[i * 4 + 2] = this.px[o + 2];
      pos[i * 4 + 3] = size;
      col[i * 4] = this.rgb[o] * (type === P.Fire ? 1 - 0.45 * t * t : 1);
      col[i * 4 + 1] = this.rgb[o + 1] * heat;
      col[i * 4 + 2] = this.rgb[o + 2] * heat * heat;
      col[i * 4 + 3] = this.alpha[i] * fade;
      misc[i * 3] = this.rot[i];
      misc[i * 3 + 1] = add;
      misc[i * 3 + 2] = this.variant[i] + (hot ? 4 : 0);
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

  constructor(readonly max: number, glass: boolean) {
    const mat = glass
      ? new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 })
      : new MeshLambertMaterial({ color: 0xffffff });
    this.mesh = new InstancedMesh(glass ? new TetrahedronGeometry(0.5) : new BoxGeometry(1, 0.7, 0.8), mat, max);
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

export class Fx {
  private readonly puffs: Billboards;
  private readonly shards: Shards;
  private readonly glass: Shards;
  private readonly decals: InstancedMesh;
  private decalNext = 0;
  private readonly fires: Fire[] = [];
  private time = 0;

  constructor(root: Group, private readonly quality: number) {
    this.puffs = new Billboards(quality > 0.8 ? 620 : 260);
    this.shards = new Shards(quality > 0.8 ? 900 : 340, false);
    this.glass = new Shards(quality > 0.8 ? 500 : 180, true);
    const disc = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.decals = new InstancedMesh(
      disc,
      new MeshBasicMaterial({
        map: puffAtlasSingle(), color: 0x14110f, transparent: true, opacity: 0.8,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
      }),
      32,
    );
    this.decals.name = 'scorch-decals';
    this.decals.frustumCulled = false;
    this.decals.instanceMatrix.array.fill(0);
    this.decals.renderOrder = 1;
    root.add(this.puffs.mesh, this.shards.mesh, this.glass.mesh, this.decals);
  }

  private n(count: number): number {
    return Math.max(1, Math.round(count * this.quality));
  }

  explosion(x: number, y: number, z: number, s: number): void {
    const p = this.puffs;
    for (let i = this.n(12); i--;) {
      const a = Math.random() * 6.28;
      const v = rand(1, 6) * s;
      const k = rand(0.035, 0.12);
      p.spawn(
        P.Smoke, x, y, z, Math.cos(a) * v, rand(0, 4) * s, Math.sin(a) * v,
        rand(2.2, 4.8), rand(1.6, 3) * s, rand(4.5, 8) * s, k, k * 0.95, k * 0.9, 0.85,
      );
    }
    for (let i = this.n(18); i--;) {
      const a = Math.random() * 6.28;
      const e = rand(-0.4, 1);
      const v = rand(2, 9) * s;
      p.spawn(
        P.Fire, x, y, z, Math.cos(a) * v * (1 - Math.abs(e) * 0.5), e * v, Math.sin(a) * v * (1 - Math.abs(e) * 0.5),
        rand(0.4, 1.0), rand(1.5, 2.6) * s, rand(3, 5.2) * s, 1, rand(0.66, 0.86), 0.24, 0.95,
      );
    }
    for (let i = this.n(20); i--;) {
      v3.set(rand(-1, 1), rand(-0.2, 1), rand(-1, 1)).normalize().multiplyScalar(rand(8, 22) * s);
      p.spawn(P.Spark, x, y, z, v3.x, v3.y, v3.z, rand(0.4, 1), 0.26, 0, 1, 0.72, 0.25, 1);
    }
    p.spawn(P.Flash, x, y, z, 0, 0, 0, 0.22, 10 * s, 8 * s, 1, 0.74, 0.34, 0.85);
  }

  dust(x: number, y: number, z: number, size: number, count: number, spread: number, rise = 1): void {
    for (let i = this.n(count); i--;) {
      const a = Math.random() * 6.28;
      const v = rand(0.6, 3.4) * Math.sqrt(size) * 0.8;
      const k = rand(0.42, 0.64);
      this.puffs.spawn(
        P.Dust, x + rand(-spread, spread), y + rand(-0.3, 0.6), z + rand(-spread, spread),
        Math.cos(a) * v, rand(0.2, 1.8) * rise, Math.sin(a) * v,
        rand(3, 7.5), size * rand(0.9, 1.5), size * rand(1.8, 3.4), k, k * 0.91, k * 0.78, rand(0.6, 0.95),
      );
    }
  }

  trail(x: number, y: number, z: number): void {
    const k = rand(0.45, 0.65);
    this.puffs.spawn(P.Smoke, x, y, z, rand(-0.3, 0.3), rand(-0.1, 0.4), rand(-0.3, 0.3), rand(0.7, 1.5), 0.22, 0.9, k, k, k, 0.42);
    this.puffs.spawn(P.Fire, x, y, z, 0, 0, 0, 0.09, 0.42, 0.1, 1, 0.72, 0.28, 0.9);
  }

  burst(
    x: number, y: number, z: number, hx: number, hy: number, hz: number,
    count: number, c: Color, dx: number, dy: number, dz: number, speed: number,
  ): void {
    for (let i = this.n(count); i--;) {
      const s = rand(0.05, 0.24);
      const tone = rand(0.75, 1.1);
      this.shards.spawn(
        x + rand(-hx, hx), y + rand(-hy, hy), z + rand(-hz, hz),
        dx * speed * rand(0.2, 1) + rand(-2.5, 2.5), dy * speed * rand(0.2, 1) + rand(-0.5, 4), dz * speed * rand(0.2, 1) + rand(-2.5, 2.5),
        s * rand(0.7, 1.7), s, s * rand(0.7, 1.4), c.r * tone, c.g * tone, c.b * tone, rand(3, 8),
      );
    }
  }

  shatterGlass(x: number, y: number, z: number, hx: number, hy: number, hz: number, dx: number, dy: number, dz: number): void {
    for (let i = this.n(11); i--;) {
      const s = rand(0.08, 0.3);
      const t = rand(0.55, 1.15);
      this.glass.spawn(
        x + rand(-hx, hx), y + rand(-hy, hy), z + rand(-hz, hz),
        dx * rand(0.5, 4) + rand(-0.8, 0.8), dy + rand(-1, 1.5), dz * rand(0.5, 4) + rand(-0.8, 0.8),
        s, s * 1.3, s * 0.12, 0.62 * t, 0.8 * t, 0.88 * t, rand(1.6, 3.6),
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
      v3.set(x, y + 0.02 + (i % 8) * 0.002, z),
      q4.setFromAxisAngle(s3.set(0, 1, 0), Math.random() * 6.28), s3.set(size, 1, size),
    );
    m4.toArray(this.decals.instanceMatrix.array, i * 16);
    this.decals.instanceMatrix.needsUpdate = true;
  }

  update(dt: number): void {
    this.time += dt;
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      f.left -= dt;
      f.next -= dt;
      if (f.left <= 0) {
        this.fires.splice(i, 1);
        continue;
      }
      if (f.next > 0) continue;
      f.next = 0.09 / this.quality;
      const k = Math.min(1, f.left / 2) * f.size;
      this.puffs.spawn(
        P.Fire, f.x + rand(-0.4, 0.4) * k, f.y, f.z + rand(-0.4, 0.4) * k, 0, rand(0.8, 2), 0,
        rand(0.4, 0.8), 0.7 * k, 0.5 * k, 1, 0.7, 0.2, 0.85,
      );
      if (Math.random() < 0.35) {
        const g = rand(0.07, 0.16);
        this.puffs.spawn(P.Smoke, f.x, f.y + k, f.z, rand(0, 0.5), rand(1.4, 2.4), rand(0, 0.4), rand(2.5, 4.5), 0.8 * k, 3 * k, g, g, g, 0.4);
      }
    }
    this.puffs.update(dt);
    this.shards.update(dt, this.time);
    this.glass.update(dt, this.time);
  }

  clear(): void {
    this.puffs.clear();
    this.shards.clear();
    this.glass.clear();
    this.fires.length = 0;
    this.decals.instanceMatrix.array.fill(0);
    this.decals.instanceMatrix.needsUpdate = true;
  }
}

function puffAtlasSingle(): DataTexture {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n * 2 - 1;
      const v = (y + 0.5) / n * 2 - 1;
      const a = Math.atan2(v, u);
      const r = Math.hypot(u, v) * (1 + 0.14 * Math.sin(a * 7) + 0.1 * Math.sin(a * 13 + 1));
      const o = (y * n + x) * 4;
      data[o] = data[o + 1] = data[o + 2] = 255;
      data[o + 3] = Math.max(0, Math.min(1, (1 - r) * 1.7)) * 235;
    }
  }
  const tex = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
  tex.magFilter = tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

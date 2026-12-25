import {
  Color,
  createSystem,
  type DirectionalLight,
  type Entity,
  Group,
  type Material,
  Matrix4,
  Object3D,
  PhysicsBody,
  PhysicsManipulation,
  PhysicsShape,
  PhysicsShapeType,
  PhysicsState,
  PhysicsSystem,
  Quaternion,
  Vector3,
} from '@iwsdk/core';
import { type Building, buildCity, City, GROUND_Y, Kind, Status } from '../city/city.js';
import { makeComicMaterial, makeGlassMaterial, makeHullMaterial, setPen } from '../city/comic.js';
import { makeNoiseTexture } from '../city/noise.js';
import { buildBackdrop, buildClouds, buildMarkings, buildSky, buildStreets, buildSun, ROAD, SKYLINE } from '../city/scenery.js';
import { clusterKey, effectiveCapacity, findUnsupported, solveLoads } from '../city/structure.js';
import { STOREY } from '../city/kit.js';
import { Audio } from '../fx/audio.js';
import { Fx } from '../fx/particles.js';
import { Chunk, GameState } from '../game-components.js';

/** Quest runs the same game with smaller budgets. */
export const IS_HEADSET = /OculusBrowser|Quest|Pico|Android/i.test(navigator.userAgent);
const MAX_BODIES = IS_HEADSET ? 130 : 280;
const SPAWNS_PER_FRAME = IS_HEADSET ? 14 : 36;
const RUBBLE = IS_HEADSET ? 160 : 320;
const REBUILD_SECONDS = 1.6;

const enum Size { Cluster, Piece, Rubble }

interface Body {
  slot: number;
  live: boolean;
  entity: Entity | null;
  obj: Object3D;
  size: Size;
  pieces: number[];
  /** Piece matrices relative to the body, 16 floats each. */
  locals: Float32Array;
  hx: number;
  hy: number;
  hz: number;
  mass: number;
  building: number;
  batch: number;
  inst: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  rest: number;
  hits: number;
  /** Frames to wait before trusting velocity read-back after a push. */
  hold: number;
}

interface Spawn {
  pieces: number[];
  size: Size;
  vel: [number, number, number];
  spin: [number, number, number];
}

export interface Hit {
  distance: number;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  piece: number;
  body: number;
  /** Box of the outer city, or -1. */
  tower: number;
}

const m1 = new Matrix4();
const m2 = new Matrix4();
const m3 = new Matrix4();
const inv = new Matrix4();
const v1 = new Vector3();
const v2 = new Vector3();
const va = new Vector3();
const vs = new Vector3();
const q1 = new Quaternion();
const qa = new Quaternion();
const qb = new Quaternion();
const color = new Color();
const rand = (a: number, b: number) => a + Math.random() * (b - a);

export class DestructionSystem extends createSystem({
  chunks: { required: [Chunk] },
  game: { required: [GameState] },
}) {
  city!: City;
  fx!: Fx;
  readonly audio = new Audio();
  /** Shared by the weapons, so everything is drawn by the same hand. */
  comic!: Material;
  outline!: Material;
  private sun!: DirectionalLight;
  private readonly bodies: Body[] = [];
  private readonly spawns: Spawn[] = [];
  private readonly slabBody = new Map<number, Entity>();
  private readonly blasts: { at: number; x: number; y: number; z: number; r: number; p: number }[] = [];
  private readonly loose: number[] = [];
  private rubbleNext = 0;
  private readonly rubbleOwner: (Body | null)[][] = [[], []];
  private clock = 0;
  private frame = 0;
  private bodyCount = 0;
  private shadowHold = 3;
  private score = 0;
  private tonnes = 0;
  private stateDirty = true;
  private rebuildT = -1;
  private rebuildFrom?: Float32Array;
  private rebuildIds: number[] = [];
  /** Set by PlayerSystem so blasts can shove the player. */
  onBlast?: (x: number, y: number, z: number, radius: number, power: number) => void;
  onRebuild?: () => void;
  /** Speed of the world: 1 is normal, less is slow motion. Players and their hands ignore it. */
  pace = 1;
  onDown?: (name: string) => void;

  init(): void {
    // Headsets show fewer pixels per degree of view than they do per millimetre: finer pen, coarser dots.
    if (IS_HEADSET) setPen(0.0021, 0.0135);
    const noise = makeNoiseTexture();
    const material = (this.comic = makeComicMaterial(noise));
    this.outline = makeHullMaterial();
    const paint = makeComicMaterial(noise);
    paint.polygonOffset = true;
    paint.polygonOffsetFactor = -2;
    paint.polygonOffsetUnits = -8;
    paint.depthWrite = false;
    this.city = new City(material, makeGlassMaterial(), this.outline, RUBBLE);
    buildCity(this.city);

    const root = new Group();
    root.name = 'city';
    this.world.createTransformEntity(root, { persistent: true });
    root.add(...this.city.finish());
    root.add(buildStreets(material), buildMarkings(paint), buildBackdrop(material), buildSky(), buildClouds(material, this.outline));
    this.sun = buildSun(IS_HEADSET ? 1024 : 2048);
    root.add(this.sun, this.sun.target);
    this.fx = new Fx(root, IS_HEADSET ? 0.6 : 1, material);

    // The shadow map is redrawn only while something moves.
    this.renderer.shadowMap.autoUpdate = false;
    // Without this the first frames sample a shadow map that does not exist yet.
    this.renderer.shadowMap.needsUpdate = true;
    for (const b of this.city.buildings) solveLoads(this.city, b, b.safety);

    const ground = new Object3D();
    ground.name = 'ground-collider';
    ground.position.set(0, -1, 0);
    this.world.createTransformEntity(ground, { persistent: true })
      .addComponent(PhysicsShape, { shape: PhysicsShapeType.Box, dimensions: [400, 2, 400], friction: 0.8 })
      .addComponent(PhysicsBody, { state: PhysicsState.Static });
    this.addSlabColliders();
    this.world.createEntity().addComponent(GameState);

    // IWSDK's physics has no speed setting, so slow motion hands it shorter frames.
    const physics = this.world.getSystem(PhysicsSystem)!;
    const step = physics.update.bind(physics);
    physics.update = (delta: number) => step(delta * this.pace);
  }

  get allDown(): boolean {
    return this.city.buildings.every((b) => b.down);
  }

  /** Points for something other than breakage. */
  award(points: number): void {
    this.score += points;
    this.stateDirty = true;
  }

  // ---------------------------------------------------------------- queries

  /** Nearest thing a shot would hit. Shots fly through empty window openings. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, out: Hit, throughGlass = false): boolean {
    const c = this.city;
    out.distance = max;
    out.piece = -1;
    out.body = -1;
    out.tower = -1;
    let found = false;
    for (let id = 0; id < c.count; id++) {
      if (c.status[id] !== Status.Intact) continue;
      const kind = c.kind[id];
      if (throughGlass && kind === Kind.Glass) continue;
      const axis = slabTest(
        ox - c.x[id], oy - c.y[id], oz - c.z[id], dx, dy, dz, c.hx[id], c.hy[id], c.hz[id], out.distance,
      );
      if (axis < 0) continue;
      if (kind === Kind.Wall) {
        const open = c.openingOf(id);
        if (open) {
          const px = ox + dx * hitT - c.x[id];
          const py = oy + dy * hitT - c.y[id];
          const pz = oz + dz * hitT - c.z[id];
          const along = px * Math.cos(c.ry[id]) - pz * Math.sin(c.ry[id]);
          if (along > open.x0 && along < open.x1 && py > open.y0 && py < open.y1) continue;
        }
      }
      found = true;
      out.distance = hitT;
      out.piece = id;
      setNormal(out, axis, dx, dy, dz);
    }
    for (let i = 0; i < SKYLINE.length; i++) {
      const t = SKYLINE[i];
      const axis = slabTest(ox - t[0], oy - t[1], oz - t[2], dx, dy, dz, t[3], t[4], t[5], out.distance);
      if (axis < 0) continue;
      found = true;
      out.distance = hitT;
      out.piece = -1;
      out.tower = i;
      setNormal(out, axis, dx, dy, dz);
    }
    for (const b of this.bodies) {
      if (!b.live) continue;
      const r = b.hx + b.hy + b.hz;
      v1.set(b.obj.position.x - ox, b.obj.position.y - oy, b.obj.position.z - oz);
      const along = v1.x * dx + v1.y * dy + v1.z * dz;
      if (along < -r || along - r > out.distance) continue;
      if (v1.lengthSq() - along * along > r * r) continue;
      q1.copy(b.obj.quaternion).invert();
      v1.negate().applyQuaternion(q1);
      v2.set(dx, dy, dz).applyQuaternion(q1);
      const axis = slabTest(v1.x, v1.y, v1.z, v2.x, v2.y, v2.z, b.hx, b.hy, b.hz, out.distance);
      if (axis < 0) continue;
      found = true;
      out.distance = hitT;
      out.piece = out.tower = -1;
      out.body = b.slot;
      setNormal(out, axis, v2.x, v2.y, v2.z);
      v1.set(out.nx, out.ny, out.nz).applyQuaternion(b.obj.quaternion);
      out.nx = v1.x;
      out.ny = v1.y;
      out.nz = v1.z;
    }
    if (dy < -1e-5) {
      const gx = ox + dx * (-oy / dy);
      const gz = oz + dz * (-oy / dy);
      const top = groundAt(gx, gz);
      const t = (top - oy) / dy;
      if (t > 0 && t < out.distance) {
        found = true;
        out.distance = t;
        out.piece = out.body = out.tower = -1;
        out.nx = out.nz = 0;
        out.ny = 1;
      }
    }
    out.x = ox + dx * out.distance;
    out.y = oy + dy * out.distance;
    out.z = oz + dz * out.distance;
    return found;
  }

  bodyObject(slot: number): Object3D | null {
    const b = this.bodies[slot];
    return b?.live ? b.obj : null;
  }

  // ------------------------------------------------------------- explosions

  explodeLater(delay: number, x: number, y: number, z: number, radius: number, power: number): void {
    this.blasts.push({ at: this.clock + delay, x, y, z, r: radius, p: power });
  }

  explode(x: number, y: number, z: number, radius = 3.4, power = 190): void {
    if (this.rebuildT >= 0) return;
    const c = this.city;
    const size = radius / 3.4;
    this.fx.explosion(x, y, z, size);
    this.fx.dust(x, y, z, 2.2 * size, 9, 1.2 * size, 1.4);
    if (y < 2.5) this.fx.decal(x, groundAt(x, z), z, radius * 1.9);
    this.audio.play('boom', x, y, z, 1.5 * size, 1.05 / Math.sqrt(size));
    this.audio.play('crack', x, y, z, 0.8, 1, 0.05);

    const glassR = radius * 2.7;
    for (let id = 0; id < c.count; id++) {
      if (c.status[id] !== Status.Intact) continue;
      const dx = Math.max(0, Math.abs(c.x[id] - x) - c.hx[id]);
      const dy = Math.max(0, Math.abs(c.y[id] - y) - c.hy[id]);
      const dz = Math.max(0, Math.abs(c.z[id] - z) - c.hz[id]);
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > glassR) continue;
      const kind = c.kind[id];
      v1.set(c.x[id] - x, c.y[id] - y, c.z[id] - z);
      const len = v1.length() || 1;
      v1.divideScalar(len);
      if (kind === Kind.Glass) {
        // Far panes sometimes survive.
        if (d < radius * 1.5 || Math.random() > (d / glassR) ** 2) this.breakGlass(id, v1.x, v1.y, v1.z);
        continue;
      }
      if (d > radius * 1.5) continue;
      c.scorch(id, 0.45 + 0.5 * (d / (radius * 1.5)));
      if (d > radius) continue;
      const damage = power * (1 - d / radius);
      c.hp[id] -= damage;
      const b = c.building[id];
      if (b >= 0) this.markDirty(c.buildings[b], 0);
      if (c.hp[id] > 0) continue;
      const push = 4 + 9 * (1 - d / radius);
      if (kind === Kind.Decor || (damage > c.hp0[id] * 1.15 && kind !== Kind.Prop && kind !== Kind.Sign)) {
        this.pulverise(id, c.home, id * 16, v1.x * push, v1.y * push + 2, v1.z * push, 3);
      } else {
        // Knocked off whole.
        const spin = kind === Kind.Prop ? 2.4 : 1.1;
        this.spawns.push({
          pieces: [id],
          size: Size.Piece,
          vel: [v1.x * push * 0.75, Math.abs(v1.y) * push * 0.5 + 2.5, v1.z * push * 0.75],
          spin: [v1.z * spin, rand(-1, 1), -v1.x * spin],
        });
        this.claim(id);
        if (c.batches[c.batch[id]].def.fuel) {
          this.fx.fire(c.x[id], Math.max(0.8, c.y[id]), c.z[id], 9, 1.1);
          this.explodeLater(rand(0.35, 0.9), c.x[id], Math.max(0.8, c.y[id]), c.z[id], 2.7, 120);
        }
      }
    }

    for (const b of this.bodies) {
      if (!b.live || !b.entity) continue;
      v1.copy(b.obj.position).sub(v2.set(x, y, z));
      const d = Math.max(0.5, v1.length() - Math.min(b.hx, b.hz));
      if (d > radius * 2.2) continue;
      const k = 1 - d / (radius * 2.2);
      if (b.size === Size.Cluster && k > 0.35) {
        this.fracture(b, 12);
        continue;
      }
      const dv = (14 * k * size) / (1 + b.mass * 0.05);
      v1.normalize();
      this.push(b, b.vx + v1.x * dv, b.vy + Math.abs(v1.y) * dv * 0.6 + dv * 0.5, b.vz + v1.z * dv, 3 * k);
    }
    if (Math.random() < 0.6) this.fx.fire(x, Math.max(y - 0.4, 0.3), z, rand(4, 8), 0.8 * size);
    this.onBlast?.(x, y, z, radius, power);
    this.shadowHold = 3;
  }

  private markDirty(b: Building, delay: number): void {
    if (!b.dirty) b.evalIn = delay;
    b.dirty = true;
    b.evalIn = Math.min(b.evalIn, delay);
  }

  /** Take a piece out of the standing structure and score it. */
  private claim(id: number): void {
    const c = this.city;
    if (c.status[id] !== Status.Intact) return;
    c.status[id] = Status.Moving;
    this.tonnes += c.mass[id];
    this.score += c.mass[id] * 100 + 10;
    this.stateDirty = true;
    const slab = this.slabBody.get(id);
    if (slab) {
      slab.dispose();
      this.slabBody.delete(id);
    }
    const bi = c.building[id];
    if (bi >= 0) {
      const b = c.buildings[bi];
      b.lost += c.mass[id];
      if (!b.down && b.lost > b.mass * 0.7) {
        b.down = true;
        // The last one gets the finale instead.
        if (!this.allDown) this.fx.flattened(b.ox + b.nx * 2, GROUND_Y + 7 + b.floors, b.oz + b.nz * 2);
        this.onDown?.(b.name);
        this.score += Math.round(b.mass) * 20;
      }
    }
  }

  private breakGlass(id: number, dx: number, dy: number, dz: number): void {
    const c = this.city;
    this.claim(id);
    c.status[id] = Status.Gone;
    c.hide(id);
    this.fx.shatterGlass(c.x[id], c.y[id], c.z[id], c.hx[id], c.hy[id], c.hz[id], dx, dy, dz);
    this.audio.play('glass', c.x[id], c.y[id], c.z[id], 0.5, 1, 0.045);
  }

  /** Replace a piece with rubble bodies, splinters and dust. */
  private pulverise(id: number, mats: ArrayLike<number>, offset: number, vx: number, vy: number, vz: number, lumps: number): void {
    const c = this.city;
    this.claim(id);
    c.status[id] = Status.Gone;
    c.hide(id);
    m1.fromArray(mats as number[], offset);
    m1.decompose(v1, qa, vs);
    const px = v1.x;
    const py = v1.y;
    const pz = v1.z;
    c.debrisColor(id, color);
    const speed = Math.hypot(vx, vy, vz) || 1;
    this.fx.burst(px, py, pz, c.hx[id] * 0.8, c.hy[id] * 0.8, c.hz[id] * 0.8, 12, color, vx / speed, vy / speed, vz / speed, speed);
    this.fx.dust(px, py, pz, 1.5, 3, 0.8);
    if (c.kind[id] === Kind.Decor) return;
    const n = Math.min(lumps, Math.max(0, MAX_BODIES - this.bodyCount));
    for (let i = 0; i < n; i++) {
      va.set(rand(-0.75, 0.75) * c.lx[id], rand(-0.75, 0.75) * c.ly[id], rand(-0.75, 0.75) * c.lz[id]).applyQuaternion(qa);
      const s = rand(0.45, 1.05);
      this.spawnRubble(
        px + va.x, Math.max(0.5, py + va.y), pz + va.z, s * rand(0.8, 1.5), s * rand(0.5, 0.9), s * rand(0.7, 1.2),
        vx * rand(0.4, 1) + rand(-1.5, 1.5), vy * rand(0.4, 1), vz * rand(0.4, 1) + rand(-1.5, 1.5),
      );
    }
  }

  // --------------------------------------------------------- rigid bodies

  private allocate(): Body {
    for (const b of this.bodies) if (!b.live) return b;
    const b: Body = {
      slot: this.bodies.length, live: false, entity: null, obj: new Object3D(), size: Size.Piece,
      pieces: [], locals: new Float32Array(0), hx: 0, hy: 0, hz: 0, mass: 0, building: -1, batch: -1, inst: -1,
      vx: 0, vy: 0, vz: 0, age: 0, rest: 0, hits: 0, hold: 0,
    };
    this.bodies.push(b);
    return b;
  }

  private activate(b: Body, density: number, damping = 0.04): void {
    b.live = true;
    b.age = b.rest = b.hits = 0;
    this.bodyCount++;
    const e = this.world.createTransformEntity(b.obj);
    e.addComponent(Chunk, { slot: b.slot });
    e.addComponent(PhysicsShape, {
      shape: PhysicsShapeType.Box,
      dimensions: [b.hx * 2, b.hy * 2, b.hz * 2],
      density,
      friction: 0.75,
      restitution: 0.05,
    });
    e.addComponent(PhysicsBody, { state: PhysicsState.Dynamic, linearDamping: damping, angularDamping: 0.25 });
    b.entity = e;
  }

  private push(b: Body, vx: number, vy: number, vz: number, spin: number): void {
    this.setVelocity(b, vx, vy, vz, rand(-spin, spin), rand(-spin, spin), rand(-spin, spin));
  }

  private setVelocity(b: Body, vx: number, vy: number, vz: number, wx: number, wy: number, wz: number): void {
    b.vx = vx;
    b.vy = vy;
    b.vz = vz;
    b.rest = 0;
    b.hold = 6;
    const e = b.entity!;
    if (e.hasComponent(PhysicsManipulation)) e.removeComponent(PhysicsManipulation);
    e.addComponent(PhysicsManipulation, { linearVelocity: [vx, vy, vz], angularVelocity: [wx, wy, wz] });
  }

  private spawnRubble(
    x: number, y: number, z: number, sx: number, sy: number, sz: number, vx: number, vy: number, vz: number,
  ): void {
    const which = this.rubbleNext & 1;
    const inst = (this.rubbleNext++ >> 1) % RUBBLE;
    const old = this.rubbleOwner[which][inst];
    if (old?.live) this.release(old, false);
    const b = this.allocate();
    b.obj = new Object3D();
    b.obj.name = 'rubble';
    b.obj.position.set(x, y, z);
    b.obj.quaternion.set(rand(-1, 1), rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
    b.size = Size.Rubble;
    b.pieces.length = 0;
    b.building = -1;
    b.hx = sx * 0.44;
    b.hy = sy * 0.42;
    b.hz = sz * 0.44;
    b.mass = sx * sy * sz * 2.3;
    b.batch = this.city.rubbleBatch(which);
    b.inst = inst;
    if (b.locals.length < 16) b.locals = new Float32Array(16);
    m1.makeScale(sx, sy, sz).toArray(b.locals, 0);
    this.rubbleOwner[which][inst] = b;
    const tone = rand(0.5, 0.92);
    this.city.setInstanceColor(b.batch, inst, color.r * tone, color.g * tone, color.b * tone);
    this.activate(b, 2.3);
    this.push(b, vx, vy, vz, 5);
  }

  /** Turn one or more pieces into a single rigid body around their bounds. */
  private spawnPieces(s: Spawn, mats: ArrayLike<number>): void {
    const c = this.city;
    const single = s.pieces.length === 1;
    const b = this.allocate();
    b.obj = new Object3D();
    b.obj.name = single ? 'piece' : 'cluster';
    b.pieces.length = 0;
    b.pieces.push(...s.pieces);
    b.size = s.size;
    b.building = c.building[s.pieces[0]];
    b.batch = b.inst = -1;
    b.mass = 0;
    if (single) {
      const id = s.pieces[0];
      m1.fromArray(mats as number[], id * 16);
      m1.decompose(v1, q1, vs);
      b.obj.position.copy(v1);
      b.obj.quaternion.copy(q1);
      const shrink = c.kind[id] === Kind.Prop ? 1 : 0.9;
      b.hx = Math.max(0.08, c.lx[id] * shrink);
      b.hy = Math.max(0.08, c.ly[id] * shrink);
      b.hz = Math.max(0.08, c.lz[id] * shrink);
      b.mass = c.mass[id];
    } else {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (const id of s.pieces) {
        b.mass += c.mass[id];
        if (c.kind[id] === Kind.Sign) continue;
        x0 = Math.min(x0, c.x[id] - c.hx[id]);
        y0 = Math.min(y0, c.y[id] - c.hy[id]);
        z0 = Math.min(z0, c.z[id] - c.hz[id]);
        x1 = Math.max(x1, c.x[id] + c.hx[id]);
        y1 = Math.max(y1, c.y[id] + c.hy[id]);
        z1 = Math.max(z1, c.z[id] + c.hz[id]);
      }
      b.obj.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      b.obj.quaternion.identity();
      // Leave a gap so neighbours in the same storey do not start interlocked.
      b.hx = Math.max(0.1, (x1 - x0) / 2 - 0.35);
      b.hy = Math.max(0.1, (y1 - y0) / 2 - 0.2);
      b.hz = Math.max(0.1, (z1 - z0) / 2 - 0.35);
    }
    if (b.locals.length < b.pieces.length * 16) b.locals = new Float32Array(b.pieces.length * 16);
    inv.compose(b.obj.position, b.obj.quaternion, vs.set(1, 1, 1)).invert();
    for (let i = 0; i < b.pieces.length; i++) {
      const id = b.pieces[i];
      m1.fromArray(mats as number[], id * 16);
      m2.multiplyMatrices(inv, m1).toArray(b.locals, i * 16);
    }
    const volume = 8 * b.hx * b.hy * b.hz;
    this.activate(b, Math.min(4, Math.max(0.2, b.mass / volume)), single ? 0.14 : 0.03);
    this.setVelocity(b, s.vel[0], s.vel[1], s.vel[2], s.spin[0], s.spin[1], s.spin[2]);
  }

  /** Stop simulating a body. Its last pose stays on screen unless hidden. */
  private release(b: Body, hide: boolean): void {
    if (!b.live) return;
    b.live = false;
    this.bodyCount--;
    b.entity?.dispose();
    b.entity = null;
    if (b.inst >= 0) {
      const which = b.batch === this.city.rubbleBatch(0) ? 0 : 1;
      this.rubbleOwner[which][b.inst] = null;
      if (hide) this.city.hideInstance(b.batch, b.inst);
    } else if (hide) {
      for (const id of b.pieces) {
        this.city.status[id] = Status.Gone;
        this.city.hide(id);
      }
    }
  }

  /** Break a body up after a hard landing. */
  private fracture(b: Body, impact: number): void {
    const c = this.city;
    m1.compose(b.obj.position, b.obj.quaternion, vs.set(1, 1, 1));
    const ids = b.pieces.slice();
    const locals = b.locals.slice(0, ids.length * 16);
    const { vx, vy, vz, size } = b;
    this.release(b, false);
    if (size === Size.Cluster) {
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        m3.multiplyMatrices(m1, m2.fromArray(locals, i * 16));
        const kind = c.kind[id];
        const px = m3.elements[12];
        const py = m3.elements[13];
        const pz = m3.elements[14];
        if (kind === Kind.Glass) {
          c.status[id] = Status.Gone;
          c.hide(id);
          this.fx.shatterGlass(px, py, pz, c.hx[id], c.hy[id], c.hz[id], 0, 1, 0);
          this.audio.play('glass', px, py, pz, 0.35, 0.95, 0.06);
          continue;
        }
        m3.toArray(scratch, 0);
        const crush = kind === Kind.Decor || this.bodyCount >= MAX_BODIES || Math.random() < 0.2 + impact * 0.012;
        if (crush) {
          this.pulverise(id, scratch, 0, vx * 0.4 + rand(-2, 2), Math.abs(vy) * 0.2, vz * 0.4 + rand(-2, 2), kind === Kind.Slab ? 3 : 2);
          continue;
        }
        m3.toArray(whole, id * 16);
        c.scorch(id, rand(0.55, 0.85));
        // Pieces burst slightly outwards from the cluster's centre.
        this.spawnPieces({
          pieces: [id],
          size: Size.Piece,
          vel: [vx * 0.4 + (px - b.obj.position.x) * 0.25, vy * 0.25 + rand(0, 1), vz * 0.4 + (pz - b.obj.position.z) * 0.25],
          spin: [rand(-0.8, 0.8), rand(-0.4, 0.4), rand(-0.8, 0.8)],
        }, whole);
      }
    } else if (ids.length === 1) {
      m3.multiplyMatrices(m1, m2.fromArray(locals, 0)).toArray(scratch, 0);
      this.pulverise(ids[0], scratch, 0, vx * 0.5, Math.abs(vy) * 0.25 + 1, vz * 0.5, 3);
    }
  }

  private addSlabColliders(): void {
    const c = this.city;
    for (let id = 0; id < c.count; id++) {
      if (c.kind[id] !== Kind.Slab || this.slabBody.has(id)) continue;
      const o = new Object3D();
      o.name = 'slab-collider';
      o.position.set(c.x[id], c.y[id], c.z[id]);
      const e = this.world.createTransformEntity(o);
      e.addComponent(PhysicsShape, {
        shape: PhysicsShapeType.Box, dimensions: [c.hx[id] * 2, 0.3, c.hz[id] * 2], friction: 0.8,
      });
      e.addComponent(PhysicsBody, { state: PhysicsState.Static });
      this.slabBody.set(id, e);
    }
  }

  // ------------------------------------------------------------- structure

  private evaluate(b: Building): void {
    const c = this.city;
    this.loose.length = 0;
    findUnsupported(c, b, this.loose);
    if (this.loose.length > 0) {
      // Centre of what still stands decides which way the loose part topples.
      let sx = 0, sz = 0, n = 0;
      for (const id of b.pieces) {
        if (c.kind[id] === Kind.Column && c.status[id] === Status.Intact && !this.loose.includes(id)) {
          sx += c.x[id];
          sz += c.z[id];
          n++;
        }
      }
      const groups = new Map<number, number[]>();
      for (const id of this.loose) {
        const kind = c.kind[id];
        const floor = kind === Kind.Slab || kind === Kind.Roof ? c.floor[id] - 1 : c.floor[id];
        const key = clusterKey(b, floor, c.x[id], c.z[id]);
        const g = groups.get(key);
        if (g) g.push(id);
        else groups.set(key, [id]);
      }
      for (const [key, pieces] of groups) {
        for (const id of pieces) this.claim(id);
        const first = pieces[0];
        let ax = c.x[first] - (n ? sx / n : b.ox + b.nx * 2);
        let az = c.z[first] - (n ? sz / n : b.oz + b.nz * 2);
        const len = Math.hypot(ax, az) || 1;
        ax /= len;
        az /= len;
        const height = key >> 2;
        const tip = n > 0 ? 0.16 : 0.05;
        this.spawns.push({
          pieces,
          size: pieces.length > 1 ? Size.Cluster : Size.Piece,
          vel: [ax * tip * height * 0.6, -0.4, az * tip * height * 0.6],
          spin: [az * tip, rand(-0.04, 0.04), -ax * tip],
        });
      }
      const f0 = c.floor[this.loose[0]];
      const cx = b.ox + b.nx * 2;
      const cz = b.oz + b.nz * 2;
      if (this.loose.length > 25) {
        const y = GROUND_Y + f0 * STOREY;
        this.audio.play('rumble', cx, y, cz, 1.6, 0.95, 0.5);
        this.audio.play('creak', cx, y, cz, 1.1, 0.7, 0.4);
        this.fx.dust(cx, y + 1, cz, 4, 12, b.nx * 2.2);
      }
    }
    solveLoads(c, b);
  }

  private stepStructure(dt: number): void {
    const c = this.city;
    let evaluated = false;
    let over = 0;
    for (const b of c.buildings) {
      if (b.dirty) {
        b.evalIn -= dt;
        if (b.evalIn <= 0 && !evaluated) {
          b.dirty = false;
          evaluated = true;
          this.evaluate(b);
        }
      }
      over += b.overloaded;
      if (b.overloaded === 0) continue;
      for (let i = 0; i < b.col.length; i++) {
        const id = b.col[i];
        if (id < 0 || c.status[id] !== Status.Intact) continue;
        const ratio = b.load[i] / effectiveCapacity(c, b, i);
        if (ratio <= 1) {
          b.strain[i] = Math.max(0, b.strain[i] - dt * 0.2);
          continue;
        }
        b.strain[i] += Math.min(3.2, (ratio - 1) * 2.6 + 0.25) * dt;
        // Audible and visible warning before a column lets go.
        if (Math.random() < dt * 2.2) {
          this.audio.play('creak', c.x[id], c.y[id], c.z[id], 0.8, 1.1, 0.35);
          this.fx.dust(c.x[id], c.y[id] + 1.2, c.z[id], 0.6, 1, 0.3);
        }
        if (b.strain[i] >= 1) {
          this.audio.play('crack', c.x[id], c.y[id], c.z[id], 1.4, 0.7);
          this.fx.krak(c.x[id], c.y[id], c.z[id]);
          this.pulverise(id, c.home, id * 16, rand(-2, 2), 1, rand(-2, 2), 2);
          this.markDirty(b, 0.05);
        }
      }
    }
    if (this.frame % 20 === 0) this.setState('overloadedColumns', over);
  }

  /** Falling mass smashes whatever standing structure it sweeps through. */
  private sweep(b: Body): void {
    const c = this.city;
    const speed = Math.hypot(b.vx, b.vy, b.vz);
    m1.makeRotationFromQuaternion(b.obj.quaternion);
    const e = m1.elements;
    const ex = Math.abs(e[0]) * b.hx + Math.abs(e[4]) * b.hy + Math.abs(e[8]) * b.hz;
    const ey = Math.abs(e[1]) * b.hx + Math.abs(e[5]) * b.hy + Math.abs(e[9]) * b.hz;
    const ez = Math.abs(e[2]) * b.hx + Math.abs(e[6]) * b.hy + Math.abs(e[10]) * b.hz;
    const p = b.obj.position;
    for (let id = 0; id < c.count; id++) {
      if (c.status[id] !== Status.Intact) continue;
      const ox = ex + c.hx[id] - Math.abs(c.x[id] - p.x);
      if (ox < 0.15) continue;
      const oz = ez + c.hz[id] - Math.abs(c.z[id] - p.z);
      if (oz < 0.15) continue;
      const oy = ey + c.hy[id] - Math.abs(c.y[id] - p.y);
      const kind = c.kind[id];
      // Slabs have real colliders, so contact there is a thin overlap.
      if (oy < (kind === Kind.Slab ? -0.12 : 0.25)) continue;
      if (kind === Kind.Glass) {
        this.breakGlass(id, b.vx * 0.2, 0, b.vz * 0.2);
        continue;
      }
      const energy = b.mass * speed * (kind === Kind.Slab ? 0.16 : 0.9) * this.pace;
      c.hp[id] -= energy;
      const bi = c.building[id];
      if (bi >= 0) this.markDirty(c.buildings[bi], 0.06);
      if (c.hp[id] > 0) continue;
      this.pulverise(id, c.home, id * 16, b.vx * 0.5 + rand(-1, 1), b.vy * 0.2, b.vz * 0.5 + rand(-1, 1), 2);
    }
  }

  private stepBodies(dt: number): void {
    const c = this.city;
    let moving = false;
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      if (!b.live || !b.entity) continue;
      b.age += dt;
      const vel = b.entity.getVectorView(PhysicsBody, '_linearVelocity');
      const speed = Math.hypot(vel[0], vel[1], vel[2]);
      // The physics worker reports velocities a few frames after a push.
      if (b.hold > 0) {
        b.hold -= this.pace;
      } else {
        const jolt = Math.hypot(vel[0] - b.vx, vel[1] - b.vy, vel[2] - b.vz);
        const fallen = Math.hypot(b.vx, b.vy, b.vz);
        const p = b.obj.position;
        if (b.size === Size.Cluster) {
          if (fallen > 1.5 && (this.frame + i) % 2 === 0) this.sweep(b);
          if (jolt > 2.6 || (b.age > 0.6 && speed < 0.6)) {
            this.fx.dust(p.x, Math.max(0.6, p.y - b.hy), p.z, 3.4, 9, b.hx);
            this.audio.play('boom', p.x, p.y, p.z, 0.75, 0.62, 0.1);
            this.fx.crash(p.x, p.y, p.z);
            this.audio.play('rumble', p.x, p.y, p.z, 1.3, 1, 0.45);
            this.fracture(b, jolt);
            moving = true;
            continue;
          }
        } else if (jolt > 3.2) {
          if (b.size === Size.Piece && b.mass > 1.6) {
            this.fx.dust(p.x, Math.max(0.3, p.y - b.hy), p.z, 1.7, 3, 0.9);
            this.audio.play('crack', p.x, p.y, p.z, 0.8, 0.75, 0.05);
            if (b.building >= 0 && jolt > 5.5 && Math.random() < 0.5) {
              this.fracture(b, jolt);
              moving = true;
              continue;
            }
          } else if (b.hits++ < 2) {
            this.fx.dust(p.x, Math.max(0.2, p.y), p.z, 0.7, 1, 0.2);
            this.audio.play('crack', p.x, p.y, p.z, 0.3, 1.3, 0.07);
          }
        }
        b.vx = vel[0];
        b.vy = vel[1];
        b.vz = vel[2];
        const cap = b.size === Size.Rubble ? 26 : 17;
        if (speed > cap) {
          // Overlapping boxes can be flung apart by the solver; rein that in.
          const k = (cap * 0.8) / speed;
          this.setVelocity(b, b.vx * k, b.vy * k, b.vz * k, 0, 0, 0);
        }
      }
      if (b.obj.position.y < -4 || b.obj.position.y > 200) {
        this.release(b, true);
        continue;
      }
      if (speed < 0.12 && b.age > 0.5) b.rest += dt;
      else b.rest = 0;
      if (b.rest < 0.4) {
        moving = true;
        m1.compose(b.obj.position, b.obj.quaternion, vs.set(1, 1, 1));
        if (b.inst >= 0) {
          m3.multiplyMatrices(m1, m2.fromArray(b.locals, 0));
          c.setInstance(b.batch, b.inst, m3.elements, 0);
        } else {
          for (let k = 0; k < b.pieces.length; k++) {
            m3.multiplyMatrices(m1, m2.fromArray(b.locals, k * 16));
            c.setMatrix(b.pieces[k], m3.elements, 0);
          }
        }
      } else if (b.rest > 6 || (b.rest > 0.8 && this.bodyCount > MAX_BODIES * 0.7)) {
        // Settled rubble stays visible but leaves the simulation.
        this.release(b, false);
      }
    }
    if (moving) this.shadowHold = 3;
  }

  // --------------------------------------------------------------- rebuild

  get rebuilding(): boolean {
    return this.rebuildT >= 0;
  }

  /** Fly every displaced piece back to where it was built. */
  rebuild(): void {
    if (this.rebuildT >= 0) return;
    const c = this.city;
    this.spawns.length = 0;
    this.blasts.length = 0;
    for (const b of this.bodies) this.release(b, b.inst >= 0);
    c.clearRubble();
    this.fx.clear();
    this.rebuildFrom ??= new Float32Array(c.count * 16);
    this.rebuildIds.length = 0;
    for (let id = 0; id < c.count; id++) {
      if (c.status[id] === Status.Intact) continue;
      this.rebuildIds.push(id);
      const arr = c.batches[c.batch[id]].mesh.instanceMatrix.array;
      const o = c.inst[id] * 16;
      if (c.status[id] === Status.Gone || arr[o + 15] === 0) {
        // Nothing left of it: grow out of the ground below.
        m1.fromArray(c.home, id * 16);
        m1.elements[12] += rand(-3, 3);
        m1.elements[13] = 0.2;
        m1.elements[14] += rand(-3, 3);
        m1.scale(vs.set(0.05, 0.05, 0.05)).toArray(this.rebuildFrom, id * 16);
      } else {
        for (let k = 0; k < 16; k++) this.rebuildFrom[id * 16 + k] = arr[o + k];
      }
    }
    this.rebuildT = 0;
    this.audio.play('rumble', 0, 4, 0, 1, 1.5);
    this.onRebuild?.();
  }

  private stepRebuild(dt: number): void {
    const c = this.city;
    this.rebuildT += dt / REBUILD_SECONDS;
    this.shadowHold = 3;
    const done = this.rebuildT >= 1;
    for (const id of this.rebuildIds) {
      if (done) {
        c.setMatrix(id, c.home, id * 16);
        continue;
      }
      // Lower floors land first.
      const delay = Math.min(0.55, c.y[id] * 0.02);
      const t = Math.min(1, Math.max(0, (this.rebuildT - delay) / (1 - delay)));
      const s = t * t * (3 - 2 * t);
      m1.fromArray(this.rebuildFrom!, id * 16).decompose(v1, qa, vs);
      m2.fromArray(c.home, id * 16).decompose(v2, qb, va);
      v1.lerp(v2, s);
      v1.y += Math.sin(s * Math.PI) * 2.5;
      m3.compose(v1, qa.slerp(qb, s), vs.lerp(va, s));
      c.setMatrix(id, m3.elements, 0);
    }
    if (!done) return;
    this.rebuildT = -1;
    for (let id = 0; id < c.count; id++) {
      c.status[id] = Status.Intact;
      c.hp[id] = c.hp0[id];
    }
    c.resetTints();
    for (const b of c.buildings) {
      b.lost = 0;
      b.down = b.dirty = false;
      b.strain.fill(0);
      solveLoads(c, b);
    }
    this.addSlabColliders();
    this.score = this.tonnes = 0;
    this.stateDirty = true;
  }

  // ----------------------------------------------------------------- frame

  private setState(field: 'overloadedColumns' | 'activeBodies' | 'score' | 'tonnes' | 'buildingsDown', value: number): void {
    for (const e of this.queries.game.entities) e.setValue(GameState, field, value);
  }

  update(delta: number): void {
    const dt = Math.min(delta, 0.05) * this.pace;
    this.clock += dt;
    this.frame++;
    if (this.rebuildT >= 0) {
      this.stepRebuild(dt);
    } else {
      for (let i = this.blasts.length - 1; i >= 0; i--) {
        const b = this.blasts[i];
        if (b.at > this.clock) continue;
        this.blasts.splice(i, 1);
        this.explode(b.x, b.y, b.z, b.r, b.p);
      }
      this.stepStructure(dt);
      for (let n = 0; n < SPAWNS_PER_FRAME && this.spawns.length > 0; n++) {
        this.spawnPieces(this.spawns.shift()!, this.city.home);
      }
      this.stepBodies(dt);
    }
    this.fx.update(dt);
    this.city.flush();
    if (this.shadowHold > 0 && this.frame % (IS_HEADSET ? 3 : 2) === 0) {
      this.shadowHold--;
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (this.frame % 10 === 0) this.setState('activeBodies', this.bodyCount);
    if (this.stateDirty) {
      this.stateDirty = false;
      this.setState('score', Math.round(this.score));
      this.setState('tonnes', this.tonnes);
      this.setState('buildingsDown', this.city.buildings.filter((b) => b.down).length);
    }
  }
}

const scratch = new Float32Array(16);
const whole = new Float32Array(2400 * 16);

export function groundAt(x: number, z: number): number {
  return Math.abs(x) < ROAD || Math.abs(z) < ROAD ? 0 : GROUND_Y;
}

let hitT = 0;

/** Ray against a centred box. Returns the entry axis or -1; distance in `hitT`. */
function slabTest(
  ox: number, oy: number, oz: number, dx: number, dy: number, dz: number,
  hx: number, hy: number, hz: number, max: number,
): number {
  let near = 0;
  let far = max;
  let axis = 0;
  for (let i = 0; i < 3; i++) {
    const o = i === 0 ? ox : i === 1 ? oy : oz;
    const d = i === 0 ? dx : i === 1 ? dy : dz;
    const h = i === 0 ? hx : i === 1 ? hy : hz;
    if (Math.abs(d) < 1e-7) {
      if (Math.abs(o) > h) return -1;
      continue;
    }
    const s = 1 / d;
    let a = (-h - o) * s;
    let b = (h - o) * s;
    if (a > b) {
      const t = a;
      a = b;
      b = t;
    }
    if (a > near) {
      near = a;
      axis = i;
    }
    if (b < far) far = b;
    if (near > far) return -1;
  }
  hitT = near;
  return axis;
}

function setNormal(out: Hit, axis: number, dx: number, dy: number, dz: number): void {
  out.nx = axis === 0 ? -Math.sign(dx) : 0;
  out.ny = axis === 1 ? -Math.sign(dy) : 0;
  out.nz = axis === 2 ? -Math.sign(dz) : 0;
}

export function makeHit(): Hit {
  return { distance: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, piece: -1, body: -1, tower: -1 };
}

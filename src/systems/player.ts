import {
  BackSide,
  createSystem,
  CylinderGeometry,
  InputComponent,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  VisibilityState,
} from '@iwsdk/core';
import { Kind, Status } from '../city/city.js';
import { EDGE, SKYLINE } from '../city/scenery.js';
import { DestructionSystem, groundAt, type Hit, makeHit } from './destruction.js';

const RADIUS = 0.32;
const STEP = 0.5;
const WALK = 4.2;
const RUN = 7.5;
const GRAVITY = 14;
const ROPE = 95;
/** Rope pull in m/s^2, and the fastest you can travel on it. */
const REEL_FORCE = 55;
const TOP_SPEED = 28;
/** You swing at reduced weight: long arcs without scraping the street. */
const SWING_GRAVITY = 7;
const SNAP = Math.PI / 6;
const FLAT_EYE = 1.68;

const headPos = new Vector3();
const fwd = new Vector3();
const right = new Vector3();
const aim = new Vector3();
const aimFrom = new Vector3();
const tmp = new Vector3();
const quat = new Quaternion();
const UP = new Vector3(0, 1, 0);
const FORWARD = new Vector3(0, 0, -1);

/** On wide screens the hands move outwards, away from the crosshair. */
export function flatSpread(camera: { aspect?: number }): number {
  return Math.min(1.5, Math.max(1, (camera.aspect ?? 1) * 0.95));
}

/**
 * Movement for both headset and desktop. A custom controller is used instead
 * of the built-in locomotion because the floor can vanish: it collides with
 * the live piece list, so you can stand on a roof and ride it down.
 */
export class PlayerSystem extends createSystem({}) {
  readonly keys = new Set<string>();
  readonly mouse = { fire: false, firePressed: false, grapple: false };
  immersive = false;
  /** Desktop play is active: the mouse steers and fires. */
  locked = false;
  /** Set when the browser refused to capture the mouse; the screen edges turn you instead. */
  private uncaptured = false;
  private edgeX = 0;
  private city!: DestructionSystem;
  private readonly vel = new Vector3();
  private grounded = true;
  private yaw = Math.PI / 4;
  private pitch = 0.12;
  private snapReady = true;
  private readonly hit: Hit = makeHit();
  roped = false;
  /** Claw that flies out on the cable; the weapon system supplies the model. */
  hook: Object3D | null = null;
  /** 0 to 1 while the hook is in flight. */
  private cast = 0;
  private readonly anchor = new Vector3();
  private anchorPiece = -1;
  /** Where the rope pulls to: the anchor, or standing room above it on a roof edge. */
  private readonly goal = new Vector3();
  private ledge = false;
  private readonly probe = new Vector3();
  private rope!: Mesh;
  private vignette!: Mesh;
  private readonly shade = { value: 0 };
  private shake = 0;
  private comfort = 0;

  init(): void {
    this.city = this.world.getSystem(DestructionSystem)!;
    this.city.onBlast = (x, y, z, radius, power) => this.onBlast(x, y, z, radius, power);
    this.respawn();

    this.rope = new Mesh(
      new CylinderGeometry(0.011, 0.011, 1, 8, 1, true).translate(0, 0.5, 0).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: 0xffe14d, toneMapped: false }),
    );
    const edge = new Mesh(this.rope.geometry, this.city.outline);
    edge.frustumCulled = false;
    this.rope.add(edge);
    this.rope.name = 'grapple-rope';
    this.rope.visible = false;
    this.rope.frustumCulled = false;
    this.world.createTransformEntity(this.rope, { persistent: true });

    // Darkens the edge of view during fast travel to reduce motion sickness.
    // Worked out per pixel from the angle off each eye's own centre line. A
    // real ring in front of the face shows its facets, and shows them in a
    // different place to each eye.
    this.vignette = new Mesh(new SphereGeometry(1, 24, 16), new ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, side: BackSide,
      uniforms: { uAmount: this.shade },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uAmount;
        varying vec3 vDir;
        void main() {
          float off = acos(clamp(-normalize(vDir).z, -1.0, 1.0));
          float a = smoothstep(0.56, 1.02, off) * uAmount;
          // Fine noise hides the banding a smooth dark gradient would show.
          a += (fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) - 0.5) / 128.0 * step(0.004, a);
          gl_FragColor = vec4(0.03, 0.015, 0.06, a);
        }`,
    }));
    this.vignette.name = 'comfort-vignette';
    this.vignette.frustumCulled = false;
    this.vignette.renderOrder = 100;
    this.vignette.visible = false;
    this.player.head.add(this.vignette);

    // Three.js asks headsets to draw the edge of view at low resolution. Ink
    // lines and dots are sized in screen pixels, so they jump where that starts.
    this.renderer.xr.setFoveation(0);

    this.bindDesktop();
    this.cleanupFuncs.push(this.visibilityState.subscribe((v) => {
      const now = v !== VisibilityState.NonImmersive;
      if (now === this.immersive) return;
      this.immersive = now;
      this.roped = false;
      document.body.classList.toggle('immersive', now);
      if (now) {
        this.player.rotation.set(0, this.yaw, 0);
        document.exitPointerLock?.();
      }
    }));
  }

  respawn(): void {
    this.player.position.set(8.6, 0.15, 8.6);
    this.vel.set(0, 0, 0);
  }

  private bindDesktop(): void {
    const canvas = this.renderer.domElement;
    const on = <K extends keyof DocumentEventMap>(type: K, fn: (e: DocumentEventMap[K]) => void) => {
      document.addEventListener(type, fn);
      this.cleanupFuncs.push(() => document.removeEventListener(type, fn));
    };
    on('keydown', (e) => {
      if (this.locked && e.code === 'Space') e.preventDefault();
      if (this.uncaptured && e.code === 'Escape') this.setPlaying(false);
      this.keys.add(e.code);
    });
    on('keyup', (e) => this.keys.delete(e.code));
    on('mousemove', (e) => {
      if (!this.locked) return;
      const across = (e.clientX / window.innerWidth) * 2 - 1;
      this.edgeX = this.uncaptured && Math.abs(across) > 0.8 ? Math.sign(across) * (Math.abs(across) - 0.8) * 5 : 0;
      this.yaw -= e.movementX * 0.0022;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - e.movementY * 0.0022));
    });
    on('mousedown', (e) => {
      if (!this.locked) return;
      if (e.button === 0) this.mouse.fire = this.mouse.firePressed = true;
      if (e.button === 2) this.mouse.grapple = true;
    });
    on('mouseup', (e) => {
      if (e.button === 0) this.mouse.fire = false;
      if (e.button === 2) this.mouse.grapple = false;
    });
    on('contextmenu', (e) => e.preventDefault());
    on('pointerlockchange', () => this.setPlaying(document.pointerLockElement === canvas));
  }

  /** Start desktop play, with the mouse captured where the browser allows it. */
  async startDesktop(): Promise<void> {
    try {
      await this.renderer.domElement.requestPointerLock();
    } catch {
      this.uncaptured = true;
      this.setPlaying(true);
    }
  }

  private setPlaying(on: boolean): void {
    this.locked = on;
    document.body.classList.toggle('playing', on);
    // Otherwise Space would press the focused menu button again.
    if (on) (document.activeElement as HTMLElement | null)?.blur();
    else {
      this.uncaptured = false;
      this.edgeX = 0;
      this.keys.clear();
      this.mouse.fire = this.mouse.grapple = false;
    }
  }

  /** False while the title page is up. */
  get playing(): boolean {
    return this.immersive || this.locked;
  }

  /** Standing on something, not swinging or falling. */
  get settled(): boolean {
    return this.grounded && !this.roped;
  }

  /** Where the viewer really is, in either mode. */
  get viewer(): Object3D {
    return this.immersive ? this.player.head : this.camera;
  }

  private onBlast(x: number, y: number, z: number, radius: number, power: number): void {
    headPos.setFromMatrixPosition(this.viewer.matrixWorld);
    tmp.set(headPos.x - x, headPos.y - 0.9 - y, headPos.z - z);
    const d = tmp.length();
    const near = Math.max(0, 1 - d / 45);
    this.shake = Math.min(1, this.shake + near * near * 0.9);
    if (this.immersive) {
      this.pulse('left', near, 60 + near * 140);
      this.pulse('right', near, 60 + near * 140);
    }
    // Rocket jump.
    const reach = radius + 1.2;
    if (d < reach) {
      const k = (1 - d / reach) * (power / 190);
      tmp.normalize();
      this.vel.x += tmp.x * 9 * k;
      this.vel.z += tmp.z * 9 * k;
      this.vel.y = Math.max(this.vel.y, 5 + 9 * k);
      this.grounded = false;
    }
  }

  pulse(hand: 'left' | 'right', strength: number, ms: number): void {
    const pad = this.input.xr.gamepads[hand]?.gamepad as
      (Gamepad & { hapticActuators?: { pulse?: (v: number, ms: number) => void }[] }) | undefined;
    pad?.hapticActuators?.[0]?.pulse?.(Math.min(1, strength), ms);
  }

  update(delta: number): void {
    const dt = Math.min(delta, 0.05);
    const viewer = this.viewer;
    if (!this.immersive) {
      this.shake = Math.max(0, this.shake - dt * 1.8);
      const s = this.shake * this.shake * 0.05;
      if (this.edgeX !== 0) this.yaw -= this.edgeX * 2 * dt;
      this.player.rotation.set(0, this.yaw, 0);
      this.camera.position.set(0, FLAT_EYE, 0);
      this.camera.rotation.set(
        this.pitch + (Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s, 'YXZ',
      );
    }
    this.player.updateMatrixWorld(true);
    headPos.setFromMatrixPosition(viewer.matrixWorld);
    this.city.audio.setListener(viewer);
    this.city.fx.eye.copy(headPos);

    // --- intent
    let mx = 0;
    let mz = 0;
    let run = false;
    let jump = false;
    let grapple = false;
    if (this.immersive) {
      const left = this.input.xr.gamepads.left;
      const rightPad = this.input.xr.gamepads.right;
      const move = left?.getAxesValues(InputComponent.Thumbstick);
      const turn = rightPad?.getAxesValues(InputComponent.Thumbstick);
      if (move) {
        mx = Math.abs(move.x) > 0.12 ? move.x : 0;
        mz = Math.abs(move.y) > 0.12 ? move.y : 0;
        run = Math.hypot(mx, mz) > 0.92;
      }
      if (turn) {
        if (Math.abs(turn.x) < 0.4) this.snapReady = true;
        else if (Math.abs(turn.x) > 0.7 && this.snapReady) {
          this.snapReady = false;
          this.snapTurn(turn.x > 0 ? -SNAP : SNAP);
        }
      }
      jump = !!rightPad?.getButtonDown(InputComponent.A_Button);
      grapple = !!left?.getSelecting();
      this.player.raySpaces.left.getWorldPosition(aimFrom);
      this.player.raySpaces.left.getWorldQuaternion(quat);
      aim.copy(FORWARD).applyQuaternion(quat);
    } else {
      const k = this.keys;
      mx = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
      mz = (k.has('KeyS') ? 1 : 0) - (k.has('KeyW') ? 1 : 0);
      run = k.has('ShiftLeft');
      jump = k.has('Space');
      grapple = this.mouse.grapple || k.has('KeyQ');
      this.camera.getWorldQuaternion(quat);
      aim.copy(FORWARD).applyQuaternion(quat);
      aimFrom.copy(headPos).addScaledVector(aim, 0.3);
      tmp.set(-0.3, -0.35, -0.2).applyQuaternion(quat);
    }

    viewer.getWorldQuaternion(quat);
    fwd.copy(FORWARD).applyQuaternion(quat);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
    fwd.normalize();
    right.crossVectors(fwd, UP);

    // --- grapple
    if (grapple && !this.roped && this.findHook()) {
      this.roped = true;
      this.cast = 0;
      this.anchor.set(this.hit.x, this.hit.y, this.hit.z);
      this.anchorPiece = this.hit.piece;
      this.findLedge();
      // Off your feet at once, or the rope drags you along the road.
      if (this.grounded) this.vel.y = Math.max(this.vel.y, 5);
      this.city.audio.play('zip', headPos.x, headPos.y, headPos.z, 0.9);
      this.pulse('left', 0.7, 50);
    }
    if (this.roped && (!grapple || (this.anchorPiece >= 0 && this.city.city.status[this.anchorPiece] !== Status.Intact))) {
      // Rope lets go when you do, or when what it held onto breaks away.
      this.roped = false;
      // Let go on the way up and the swing throws you onwards.
      if (this.vel.y > 1 && this.vel.lengthSq() > 64) this.vel.y += 3.5;
    }

    const feet = this.player.position.y;
    const speed = run ? RUN : WALK;
    const wishX = (right.x * mx - fwd.x * mz) * speed;
    const wishZ = (right.z * mx - fwd.z * mz) * speed;

    if (this.roped) {
      tmp.copy(this.goal);
      if (this.ledge) tmp.y += headPos.y - feet + 0.3;
      tmp.sub(headPos);
      const dist = tmp.length();
      let weight = SWING_GRAVITY;
      if (dist > 1.1) {
        tmp.divideScalar(dist);
        const inward = this.vel.dot(tmp);
        // A level rope hauls you in fast; one overhead lets you swing underneath it.
        const lift = Math.max(0, tmp.y);
        // The faster you already cross the rope, the less it reels: a haul turns into a swing.
        const across = Math.sqrt(Math.max(0, this.vel.lengthSq() - inward * inward));
        const ease = this.ledge ? 1 : 1 - 0.75 * Math.min(1, across / 13);
        const want = Math.min((18 - 9 * lift * lift) * ease, 3 + dist * 1.6);
        const close = dist < (this.ledge ? 12 : 4);
        let change = Math.min(want - inward, REEL_FORCE * dt);
        if (change < 0) change = close ? Math.max(change, -REEL_FORCE * dt) : 0;
        if (close) {
          // Line up for the landing: lose the sideways swing, keep the approach.
          const keep = Math.exp(-5 * dt);
          this.vel.multiplyScalar(keep).addScaledVector(tmp, inward * (1 - keep));
          weight = 0;
        }
        this.vel.addScaledVector(tmp, change);
      } else {
        this.vel.multiplyScalar(Math.exp(-8 * dt));
        weight = 0;
      }
      const v = this.vel.length();
      if (v > TOP_SPEED) this.vel.multiplyScalar(TOP_SPEED / v);
      this.vel.y -= weight * dt;
      this.grounded = false;
    }
    if (this.grounded) {
      const k = 1 - Math.exp(-14 * dt);
      this.vel.x += (wishX - this.vel.x) * k;
      this.vel.z += (wishZ - this.vel.z) * k;
      if (jump) {
        this.vel.y = 5.6;
        this.grounded = false;
      }
    } else {
      if (!this.roped) this.vel.y -= GRAVITY * dt;
      const wish = Math.hypot(wishX, wishZ);
      if (wish > 0) {
        // Steer in the air without ever braking: holding the stick must not eat your swing.
        const ux = wishX / wish;
        const uz = wishZ / wish;
        const add = Math.min(wish - (this.vel.x * ux + this.vel.z * uz), 0);
        const push = add < 0 ? 5 * dt * (this.roped ? 1 : 0.5) : 16 * dt;
        this.vel.x += ux * push;
        this.vel.z += uz * push;
      }
    }

    // --- integrate and collide
    const p = this.player.position;
    let bx = headPos.x + this.vel.x * dt;
    let bz = headPos.z + this.vel.z * dt;
    let y = feet + this.vel.y * dt;
    const tall = Math.max(1.1, headPos.y - feet);
    const c = this.city.city;
    const climb = this.grounded ? STEP : 1.0;
    let floor = groundAt(bx, bz);
    for (let id = 0; id < c.count; id++) {
      if (c.status[id] !== Status.Intact) continue;
      const kind = c.kind[id];
      if (kind === Kind.Glass || kind === Kind.Decor) continue;
      const dx = bx - c.x[id];
      const dz = bz - c.z[id];
      const ox = c.hx[id] + RADIUS - Math.abs(dx);
      if (ox <= 0) continue;
      const oz = c.hz[id] + RADIUS - Math.abs(dz);
      if (oz <= 0) continue;
      const top = c.y[id] + c.hy[id];
      const bottom = c.y[id] - c.hy[id];
      if (top <= feet + climb) {
        if (top > floor && this.vel.y < 4) floor = top;
        continue;
      }
      if (bottom >= y + tall) continue;
      if (kind === Kind.Slab) {
        // Bumped the ceiling.
        if (this.vel.y > 0 && feet + tall <= bottom + 0.3) {
          this.vel.y = 0;
          y = Math.min(y, bottom - tall);
        }
        continue;
      }
      if (kind === Kind.Wall && this.canStepThrough(id, dx, dz, feet)) continue;
      if (ox < oz) {
        bx += Math.sign(dx) * ox;
        if (this.vel.x * dx < 0) this.vel.x = 0;
      } else {
        bz += Math.sign(dz) * oz;
        if (this.vel.z * dz < 0) this.vel.z = 0;
      }
    }
    // The outer city: same rules, but nothing there ever breaks.
    if (Math.max(Math.abs(bx), Math.abs(bz)) > 50) {
      for (let i = 0; i < SKYLINE.length; i++) {
        const t = SKYLINE[i];
        const dx = bx - t[0];
        const dz = bz - t[2];
        const ox = t[3] + RADIUS - Math.abs(dx);
        if (ox <= 0) continue;
        const oz = t[5] + RADIUS - Math.abs(dz);
        if (oz <= 0) continue;
        const top = t[1] + t[4];
        if (top <= feet + climb) {
          if (top > floor && this.vel.y < 4) floor = top;
          continue;
        }
        if (t[1] - t[4] >= y + tall) continue;
        if (ox < oz) {
          bx += Math.sign(dx) * ox;
          if (this.vel.x * dx < 0) this.vel.x = 0;
        } else {
          bz += Math.sign(dz) * oz;
          if (this.vel.z * dz < 0) this.vel.z = 0;
        }
      }
    }
    bx = Math.max(-EDGE, Math.min(EDGE, bx));
    bz = Math.max(-EDGE, Math.min(EDGE, bz));

    if (y <= floor) {
      if (this.vel.y < -9) {
        this.pulse('left', 0.6, 60);
        this.pulse('right', 0.6, 60);
        this.city.fx.dust(bx, floor + 0.1, bz, 0.8, 5, 0.4);
        this.city.audio.play('crack', bx, floor, bz, 0.5, 0.6);
      }
      // Ease up kerbs instead of popping.
      y = floor - feet > 0.02 && this.grounded ? feet + (floor - feet) * Math.min(1, 18 * dt) : floor;
      this.vel.y = Math.max(0, this.vel.y);
      this.grounded = this.vel.y === 0;
    } else if (this.grounded && y - floor < 0.3 && this.vel.y <= 0) {
      y = Math.max(floor, feet - 4 * dt);
    } else {
      this.grounded = false;
    }
    p.x += bx - headPos.x;
    p.z += bz - headPos.z;
    p.y = y;
    this.player.updateMatrixWorld(true);

    this.drawRope(viewer, dt);
    if (this.immersive) {
      const v = Math.hypot(this.vel.x, this.vel.y, this.vel.z);
      const want = Math.min(0.9, Math.max(0, (v - 5) / 12));
      this.comfort += (want - this.comfort) * (1 - Math.exp(-7 * dt));
    } else {
      this.comfort = 0;
    }
    this.vignette.visible = this.comfort > 0.02;
    this.shade.value = this.comfort;
  }

  /** Look along the aim, then a few degrees around it: a near miss at 80 m should still catch. */
  private findHook(): boolean {
    const cast = (dir: Vector3) =>
      this.city.raycast(aimFrom.x, aimFrom.y, aimFrom.z, dir.x, dir.y, dir.z, ROPE, this.hit) && this.hit.distance > 2 && this.hit.ny < 0.9;
    if (this.city.raycast(aimFrom.x, aimFrom.y, aimFrom.z, aim.x, aim.y, aim.z, ROPE, this.hit)) return this.hit.distance > 2;
    if (aim.y < 0) return false;
    right.crossVectors(aim, UP).normalize();
    tmp.crossVectors(right, aim);
    for (let i = 0; i < 12; i++) {
      const a = (i % 6) * (Math.PI / 3) - Math.PI / 2;
      const spread = i < 6 ? 0.045 : 0.09;
      this.probe.copy(aim).addScaledVector(right, Math.cos(a) * spread).addScaledVector(tmp, Math.sin(a) * spread).normalize();
      if (cast(this.probe)) return true;
    }
    return false;
  }

  /** Hooking just under a roof edge should land you on the roof, not leave you hanging below it. */
  private findLedge(): void {
    const c = this.city.city;
    const h = this.hit;
    this.goal.copy(this.anchor);
    this.ledge = false;
    if (h.ny > 0.5) return;
    // Highest slab within reach of the hook, corners included.
    let roof = -Infinity;
    let edge = -Infinity;
    for (let id = 0; id < c.count; id++) {
      if (c.status[id] !== Status.Intact) continue;
      const kind = c.kind[id];
      if (kind === Kind.Glass || kind === Kind.Decor) continue;
      const top = c.y[id] + c.hy[id];
      const gapX = Math.abs(h.x - c.x[id]) - c.hx[id];
      const gapZ = Math.abs(h.z - c.z[id]) - c.hz[id];
      if (kind === Kind.Slab && top > roof && gapX < 1.2 && gapZ < 1.2) {
        roof = top;
        const inX = c.hx[id] - 0.9;
        const inZ = c.hz[id] - 0.9;
        this.goal.x = Math.max(c.x[id] - inX, Math.min(c.x[id] + inX, h.x));
        this.goal.z = Math.max(c.z[id] - inZ, Math.min(c.z[id] + inZ, h.z));
      }
      if (gapX < 0.3 && gapZ < 0.3) edge = Math.max(edge, top);
    }
    for (let i = 0; h.tower >= 0 && i < SKYLINE.length; i++) {
      const t = SKYLINE[i];
      const top = t[1] + t[4];
      if (top < roof || top > h.y + 3.2 || t[3] < 2 || t[5] < 2) continue;
      if (Math.abs(h.x - t[0]) - t[3] > 1.2 || Math.abs(h.z - t[2]) - t[5] > 1.2) continue;
      roof = edge = top;
      this.goal.x = Math.max(t[0] - t[3] + 1.1, Math.min(t[0] + t[3] - 1.1, h.x));
      this.goal.z = Math.max(t[2] - t[5] + 1.1, Math.min(t[2] + t[5] - 1.1, h.z));
    }
    // Below the top storey the rope just pulls to where it hooked.
    if (roof < h.y - 1.5 || roof > h.y + 3.2) {
      this.goal.copy(this.anchor);
      return;
    }
    this.goal.y = Math.max(roof, edge);
    this.ledge = true;
  }

  /** A smashed shopfront is a doorway. */
  private canStepThrough(id: number, dx: number, dz: number, feet: number): boolean {
    const c = this.city.city;
    const open = c.openingOf(id);
    if (!open || c.y[id] + open.y0 > feet + STEP) return false;
    if (c.status[id + 1] === Status.Intact && c.attach[id + 1] === id) return false;
    const along = dx * Math.cos(c.ry[id]) - dz * Math.sin(c.ry[id]);
    return along > open.x0 + 0.1 && along < open.x1 - 0.1;
  }

  private snapTurn(angle: number): void {
    // Pivot around the head, not the play-space origin.
    const p = this.player.position;
    tmp.set(p.x - headPos.x, 0, p.z - headPos.z).applyAxisAngle(UP, angle);
    p.x = headPos.x + tmp.x;
    p.z = headPos.z + tmp.z;
    this.player.rotation.y += angle;
    this.yaw = this.player.rotation.y;
    this.player.updateMatrixWorld(true);
  }

  private drawRope(viewer: Object3D, dt: number): void {
    this.rope.visible = this.roped;
    if (this.hook) this.hook.visible = this.roped;
    if (!this.roped) return;
    // Start at the grapple gun's muzzle.
    if (this.immersive) tmp.set(0, 0.054, -0.14).applyMatrix4(this.player.raySpaces.left.matrixWorld);
    else tmp.set(-0.3 * flatSpread(this.camera) + 0.02, -0.2, -0.8).applyMatrix4(viewer.matrixWorld);
    const far = tmp.distanceTo(this.anchor);
    const landed = this.cast >= 1;
    this.cast = Math.min(1, this.cast + (dt * 160) / Math.max(8, far));
    if (this.cast >= 1 && !landed) {
      this.city.fx.pop(this.anchor.x, this.anchor.y, this.anchor.z, 0.9 + far * 0.03);
      this.city.fx.say('ZIP!', this.anchor.x, this.anchor.y, this.anchor.z, 0.5, 0.6);
    }
    aim.copy(this.anchor).sub(tmp).divideScalar(Math.max(far, 0.01));
    this.rope.position.copy(tmp);
    this.rope.lookAt(tmp.x - aim.x, tmp.y - aim.y, tmp.z - aim.z);
    this.rope.scale.set(1, 1, far * this.cast);
    if (!this.hook) return;
    const size = 1 + Math.min(3, far * 0.08);
    this.hook.scale.setScalar(size);
    this.hook.quaternion.setFromUnitVectors(FORWARD, aim);
    this.hook.position.copy(tmp).addScaledVector(aim, Math.max(0, far * this.cast - 0.1 * size));
  }
}

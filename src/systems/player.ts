import {
  createSystem,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  InputComponent,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Quaternion,
  RingGeometry,
  Vector3,
  VisibilityState,
} from '@iwsdk/core';
import { Kind, Status } from '../city/city.js';
import { DestructionSystem, groundAt, type Hit, makeHit } from './destruction.js';

const RADIUS = 0.32;
const STEP = 0.5;
const WALK = 4.2;
const RUN = 7.5;
const GRAVITY = 14;
const ROPE = 65;
const SNAP = Math.PI / 6;
const FLAT_EYE = 1.68;
const LIMIT = 58;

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
  private rope!: Mesh;
  private vignette!: Mesh;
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
    const ring = new RingGeometry(0.13, 1.4, 40, 2);
    const p = ring.getAttribute('position');
    const colors: number[] = [];
    for (let i = 0; i < p.count; i++) {
      colors.push(0, 0, 0, Math.hypot(p.getX(i), p.getY(i)) < 0.14 ? 0 : 1);
    }
    ring.setAttribute('color', new Float32BufferAttribute(colors, 4));
    this.vignette = new Mesh(ring, new MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: DoubleSide,
    }));
    this.vignette.name = 'comfort-vignette';
    this.vignette.position.z = -0.2;
    this.vignette.renderOrder = 100;
    this.vignette.visible = false;
    this.player.head.add(this.vignette);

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
    if (grapple && !this.roped) {
      if (this.city.raycast(aimFrom.x, aimFrom.y, aimFrom.z, aim.x, aim.y, aim.z, ROPE, this.hit) && this.hit.distance > 2) {
        this.roped = true;
        this.cast = 0;
        this.anchor.set(this.hit.x, this.hit.y, this.hit.z);
        this.anchorPiece = this.hit.piece;
        this.findLedge();
        this.city.audio.play('zip', headPos.x, headPos.y, headPos.z, 0.9);
        this.pulse('left', 0.7, 50);
      }
    }
    if (this.roped && (!grapple || (this.anchorPiece >= 0 && this.city.city.status[this.anchorPiece] !== Status.Intact))) {
      // Rope lets go when you do, or when what it held onto breaks away.
      this.roped = false;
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
      if (dist > 1.1) {
        tmp.divideScalar(dist);
        const pull = 34 * dt;
        this.vel.x += tmp.x * pull;
        this.vel.y += (tmp.y * 40 + 3) * dt;
        this.vel.z += tmp.z * pull;
      } else {
        this.vel.multiplyScalar(Math.exp(-8 * dt));
      }
      this.vel.multiplyScalar(Math.exp(-1.1 * dt));
      const v = this.vel.length();
      if (v > 19) this.vel.multiplyScalar(19 / v);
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
      this.vel.y -= GRAVITY * dt;
      if (mx !== 0 || mz !== 0) {
        const k = 1 - Math.exp(-1.6 * dt);
        this.vel.x += (wishX - this.vel.x) * k;
        this.vel.z += (wishZ - this.vel.z) * k;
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
    bx = Math.max(-LIMIT, Math.min(LIMIT, bx));
    bz = Math.max(-LIMIT, Math.min(LIMIT, bz));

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
      const want = Math.min(0.92, Math.max(0, (v - 3) / 9));
      this.comfort += (want - this.comfort) * (1 - Math.exp(-7 * dt));
    } else {
      this.comfort = 0;
    }
    this.vignette.visible = this.comfort > 0.02;
    (this.vignette.material as MeshBasicMaterial).opacity = this.comfort;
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

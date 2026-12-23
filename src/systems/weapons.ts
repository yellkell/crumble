import {
  type BufferGeometry,
  CanvasTexture,
  createSystem,
  type Entity,
  Group,
  InputComponent,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from '@iwsdk/core';
import { makeHull } from '../city/geo.js';
import { Status } from '../city/city.js';
import { GameState, Weapons } from '../game-components.js';
import * as Arsenal from './arsenal.js';
import { DestructionSystem, type Hit, makeHit } from './destruction.js';
import { Eyes } from './eyes.js';
import { FinaleSystem } from './finale.js';
import { flatSpread, PlayerSystem } from './player.js';

const ROCKET_SPEED = 52;
const RELOAD = 0.5;
const MAX_CHARGES = 16;
const HOLD_TO_REBUILD = 0.7;
const READOUT_W = 0.15;
const READOUT_H = 0.088;

interface Rocket {
  mesh: Mesh;
  live: boolean;
  charge: boolean;
  vel: Vector3;
  age: number;
  trail: number;
}

interface Charge {
  mesh: Mesh;
  lamp: Mesh;
  live: boolean;
  piece: number;
  body: number;
  local: Vector3;
}

const from = new Vector3();
const dir = new Vector3();
const quat = new Quaternion();
const tmp = new Vector3();
const FORWARD = new Vector3(0, 0, -1);

/** Launcher, sticky charges, trigger logic and the wrist / corner readout. */
export class WeaponSystem extends createSystem({ game: { required: [GameState] } }) {
  private destruction!: DestructionSystem;
  private body!: PlayerSystem;
  private finale!: FinaleSystem;
  private readonly launcher = new Group();
  private readonly grapple = new Group();
  private readonly rockets: Rocket[] = [];
  private readonly charges: Charge[] = [];
  private readonly hit: Hit = makeHit();
  private cooldown = 0;
  private kick = 0;
  private hold = 0;
  private weapon: string = Weapons.Rocket;
  /** The two right-hand tools, shown one at a time inside `launcher`. */
  private readonly bazooka = new Group();
  private readonly thrower = new Group();
  private drum!: Mesh;
  private warhead!: Mesh;
  private needle!: Mesh;
  private eyes!: Eyes;
  private cylinder!: Mesh;
  private button!: Mesh;
  private reel!: Mesh;
  private claw!: Mesh;
  private turn = 0;
  private spin = 0;
  /** 1 just after switching tools, easing to 0 as the new one swings up. */
  private draw = 0;
  private wrist!: Group;
  private canvas!: HTMLCanvasElement;
  private texture!: CanvasTexture;
  private hudKey = '';
  private blink = 0;
  private notice = '';
  private noticeLeft = 0;
  private mounted: 'xr' | 'flat' | null = null;

  init(): void {
    this.destruction = this.world.getSystem(DestructionSystem)!;
    this.body = this.world.getSystem(PlayerSystem)!;
    this.finale = this.world.getSystem(FinaleSystem)!;
    this.destruction.onRebuild = () => this.clearProjectiles();
    this.destruction.onDown = (name) => {
      this.notice = this.destruction.allDown ? 'Total demolition!' : `${name}: flattened!`;
      this.noticeLeft = 3.2;
    };

    const part = (geometry: BufferGeometry, parent?: Object3D, x = 0, y = 0, z = 0): Mesh => this.inked(geometry, parent, x, y, z);
    this.launcher.name = 'launcher';
    part(Arsenal.launcher(), this.bazooka);
    this.drum = part(Arsenal.drum(), this.bazooka, 0, -0.172, -0.19);
    this.warhead = part(Arsenal.warhead(), this.bazooka, 0, 0, -0.2);
    const { x, y, z, tilt, size } = Arsenal.GAUGE;
    const lift = 0.0135 * size;
    this.needle = part(Arsenal.needle(), this.bazooka, x, y - Math.sin(tilt) * lift, z + Math.cos(tilt) * lift);
    this.needle.scale.setScalar(size);
    this.needle.rotation.x = tilt;
    this.eyes = new Eyes(this.bazooka, this.destruction.comic, this.destruction.outline);
    part(Arsenal.thrower(), this.thrower);
    this.cylinder = part(Arsenal.cylinder(), this.thrower, 0, 0.02, -0.035);
    this.button = part(Arsenal.button(), this.thrower, 0, 0.142, 0.1);
    this.launcher.add(this.bazooka, this.thrower);

    this.grapple.name = 'grapple';
    part(Arsenal.grapple(), this.grapple);
    this.reel = part(Arsenal.reel(), this.grapple, -0.056, 0.0, 0.0);
    this.claw = part(Arsenal.claw(), this.grapple, 0, 0.004, -0.17);

    this.canvas = document.createElement('canvas');
    this.canvas.width = 640;
    this.canvas.height = 376;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.generateMipmaps = true;
    this.texture.anisotropy = 4;
    this.wrist = new Group();
    this.wrist.name = 'wrist-readout';
    this.wrist.position.set(0, 0.125, 0.04);
    this.wrist.add(new Mesh(new PlaneGeometry(READOUT_W, READOUT_H), new MeshBasicMaterial({ map: this.texture, toneMapped: false })));
    part(Arsenal.readoutCase(READOUT_W, READOUT_H), this.wrist);
    this.grapple.add(this.wrist);
    // The canvas falls back to a system font until the comic one has loaded.
    void document.fonts.load('60px Bangers').then(() => { this.hudKey = ''; }).catch(() => undefined);

    const root = new Group();
    root.name = 'projectiles';
    this.world.createTransformEntity(root, { persistent: true });
    this.body.hook = part(Arsenal.claw(), root);
    this.body.hook.visible = false;
    const rocketGeo = Arsenal.rocket();
    const chargeGeo = Arsenal.charge();
    for (let i = 0; i < 10; i++) {
      const mesh = part(rocketGeo, root);
      mesh.visible = false;
      this.rockets.push({ mesh, live: false, charge: false, vel: new Vector3(), age: 0, trail: 0 });
    }
    const light = new MeshBasicMaterial({ color: 0xffe14d, toneMapped: false });
    const bulb = new PlaneGeometry(0.03, 0.03);
    for (let i = 0; i < MAX_CHARGES; i++) {
      const mesh = part(chargeGeo, root);
      const lamp = new Mesh(bulb, light);
      lamp.position.set(0, -0.026, 0.1225);
      mesh.add(lamp);
      mesh.scale.setScalar(1.25);
      mesh.visible = false;
      root.add(mesh);
      this.charges.push({ mesh, lamp, live: false, piece: -1, body: -1, local: new Vector3() });
    }
    this.chargeShot = { geometry: chargeGeo, hull: this.hullOf(chargeGeo) };
    this.rocketShot = { geometry: rocketGeo, hull: this.hullOf(rocketGeo) };
  }

  private readonly hulls = new Map<BufferGeometry, BufferGeometry>();
  private chargeShot!: { geometry: BufferGeometry; hull: BufferGeometry };
  private rocketShot!: { geometry: BufferGeometry; hull: BufferGeometry };

  private hullOf(geometry: BufferGeometry): BufferGeometry {
    let hull = this.hulls.get(geometry);
    if (!hull) this.hulls.set(geometry, (hull = makeHull(geometry)));
    return hull;
  }

  /** A mesh in the comic material with its ink outline as first child. */
  private inked(geometry: BufferGeometry, parent: Object3D | undefined, x: number, y: number, z: number): Mesh {
    const mesh = new Mesh(geometry, this.destruction.comic);
    mesh.add(new Mesh(this.hullOf(geometry), this.destruction.outline));
    mesh.position.set(x, y, z);
    parent?.add(mesh);
    return mesh;
  }

  private clearProjectiles(): void {
    for (const r of this.rockets) this.retire(r);
    for (const c of this.charges) {
      c.live = false;
      c.mesh.visible = false;
    }
  }

  private retire(r: Rocket): void {
    r.live = false;
    r.mesh.visible = false;
  }

  /** Move the models between the hands and the desktop camera. */
  private mount(): void {
    // The title page shows the city alone.
    this.grapple.visible = this.body.playing;
    const gun = this.body.playing && !this.finale.pointing;
    if (gun && !this.launcher.visible) this.draw = 1;
    this.launcher.visible = gun;
    const mode = this.body.immersive ? 'xr' : 'flat';
    if (mode === this.mounted) return;
    this.mounted = mode;
    if (mode === 'xr') {
      this.player.raySpaces.right.add(this.launcher);
      this.player.raySpaces.left.add(this.grapple);
      this.grapple.position.set(0, 0.05, 0.04);
      this.grapple.rotation.set(0, 0, 0);
      this.wrist.visible = true;
    } else {
      this.camera.add(this.launcher);
      this.camera.add(this.grapple);
      this.grapple.position.set(-0.3, -0.21, -0.62);
      this.grapple.rotation.set(0.04, -0.12, 0.05);
      this.wrist.visible = false;
    }
  }

  private hideControllers(): void {
    // The launcher and grapple replace the stock controller models and rays.
    for (const side of ['left', 'right'] as const) {
      const visual = this.input.xr.visualAdapters[side].peek()?.visual;
      if (!visual) continue;
      const show = side === 'right' && this.finale.pointing;
      if (visual.model.visible !== show) visual.model.visible = show;
    }
  }

  private aim(): void {
    if (this.body.immersive) {
      const ray = this.player.raySpaces.right;
      ray.getWorldPosition(from);
      ray.getWorldQuaternion(quat);
      dir.copy(FORWARD).applyQuaternion(quat);
      from.addScaledVector(dir, 0.5);
      return;
    }
    // Desktop: converge the off-centre muzzle on whatever the crosshair covers.
    this.camera.getWorldQuaternion(quat);
    this.camera.getWorldPosition(from);
    dir.copy(FORWARD).applyQuaternion(quat);
    this.destruction.raycast(from.x, from.y, from.z, dir.x, dir.y, dir.z, 140, this.hit);
    tmp.copy(from).addScaledVector(dir, Math.max(4, this.hit.distance));
    from.add(dir.set(0.26, -0.2, -0.9).applyQuaternion(quat));
    dir.copy(tmp).sub(from).normalize();
  }

  private fire(): void {
    const slot = this.rockets.find((r) => !r.live);
    if (!slot) return;
    const charge = this.weapon === Weapons.Charge;
    if (charge && this.charges.every((c) => c.live)) {
      this.destruction.audio.play('click', from.x, from.y, from.z, 1);
      return;
    }
    this.aim();
    this.finale.shot();
    slot.live = true;
    slot.charge = charge;
    slot.age = 0;
    slot.trail = 0;
    slot.vel.copy(dir).multiplyScalar(charge ? 34 : ROCKET_SPEED);
    slot.mesh.position.copy(from);
    slot.mesh.quaternion.setFromUnitVectors(FORWARD, dir);
    const shape = charge ? this.chargeShot : this.rocketShot;
    slot.mesh.geometry = shape.geometry;
    (slot.mesh.children[0] as Mesh).geometry = shape.hull;
    slot.mesh.visible = true;
    this.cooldown = charge ? 0.22 : RELOAD;
    this.kick = charge ? 0.5 : 1;
    if (!charge) this.eyes.startle();
    this.turn += charge ? Math.PI / 3 : (Math.PI * 2) / 5;
    this.destruction.audio.play(charge ? 'zip' : 'launch', from.x, from.y, from.z, charge ? 0.6 : 1.1);
    this.body.pulse('right', charge ? 0.4 : 1, charge ? 40 : 110);
    const fx = this.destruction.fx;
    fx.pop(from.x + dir.x * 0.1, from.y + dir.y * 0.1, from.z + dir.z * 0.1, charge ? 0.3 : 0.62);
    if (!charge) fx.dust(from.x - dir.x * 1.3, from.y - dir.y * 1.3, from.z - dir.z * 1.3, 0.3, 3, 0.1, 0.6);
  }

  private stick(r: Rocket): void {
    const c = this.charges.find((x) => !x.live);
    this.retire(r);
    if (!c) return;
    const h = this.hit;
    c.live = true;
    c.piece = h.piece;
    c.body = h.body;
    c.mesh.visible = true;
    c.mesh.position.set(h.x, h.y, h.z);
    c.mesh.quaternion.setFromUnitVectors(tmp.set(0, 0, 1), dir.set(h.nx, h.ny, h.nz));
    if (c.body >= 0) {
      const o = this.destruction.bodyObject(c.body);
      if (o) o.worldToLocal(c.local.copy(c.mesh.position));
    }
    this.destruction.audio.play('beep', h.x, h.y, h.z, 1.2);
    this.destruction.fx.say('TINK!', h.x, h.y, h.z, 0.5, 0.6);
  }

  /** Charges go off nearest-ground first in a rolling sequence. */
  detonate(): void {
    const live = this.charges.filter((c) => c.live).sort((a, b) => a.mesh.position.y - b.mesh.position.y);
    live.forEach((c, i) => {
      const p = c.mesh.position;
      this.destruction.explodeLater(i * 0.11, p.x, p.y, p.z, 3.9, 290);
      c.live = false;
      c.mesh.visible = false;
    });
    this.destruction.audio.play('click', from.x, from.y, from.z, 1);
  }

  update(delta: number): void {
    const dt = Math.min(delta, 0.05);
    this.mount();
    let game: Entity | undefined;
    for (const e of this.queries.game.entities) game = e;
    if (!game) return;
    this.weapon = game.getValue(GameState, 'weapon') as string;

    let trigger = false;
    let swap = false;
    let detonate = false;
    let rebuild = false;
    if (this.body.immersive) {
      this.hideControllers();
      const r = this.input.xr.gamepads.right;
      const l = this.input.xr.gamepads.left;
      trigger = !!r?.getSelecting();
      swap = !!r?.getButtonDown(InputComponent.B_Button);
      detonate = !!r?.getButtonDown(InputComponent.Squeeze);
      rebuild = !!l?.getButtonPressed(InputComponent.X_Button);
    } else {
      const k = this.body.keys;
      trigger = this.body.mouse.fire || this.body.mouse.firePressed;
      this.body.mouse.firePressed = false;
      if (k.has('Digit1') && this.weapon !== Weapons.Rocket) swap = true;
      if (k.has('Digit2') && this.weapon !== Weapons.Charge) swap = true;
      detonate = k.has('KeyE');
      rebuild = k.has('KeyR');
    }
    if (swap) {
      this.weapon = this.weapon === Weapons.Rocket ? Weapons.Charge : Weapons.Rocket;
      game.setValue(GameState, 'weapon', this.weapon);
      this.draw = 1;
      this.turn = this.spin = 0;
      this.destruction.audio.play('click', from.x, from.y, from.z, 1);
    }
    this.cooldown -= dt;
    if (trigger && this.cooldown <= 0 && !this.destruction.rebuilding && !this.finale.trigger) this.fire();
    const armed = this.charges.reduce((n, c) => n + (c.live ? 1 : 0), 0);
    if (detonate && armed > 0) this.detonate();
    this.hold = rebuild ? this.hold + dt : 0;
    this.finale.hold = this.held;
    if (this.hold > HOLD_TO_REBUILD) {
      this.hold = -1e9;
      this.destruction.rebuild();
    }

    this.pose(dt, armed);
    this.stepRockets(dt * this.destruction.pace);
    this.stepCharges(dt);
    game.setValue(GameState, 'chargesPlaced', armed);
    this.readout(game, armed);
  }

  /** Recoil, reload, drum and swap motion. */
  private pose(dt: number, armed: number): void {
    const rocket = this.weapon === Weapons.Rocket;
    this.kick *= Math.exp(-9 * dt);
    this.draw *= Math.exp(-11 * dt);
    this.spin += (this.turn - this.spin) * (1 - Math.exp(-14 * dt));
    this.bazooka.visible = rocket;
    this.thrower.visible = !rocket;
    const back = this.kick * 0.09;
    if (this.mounted === 'xr') {
      this.launcher.position.set(0, 0.05 - this.draw * 0.1, 0.06 + back);
      this.launcher.rotation.set(this.kick * 0.1 - this.draw * 0.9, 0, 0);
    } else {
      const wide = flatSpread(this.camera);
      this.grapple.position.x = -0.3 * wide;
      this.launcher.position.set(0.29 * wide, -0.235 - this.draw * 0.3, -0.66 + back);
      this.launcher.rotation.set(0.05 + this.kick * 0.1 - this.draw * 0.9, 0.1, -0.04);
    }
    // The next round slides up the tube while the needle climbs back to ready.
    const ready = Math.min(1, Math.max(0, 1 - this.cooldown / RELOAD));
    this.warhead.visible = ready > 0.3;
    this.warhead.position.z = -0.2 + 0.16 * (1 - Math.min(1, (ready - 0.3) / 0.5)) ** 2;
    this.needle.rotation.z = 1.9 - 3.8 * ready;
    if (rocket) this.eyes.update(dt, this.body.viewer.getWorldPosition(tmp));
    this.drum.rotation.z = this.spin;
    this.cylinder.rotation.z = this.spin;
    this.button.position.y = armed > 0 ? 0.142 : 0.13;
    // The hook leaves the gun while the cable is out, and the reel pays it out.
    this.claw.visible = !this.body.roped;
    if (this.body.roped) this.reel.rotation.x -= 22 * dt;
    if (this.mounted === 'xr') this.wrist.lookAt(this.player.head.getWorldPosition(tmp));
    this.noticeLeft -= dt;
  }

  private stepRockets(dt: number): void {
    const d = this.destruction;
    for (const r of this.rockets) {
      if (!r.live) continue;
      r.age += dt;
      if (r.charge) r.vel.y -= 9 * dt;
      const speed = r.vel.length();
      dir.copy(r.vel).divideScalar(speed);
      const p = r.mesh.position;
      if (d.raycast(p.x, p.y, p.z, dir.x, dir.y, dir.z, speed * dt + 0.1, this.hit)) {
        if (r.charge) {
          this.stick(r);
        } else {
          this.retire(r);
          const h = this.hit;
          d.explode(h.x - dir.x * 0.15, h.y - dir.y * 0.15, h.z - dir.z * 0.15);
        }
        continue;
      }
      p.addScaledVector(r.vel, dt);
      r.mesh.quaternion.setFromUnitVectors(FORWARD, dir);
      if (!r.charge) {
        r.trail += speed * dt;
        while (r.trail > 0.9) {
          r.trail -= 0.9;
          d.fx.trail(p.x - dir.x * r.trail, p.y - dir.y * r.trail, p.z - dir.z * r.trail);
        }
      }
      if (r.age > 4 || p.y < -2) this.retire(r);
    }
  }

  private stepCharges(dt: number): void {
    this.blink += dt;
    const on = this.blink % 0.7 < 0.16;
    for (const c of this.charges) {
      if (!c.live) continue;
      c.lamp.visible = on;
      const o: Object3D | null = c.body >= 0 ? this.destruction.bodyObject(c.body) : null;
      if (o) {
        // Ride the chunk it is stuck to.
        c.mesh.position.copy(c.local).applyMatrix4(o.matrixWorld);
      } else if (c.piece >= 0 && this.destruction.city.status[c.piece] !== Status.Intact) {
        // Its wall is gone: drop to the ground.
        c.piece = -1;
        this.destruction.raycast(c.mesh.position.x, c.mesh.position.y, c.mesh.position.z, 0, -1, 0, 60, this.hit, true);
        c.mesh.position.y = this.hit.y + 0.05;
      }
    }
  }

  /** How far through holding the rebuild button, 0 to 10. */
  private get held(): number {
    return this.hold > 0.05 ? Math.min(10, Math.ceil((this.hold / HOLD_TO_REBUILD) * 10)) : 0;
  }

  private readout(game: Entity, armed: number): void {
    const score = game.getValue(GameState, 'score') ?? 0;
    const tonnes = Math.round(game.getValue(GameState, 'tonnes') ?? 0);
    const down = game.getValue(GameState, 'buildingsDown') ?? 0;
    const hold = this.held;
    const strained = (game.getValue(GameState, 'overloadedColumns') ?? 0) > 0;
    const notice = this.noticeLeft > 0 ? this.notice : '';
    const key = `${score}|${tonnes}|${down}|${armed}|${this.weapon}|${hold}|${strained}|${this.mounted}|${notice}`;
    if (key === this.hudKey) return;
    this.hudKey = key;
    const total = this.destruction.city.buildings.length;
    const name = this.weapon === Weapons.Rocket ? 'Rockets' : 'Dynamite';
    if (this.mounted === 'flat') {
      const set = (id: string, text: string) => {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
      };
      set('hud-score', score.toLocaleString('en-US'));
      set('hud-tonnes', `${tonnes.toLocaleString('en-US')} tonnes down`);
      set('hud-buildings', `${down} of ${total} flattened`);
      set('hud-weapon', armed > 0 ? `${name}: ${armed} armed` : name);
      // The sky says it bigger once they are all down.
      set('notice', down === total ? '' : notice ? notice : strained ? 'It\'s giving way!' : '');
      return;
    }
    this.drawPanel(score, tonnes, down, total, armed, name, hold, strained, notice);
  }

  /** Paint the wrist readout as a comic caption box. */
  private drawPanel(
    score: number, tonnes: number, down: number, total: number, armed: number, name: string, hold: number, strained: boolean, notice: string,
  ): void {
    const g = this.canvas.getContext('2d')!;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const INK = '#1a1026';
    const font = (px: number) => { g.font = `${px}px Bangers, Impact, sans-serif`; };
    const text = (str: string, x: number, y: number, px: number, fill: string, stroke = 0) => {
      font(px);
      if (stroke > 0) {
        g.lineWidth = stroke;
        g.lineJoin = 'round';
        g.strokeStyle = INK;
        g.strokeText(str, x + 3, y + 4);
        g.strokeText(str, x, y);
      }
      g.fillStyle = fill;
      g.fillText(str, x, y);
    };
    g.fillStyle = '#ffe14d';
    g.fillRect(0, 0, W, H);
    // Halftone fading in towards the bottom right.
    g.fillStyle = '#ffb300';
    for (let j = 0; j < 27; j++) {
      for (let i = 0; i < 23; i++) {
        const x = i * 28 + (j % 2) * 14;
        const y = j * 14;
        const r = 10 * Math.max(0, (x / W + y / H) / 2 - 0.35);
        if (r < 1) continue;
        g.beginPath();
        g.arc(x, y, r, 0, 7);
        g.fill();
      }
    }
    g.textAlign = 'left';
    text(score.toLocaleString('en-US'), 30, 118, 112, '#ffffff', 18);
    text(`${tonnes.toLocaleString('en-US')} tonnes down`, 32, 176, 46, INK);
    // One little building per target, crossed out as they fall.
    for (let i = 0; i < total; i++) {
      const x = 32 + i * 58;
      const tall = [62, 48, 72, 40, 34][i % 5];
      g.fillStyle = i < down ? '#ffffff' : ['#ffc62e', '#ff4a35', '#2fa4ff', '#ff62a5', '#a06bff'][i % 5];
      g.lineWidth = 6;
      g.strokeStyle = INK;
      g.fillRect(x, 270 - tall, 42, tall);
      g.strokeRect(x, 270 - tall, 42, tall);
      if (i >= down) continue;
      g.strokeStyle = '#e8303f';
      g.lineWidth = 9;
      g.beginPath();
      g.moveTo(x + 4, 266);
      g.lineTo(x + 38, 274 - tall);
      g.moveTo(x + 38, 266);
      g.lineTo(x + 4, 274 - tall);
      g.stroke();
    }
    // Tool tag.
    g.fillStyle = armed > 0 ? '#e8303f' : '#2f7bff';
    g.lineWidth = 7;
    g.strokeStyle = INK;
    g.beginPath();
    g.moveTo(352, 206);
    g.lineTo(616, 196);
    g.lineTo(608, 272);
    g.lineTo(344, 266);
    g.closePath();
    g.fill();
    g.stroke();
    g.textAlign = 'center';
    text(armed > 0 ? `${armed} armed` : name, 480, 252, 48, '#ffffff', 10);
    g.textAlign = 'left';
    // Bottom strip.
    g.fillStyle = notice || strained ? '#e8303f' : '#ffffff';
    g.fillRect(0, 292, W, H - 292);
    if (hold > 0) {
      g.fillStyle = '#7fdc3c';
      g.fillRect(0, 292, (W * Math.min(10, hold)) / 10, H - 292);
    }
    g.fillStyle = INK;
    g.fillRect(0, 288, W, 8);
    const line = notice ? notice : hold > 0 ? 'Rebuilding...' : strained ? "It's giving way!"
      : armed > 0 ? 'Grab to detonate' : 'Hold X: rebuild';
    text(line, 28, 352, 46, notice || strained ? '#ffffff' : INK);
    g.lineWidth = 16;
    g.strokeStyle = INK;
    g.strokeRect(0, 0, W, H);
    this.texture.needsUpdate = true;
  }
}

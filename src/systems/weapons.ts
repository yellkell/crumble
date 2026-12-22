import {
  CanvasTexture,
  createSystem,
  CylinderGeometry,
  type Entity,
  Group,
  InputComponent,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from '@iwsdk/core';
import { GeoBuilder, S } from '../city/geo.js';
import { Status } from '../city/city.js';
import { GameState, Weapons } from '../game-components.js';
import { DestructionSystem, type Hit, makeHit } from './destruction.js';
import { PlayerSystem } from './player.js';

const ROCKET_SPEED = 52;
const RELOAD = 0.5;
const MAX_CHARGES = 16;
const HOLD_TO_REBUILD = 0.7;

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
const at = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);

/** Launcher, sticky charges, trigger logic and the wrist / corner readout. */
export class WeaponSystem extends createSystem({ game: { required: [GameState] } }) {
  private destruction!: DestructionSystem;
  private body!: PlayerSystem;
  private readonly launcher = new Group();
  private readonly grapple = new Group();
  private readonly rockets: Rocket[] = [];
  private readonly charges: Charge[] = [];
  private readonly hit: Hit = makeHit();
  private cooldown = 0;
  private kick = 0;
  private hold = 0;
  private weapon: string = Weapons.Rocket;
  private ledMaterial!: MeshBasicMaterial;
  private wrist!: Mesh;
  private canvas!: HTMLCanvasElement;
  private texture!: CanvasTexture;
  private hudKey = '';
  private blink = 0;
  private mounted: 'xr' | 'flat' | null = null;

  init(): void {
    this.destruction = this.world.getSystem(DestructionSystem)!;
    this.body = this.world.getSystem(PlayerSystem)!;
    this.destruction.onRebuild = () => this.clearProjectiles();

    const metal = new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 });
    const tube = (r: number, len: number, z: number, color: number, r2 = r) => [
      new CylinderGeometry(r, r2, len, 18).rotateX(-Math.PI / 2), at(0, 0, z), color, S.Smooth,
    ] as const;
    this.launcher.name = 'launcher';
    this.launcher.add(new Mesh(new GeoBuilder()
      .add(...tube(0.062, 0.86, 0, 0x4f5a3f))
      .add(...tube(0.076, 0.07, -0.43, 0x24272a))
      .add(...tube(0.056, 0.008, -0.467, 0x060606))
      .add(...tube(0.066, 0.05, -0.24, 0xe9a424))
      .add(...tube(0.068, 0.035, 0.12, 0x24272a))
      .add(...tube(0.066, 0.18, 0.46, 0x24272a, 0.095))
      .box(0.035, 0.13, 0.05, 0, -0.12, 0.02, 0x1b1d1f, S.Smooth, [0.25, 0, 0])
      .box(0.03, 0.09, 0.045, 0, -0.1, -0.2, 0x1b1d1f, S.Smooth)
      .box(0.03, 0.03, 0.22, 0, 0.075, -0.08, 0x1b1d1f, S.Smooth)
      .add(new TorusGeometry(0.03, 0.006, 6, 18), at(0, 0.125, -0.16), 0x1b1d1f, S.Smooth)
      .box(0.004, 0.02, 0.004, 0, 0.105, -0.16, 0xff5a2a, S.Smooth)
      .box(0.05, 0.045, 0.1, 0.07, 0.03, -0.02, 0x2d3134, S.Smooth)
      .build(), metal));
    this.ledMaterial = new MeshBasicMaterial({ color: 0x5dff9b });
    const led = new Mesh(new PlaneGeometry(0.05, 0.012), this.ledMaterial);
    led.position.set(0.07, 0.054, 0.031);
    led.rotation.x = -0.6;
    this.launcher.add(led);

    this.grapple.name = 'grapple';
    this.grapple.add(new Mesh(new GeoBuilder()
      .box(0.045, 0.05, 0.16, 0, 0, 0.02, 0x2d3134, S.Smooth)
      .add(new CylinderGeometry(0.014, 0.014, 0.12, 10).rotateX(Math.PI / 2), at(0, 0.004, -0.1), 0x8d9499, S.Smooth)
      .add(new CylinderGeometry(0.034, 0.034, 0.05, 14).rotateZ(Math.PI / 2), at(0, -0.01, 0.03), 0x35c9ac, S.Smooth)
      .box(0.05, 0.008, 0.01, 0, 0.004, -0.165, 0xd7dde0, S.Smooth)
      .box(0.008, 0.05, 0.01, 0, 0.004, -0.165, 0xd7dde0, S.Smooth)
      .build(), metal));

    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 300;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.wrist = new Mesh(
      new PlaneGeometry(0.15, 0.088),
      new MeshBasicMaterial({ map: this.texture, transparent: true, toneMapped: false }),
    );
    this.wrist.name = 'wrist-readout';
    this.wrist.position.set(0, 0.09, 0.02);
    this.grapple.add(this.wrist);

    const root = new Group();
    root.name = 'projectiles';
    this.world.createTransformEntity(root, { persistent: true });
    const rocketGeo = new GeoBuilder()
      .add(new CylinderGeometry(0.045, 0.045, 0.42, 10).rotateX(Math.PI / 2), null, 0x3b4233, S.Smooth)
      .add(new CylinderGeometry(0.004, 0.06, 0.18, 10).rotateX(-Math.PI / 2), at(0, 0, -0.3), 0xe9a424, S.Smooth)
      .box(0.2, 0.008, 0.1, 0, 0, 0.18, 0x24272a, S.Smooth)
      .box(0.008, 0.2, 0.1, 0, 0, 0.18, 0x24272a, S.Smooth)
      .build();
    const chargeGeo = new GeoBuilder()
      .box(0.3, 0.2, 0.1, 0, 0, 0.05, 0xd8c68e, S.Smooth)
      .box(0.32, 0.05, 0.11, 0, 0, 0.05, 0x2d3134, S.Smooth)
      .box(0.09, 0.07, 0.03, 0, 0.04, 0.115, 0x1b1d1f, S.Smooth)
      .build();
    for (let i = 0; i < 10; i++) {
      const mesh = new Mesh(rocketGeo, metal);
      mesh.visible = false;
      root.add(mesh);
      this.rockets.push({ mesh, live: false, charge: false, vel: new Vector3(), age: 0, trail: 0 });
    }
    const light = new MeshBasicMaterial({ color: 0xff2a1a });
    for (let i = 0; i < MAX_CHARGES; i++) {
      const mesh = new Mesh(chargeGeo, metal);
      const lamp = new Mesh(new PlaneGeometry(0.04, 0.04), light);
      lamp.position.set(0, 0.04, 0.132);
      mesh.add(lamp);
      mesh.visible = false;
      root.add(mesh);
      this.charges.push({ mesh, live: false, piece: -1, body: -1, local: new Vector3() });
    }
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
    const mode = this.body.immersive ? 'xr' : 'flat';
    if (mode === this.mounted) return;
    this.mounted = mode;
    if (mode === 'xr') {
      this.player.raySpaces.right.add(this.launcher);
      this.player.raySpaces.left.add(this.grapple);
      this.launcher.rotation.set(0, 0, 0);
      this.grapple.position.set(0, 0, 0.02);
      this.wrist.visible = true;
    } else {
      this.camera.add(this.launcher);
      this.camera.add(this.grapple);
      this.launcher.rotation.set(0.03, 0.06, 0);
      this.grapple.position.set(-0.36, -0.3, -0.75);
      this.wrist.visible = false;
    }
  }

  private hideControllers(): void {
    // The launcher and grapple replace the stock controller models and rays.
    for (const side of ['left', 'right'] as const) {
      const visual = this.input.xr.visualAdapters[side].peek()?.visual;
      if (visual?.model.visible) visual.model.visible = false;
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
    slot.live = true;
    slot.charge = charge;
    slot.age = 0;
    slot.trail = 0;
    slot.vel.copy(dir).multiplyScalar(charge ? 34 : ROCKET_SPEED);
    slot.mesh.position.copy(from);
    slot.mesh.quaternion.setFromUnitVectors(FORWARD, dir);
    slot.mesh.scale.setScalar(charge ? 0.8 : 1);
    slot.mesh.visible = true;
    this.cooldown = charge ? 0.22 : RELOAD;
    this.kick = charge ? 0.4 : 1;
    this.destruction.audio.play(charge ? 'zip' : 'launch', from.x, from.y, from.z, charge ? 0.6 : 1.1);
    this.body.pulse('right', charge ? 0.4 : 1, charge ? 40 : 110);
    if (!charge) {
      const fx = this.destruction.fx;
      fx.dust(from.x - dir.x * 1.2, from.y - dir.y * 1.2, from.z - dir.z * 1.2, 0.35, 3, 0.1, 0.6);
    }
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
      this.destruction.audio.play('click', from.x, from.y, from.z, 1);
    }
    this.cooldown -= dt;
    if (trigger && this.cooldown <= 0 && !this.destruction.rebuilding) this.fire();
    const armed = this.charges.reduce((n, c) => n + (c.live ? 1 : 0), 0);
    if (detonate && armed > 0) this.detonate();
    this.hold = rebuild ? this.hold + dt : 0;
    if (this.hold > HOLD_TO_REBUILD) {
      this.hold = -1e9;
      this.destruction.rebuild();
    }

    this.kick *= Math.exp(-9 * dt);
    const z = this.kick * 0.09;
    if (this.mounted === 'xr') this.launcher.position.set(0, 0.02, 0.08 + z);
    else this.launcher.position.set(0.3, -0.27, -0.82 + z);
    // The readout sits above the grapple and always faces the player.
    if (this.mounted === 'xr') this.wrist.lookAt(this.player.head.getWorldPosition(tmp));
    this.ledMaterial.color.setHex(this.cooldown > 0 ? 0xff5a2a : this.weapon === Weapons.Rocket ? 0x5dff9b : 0xffc83d);

    this.stepRockets(dt);
    this.stepCharges(dt);
    game.setValue(GameState, 'chargesPlaced', armed);
    this.readout(game, armed);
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
      c.mesh.children[0].visible = on;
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

  private readout(game: Entity, armed: number): void {
    const score = game.getValue(GameState, 'score') ?? 0;
    const tonnes = Math.round(game.getValue(GameState, 'tonnes') ?? 0);
    const down = game.getValue(GameState, 'buildingsDown') ?? 0;
    const hold = this.hold > 0.05 ? Math.ceil((this.hold / HOLD_TO_REBUILD) * 10) : 0;
    const strained = (game.getValue(GameState, 'overloadedColumns') ?? 0) > 0;
    const key = `${score}|${tonnes}|${down}|${armed}|${this.weapon}|${hold}|${strained}|${this.mounted}`;
    if (key === this.hudKey) return;
    this.hudKey = key;
    const total = this.destruction.city.buildings.length;
    const name = this.weapon === Weapons.Rocket ? 'Rocket' : 'Charges';
    if (this.mounted === 'flat') {
      const set = (id: string, text: string) => {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
      };
      set('hud-score', score.toLocaleString('en-US'));
      set('hud-tonnes', `${tonnes.toLocaleString('en-US')} t down`);
      set('hud-buildings', `${down} of ${total} levelled`);
      set('hud-weapon', armed > 0 ? `${name}, ${armed} armed` : name);
      document.body.classList.toggle('strained', strained);
      return;
    }
    const g = this.canvas.getContext('2d')!;
    g.clearRect(0, 0, 512, 300);
    g.fillStyle = 'rgba(16,18,20,0.92)';
    g.beginPath();
    g.roundRect(0, 0, 512, 300, 26);
    g.fill();
    g.fillStyle = strained ? '#ff5a2a' : '#e9a424';
    g.fillRect(28, 30, 8, 92);
    g.fillStyle = '#fff6e4';
    g.font = '700 84px system-ui, sans-serif';
    g.fillText(score.toLocaleString('en-US'), 54, 108);
    g.font = '500 34px system-ui, sans-serif';
    g.fillStyle = '#b9b4a8';
    g.fillText(`${tonnes.toLocaleString('en-US')} t down`, 30, 172);
    g.fillText(`${down} of ${total} levelled`, 262, 172);
    g.fillStyle = '#fff6e4';
    g.font = '600 38px system-ui, sans-serif';
    g.fillText(armed > 0 ? `${name}, ${armed} armed` : name, 30, 228);
    if (hold > 0) {
      g.fillStyle = '#35c9ac';
      g.fillRect(30, 256, 45.2 * Math.min(10, hold), 14);
    } else if (strained) {
      g.fillStyle = '#ff5a2a';
      g.font = '600 32px system-ui, sans-serif';
      g.fillText('Structure failing', 30, 276);
    } else {
      g.fillStyle = '#8d887d';
      g.font = '500 28px system-ui, sans-serif';
      g.fillText(armed > 0 ? 'Right grip detonates' : 'Hold X to rebuild', 30, 274);
    }
    this.texture.needsUpdate = true;
  }
}

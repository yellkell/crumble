import {
  CircleGeometry,
  createSystem,
  CylinderGeometry,
  type Entity,
  Group,
  InputComponent,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  VisibilityState,
} from '@iwsdk/core';
import { clock, PANEL_H, PANEL_W, type Results, ResultsPage, SkySign } from '../fx/results.js';
import { GameState } from '../game-components.js';
import { DestructionSystem, type Hit, makeHit } from './destruction.js';
import { PlayerSystem } from './player.js';

const SITE = 'https://yellkell.com/';
const SAVE_KEY = 'crumble.best';

/** Timeline in real seconds after the last building goes. */
const SLOW = 0.3;
const SLOW_UNTIL = 3;
const NORMAL_BY = 4.2;
const SIGN_AT = 2.2;
const FIREWORKS_FROM = 2.9;
const FIREWORKS_UNTIL = 14;
const COUNT_AT = 4.4;
const PAGE_AT = 7.2;
/** The page waits until you stop shooting for this long. */
const LULL = 1;

const SIGN_DISTANCE = 70;
/** How far away the page stands when there is room. */
const READING = 2.2;
const LEAVE_BEHIND = 6;

/** Bonus points: per second under five minutes, per shot under a hundred. */
const PAR_SECONDS = 300;
const PER_SECOND = 1000;
const PAR_SHOTS = 100;
const PER_SHOT = 2000;

/** Firework colours, linear RGB. */
const PAINT = [[1, 0.02, 0.05], [1, 0.62, 0], [0.02, 0.28, 1], [0.12, 0.8, 0.06], [1, 0.1, 0.36], [0.32, 0.06, 1], [1, 1, 1]];

interface Shell { live: boolean; x: number; y: number; z: number; vy: number; left: number; trail: number; size: number }

const head = new Vector3();
const look = new Vector3();
const spot = new Vector3();
const ray = new Vector3();
const tmp = new Vector3();
const quat = new Quaternion();
const UP = new Vector3(0, 1, 0);
const FORWARD = new Vector3(0, 0, -1);
const rand = (a: number, b: number) => a + Math.random() * (b - a);

type Stage = 'play' | 'falling' | 'page' | 'after';

/** Times the run, then ends it: slow motion, sky lettering, fireworks and the results page. */
export class FinaleSystem extends createSystem({ game: { required: [GameState] } }) {
  /** True while the page, not the gun, is listening to the trigger. */
  trigger = false;
  /** Set by the weapons: how far through holding the rebuild button, 0 to 10. */
  hold = 0;
  private destruction!: DestructionSystem;
  private body!: PlayerSystem;
  private stage: Stage = 'play';
  private t = 0;
  private seconds = 0;
  private shots = 0;
  private sinceShot = 0;
  private counted = false;
  private readonly best = { score: 0, seconds: 0 };
  private results: Results | null = null;
  private sign!: SkySign;
  private page!: ResultsPage;
  private dot!: Mesh;
  private beam!: Mesh;
  /** Frames left of drawing everything once, too small to see, so nothing has to load mid-finale. */
  private warm = 3;
  private warmedFor = false;
  private frame: HTMLElement | null = null;
  private inWorld = false;
  private opened = 0;
  private closing = 0;
  private pressed = false;
  private pointed = false;
  private readonly hit: Hit = makeHit();
  /** Direction of the sky lettering, along the ground. */
  private readonly facing = new Vector3(0, 0, -1);
  private readonly shells: Shell[] = Array.from({ length: 8 }, () => ({ live: false, x: 0, y: 0, z: 0, vy: 0, left: 0, trail: 0, size: 1 }));
  private nextShell = 0;

  init(): void {
    this.destruction = this.world.getSystem(DestructionSystem)!;
    this.body = this.world.getSystem(PlayerSystem)!;
    this.sign = new SkySign(2 * SIGN_DISTANCE * Math.tan(0.49));
    this.page = new ResultsPage();
    this.dot = new Mesh(new CircleGeometry(0.017, 24), new MeshBasicMaterial({ color: 0x1a1026, transparent: true, depthWrite: false, toneMapped: false }));
    const core = new Mesh(new CircleGeometry(0.011, 24), new MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false }));
    core.position.z = 0.001;
    this.dot.renderOrder = 21;
    core.renderOrder = 22;
    this.dot.add(core);
    this.dot.visible = false;
    this.page.mesh.add(this.dot);
    this.beam = new Mesh(
      new CylinderGeometry(0.0035, 0.0035, 1, 8, 1, true).translate(0, 0.5, 0).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: 0xffe14d, toneMapped: false }),
    );
    const edge = new Mesh(this.beam.geometry, this.destruction.outline);
    this.beam.add(edge);
    this.beam.name = 'pointer-beam';
    this.beam.visible = false;
    this.beam.frustumCulled = edge.frustumCulled = this.page.mesh.frustumCulled = false;
    const root = new Group();
    root.name = 'finale';
    root.add(this.sign.mesh, this.page.mesh, this.beam);
    this.world.createTransformEntity(root, { persistent: true });
    this.frame = document.getElementById('results');
    this.frame?.append(this.page.canvas);
    this.load();
  }

  private load(): void {
    try {
      const kept = JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}') as Partial<typeof this.best>;
      if (Number.isFinite(kept.score)) this.best.score = kept.score!;
      if (Number.isFinite(kept.seconds)) this.best.seconds = kept.seconds!;
    } catch {
      // Storage can be blocked; bests then last until the page closes.
    }
  }

  /** True while the right hand is a pointer instead of a gun. */
  get pointing(): boolean {
    return this.stage === 'page' && this.inWorld;
  }

  /** The weapons report every rocket and charge here. */
  shot(): void {
    this.sinceShot = 0;
    if (this.stage === 'play') this.shots++;
  }

  update(delta: number): void {
    let game: Entity | undefined;
    for (const e of this.queries.game.entities) game = e;
    if (!game) return;
    const dt = Math.min(delta, 0.1);
    const d = this.destruction;
    this.sinceShot += dt;
    if (d.rebuilding) {
      // Rebuilt before the sums were done: the run still counts.
      if (this.stage === 'falling' && !this.counted) this.count(game);
      if (this.stage !== 'play' || this.shots > 0) this.reset();
    } else if (this.stage === 'play') {
      this.preload();
      const paused = !this.body.playing || this.visibilityState.peek() === VisibilityState.VisibleBlurred;
      if (this.shots > 0 && !paused) this.seconds += dt;
      if (d.allDown) this.begin();
    } else {
      this.t += dt;
      this.roll(game, dt);
    }
    game.setValue(GameState, 'seconds', this.seconds);
    game.setValue(GameState, 'shots', this.shots);
    game.setValue(GameState, 'finished', this.stage !== 'play');
    game.setValue(GameState, 'bestScore', this.best.score);
    game.setValue(GameState, 'bestSeconds', this.best.seconds);
  }

  private preload(): void {
    // The headset draws with its own versions of the shaders, so do it again on entering VR.
    if (this.warmedFor !== this.body.immersive) {
      this.warmedFor = this.body.immersive;
      this.warm = 3;
    }
    if (this.warm < 0) return;
    const on = this.warm-- > 0;
    for (const m of [this.sign.mesh, this.page.mesh, this.dot, this.beam]) m.visible = on;
    if (!on) return;
    this.sign.mesh.scale.setScalar(1e-5);
    this.page.mesh.scale.setScalar(1e-5);
    this.beam.scale.setScalar(1e-5);
  }

  private reset(): void {
    this.stage = 'play';
    this.seconds = this.shots = this.t = 0;
    this.counted = false;
    this.results = null;
    this.setPace(1);
    this.sign.hide();
    this.hidePage();
    for (const s of this.shells) s.live = false;
  }

  private setPace(pace: number): void {
    this.destruction.pace = pace;
    this.destruction.audio.tempo = 0.5 + 0.5 * pace;
  }

  private begin(): void {
    this.stage = 'falling';
    this.t = 0;
    this.nextShell = FIREWORKS_FROM;
    this.setPace(SLOW);
    this.destruction.fx.hush();
    this.body.pulse('left', 1, 400);
    this.body.pulse('right', 1, 400);
  }

  private roll(game: Entity, dt: number): void {
    const t = this.t;
    const pace = this.destruction.pace;
    if (pace < 1) this.setPace(Math.min(1, SLOW + (1 - SLOW) * Math.max(0, (t - SLOW_UNTIL) / (NORMAL_BY - SLOW_UNTIL))));
    if (t >= SIGN_AT && t - dt < SIGN_AT) this.raiseSign();
    this.sign.update(dt);
    if (t > this.nextShell && t < FIREWORKS_UNTIL) {
      this.nextShell = t + rand(0.22, 0.5);
      this.launch();
    }
    this.stepShells(dt);
    if (!this.counted && t >= COUNT_AT) this.count(game);
    if (this.stage === 'falling' && this.counted && t >= PAGE_AT && this.sinceShot > LULL && this.body.playing && this.body.settled) this.open();
    if (this.stage === 'page') this.stepPage(dt);
    else if (this.closing > 0) this.shrink(dt);
    // Hold on to the trigger until it is let go, so closing the page never fires a shot.
    if (this.trigger && this.stage !== 'page' && !this.pulled()) this.trigger = false;
  }

  // ------------------------------------------------------------------- sky

  private raiseSign(): void {
    const viewer = this.body.viewer;
    viewer.getWorldPosition(head);
    viewer.getWorldQuaternion(quat);
    this.facing.copy(FORWARD).applyQuaternion(quat).setY(0);
    if (this.facing.lengthSq() < 1e-4) this.facing.set(0, 0, -1);
    this.facing.normalize();
    const m = this.sign.mesh;
    m.position.copy(head).addScaledVector(this.facing, SIGN_DISTANCE * Math.cos(0.47));
    m.position.y += SIGN_DISTANCE * Math.sin(0.47);
    m.lookAt(head);
    this.sign.show(FIREWORKS_UNTIL - SIGN_AT + 1);
    const { audio } = this.destruction;
    const x = head.x + this.facing.x * 8;
    const z = head.z + this.facing.z * 8;
    audio.play('boom', x, head.y + 6, z, 1.4, 0.8);
    audio.play('fanfare', x, head.y + 4, z, 0.9, 1 / audio.tempo);
  }

  private launch(): void {
    const s = this.shells.find((k) => !k.live);
    if (!s) return;
    const out = rand(48, 84);
    ray.copy(this.facing).applyAxisAngle(UP, rand(-0.85, 0.85)).multiplyScalar(out);
    this.body.viewer.getWorldPosition(head);
    s.live = true;
    s.x = head.x + ray.x;
    s.z = head.z + ray.z;
    s.left = rand(0.7, 0.95);
    const top = out * rand(0.3, 0.95);
    s.vy = 34;
    s.y = Math.max(1, top - s.vy * s.left);
    s.trail = 0;
    s.size = rand(0.8, 1.35);
    this.destruction.audio.play('launch', s.x, s.y, s.z, 1.2, 1.7);
  }

  private stepShells(dt: number): void {
    const { fx, audio } = this.destruction;
    for (const s of this.shells) {
      if (!s.live) continue;
      s.y += s.vy * dt;
      s.left -= dt;
      s.trail -= dt;
      if (s.trail <= 0) {
        s.trail = 0.045;
        fx.spark(s.x, s.y, s.z, 1.5);
      }
      if (s.left > 0) continue;
      s.live = false;
      const a = (Math.random() * PAINT.length) | 0;
      fx.firework(s.x, s.y, s.z, s.size, PAINT[a], PAINT[(a + 1 + ((Math.random() * (PAINT.length - 1)) | 0)) % PAINT.length]);
      audio.play('boom', s.x, s.y, s.z, 2.4, 1.7);
      audio.play('crack', s.x, s.y, s.z, 1.6, 1.4);
    }
  }

  // --------------------------------------------------------------- results

  /** Add up the run and keep the bests. */
  private count(game: Entity): void {
    this.counted = true;
    const speedBonus = Math.round(Math.max(0, PAR_SECONDS - this.seconds)) * PER_SECOND;
    const shotBonus = Math.max(0, PAR_SHOTS - this.shots) * PER_SHOT;
    const score = Math.round(game.getValue(GameState, 'score') ?? 0) + speedBonus + shotBonus;
    this.destruction.award(speedBonus + shotBonus);
    const newScore = score > this.best.score;
    const newTime = this.best.seconds === 0 || Math.floor(this.seconds) < Math.floor(this.best.seconds);
    if (newScore) this.best.score = score;
    if (newTime) this.best.seconds = this.seconds;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.best));
    } catch {
      // See load().
    }
    this.results = {
      score, speedBonus, shotBonus, newScore, newTime,
      seconds: this.seconds, shots: this.shots, tonnes: game.getValue(GameState, 'tonnes') ?? 0,
      bestScore: this.best.score, bestSeconds: this.best.seconds,
    };
  }

  private open(): void {
    const r = this.results!;
    this.stage = 'page';
    this.opened = 0;
    this.closing = 0;
    this.pointed = false;
    this.pressed = true;
    this.trigger = true;
    // The page has the same title.
    this.sign.dismiss();
    this.inWorld = this.body.immersive;
    this.page.draw(r, this.inWorld
      ? { rebuild: 'Hold X to rebuild', stay: 'Fire to keep smashing', key: '' }
      : { rebuild: 'Hold R to rebuild', stay: 'Click to keep smashing', key: 'Y' });
    this.page.update(0, false, this.inWorld);
    if (this.inWorld) {
      this.place();
      this.page.mesh.visible = true;
    } else {
      document.body.classList.add('results');
      this.frame?.setAttribute('aria-label',
        `Total demolition! Score ${r.score}, best ${r.bestScore}. Time ${clock(r.seconds)}, best ${clock(r.bestSeconds)}. `
        + `${Math.round(r.tonnes)} tonnes, ${r.shots} shots. Hold R to rebuild. Press Y to try more WebXR experiences at yellkell.com.`);
    }
    this.body.viewer.getWorldPosition(head);
    this.destruction.audio.play('crack', head.x, head.y, head.z, 0.6, 0.8);
    this.body.pulse('right', 0.5, 60);
  }

  /** Stand the page in front of the player, turned aside or brought nearer if something is in the way. */
  private place(): void {
    this.body.viewer.getWorldPosition(head);
    this.body.viewer.getWorldQuaternion(quat);
    look.copy(FORWARD).applyQuaternion(quat).setY(0);
    if (look.lengthSq() < 1e-4) look.copy(this.facing);
    look.normalize();
    let room = 0;
    let turn = 0;
    for (const a of [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4]) {
      const free = this.clearance(a);
      if (free <= room + 0.02) continue;
      room = free;
      turn = a;
      if (free >= 1) break;
    }
    const k = Math.max(0.4, Math.min(1, room));
    spot.copy(look).applyAxisAngle(UP, turn);
    const m = this.page.mesh;
    m.position.copy(head).addScaledVector(spot, READING * k);
    m.lookAt(head);
    m.userData.size = k;
    m.scale.setScalar(0.001);
  }

  /** Share of the way to the page that is free of obstacles, 1 when all of it is. */
  private clearance(turn: number): number {
    spot.copy(look).applyAxisAngle(UP, turn);
    let free = 1;
    for (let i = 0; i < 5; i++) {
      const across = i === 4 ? 0 : ((i & 1) - 0.5) * PANEL_W;
      const up = i === 4 ? 0 : ((i >> 1) - 0.5) * PANEL_H;
      ray.copy(spot).multiplyScalar(READING);
      ray.x -= spot.z * across;
      ray.z += spot.x * across;
      ray.y += up;
      const far = ray.length();
      ray.divideScalar(far);
      if (this.destruction.raycast(head.x, head.y, head.z, ray.x, ray.y, ray.z, far + 0.2, this.hit)) free = Math.min(free, (this.hit.distance - 0.2) / far);
    }
    return free;
  }

  private pulled(): boolean {
    return this.body.immersive ? !!this.input.xr.gamepads.right?.getSelecting() : this.body.mouse.fire;
  }

  private stepPage(dt: number): void {
    // Leaving VR, pausing or walking away puts the page away.
    this.body.viewer.getWorldPosition(head);
    if (this.inWorld !== this.body.immersive || (this.inWorld && head.distanceTo(this.page.mesh.position) > LEAVE_BEHIND)) {
      this.close();
      return;
    }
    this.opened += dt;
    if (this.inWorld) {
      const t = this.opened / 0.28;
      const pop = t < 0.6 ? (t / 0.6) * 1.08 : t < 1 ? 1.08 - ((t - 0.6) / 0.4) * 0.08 : 1;
      this.page.mesh.scale.setScalar(Math.max(0.001, pop * (this.page.mesh.userData.size as number)));
      this.point();
    }
    this.page.update(this.hold, this.pointed, this.inWorld);
    const now = this.pulled();
    const fresh = now && !this.pressed;
    this.pressed = now;
    // Too soon to have been read: it was probably meant for the city.
    if (this.opened < 0.8) return;
    if (!this.inWorld && this.body.keys.has('KeyY')) this.visit();
    else if (fresh && this.pointed) this.visit();
    else if (fresh) this.close();
  }

  /** Follow the right hand across the page. */
  private point(): void {
    const hand = this.player.raySpaces.right;
    const m = this.page.mesh;
    m.updateMatrixWorld(true);
    m.worldToLocal(hand.getWorldPosition(spot));
    hand.getWorldQuaternion(quat);
    m.worldToLocal(hand.getWorldPosition(tmp).add(ray.copy(FORWARD).applyQuaternion(quat))).sub(spot);
    const k = -spot.z / tmp.z;
    const x = spot.x + tmp.x * k;
    const y = spot.y + tmp.y * k;
    const on = k > 0 && Number.isFinite(k) && Math.abs(x) < PANEL_W / 2 && Math.abs(y) < PANEL_H / 2;
    this.dot.visible = on;
    if (on) this.dot.position.set(x, y, 0.004);
    // Beam from the fist to the dot, or just ahead when pointing past the page.
    hand.getWorldPosition(spot).addScaledVector(ray, 0.07);
    this.beam.position.copy(spot);
    this.beam.lookAt(tmp.copy(spot).sub(ray));
    const reach = on ? m.localToWorld(tmp.set(x, y, 0.004)).distanceTo(spot) : 1.6;
    this.beam.scale.set(1, 1, reach);
    this.beam.visible = true;
    const was = this.pointed;
    this.pointed = on && ResultsPage.onLink(x, y);
    if (this.pointed && !was) this.body.pulse('right', 0.3, 25);
  }

  /** On to yellkell.com: a new tab on desktop, and out of VR first in a headset. */
  private visit(): void {
    this.close();
    if (!this.body.immersive) {
      this.body.keys.clear();
      this.openSite(false);
      return;
    }
    const session = this.renderer.xr.getSession();
    session?.addEventListener('end', () => this.openSite(true), { once: true });
    void session?.end();
  }

  /** Swapped out by the tests. */
  openSite = (here: boolean): void => {
    if (here) window.location.assign(SITE);
    else window.open(SITE, '_blank', 'noopener');
  };

  private close(): void {
    this.stage = 'after';
    this.dot.visible = this.beam.visible = false;
    document.body.classList.remove('results');
    this.closing = this.page.mesh.visible ? 0.16 : 0;
    this.body.viewer.getWorldPosition(head);
    this.destruction.audio.play('zip', head.x, head.y, head.z, 0.5);
  }

  private shrink(dt: number): void {
    this.closing -= dt;
    this.page.mesh.scale.multiplyScalar(Math.max(0.05, 1 - dt * 14));
    if (this.closing <= 0) this.hidePage();
  }

  private hidePage(): void {
    this.closing = 0;
    this.trigger = this.trigger && this.pulled();
    this.page.mesh.visible = this.dot.visible = this.beam.visible = false;
    document.body.classList.remove('results');
  }
}

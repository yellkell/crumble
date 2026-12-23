import { Group, type Material, Mesh, Vector3 } from '@iwsdk/core';
import { makeHull } from '../city/geo.js';
import * as Arsenal from './arsenal.js';

interface Eye {
  look: Group;
  upper: Mesh;
  lower: Mesh;
  pupil: Mesh;
  brow: Mesh;
  side: number;
}

/** Lid angles in radians: 0 is half shut, larger magnitudes roll the lid back out of the way. */
const REST = 0.62;
const WIDE = 1.5;
const SQUINT = 0.16;
const target = new Vector3();

/** Distance of a resting eye from the tank's centre line, and how far its socket's rim lies below its middle. */
const OUT = Math.hypot(Arsenal.EYE.x, Arsenal.EYE.y);
const RIM = OUT - Arsenal.SOCKET_TOP;
const SHELL = Arsenal.EYE.r + 0.003;
/** Squared radius of the circle where the resting eye meets the rim. */
const SEAT = SHELL * SHELL - RIM * RIM;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 before `from`, 1 after `to`, smooth between. */
const ramp = (t: number, from: number, to: number) => {
  const x = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return x * x * (3 - 2 * x);
};

/**
 * The bazooka's eyes. They watch whoever holds it, blink and glance about, and
 * on firing they pop wide open, shiver, then narrow as the smoke clears.
 */
export class Eyes {
  private readonly eyes: Eye[] = [];
  /** Seconds since the last shot. */
  private since = 9;
  private blinkIn = 2;
  private blink = 1;
  private glanceIn = 3;
  private readonly glance = new Vector3();
  /** 0 to 1, for tests. */
  shock = 0;

  constructor(parent: Group, comic: Material, outline: Material) {
    const ball = Arsenal.eyeball();
    const lid = Arsenal.eyelid();
    const pupil = Arsenal.pupil();
    const brow = Arsenal.brow();
    const ink = makeHull(Arsenal.eyeShell());
    for (const side of [-1, 1]) {
      const look = new Group();
      look.position.set(side * Arsenal.EYE.x, Arsenal.EYE.y, Arsenal.EYE.z);
      const eye: Eye = {
        look, side,
        upper: new Mesh(lid, comic), lower: new Mesh(lid, comic), pupil: new Mesh(pupil, comic), brow: new Mesh(brow, comic),
      };
      eye.pupil.position.z = Arsenal.EYE.r * 0.945;
      look.add(new Mesh(ball, comic), new Mesh(ink, outline), eye.upper, eye.lower, eye.pupil, eye.brow);
      parent.add(look);
      this.eyes.push(eye);
    }
  }

  startle(): void {
    this.since = 0;
    this.blink = 1;
  }

  update(dt: number, viewer: Vector3): void {
    this.since += dt;
    const t = this.since;
    const shock = ramp(t, -0.03, 0.03) * (1 - ramp(t, 0.24, 0.42));
    const squint = ramp(t, 0.34, 0.5) * (1 - ramp(t, 0.95, 1.4));
    this.shock = shock;

    this.blinkIn -= dt;
    if (this.blinkIn < 0) {
      this.blinkIn = 1.6 + Math.random() * 3.6;
      this.blink = 0;
    }
    this.blink = Math.min(1, this.blink + dt * 5.5);
    const shut = Math.sin(this.blink * Math.PI) * (1 - shock);

    // Now and then they check the target, but mostly they watch you.
    this.glanceIn -= dt;
    if (this.glanceIn < 0) {
      const away = this.glance.lengthSq() === 0 && Math.random() < 0.45;
      this.glanceIn = away ? 0.35 : 1.2 + Math.random() * 2.5;
      if (away) this.glance.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.4) * 0.3, 0);
      else this.glance.set(0, 0, 0);
    }
    const shiver = shock * 0.02;
    for (const e of this.eyes) {
      target.copy(viewer).addScaledVector(this.glance, 1 - Math.max(shock, squint));
      target.x += (Math.random() - 0.5) * shiver;
      target.y += (Math.random() - 0.5) * shiver;
      // A bigger eye has to stand further out to sit on the same rim, or it swallows its socket.
      const size = 1 + shock * 0.3 - squint * 0.04;
      const lift = Math.sqrt(Math.max(0, (SHELL * size) ** 2 - SEAT)) - RIM;
      e.look.scale.setScalar(size);
      e.look.position.x = e.side * Arsenal.EYE.x * (1 + lift / OUT);
      e.look.position.y = Arsenal.EYE.y * (1 + lift / OUT);
      e.look.lookAt(target);
      const top = mix(mix(mix(REST, WIDE, shock), SQUINT, squint), -0.12, shut);
      const low = mix(mix(mix(1.25, WIDE, shock), 0.42, squint), 0.12, shut);
      e.upper.rotation.set(-top, 0, 0);
      // The same half shell turned upside down.
      e.lower.rotation.set(low, 0, Math.PI);
      const p = mix(mix(1, 0.5, shock), 0.82, squint);
      e.pupil.scale.set(p, p, 1);
      e.brow.position.y = Arsenal.EYE.r * mix(mix(1.02, 1.5, shock), 0.72, squint) - shut * 0.006;
      e.brow.rotation.z = e.side * mix(mix(0.34, -0.3, shock), 0.46, squint);
    }
  }
}

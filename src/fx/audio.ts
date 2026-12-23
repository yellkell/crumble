import { type Object3D, Vector3 } from '@iwsdk/core';

type Name = 'boom' | 'rumble' | 'crack' | 'glass' | 'launch' | 'creak' | 'zip' | 'click' | 'beep' | 'fanfare';

const SPEED_OF_SOUND = 343;
const fwd = new Vector3();
const up = new Vector3();
const pos = new Vector3();

/** Every sound is synthesised at start-up, so nothing is downloaded. */
export class Audio {
  private ctx?: AudioContext;
  private master?: GainNode;
  private readonly buffers = new Map<Name, AudioBuffer>();
  private voices = 0;
  /** Playback speed for sounds started from now on: below 1 during slow motion. */
  tempo = 1;
  private readonly last = new Map<Name, number>();

  /** Browsers only allow audio after a user gesture. */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 7;
    this.master = ctx.createGain();
    this.master.gain.value = 0.85;
    this.master.connect(comp).connect(ctx.destination);
    this.synth();
  }

  private make(name: Name, seconds: number, fn: (t: number, i: number) => number): void {
    const rate = 24000;
    const n = Math.floor(seconds * rate);
    const buf = this.ctx!.createBuffer(1, n, rate);
    const d = buf.getChannelData(0);
    let peak = 0.001;
    for (let i = 0; i < n; i++) {
      d[i] = fn(i / rate, i);
      peak = Math.max(peak, Math.abs(d[i]));
    }
    for (let i = 0; i < n; i++) d[i] /= peak;
    this.buffers.set(name, buf);
  }

  private synth(): void {
    const white = () => Math.random() * 2 - 1;
    const sin = (f: number, t: number) => Math.sin(6.2832 * f * t);
    let a = 0;
    let b = 0;
    this.make('boom', 2.6, (t) => {
      const cut = 0.02 + 0.5 * Math.exp(-t * 9);
      a += (white() - a) * cut;
      b += (a - b) * 0.35;
      const thump = Math.sin(6.2832 * (34 * t + 9 * (1 - Math.exp(-t * 14)))) * Math.exp(-t * 3.4);
      return Math.tanh((b * 3.4 * Math.exp(-t * 2.4) + thump * 1.1) * 1.9);
    });
    a = b = 0;
    let gate = 0;
    this.make('rumble', 4.2, (t) => {
      a += (white() - a) * 0.035;
      if (Math.random() < 0.0016) gate = 1;
      gate *= 0.9985;
      b += (white() * gate - b) * 0.22;
      return (a * 3.2 + b * 0.8) * Math.min(1, t * 5) * Math.exp(-t * 0.95);
    });
    a = 0;
    this.make('crack', 0.7, (t) => {
      if (Math.random() < 0.004 * Math.exp(-t * 3)) gate = 1;
      gate *= 0.993;
      a += (white() - a) * 0.4;
      return a * (Math.exp(-t * 22) * 1.5 + gate * 0.6 * Math.exp(-t * 4));
    });
    const pings = Array.from({ length: 26 }, () => [Math.random() ** 2 * 0.55, 2200 + Math.random() * 6000, 14 + Math.random() * 30]);
    this.make('glass', 1.1, (t) => {
      let s = white() * Math.exp(-t * 34) * 0.9;
      for (const [t0, f, k] of pings) if (t > t0) s += sin(f, t - t0) * Math.exp(-(t - t0) * k) * 0.22;
      return s;
    });
    a = b = 0;
    this.make('launch', 0.9, (t) => {
      a += (white() - a) * (0.08 + 0.4 * Math.exp(-t * 6));
      return a * (Math.exp(-t * 5) * 1.4) + sin(70 - 30 * t, t) * Math.exp(-t * 16);
    });
    let ph = 0;
    this.make('creak', 1.5, (t) => {
      const f = 88 + 46 * Math.sin(t * 5.1) + 30 * Math.sin(t * 13);
      ph += f / 24000;
      const saw = (ph % 1) * 2 - 1;
      a += (saw * (0.6 + 0.4 * white()) - a) * 0.16;
      return a * Math.min(1, t * 8) * Math.exp(-t * 2) * (0.6 + 0.4 * sin(17, t));
    });
    this.make('zip', 0.35, (t) => (sin(500 + 1500 * t, t) * 0.4 + white() * 0.35) * Math.exp(-t * 9));
    this.make('click', 0.06, (t) => white() * Math.exp(-t * 130) + sin(900, t) * Math.exp(-t * 90));
    this.make('beep', 0.12, (t) => sin(1250, t) * Math.min(1, t * 200) * Math.exp(-t * 18));
    // Three quick stabs and a held chord, in buzzy cartoon brass.
    const stabs: [number, number, number[]][] = [
      [0, 0.13, [392, 494]], [0.16, 0.13, [392, 494]], [0.32, 0.13, [392, 494]], [0.5, 1.5, [262, 523, 659, 784]],
    ];
    a = 0;
    this.make('fanfare', 2.1, (t) => {
      let s = 0;
      for (const [at, long, notes] of stabs) {
        const u = t - at;
        if (u < 0 || u > long) continue;
        const level = Math.min(1, u * 60, (long - u) * 14) * (0.7 + 0.3 * Math.exp(-u * 6));
        for (const f of notes) s += ((((u * f * (1 + 0.004 * Math.sin(u * 34))) % 1) * 2 - 1) * level) / notes.length;
      }
      a += (s - a) * 0.34;
      return a;
    });
  }

  setListener(head: Object3D): void {
    if (!this.ctx) return;
    head.getWorldPosition(pos);
    head.getWorldDirection(fwd);
    // Cameras already report -Z; plain groups (the XR head) report +Z.
    if (!('isCamera' in head)) fwd.negate();
    up.set(0, 1, 0);
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = pos.x;
      l.positionY.value = pos.y;
      l.positionZ.value = pos.z;
      l.forwardX.value = fwd.x;
      l.forwardY.value = fwd.y;
      l.forwardZ.value = fwd.z;
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0);
    }
  }

  /** Positional one-shot. Far-off sounds arrive late, as they would outdoors. */
  play(name: Name, x: number, y: number, z: number, gain = 1, rate = 1, minGap = 0): void {
    const ctx = this.ctx;
    const buffer = this.buffers.get(name);
    if (!ctx || !buffer || this.voices > 26) return;
    const now = ctx.currentTime;
    if (now - (this.last.get(name) ?? -9) < minGap) return;
    this.last.set(name, now);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate * this.tempo * (0.92 + Math.random() * 0.16);
    const g = ctx.createGain();
    g.gain.value = gain;
    const p = ctx.createPanner();
    p.panningModel = 'equalpower';
    p.refDistance = 9;
    p.rolloffFactor = 0.9;
    p.positionX.value = x;
    p.positionY.value = y;
    p.positionZ.value = z;
    src.connect(g).connect(p).connect(this.master!);
    this.voices++;
    src.onended = () => {
      this.voices--;
      p.disconnect();
    };
    src.start(now + Math.hypot(x - pos.x, y - pos.y, z - pos.z) / SPEED_OF_SOUND);
  }
}

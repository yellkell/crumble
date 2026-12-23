import { BufferAttribute, BufferGeometry, IcosahedronGeometry, Matrix4, SphereGeometry } from '@iwsdk/core';
import { at, GeoBuilder, S } from '../city/geo.js';

type V3 = [number, number, number];

/**
 * Hand-held gear, modelled like toys from a comic panel: fat tubes, primary
 * colours. Everything points down -Z and sits on the grip.
 */
const YELLOW = 0xffc400;
const RED = 0xe8303f;
const NAVY = 0x27348b;
const CYAN = 0x2fb4ff;
const WHITE = 0xffffff;
const PINK = 0xff5fa2;
const DARK = 0x2a2440;
const BORE = 0x150d24;
const ORANGE = 0xff7a1a;
const CHROME = 0xe4ecff;

/** Lathe axis turned to face forward: profile heights become metres ahead of (x, y, z). */
const ahead = (x = 0, y = 0, z = 0) => new Matrix4().makeRotationX(-Math.PI / 2).setPosition(x, y, z);
const towardsPlayer = (x = 0, y = 0, z = 0) => new Matrix4().makeRotationX(Math.PI / 2).setPosition(x, y, z);
/** Extruded outlines drawn side-on: x is forward, y is up. */
const sideOn = (x = 0) => new Matrix4().makeRotationY(Math.PI / 2).setPosition(x, 0, 0);

const ball = (g: GeoBuilder, r: number, p: V3, color: number, kind: number = S.Smooth) =>
  g.add(new IcosahedronGeometry(r, 2), at(...p), color, kind);

/** Lines of lettering wrapped round both flanks of a tube of radius `r` centred on (0, y). */
function flank(g: GeoBuilder, lines: string[], size: number, r: number, y: number, z: number, tilt: number): void {
  const step = (size * 1.45) / r;
  for (const s of [1, -1]) {
    lines.forEach((line, i) => {
      const from = g.mark;
      g.text(line, size, 0, 0, 0, WHITE, { depth: 0.004, gap: 0.24 });
      const up = tilt + ((lines.length - 1) / 2 - i) * step;
      g.apply(from, new Matrix4().makeTranslation(0, y, z)
        .multiply(new Matrix4().makeRotationZ(s * up))
        .multiply(new Matrix4().makeRotationY(s * Math.PI / 2).setPosition(s * r, 0, 0)));
    });
  }
}

/** Cartoon glove wrapped round a pistol grip, forefinger on the trigger. */
function glove(g: GeoBuilder, left: boolean): void {
  const from = g.mark;
  const c = WHITE;
  g.soft(0.052, 0.112, 0.088, 0.018, 0.036, -0.112, 0.022, c, S.Smooth, [0.2, 0, 0]);
  const fingers: V3[][] = [
    [[0.045, -0.095, 0.0], [0.034, -0.098, -0.042], [-0.004, -0.1, -0.052], [-0.034, -0.1, -0.026]],
    [[0.045, -0.124, 0.008], [0.034, -0.128, -0.036], [-0.004, -0.13, -0.046], [-0.034, -0.129, -0.02]],
    [[0.043, -0.152, 0.018], [0.032, -0.157, -0.024], [-0.004, -0.159, -0.034], [-0.032, -0.157, -0.01]],
    [[0.046, -0.066, 0.004], [0.042, -0.064, -0.05], [0.012, -0.068, -0.078]],
    [[0.03, -0.056, 0.05], [-0.018, -0.046, 0.044], [-0.036, -0.05, 0.004]],
  ];
  for (const f of fingers) {
    g.tube(f, 0.0155, 8, c, S.Smooth, 10);
    ball(g, 0.0155, f[0], c);
    ball(g, 0.0155, f[f.length - 1], c);
  }
  // Three stitched ribs on the back of the hand, then a fat rolled cuff.
  for (const y of [-0.09, -0.115, -0.14]) g.soft(0.008, 0.009, 0.05, 0.003, 0.063, y, 0.016, NAVY, S.Smooth, [0.2, 0, 0]);
  g.lathe([[0.04, -0.01], [0.046, 0.03], [0.058, 0.05], [0.064, 0.07], [0.06, 0.088], [0.05, 0.092], [0, 0.092]], 16, 0, 0, 0, RED, S.Smooth,
    new Matrix4().makeRotationX(1.95).setPosition(0.022, -0.135, 0.05));
  if (left) g.apply(from, new Matrix4().makeScale(-1, 1, 1));
}

function pistolGrip(g: GeoBuilder, trigger: number): void {
  g.extrude([[-0.05, -0.182], [0.0, -0.19], [0.036, -0.06], [0.03, -0.03], [-0.032, -0.03]], 0.04, sideOn(), NAVY, S.Smooth)
    .tube([[0, -0.052, -0.03], [0, -0.105, -0.046], [0, -0.108, -0.09], [0, -0.056, -0.112]], 0.007, 6, NAVY, S.Smooth, 12)
    .soft(0.012, 0.036, 0.014, 0.004, 0, -0.072, -0.068, trigger, S.Paint, [0.3, 0, 0]);
}

/** Outline of the bazooka's tank: radius against metres ahead of the grip. */
const TANK: [number, number][] = [[0.066, -0.37], [0.076, -0.3], [0.08, -0.12], [0.086, 0.04], [0.098, 0.16], [0.101, 0.23], [0.095, 0.29]];

function tankRadius(ahead: number): number {
  for (let i = 1; i < TANK.length; i++) {
    const [r0, h0] = TANK[i - 1];
    const [r1, h1] = TANK[i];
    if (ahead <= h1) return r0 + (r1 - r0) * Math.max(0, (ahead - h0) / (h1 - h0));
  }
  return TANK[TANK.length - 1][0];
}

/**
 * One painted flame licking back along the tank. Angles run clockwise from
 * the top; `lift` stacks the ink, yellow and orange layers.
 */
function flame(g: GeoBuilder, angle: number, from: number, to: number, half: number, curl: number, lift: number, color: number): void {
  const LONG = 13;
  const WIDE = 4;
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= LONG; i++) {
    const t = i / LONG;
    const h = from + (to - from) * t;
    const r = tankRadius(h) + lift;
    // Pinched where it leaves the front, fat in the belly, then a whipped tip.
    const w = half * (t < 0.3 ? 0.82 + 0.6 * t : Math.cos(((t - 0.3) / 0.7) * Math.PI / 2) ** 0.8);
    const mid = angle + curl * Math.sin(t * 4.4) * t;
    for (let k = 0; k <= WIDE; k++) {
      const a = mid + w * ((k / WIDE) * 2 - 1);
      pos.push(Math.sin(a) * r, Math.cos(a) * r, -h);
      nor.push(Math.sin(a), Math.cos(a), 0);
    }
  }
  const row = WIDE + 1;
  for (let i = 0; i < LONG; i++) {
    for (let k = 0; k < WIDE; k++) {
      const a = i * row + k;
      // Rows run backwards, so this order faces outwards.
      idx.push(a, a + row, a + row + 1, a, a + row + 1, a + 1);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  geo.setIndex(idx);
  g.add(geo, null, color, S.Decal);
}

/** Where the gauge sits: out on a stalk, clear of the tank and its pipes. */
export const GAUGE = { x: -0.122, y: 0.092, z: 0.06, tilt: -0.42, size: 0.76 };
const onGauge = (z = 0) => new Matrix4().makeRotationX(GAUGE.tilt).setPosition(GAUGE.x, GAUGE.y, GAUGE.z)
  .multiply(new Matrix4().makeScale(GAUGE.size, GAUGE.size, GAUGE.size)).multiply(new Matrix4().makeTranslation(0, 0, z));

/** Eye socket centre (mirrored across x) and eyeball radius. */
export const EYE = { x: 0.079, y: 0.103, z: -0.215, r: 0.046 };
/** How far the sockets' rims stand from the tank's centre line. */
export const SOCKET_TOP = 0.112;

/** Eyeball with its iris at +Z. */
export const eyeball = (): BufferGeometry => {
  const g = new GeoBuilder();
  g.add(new SphereGeometry(EYE.r, 22, 14), null, WHITE, S.Smooth);
  const disc = (r: number, turn: number, color: number) => g.add(new SphereGeometry(r, 22, 4, 0, Math.PI * 2, 0, turn), towardsPlayer(), color, S.Letter);
  disc(EYE.r + 0.0006, 0.64, BORE);
  disc(EYE.r + 0.0012, 0.56, 0x35e0c8);
  return g.build();
};

/** Black dome with a glint, proud of the eyeball so it can shrink and grow. Its base is at z = 0. */
export const pupil = (): BufferGeometry => new GeoBuilder()
  .lathe([[0.0165, 0], [0.0145, 0.0026], [0.008, 0.0044], [0, 0.0048]], 18, 0, 0, 0, BORE, S.Letter, towardsPlayer())
  .lathe([[0.005, 0.0052], [0, 0.0056]], 10, 0, 0, 0, WHITE, S.Letter, towardsPlayer(-0.0058, 0.0062, 0))
  .build();

/** Half shell over the top of the eye, with a thick ink lash along its rim. */
export const eyelid = (): BufferGeometry => {
  const g = new GeoBuilder();
  g.add(new SphereGeometry(EYE.r + 0.003, 22, 7, 0, Math.PI * 2, 0, Math.PI / 2), null, RED, S.Paint);
  return g.lathe([[EYE.r + 0.0012, 0], [EYE.r + 0.0046, 0], [EYE.r + 0.0046, 0.0042], [EYE.r + 0.0028, 0.0052]], 26, 0, 0, 0, BORE, S.Letter).build();
};

/** Only its ink outline is drawn. */
export const eyeShell = (): BufferGeometry => new GeoBuilder().add(new SphereGeometry(EYE.r + 0.003, 22, 14), null, RED).build();

export const brow = (): BufferGeometry => new GeoBuilder()
  .soft(0.088, 0.019, 0.02, 0.007, 0, 0, 0.034, BORE, S.Smooth)
  .build();

/** Hot-rod shark: flames down the tank, chrome pipes, fins, and a mouth full of teeth. */
export const launcher = (): BufferGeometry => {
  const g = new GeoBuilder()
    .lathe(TANK, 32, 0, 0, 0, RED, S.Paint, ahead())
    // Exhaust bell with fire still in it.
    .lathe([[0.058, -0.4], [0.1, -0.52], [0.124, -0.56], [0.134, -0.555], [0.132, -0.53], [0.112, -0.48], [0.082, -0.4], [0.08, -0.36], [0.07, -0.35]],
      26, 0, 0, 0, CHROME, S.Metal, ahead())
    .lathe([[0, -0.45], [0.074, -0.45]], 22, 0, 0, 0, YELLOW, S.Smooth, ahead())
    .lathe([[0, -0.47], [0.036, -0.462]], 16, 0, 0, 0, WHITE, S.Smooth, ahead())
    .lathe([[0.076, -0.33], [0.09, -0.325], [0.09, -0.295], [0.077, -0.29]], 26, 0, 0, 0, NAVY, S.Metal, ahead());
  // Flames: an ink edge, a yellow tongue and an orange heart for each lick.
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2;
    const tip = [-0.24, -0.06, -0.17, -0.02, -0.26, -0.1, -0.2, -0.04, -0.14][i];
    const curl = i % 2 ? 0.2 : -0.22;
    flame(g, a, 0.3, tip - 0.018, 0.385, curl, 0.0014, BORE);
    flame(g, a, 0.3, tip, 0.325, curl, 0.0026, YELLOW);
    flame(g, a, 0.3, tip + 0.1, 0.17, curl, 0.0038, ORANGE);
  }
  // Jaw: ink gums, dark red throat, two rows of teeth that splay past the lip.
  g.lathe([[0.093, 0.27], [0.112, 0.29], [0.126, 0.33], [0.128, 0.39], [0.118, 0.425], [0.096, 0.43], [0.082, 0.42]], 28, 0, 0, 0, NAVY, S.Paint, ahead())
    .lathe([[0.084, 0.425], [0.072, 0.31], [0, 0.3]], 24, 0, 0, 0, 0xa3123c, S.Smooth, ahead())
    .lathe([[0.127, 0.335], [0.133, 0.345], [0.133, 0.372], [0.127, 0.382]], 28, 0, 0, 0, PINK, S.Paint, ahead());
  for (const row of [0, Math.PI]) {
    for (let i = -3; i <= 3; i++) {
      const long = 0.075 - Math.abs(i) * 0.008;
      g.lathe([[0.021, -0.008], [0.017, 0.02], [0, long]], 8, 0, 0, 0, WHITE, S.Paint,
        new Matrix4().makeRotationZ(row + i * 0.37).multiply(new Matrix4().makeRotationX(-Math.PI / 2 + 0.42).setPosition(0, 0.108, -0.415)));
    }
  }
  for (const s of [-1, 1]) {
    // Sockets for the eyes, which are separate so they can look round.
    g.lathe([[0.034, 0.085], [0.05, 0.092], [0.052, 0.104], [0.0445, SOCKET_TOP]], 18, 0, 0, 0, NAVY, S.Paint,
      new Matrix4().makeRotationZ(-s * Math.atan2(EYE.x, EYE.y)).setPosition(0, 0, EYE.z));
    // Chrome pipes sweeping back off the tank.
    for (const [a, back, w] of [[1.5, 0.27, 0.0145], [1.95, 0.21, 0.0145], [2.4, 0.15, 0.0145]] as const) {
      const at2 = (r: number, h: number): V3 => [s * Math.sin(a) * r, Math.cos(a) * r, h];
      g.tube([at2(0.085, -0.13), at2(0.118, -0.1), at2(0.119, -0.02), at2(0.112, back - 0.07), at2(0.13, back)], w, 8, CHROME, S.Metal, 13);
      const [x, y] = at2(0.13, 0);
      g.lathe([[0.0145, -0.02], [0.0215, 0.006], [0.0215, 0.016], [0.016, 0.016]], 12, 0, 0, 0, NAVY, S.Metal, towardsPlayer(x, y, back))
        .lathe([[0.017, 0.013], [0, 0.013]], 10, 0, 0, 0, ORANGE, S.Smooth, towardsPlayer(x, y, back));
    }
  }
  // Swept fins: a tall one on top, two underneath.
  for (const [turn, tall] of [[0, 0.1], [2.25, 0.075], [-2.25, 0.075]] as const) {
    const from = g.mark;
    g.extrude([[-0.375, 0.07 + tall], [-0.33, 0.066], [-0.12, 0.074], [-0.3, 0.08 + tall]], 0.014, sideOn(), NAVY, S.Paint)
      .extrude([[-0.378, 0.072 + tall], [-0.362, 0.069 + tall * 0.7], [-0.262, 0.079 + tall * 0.78], [-0.299, 0.083 + tall]], 0.018, sideOn(), YELLOW, S.Paint);
    g.apply(from, new Matrix4().makeRotationZ(turn));
  }
  // Ring sight, out past the eyes.
  g.soft(0.012, 0.04, 0.018, 0.004, 0, 0.138, -0.345, NAVY, S.Smooth)
    .lathe([[0.022, -0.005], [0.028, -0.005], [0.028, 0.005], [0.022, 0.005], [0.022, -0.005]], 22, 0, 0, 0, CYAN, S.Paint, ahead(0, 0.18, -0.345))
    .soft(0.046, 0.004, 0.004, 0.001, 0, 0.18, -0.345, NAVY, S.Smooth)
    .soft(0.004, 0.046, 0.004, 0.001, 0, 0.18, -0.345, NAVY, S.Smooth)
    // Shoulder pad and drum bracket.
    .soft(0.07, 0.05, 0.15, 0.016, 0, -0.092, 0.2, DARK, S.Smooth)
    .soft(0.03, 0.06, 0.1, 0.008, 0, -0.105, -0.19, NAVY, S.Smooth)
    // Gauge on its stalk, tipped up to the player's eye.
    .tube([[-0.05, 0.05, 0.03], [-0.085, 0.078, 0.034], [GAUGE.x + 0.004, GAUGE.y - 0.007, GAUGE.z - 0.014]], 0.009, 8, NAVY, S.Metal, 10)
    .lathe([[0, -0.026], [0.03, -0.024], [0.043, -0.006], [0.043, 0.014], [0.037, 0.018], [0.035, 0.008], [0, 0.008]], 24, 0, 0, 0, CHROME, S.Metal,
      onGauge().multiply(towardsPlayer()));
  const face = g.mark;
  g.lathe([[0.0355, 0], [0, 0]], 24, 0, 0, 0, WHITE, S.Smooth, towardsPlayer(0, 0, 0));
  // Red, yellow and green zones the needle sweeps through as the next rocket loads.
  const zones = [RED, RED, RED, YELLOW, YELLOW, YELLOW, 0x3fc65a, 0x3fc65a, 0x3fc65a];
  zones.forEach((c, i) => {
    const [a, b] = [2.1 - (i / 9) * 4.2, 2.1 - ((i + 1) / 9) * 4.2];
    const on = (r: number, t: number): V3 => [-Math.sin(t) * r, Math.cos(t) * r, 0.0012];
    g.plain().quad(on(0.021, a), on(0.021, b), on(0.033, b), on(0.033, a), c, S.Letter);
  });
  g.inked().apply(face, onGauge(0.0085));
  pistolGrip(g, YELLOW);
  glove(g, false);
  return g.build();
};

/** Swings from red to green as the next rocket loads. Turns about its own Z. */
export const needle = (): BufferGeometry => new GeoBuilder()
  .extrude([[-0.0042, -0.008], [0.0042, -0.008], [0.0012, 0.03], [-0.0012, 0.03]], 0.0035, null, BORE, S.Smooth)
  .lathe([[0.008, 0], [0.006, 0.005], [0, 0.006]], 12, 0, 0, 0, RED, S.Smooth, towardsPlayer())
  .build();

/** Ammunition drum with the next rockets poking out. Spins about its own Z. */
export const drum = (): BufferGeometry => {
  const g = new GeoBuilder()
    .lathe([[0, -0.06], [0.07, -0.06], [0.082, -0.048], [0.082, 0.048], [0.07, 0.06], [0, 0.06]], 20, 0, 0, 0, CYAN, S.Paint, ahead())
    .lathe([[0.082, -0.012], [0.087, -0.008], [0.087, 0.008], [0.082, 0.012]], 20, 0, 0, 0, YELLOW, S.Paint, ahead())
    .lathe([[0.02, 0.055], [0.02, 0.07], [0, 0.074]], 10, 0, 0, 0, NAVY, S.Metal, ahead());
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    g.lathe([[0.018, 0.058], [0.018, 0.075], [0.008, 0.095], [0, 0.1]], 10, 0, 0, 0, RED, S.Paint, ahead(Math.sin(a) * 0.049, Math.cos(a) * 0.049, 0));
  }
  return g.build();
};

/** Nose is at -Z. The loaded rocket and the one in flight share this. */
export const rocket = (): BufferGeometry => {
  const g = new GeoBuilder()
    .lathe([[0, -0.2], [0.03, -0.2], [0.042, -0.17], [0.052, -0.08], [0.056, 0.02], [0.054, 0.1]], 16, 0, 0, 0, WHITE, S.Paint, ahead())
    .lathe([[0.054, 0.1], [0.044, 0.17], [0.024, 0.225], [0.008, 0.24], [0, 0.242]], 16, 0, 0, 0, RED, S.Paint, ahead())
    .lathe([[0.054, 0.02], [0.06, 0.025], [0.06, 0.05], [0.055, 0.055]], 16, 0, 0, 0, YELLOW, S.Paint, ahead());
  for (let i = 0; i < 4; i++) {
    const from = g.mark;
    g.extrude([[-0.22, 0.035], [-0.06, 0.035], [-0.15, 0.115], [-0.25, 0.115]], 0.012, sideOn(), RED, S.Paint);
    g.apply(from, new Matrix4().makeRotationZ((i * Math.PI) / 2 + Math.PI / 4));
  }
  return g.build();
};

export const thrower = (): BufferGeometry => {
  const g = new GeoBuilder()
    .lathe([[0, -0.24], [0.05, -0.24], [0.07, -0.222], [0.074, -0.2], [0.074, -0.03]], 22, 0, 0, 0, PINK, S.Paint, ahead(0, 0.02, 0))
    .lathe([[0.074, -0.06], [0.082, -0.055], [0.082, -0.035], [0.074, -0.03]], 22, 0, 0, 0, NAVY, S.Metal, ahead(0, 0.02, 0))
    .lathe([[0.058, 0.1], [0.058, 0.27]], 20, 0, 0, 0, WHITE, S.Paint, ahead(0, 0.02, 0))
    .lathe([[0.058, 0.15], [0.064, 0.155], [0.064, 0.18], [0.058, 0.185]], 20, 0, 0, 0, PINK, S.Paint, ahead(0, 0.02, 0))
    .lathe([[0.058, 0.25], [0.09, 0.29], [0.108, 0.34], [0.108, 0.375], [0.098, 0.39], [0.08, 0.385]], 22, 0, 0, 0, YELLOW, S.Paint, ahead(0, 0.02, 0))
    .lathe([[0.082, 0.386], [0.05, 0.27], [0, 0.27]], 22, 0, 0, 0, BORE, S.Smooth, ahead(0, 0.02, 0))
    // Detonator block with an aerial.
    .soft(0.09, 0.044, 0.11, 0.012, 0, 0.112, 0.1, NAVY, S.Smooth)
    .lathe([[0.03, 0], [0.034, 0.004], [0.034, 0.012], [0.028, 0.016]], 16, 0, 0.134, 0.1, WHITE, S.Metal)
    .tube([[-0.036, 0.08, 0.0], [-0.04, 0.2, -0.01], [-0.044, 0.29, -0.025]], 0.0045, 5, NAVY, S.Metal, 4);
  ball(g, 0.014, [-0.044, 0.296, -0.026], RED, S.Paint);
  flank(g, ['GRAB', '= BOOM'], 0.02, 0.0745, 0.02, 0.137, 0.3);
  pistolGrip(g, YELLOW);
  glove(g, false);
  return g.build();
};

/** Big red button on the thrower's detonator. Sinks when charges go off. */
export const button = (): BufferGeometry => new GeoBuilder()
  .lathe([[0.026, 0], [0.026, 0.014], [0.018, 0.024], [0, 0.028]], 16, 0, 0, 0, RED, S.Paint)
  .build();

/** Revolving cylinder of charges. Spins about its own Z. */
export const cylinder = (): BufferGeometry => {
  const g = new GeoBuilder()
    .lathe([[0, -0.064], [0.086, -0.064], [0.096, -0.054], [0.096, 0.054], [0.086, 0.064], [0, 0.064]], 24, 0, 0, 0, CYAN, S.Paint, ahead());
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.lathe([[0.022, 0.06], [0.022, 0.078], [0, 0.082]], 10, 0, 0, 0, RED, S.Paint, ahead(Math.sin(a) * 0.062, Math.cos(a) * 0.062, 0));
    const from = g.mark;
    g.soft(0.026, 0.01, 0.08, 0.004, 0, 0.096, 0, YELLOW, S.Paint);
    g.apply(from, new Matrix4().makeRotationZ(a + Math.PI / 6));
  }
  return g.build();
};

/** Three sticks of dynamite and an alarm clock. Its back is at z = 0. */
export const charge = (): BufferGeometry => {
  const g = new GeoBuilder();
  for (const [y, z] of [[-0.05, 0.036], [0.05, 0.036], [0, 0.062]] as const) {
    g.lathe([[0, -0.15], [0.032, -0.15], [0.036, -0.14], [0.036, 0.14], [0.032, 0.15], [0, 0.15]], 14, 0, 0, 0, RED, S.Paint,
      new Matrix4().makeRotationZ(Math.PI / 2).setPosition(0, y, z));
    g.lathe([[0.008, 0], [0.006, 0.03], [0, 0.034]], 6, 0, 0, 0, 0xffe9a8, S.Smooth, new Matrix4().makeRotationZ(-Math.PI / 2).setPosition(0.15, y, z));
  }
  for (const x of [-0.085, 0.085]) g.soft(0.024, 0.186, 0.108, 0.01, x, 0, 0.05, YELLOW, S.Paint);
  g.lathe([[0.05, 0], [0.056, 0.006], [0.056, 0.03], [0.048, 0.036], [0.045, 0.03], [0, 0.03]], 18, 0, 0, 0, WHITE, S.Smooth, towardsPlayer(0, 0, 0.09))
    .soft(0.007, 0.034, 0.006, 0.002, 0, 0.012, 0.124, DARK, S.Smooth)
    .soft(0.026, 0.007, 0.006, 0.002, 0.01, 0, 0.124, RED, S.Smooth);
  for (const s of [-1, 1]) ball(g, 0.018, [s * 0.036, 0.05, 0.106], YELLOW, S.Paint);
  return g.build();
};

export const grapple = (): BufferGeometry => {
  const g = new GeoBuilder()
    .soft(0.056, 0.07, 0.19, 0.016, 0, 0.0, 0.0, 0x2f7bff, S.Paint)
    .soft(0.062, 0.02, 0.12, 0.006, 0, 0.042, 0.01, WHITE, S.Paint)
    .lathe([[0.022, 0.08], [0.034, 0.09], [0.034, 0.15], [0.04, 0.156], [0.04, 0.18], [0.03, 0.184], [0.026, 0.17], [0, 0.17]], 16, 0, 0, 0, NAVY, S.Metal, ahead(0, 0.004, 0));
  pistolGrip(g, YELLOW);
  glove(g, true);
  return g.build();
};

/** Cable reel on the grapple's flank. Turns about its own X. */
export const reel = (): BufferGeometry => {
  const side = new Matrix4().makeRotationZ(Math.PI / 2);
  const g = new GeoBuilder()
    .lathe([[0, -0.026], [0.056, -0.026], [0.06, -0.022], [0.06, -0.014], [0.042, -0.012]], 20, 0, 0, 0, YELLOW, S.Paint, side)
    .lathe([[0.042, -0.014], [0.046, -0.008], [0.046, 0.008], [0.042, 0.014]], 20, 0, 0, 0, WHITE, S.Smooth, side)
    .lathe([[0.042, 0.012], [0.06, 0.014], [0.06, 0.022], [0.056, 0.026], [0, 0.026]], 20, 0, 0, 0, YELLOW, S.Paint, side);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    ball(g, 0.0095, [s * 0.026, Math.sin(a) * 0.036, Math.cos(a) * 0.036], NAVY);
  }
  return g.build();
};

/** Three-pronged hook; the prongs open towards -Z. Origin is where the cable ties on. */
export const claw = (): BufferGeometry => {
  const g = new GeoBuilder()
    .lathe([[0, -0.02], [0.014, -0.02], [0.022, 0], [0.022, 0.03], [0.012, 0.046], [0, 0.05]], 12, 0, 0, 0, RED, S.Paint, ahead());
  for (let i = 0; i < 3; i++) {
    const from = g.mark;
    g.tube([[0, 0.012, -0.02], [0, 0.056, -0.04], [0, 0.074, -0.085], [0, 0.05, -0.125]], 0.0095, 7, 0xffe14d, S.Metal, 12);
    ball(g, 0.0095, [0, 0.05, -0.125], 0xffe14d, S.Metal);
    g.apply(from, new Matrix4().makeRotationZ((i / 3) * Math.PI * 2));
  }
  return g.build();
};

/** Case behind the wrist readout: a tilted comic caption box. */
export const readoutCase = (w: number, h: number): BufferGeometry => new GeoBuilder()
  .soft(w + 0.014, h + 0.014, 0.014, 0.005, 0, 0, -0.0085, NAVY, S.Paint)
  .build();

/** Tip of the next rocket, seen in the muzzle. */
export const warhead = (): BufferGeometry => new GeoBuilder()
  .lathe([[0.058, -0.06], [0.058, 0.1]], 16, 0, 0, 0, WHITE, S.Paint, ahead())
  .lathe([[0.058, 0.1], [0.046, 0.17], [0.024, 0.225], [0.008, 0.24], [0, 0.242]], 16, 0, 0, 0, RED, S.Paint, ahead())
  .build();

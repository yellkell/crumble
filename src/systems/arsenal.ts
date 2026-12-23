import { type BufferGeometry, IcosahedronGeometry, Matrix4 } from '@iwsdk/core';
import { at, GeoBuilder, S } from '../city/geo.js';

type V3 = [number, number, number];

/**
 * Hand-held gear, modelled like toys from a comic panel: fat tubes, primary
 * colours, big lettering. Everything points down -Z and sits on the grip.
 */
const YELLOW = 0xffc400;
const RED = 0xe8303f;
const NAVY = 0x27348b;
const CYAN = 0x2fb4ff;
const WHITE = 0xffffff;
const PINK = 0xff5fa2;
const DARK = 0x2a2440;
const BORE = 0x150d24;

/** Lathe axis turned to face forward: profile heights become metres ahead of (x, y, z). */
const ahead = (x = 0, y = 0, z = 0) => new Matrix4().makeRotationX(-Math.PI / 2).setPosition(x, y, z);
const towardsPlayer = (x = 0, y = 0, z = 0) => new Matrix4().makeRotationX(Math.PI / 2).setPosition(x, y, z);
/** Extruded outlines drawn side-on: x is forward, y is up. */
const sideOn = (x = 0) => new Matrix4().makeRotationY(Math.PI / 2).setPosition(x, 0, 0);

const ball = (g: GeoBuilder, r: number, p: V3, color: number, kind: number = S.Smooth) =>
  g.add(new IcosahedronGeometry(r, 2), at(...p), color, kind);

function label(g: GeoBuilder, text: string, size: number, x: number, y: number, z: number): void {
  for (const s of [1, -1]) {
    const from = g.mark;
    g.text(text, size, 0, 0, 0, WHITE, { depth: 0.014, gap: 0.24 });
    g.apply(from, new Matrix4().makeRotationY(s * Math.PI / 2).setPosition(s * x, y, z));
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

export const launcher = (): BufferGeometry => {
  const g = new GeoBuilder()
    // Exhaust bell.
    .lathe([[0, -0.42], [0.05, -0.42], [0.1, -0.54], [0.12, -0.54], [0.126, -0.52], [0.118, -0.49], [0.074, -0.37], [0.082, -0.36], [0.082, -0.32], [0.07, -0.31]],
      22, 0, 0, 0, NAVY, S.Metal, ahead())
    // Tube: yellow back half with a red band, white front half.
    .lathe([[0.07, -0.32], [0.078, -0.31], [0.078, 0.02], [0.07, 0.03]], 22, 0, 0, 0, YELLOW, S.Paint, ahead())
    .lathe([[0.078, -0.29], [0.083, -0.285], [0.083, -0.255], [0.078, -0.25]], 22, 0, 0, 0, RED, S.Paint, ahead())
    .lathe([[0.07, 0.015], [0.09, 0.02], [0.09, 0.06], [0.07, 0.065]], 22, 0, 0, 0, NAVY, S.Metal, ahead())
    .lathe([[0.069, 0.06], [0.069, 0.29]], 22, 0, 0, 0, WHITE, S.Paint, ahead())
    .lathe([[0.069, 0.13], [0.074, 0.135], [0.074, 0.165], [0.069, 0.17]], 22, 0, 0, 0, CYAN, S.Paint, ahead())
    // Muzzle: fat red lip.
    .lathe([[0.069, 0.27], [0.1, 0.3], [0.112, 0.32], [0.112, 0.4], [0.1, 0.425], [0.078, 0.425], [0.074, 0.41]], 22, 0, 0, 0, RED, S.Paint, ahead())
    .lathe([[0.075, 0.415], [0.07, 0.3], [0, 0.3]], 22, 0, 0, 0, BORE, S.Smooth, ahead())
    // Sight on a rail.
    .soft(0.03, 0.022, 0.24, 0.005, 0, 0.086, -0.02, NAVY, S.Smooth)
    .soft(0.062, 0.056, 0.13, 0.012, 0, 0.128, -0.03, CYAN, S.Paint)
    .lathe([[0.024, 0.06], [0.034, 0.066], [0.036, 0.09], [0.028, 0.094], [0.026, 0.08], [0, 0.08]], 16, 0, 0, 0, CYAN, S.Pane, ahead(0, 0.128, -0.03))
    .lathe([[0.022, 0.06], [0.03, 0.064], [0.03, 0.08], [0.024, 0.082], [0.022, 0.074], [0, 0.074]], 16, 0, 0, 0, CYAN, S.Pane, towardsPlayer(0, 0.128, -0.03))
    // Pressure hose.
    .tube([[0.07, 0.02, 0.3], [0.118, 0.05, 0.22], [0.112, 0.055, 0.08], [0.07, 0.03, 0.01]], 0.012, 8, RED, S.Smooth, 18)
    .soft(0.03, 0.04, 0.04, 0.008, 0.08, 0.02, 0.3, NAVY, S.Metal)
    .soft(0.03, 0.04, 0.04, 0.008, 0.08, 0.026, 0.0, NAVY, S.Metal)
    // Shoulder pad and drum bracket.
    .soft(0.07, 0.05, 0.16, 0.016, 0, -0.092, 0.24, DARK, S.Smooth)
    .soft(0.03, 0.06, 0.1, 0.008, 0, -0.075, -0.19, NAVY, S.Smooth)
    // Gauge facing the player.
    .lathe([[0.034, -0.012], [0.04, 0], [0.04, 0.016], [0.034, 0.02], [0.032, 0.014], [0, 0.014]], 18, 0, 0, 0, WHITE, S.Smooth, towardsPlayer(-0.088, 0.066, 0.02));
  label(g, 'BOOM', 0.07, 0.07, -0.004, 0.135);
  pistolGrip(g, RED);
  glove(g, false);
  return g.build();
};

/** Swings from red to green as the next rocket loads. Turns about its own Z. */
export const needle = (): BufferGeometry => new GeoBuilder()
  .extrude([[-0.004, -0.006], [0.004, -0.006], [0.0012, 0.026], [-0.0012, 0.026]], 0.004, null, RED, S.Smooth)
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
    .lathe([[0, -0.2], [0.05, -0.2], [0.07, -0.18], [0.074, -0.1], [0.074, -0.03]], 22, 0, 0, 0, PINK, S.Paint, ahead(0, 0.02, 0))
    .lathe([[0.074, -0.06], [0.082, -0.055], [0.082, -0.035], [0.074, -0.03]], 22, 0, 0, 0, NAVY, S.Metal, ahead(0, 0.02, 0))
    .lathe([[0.058, 0.1], [0.058, 0.27]], 20, 0, 0, 0, WHITE, S.Paint, ahead(0, 0.02, 0))
    .lathe([[0.058, 0.15], [0.064, 0.155], [0.064, 0.18], [0.058, 0.185]], 20, 0, 0, 0, PINK, S.Paint, ahead(0, 0.02, 0))
    .lathe([[0.058, 0.25], [0.09, 0.29], [0.108, 0.34], [0.108, 0.375], [0.098, 0.39], [0.08, 0.385]], 22, 0, 0, 0, YELLOW, S.Paint, ahead(0, 0.02, 0))
    .lathe([[0.082, 0.386], [0.05, 0.27], [0, 0.27]], 22, 0, 0, 0, BORE, S.Smooth, ahead(0, 0.02, 0))
    // Detonator block with an aerial.
    .soft(0.09, 0.044, 0.11, 0.012, 0, 0.112, 0.1, NAVY, S.Smooth)
    .lathe([[0.03, 0], [0.034, 0.004], [0.034, 0.012], [0.028, 0.016]], 16, 0, 0.134, 0.1, WHITE, S.Metal)
    .tube([[-0.036, 0.13, 0.14], [-0.04, 0.22, 0.15], [-0.044, 0.3, 0.165]], 0.0045, 5, NAVY, S.Metal, 4);
  ball(g, 0.014, [-0.044, 0.306, 0.166], RED, S.Paint);
  label(g, 'STICK', 0.05, 0.068, 0.02, 0.115);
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

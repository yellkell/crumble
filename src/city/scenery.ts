import {
  BackSide,
  Color,
  DirectionalLight,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from '@iwsdk/core';
import { GROUND_Y, TREES } from './city.js';
import { DOTS, HAZE, INK } from './comic.js';
import { GeoBuilder, makeHull, S } from './geo.js';
import { SUN_DIR } from './light.js';

export const ROAD = 6;
const FAR = 420;
const CORNER = 2.2;
const KERB = 0.3;

const ROADWAY = 0x7d79b8;
const PAVEMENT = 0xffe0b8;
const KERBSTONE = 0xffffff;

/** Roads, rounded kerbs and pavement, all in one draw call. */
export function buildStreets(material: Material): Mesh {
  const g = new GeoBuilder().plain();
  g.quad([-FAR, 0, FAR], [FAR, 0, FAR], [FAR, 0, -FAR], [-FAR, 0, -FAR], ROADWAY, S.Asphalt);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      // Outline of one block: along the kerb, round the corner, along the other kerb.
      const line: [number, number, number, number][] = [[FAR, ROAD, 0, 1]];
      for (let i = 0; i <= 8; i++) {
        const a = (i / 8) * (Math.PI / 2);
        line.push([ROAD + CORNER - Math.sin(a) * CORNER, ROAD + CORNER - Math.cos(a) * CORNER, Math.sin(a), Math.cos(a)]);
      }
      line.push([ROAD, FAR, 1, 0]);
      const y = GROUND_Y;
      const flip = sx * sz < 0;
      const put = (a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number],
        color: number, kind: number, sides: number) => {
        const w = [a, b, c, d].map(([px, py, pz]): [number, number, number] => [px * sx, py, pz * sz]);
        if (flip) g.quad(w[1], w[0], w[3], w[2], color, kind, sides);
        else g.quad(w[0], w[1], w[2], w[3], color, kind, sides);
      };
      for (let i = 0; i + 1 < line.length; i++) {
        const [ax, az, anx, anz] = line[i];
        const [bx, bz, bnx, bnz] = line[i + 1];
        const inA: [number, number, number] = [ax + anx * KERB, y, az + anz * KERB];
        const inB: [number, number, number] = [bx + bnx * KERB, y, bz + bnz * KERB];
        g.inked();
        put([ax, 0, az], [bx, 0, bz], [bx, y, bz], [ax, y, az], KERBSTONE, S.Stone, 5);
        put([ax, y, az], [bx, y, bz], inB, inA, KERBSTONE, S.Stone, 5);
        g.plain();
        // Pavement inside the bend, fanned from its centre.
        const hub: [number, number, number] = [ROAD + CORNER, y, ROAD + CORNER];
        if (i > 0 && i + 2 < line.length) put(inA, inB, hub, hub, PAVEMENT, S.Paving, 0);
      }
      const k = ROAD + KERB;
      const c = ROAD + CORNER;
      put([FAR, y, k], [c, y, k], [c, y, c], [FAR, y, c], PAVEMENT, S.Paving, 0);
      put([c, y, c], [k, y, c], [k, y, FAR], [c, y, FAR], PAVEMENT, S.Paving, 0);
      put([FAR, y, c], [c, y, c], [c, y, FAR], [FAR, y, FAR], PAVEMENT, S.Paving, 0);
    }
  }
  g.inked();
  // Tree pits.
  for (const [x, z] of TREES) {
    g.box(1.7, 0.06, 1.7, x, GROUND_Y + 0.03, z, 0x3a2f6e, S.Smooth).box(1.4, 0.02, 1.4, x, GROUND_Y + 0.07, z, 0x8a4b2a);
  }
  const mesh = new Mesh(g.build(), material);
  mesh.name = 'streets';
  mesh.renderOrder = 1;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Paint on the road. It lies in the road's own plane, so it is drawn after the
 * road without writing depth and pulled forward by the GPU's depth offset;
 * a few millimetres of real height would flicker in the distance.
 */
export function buildMarkings(material: Material): Mesh {
  const g = new GeoBuilder();
  const white = 0xffffff;
  const yellow = 0xffd21f;
  const flat = (w: number, d: number, x: number, z: number, color: number, y = 0) => g.quad(
    [x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], color, S.Marking,
  );
  for (let i = 0; i < 9; i++) {
    const o = -4.9 + i * 1.22;
    flat(0.66, 2.7, o, 9.7, white);
    flat(0.66, 2.7, o, -9.7, white);
    flat(2.7, 0.66, 9.7, o, white);
    flat(2.7, 0.66, -9.7, o, white);
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 18; i++) {
      const o = s * (15 + i * 6);
      flat(0.22, 3.4, 0, o, yellow);
      flat(3.4, 0.22, o, 0, yellow);
    }
    flat(5.5, 0.4, s * -3, s * 11.8, white);
    flat(0.4, 5.5, s * 11.8, s * 3, white);
  }
  for (const [x, z] of [[-2.6, 4], [3.4, -13], [18, 1.6], [-20, 1.4]]) {
    g.lathe([[0.46, 0], [0, 0]], 20, x, 0, z, 0x5b56a0, S.Smooth).lathe([[0.34, 0], [0, 0]], 20, x, 0, z, 0x8f8ad0, S.Smooth);
  }
  const mesh = new Mesh(g.build(), material);
  mesh.name = 'markings';
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  return mesh;
}

/** Boxes of the outer city: centre x y z, half extents x y z. You can hook, climb and stand on them. */
export const SKYLINE: number[][] = [];
/** Half width of the playable city. Every tower inside it is solid. */
export const EDGE = 125;

/** Indestructible outer city that closes off the streets. */
export function buildBackdrop(material: Material): Mesh {
  SKYLINE.length = 0;
  let solid = true;
  const fill = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    if (solid) SKYLINE.push([x, y, z, w / 2, h / 2, d / 2]);
  };
  const g = new GeoBuilder();
  const palette = [0x5fc8ff, 0xb48cff, 0xff8fbf, 0xffc94d, 0x5fe0c0, 0x7fa4ff, 0xff9a6a, 0xd6a8ff];
  let seed = 77;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const CELLS = [[S.Windows, 3.1, 3.5], [S.WindowsRibbon, 1.5, 3.6], [S.WindowsPier, 1.9, 3.4]] as const;
  const shaft = (x: number, z: number, w: number, d: number, y0: number, h: number, color: number, style: number) => {
    const [kind, cw, ch] = CELLS[style];
    // Whole windows only: sizes snap to the grid, and the pattern starts at each corner.
    const nw = Math.max(2, Math.round(w / cw)) * cw;
    const nd = Math.max(2, Math.round(d / cw)) * cw;
    const nh = Math.max(1, Math.round(h / ch)) * ch;
    const off = Math.floor(rnd() * 40);
    g.facade(nw, nh, nd, x, y0, z, color, kind, off * cw, off * ch);
    fill(nw, nh, nd, x, y0 + nh / 2, z);
    return { nw, nd, top: y0 + nh };
  };
  const tower = (x: number, z: number, w: number, d: number, h: number) => {
    const color = palette[Math.floor(rnd() * palette.length)];
    const style = Math.floor(rnd() * 3);
    const base = 4.6;
    g.box(w + 0.8, base, d + 0.8, x, base / 2, z, 0xfff0cc);
    fill(w + 0.8, base, d + 0.8, x, base / 2, z);
    let { nw, nd, top } = shaft(x, z, w, d, base, h, color, style);
    g.box(nw + 0.9, 0.8, nd + 0.9, x, top + 0.4, z, 0xfff0cc);
    fill(nw + 0.9, 0.8, nd + 0.9, x, top + 0.4, z);
    top += 0.8;
    if (h > 26 && rnd() > 0.35) {
      const upper = shaft(x, z, w * 0.62, d * 0.62, top, h * 0.32, color, style);
      g.box(upper.nw + 0.7, 0.7, upper.nd + 0.7, x, upper.top + 0.35, z, 0xfff0cc);
      fill(upper.nw + 0.7, 0.7, upper.nd + 0.7, x, upper.top + 0.35, z);
      top = upper.top + 0.7;
    }
    const roof = rnd();
    if (roof > 0.72) {
      g.lathe([[1.7, 0], [1.7, 3.4], [2.0, 3.4], [0, 5.2]], 14, x + 1.5, top + 1.4, z, 0xe88a3c, S.Smooth);
      fill(3.2, 5.2, 3.2, x + 1.5, top + 2.6, z);
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.box(0.3, 1.6, 0.3, x + 1.5 + a, top + 0.7, z + b, 0x3a2f6e);
    } else if (roof > 0.4) {
      const hut = x + (rnd() - 0.5) * nw * 0.3;
      g.box(nw * 0.34, 2.8, nd * 0.34, hut, top + 1.4, z, 0xe3dcf5);
      fill(nw * 0.34, 2.8, nd * 0.34, hut, top + 1.4, z);
    }
    if (roof < 0.3 && h > 24) g.box(0.4, 11, 0.4, x, top + 5.5, z, 0x3a2f6e, S.Smooth).box(1.6, 0.3, 0.3, x, top + 8, z, 0x3a2f6e, S.Smooth);
  };
  // Four solid rings to swing through, then one more so the roofs never look out on nothing.
  for (let ring = 0; ring < 5; ring++) {
    solid = ring < 4;
    const size = Math.min(ring, 2);
    for (let i = -8; i <= 8; i++) {
      for (let j = -8; j <= 8; j++) {
        const r = Math.max(Math.abs(i), Math.abs(j));
        if (r !== 4 + ring) continue;
        const x = i * 17 + (rnd() - 0.5) * 3;
        const z = j * 17 + (rnd() - 0.5) * 3;
        if (Math.abs(x) < 15 || Math.abs(z) < 15) continue;
        // Room for the towers that cap the streets.
        if (ring > 2 && Math.min(Math.abs(x), Math.abs(z)) < 28) continue;
        tower(x, z, 12 + rnd() * 3, 12 + rnd() * 3, 13 + size * 11 + rnd() * (18 + size * 16));
      }
    }
  }
  solid = true;
  // Cap the four street ends so the view never runs out to a bare horizon.
  for (const s of [-1, 1]) {
    tower(s * 118, 0, 16, 34, 34);
    tower(0, s * 118, 34, 16, 40);
  }
  const mesh = new Mesh(g.build(), material);
  mesh.name = 'backdrop';
  mesh.renderOrder = 3;
  return mesh;
}

/** Sunburst sky, worked out per pixel by direction so its edges stay sharp. */
export function buildSky(): Mesh {
  const mat = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {
      uSun: { value: SUN_DIR },
      uHaze: { value: new Color(HAZE) },
      uInk: { value: new Color(INK) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSun; uniform vec3 uHaze; uniform vec3 uInk;
      varying vec3 vDir;
      ${DOTS}
      void main() {
        vec3 d = normalize(vDir);
        vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), uSun));
        vec3 up = cross(uSun, side);
        float along = dot(d, uSun);
        vec2 q = vec2(dot(d, side), dot(d, up));
        float ang = acos(clamp(along, -1.0, 1.0));
        // Rays: 14 wedges round the sun, opening with distance.
        float turn = atan(q.y, q.x) / 6.28318 * 14.0;
        float w = 14.0 / 6.28318 * fwidth(ang) / max(sin(ang), 0.02);
        float ray = clamp((abs(fract(turn) - 0.5) - 0.25) / max(w, 1e-4) + 0.5, 0.0, 1.0);
        vec3 deep = vec3(0.0, 0.30, 0.86);
        vec3 light = vec3(0.02, 0.48, 0.96);
        vec3 c = mix(deep, light, ray);
        // Dots thicken towards the horizon until the sky is flat pale blue.
        float el = asin(clamp(d.y, -1.0, 1.0));
        vec2 grid = vec2(atan(d.z, d.x) * cos(clamp(el, 0.0, 1.2)), el);
        c = mix(c, uHaze, dots(grid, 0.021, clamp(1.0 - el / 0.62, 0.0, 1.0)));
        // Sun disc with an ink rim and a dotted corona.
        float px = fwidth(ang);
        c = mix(c, vec3(1.0, 0.86, 0.18), dots(grid, 0.021, clamp(1.0 - (ang - 0.1) / 0.2, 0.0, 1.0)));
        c = mix(c, uInk, 1.0 - smoothstep(0.104 - px, 0.104 + px, ang));
        c = mix(c, vec3(1.0, 0.72, 0.02), 1.0 - smoothstep(0.098 - px, 0.098 + px, ang));
        c = mix(c, vec3(1.0, 0.95, 0.55), 1.0 - smoothstep(0.07 - px, 0.07 + px, length(vec2(q.x + 0.012, q.y - 0.012))));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  // Upper hemisphere only; the ground hides the rest.
  const mesh = new Mesh(new SphereGeometry(480, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2 + 0.1), mat);
  mesh.name = 'sky';
  // Last of the solid things, so it is only worked out where nothing covers it.
  mesh.renderOrder = 5;
  return mesh;
}

/** Cut-out clouds: real shapes with an outline, a long way off. */
export function buildClouds(material: Material, outline: Material): Group {
  const g = new GeoBuilder();
  const puffs: [number, number, number, number][] = [
    [0, 0, 0, 7], [7.5, -1, 1, 5.5], [-7.5, -0.8, -0.5, 5.8], [3.4, 4, -1, 5], [-3.2, 3.2, 1, 4.6], [13, -2.4, 0, 3.8], [-13.4, -2.2, 0, 4],
  ];
  for (const [x, y, z, r] of puffs) {
    g.add(new IcosahedronGeometry(r, r > 4.7 ? 3 : 2), new Matrix4().makeScale(1, 0.86, 0.8).setPosition(x, y, z), 0xffffff, S.Cloud)
      .ball(x, y, z, r * 0.93, r * 0.8, r * 0.74);
  }
  const geo = g.build();
  // Flat-bottomed, the way they are drawn.
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) if (p.getY(i) < -3.4) p.setY(i, -3.4 + (p.getY(i) + 3.4) * 0.08);
  const spots: [number, number, number, number][] = [
    [-0.75, 230, 74, 1.5], [-0.25, 250, 96, 1.9], [0.45, 240, 66, 1.4], [1.25, 260, 88, 1.8], [2.0, 230, 70, 1.5], [2.7, 250, 100, 2.0],
    [3.5, 240, 72, 1.6], [4.2, 255, 92, 1.7], [4.9, 235, 64, 1.3], [-1.3, 260, 110, 1.6],
  ];
  const mesh = new InstancedMesh(geo, material, spots.length);
  const m = new Matrix4();
  const q = new Quaternion();
  const up = new Vector3(0, 1, 0);
  spots.forEach(([a, r, y, s], i) => {
    q.setFromAxisAngle(up, -a + Math.PI / 2 + Math.PI);
    m.compose(new Vector3(Math.cos(a) * r, y, Math.sin(a) * r), q, new Vector3(s, s, s));
    mesh.setMatrixAt(i, m);
  });
  const hull = new InstancedMesh(makeHull(geo), outline, spots.length);
  hull.instanceMatrix = mesh.instanceMatrix;
  mesh.name = 'clouds';
  mesh.renderOrder = hull.renderOrder = 4;
  hull.name = 'ink-clouds';
  mesh.frustumCulled = hull.frustumCulled = false;
  const group = new Group();
  group.name = 'clouds';
  group.add(mesh, hull);
  return group;
}

export function buildSun(mapSize: number): DirectionalLight {
  // Intensity pi makes a surface square to the sun read exactly 1 in the comic shader.
  const sun = new DirectionalLight(0xffffff, Math.PI);
  sun.name = 'sun';
  sun.position.copy(SUN_DIR).multiplyScalar(90).add(new Vector3(-6, 0, -6));
  sun.target.position.set(-6, 0, -6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mapSize, mapSize);
  const c = sun.shadow.camera;
  c.left = c.bottom = -48;
  c.right = c.top = 48;
  c.near = 10;
  c.far = 190;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.06;
  return sun;
}

import {
  type BufferGeometry,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  type Material,
  Matrix4,
  Quaternion,
  Vector3,
} from '@iwsdk/core';
import { makeHull, withShadow } from './geo.js';
import { BAY, KIT, type MeshDef, type MeshName, type Opening, STOREY, WALL_OFFSET } from './kit.js';

export const Kind = {
  Column: 0,
  Slab: 1,
  Wall: 2,
  Glass: 3,
  Decor: 4,
  Roof: 5,
  Sign: 6,
  Prop: 7,
} as const;

export const Status = { Intact: 0, Moving: 1, Gone: 2 } as const;

export interface Building {
  id: number;
  name: string;
  nx: number;
  nz: number;
  floors: number;
  ox: number;
  oz: number;
  /** Piece ids; column [floor][point], slab [level][cell] with level 1..floors. */
  col: Int32Array;
  slab: Int32Array;
  pieces: number[];
  capacity: Float32Array;
  load: Float32Array;
  strain: Float32Array;
  /** Load multiple a column survives. Lower buckles sooner. */
  safety: number;
  overloaded: number;
  dirty: boolean;
  evalIn: number;
  mass: number;
  lost: number;
  down: boolean;
}

interface Batch {
  name: MeshName;
  def: MeshDef;
  mesh: InstancedMesh;
  hull?: InstancedMesh;
  used: number;
  dirtyMin: number;
  dirtyMax: number;
  opening?: Opening;
}

const MAX = 2400;
const m4 = new Matrix4();
const pos = new Vector3();
const scl = new Vector3();
const qua = new Quaternion();
const UP = new Vector3(0, 1, 0);
const tint = new Color();

/**
 * Structure-of-arrays store for every breakable piece, plus the instanced
 * meshes that draw them. Pieces are plain rows rather than ECS entities: there
 * are ~1600 of them and only the few that break loose ever need a rigid body.
 */
export class City {
  count = 0;
  readonly kind = new Uint8Array(MAX);
  readonly status = new Uint8Array(MAX);
  readonly batch = new Uint8Array(MAX);
  readonly inst = new Int32Array(MAX);
  readonly building = new Int16Array(MAX);
  readonly floor = new Int8Array(MAX);
  readonly cell = new Int16Array(MAX);
  readonly attach = new Int32Array(MAX).fill(-1);
  readonly side = new Int8Array(MAX);
  readonly x = new Float32Array(MAX);
  readonly y = new Float32Array(MAX);
  readonly z = new Float32Array(MAX);
  readonly ry = new Float32Array(MAX);
  /** World-aligned half extents. */
  readonly hx = new Float32Array(MAX);
  readonly hy = new Float32Array(MAX);
  readonly hz = new Float32Array(MAX);
  /** Local half extents, used once the piece starts to tumble. */
  readonly lx = new Float32Array(MAX);
  readonly ly = new Float32Array(MAX);
  readonly lz = new Float32Array(MAX);
  readonly mass = new Float32Array(MAX);
  readonly hp = new Float32Array(MAX);
  readonly hp0 = new Float32Array(MAX);
  readonly home = new Float32Array(MAX * 16);
  readonly tint = new Float32Array(MAX * 3);
  readonly batches: Batch[] = [];
  readonly buildings: Building[] = [];
  private readonly byName = new Map<MeshName, number>();
  private readonly pending: { b: number; id: number }[] = [];

  constructor(
    private readonly opaque: Material,
    private readonly glass: Material,
    private readonly outline: Material,
    readonly rubbleCapacity: number,
  ) {}

  private batchOf(name: MeshName): number {
    let b = this.byName.get(name);
    if (b === undefined) {
      b = this.batches.length;
      const def: MeshDef = KIT[name];
      this.batches.push({
        name,
        def,
        mesh: undefined as unknown as InstancedMesh,
        used: 0,
        dirtyMin: Infinity,
        dirtyMax: -1,
        opening: def.opening,
      });
      this.byName.set(name, b);
    }
    return b;
  }

  add(
    name: MeshName, kind: number, x: number, y: number, z: number, ry: number,
    half: [number, number, number], mass: number, hp: number, color = 0xffffff,
    opts: { building?: number; floor?: number; cell?: number; attach?: number; side?: number; scale?: [number, number, number] } = {},
  ): number {
    const id = this.count++;
    const b = this.batchOf(name);
    y += this.batches[b].def.lift ?? 0;
    this.kind[id] = kind;
    this.batch[id] = b;
    this.inst[id] = this.batches[b].used++;
    this.building[id] = opts.building ?? -1;
    this.floor[id] = opts.floor ?? 0;
    this.cell[id] = opts.cell ?? -1;
    this.attach[id] = opts.attach ?? -1;
    this.side[id] = opts.side ?? 0;
    this.x[id] = x;
    this.y[id] = y;
    this.z[id] = z;
    this.ry[id] = ry;
    const c = Math.abs(Math.cos(ry));
    const s = Math.abs(Math.sin(ry));
    this.lx[id] = half[0];
    this.ly[id] = half[1];
    this.lz[id] = half[2];
    this.hx[id] = half[0] * c + half[2] * s;
    this.hy[id] = half[1];
    this.hz[id] = half[0] * s + half[2] * c;
    this.mass[id] = mass;
    this.hp[id] = this.hp0[id] = hp;
    const sc = opts.scale ?? [1, 1, 1];
    m4.compose(pos.set(x, y, z), qua.setFromAxisAngle(UP, ry), scl.set(sc[0], sc[1], sc[2]));
    m4.toArray(this.home, id * 16);
    tint.setHex(color);
    this.tint[id * 3] = tint.r;
    this.tint[id * 3 + 1] = tint.g;
    this.tint[id * 3 + 2] = tint.b;
    this.pending.push({ b, id });
    if (opts.building !== undefined) {
      const bd = this.buildings[opts.building];
      bd.pieces.push(id);
      bd.mass += mass;
    }
    return id;
  }

  /** Create the instanced meshes once every piece has been registered. */
  finish(): InstancedMesh[] {
    const hulls: InstancedMesh[] = [];
    const rubble = [this.batchOf('rubbleA'), this.batchOf('rubbleB')];
    for (const r of rubble) this.batches[r].used = this.rubbleCapacity;
    for (const b of this.batches) {
      const glass = !!b.def.glass;
      const shape = b.def.build();
      if (b.def.lift) shape.translate(0, -b.def.lift, 0);
      const { geometry, range } = this.withStandIn(shape, b.def);
      const mesh = new InstancedMesh(geometry, glass ? this.glass : this.opaque, b.used);
      mesh.name = `city-${b.name}`;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = !glass && b.def.shadow !== false;
      if (range) {
        mesh.onBeforeShadow = () => geometry.setDrawRange(range[0], range[1]);
        mesh.onAfterShadow = () => geometry.setDrawRange(0, range[0]);
      }
      mesh.receiveShadow = !glass;
      if (glass) mesh.renderOrder = 2;
      // Rooms after the walls that mostly hide them.
      if (b.def.shadow === false) mesh.renderOrder = 0.5;
      mesh.setColorAt(0, tint.setHex(0xffffff));
      mesh.instanceMatrix.array.fill(0);
      b.mesh = mesh;
      if (!b.def.outline) continue;
      // The outline shell reads the same instance matrices, so it follows for free.
      const hull = new InstancedMesh(makeHull(shape), this.outline, b.used);
      hull.name = `ink-${b.name}`;
      hull.instanceMatrix = mesh.instanceMatrix;
      hull.frustumCulled = false;
      hulls.push(hull);
      b.hull = hull;
    }
    for (const r of rubble) this.drawUpTo(this.batches[r], 0);
    for (const { b, id } of this.pending) {
      this.batches[b].mesh.setColorAt(
        this.inst[id],
        tint.setRGB(this.tint[id * 3], this.tint[id * 3 + 1], this.tint[id * 3 + 2]),
      );
      this.setMatrix(id, this.home, id * 16);
    }
    this.pending.length = 0;
    return [...this.batches.map((b) => b.mesh), ...hulls];
  }

  private withStandIn(shape: BufferGeometry, def: MeshDef): { geometry: BufferGeometry; range?: [number, number] } {
    if (!def.shadow) return { geometry: shape };
    const proxy = def.shadow().build();
    if (def.lift) proxy.translate(0, -def.lift, 0);
    const { geometry, main, shadow } = withShadow(shape, proxy);
    return { geometry, range: [main, shadow] };
  }

  /** Instances past `n` are not drawn at all. */
  private drawUpTo(b: Batch, n: number): void {
    b.mesh.count = n;
    if (b.hull) b.hull.count = n;
  }

  clearRubble(): void {
    for (let which = 0; which < 2; which++) {
      const batch = this.rubbleBatch(which);
      for (let i = 0; i < this.rubbleCapacity; i++) this.hideInstance(batch, i);
      this.drawUpTo(this.batches[batch], 0);
    }
  }

  rubbleBatch(which: number): number {
    return this.batchOf(which ? 'rubbleB' : 'rubbleA');
  }

  setMatrix(id: number, src: ArrayLike<number>, offset: number): void {
    this.setInstance(this.batch[id], this.inst[id], src, offset);
  }

  setInstance(batch: number, inst: number, src: ArrayLike<number>, offset: number): void {
    const b = this.batches[batch];
    const arr = b.mesh.instanceMatrix.array;
    const o = inst * 16;
    for (let i = 0; i < 16; i++) arr[o + i] = src[offset + i];
    if (inst >= b.mesh.count) this.drawUpTo(b, inst + 1);
    if (inst < b.dirtyMin) b.dirtyMin = inst;
    if (inst > b.dirtyMax) b.dirtyMax = inst;
  }

  hide(id: number): void {
    this.hideInstance(this.batch[id], this.inst[id]);
  }

  hideInstance(batch: number, inst: number): void {
    const b = this.batches[batch];
    b.mesh.instanceMatrix.array.fill(0, inst * 16, inst * 16 + 16);
    if (inst < b.dirtyMin) b.dirtyMin = inst;
    if (inst > b.dirtyMax) b.dirtyMax = inst;
  }

  /** Darken a survivor near a blast. */
  scorch(id: number, factor: number): void {
    const mesh = this.batches[this.batch[id]].mesh;
    const arr = mesh.instanceColor!.array;
    const o = this.inst[id] * 3;
    const floor = 0.22;
    for (let i = 0; i < 3; i++) {
      arr[o + i] = Math.max(this.tint[id * 3 + i] * floor, arr[o + i] * factor);
    }
    mesh.instanceColor!.needsUpdate = true;
  }

  setInstanceColor(batch: number, inst: number, r: number, g: number, b: number): void {
    const mesh = this.batches[batch].mesh;
    const arr = mesh.instanceColor!.array;
    arr[inst * 3] = r;
    arr[inst * 3 + 1] = g;
    arr[inst * 3 + 2] = b;
    mesh.instanceColor!.needsUpdate = true;
  }

  resetTints(): void {
    for (let id = 0; id < this.count; id++) {
      this.setInstanceColor(
        this.batch[id], this.inst[id],
        this.tint[id * 3], this.tint[id * 3 + 1], this.tint[id * 3 + 2],
      );
    }
  }

  /** Push only the touched instance ranges to the GPU. */
  flush(): void {
    for (const b of this.batches) {
      if (b.dirtyMax < 0) continue;
      const attr = b.mesh.instanceMatrix;
      if (attr.updateRanges.length > 12) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, attr.array.length);
      } else {
        attr.addUpdateRange(b.dirtyMin * 16, (b.dirtyMax - b.dirtyMin + 1) * 16);
      }
      attr.needsUpdate = true;
      b.dirtyMin = Infinity;
      b.dirtyMax = -1;
    }
  }

  openingOf(id: number): Opening | undefined {
    return this.batches[this.batch[id]].opening;
  }

  debrisColor(id: number, out: Color): Color {
    out.setHex(this.batches[this.batch[id]].def.debris);
    if (this.kind[id] === Kind.Wall || this.kind[id] === Kind.Column) {
      out.r *= this.tint[id * 3];
      out.g *= this.tint[id * 3 + 1];
      out.b *= this.tint[id * 3 + 2];
    }
    return out;
  }
}

type Topping = 'hotelCornice' | 'brickCornice' | 'officeCornice' | 'hotelCap' | 'brickCap' | 'officeCap';

interface Style {
  name: string;
  wall: MeshName;
  ground: MeshName;
  /** Columns on the façade; the ones inside are plain. */
  pier: MeshName;
  cornice: Topping;
  cap: Topping;
  tint: number;
  /** Paint colour of the shopfronts. */
  groundTint: number;
  rooms: MeshName[];
  /** Load multiple a column survives. Lower buckles sooner. */
  safety: number;
}

/** Pane behind each wall's opening. Arched heads hide its square corners. */
const PANE: Partial<Record<MeshName, { w: number; h: number; y: number }>> = {
  hotelWall: { w: 2.6, h: 2.0, y: 0.2 },
  lobby: { w: 2.84, h: 2.52, y: -0.14 },
  storefront: { w: 3.0, h: 2.24, y: 0.0 },
  brickWall: { w: 1.9, h: 1.91, y: 0.2 },
  officeWall: { w: 3.2, h: 2.28, y: 0.25 },
};

export const GROUND_Y = 0.15;

function hash(a: number, b = 0, c = 0): number {
  const n = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

function addBuilding(
  city: City, style: Style, ox: number, oz: number, nx: number, nz: number, floors: number,
): Building {
  const pts = (nx + 1) * (nz + 1);
  const b: Building = {
    id: city.buildings.length,
    name: style.name,
    nx, nz, floors, ox, oz,
    col: new Int32Array(floors * pts).fill(-1),
    slab: new Int32Array((floors + 1) * nx * nz).fill(-1),
    pieces: [],
    capacity: new Float32Array(floors * pts),
    load: new Float32Array(floors * pts),
    strain: new Float32Array(floors * pts),
    safety: style.safety,
    overloaded: 0,
    dirty: false,
    evalIn: 0,
    mass: 0,
    lost: 0,
    down: false,
  };
  city.buildings.push(b);
  const o = { building: b.id };

  for (let f = 0; f < floors; f++) {
    const y0 = GROUND_Y + f * STOREY;
    const mid = y0 + STOREY / 2;
    for (let iz = 0; iz <= nz; iz++) {
      for (let ix = 0; ix <= nx; ix++) {
        const p = iz * (nx + 1) + ix;
        const outer = ix === 0 || iz === 0 || ix === nx || iz === nz;
        const half = outer ? 0.36 : 0.26;
        b.col[f * pts + p] = city.add(
          outer ? style.pier : 'column', Kind.Column, ox + ix * BAY, mid, oz + iz * BAY, 0,
          [half, STOREY / 2, half], 3, 100, outer ? style.tint : 0xffffff, { ...o, floor: f, cell: p },
        );
      }
    }
    // Slab at the top of this storey.
    const level = f + 1;
    const top = level === floors;
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const c = iz * nx + ix;
        const cx = ox + (ix + 0.5) * BAY;
        const cz = oz + (iz + 0.5) * BAY;
        b.slab[level * nx * nz + c] = city.add(
          top ? 'roof' : 'slab', Kind.Slab, cx, y0 + STOREY - 0.12, cz, 0,
          [BAY / 2, 0.15, BAY / 2], 12, 105, 0xffffff, { ...o, floor: level, cell: c },
        );
        const edge = ix === 0 || iz === 0 || ix === nx - 1 || iz === nz - 1;
        if (edge && (f > 0 || hash(c, 3) > 0.3)) {
          const room = style.rooms[Math.floor(hash(c, f, b.id) * style.rooms.length)];
          // Partitions back onto the inside of the building, never onto a window.
          const inward: number[] = [];
          if (iz > 0) inward.push(0);
          if (ix > 0) inward.push(1);
          if (iz < nz - 1) inward.push(2);
          if (ix < nx - 1) inward.push(3);
          const spin = inward[Math.floor(hash(f, c, 9) * inward.length)] * (Math.PI / 2);
          city.add(
            room, Kind.Decor, cx, y0 + 0.02, cz, spin,
            [1.7, 0.6, 1.7], 0.6, 14, 0xffffff, { ...o, floor: f, cell: c },
          );
        }
      }
    }
    // Façades. Side 0:+Z 1:+X 2:-Z 3:-X
    const wall = f === 0 ? style.ground : style.wall;
    const wallTint = f === 0 ? style.groundTint : style.tint;
    for (let side = 0; side < 4; side++) {
      const n = side % 2 === 0 ? nx : nz;
      for (let i = 0; i < n; i++) {
        const off = WALL_OFFSET;
        const along = (i + 0.5) * BAY;
        const wx = side === 1 ? ox + nx * BAY + off : side === 3 ? ox - off : ox + along;
        const wz = side === 0 ? oz + nz * BAY + off : side === 2 ? oz - off : oz + along;
        const ry = [0, Math.PI / 2, Math.PI, -Math.PI / 2][side];
        const cix = side === 1 ? nx - 1 : side === 3 ? 0 : i;
        const ciz = side === 0 ? nz - 1 : side === 2 ? 0 : i;
        const c = ciz * nx + cix;
        const id = city.add(
          wall, Kind.Wall, wx, mid, wz, ry, [BAY / 2, STOREY / 2, 0.17], 6, 62, wallTint,
          { ...o, floor: f, cell: c, side },
        );
        const g = PANE[wall]!;
        city.add(
          'glass', Kind.Glass, wx, mid + g.y, wz, ry, [g.w / 2, g.h / 2, 0.03], 0.15, 1, 0xffffff,
          { ...o, floor: f, cell: c, attach: id, side, scale: [g.w, g.h, 0.03] },
        );
        if (top) {
          city.add(
            style.cornice, Kind.Roof, wx, y0 + STOREY, wz, ry, [BAY / 2, KIT[style.cornice].lift + 0.02, 0.32], 2.5, 45, style.tint,
            { ...o, floor: floors, cell: c, side },
          );
        }
      }
    }
    if (top) {
      for (const [ix, iz] of [[0, 0], [nx, 0], [0, nz], [nx, nz]]) {
        const c = Math.min(iz, nz - 1) * nx + Math.min(ix, nx - 1);
        city.add(
          style.cap, Kind.Roof, ox + ix * BAY, y0 + STOREY, oz + iz * BAY, 0, [0.5, KIT[style.cap].lift + 0.02, 0.5], 1.5, 45,
          style.tint, { ...o, floor: floors, cell: c },
        );
      }
    }
  }
  return b;
}

function roofProp(
  city: City, b: Building, name: MeshName, ix: number, iz: number,
  half: [number, number, number], lift: number, mass: number,
): void {
  const y = GROUND_Y + b.floors * STOREY + lift;
  city.add(
    name, Kind.Roof, b.ox + (ix + 0.5) * BAY, y, b.oz + (iz + 0.5) * BAY, 0, half, mass, 40, 0xffffff,
    { building: b.id, floor: b.floors, cell: iz * b.nx + ix },
  );
}

/** A nod to one of yellkell's other games, in the middle of a roof and tall enough to clear the parapet. */
function billboard(city: City, b: Building, name: MeshName, ry: number, half: [number, number, number]): void {
  city.add(
    name, Kind.Roof, b.ox + (b.nx * BAY) / 2, GROUND_Y + b.floors * STOREY + 1.5, b.oz + (b.nz * BAY) / 2, ry, half, 2.5, 60, 0xffffff,
    { building: b.id, floor: b.floors, cell: (b.nz >> 1) * b.nx + (b.nx >> 1) },
  );
}

/** Closest wall of a building on one side and storey, for hanging signs on. */
function wallAt(city: City, b: Building, f: number, side: number, x: number, z: number): number {
  let best = -1;
  let bestD = Infinity;
  for (const id of b.pieces) {
    if (city.kind[id] !== Kind.Wall || city.floor[id] !== f || city.side[id] !== side) continue;
    const d = Math.hypot(city.x[id] - x, city.z[id] - z);
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  }
  return best;
}

/** Something mounted on a façade: it falls when its wall does. */
function hang(
  city: City, b: Building, name: MeshName, f: number, side: number, x: number, y: number, z: number, ry: number,
  half: [number, number, number], mass: number,
): void {
  city.add(name, Kind.Sign, x, y, z, ry, half, mass, 50, 0xffffff, { building: b.id, floor: f, attach: wallAt(city, b, f, side, x, z) });
}

export const TREES: readonly (readonly [number, number])[] = [
  [-11.6, -8.1], [-25.4, -8.1], [-31, -8], [14, -8.2], [26, -8], [-8.2, -19], [8.3, -15],
  [14, 9], [20, 13], [15, 18], [24, 20], [-14, 8.2], [-28, 8.4], [30, 11],
];

/** The whole map: one intersection with five destructible buildings. */
export function buildCity(city: City): void {
  const shopY = GROUND_Y + STOREY / 2 + 1.32;
  const hotel = addBuilding(city, {
    name: 'Halcyon Hotel', wall: 'hotelWall', ground: 'lobby', pier: 'hotelPier', cornice: 'hotelCornice', cap: 'hotelCap',
    tint: 0xffffff, groundTint: 0xffffff, rooms: ['bedroom', 'bedroom', 'lounge'], safety: 1.42,
  }, -26.5, -26.5, 4, 4, 6);
  // Blade sign beside the corner nearest the spawn point, canopy over the doors.
  hang(city, hotel, 'hotelSign', 3, 1, -8.95, GROUND_Y + STOREY * 3.9, -11.5, 0, [0.95, 4.1, 0.22], 2.2);
  hang(city, hotel, 'hotelName', 0, 0, -18.5, GROUND_Y + 3.42, -9.75, 0, [4.3, 0.65, 0.8], 1.6);
  roofProp(city, hotel, 'aircon', 1, 1, [0.9, 0.55, 0.65], 0.62, 0.8);
  roofProp(city, hotel, 'aircon', 2, 1, [0.9, 0.55, 0.65], 0.62, 0.8);

  const brick = addBuilding(city, {
    name: 'Pad Work Gym', wall: 'brickWall', ground: 'storefront', pier: 'brickPier', cornice: 'brickCornice', cap: 'brickCap',
    tint: 0xff4a35, groundTint: 0x2fb4ff, rooms: ['lounge', 'bedroom'], safety: 1.36,
  }, 11, -24, 3, 3, 4);
  billboard(city, brick, 'padSign', -Math.PI / 4, [3.6, 4.1, 0.9]);
  hang(city, brick, 'bookSign', 0, 0, 17, shopY, -11.55, 0, [1.3, 0.3, 0.06], 0.1);
  hang(city, brick, 'bookSign', 0, 3, 10.55, shopY, -18, -Math.PI / 2, [1.3, 0.3, 0.06], 0.1);
  for (let f = 1; f < 4; f++) {
    const y = GROUND_Y + f * STOREY + 0.72;
    hang(city, brick, 'fireEscape', f, 0, 21, y, -11.85, 0, [1.5, 0.6, 0.6], 0.4);
    hang(city, brick, 'fireEscape', f, 3, 10.85, y, -14, -Math.PI / 2, [1.5, 0.6, 0.6], 0.4);
  }

  const office = addBuilding(city, {
    name: 'Northline Tower', wall: 'officeWall', ground: 'officeWall', pier: 'officePier', cornice: 'officeCornice', cap: 'officeCap',
    tint: 0xffffff, groundTint: 0xffffff, rooms: ['office'], safety: 1.4,
  }, -24, 11, 3, 3, 8);
  roofProp(city, office, 'aircon', 0, 0, [0.9, 0.55, 0.65], 0.62, 0.8);
  roofProp(city, office, 'aircon', 1, 2, [0.9, 0.55, 0.65], 0.62, 0.8);
  city.add(
    'officeName', Kind.Roof, -11.85, GROUND_Y + 8 * STOREY + 1.28, 17, Math.PI / 2, [4.9, 0.7, 0.12], 0.6, 40, 0xffffff,
    { building: office.id, floor: 8, cell: 5 },
  );

  const ochre = addBuilding(city, {
    name: 'Pepperball Arena', wall: 'brickWall', ground: 'storefront', pier: 'brickPier', cornice: 'brickCornice', cap: 'brickCap',
    tint: 0xff62a5, groundTint: 0xffd633, rooms: ['bedroom', 'lounge'], safety: 1.36,
  }, -44, -23.5, 3, 3, 3);
  hang(city, ochre, 'cafeSign', 0, 0, -38, shopY, -11.05, 0, [1.1, 0.3, 0.06], 0.1);
  billboard(city, ochre, 'pepperSign', Math.atan2(1, 0.7), [5.2, 3.5, 0.35]);
  const shop = addBuilding(city, {
    name: 'Fire Fight Club', wall: 'brickWall', ground: 'storefront', pier: 'brickPier', cornice: 'brickCornice', cap: 'brickCap',
    tint: 0xa06bff, groundTint: 0xff5a8f, rooms: ['lounge'], safety: 1.32,
  }, 28, -20, 3, 2, 2);
  hang(city, shop, 'bakerySign', 0, 0, 34, shopY, -11.55, 0, [1.4, 0.3, 0.06], 0.1);

  billboard(city, shop, 'ffSign', -Math.PI / 4, [4.2, 2.9, 0.45]);

  // Traffic.
  const cars: [number, number, number, number][] = [
    [-15, -3.2, Math.PI / 2, 0xffc400],
    [-24, -3.1, Math.PI / 2, 0xe8303f],
    [-3.2, -14, 0, 0x12b0a0],
    [16, -3.2, Math.PI / 2, 0xffffff],
    [24, 3.2, -Math.PI / 2, 0xffc400],
    [3.2, -20, Math.PI, 0x2f7bff],
    [3.2, 22, Math.PI, 0x7ddc3a],
    [-34, 3.2, -Math.PI / 2, 0xff5fa2],
  ];
  for (const [x, z, ry, c] of cars) city.add('car', Kind.Prop, x, 0.72, z, ry, [0.93, 0.7, 2.25], 1.4, 26, c);
  for (const [x, z, ry, c] of [[-3.3, 15, 0, 0xff8a3c], [34, -3.3, Math.PI / 2, 0x2fb4ff]] as const) {
    city.add('van', Kind.Prop, x, 0.76, z, ry, [1.0, 1.2, 2.55], 2.2, 32, c);
  }
  // Street furniture.
  const lampSpots: [number, number, number][] = [
    [-7, -7.1, Math.PI / 4], [7, -7.1, -Math.PI / 4], [-7, 7.1, Math.PI * 0.75],
    [-22, -7, 0], [22, -7, 0], [-22, 7, Math.PI], [22, 7, Math.PI], [-7, -24, Math.PI / 2], [7, -28, -Math.PI / 2],
  ];
  for (const [x, z, ry] of lampSpots) city.add('lamp', Kind.Prop, x, GROUND_Y + 3.5, z, ry, [0.2, 3.5, 0.2], 0.3, 18);
  for (const [x, z, ry] of [[-6.8, 8.4, Math.PI], [6.8, -8.4, 0], [-8.4, -6.8, Math.PI / 2]] as const) {
    city.add('signal', Kind.Prop, x, GROUND_Y + 2.3, z, ry, [0.25, 2.3, 0.25], 0.2, 16);
  }
  for (const [x, z] of TREES) {
    const s = 0.9 + hash(x, z) * 0.45;
    city.add(
      'tree', Kind.Prop, x, GROUND_Y + 3 * s, z, hash(z, x) * 6, [0.35, 3 * s, 0.35], 0.5, 20, 0xffffff,
      { scale: [s, s, s] },
    );
  }
  const small = (name: MeshName, y: number, half: [number, number, number], spots: readonly (readonly [number, number, number])[]) => {
    for (const [x, z, ry] of spots) city.add(name, Kind.Prop, x, GROUND_Y + y, z, ry, half, 0.12, 10);
  };
  small('hydrant', 0.32, [0.25, 0.4, 0.2], [[-7.3, -9.4, 0.4], [15.5, 7.3, 0]]);
  small('bench', 0.46, [0.95, 0.45, 0.35], [[-20, -8.6, 0], [17.5, -9, 0], [9.2, -20.5, -Math.PI / 2], [18, 8.8, Math.PI], [-18.5, 8.8, Math.PI]]);
  small('bin', 0.48, [0.3, 0.45, 0.3], [[-18.4, -8.7, 0], [7.4, -11, 0], [19.6, 8.8, 0], [-8.8, 7.6, 0]]);
  small('mailbox', 0.62, [0.28, 0.6, 0.28], [[8.6, -7.5, 0], [-29, -7.6, 0]]);
  small('planter', 0.4, [0.55, 0.5, 0.55], [[-14.2, -9, 0], [-22.8, -9, 0], [13, -9.4, 0], [30, -9.4, 0], [-10.2, 13, 0], [-10.2, 21, 0]]);
}

import {
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  type Material,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from '@iwsdk/core';
import { BAY, KIT, type MeshDef, type MeshName, type Opening, STOREY } from './kit.js';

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
    const rubble = [this.batchOf('rubbleA'), this.batchOf('rubbleB')];
    for (const r of rubble) this.batches[r].used = this.rubbleCapacity;
    for (const b of this.batches) {
      const glass = !!b.def.glass;
      const mesh = new InstancedMesh(b.def.build(), glass ? this.glass : this.opaque, b.used);
      mesh.name = `city-${b.name}`;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = !glass;
      mesh.receiveShadow = !glass;
      if (glass) mesh.renderOrder = 2;
      mesh.setColorAt(0, tint.setHex(0xffffff));
      mesh.instanceMatrix.array.fill(0);
      b.mesh = mesh;
    }
    for (const { b, id } of this.pending) {
      this.batches[b].mesh.setColorAt(
        this.inst[id],
        tint.setRGB(this.tint[id * 3], this.tint[id * 3 + 1], this.tint[id * 3 + 2]),
      );
      this.setMatrix(id, this.home, id * 16);
    }
    this.pending.length = 0;
    return this.batches.map((b) => b.mesh);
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

export function makeGlassMaterial(): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color: 0x3f5a68,
    roughness: 0.08,
    metalness: 0.55,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });
}

interface Style {
  name: string;
  wall: MeshName;
  ground: MeshName;
  tint: number;
  columnTint: number;
  slabTint: number;
  rooms: MeshName[];
  cornice: boolean;
  /** Load multiple a column survives. Lower buckles sooner. */
  safety: number;
}

const GLASS_HALF: Partial<Record<MeshName, { w: number; h: number; y: number }>> = {
  hotelWall: { w: 3.0, h: 2.1, y: 0.23 },
  storefront: { w: 3.2, h: 2.35, y: -0.225 },
  brickWall: { w: 1.9, h: 1.9, y: 0.2 },
  officeWall: { w: 3.9, h: 2.2, y: 0.25 },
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
        b.col[f * pts + p] = city.add(
          'column', Kind.Column, ox + ix * BAY, mid, oz + iz * BAY, 0,
          [0.32, STOREY / 2, 0.32], 3, 100, style.columnTint, { ...o, floor: f, cell: p },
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
          [BAY / 2, 0.15, BAY / 2], 12, 105, style.slabTint, { ...o, floor: level, cell: c },
        );
        const edge = ix === 0 || iz === 0 || ix === nx - 1 || iz === nz - 1;
        if (edge && (f > 0 || hash(c, 3) > 0.3)) {
          const room = style.rooms[Math.floor(hash(c, f, b.id) * style.rooms.length)];
          const spin = Math.floor(hash(f, c, 9) * 4) * (Math.PI / 2);
          city.add(
            room, Kind.Decor, cx, y0 + 0.02, cz, spin,
            [1.7, 0.6, 1.7], 0.6, 14, 0xffffff, { ...o, floor: f, cell: c },
          );
        }
      }
    }
    // Façades. Side 0:+Z 1:+X 2:-Z 3:-X
    const wall = f === 0 ? style.ground : style.wall;
    const wallTint = f === 0 && style.ground === 'storefront' ? 0xffffff : style.tint;
    for (let side = 0; side < 4; side++) {
      const n = side % 2 === 0 ? nx : nz;
      for (let i = 0; i < n; i++) {
        const off = 0.12;
        const along = (i + 0.5) * BAY;
        const wx = side === 1 ? ox + nx * BAY + off : side === 3 ? ox - off : ox + along;
        const wz = side === 0 ? oz + nz * BAY + off : side === 2 ? oz - off : oz + along;
        const ry = [0, Math.PI / 2, Math.PI, -Math.PI / 2][side];
        const cix = side === 1 ? nx - 1 : side === 3 ? 0 : i;
        const ciz = side === 0 ? nz - 1 : side === 2 ? 0 : i;
        const c = ciz * nx + cix;
        const id = city.add(
          wall, Kind.Wall, wx, mid, wz, ry, [BAY / 2, STOREY / 2, 0.22], 6, 62, wallTint,
          { ...o, floor: f, cell: c, side },
        );
        const g = GLASS_HALF[wall]!;
        city.add(
          'glass', Kind.Glass, wx, mid + g.y, wz, ry, [g.w / 2, g.h / 2, 0.03], 0.15, 1, 0xffffff,
          { ...o, floor: f, cell: c, attach: id, side, scale: [g.w, g.h, 0.03] },
        );
        if (top && style.cornice) {
          city.add(
            'cornice', Kind.Roof, wx, y0 + STOREY, wz, ry, [BAY / 2, 0.55, 0.4], 2.5, 45, style.tint,
            { ...o, floor: floors, cell: c, side },
          );
        }
      }
    }
    if (top && style.cornice) {
      for (const [ix, iz] of [[0, 0], [nx, 0], [0, nz], [nx, nz]]) {
        const c = Math.min(iz, nz - 1) * nx + Math.min(ix, nx - 1);
        city.add(
          'cap', Kind.Roof, ox + ix * BAY, y0 + STOREY, oz + iz * BAY, 0, [0.6, 0.6, 0.6], 1.5, 45,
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

/** The whole map: one intersection with five destructible buildings. */
export function buildCity(city: City): void {
  const hotel = addBuilding(city, {
    name: 'Halcyon Hotel', wall: 'hotelWall', ground: 'storefront', tint: 0xffffff,
    columnTint: 0xffffff, slabTint: 0xffffff, rooms: ['bedroom', 'bedroom', 'lounge'],
    cornice: true, safety: 1.42,
  }, -26.5, -26.5, 4, 4, 6);
  const wallAt = (f: number, side: number, x: number, z: number) => {
    let best = -1;
    let bestD = Infinity;
    for (const id of hotel.pieces) {
      if (city.kind[id] !== Kind.Wall || city.floor[id] !== f || city.side[id] !== side) continue;
      const d = Math.hypot(city.x[id] - x, city.z[id] - z);
      if (d < bestD) {
        bestD = d;
        best = id;
      }
    }
    return best;
  };
  // Blade sign hangs off the corner nearest the spawn point.
  city.add(
    'hotelSign', Kind.Sign, -9.35, GROUND_Y + STOREY * 3.9, -10.9, 0, [0.95, 4.2, 0.22], 2.2, 55, 0xffffff,
    { building: hotel.id, floor: 3, attach: wallAt(3, 1, -10.5, -12.5) },
  );
  city.add(
    'hotelName', Kind.Sign, -18.5, GROUND_Y + STOREY + 0.1, -9.75, 0, [4.3, 0.65, 0.5], 1.6, 50, 0xffffff,
    { building: hotel.id, floor: 1, attach: wallAt(1, 0, -16.5, -10.5) },
  );
  roofProp(city, hotel, 'aircon', 1, 1, [0.9, 0.55, 0.65], 0.6, 0.8);
  roofProp(city, hotel, 'aircon', 2, 1, [0.9, 0.55, 0.65], 0.6, 0.8);

  const brick = addBuilding(city, {
    name: 'Foundry Lofts', wall: 'brickWall', ground: 'storefront', tint: 0xffffff,
    columnTint: 0xb9a08c, slabTint: 0xe8ddd0, rooms: ['lounge', 'bedroom'],
    cornice: true, safety: 1.36,
  }, 11, -24, 3, 3, 4);
  roofProp(city, brick, 'waterTower', 1, 1, [1.4, 2.4, 1.4], 2.45, 4);

  const office = addBuilding(city, {
    name: 'Northline Tower', wall: 'officeWall', ground: 'officeWall', tint: 0xffffff,
    columnTint: 0xcfd3d6, slabTint: 0xd9dde0, rooms: ['office'],
    cornice: false, safety: 1.4,
  }, -24, 11, 3, 3, 8);
  roofProp(city, office, 'aircon', 0, 0, [0.9, 0.55, 0.65], 0.6, 0.8);
  roofProp(city, office, 'aircon', 2, 1, [0.9, 0.55, 0.65], 0.6, 0.8);

  addBuilding(city, {
    name: 'Ochre Row', wall: 'brickWall', ground: 'storefront', tint: 0xffd9a0,
    columnTint: 0xc9b38c, slabTint: 0xe8ddd0, rooms: ['bedroom', 'lounge'],
    cornice: true, safety: 1.36,
  }, -44, -23.5, 3, 3, 3);
  addBuilding(city, {
    name: 'Corner Shop', wall: 'brickWall', ground: 'storefront', tint: 0xd8e6ff,
    columnTint: 0xc0b8ac, slabTint: 0xe8ddd0, rooms: ['lounge'],
    cornice: true, safety: 1.32,
  }, 28, -20, 3, 2, 2);

  // Street furniture and traffic.
  const cars: [number, number, number, number][] = [
    [-15, -3.2, Math.PI / 2, 0xf2a81d],
    [-24, -3.1, Math.PI / 2, 0x7b2230],
    [-3.2, -14, 0, 0x39505c],
    [16, -3.2, Math.PI / 2, 0xdfe3e6],
    [24, 3.2, -Math.PI / 2, 0xf2a81d],
    [3.2, -20, Math.PI, 0x274b7a],
    [-3.2, 15, 0, 0xe8e2d4],
    [3.2, 22, Math.PI, 0x5b6a4a],
    [-34, 3.2, -Math.PI / 2, 0xb8bfc4],
  ];
  for (const [x, z, ry, c] of cars) {
    city.add('car', Kind.Prop, x, 0.72, z, ry, [0.93, 0.7, 2.3], 1.4, 26, c);
  }
  const lampSpots: [number, number, number][] = [
    [-7, -7.1, Math.PI / 4], [7, -7.1, -Math.PI / 4], [-7, 7.1, Math.PI * 0.75],
    [-22, -7, 0], [22, -7, 0], [-22, 7, Math.PI], [22, 7, Math.PI], [-7, -24, Math.PI / 2], [7, -28, -Math.PI / 2],
  ];
  for (const [x, z, ry] of lampSpots) {
    city.add('lamp', Kind.Prop, x, GROUND_Y + 3.5, z, ry, [0.2, 3.5, 0.2], 0.3, 18);
  }
  for (const [x, z, ry] of [[-6.6, 7.8, Math.PI], [6.6, -7.9, 0], [-7.8, -6.6, Math.PI / 2]] as const) {
    city.add('signal', Kind.Prop, x, GROUND_Y + 2.3, z, ry, [0.25, 2.3, 0.25], 0.2, 16);
  }
  const trees: [number, number][] = [
    [-11.6, -8.1], [-25.4, -8.1], [-31, -8], [14, -8.2], [26, -8], [-8.2, -19], [8.3, -15],
    [14, 9], [20, 13], [15, 18], [24, 20], [-14, 8.2], [-28, 8.4], [30, 11],
  ];
  for (const [x, z] of trees) {
    const s = 0.9 + hash(x, z) * 0.45;
    city.add(
      'tree', Kind.Prop, x, GROUND_Y + 3 * s, z, hash(z, x) * 6, [0.35, 3 * s, 0.35], 0.5, 20, 0xffffff,
      { scale: [s, s, s] },
    );
  }
  city.add('hydrant', Kind.Prop, -7.2, GROUND_Y + 0.3, -9.4, 0, [0.25, 0.4, 0.2], 0.1, 10);
  city.add('hydrant', Kind.Prop, 15.5, GROUND_Y + 0.3, 7.3, 0, [0.25, 0.4, 0.2], 0.1, 10);
}

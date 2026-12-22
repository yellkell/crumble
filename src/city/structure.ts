import { BAY } from './kit.js';
import { type Building, type City, Kind, Status } from './city.js';

/**
 * Structural model. Each building is a grid of columns and floor slabs:
 *  - `findUnsupported` walks up from the ground and returns every piece that
 *    no longer has a path to it;
 *  - `solveLoads` walks down from the roof and shares each slab's weight
 *    between the columns that are still standing, so losing a few columns
 *    overloads their neighbours and the failure spreads.
 */

const supportedCol = new Uint8Array(512);
const supportedSlab = new Uint8Array(512);
const firmSlab = new Uint8Array(512);
const above = new Float32Array(64);
const here = new Float32Array(64);

const intact = (city: City, id: number) => id >= 0 && city.status[id] === Status.Intact;

export function findUnsupported(city: City, b: Building, out: number[]): void {
  const { nx, nz, floors } = b;
  const w = nx + 1;
  const pts = w * (nz + 1);
  const cells = nx * nz;
  supportedCol.fill(0);
  supportedSlab.fill(0);

  for (let f = 0; f < floors; f++) {
    for (let p = 0; p < pts; p++) {
      if (!intact(city, b.col[f * pts + p])) continue;
      if (f === 0 || supportedCol[(f - 1) * pts + p]) {
        supportedCol[f * pts + p] = 1;
        continue;
      }
      // Standing on a slab whose own column below has gone.
      const ix = p % w;
      const iz = Math.floor(p / w);
      for (let dz = -1; dz <= 0; dz++) {
        for (let dx = -1; dx <= 0; dx++) {
          const cx = ix + dx;
          const cz = iz + dz;
          if (cx < 0 || cz < 0 || cx >= nx || cz >= nz) continue;
          if (supportedSlab[f * cells + cz * nx + cx]) supportedCol[f * pts + p] = 1;
        }
      }
    }
    const level = f + 1;
    firmSlab.fill(0, 0, cells);
    for (let pass = 0; pass < 2; pass++) {
      for (let c = 0; c < cells; c++) {
        if (!intact(city, b.slab[level * cells + c]) || supportedSlab[level * cells + c]) continue;
        const ix = c % nx;
        const iz = Math.floor(c / nx);
        const p = iz * w + ix;
        const base = f * pts;
        const corners = supportedCol[base + p] + supportedCol[base + p + 1] +
          supportedCol[base + p + w] + supportedCol[base + p + w + 1];
        if (pass === 0) {
          if (corners >= 2) supportedSlab[level * cells + c] = firmSlab[c] = 1;
        } else if (corners >= 1) {
          // One corner left: only holds as a cantilever off a firm neighbour.
          const near = (ix > 0 && firmSlab[c - 1]) || (ix < nx - 1 && firmSlab[c + 1]) ||
            (iz > 0 && firmSlab[c - nx]) || (iz < nz - 1 && firmSlab[c + nx]);
          if (near) supportedSlab[level * cells + c] = 1;
        }
      }
    }
  }

  for (const id of b.pieces) {
    if (city.status[id] !== Status.Intact) continue;
    const f = city.floor[id];
    const c = city.cell[id];
    let ok = true;
    switch (city.kind[id]) {
      case Kind.Column:
        ok = supportedCol[f * pts + c] === 1;
        break;
      case Kind.Slab:
        ok = supportedSlab[f * cells + c] === 1;
        break;
      case Kind.Wall:
        ok = f === 0 || supportedSlab[f * cells + c] === 1 || supportedSlab[(f + 1) * cells + c] === 1;
        break;
      case Kind.Decor:
        ok = f === 0 || supportedSlab[f * cells + c] === 1;
        break;
      case Kind.Roof:
        ok = supportedSlab[floors * cells + c] === 1;
        break;
      default:
        break;
    }
    if (!ok) out.push(id);
  }
  // Anything hung on a wall goes with it.
  for (const id of b.pieces) {
    if (city.status[id] !== Status.Intact) continue;
    const host = city.attach[id];
    if (host < 0) continue;
    if (city.status[host] !== Status.Intact || out.includes(host)) out.push(id);
  }
}

/** Distribute dead load; `calibrate` records the undamaged load as capacity. */
export function solveLoads(city: City, b: Building, calibrate = 0): void {
  const { nx, nz, floors } = b;
  const w = nx + 1;
  const pts = w * (nz + 1);
  const cells = nx * nz;
  above.fill(0);
  b.overloaded = 0;

  const alive = (f: number, p: number) => intact(city, b.col[f * pts + p]);
  const spread = (f: number, x: number, z: number, amount: number) => {
    // Weight without a column under it leans on the nearest survivors.
    let sum = 0;
    for (let p = 0; p < pts; p++) {
      if (!alive(f, p)) continue;
      const d2 = (p % w - x) ** 2 + (Math.floor(p / w) - z) ** 2;
      if (d2 < 6.5) sum += 1 / (0.35 + d2);
    }
    if (sum === 0) return;
    for (let p = 0; p < pts; p++) {
      if (!alive(f, p)) continue;
      const d2 = (p % w - x) ** 2 + (Math.floor(p / w) - z) ** 2;
      if (d2 < 6.5) here[p] += (amount / (0.35 + d2)) / sum;
    }
  };

  for (let f = floors - 1; f >= 0; f--) {
    here.fill(0);
    for (let p = 0; p < pts; p++) {
      if (above[p] === 0) continue;
      if (alive(f, p)) here[p] += above[p];
      else spread(f, p % w, Math.floor(p / w), above[p]);
    }
    for (let c = 0; c < cells; c++) {
      if (!intact(city, b.slab[(f + 1) * cells + c])) continue;
      const ix = c % nx;
      const iz = Math.floor(c / nx);
      const p = iz * w + ix;
      const edge = ix === 0 || iz === 0 || ix === nx - 1 || iz === nz - 1;
      const weight = edge ? 19 : 13;
      const corners = [p, p + 1, p + w, p + w + 1];
      let n = 0;
      for (const q of corners) if (alive(f, q)) n++;
      if (n === 0) spread(f, ix + 0.5, iz + 0.5, weight);
      else for (const q of corners) if (alive(f, q)) here[q] += weight / n;
    }
    for (let p = 0; p < pts; p++) {
      const i = f * pts + p;
      const id = b.col[i];
      if (!intact(city, id)) {
        b.load[i] = 0;
        b.strain[i] = 0;
        above[p] = 0;
        continue;
      }
      here[p] += 3;
      b.load[i] = here[p];
      above[p] = here[p];
      if (calibrate > 0) {
        // Slight variation so a storey never fails in lockstep.
        b.capacity[i] = (here[p] + 8) * calibrate * (0.92 + 0.16 * ((id * 0.618) % 1));
      }
      if (here[p] > effectiveCapacity(city, b, i)) b.overloaded++;
    }
  }
}

export function effectiveCapacity(city: City, b: Building, i: number): number {
  const id = b.col[i];
  return b.capacity[i] * (0.3 + 0.7 * (city.hp[id] / city.hp0[id]));
}

/** Plan-view centre of a cell cluster, used to batch falling pieces. */
export function clusterKey(b: Building, floor: number, x: number, z: number): number {
  const cx = Math.min(1, Math.max(0, Math.floor((x - b.ox) / (b.nx * BAY * 0.5))));
  const cz = Math.min(1, Math.max(0, Math.floor((z - b.oz) / (b.nz * BAY * 0.5))));
  return floor * 4 + cz * 2 + cx;
}

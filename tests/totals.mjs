import { ready } from './lib.mjs';
// What a full demolition is worth, and how the towers sit around the player.
export default async ({ frame }) => { await ready({ frame }); return frame.evaluate(() => {
  const d = window.crumble, c = d.city; let all = 0; for (let i = 0; i < c.count; i++) all += c.mass[i] * 100 + 10;
  return [{ pieces: c.count, piecesScore: Math.round(all) }, ...c.buildings.map(b => ({ n: b.name, mass: Math.round(b.mass), floors: b.floors, ox: b.ox, oz: b.oz, nx: b.nx, nz: b.nz }))];
}); };

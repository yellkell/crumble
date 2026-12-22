import { ready, stat } from './lib.mjs';
export default async ({ frame, page }) => {
  await ready({ frame });
  const log = [];
  for (let b = 1; b < 5; b++) {
    const g = await frame.evaluate((b) => { const h = window.crumble.city.buildings[b]; return [h.name, h.ox, h.oz, h.nx, h.nz, h.floors]; }, b);
    const [name, ox, oz, nx, nz] = g; const p = [[0, 0], [nx, 0], [0, nz], [nx, nz], [nx / 2, 0], [nx / 2, nz]];
    let shots = 0;
    for (const [i, j] of p) { const s = await stat(frame, name, b); if (s.lost > 0.6) break;
      await frame.evaluate(([x, z]) => window.crumble.explode(x, 2, z), [ox + i * 4, oz + j * 4]); shots++; await frame.waitForTimeout(700); }
    await frame.waitForTimeout(2500); await page.screenshot({ path: `tests/out/o${b}.png` }); await frame.waitForTimeout(4000);
    const s = await stat(frame, name, b); log.push({ building: name, size: g.slice(3).join('x'), shots, lost: s.lost, bodies: s.bodies });
  }
  return log;
};

// Drives the player's own update by hand, so a minute of swinging takes a moment to check.
import { ready } from './lib.mjs';
export default async ({ frame, page }) => {
  await ready({ frame });
  const out = await frame.evaluate(async () => {
    const p = window.crumblePlayer, u = p.update.bind(p); p.update = () => {};
    const { SKYLINE } = await import('/src/city/scenery.ts');
    const f = (n) => +n.toFixed(1), at = () => p.player.position.toArray().map(f).join(' ');
    const put = (x, y, z) => { p.keys.clear(); p.roped = false; p.player.position.set(x, y, z); p.vel.set(0, 0, 0); p.grounded = true; for (let i = 0; i < 5; i++) u(1 / 60); };
    const face = (x, y, z) => { const e = p.player.position; const dx = x - e.x, dy = y - e.y - 1.68, dz = z - e.z; p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(dy, Math.hypot(dx, dz)); };
    const run = (s, each) => { for (let i = 0; i < s * 60; i++) { u(1 / 60); each?.(i / 60); } };
    const out = [];
    const ride = (name, from, to, hold = 5) => {
      put(...from); face(...to); u(1 / 60); p.keys.add('KeyQ'); let top = 0, when = null, low = 99;
      run(hold, (t) => { top = Math.max(top, p.vel.length()); if (t > 0.3) low = Math.min(low, p.player.position.y); });
      const hung = at(); const v = f(p.vel.length()), roped = p.roped, ledge = p.ledge;
      p.keys.clear(); run(2);
      out.push(`${name}: roped ${roped} ledge ${ledge} fastest ${f(top)} | after ${hold}s at ${hung} moving ${v} | let go: ${at()} ground ${p.grounded}`);
    };
    ride('hotel roof edge from spawn', [8.6, 0.15, 8.6], [-10.2, 20.75, -10.2]);
    ride('hotel wall halfway', [8.6, 0.15, 8.6], [-6, 11, -8]);
    // Near faces of outer towers, seen from the crossroads side.
    const shafts = SKYLINE.filter((b) => b[1] - b[4] === 4.6 && Math.hypot(b[0], b[2]) < 105);
    const near = shafts.sort((a, b) => Math.hypot(a[0], a[2]) - Math.hypot(b[0], b[2]));
    for (const i of [0, 4, 9]) {
      const t = near[i]; const top = t[1] + t[4]; const s = Math.sign(t[2]);
      ride(`tower ${f(t[0])},${f(t[2])} roof ${f(top)}`, [t[0] * 0.8, 0.15, t[2] - s * (t[5] + 26)], [t[0], top - 0.4, t[2] - s * t[5]]);
      ride(`  same, mid wall`, [t[0] * 0.8, 0.15, t[2] - s * (t[5] + 26)], [t[0], top * 0.55, t[2] - s * t[5]]);
    }
    // Swing down the street, picking a hook up and ahead on alternate sides.
    for (const [name, start, dir] of [['north', [0, 0, 20], [0, -1]], ['east', [-20, 0, 0], [1, 0]], ['round the ring', [50, 0.15, 48], [0, -1]]]) {
      put(...start); let hooks = 0, miss = 0, low = 99, high = 0, side = 1, fast = 0, sum = 0, n = 0, landed = 0, far = 0; const trace = [];
      p.keys.add('KeyW');
      let hold = 0, rest = 0;
      for (let i = 0; i < 60 * 12; i++) {
        const e = p.player.position;
        if (!p.roped && rest <= 0) {
          // Up and ahead, alternating sides, as you would look for the next building.
          const base = Math.atan2(-dir[0], -dir[1]); let got = false;
          for (const [o, up] of [[0.5, 0.6], [-0.5, 0.6], [0.8, 0.45], [-0.8, 0.45], [0.35, 0.3], [-0.35, 0.3]]) {
            p.yaw = base + side * o; p.pitch = up; p.keys.add('KeyQ'); u(1 / 60); got = p.roped; if (got) { if (o > 0) side = -side; break; }
          }
          if (got) { hooks++; hold = 0; } else { miss++; p.keys.delete('KeyQ'); rest = 0.2; }
          p.yaw = Math.atan2(-dir[0], -dir[1]); p.pitch = 0;
        } else u(1 / 60);
        hold += 1 / 60; rest -= 1 / 60;
        const ax = p.anchor.x - e.x, az = p.anchor.z - e.z;
        if (p.roped && hold > 0.5 && (ax * dir[0] + az * dir[1] < 3 || hold > 2.2)) { p.keys.delete('KeyQ'); rest = 0.35; }
        const v = p.vel.length(); fast = Math.max(fast, v); sum += v; n++; high = Math.max(high, e.y); if (hooks) low = Math.min(low, e.y); if (p.grounded) landed++;
        far = Math.max(far, Math.hypot(e.x - start[0], e.z - start[2]));
        if (i % 45 === 0) trace.push(at() + (p.roped ? '*' : p.grounded ? '_' : ''));
      }
      out.push(`swing ${name}: hooks ${hooks} miss ${miss} mean ${f(sum / n)} fastest ${f(fast)} height ${f(low)}..${f(high)} grounded ${f(landed / 60)}s far ${f(far)}`, '   ' + trace.join(' | '));
    }
    let bad = 0; for (let i = 0; i < 3; i++) if (!Number.isFinite(p.player.position.getComponent(i))) bad++;
    out.push(`bad numbers: ${bad}`); p.update = u; return out;
  });
  return out;
};

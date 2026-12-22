export default async ({ frame }) => frame.evaluate(() => {
  const d = window.crumble, p = window.crumblePlayer, w = window.crumbleWeapons;
  return { imm: p.immersive, pos: p.player.position.toArray().map(v => +v.toFixed(2)), yaw: +p.player.rotation.y.toFixed(2), roped: p.roped, ground: p.grounded,
    tonnes: Math.round(d.tonnes), bodies: d.bodyCount, weapon: w.weapon, rockets: w.rockets.filter(r => r.live).length, armed: w.charges.filter(c => c.live).length, intact: Array.from(d.city.status.subarray(0, d.city.count)).filter(s => s === 0).length, slabs: d.slabBody.size };
});

// The comfort ring at walking and at swinging speed, plus the difference it makes to the picture.
export default async ({ frame, page }) => {
  await frame.waitForFunction(() => !!window.crumble && window.crumblePlayer.immersive, null, { timeout: 20000 });
  const out = [];
  for (const [n, v] of [['a', 0], ['b', 0.35], ['c', 0.92]]) {
    await frame.evaluate((v) => { const p = window.crumblePlayer; p.__v = v; if (!p.__u) { p.__u = p.update.bind(p); p.update = (dt) => { p.__u(dt); p.comfort = p.__v; p.vignette.visible = p.__v > 0; p.shade.value = p.__v; }; } }, v);
    await frame.waitForTimeout(300);
    await page.screenshot({ path: `tests/out/e_${n}.png` });
  }
  out.push(await frame.evaluate(() => ({ foveation: window.crumbleWorld.renderer.xr.getFoveation(), views: window.crumbleWorld.renderer.xr.getCamera().cameras.length })));
  // The bazooka's eyes at their widest.
  await frame.evaluate(() => { const e = window.crumbleWeapons.eyes; window.crumblePlayer.__v = 0; e.__u = e.update.bind(e); e.update = (dt, v) => { e.since = 0.12; e.__u(0, v); }; });
  await frame.waitForTimeout(200);
  await page.screenshot({ path: 'tests/out/e_eyes.png' });
  // Then the charge thrower, as the player sees it.
  await frame.evaluate(() => { const w = window.crumbleWeapons; window.crumblePlayer.__v = 0; for (const e of w.queries.game.entities) for (const c of e.getComponents()) if (c.schema.weapon) e.setValue(c, 'weapon', 'charge'); });
  await frame.waitForTimeout(500);
  await page.screenshot({ path: 'tests/out/e_gun.png' });
  return out;
};

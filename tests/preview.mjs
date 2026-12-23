// README picture: the game page on its own, mid-demolition. Also shows when FLATTENED! appears.
export default async ({ page, frame }) => {
  const p = await page.context().newPage();
  try {
    await p.setViewportSize({ width: 1280, height: 800 });
    await p.goto(frame.url(), { waitUntil: 'load' });
    await p.waitForFunction(() => !!window.crumble, null, { timeout: 30000 });
    await p.waitForTimeout(1200);
    await p.evaluate(() => { document.body.classList.add('playing'); const q = window.crumblePlayer; q.player.position.set(5.5, 0, 6.5); q.yaw = 0.72; q.pitch = 0.2; q.vel.set(0, 0, 0); });
    // Leave only the game on the page: no emulator button.
    await p.evaluate(() => { for (const e of document.body.children) if (!['scene-container', 'menu', 'hud'].includes(e.id) && e.tagName !== 'SCRIPT') e.style.display = 'none'; });
    const boom = (s) => p.evaluate((s) => window.crumble.explode(...s), s);
    await boom([-10.4, 6, -14.4]); await p.waitForTimeout(500);
    await boom([-14.4, 2.5, -10.2]); await p.waitForTimeout(110);
    await p.screenshot({ path: 'tests/out/p0.png' });
    await p.waitForTimeout(300);
    for (const s of [[-10.4, 2, -10.4], [-18.5, 2, -10.3], [-10.3, 2, -18.5], [-10.3, 2, -14.5]]) { await boom(s); await p.waitForTimeout(450); }
    await p.screenshot({ path: 'tests/out/p1.png' });
    let n = 2;
    for (let i = 0; i < 60 && n < 4; i++) {
      await p.waitForTimeout(250);
      const [lost, soon] = await p.evaluate(() => { const b = window.crumble.city.buildings[0]; return [b.lost / b.mass, window.crumble.fx.finale.length]; });
      if (n === 2 && lost > 0.35) await p.screenshot({ path: `tests/out/p${n++}.png` });
      else if (n === 3 && lost > 0.7 && soon === 0) { await p.waitForTimeout(300); await p.screenshot({ path: `tests/out/p${n++}.png` }); }
    }
    return { shots: n };
  } finally { await p.close(); }
};

// Real clicks and key presses, no test hooks, except to read state back.
export default async ({ frame, page }) => {
  await frame.waitForFunction(() => !!window.crumble, null, { timeout: 30000 });
  await frame.waitForTimeout(800);
  const log = [];
  const st = (l) => frame.evaluate((l) => {
    const d = window.crumble, p = window.crumblePlayer, w = window.crumbleWeapons;
    return { l, playing: document.body.className, pos: p.player.position.toArray().map(v => +v.toFixed(1)).join(' '), yaw: +p.yaw.toFixed(2), roped: p.roped, tonnes: Math.round(d.tonnes), weapon: w.weapon, armed: w.charges.filter(c => c.live).length, hud: ['hud-score', 'hud-tonnes', 'hud-buildings', 'hud-weapon'].map(i => document.getElementById(i).textContent).join(' / ') };
  }, l).then(s => log.push(s));
  await page.screenshot({ path: 'tests/out/k0.png' });
  // The emulator always offers VR, so ask for the desktop button the way a player would, with ?desktop.
  await frame.evaluate(() => { history.replaceState(null, '', '?desktop'); navigator.xr.dispatchEvent(new Event('devicechange')); });
  await frame.waitForFunction(() => document.getElementById('play').textContent === 'Play');
  await frame.click('#play'); await frame.waitForTimeout(400); await st('play');
  const m = page.mouse, k = page.keyboard; // Move only a little from the button, so the view stays on the hotel wherever the button sits.
  const at = await frame.locator('#play').evaluate((b) => { const t = document.getElementById('title'); t.style.display = 'flex'; const r = b.getBoundingClientRect(); t.style.display = ''; return [r.x + r.width / 2, r.y + r.height / 2]; });
  await st(`pitch before ${await frame.evaluate(() => window.crumblePlayer.pitch.toFixed(2))}`);
  await m.move(at[0] + 20, at[1] - 10); await st(`pitch ${await frame.evaluate(() => window.crumblePlayer.pitch.toFixed(2))}, button at ${at.map(Math.round)}`);
  await m.down(); await m.up(); await frame.waitForTimeout(900); await st('click fires'); await page.screenshot({ path: 'tests/out/k1.png' });
  await k.down('KeyW'); await frame.waitForTimeout(800); await k.up('KeyW'); await frame.waitForTimeout(200); await st('W walks');
  await k.press('Digit2', { delay: 80 }); await st('2 = charges');
  await m.down(); await m.up(); 
  // It may sail through the hole the rocket made and land further back.
  await frame.waitForFunction(() => window.crumbleWeapons.charges.some(c => c.live), null, { timeout: 4000 }).catch(() => {}); await st('charge placed');
  await k.press('KeyE', { delay: 80 }); await frame.waitForTimeout(900); await st('E detonates');
  await k.press('Space', { delay: 60 }); await frame.waitForTimeout(150); await st('space jumps');
  await frame.waitForTimeout(800);
  await m.down({ button: 'right' }); await frame.waitForTimeout(500); await st('right button ropes'); await page.screenshot({ path: 'tests/out/k2.png' });
  await m.up({ button: 'right' }); await frame.waitForTimeout(1500); await st('released');
  await k.down('KeyR'); await frame.waitForTimeout(1000); await k.up('KeyR'); await frame.waitForTimeout(2500); await st('R rebuilds'); await page.screenshot({ path: 'tests/out/k3.png' });
  return log;
};

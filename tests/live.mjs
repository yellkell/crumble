// Opens the published site as a normal page (no editor frame, no emulator).
const SITE = 'https://crumblevr.web.app/';
export default async ({ page, url = SITE }) => {
  const p = await page.context().newPage();
  const logs = []; p.on('console', (m) => logs.push([Date.now(), m.type(), m.text().slice(0, 160)])); p.on('pageerror', (e) => logs.push([Date.now(), 'pageerror', String(e).slice(0, 200)]));
  const out = [];
  try {
    await p.setViewportSize({ width: 1200, height: 800 });
    await p.goto(url, { waitUntil: 'load' });
    await p.waitForSelector('#play:not([disabled])', { timeout: 40000 });
    await p.waitForTimeout(3000);
    const a = logs.length; await p.waitForTimeout(3000);
    out.push({ afterStart: a, threeSecondsLater: logs.length });
    await p.screenshot({ path: 'tests/out/live_title.png' }); out.push({ title: await p.locator('#title').innerText() });
    const at = await p.locator('#play').boundingBox();
    await p.click('#play'); await p.waitForTimeout(600);
    const hud = () => p.evaluate(() => ({ captured: !!document.pointerLockElement, cls: document.body.className, hud: document.getElementById('hud').innerText.replace(/\n/g, ' / ') }));
    out.push(await hud());
    // Nudge left from the button so the crosshair lands on the hotel.
    await p.mouse.move(at.x + at.width / 2 - 45, at.y + at.height / 2);
    for (let i = 0; i < 6; i++) { await p.mouse.down(); await p.waitForTimeout(60); await p.mouse.up(); await p.waitForTimeout(700); }
    out.push(await hud()); await p.screenshot({ path: 'tests/out/live.png' });
    const kinds = {}; for (const [, t, m] of logs) { const k = t + ': ' + m.replace(/0x[0-9a-f]+/g, ''); kinds[k] = (kinds[k] || 0) + 1; }
    out.push({ total: logs.length, spanMs: logs.length ? logs[logs.length - 1][0] - logs[0][0] : 0, kinds });
  } finally { await p.close(); }
  return out;
};

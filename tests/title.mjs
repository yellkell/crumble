// The title page: sizes, what its one button offers on each kind of device, and the way in and out of VR.
const SIZES = { t_quest: [1280, 760], t_desk: [1600, 900], t_phone: [390, 780], t_short: [780, 360] };
export default async ({ page, frame }) => {
  const p = await page.context().newPage();
  const out = [];
  const see = (l) => p.evaluate((l) => {
    const b = document.getElementById('play'), w = window.crumbleWeapons, r = document.querySelector('h1 img').getBoundingClientRect(), q = b.getBoundingClientRect();
    return {
      l, button: b.textContent, enabled: !b.disabled, note: document.getElementById('status').textContent, body: document.body.className, guns: w.launcher.visible,
      titleShown: getComputedStyle(document.getElementById('title')).display !== 'none',
      fits: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && q.bottom <= innerHeight && q.top >= r.bottom, words: document.getElementById('title').innerText.trim(),
    };
  }, l).then((s) => out.push(s));
  const device = (vr, query = '') => p.evaluate(([vr, query]) => {
    navigator.xr.isSessionSupported = async () => vr;
    history.replaceState(null, '', location.pathname + query); navigator.xr.dispatchEvent(new Event('devicechange'));
  }, [vr, query]).then(() => p.waitForTimeout(150));
  try {
    await p.goto(frame.url(), { waitUntil: 'commit' });
    await p.waitForSelector('#play'); out.push({ l: 'loading', button: await p.textContent('#play'), enabled: await p.isEnabled('#play') });
    await p.waitForFunction(() => !!window.crumble, null, { timeout: 30000 });
    for (const [n, [width, height]] of Object.entries(SIZES)) {
      await p.setViewportSize({ width, height }); await p.waitForTimeout(400);
      await see(n); await p.screenshot({ path: `tests/out/${n}.png` });
    }
    await p.setViewportSize({ width: 1280, height: 760 });
    await p.click('#play'); await p.waitForFunction(() => document.body.classList.contains('immersive'), null, { timeout: 8000 }); await p.waitForTimeout(400); await see('in VR');
    await p.evaluate(() => window.crumbleWorld.renderer.xr.getSession().end()); await p.waitForTimeout(600); await see('left VR');
    await device(false); await see('computer, no headset');
    await device(true, '?desktop'); await see('?desktop');
    await device(true); await see('headset plugged in');
    await p.evaluate(() => { const m = window.matchMedia; window.matchMedia = (q) => (q.includes('any-pointer') ? { matches: false } : m.call(window, q)); });
    await device(false); await see('phone, no headset'); await p.setViewportSize({ width: 390, height: 780 }); await p.waitForTimeout(400); await p.screenshot({ path: 'tests/out/t_none.png' });
    return out;
  } finally { await p.close(); }
};

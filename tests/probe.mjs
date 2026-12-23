export default async ({ frame, page }) => {
  await frame.waitForFunction(() => !!window.crumble, null, { timeout: 30000 });
  await frame.addStyleTag({ content: '#title{display:none!important}' });
  await frame.waitForTimeout(1500);
  const info = await frame.evaluate(() => {
    const w = window.crumbleWorld, d = window.crumble, r = w.renderer;
    return { shadow: { ...r.shadowMap, render: undefined }, calls: r.info.render.calls, tris: r.info.render.triangles,
      pieces: d.city.count, batches: d.city.batches.length, env: !!w.scene.environment, near: w.camera.near, far: w.camera.far,
      buildings: d.city.buildings.map(b => ({ n: b.name, over: b.overloaded, maxLoad: Math.max(...b.load), cap: Math.max(...b.capacity) })),
      sunMap: !!d.sun.shadow.map, slabs: d.slabBody.size };
  });
  await page.screenshot({ path: 'tests/out/start.png' });
  return info;
};

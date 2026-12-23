export async function ready({ frame }) {
  await frame.waitForFunction(() => !!window.crumble, null, { timeout: 30000 });
  await frame.addStyleTag({ content: '#title{display:none!important}' });
  await frame.waitForTimeout(800);
}
export const stat = (frame, l, b = 0) => frame.evaluate(([l, b]) => {
  const d = window.crumble; const h = d.city.buildings[b];
  return { l, t: +d.clock.toFixed(2), bodies: d.bodyCount, tonnes: Math.round(d.tonnes), lost: +(h.lost / h.mass).toFixed(2), over: h.overloaded };
}, [l, b]);

// The logo alone, on sky blue.
import { readFileSync } from 'node:fs';
export default async ({ page }) => {
  const p = await page.context().newPage();
  try {
    await p.setViewportSize({ width: 1300, height: 640 });
    await p.setContent(`<body style="margin:0;background:#2fb4ff;display:grid;place-items:center;height:100vh"><div style="width:1240px">${readFileSync('src/logo.svg', 'utf8')}</div>`);
    await p.screenshot({ path: 'tests/out/logo.png' });
  } finally { await p.close(); }
};

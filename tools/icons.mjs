// Renders src/icon.svg to the sizes browsers, headsets and phones ask for. Run after tools/logo.py.
import { mkdirSync, readFileSync } from 'node:fs';
import sharp from 'sharp';

const svg = readFileSync('src/icon.svg', 'utf8');
// Round launcher masks cut the corners off, so that version draws the art smaller on the same sky.
const masked = svg.replace('<g id="art">', '<g transform="translate(256 256) scale(0.84) translate(-256 -256)">');
const draw = (art, size, name) => sharp(Buffer.from(art), { density: 144 }).resize(size, size).png({ palette: true, quality: 95 }).toFile(`public/icons/${name}.png`);

mkdirSync('public/icons', { recursive: true });
await Promise.all([
  draw(svg, 512, 'icon-512'), draw(svg, 192, 'icon-192'), draw(masked, 512, 'icon-512-maskable'),
  draw(svg, 180, 'apple-touch-icon'), draw(svg, 48, 'favicon-48'),
]);

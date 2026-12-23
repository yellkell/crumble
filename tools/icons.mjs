// Renders src/icon.svg to the sizes headsets and phones ask for (run after tools/logo.py),
// and packs public/icons/favicon.svg, the bazooka's eye drawn for tab size, into favicon.ico.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const svg = readFileSync('src/icon.svg', 'utf8');
// Round launcher masks cut the corners off, so that version draws the art smaller on the same sky.
const masked = svg.replace('<g id="art">', '<g transform="translate(256 256) scale(0.84) translate(-256 -256)">');
const draw = (art, size, name) => sharp(Buffer.from(art), { density: 144 }).resize(size, size).png({ palette: true, quality: 95 }).toFile(`public/icons/${name}.png`);

mkdirSync('public/icons', { recursive: true });
await Promise.all([
  draw(svg, 512, 'icon-512'), draw(svg, 192, 'icon-192'), draw(masked, 512, 'icon-512-maskable'),
  draw(svg, 180, 'apple-touch-icon'),
]);

const eye = readFileSync('public/icons/favicon.svg');
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map((n) => sharp(eye, { density: 72 * (n / 32) }).resize(n, n).png().toBuffer()));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let at = head.length;
images.forEach((png, i) => {
  const e = 6 + 16 * i;
  head[e] = head[e + 1] = sizes[i];
  head.writeUInt16LE(1, e + 4);
  head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(png.length, e + 8);
  head.writeUInt32LE(at, e + 12);
  at += png.length;
});
writeFileSync('public/favicon.ico', Buffer.concat([head, ...images]));

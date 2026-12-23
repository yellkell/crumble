"""Flicker score from tests/flicker.mjs stills: pixels that keep flipping back and forth.

An edge sliding past a pixel changes it once, so it does not count. Surfaces
fighting over the same plane flip at random from step to step.
usage: flicker.py [prefix]
"""
import sys
import numpy as np
from PIL import Image
pre = sys.argv[1] if len(sys.argv) > 1 else 'fl'
tot = []; tiles = []
for v in range(6):
    f = np.stack([np.asarray(Image.open(f'tests/out/{pre}{v}_{i}.png').convert('RGB'), dtype=np.int16) for i in range(8)])[:, 40:]
    d = np.diff(f.sum(axis=3), axis=0)
    big = np.where(np.abs(d) > 60, np.sign(d), 0)
    # count reversals between successive big changes
    last = np.zeros(big.shape[1:], np.int8); flips = np.zeros(big.shape[1:], np.int16)
    for b in big:
        flips += (b != 0) & (last != 0) & (b != last)
        last = np.where(b != 0, b, last).astype(np.int8)
    bad = flips >= 2
    tot.append(bad.mean() * 100); im = (f[0] * 0.35).astype(np.uint8); im[bad] = (255, 30, 30); tiles.append(Image.fromarray(im).resize((520, 494)))
print(pre, 'flip-flopping pixels per view, %:', [round(float(t), 3) for t in tot], ' mean', round(float(sum(tot)) / 6, 3))
o = Image.new('RGB', (1560, 988)); [o.paste(t, ((i % 3) * 520, (i // 3) * 494)) for i, t in enumerate(tiles)]; o.save(f'tests/out/flicker_{pre}.png')

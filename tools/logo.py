"""Draws src/logo.svg (CRUMBLE! as solid block letters whose feet are breaking away)
and src/icon.svg (the C on its own). Then run: node tools/icons.mjs

Run from the project folder: python tools/logo.py   (needs fonttools, brotli and shapely)
The lettering starts from Bangers (SIL Open Font License, see public/licenses).
"""
import math
import random

from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont
from shapely import affinity
from shapely.geometry import LineString, MultiPoint, Point, Polygon, box
from shapely.ops import transform, unary_union, voronoi_diagram

FONT = 'node_modules/@fontsource/bangers/files/bangers-latin-400-normal.woff2'
OUT, ICON = 'src/logo.svg', 'src/icon.svg'
INK, FACE, DOT, SHEEN = '#1a1026', '#ffe14d', '#ff8a00', '#fffbe0'
SIDE_LOW, SIDE_RIGHT = '#8f2a2a', '#ee7414'
BURST, BURST_DOT = '#e8303f', '#ff6a4d'
DEPTH = (17, 25)          # how far the blocks run back, on screen
CHUNK = (10, 15)          # the same for the loose pieces
LINE = 7                  # outline round each block
rng = random.Random(11)


def glyph(font, ch):
    """Outline of one letter as a polygon, y down, in font units."""
    glyphs = font.getGlyphSet()
    name = font.getBestCmap()[ord(ch)]
    pen = DecomposingRecordingPen(glyphs)
    glyphs[name].draw(pen)
    rings, ring = [], []
    for op, pts in pen.value:
        if op == 'moveTo':
            ring = [pts[0]]
        elif op == 'lineTo':
            ring.append(pts[0])
        elif op == 'qCurveTo':
            pts = list(pts)
            off, end = pts[:-1], pts[-1]
            for i, c in enumerate(off):
                e = end if i == len(off) - 1 else ((c[0] + off[i + 1][0]) / 2, (c[1] + off[i + 1][1]) / 2)
                s = ring[-1]
                for k in range(1, 7):
                    t = k / 6
                    ring.append(tuple((1 - t) ** 2 * s[j] + 2 * t * (1 - t) * c[j] + t * t * e[j] for j in (0, 1)))
        elif op == 'curveTo':
            s, (a, b, e) = ring[-1], pts
            for k in range(1, 9):
                t = k / 8
                ring.append(tuple((1 - t) ** 3 * s[j] + 3 * t * (1 - t) ** 2 * a[j] + 3 * t * t * (1 - t) * b[j] + t ** 3 * e[j] for j in (0, 1)))
        elif op in ('closePath', 'endPath'):
            rings.append(ring)
    shape = Polygon()
    for r in sorted((Polygon(r).buffer(0) for r in rings), key=lambda p: -p.area):
        shape = shape.symmetric_difference(r)
    return affinity.scale(shape, 1, -1, origin=(0, 0)), glyphs[name].width


def parts(shape):
    return [p for p in getattr(shape, 'geoms', [shape]) if isinstance(p, Polygon) and p.area > 4]


def path(shape, nd=1):
    out = []
    for p in parts(shape):
        for ring in (p.exterior, *p.interiors):
            pts = list(ring.simplify(0.25).coords)[:-1]
            out.append('M' + 'L'.join(f'{x:.{nd}f} {y:.{nd}f}' for x, y in pts) + 'Z')
    return ''.join(out)


def sides(shape, depth=DEPTH):
    """The visible walls of a block, split into the ones facing down and the ones facing right."""
    dx, dy = depth
    low, right = [], []
    for p in parts(shape):
        p = Polygon(p.exterior.simplify(0.4), [i.simplify(0.4) for i in p.interiors])
        for i, ring in enumerate((p.exterior, *p.interiors)):
            pts = list(ring.coords)
            flip = 1 if ring.is_ccw == (i == 0) else -1
            for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
                nx, ny = (y1 - y0) * flip, (x0 - x1) * flip
                if nx * dx + ny * dy <= 0:
                    continue
                quad = Polygon([(x0, y0), (x1, y1), (x1 + dx, y1 + dy), (x0 + dx, y0 + dy)]).buffer(0.3, join_style=2)
                (low if ny > nx * 0.9 else right).append(quad)
    return unary_union(low), unary_union(right)


def sweep(shape, depth=DEPTH):
    return unary_union([shape, *sides(shape, depth), affinity.translate(shape, *depth)])


def dots(shape, top, bottom, step=10.5, biggest=5.6):
    """Halftone that thickens towards the foot, as round-capped zero-length strokes grouped by size."""
    x0, y0, x1, y1 = shape.bounds
    reach = shape.buffer(4)
    by_size = {}
    for r in range(int((y0 - 5) / (step / 2)), int((y1 + 5) / (step / 2)) + 1):
        y = r * step / 2
        k = max(0, min(1, (y - top) / (bottom - top)))
        d = round(biggest * 2 * max(0, k - 0.2) / 0.8 * 2) / 2
        if d < 2:
            continue
        for c in range(int(x0 / step) - 1, int(x1 / step) + 2):
            x = (c + (r % 2) / 2) * step
            if reach.contains(Point(x, y)):
                by_size.setdefault(d, []).append(f'M{x:.1f} {y:.1f}h0')
    return by_size


clips = 0


def block(shape, top, bottom, line=LINE, cracks=(), depth=DEPTH, bold=1):
    """One solid, inked, dotted piece."""
    global clips
    clips += 1
    low, right = sides(shape, depth)
    rim = shape.buffer(-5.5 * bold)
    sheen = rim.difference(affinity.translate(rim, 4.5 * bold, 5.5 * bold)).buffer(-0.7).buffer(0.7)
    out = [f'<path fill="{INK}" d="{path(sweep(shape, depth).buffer(line, join_style=1))}"/>']
    out.append(f'<path fill="{SIDE_RIGHT}" d="{path(right)}"/><path fill="{SIDE_LOW}" d="{path(low)}"/>')
    d = path(shape)
    out.append(f'<clipPath id="c{clips}"><path clip-rule="evenodd" d="{d}"/></clipPath>')
    out.append(f'<path fill="{FACE}" fill-rule="evenodd" d="{d}"/><g clip-path="url(#c{clips})" stroke="{DOT}" stroke-linecap="round">')
    for size, marks in dots(shape, top, bottom, 10.5 * bold, 5.6 * bold).items():
        out.append(f'<path stroke-width="{size}" d="{"".join(marks)}"/>')
    out.append('</g>')
    out.append(f'<path fill="{SHEEN}" d="{path(sheen)}"/>')
    for c in cracks:
        out.append(f'<path fill="{INK}" d="{path(c.intersection(shape.buffer(2)))}"/>')
    out.append(f'<path fill="none" stroke="{INK}" stroke-width="{5 * bold:g}" stroke-linejoin="round" d="{d}"/>')
    return ''.join(out)


def jagged(a, b, wobble, n):
    pts = [a]
    for i in range(1, n):
        t = i / n
        nx, ny = b[1] - a[1], a[0] - b[0]
        l = math.hypot(nx, ny)
        o = wobble * (1 if i % 2 else -1) * rng.uniform(0.35, 1)
        pts.append((a[0] + (b[0] - a[0]) * t + nx / l * o, a[1] + (b[1] - a[1]) * t + ny / l * o))
    return pts + [b]


def crack(a, b, width=7, n=6):
    """A tapering zigzag from a (wide) to b (a point)."""
    mid = jagged(a, b, 9, n)
    left, right = [], []
    nx, ny = b[1] - a[1], a[0] - b[0]
    l = math.hypot(nx, ny)
    for i, (x, y) in enumerate(mid):
        w = width / 2 * (1 - i / n)
        left.append((x + nx / l * w, y + ny / l * w))
        right.append((x - nx / l * w, y - ny / l * w))
    return Polygon(left + right[::-1]).buffer(0)


def build():
    font = TTFont(FONT)
    raw, x = [], 0
    for ch in 'CRUMBLE!':
        g, w = glyph(font, ch)
        raw.append(affinity.translate(g, x, 0))
        x += w * 0.985
    x0, y0, x1, y1 = unary_union(raw).bounds
    W, H = 1000, 268

    def warp(px, py):
        """Fit to size, then swell towards both ends so the word arches over its middle."""
        out = []
        for a, b in zip(px, py):
            u, v = (a - x0) / (x1 - x0), (b - y0) / (y1 - y0)
            top = -26 * math.sin(math.pi * u) + 12 - 34 * u
            foot = H + 34 * u - 12 * math.sin(math.pi * u)
            out.append((u * W, top + (foot - top) * v))
        return tuple(zip(*out))

    letters = [transform(warp, g.segmentize(12)) for g in raw]
    tilt = [-3, 1.5, -1, 1, -1.5, 1, 3.5, 5]
    drop = [0, 3, -3, 2, -2, 3, 2, -6]
    letters = [affinity.translate(affinity.rotate(g, t, origin='centroid'), 0, d) for g, t, d in zip(letters, tilt, drop)]

    # The breaks take corners only, so every letter still reads.
    # Each bite: letter, two ends of the break as fractions of the letter's box, chunk count, how far they fly.
    bites = [
        (1, (0.40, 1.04), (1.10, 0.64), 3, 36),
        (3, (0.52, 1.05), (1.02, 0.66), 4, 40),
        (6, (0.34, 1.06), (0.98, 0.64), 5, 62),
    ]
    chunks, cracks = [], {i: [] for i in range(len(letters))}
    for i, a, b, n, fly in bites:
        g = letters[i]
        gx0, gy0, gx1, gy1 = g.bounds
        gw, gh = gx1 - gx0, gy1 - gy0
        pa, pb = (gx0 + a[0] * gw, gy0 + a[1] * gh), (gx0 + b[0] * gw, gy0 + b[1] * gh)
        edge = jagged(pa, pb, 13, 7)
        gone = Polygon(edge + [(pb[0] + 200, pb[1] + 40), (pb[0] + 200, pa[1] + 200), (pa[0], pa[1] + 200)]).buffer(0)
        lost = g.intersection(gone)
        letters[i] = max(parts(g.difference(gone)), key=lambda p: p.area)
        lx0, ly0, lx1, ly1 = lost.bounds
        seeds = []
        while len(seeds) < n:
            q = Point(rng.uniform(lx0, lx1), rng.uniform(ly0, ly1))
            if lost.contains(q) and all(q.distance(s) > min(lx1 - lx0, ly1 - ly0) * 0.28 for s in seeds):
                seeds.append(q)
        for cell in voronoi_diagram(MultiPoint(seeds), envelope=box(lx0 - 50, ly0 - 50, lx1 + 50, ly1 + 50)).geoms:
            for piece in parts(lost.intersection(cell)):
                if piece.area < 120:
                    continue
                c = piece.centroid
                ex, ey = (pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2
                away = max(20, math.hypot(c.x - ex, c.y - ey))
                k = fly * (0.55 + away / 90)
                ux, uy = (c.x - ex) / away * 0.7 + 0.35, abs(c.y - ey) / away * 0.5 + 0.75
                moved = affinity.rotate(affinity.translate(piece, ux * k, uy * k), rng.uniform(-28, 34), origin='centroid')
                chunks.append(affinity.scale(moved, 0.92, 0.92, origin='centroid'))
        m = edge[3]
        cracks[i].append(crack(m, (m[0] - gw * 0.1, m[1] - gh * 0.42)))
    for i, a, b in [(0, (0.38, 1.0), (0.30, 0.66)), (2, (0.60, 1.0), (0.80, 0.55)), (4, (0.55, 1.0), (0.42, 0.62)), (5, (0.30, 1.0), (0.44, 0.60)), (7, (0.0, 0.42), (0.75, 0.30))]:
        gx0, gy0, gx1, gy1 = letters[i].bounds
        at = lambda f: (gx0 + f[0] * (gx1 - gx0), gy0 + f[1] * (gy1 - gy0))
        cracks[i].append(crack(at(a), at(b)))

    # Grit shaken loose under each break.
    grit = []
    for cx, cy, spread, n in [(292, 372, 34, 4), (578, 392, 44, 6), (872, 404, 40, 6)]:
        for k in range(n):
            x, y, r = cx + rng.uniform(-1, 1) * spread, cy + rng.uniform(-14, 52), 13 * 0.8 ** k + 3
            t, sides_n = rng.uniform(0, 6.28), rng.choice((4, 4, 5))
            grit.append(Polygon([(x + math.cos(t + j * 6.28 / sides_n + rng.uniform(-0.3, 0.3)) * r, y + math.sin(t + j * 6.28 / sides_n) * r * rng.uniform(0.6, 1)) for j in range(sides_n)]).convex_hull)

    top, bottom = -10, H + 20
    svg = []
    solid = unary_union([sweep(g) for g in letters])

    # Burst behind the word.
    bx0, by0, bx1, by1 = solid.bounds
    cx, cy = (bx0 + bx1) / 2, (by0 + by1) / 2 + 4
    pts, n = [], 21
    for i in range(n * 2):
        a = math.pi * 2 * i / (n * 2) - 0.2
        reach = rng.uniform(52, 84) if i % 2 == 0 else rng.uniform(-14, 6)
        # Superellipse, so the burst hugs the word's box; spikes are the same length all round.
        c, s = math.cos(a), math.sin(a)
        e = (abs(c) ** 3 + abs(s) ** 3) ** (-1 / 3)
        x, y = c * e * (bx1 - bx0) / 2, s * e * ((by1 - by0) / 2 + 26)
        l = math.hypot(x, y * 1.6)
        pts.append((cx + x + x / l * reach, cy + y + y * 1.6 / l * reach))
    burst = Polygon(pts).buffer(0)
    shade = affinity.translate(burst, 10, 13).union(burst).buffer(8, join_style=2, mitre_limit=3)
    svg.append(f'<path fill="{INK}" d="{path(shade)}"/>')
    svg.append(f'<path fill="{BURST}" d="{path(burst)}"/>')
    glow = {}
    for r in range(int(by0 / 9) - 14, int(by1 / 9) + 15):
        for c in range(int(bx0 / 18) - 10, int(bx1 / 18) + 11):
            x, y = (c + (r % 2) / 2) * 18, r * 9
            d = burst.exterior.distance(Point(x, y)) if burst.contains(Point(x, y)) else 0
            size = round(max(0, min(1, (d - 6) / 60)) * 14)
            if size >= 3 and not solid.contains(Point(x, y)):
                glow.setdefault(size, []).append(f'M{x} {y}h0')
    svg.append(f'<g stroke="{BURST_DOT}" stroke-linecap="round">' + ''.join(f'<path stroke-width="{s}" d="{"".join(m)}"/>' for s, m in glow.items()) + '</g>')

    for i, g in enumerate(letters):
        svg.append(block(g, top, bottom, cracks=cracks[i]))
    for p in sorted(chunks, key=lambda p: p.centroid.y):
        svg.append(block(p, top, bottom + 40, line=5.5, depth=CHUNK))
    svg.append(f'<path fill="{FACE}" stroke="{INK}" stroke-width="4" stroke-linejoin="round" d="{path(unary_union(grit))}"/>')

    vx0, vy0, vx1, vy1 = unary_union([shade, *[sweep(c, CHUNK).buffer(8) for c in chunks], *[g.buffer(4) for g in grit]]).bounds
    body = ''.join(svg)
    open(OUT, 'w', encoding='utf8', newline='\n').write(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vx0:.0f} {vy0:.0f} {vx1 - vx0:.0f} {vy1 - vy0:.0f}">{body}</svg>\n')
    print(f'{OUT}: {len(body) / 1024:.0f} KB, {vx1 - vx0:.0f} x {vy1 - vy0:.0f}, {len(chunks)} chunks')


def icon():
    """A full-bleed square: the C, cracked and shedding its foot, over a burst and the game's striped sky."""
    global rng
    rng = random.Random(5)
    c, _ = glyph(TTFont(FONT), 'C')
    x0, y0, x1, y1 = c.bounds
    k = 352 / (y1 - y0)
    c = affinity.scale(affinity.translate(c, -x0, -y0), k * 1.22, k, origin=(0, 0)).buffer(9).segmentize(6)
    c = affinity.rotate(c, -4, origin='centroid')
    x0, y0, x1, y1 = c.bounds
    c = affinity.translate(c, 240 - (x0 + x1) / 2, 232 - (y0 + y1) / 2)
    x0, y0, x1, y1 = c.bounds
    w, h = x1 - x0, y1 - y0

    # Its foot breaks off at the lower right.
    a, b = (x0 + w * 0.40, y1 + 10), (x0 + w * 0.66, y0 + h * 0.56)
    edge = jagged(a, b, 17, 6)
    gone = Polygon(edge + [(b[0] + 200, b[1]), (b[0] + 200, a[1] + 200), (a[0], a[1] + 200)]).buffer(0)
    lost = c.intersection(gone)
    c = max(parts(c.difference(gone)), key=lambda p: p.area)
    lx0, ly0, lx1, ly1 = lost.bounds
    seeds = MultiPoint([(lx0 + (lx1 - lx0) * u, ly0 + (ly1 - ly0) * v) for u, v in ((0.22, 0.75), (0.80, 0.30))])
    chunks = []
    for cell in voronoi_diagram(seeds, envelope=box(lx0 - 50, ly0 - 50, lx1 + 50, ly1 + 50)).geoms:
        for piece in parts(lost.intersection(cell)):
            if piece.area > 300:
                u = (piece.centroid.x - lx0) / (lx1 - lx0)
                chunks.append(affinity.rotate(affinity.translate(piece, 4 + 62 * u, 40 - 20 * u), 8 + 16 * u, origin='centroid'))
    cracks = [crack(edge[2], (x0 + w * 0.10, y0 + h * 0.54), 16), crack((x0 + w * 0.62, y0 - 4), (x0 + w * 0.46, y0 + h * 0.24), 12, 5)]

    svg = ['<rect width="512" height="512" fill="#0a8ff0"/>']
    for i in range(12):
        t = math.pi * 2 * i / 12 + 0.1
        svg.append(f'<path fill="#2fb4ff" d="M256 262L{256 + 520 * math.cos(t):.0f} {262 + 520 * math.sin(t):.0f}L{256 + 520 * math.cos(t + 0.262):.0f} {262 + 520 * math.sin(t + 0.262):.0f}Z"/>')
    n, pts = 15, []
    for i in range(n * 2):
        t, r = math.pi * i / n - 0.1, rng.uniform(236, 262) if i % 2 == 0 else rng.uniform(182, 192)
        pts.append((254 + r * math.cos(t), 252 + r * math.sin(t)))
    burst = Polygon(pts)
    svg.append('<g id="art">')
    svg.append(f'<path fill="{INK}" d="{path(affinity.translate(burst, 7, 10).union(burst).buffer(9, join_style=2, mitre_limit=3))}"/><path fill="{BURST}" d="{path(burst)}"/>')
    svg.append(block(c, 90, 400, line=11, cracks=cracks, depth=(26, 34), bold=1.7))
    for p in sorted(chunks, key=lambda p: p.centroid.x):
        svg.append(block(p, 90, 440, line=10, depth=(17, 23), bold=1.7))
    open(ICON, 'w', encoding='utf8', newline='\n').write(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">{"".join(svg)}</g></svg>\n')
    print(f'{ICON}: {len("".join(svg)) / 1024:.0f} KB, {len(chunks)} chunks')


build()
icon()

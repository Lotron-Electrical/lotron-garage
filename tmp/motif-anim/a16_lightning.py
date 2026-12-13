"""16. Lightning: each note is a forked bolt striking from the top of the wall down to its pitch height
(lower note = longer bolt), with a hot strike point and a brief sky flash. Bolts are fixed seeded shapes,
held a few frames then fading. Echoes are after-flickers of the same bolt: thinner, dimmer, ice-blue."""
from common import *

TITLE = "Lightning"
KEY_T = 0.95
KX = [0.22, 0.42, 0.60, 0.80]
# strike heights keep pitch order (D4 > C4 > B3, A4 highest); semitone steps spread so they read
KY = [0.50, 0.36, 0.22, 0.80]
TOP = 1.04


def make_bolt(seed, x_end, y_end, x_start=None):
    r = rng(seed)
    n = 14
    ys = np.linspace(TOP, y_end, n + 1)
    x0 = x_end + r.uniform(-0.12, 0.12) if x_start is None else x_start
    xs = np.linspace(x0, x_end, n + 1)
    # midpoint-style jag: random offsets, pinned at both ends
    jag = np.cumsum(r.normal(0, 0.035, n + 1))
    jag -= np.linspace(jag[0], jag[-1], n + 1)
    xs = xs + jag
    xs = np.clip(xs, 0.04, 0.96)
    main = list(zip(xs, ys))
    forks = []
    for _ in range(3):
        j = int(r.integers(2, n - 3))
        fx, fy = xs[j], ys[j]
        dirx = r.choice([-1, 1]) * r.uniform(0.04, 0.08)
        pts = [(fx, fy)]
        for s in range(5):
            fx += dirx + r.normal(0, 0.02)
            fy -= r.uniform(0.025, 0.05)
            pts.append((fx, fy))
        forks.append(pts)
    return main, forks


# A4, the big leap up, is a long diagonal strike across the sky so the high note still lands hardest
BOLTS = [make_bolt(160 + i, KX[i], KY[i], 0.30 if i == 3 else None) for i in range(4)]
WHITE = col((1.0, 0.97, 1.0))
CORE = [col(c) for c in ((0.75, 0.6, 1.0), (0.6, 0.55, 1.0), (0.55, 0.45, 1.0), (1.0, 0.8, 0.55))]
ICE = col((0.35, 0.7, 1.0))


def draw_poly(img, pts, layers, grow):
    """Draw the polyline once per segment, adding each (width, colour, gain) layer from one distance field.
    Work is cropped to the segment's box. grow 0..1 reveals it from the top down (the leader)."""
    m = len(pts) - 1
    upto = grow * m
    pad = 3.5 * max(w for w, _, _ in layers)
    for s in range(m):
        if s >= upto:
            break
        f = min(1.0, upto - s)
        x0, y0 = pts[s]
        x1, y1 = x0 + (pts[s + 1][0] - x0) * f, y0 + (pts[s + 1][1] - y0) * f
        c0 = max(int((min(x0, x1) - pad) * GW), 0)
        c1 = min(int((max(x0, x1) + pad) * GW) + 2, GW)
        r0 = max(int((1 - max(y0, y1) - pad / ASPECT) * GH), 0)
        r1 = min(int((1 - min(y0, y1) + pad / ASPECT) * GH) + 2, GH)
        if c0 >= c1 or r0 >= r1:
            continue
        xx, yy = X[:, c0:c1], Y[r0:r1]
        ax, ay = xx - x0, (yy - y0) * ASPECT
        bx, by = x1 - x0, (y1 - y0) * ASPECT
        L = bx * bx + by * by + 1e-9
        h = np.clip((ax * bx + ay * by) / L, 0, 1)
        d2 = (ax - bx * h) ** 2 + (ay - by * h) ** 2
        sub = img[r0:r1, c0:c1]
        for w, c, g in layers:
            sub += (g * np.exp(-d2 / (2 * w * w)))[..., None] * c


def frame(t):
    img = blank()
    sky = 0.0
    for (t0, i, k, g) in events():
        d = t - t0
        if d < 0 or d > 0.8:
            continue
        main, forks = BOLTS[i]
        grow = float(smooth(0.0, 0.03, d + 0.012)) if k == 0 else 1.0
        if k == 0:
            hold = 0.10 + 0.5 * (NOTES[i].dur - 0.19)          # held a few frames; A4 holds longer
            b = 1.0 if d < hold else math.exp(-(d - hold) / 0.09)
            # smooth re-strike shimmer inside the hold (no random flicker)
            b *= 0.85 + 0.15 * math.cos(2 * math.pi * d / 0.07)
            c = CORE[i]
            draw_poly(img, main, [(0.020, c, 1.1 * b), (0.0065, WHITE, 3.2 * b)], grow)
            for fk in forks:
                draw_poly(img, fk, [(0.004, WHITE, 1.6 * b), (0.012, c, 0.45 * b)], grow)
            hit = env(t, t0 + 0.02, decay=0.12)
            ex, ey = main[-1]
            splat(img, ex, ey, 0.032, c, 2.0 * hit + 0.4 * b)
            splat(img, ex, ey, 0.018, WHITE, 3.0 * hit)
            sky = max(sky, env(t, t0, decay=0.06) * (1.6 if i == 3 else 1.0))
        else:
            # after-flicker: a quick double blink of the same bolt, cold and thin
            b = g * (env(t, t0, attack=0.01, decay=0.05) + 0.6 * env(t, t0 + 0.07, attack=0.01, decay=0.05))
            if b < 0.01:
                continue
            draw_poly(img, main, [(0.012, ICE, 1.4 * b), (0.0045, WHITE * 0.6 + ICE * 0.4, 2.6 * b)], 1.0)
            if k == 1:
                for fk in forks[:2]:
                    draw_poly(img, fk, [(0.004, ICE, 1.0 * b)], 1.0)
            splat(img, main[-1][0], main[-1][1], 0.02, ICE, 1.2 * b)
    if sky > 0.01:
        # sky flash: whole wall lights from the top, then gone
        img += (sky * 0.3 * smooth(0.0, 1.0, Y) ** 1.5)[..., None] * col((0.55, 0.5, 0.9))
    # drop the faintest glow tails: the LED renderer draws barely-lit dots darker than unlit ones
    return np.maximum(img - 0.015, 0)

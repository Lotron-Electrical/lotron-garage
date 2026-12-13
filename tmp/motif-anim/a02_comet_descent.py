"""2. Comet descent: each note is a comet that streaks in from above and parks at its pitch height.
The delay echoes are ghost comets re-tracing the same path 0.4 s later, dimmer and bluer."""
from common import *

TITLE = "Comet descent"
KEY_T = 0.95
XS = [0.20, 0.40, 0.60, 0.80]
# where each comet enters (off-wall) and the bend of its path
STARTS = [(-0.15, 1.25), (1.15, 1.25), (-0.15, 1.1), (1.15, 1.3)]
BENDS = [(0.05, 0.75), (0.95, 0.8), (0.1, 0.55), (0.55, 1.2)]
COLS = [(1.0, 0.8, 0.35), (1.0, 0.55, 0.2), (1.0, 0.4, 0.3), (1.0, 0.95, 0.7)]
GHOST = (0.25, 0.55, 1.0)
TRAVEL = 0.17     # seconds the streak takes to arrive
NTRAIL = 12


def ypos(i):
    return 0.10 + 0.80 * NOTES[i].h


def path(i, u):
    (x0, y0), (x1, y1) = STARTS[i], BENDS[i]
    x2, y2 = XS[i], ypos(i)
    a, b, c = (1 - u) ** 2, 2 * u * (1 - u), u * u
    return a * x0 + b * x1 + c * x2, a * y0 + b * y1 + c * y2


def ease(u):
    return 1 - (1 - u) ** 2.2      # decelerates into its parking spot


def frame(t):
    img = blank()
    for (ta, i, k, g) in events():
        if t < ta - TRAVEL or t > ta + 1.6:
            continue
        mix = min(1.0, 0.6 + 0.15 * k) if k else 0.0
        c = col(COLS[i]) * (1 - mix) + col(GHOST) * mix
        s = (t - (ta - TRAVEL)) / TRAVEL           # 0..1 in flight, >1 parked
        hold = 0.55 if i < 3 else 0.95
        # streak: a continuous tapering tail behind the head; after arrival it slides into the parking spot
        pts = []
        for j in range(NTRAIL + 1):
            sj = s - j * 0.07
            if sj < 0 or sj > 1:
                pts.append(None)
                continue
            pts.append(path(i, ease(sj)))
        for j in range(NTRAIL):
            if pts[j] is None or pts[j + 1] is None:
                continue
            fall = (1 - j / NTRAIL) ** 1.5
            line(img, *pts[j], *pts[j + 1], 0.019 - 0.0011 * j, c, 2.0 * g * fall)
        x, y = path(i, 1.0)
        # head while flying
        if s < 1:
            hx, hy = path(i, ease(max(s, 0)))
            splat(img, hx, hy, 0.03, (1.0, 1.0, 1.0) if k == 0 else c, 2.5 * g)
        # arrival flash + parked glow
        sc = 1.0 - 0.12 * k
        splat(img, x, y, (0.07 if i < 3 else 0.12) * sc, c, 2.6 * g * env(t, ta, decay=0.1))
        splat(img, x, y, 0.03 * sc, c, 2.2 * g * env(t, ta, decay=hold))
        splat(img, x, y, 0.014, (1, 1, 1), 2.5 * g * env(t, ta, decay=0.12))
        ring(img, x, y, 0.02 + 0.35 * max(t - ta, 0), 0.012, c, 1.2 * g * env(t, ta, decay=0.15))
    return img

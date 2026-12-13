"""1. Pitch ripples: each note drops a stone at its pitch height; the delay repeats are the
outer rings of the same splash, colder and wider. Contour reads as four stones level-down-down-up."""
from common import *

TITLE = "Pitch ripples"
KEY_T = 0.95
XS = [0.22, 0.42, 0.62, 0.80]
COLS = [(1.0, 0.75, 0.3), (1.0, 0.55, 0.25), (0.95, 0.4, 0.35), (1.0, 0.85, 0.5)]


def frame(t):
    img = blank()
    for (t0, i, k, g) in events():
        d = t - t0
        if d < 0 or d > 1.4:
            continue
        n = NOTES[i]
        x, y = XS[i], 0.15 + 0.7 * n.h
        c = col(COLS[i]) * (1 - 0.18 * k) + col((0.2, 0.7, 1.0)) * (0.18 * k)
        rad = 0.03 + d * (0.26 + 0.04 * k)
        fade = math.exp(-d / 0.42)
        ring(img, x, y, rad, 0.010 + 0.004 * d, c, 2.6 * g * fade)
        if k > 0:
            splat(img, x, y, 0.025, c, 1.6 * g * env(t, t0, decay=0.15))
        if k == 0:
            splat(img, x, y, 0.035, c, 3.0 * env(t, t0, decay=0.18 if i < 3 else 0.5))
    return img

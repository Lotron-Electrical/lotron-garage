"""15. EQ skyline: four tall segmented equaliser bars, one per note. Each bar slams up to its pitch height
on the onset (white-hot top, colour by pitch) with a peak cap that hangs then falls under gravity.
Echoes are shorter cold bar pulses, and each one kicks the falling cap back up into a bounce."""
from common import *

TITLE = "EQ skyline"
KEY_T = 0.95
BX = [0.14, 0.38, 0.62, 0.86]
BW = 0.10                                    # half-width of a bar, x units
FLOOR = 0.04
# bar tops keep pitch order (D4 > C4 > B3, A4 near the ceiling); semitone steps spread so they read
HT = [0.55, 0.40, 0.27, 0.93]
SEG = (np.floor(Y[:, 0] * GH) % 3 != 0).astype(np.float32)[:, None]   # segment gaps: 1 dark row in 3
GRAV = 2.2
# colour by pitch rank: B3 violet, C4 blue, D4 green, A4 hot orange
BCOL = [hsv(0.36, 0.85, 1.0), hsv(0.6, 0.8, 1.0), hsv(0.76, 0.7, 1.0), hsv(0.08, 0.9, 1.0)]
EV = events()


def bar_level(i, t):
    lv, hot, cold = 0.0, 0.0, 0.0
    for (t0, j, k, g) in EV:
        if j != i or t < t0:
            continue
        d = t - t0
        top = FLOOR + (HT[i] - FLOOR) * (1.0 if k == 0 else 0.35 + 0.45 * g)
        hold = NOTES[i].dur if k == 0 else 0.03
        e = float(smooth(0.0, 0.02, d)) * math.exp(-max(d - hold, 0) / (0.16 if k == 0 else 0.1))
        lv = max(lv, FLOOR + (top - FLOOR) * e)
        h = env(t, t0, decay=0.09)
        if k == 0:
            hot = max(hot, h)
        else:
            cold = max(cold, h * g)
    return lv, hot, cold


def cap_height(i, t):
    """Pure function: each hit throws the cap up to (bar top + kick), it hangs, then falls; max over hits."""
    c = FLOOR
    for (t0, j, k, g) in EV:
        if j != i or t < t0:
            continue
        d = t - t0
        top = FLOOR + (HT[i] - FLOOR) * (1.0 if k == 0 else 0.35 + 0.45 * g)
        if k == 0:
            hang = NOTES[i].dur + 0.1
            y = top + 0.03 if d < hang else top + 0.03 - 0.5 * GRAV * (d - hang) ** 2
        else:
            # bounce: a short parabolic hop from wherever the bar reaches
            v = 0.9 * g + 0.25
            y = top + 0.03 + v * d - 0.5 * GRAV * 2.0 * d * d
        c = max(c, y)
    return c


def frame(t):
    img = blank()
    for i, n in enumerate(NOTES):
        lv, hot, cold = bar_level(i, t)
        base = col(BCOL[i])
        xm = smooth(BW + 0.012, BW - 0.012, np.abs(X - BX[i]))     # soft bar sides
        if lv > FLOOR + 0.005:
            ym = smooth(lv + 0.012, lv - 0.012, Y) * smooth(FLOOR - 0.01, FLOOR + 0.01, Y)
            grad = 0.45 + 0.55 * (Y - FLOOR) / max(lv - FLOOR, 1e-3)      # brighter toward the top
            c = base * (1 - 0.6 * cold) + col((0.3, 0.7, 1.0)) * (0.6 * cold)
            gain = 1.3 + 3.0 * hot + 1.2 * cold
            img += (xm * ym * SEG * grad * gain)[..., None] * c
            # white-hot top edge on the attack
            img += (xm * np.exp(-((Y - lv) * ASPECT) ** 2 / (2 * 0.012 ** 2)) * (2.5 * hot + 0.8 * cold))[..., None] * col((1, 0.95, 0.85))
        cy = cap_height(i, t)
        if cy > FLOOR + 0.01:
            cap = xm * np.exp(-((Y - cy) * ASPECT) ** 2 / (2 * 0.009 ** 2))
            img += (cap * 2.2)[..., None] * (base * 0.4 + col((1, 1, 1)) * 0.6)
        # dim floor tick so the bar slot is visible at rest
        img += (xm * np.exp(-((Y - FLOOR) * ASPECT) ** 2 / (2 * 0.01 ** 2)) * 0.25)[..., None] * base
    return img

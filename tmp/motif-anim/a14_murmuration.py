"""14. Murmuration: a seeded flock of 300 starlings drifts in smooth loops. On each note the whole flock
snaps into a tight knot at that note's pitch height (and step across the wall), flashing hot, then relaxes
back into the drift. Echoes are weaker pulls: the flock only leans toward the old points and glows cold."""
from common import *

TITLE = "Murmuration"
KEY_T = 0.95
N = 300
_r = rng(14)
PH = _r.uniform(0, 2 * math.pi, (N, 4))
FR = _r.uniform(0.6, 1.4, (N, 2))
OFF = _r.normal(0, 1, (N, 2))
LAG = _r.uniform(0.0, 0.015, N)            # particles stream in, not one block
KX = [0.20, 0.40, 0.60, 0.80]
# heights keep pitch order (D4 > C4 > B3, A4 top) but spread the semitone steps so the contour reads
KY = [0.52, 0.36, 0.20, 0.84]
KTAR = list(zip(KX, KY))
EV = events()
WARM = np.array([1.0, 0.72, 0.35], np.float32)
COLD = np.array([0.25, 0.6, 1.0], np.float32)
BASE = np.array([0.3, 0.32, 0.5], np.float32)


def flock(t):
    """Particle positions (x, y) and warm/cold glow at time t (vector over particles)."""
    tt = t - LAG
    # flock centre: slow figure-eight; individuals orbit around it in a breathing cloud
    cx = 0.5 + 0.18 * np.sin(0.9 * tt + 0.3) + 0.05 * np.sin(2.1 * tt)
    cy = 0.55 + 0.14 * np.sin(1.3 * tt + 1.1)
    spread = 0.17 + 0.04 * np.sin(1.7 * tt)
    bx = cx + spread * (OFF[:, 0] * 0.8 + 0.5 * np.sin(FR[:, 0] * tt + PH[:, 0]))
    by = cy + spread * 0.9 * (OFF[:, 1] * 0.6 + 0.5 * np.sin(FR[:, 1] * tt + PH[:, 1]))
    x, y = bx, by
    warm = np.zeros(N)
    cold = np.zeros(N)
    for (t0, i, k, g) in EV:            # time order: the latest pull wins
        d = tt - t0
        if np.all(d < 0) or np.all(d > 1.2):
            continue
        dd = np.maximum(d, 0)
        rise = np.where(d < 0, 0.0, smooth(0.0, 0.025, d))
        hold = NOTES[i].dur if k == 0 else 0.0
        w = rise * np.exp(-np.maximum(dd - hold, 0) / (0.2 if k == 0 else 0.15))
        s = w if k == 0 else (0.6 * g + 0.12) * w          # echoes: weaker pull
        x0, y0 = KTAR[i]
        knot = 0.06 + 0.04 * k
        x = x + (x0 + knot * 1.3 * OFF[:, 0] - x) * s
        y = y + (y0 + knot * 0.45 * OFF[:, 1] - y) * s
        if k == 0:
            warm += w * (0.25 + 1.1 * np.exp(-dd / 0.1))
        else:
            cold += rise * g * (2.0 * np.exp(-dd / 0.09) + 0.3 * np.exp(-dd / 0.3))
    return x, y, np.minimum(warm, 1.4), np.minimum(cold, 0.9)


def deposit(img, x, y, c):
    """Bilinear splat of many points onto the grid; c is (N, 3)."""
    fx = x * GW - 0.5
    fy = (1 - y) * GH - 0.5
    x0 = np.floor(fx).astype(int)
    y0 = np.floor(fy).astype(int)
    ax, ay = fx - x0, fy - y0
    for dx, dy, wgt in ((0, 0, (1 - ax) * (1 - ay)), (1, 0, ax * (1 - ay)), (0, 1, (1 - ax) * ay), (1, 1, ax * ay)):
        xi, yi = x0 + dx, y0 + dy
        ok = (xi >= 0) & (xi < GW) & (yi >= 0) & (yi < GH)
        np.add.at(img, (yi[ok], xi[ok]), c[ok] * wgt[ok, None])


def blur(a):
    k = np.array([0.25, 0.5, 0.25], np.float32)
    a = k[0] * np.roll(a, 1, 0) + k[1] * a + k[2] * np.roll(a, -1, 0)
    return k[0] * np.roll(a, 1, 1) + k[1] * a + k[2] * np.roll(a, -1, 1)


def frame(t):
    img = blank()
    # short motion trail: three past samples, fading
    for j, (dt, a) in enumerate(((0.0, 1.0), (0.025, 0.45), (0.05, 0.2))):
        x, y, warm, cold = flock(t - dt)
        c = BASE[None] * (0.9 - 0.5 * np.minimum(warm, 1)[:, None]) + warm[:, None] * WARM[None] + cold[:, None] * COLD[None]
        deposit(img, x, y, c * a * 0.5)
    img = blur(img) * 1.0 + img * 0.35
    img = 1.5 * img / (1.0 + 1.0 * img)
    # the knot flash itself, so the attack lands on the onset frame
    for i, n in enumerate(NOTES):
        h = env(t, n.t, decay=0.12)
        if h > 0.01:
            splat(img, KTAR[i][0], KTAR[i][1], 0.035, (1.0, 0.85, 0.6), 1.2 * h)
    for (t0, i, k, g) in EV:
        if k == 0:
            continue
        h = env(t, t0, decay=0.10) * g
        if h > 0.01:   # ghost point the echo pull is leaning toward
            ring(img, KTAR[i][0], KTAR[i][1], 0.03 + 0.25 * (t - t0), 0.01, (0.3, 0.65, 1.0), 1.5 * h)
    return img

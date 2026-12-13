"""19. Starfield warp: stars drift out from the centre. Each note is a hyperjump: from a vanishing
point at the note's pitch height, stars streak into long radial lines coloured by pitch (low = red,
high = ice blue); the vanishing point's height and the streak tilt carry the contour. Echoes are
shorter, fewer, dimmer jumps from the same point."""
from common import *

TITLE = "Starfield warp"
KEY_T = 0.90
YLO, YHI = 0.18, 0.84
NS = 60                 # ambient stars
NB = 30                 # streaks per jump

_r = rng(19)
AMB_ANG = _r.uniform(0, 2 * math.pi, NS)
AMB_PH = _r.uniform(0, 1, NS)
AMB_SP = _r.uniform(0.7, 1.3, NS)
BURST = [(_r.uniform(0, 2 * math.pi, NB), _r.uniform(0.6, 1.4, NB), _r.uniform(0, 1, NB)) for _ in NOTES]


def lines(img, x0, y0, x1, y1, w, c, gains):
    """Many soft segments in one vectorised pass; c is (3,) or (n, 3)."""
    x0, y0, x1, y1, gains = (np.asarray(v, np.float32)[:, None, None] for v in (x0, y0, x1, y1, gains))
    ax, ay = X[None] - x0, (Y[None] - y0) * ASPECT
    bx, by = x1 - x0, (y1 - y0) * ASPECT
    h = np.clip((ax * bx + ay * by) / (bx * bx + by * by + 1e-9), 0, 1)
    d2 = (ax - bx * h) ** 2 + (ay - by * h) ** 2
    a = gains * np.exp(-d2 / (2 * w * w))
    c = np.asarray(c, np.float32)
    if c.ndim == 1:
        img += a.sum(0)[..., None] * c
    else:
        img += np.einsum("nhw,nc->hwc", a, c)
    return img


def vp(i):
    return 0.5, YLO + (YHI - YLO) * NOTES[i].h


def pcol(i, k):
    h = NOTES[i].h
    c = col(hsv(-0.05 + 0.8 * h, 0.8, 1.0))       # B3 red .. A4 ice blue
    return c * (1 - 0.12 * k) + col((0.55, 0.6, 1.0)) * 0.12 * k


def warp(t):
    """Global travel distance: slow cruise plus a surge after every hit (smooth, integrated)."""
    w = 0.12 * t
    for (t0, i, k, g) in events():
        d = t - t0
        if d > 0:
            w += 0.25 * g * (1 - math.exp(-d / 0.15))
    return w


def frame(t):
    img = blank()
    w0, w1 = warp(t), warp(t - 0.05)
    rate = (w0 - w1) / 0.05
    # ambient stars from the centre: radius grows exponentially with travel, streak length = speed
    u = (AMB_PH + AMB_SP * w0 * 1.2) % 1.0
    r = 0.015 * np.exp(4.0 * u)
    tail = np.minimum(r * (1 - np.exp(-AMB_SP * rate * 0.25)), 0.22)
    dx, dy = np.cos(AMB_ANG), np.sin(AMB_ANG) / ASPECT
    b = 0.55 * smooth(0.0, 0.25, u) * (1 - smooth(0.8, 1.0, u))
    lines(img, 0.5 + dx * np.maximum(r - tail, 0), 0.5 + dy * np.maximum(r - tail, 0), 0.5 + dx * r, 0.5 + dy * r,
          0.007, (0.7, 0.75, 0.9), b)
    # hyperjumps
    for (t0, i, k, g) in events(4):
        d = t - t0
        if d < 0 or d > 0.7:
            continue
        cx, cy = vp(i)
        ang, sp, ph = BURST[i]
        c = pcol(i, k)
        n = NB if k == 0 else max(10, NB // (k + 1))
        long_ = 1.0 if k == 0 else 0.45 / k ** 0.3
        e = env(t, t0, attack=0.01, decay=0.11 if (k or i < 3) else 0.28)
        tilt = (NOTES[i].h - 0.35) * 0.9                 # streak fan tilts with pitch
        head = (0.05 + 1.1 * (1 - math.exp(-d / 0.12))) * long_
        L = (0.55 * math.exp(-d / 0.22) + 0.05) * long_
        a = ang[:n] + tilt * np.cos(ang[:n])
        dx, dy = np.cos(a), np.sin(a) / ASPECT
        hh = head * sp[:n] * (0.6 + 0.4 * ph[:n])
        tl = np.maximum(hh - L * sp[:n], 0.02)
        lines(img, cx + dx * tl, cy + dy * tl, cx + dx * hh, cy + dy * hh, 0.008, c,
              np.full(n, (2.4 if k == 0 else 2.0) * g * e))
        # flash at the vanishing point
        splat(img, cx, cy, 0.05 if k == 0 else 0.03, c * 0.5 + 0.5, (3.0 if k == 0 else 1.6) * g * e)
        if k == 0:
            line(img, 0.0, cy, 1.0, cy, 0.01, c, 1.2 * math.exp(-d / 0.08))
    return img

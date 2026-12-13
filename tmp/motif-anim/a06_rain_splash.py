"""6. Rain splash: gentle rain streaks drift down the wall. Each note is a bright drop that falls and hits
a surface line at its pitch height, throwing a crown splash. The delay echoes are rebound drips: a droplet
bounces off the splash and lands again 0.4 s later, each rebound lower, smaller and colder."""
from common import *

TITLE = "Rain splash"
KEY_T = 0.9
XS = [0.25, 0.50, 0.75, 0.50]
COLS = [(0.4, 1.0, 0.9), (0.3, 0.85, 1.0), (0.45, 0.6, 1.0), (0.85, 1.0, 1.0)]
COLD = (0.25, 0.4, 1.0)
FALL = 0.16
NDROP = 16


def lseg(img, x0, y0, x1, y1, w, c, gain):
    """Soft segment computed only inside its bounding box."""
    pad = 3 * w
    ca, cb = int(max(0, (min(x0, x1) - pad) * GW)), int(min(GW, (max(x0, x1) + pad) * GW + 1))
    ry0 = int(max(0, (1 - max(y0, y1) - pad / ASPECT) * GH)); ry1 = int(min(GH, (1 - min(y0, y1) + pad / ASPECT) * GH + 1))
    if ca >= cb or ry0 >= ry1:
        return
    xs, ys = X[:, ca:cb], Y[ry0:ry1, :]
    ax, ay = xs - x0, (ys - y0) * ASPECT
    bx, by = x1 - x0, (y1 - y0) * ASPECT
    L = bx * bx + by * by + 1e-9
    h = np.clip((ax * bx + ay * by) / L, 0, 1)
    d2 = (ax - bx * h) ** 2 + (ay - by * h) ** 2
    img[ry0:ry1, ca:cb] += (gain * np.exp(-d2 / (2 * w * w)))[..., None] * col(c)


def ysurf(i):
    return 0.10 + 0.80 * NOTES[i].h


_r = rng(6)
RAIN = [(_r.uniform(0.02, 0.98), _r.uniform(0.35, 0.55), _r.uniform(0, 1.4), _r.uniform(0.06, 0.12)) for _ in range(22)]
SPL = {}
for _k in range(7):
    _rr = rng(60 + _k)
    n = 22 if _k == 0 else 9
    a = np.linspace(0.45, math.pi - 0.45, n) + _rr.uniform(-0.1, 0.1, n)
    SPL[_k] = (np.cos(a), np.sin(a) * _rr.uniform(0.75, 1.1, n))
HALF = 0.25    # surface line half-width: lines span ~0.5 of the wall


def splash(img, x0, y0, d, scale, c, gain, k):
    """Tall crown of droplets thrown up (peak ~0.2 of wall height at scale 1), falling back under gravity."""
    ux, uy = SPL[min(k, 6)]
    g = 2.2
    for j in range(len(ux)):
        vx, vy = ux[j] * 0.6 * scale, uy[j] * 1.05 * scale
        def p(s):
            return x0 + vx * s, y0 + (vy * s - 0.5 * g * s * s) / ASPECT
        b = p(d)
        if b[1] < y0 - 0.01:
            continue
        a = p(max(d - 0.07, 0))
        lseg(img, *a, *b, 0.009 if k == 0 else 0.007, c, gain)
        splat(img, *b, 0.013 if k == 0 else 0.008, (1, 1, 1) if k == 0 else c, 0.7 * gain)
    # bright ripple running out both ways along the surface line
    rp = min(0.9 * d, HALF) * (1 if k == 0 else 0.7)
    rf = math.exp(-d / (0.35 if k == 0 else 0.2)) * smooth(HALF, HALF * 0.8, rp)
    for sgn in (-1, 1):
        lseg(img, x0, y0, x0 + sgn * rp, y0, 0.008, c, 0.9 * gain * rf)
        splat(img, x0 + sgn * rp, y0, 0.022 if k == 0 else 0.014, c * 0.5 + 0.5, 2.2 * gain * rf)


def frame(t):
    img = blank()
    # gentle rain: slow, dim, continuous streaks
    for (x, spd, ph, ln) in RAIN:
        yh = 1.15 - ((t * spd + ph) % 1.4)
        lseg(img, x, yh, x, yh + ln, 0.006, (0.25, 0.35, 0.6), 0.45)
    for i, n in enumerate(NOTES):
        x0, y0 = XS[i], ysurf(i)
        # the surface line this note lands on (dim, appears just before the first drop)
        sl = 0.35 * smooth(n.t - FALL, n.t, t)
        lseg(img, x0 - HALF, y0, x0 + HALF, y0, 0.006, (0.3, 0.5, 0.8), sl)
        # the main drop falling from the top
        d = t - n.t
        if -FALL < d < 0:
            u = (d + FALL) / FALL
            yd = 1.05 + (y0 - 1.05) * u * u
            lseg(img, x0, yd, x0, yd + 0.10, 0.012, COLS[i], 2.2)
            splat(img, x0, yd, 0.02, (1, 1, 1), 2.0)
    for (t0, i, k, g) in events():
        d = t - t0
        x0, y0 = XS[i], ysurf(i)
        mix = 0.0 if k == 0 else min(1.0, 0.45 + 0.15 * k)
        c = col(COLS[i]) * (1 - mix) + col(COLD) * mix
        # rebound drip: a droplet arcs up off this hit and lands at the next echo time
        if k + 1 < 7 and t0 + ECHO_DT < DUR and 0 <= d < ECHO_DT:
            peak = 0.16 * 0.62 ** k
            u = d / ECHO_DT
            yb = y0 + 4 * peak * u * (1 - u)
            splat(img, x0, yb, 0.013 * 0.85 ** k + 0.006, c, 1.8 * g ** 0.6)
        if d < 0 or d > 0.9:
            continue
        scale = (1.0 + 0.1 * (i == 3)) * (1.0 if k == 0 else 0.45 * 0.85 ** (k - 1))
        gain = (2.6 if k == 0 else 2.2 * g ** 0.6) * math.exp(-d / (0.28 if k == 0 else 0.2))
        splash(img, x0, y0, d, scale, c, gain, k)
        # brief wide flash band at the pitch height on the attack
        fb = env(t, t0, decay=0.05) * (1.6 if k == 0 else 0.7 * g ** 0.5)
        if fb > 1e-3:
            band = np.exp(-((Y - y0) * GH / 2.2) ** 2) * np.exp(-((X - x0) / (HALF * 1.3)) ** 2)
            img += (fb * band)[..., None] * (c * 0.6 + 0.4)
        splat(img, x0, y0, 0.04 if k == 0 else 0.022, (1, 1, 1) if k == 0 else c,
              (3.0 if k == 0 else 1.8 * g ** 0.5) * env(t, t0, decay=0.08))
    return img

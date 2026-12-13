"""3. Firework bursts: each note fires a shell that bursts at its pitch height (high note = high burst,
the A4 leap is the biggest). Sparks streak out, fall with gravity and fade. The delay echoes are smaller,
colder crackle bursts at the same spot."""
from common import *

TITLE = "Firework bursts"
KEY_T = 1.0
XS = [0.18, 0.50, 0.82, 0.50]
COLS = [(1.0, 0.7, 0.15), (1.0, 0.2, 0.5), (0.3, 1.0, 0.4), (1.0, 0.92, 0.65)]
CRACKLE = (0.5, 0.72, 1.0)
GRAV = 0.5
RISE = 0.13
TAU = 0.2


def ypos(i):
    return 0.14 + 0.74 * NOTES[i].h


def lseg(img, x0, y0, x1, y1, w, c, gain):
    """Soft segment computed only inside its bounding box (cheap for small sparks)."""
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


SPARKS = {}
for (_t, _i, _k, _g) in events():
    n = (80 if _i == 3 else 52) if _k == 0 else 12
    r = rng(100 * _i + _k)
    ang = np.linspace(0, 2 * math.pi, n, endpoint=False) + r.uniform(-0.15, 0.15, n)
    spd = np.sqrt(r.uniform(0.35, 1.0, n))
    SPARKS[(_i, _k)] = (np.cos(ang) * spd, np.sin(ang) * spd, r.uniform(0, 2 * math.pi, n))


def pos(x0, y0, vx, vy, size, d):
    sp = 1 - math.exp(-d / TAU)
    return x0 + vx * size * sp, y0 + (vy * size * sp - 0.5 * GRAV * d * d) / ASPECT


def frame(t):
    img = blank()
    for (t0, i, k, g) in events():
        d = t - t0
        x0, y0 = XS[i], ypos(i)
        if k == 0 and -RISE < d < 0:
            # rocket climbing to its burst height just before the note
            u = (d + RISE) / RISE
            ry = y0 * (1 - (1 - u) ** 2)
            line(img, x0, max(ry - 0.15, 0), x0, ry, 0.007, (1.0, 0.75, 0.4), 0.8)
            splat(img, x0, ry, 0.014, (1, 0.9, 0.7), 1.5)
        life = 1.6 if k == 0 else 0.75
        if d < 0 or d > life:
            continue
        h = NOTES[i].h
        mix = 0.0 if k == 0 else min(1.0, 0.55 + 0.15 * k)
        c = col(COLS[i]) * (1 - mix) + col(CRACKLE) * mix
        size = (0.10 + 0.36 * h) * (1.6 if i < 3 else 1.15) * (1.0 if k == 0 else 0.5 * 0.85 ** (k - 1))
        vx, vy, ph = SPARKS[(i, k)]
        fade = math.exp(-d / (0.5 if k == 0 else 0.22)) * smooth(life, life * 0.6, d)
        hot = c * 0.6 + col((1, 1, 1)) * 0.4 * math.exp(-d / 0.15)
        gain = (2.2 if k == 0 else 2.4 * g ** 0.5) * fade
        w = 0.011 if k == 0 else 0.008
        tl = 0.09 if k == 0 else 0.05
        for j in range(len(vx)):
            px, py = pos(x0, y0, vx[j], vy[j], size, d)
            qx, qy = pos(x0, y0, vx[j], vy[j], size, max(d - tl, 0))
            s = 1.0 if k == 0 else 0.6 + 0.4 * math.sin(ph[j] + d * 30)  # crackle shimmer, smooth in t
            lseg(img, qx, qy, px, py, w, hot, gain * s)
        # burst flash, sized by pitch, short so it never washes the wall
        splat(img, x0, y0, (0.07 + 0.08 * h) * (1 if k == 0 else 0.45), (1.0, 0.95, 0.85) if k == 0 else c,
              (3.4 if k == 0 else 1.6 * g ** 0.5) * env(t, t0, decay=0.07))
        if k == 0:
            splat(img, x0, y0, 0.025, (1, 1, 1), 3.0 * env(t, t0, decay=0.16))
    return img

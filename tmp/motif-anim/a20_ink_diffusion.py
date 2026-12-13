"""20. Ink diffusion: a coloured ink drop lands at each note's pitch height (level, down, down, big
up) with a bright splash, then spreads in smooth smoky swirls carried by a seeded curl flow.
Echoes are smaller second drops of paler ink beside the first, each fainter and cooler."""
from common import *
from scipy.ndimage import gaussian_filter

TITLE = "Ink diffusion"
KEY_T = 0.95
XS = [0.20, 0.40, 0.60, 0.80]
YLO, YHI = 0.15, 0.82
COLS = [(1.0, 0.1, 0.7), (1.0, 0.5, 0.0), (1.0, 0.08, 0.1), (0.05, 0.7, 1.0)]
PALE = col((0.75, 0.8, 1.0))
M = 400                 # ink particles per drop
DT = 1 / 120.0
STEPS = int(2.6 / DT) + 2
MAXK = 5


def py(i):
    return YLO + (YHI - YLO) * NOTES[i].h


def vel(x, y, t):
    """Divergence-free swirl: velocity = curl of a seeded stream function (x, y in x units)."""
    u = np.zeros_like(x)
    v = np.zeros_like(x)
    for (kx, ky, a, p, w) in WAVES:
        ph = kx * x + ky * y + p + w * t
        # psi = a sin(ph): u = dpsi/dy, v = -dpsi/dx
        c = a * np.cos(ph)
        u += c * ky
        v -= c * kx
    return u, v


_r = rng(20)
WAVES = []
for _j in range(7):                 # cellular swirls about 0.4 wall-widths across, slowly turning
    _a, _m = _j * math.pi / 7 + _r.uniform(0, 0.3), _r.uniform(12, 17)
    WAVES.append((_m * math.cos(_a), _m * math.sin(_a), _r.uniform(0.005, 0.008), _r.uniform(0, 6.3), _r.uniform(-1.2, 1.2)))


def drop_xy(i, k):
    """Where each drop lands (x, y) in x/y units; echoes land beside the first, alternating sides."""
    side = (1 if k % 2 else -1) * (0.05 + 0.02 * k) if k else 0.0
    return XS[i] + side, py(i)


def simulate(i, k, seed):
    """Particle paths for one drop, (STEPS, M, 2) in wall coords. Precomputed once, so frame(t) is pure."""
    r = rng(seed)
    x0, y0 = drop_xy(i, k)
    ang = r.uniform(0, 2 * math.pi, M)
    spd = r.gamma(3.0, 0.33, M) * (2.9 if k == 0 else 1.3)          # splash outward, slows quickly
    px = np.full(M, x0) + r.normal(0, 0.004, M)
    py_ = np.full(M, y0 * ASPECT) + r.normal(0, 0.004, M)          # work in square units
    out = np.zeros((STEPS, M, 2), np.float32)
    t0 = NOTES[i].t + k * ECHO_DT
    for s in range(STEPS):
        out[s, :, 0], out[s, :, 1] = px, py_ / ASPECT
        tt = s * DT
        damp = math.exp(-tt / 0.09)
        u, v = vel(px, py_, t0 + tt)
        grow = min(tt / 0.25, 1.0)                                  # swirl takes over as the splash dies
        jit = r.normal(0, 0.06, (2, M)) * math.sqrt(DT)            # seeded slow diffusion
        px = px + (np.cos(ang) * spd * damp + u * 7 * grow) * DT + jit[0]
        py_ = py_ + (np.sin(ang) * spd * damp + v * 7 * grow - 0.02 * grow) * DT + jit[1]
    return out


PATHS = {(i, k): simulate(i, k, 100 + 10 * i + k) for i in range(4) for k in range(MAXK + 1)}


def deposit(acc, xy, w):
    """Bilinear splat of particles into a (GH, GW) grid."""
    gx = xy[:, 0] * GW - 0.5
    gy = (1 - xy[:, 1]) * GH - 0.5
    ix, iy = np.floor(gx).astype(int), np.floor(gy).astype(int)
    fx, fy = gx - ix, gy - iy
    for ox, oy, ww in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
        xx, yy = ix + ox, iy + oy
        ok = (xx >= 0) & (xx < GW) & (yy >= 0) & (yy < GH)
        np.add.at(acc, (yy[ok], xx[ok]), (w * ww)[ok])


def frame(t):
    img = blank()
    fresh = np.zeros((GH, GW, 3), np.float32)
    old = np.zeros((GH, GW, 3), np.float32)
    for (t0, i, k, g) in events(MAXK):
        d = t - t0
        if d < 0:
            continue
        s = d / DT
        si = int(s)
        if si >= STEPS - 1 or d > 0.8:
            continue
        f = s - si
        xy = PATHS[(i, k)][si] * (1 - f) + PATHS[(i, k)][si + 1] * f
        c = col(COLS[i]) if k == 0 else col(COLS[i]) * (0.65 - 0.06 * k) + PALE * (0.35 + 0.06 * k)
        life = math.exp(-d / (0.3 if k == 0 else 0.26)) * (1 - smooth(0.6, 0.8, d)) * smooth(0.0, 0.02, d)
        acc = np.zeros((GH, GW), np.float32)
        deposit(acc, xy, np.full(M, 1.0, np.float32))
        mix = smooth(0.05, 0.45, d)                                   # young ink sharp, old ink smoky
        amp = (190.0 if k == 0 else 60.0) / M * g ** 0.7 * life
        fresh += (acc * amp * (1 - mix))[..., None] * c
        old += (acc * amp * mix * 1.8)[..., None] * c
        # the drop itself landing: a bright bead and a thin splash ring right on the onset
        x0, y0 = drop_xy(i, k)
        e = env(t, t0, attack=0.008, decay=0.10 if (k or i < 3) else 0.2)
        splat(img, x0, y0, 0.11 if k == 0 else 0.05, c, (2.4 if k == 0 else 1.6) * g ** 0.6 * env(t, t0, attack=0.008, decay=0.07))
        splat(img, x0, y0, 0.03 if k == 0 else 0.018, c * 0.5 + 0.5, (2.5 if k == 0 else 1.6) * g ** 0.6 * e)
        if d < 0.35:
            ring(img, x0, y0, 0.05 + d * 1.0, 0.014, c, (1.8 if k == 0 else 0.9) * g * math.exp(-d / 0.09))
    img += gaussian_filter(fresh, (0.7, 0.7, 0)) + gaussian_filter(old, (1.5, 1.5, 0))
    return img

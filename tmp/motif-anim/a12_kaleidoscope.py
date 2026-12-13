"""12. Kaleidoscope: 6-fold mirrored symmetry about the centre. The motif contour is a growing line
inside one wedge (radius = note order, angle inside the wedge = pitch), mirrored into 12 sectors.
Echoes redraw the same segment with the whole figure rotated further each repeat, dimmer and colder."""
from common import *

TITLE = "Kaleidoscope"
KEY_T = 0.95
CX, CY = 0.5, 0.5
WEDGE = math.pi / 3
DX = X - CX                       # (1, GW)
DY = (Y - CY) * ASPECT            # (GH, 1)
R = np.sqrt(DX * DX + DY * DY)
TH = np.arctan2(DY, DX)
RAD = [0.22, 0.32, 0.42, 0.56]    # radius = note order
R0 = 0.11


def ang(n):
    return 0.07 + 0.40 * n.h        # pitch -> angle inside the 30 degree half-wedge


PTS = [(r * math.cos(ang(n)), r * math.sin(ang(n))) for r, n in zip(RAD, NOTES)]
START = (R0 * math.cos(ang(NOTES[0])), R0 * math.sin(ang(NOTES[0])))
SEGS = [(START, PTS[0])] + [(PTS[i - 1], PTS[i]) for i in range(1, 4)]


def pcol(h):
    # low = violet, mid = magenta, high = hot gold-white
    lo, mid, hi = col((0.45, 0.2, 1.0)), col((1.0, 0.25, 0.7)), col((1.0, 0.85, 0.45))
    return lo * (1 - h) + hi * h if h > 0.5 else lo * (1 - 2 * h) + mid * (2 * h)


def fold(rot):
    a = np.mod(TH - rot, WEDGE)
    a = np.where(a > WEDGE / 2, WEDGE - a, a)
    return R * np.cos(a), R * np.sin(a)


def seg_d(fx, fy, p0, p1, frac):
    x0, y0 = p0
    x1 = x0 + (p1[0] - x0) * frac
    y1 = y0 + (p1[1] - y0) * frac
    bx, by = x1 - x0, y1 - y0
    L = bx * bx + by * by + 1e-9
    hh = np.clip(((fx - x0) * bx + (fy - y0) * by) / L, 0, 1)
    return np.sqrt((fx - x0 - bx * hh) ** 2 + (fy - y0 - by * hh) ** 2), (x1, y1)


def glow(img, d, w, c, gain):
    img += (gain * np.exp(-(d * d) / (2 * w * w)))[..., None] * c


def frame(t):
    img = blank()
    spin = 0.12 * t
    folds = {}
    for (t0, i, k, g) in events():
        d = t - t0
        if d < 0 or d > 1.6:
            continue
        rot = spin + k * 0.30
        if k not in folds:
            folds[k] = fold(rot)
        fx, fy = folds[k]
        n = NOTES[i]
        c = pcol(n.h)
        if k:
            c = c * (1 - 0.22 * k) + col((0.2, 0.6, 1.0)) * (0.22 * k)
        grow = float(smooth(0.0, 0.07, d)) if k == 0 else 1.0
        sd, tip = seg_d(fx, fy, SEGS[i][0], SEGS[i][1], max(grow, 0.02))
        hold = n.dur if k == 0 else 0.0
        fade = math.exp(-max(d - hold, 0) / (0.5 if k == 0 else 0.22))
        hit = env(t, t0, decay=0.12)
        glow(img, sd, 0.0085, c, (1.1 + 2.2 * hit) * g * fade)
        glow(img, sd, 0.03, c, 0.10 * g * fade)
        # node burst at the note point (attack flash)
        pd = np.sqrt((fx - tip[0]) ** 2 + (fy - tip[1]) ** 2)
        glow(img, pd, 0.016 + 0.016 * hit, c, (2.6 * hit + 0.3 * fade) * g)
        if k == 0:
            # spoke from centre for the attack: fills the wall at the hit
            glow(img, np.abs(R - RAD[i] - 0.25 * (1 - hit)), 0.008, c, 0.7 * hit)
    # persistent dim figure of the played contour (k=0 frame) so the shape stays readable
    fx, fy = fold(spin)
    for i, n in enumerate(NOTES):
        d = t - n.t
        if d < 0.07:
            continue
        sd, _ = seg_d(fx, fy, SEGS[i][0], SEGS[i][1], 1.0)
        glow(img, sd, 0.008, pcol(n.h), 0.22 * math.exp(-d / 2.2))
    splat(img, CX, CY, 0.02, (1.0, 0.9, 1.0), 0.8 * sum(env(t, n.t, decay=0.15) for n in NOTES))
    return img

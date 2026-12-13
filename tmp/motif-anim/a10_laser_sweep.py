"""10. Laser sweep: hard laser fans from the two bottom corners. Each note snaps the beams to the
angle that crosses at its pitch height in the middle of the wall, with a hot flare at the crossing.
Each echo repeats the sweep with a thinner, fainter, colder fan."""
from common import *

TITLE = "Laser sweep"
KEY_T = 0.95
COLS = [(1.0, 0.15, 0.25), (1.0, 0.2, 0.55), (0.95, 0.2, 0.85), (1.0, 0.35, 0.15)]
COLD = col((0.2, 0.55, 1.0))
LEN = 1.8


def ytarget(i):
    return 0.12 + 0.8 * NOTES[i].h


def ang_at(t, D, corner):
    """beam angle (radians, in aspect space) at time t for the copy delayed by D; snaps between notes"""
    sx = 0.0 if corner == 0 else 1.0
    def a(i):
        return math.atan2(ytarget(i) * ASPECT, 0.5 - sx)
    out = a(0)
    for i in range(1, 4):
        f = float(smooth(NOTES[i].t + D - 0.004, NOTES[i].t + D + 0.03, t))
        out += (a(i) - a(i - 1)) * f
    return out


def beam(img, sx, ang, w, c, gain):
    ex, ey = sx + LEN * math.cos(ang), LEN * math.sin(ang) / ASPECT
    d = dist_seg(sx, 0.0, ex, ey)
    img += (gain * (np.exp(-d * d / (2 * w * w)) + 0.18 * np.exp(-d * d / (2 * (4 * w) ** 2))))[..., None] * c
    return img


def frame(t):
    img = blank()
    for k in range(N_ECHO + 1):
        D = k * ECHO_DT
        g = ECHO_DECAY ** k
        hit = sum(env(t, n.t + D, 0.008, (0.20 if n.midi != 69 else 0.45) if k == 0 else 0.18) for n in NOTES)
        if NOTES[0].t + D - 0.01 > t:
            continue
        cur = max([i for i in range(4) if NOTES[i].t + D <= t + 0.03] or [0])
        hold = (0.25 if k == 0 else 0.0) * math.exp(-max(0.0, t - 1.3) / 0.6)
        gain = g * (hold + 2.4 * hit)
        if gain < 0.01:
            continue
        mix = min(0.9, 0.3 * k)
        c = col(COLS[cur]) * (1 - mix) + COLD * mix
        w = 0.011 if k == 0 else 0.008
        spread = 0.06 if k == 0 else 0.035
        for corner in (0, 1):
            sx = 0.0 if corner == 0 else 1.0
            a = ang_at(t, D, corner)
            for j in (-1, 0, 1):
                beam(img, sx, a + j * spread, w, c, gain * (1.0 if j == 0 else 0.55))
        yh = ytarget(cur)
        splat(img, 0.5, yh, 0.045, (1, 0.9, 0.9) if k == 0 else (0.6, 0.8, 1.0), 2.2 * g * hit)
    return img

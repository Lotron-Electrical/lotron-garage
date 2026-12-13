"""13. Tunnel rush: square rings rush outward from the centre like a tunnel. Each note fires a bright
square ring whose starting size and colour are its pitch (big + hot = high); echoes are the same ring
launched further down the tunnel: smaller, dimmer and colder, then rushing out."""
from common import *

TITLE = "Tunnel rush"
KEY_T = 0.95
CX, CY = 0.5, 0.5
SQ = np.maximum(np.abs(X - CX), np.abs((Y - CY) * ASPECT))   # square "radius", x units
EDGE = 0.5 * ASPECT + 0.05                                     # past the top/bottom edge


def pcol(h):
    # low = deep red, high = hot white-yellow
    return col(hsv(0.0 + 0.14 * h, 0.85 - 0.45 * h, 1.0))


def sq_ring(img, rad, w, c, gain):
    d = SQ - rad
    img += (gain * np.exp(-(d * d) / (2 * w * w)))[..., None] * c


def frame(t):
    img = blank()
    # ambient tunnel: dim cyan squares streaming out on a perspective law, continuous in t
    for j in range(7):
        z = 1.0 - ((t * 0.55 + j / 7.0) % 1.0)          # depth 1 -> 0
        rad = 0.035 / (z + 0.06)
        if rad > EDGE:
            continue
        a = float(smooth(0.0, 0.15, 1 - z)) * 0.18
        sq_ring(img, rad, 0.006 + 0.01 * (1 - z), col((0.15, 0.4, 0.9)), a)
    for (t0, i, k, g) in events():
        d = t - t0
        if d < 0 or d > 1.2:
            continue
        n = NOTES[i]
        c = pcol(n.h)
        if k:
            c = c * max(1 - 0.3 * k, 0.1) + col((0.15, 0.55, 1.0)) * min(0.3 * k, 0.9)
        r0 = (0.05 + 0.40 * n.h) * (0.5 ** k)            # pitch sets the size; echoes start deeper
        rad = r0 * math.exp(d * (2.4 + 0.4 * k)) + 0.08 * d
        if rad > EDGE + 0.1:
            continue
        hit = env(t, t0, decay=0.10)
        hold = n.dur if k == 0 else 0.0
        fade = math.exp(-max(d - hold * 0.5, 0) / 0.45)
        w = 0.010 + 0.012 * rad
        sq_ring(img, rad, w, c, (2.2 + 3.0 * hit) * g * fade)
        if k == 0:
            # white-hot core line on the attack, plus a soft halo
            sq_ring(img, rad, 0.006, col((1, 1, 1)), 2.5 * hit)
            sq_ring(img, rad, 0.05, c, 0.35 * hit)
    # centre vanishing-point glow pulses with notes
    splat(img, CX, CY, 0.035, (0.6, 0.8, 1.0), 0.5 + sum(1.5 * env(t, n.t, decay=0.15) for n in NOTES))
    return img

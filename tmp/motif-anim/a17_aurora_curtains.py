"""17. Aurora curtains: slow vertical green/violet ribbons wave across the wall. Each note ignites
the whole curtain at its pitch height (a hard bright lower edge with rays shooting upward);
each delay echo is a dimmer violet ripple sweeping sideways through the curtain at that height."""
from common import *

TITLE = "Aurora curtains"
KEY_T = 0.95
YLO, YHI = 0.12, 0.82
GREEN = col((0.25, 1.0, 0.45))
VIOLET = col((0.65, 0.25, 1.0))
HOT = col((0.85, 1.0, 0.8))


def ph(i):
    return YLO + (YHI - YLO) * NOTES[i].h


def curtain(t):
    """(GH, GW) ribbon density: 4 sinuous vertical folds plus fine ray striation."""
    c = np.zeros((GH, GW), np.float32)
    for j, (x0, a, f, sp, w) in enumerate([(0.18, 0.08, 3.1, 0.55, 0.07), (0.42, 0.10, 2.3, -0.4, 0.09),
                                           (0.66, 0.07, 3.7, 0.7, 0.06), (0.86, 0.09, 2.7, -0.6, 0.08)]):
        cx = x0 + a * np.sin(f * Y + sp * t * 2.2 + j) + 0.03 * np.sin(1.3 * t + 2 * j)
        c += np.exp(-((X - cx) ** 2) / (2 * w * w))
    rays = (0.5 + 0.5 * np.cos(X * 70 + 1.5 * np.sin(Y * 4 + t * 0.9))) ** 1.5
    return c * rays


def frame(t):
    img = blank()
    c = curtain(t)
    # resting curtain: dim, green low, violet high, fading at the very top
    vert = smooth(0.0, 0.25, Y) * (1 - 0.6 * smooth(0.7, 1.0, Y))
    base = (0.15 + 0.05 * math.sin(t * 1.7)) * c * vert
    img += base[..., None] * (GREEN * (1 - Y[..., None]) + VIOLET * Y[..., None])
    for (t0, i, k, g) in events():
        d = t - t0
        if d < 0 or d > 1.6:
            continue
        yh = ph(i)
        below = np.exp(-np.maximum(yh - Y, 0) ** 2 / (2 * 0.018 ** 2))
        above = np.exp(-np.maximum(Y - yh, 0) / (0.17 if k == 0 else 0.11))
        band = below * above                                # sharp lower edge at the pitch, rays upward
        if k == 0:
            e = env(t, t0, attack=0.01, decay=0.15 if i < 3 else 0.42)
            amp = (0.04 + 1.0 * c) * band * e * 2.2
            img += amp[..., None] * (GREEN * 0.8 + HOT * 0.6 * math.exp(-d / 0.08))
            # the lower edge itself flares white across the full wall on the attack
            edge = np.exp(-((Y - yh) * ASPECT) ** 2 / (2 * 0.012 ** 2))
            img += (edge * 2.2 * math.exp(-d / 0.08))[..., None] * HOT
        else:
            # echo: a ripple sweeping sideways (alternate direction each repeat)
            s = d / 0.55
            cx = -0.15 + 1.3 * s if (k + i) % 2 else 1.15 - 1.3 * s
            sweep = np.exp(-((X - cx) ** 2) / (2 * 0.09 ** 2))
            fade = math.exp(-d / 0.6) * smooth(0.0, 0.03, d)
            amp = (0.05 + 1.0 * c) * band * sweep * g * fade * 5.0
            cc = VIOLET * (0.55 + 0.1 * k) + GREEN * max(0.45 - 0.1 * k, 0)
            img += amp[..., None] * cc
            edge = np.exp(-((Y - yh) * ASPECT) ** 2 / (2 * 0.012 ** 2)) * sweep
            img += (edge * 1.8 * g * fade)[..., None] * col((0.8, 0.6, 1.0))
    return img

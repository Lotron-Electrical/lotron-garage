"""11. Plasma shader: a domain-warped plasma colour field, continuous in t and dim at rest. Each note
injects a bright hue wave that bursts out of a horizontal band at its pitch height and rolls up and
down through the warp; echoes are softer, wider, colder repeats of the same wave."""
from common import *

TITLE = "Plasma shader"
KEY_T = 0.95
HUES = [0.02, 0.92, 0.82, 0.12]


def warp(t):
    u, v = X * 3.0, Y * 3.0 * ASPECT
    qx = np.sin(u * 1.3 + 0.9 * t) + np.sin(v * 1.7 - 0.6 * t)
    qy = np.cos(u * 1.1 - 0.7 * t) + np.sin(v * 1.2 + 0.8 * t)
    p = np.sin(u + 1.4 * qx + 0.5 * t) + np.sin(v + 1.4 * qy - 0.4 * t) + np.sin((u + v) * 0.7 + qx * qy)
    return p / 3.0, qy


def hue_rgb(h):
    h = np.asarray(h)[..., None]
    return np.clip(np.abs(np.mod(h * 6 + col((0, 4, 2)), 6) - 3) - 1, 0, 1)


def frame(t):
    p, qy = warp(t)
    ridge = 0.5 + 0.5 * np.cos(np.pi * 3.0 * p)          # 0..1 veins of the plasma
    vein = ridge ** 3
    img = (0.10 * vein)[..., None] * hue_rgb(0.62 + 0.15 * p + 0.03 * t)
    img = np.repeat(img, 1, 0).astype(np.float32)
    yw = Y + 0.035 * qy                                     # warped height for the waves
    for (t0, i, k, g) in events():
        d = t - t0
        if d < 0 or d > 1.0:
            continue
        y0 = 0.1 + 0.8 * NOTES[i].h
        front = 0.62 * d
        w = 0.022 + 0.012 * k + 0.02 * d
        dy = np.abs(yw - y0) * ASPECT
        wave = np.exp(-((dy - front) ** 2) / (2 * w * w))
        band = np.exp(-(dy ** 2) / (2 * (0.03 + 0.015 * k) ** 2))
        e = env(t, t0, 0.012, (0.35 if i < 3 else 0.6) if k == 0 else 0.3)
        eb = env(t, t0, 0.010, 0.14 if k == 0 else 0.12)
        fade = math.exp(-d / (0.28 if i < 3 else 0.42))
        hue = HUES[i] + 0.10 * p + 0.06 * k
        sat_mix = min(0.8, 0.25 * k)
        c = hue_rgb(hue) * (1 - sat_mix) + col((0.4, 0.6, 1.0)) * sat_mix
        amp = (0.05 + 0.95 * ridge ** 3) * g
        img += ((2.4 if k == 0 else 2.0) * amp * (wave * fade * min(1.0, e * 3) + 1.2 * band * eb))[..., None] * c
    return img

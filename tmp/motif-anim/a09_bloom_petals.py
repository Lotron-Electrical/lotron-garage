"""9. Bloom petals: a flower opening at the centre. Each note adds a ring of petals whose length is
its pitch (A4 petals reach the edges). Each echo re-opens the same ring rotated a step further,
paler and thinner, so afterimages pinwheel round the flower."""
from common import *

TITLE = "Bloom petals"
KEY_T = 0.95
CX, CY = 0.5, 0.5
R = np.sqrt((X - CX) ** 2 + ((Y - CY) * ASPECT) ** 2)
TH = np.arctan2((Y - CY) * ASPECT, X - CX)
NP = [6, 6, 6, 8]
OFF = [0.0, 0.5, 0.25, 0.75]          # fraction of the petal spacing
HUES = [0.08, 0.95, 0.88, 0.13]


def petals(img, npet, a0, L, width, c, gain):
    sp = 2 * np.pi / npet
    dth = np.mod(TH - a0 + sp / 2, sp) - sp / 2
    u = np.clip(R / max(L, 1e-3), 0, 1)
    w = width * np.sin(np.pi * np.clip(u, 0.0, 1.0) ** 0.8) + 1e-3
    lat = R * np.sin(np.abs(dth))
    m = np.exp(-lat * lat / (2 * w * w)) * smooth(1.0, 0.92, u) * (np.cos(dth) > 0)
    img += (gain * m * (0.35 + 0.8 * u) * smooth(0.015, 0.07, R))[..., None] * col(c)
    return img


def frame(t):
    img = blank()
    for (t0, i, k, g) in events():
        d = t - t0
        if d < 0 or d > 1.3:
            continue
        n = NOTES[i]
        L = (0.05 + 0.48 * n.h) * float(smooth(0, 0.11, d)) * (1 + 0.15 * d)
        a0 = (OFF[i] + 0.5 * (k % 2) + 0.12 * k) * 2 * np.pi / NP[i] + 0.25 * d
        s = 1.0 if k == 0 else max(0.2, 0.55 - 0.08 * k)
        c = hsv(HUES[i] - 0.04 * k, s, 1.0)
        e = env(t, t0, 0.012, (0.20 if i < 3 else 0.24) if k == 0 else 0.20)
        petals(img, NP[i], a0, L, (0.035 if i < 3 else 0.05) * (1 if k == 0 else 0.7), c, (1.5 if k == 0 else 1.9) * g * e)
        if k == 0:
            splat(img, CX, CY, 0.03 + 0.03 * n.h, (1, 0.9, 0.7), 1.6 * env(t, t0, 0.01, 0.15))
    # pistil: small steady heart once the flower is open
    splat(img, CX, CY, 0.025, (1.0, 0.75, 0.3), 0.6 * float(smooth(0.15, 0.25, t)) * math.exp(-max(0, t - 1.5) / 1.5))
    return img

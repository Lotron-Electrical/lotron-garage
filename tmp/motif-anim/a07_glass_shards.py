"""7. Glass shards: the wall is a seeded field of straight-edged Voronoi shards. Each note cracks and
lights a cluster of shards centred at its pitch height; each echo flashes the neighbouring shards
(mirrored to the other side, colder, dimmer), like reflections in broken glass."""
from common import *

TITLE = "Glass shards"
KEY_T = 0.95

_r = rng(707)
NS = 95
SX = _r.uniform(0.02, 0.98, NS)
SY = _r.uniform(0.02, 0.98, NS)
_d = np.sqrt((X[..., None] - SX) ** 2 + ((Y[..., None] - SY) * ASPECT) ** 2)   # (GH,GW,NS)
_o = np.sort(_d, axis=-1)
IDX = np.argmin(_d, axis=-1)                       # shard id per dot
EDGE = np.exp(-((_o[..., 1] - _o[..., 0]) ** 2) / (2 * 0.010 ** 2)).astype(np.float32)   # crack lines
# facet shading: a fixed linear gradient inside each shard so it reads as glass, not flat paint
_ang = _r.uniform(0, 2 * np.pi, NS)
FACET = (0.65 + 0.35 * np.cos(_ang[IDX]) * np.clip((X - SX[IDX]) * 6, -1, 1)
         + 0.25 * np.sin(_ang[IDX]) * np.clip((Y - SY[IDX]) * 6, -1, 1)).astype(np.float32)
FACET = np.clip(FACET, 0.3, 1.2)
del _d, _o

XS = [0.30, 0.45, 0.60, 0.50]
COLS = [(1.0, 0.6, 0.15), (1.0, 0.35, 0.1), (1.0, 0.15, 0.25), (1.0, 0.85, 0.35)]
ICE = col((0.35, 0.7, 1.0))


def frame(t):
    img = blank()
    fill = np.zeros((GH, GW, 3), np.float32)
    crack = np.zeros((GH, GW, 3), np.float32)
    for (t0, i, k, g) in events():
        d = t - t0
        if d < 0 or d > 1.6:
            continue
        n = NOTES[i]
        y0 = 0.1 + 0.8 * n.h
        if k == 0:
            x0, rad = XS[i], 0.14 + (0.10 if i == 3 else 0.0)
        else:  # reflections: neighbouring shards, alternating side, drifting outward
            s = -1 if k % 2 else 1
            x0, rad = XS[i] + s * (0.16 + 0.04 * k), 0.095
        ds = np.sqrt((SX - x0) ** 2 + ((SY - y0) * ASPECT) ** 2)
        w = np.exp(-(ds * ds) / (2 * rad * rad))
        w = np.where(w > 0.25, w, 0.0)
        e_fill = env(t, t0, 0.012, 0.14 if k else (0.17 if i < 3 else 0.26))
        e_crack = env(t, t0, 0.008, 0.30 if k == 0 else 0.18)
        c = col(COLS[i]) * (1 - min(0.85, 0.3 * k)) + ICE * min(0.85, 0.3 * k)
        wf = w[IDX][..., None]
        fill += wf * c * (2.6 * g * e_fill if k == 0 else 3.0 * g * e_fill)
        # crack lines glow white-hot just after the hit, a bit beyond the lit cluster
        wc = np.exp(-(ds * ds) / (2 * (rad * 1.2) ** 2))[IDX][..., None]
        crack += wc * EDGE[..., None] * (col((1, 1, 1)) * 0.6 + c * 0.6) * (2.4 * g * e_crack)
    img += fill * FACET[..., None] + crack
    # faint resting lattice so the glass is always there
    img += EDGE[..., None] * col((0.05, 0.07, 0.10))
    return img

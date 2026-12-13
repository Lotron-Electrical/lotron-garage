"""4. Zone strobes: the wall is four vertical zones, one per note. Each note slams its zone as a solid
block filled from the floor up to its pitch height, with a white-hot cap. The delay echoes re-strobe the
same zone dimmer, colder and as scan-lined blocks so they read as repeats, not new notes."""
from common import *

TITLE = "Zone strobes"
KEY_T = 0.9
COLS = [(1.0, 0.55, 0.05), (1.0, 0.15, 0.35), (0.75, 0.1, 1.0), (1.0, 0.85, 0.3)]
ICE = (0.2, 0.55, 1.0)
GAP = 0.012   # black gutter between zones (x units)


def top(i):
    return 0.12 + 0.84 * NOTES[i].h


ZONE = [smooth(i / 4 + GAP, i / 4 + GAP + 0.02, X) * smooth((i + 1) / 4 - GAP, (i + 1) / 4 - GAP - 0.02, X)
        for i in range(4)]
SCAN = (0.5 + 0.5 * np.cos(Y * GH * math.pi / 1.5)) ** 2      # horizontal scan lines for echoes


def frame(t):
    img = blank()
    for (t0, i, k, g) in events():
        d = t - t0
        if d < 0 or d > 1.2:
            continue
        hy = top(i)
        # fill sweeps up from the floor in ~2 frames, then holds
        fill = hy * (1 - math.exp(-d / 0.022))
        body = smooth(fill + 0.012, fill - 0.012, Y)
        cap = np.exp(-((Y - fill) * GH / 1.4) ** 2)
        mix = 0.0 if k == 0 else min(1.0, 0.55 + 0.15 * k)
        c = col(COLS[i]) * (1 - mix) + col(ICE) * mix
        held = NOTES[i].dur if k == 0 else 0.0
        eb = env(t, t0, attack=0.008, decay=0.10 if k else 0.12) if d > held else 1.0
        if k == 0 and d > held:
            eb = env(t - held, t0, attack=0.0001, decay=0.12)
        ec = env(t, t0, attack=0.008, decay=0.30 if k == 0 else 0.18)
        tex = 1.0 if k == 0 else 0.25 + 0.75 * SCAN
        # brighter near the floor so the block feels slammed upward
        grad = 0.55 + 0.45 * (1 - Y / max(hy, 1e-3)).clip(0, 1)
        a = (2.6 * g ** 0.8 * eb) * body * grad * tex
        img += (a * ZONE[i])[..., None] * c
        img += ((2.8 * g ** 0.7 * ec) * cap * ZONE[i])[..., None] * (c * 0.5 + 0.5)
    # the A4 leap slams the whole wall for an instant, top-weighted, then gets out of the way
    n = NOTES[3]
    fl = env(t, n.t, attack=0.008, decay=0.05)
    if fl > 1e-3:
        img += (0.9 * fl * Y ** 1.5 * sum(ZONE))[..., None] * col((1.0, 0.9, 0.6))
    # faint pitch tick per zone after its first hit, so the contour stays readable between strobes
    for i, n in enumerate(NOTES):
        if t > n.t:
            m = 0.35 * smooth(0, 0.05, t - n.t) * smooth(3.7, 3.2, t)
            img += (m * np.exp(-((Y - top(i)) * GH / 1.0) ** 2) * ZONE[i])[..., None] * col(COLS[i])
    return img

"""5. Spiral galaxy: a slowly turning two-armed galaxy. Each note flings out a bright spiral arm whose
reach (radius) is its pitch: level, shorter, shorter, then the A4 arm reaches the wall edge. The delay
echoes are copies of those arms swung further round the spin, fainter and bluer."""
from common import *

TITLE = "Spiral galaxy"
KEY_T = 0.95
CX, CY = 0.5, 0.5
SPIN = 0.9             # rad/s, the galaxy's slow turn
ECHO_ROT = 0.85        # extra swing per echo
WIND = 4.2             # how tightly arms curl (rad per unit radius)
COLS = [(1.0, 0.6, 0.1), (1.0, 0.3, 0.15), (1.0, 0.15, 0.5), (1.0, 0.9, 0.55)]
BLUE = (0.25, 0.5, 1.0)
BASE = [0.3, 0.3 + math.pi / 2, 0.3 + math.pi, 0.3 + 3 * math.pi / 2]
NSEG = 14


def lseg(img, x0, y0, x1, y1, w, c, gain):
    """Soft segment computed only inside its bounding box."""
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


def reach(i):
    return 0.13 + 0.46 * NOTES[i].h


def arm_pt(a0, r):
    a = a0 + WIND * r
    return CX + r * math.cos(a), CY + r * math.sin(a) / ASPECT


def frame(t):
    img = blank()
    rot = SPIN * t
    # background galaxy: two dim arms of soft dust, turning slowly
    for arm in range(2):
        a0 = rot + arm * math.pi
        prev = arm_pt(a0, 0.03)
        for j in range(1, 11):
            r = 0.03 + 0.045 * j
            p = arm_pt(a0, r)
            lseg(img, *prev, *p, 0.016 + 0.01 * r, (0.25, 0.2, 0.55), 0.22 * (1 - j / 12))
            prev = p
    splat(img, CX, CY, 0.06, (0.6, 0.45, 0.9), 0.5)
    for (t0, i, k, g) in events():
        d = t - t0
        if d < 0 or d > 1.1:
            continue
        mix = 0.0 if k == 0 else min(1.0, 0.5 + 0.17 * k)
        c = col(COLS[i]) * (1 - mix) + col(BLUE) * mix
        a0 = BASE[i] + rot + k * ECHO_ROT
        R = reach(i) * (1.0 if k == 0 else 0.92)
        # the arm is flung out from the core in a couple of frames
        grow = R * (1 - math.exp(-d / 0.035))
        hold = NOTES[i].dur if k == 0 else 0.0
        fade = math.exp(-max(d - hold, 0) / (0.32 if k == 0 else 0.2))
        gain = 1.8 * g ** 0.75 * fade
        r0 = 0.05
        prev = arm_pt(a0, r0)
        for j in range(1, NSEG + 1):
            r = r0 + (grow - r0) * j / NSEG if grow > r0 else r0
            p = arm_pt(a0, r)
            # brighter and thicker toward the flung tip
            lseg(img, *prev, *p, 0.007 + 0.008 * j / NSEG, c, gain * (0.25 + 0.75 * (j / NSEG) ** 1.5))
            prev = p
        tip = arm_pt(a0, grow)
        splat(img, *tip, 0.03 if k == 0 else 0.02, c * 0.6 + 0.4 if k == 0 else c, 3.0 * g * env(t, t0, decay=0.15 + 0.2 * (i == 3)))
        splat(img, *tip, 0.022, c, gain)
        # core kick on every hit
        splat(img, CX, CY, 0.04 + 0.03 * (i == 3), c, 1.2 * g * env(t, t0, decay=0.1))
    return img

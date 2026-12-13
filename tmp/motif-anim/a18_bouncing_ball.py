"""18. Bouncing ball: one big bright ball bounces left to right, landing on four wide pads exactly
on the note onsets; pad height = pitch (level, down, down, big leap up). Each landing squashes the
ball and blooms a flash along the pad row. The delay is a train of three smaller blue ghost balls
0.4 s apart on the same path, re-lighting the pads more softly on the echo times."""
from common import *

TITLE = "Bouncing ball"
KEY_T = 0.84
PX = [0.16, 0.38, 0.60, 0.82]
YLO, YHI = 0.10, 0.72
PADW = 0.12
COLS = [(1.0, 0.8, 0.2), (1.0, 0.55, 0.15), (1.0, 0.3, 0.2), (1.0, 0.95, 0.55)]
BALL = (1.0, 0.85, 0.45)
GHOST = col((0.25, 0.6, 1.0))
R = 0.11
GSCALE = [0.55, 0.45, 0.38]


def py(i):
    return YLO + (YHI - YLO) * NOTES[i].h


KNOTS = [(-0.25, -0.1, 1.15)] + [(n.t, PX[i], py(i)) for i, n in enumerate(NOTES)] + [(1.45, 1.2, 0.5)]
APEX = [0.0, 0.14, 0.12, 0.12, 0.10, 0.2]


def pos(tau):
    """Contact point (x, y) of the ball's bottom on the shared path, None off path."""
    if tau <= KNOTS[0][0] or tau >= KNOTS[-1][0]:
        return None
    for s in range(len(KNOTS) - 1):
        (t0, x0, y0), (t1, x1, y1) = KNOTS[s], KNOTS[s + 1]
        if t0 <= tau < t1:
            u = (tau - t0) / (t1 - t0)
            if s == 0:
                y = y0 + (y1 - y0) * u * u
            else:
                y = y0 + (y1 - y0) * u + 4 * (max(y0, y1) + APEX[s] - max(y0, y1)) * u * (1 - u)
            return x0 + (x1 - x0) * u, y
    return None


def squash(tau):
    s = 0.0
    for n in NOTES:
        d = tau - n.t
        if -0.04 < d < 0.12:
            s = max(s, math.exp(-((d - 0.012) / 0.035) ** 2))
    return s


def ellipse(img, x, y, rx, ry, c, gain):
    q = ((X - x) / rx) ** 2 + (((Y - y) * ASPECT) / ry) ** 2
    img += (gain * np.exp(-q * q * 1.3))[..., None] * col(c)


def draw_ball(img, tau, c, gain, r):
    p = pos(tau)
    if p is None:
        return
    x, y = p
    sq = squash(tau)
    rx, ry = r * (1 + 0.55 * sq), r * (1 - 0.42 * sq)
    yc = y + ry / ASPECT                      # bottom of the ball sits on the pad
    ellipse(img, x, yc, rx, ry, c, gain * (1 + 0.8 * sq))
    splat(img, x - 0.25 * rx, yc + 0.3 * ry / ASPECT, r * 0.35, (1, 1, 1), gain * 0.5)


def frame(t):
    img = blank()
    for i in range(4):     # resting pads: wide bright bars
        line(img, PX[i] - PADW, py(i), PX[i] + PADW, py(i), 0.011, COLS[i], 0.9)
    for (t0, i, k, g) in events(3):
        d = t - t0
        if d < -0.01 or d > 0.8:
            continue
        x, y = PX[i], py(i)
        e = env(t, t0, attack=0.008, decay=0.13 if k == 0 else 0.10)
        if k == 0:
            c = col(COLS[i])
            spread = PADW + 2.2 * d                       # flash blooms along the pad row
            line(img, x - spread, y, x + spread, y, 0.02, c, 3.0 * e)
            line(img, x - spread, y, x + spread, y, 0.007, (1, 1, 1), 2.5 * e)
            splat(img, x, y + 0.02, 0.10, c, 1.8 * env(t, t0, attack=0.008, decay=0.07))     # squash flash under the ball
        else:
            c = GHOST * 0.8 + col(COLS[i]) * 0.2
            spread = PADW + 0.6 * d
            line(img, x - spread, y, x + spread, y, 0.014, c, 2.4 * g ** 0.6 * e)
            splat(img, x, y + 0.01, 0.07, c, 1.5 * g ** 0.6 * e)
    for k in (3, 2, 1):
        draw_ball(img, t - k * ECHO_DT, GHOST + col((0.2, 0.2, 0.2)), 1.5 * 0.75 ** k, R * GSCALE[k - 1])
    draw_ball(img, t, BALL, 2.0, R)
    return img

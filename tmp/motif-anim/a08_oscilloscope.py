"""8. Oscilloscope: one glowing phosphor trace across the wall. Its level glides/steps to each note's
pitch and rings with a decaying wobble on every attack. The delay echoes are fading phosphor copies
of the trace, delayed by 0.4 s each, so they replay the contour behind it in cooler colours."""
from common import *

TITLE = "Oscilloscope"
KEY_T = 0.95
GREEN = col((0.35, 1.0, 0.45))
COPY = [col((0.3, 0.9, 0.9)), col((0.25, 0.6, 1.0)), col((0.35, 0.4, 1.0)), col((0.45, 0.3, 0.9))]


def lv(h):
    return 0.1 + 0.8 * h


def level(tau):
    y = lv(NOTES[0].h)
    for n in NOTES[1:]:
        y += (lv(n.h) - y) * float(smooth(n.t - 0.005, n.t + 0.035, tau))
    return y


def ringing(tau):
    """vertical wobble amplitude and phase drive from note attacks at local time tau"""
    a = 0.0
    for n in NOTES:
        d = tau - n.t
        if d >= 0:
            a += (0.09 if n.midi != 69 else 0.14) * math.exp(-d / 0.16) * smooth(0, 0.01, d)
    return a


def trace(img, D, c, gain, t):
    tau = t - D
    y0 = level(tau)
    a = ringing(tau)
    xs = X[0]
    y = y0 + a * np.sin(2 * np.pi * (3.0 * xs - 9.0 * tau)) * np.sin(np.pi * xs) + 0.006 * np.sin(2 * np.pi * (1.3 * xs + 0.7 * t))
    slope = np.gradient(y, xs) * ASPECT
    dy = (Y - y[None, :]) * ASPECT / np.sqrt(1 + slope[None, :] ** 2)
    img += (gain * np.exp(-dy * dy / (2 * 0.011 ** 2)))[..., None] * c * 1.4
    img += (gain * 0.22 * np.exp(-dy * dy / (2 * 0.035 ** 2)))[..., None] * c
    return img


def frame(t):
    img = blank()
    # main trace: idle glow that swells on each attack
    hit = sum(env(t, n.t, 0.01, 0.22 if n.midi != 69 else 0.5) for n in NOTES)
    base = 0.35 * float(smooth(0.10, 0.19, t)) * math.exp(-max(0.0, t - 1.4) / 1.2)
    g0 = base + 1.5 * hit
    if g0 > 0.01:
        trace(img, 0.0, GREEN + col((0.6, 0.3, 0.5)) * min(1.0, hit), g0, t)
        # attack flash: a broad bloom band at the new level to fill the wall
        img += (0.45 * hit * np.exp(-((Y - level(t)) * ASPECT) ** 2 / (2 * 0.12 ** 2)))[..., None] * GREEN * 0.5
    for k in range(1, N_ECHO + 1):
        D = k * ECHO_DT
        g = ECHO_DECAY ** k
        e = sum(env(t, n.t + D, 0.01, 0.20 if n.midi != 69 else 0.4) for n in NOTES)
        held = math.exp(-max(0.0, t - (NOTES[-1].t + D + 0.4)) / 0.25) * float(smooth(NOTES[0].t + D - 0.02, NOTES[0].t + D, t))
        gk = g * (0.35 * held + 2.4 * e)
        if gk > 0.01:
            trace(img, D, COPY[min(k - 1, 3)], gk, t)
    return img

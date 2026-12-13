"""Shared kit for the 20 Dream Dog motif animations.

Field: a GW x GH LED wall (60 x 70). Coordinates: x 0..1 left to right, y 0..1 BOTTOM to TOP.
An effect module defines TITLE (str) and frame(t) -> float32 array (GH, GW, 3), linear light, may exceed 1.
render.py turns that into a 360 x 420 LED-dot video with glow, 30 fps, 2 time subframes, his clip audio.
Distances: all helpers measure in x units (1.0 = wall width); y is scaled by ASPECT so circles are round.
"""
import math
import numpy as np

GW, GH = 60, 70
FPS = 30
DUR = 3.776
AUDIO = "C:/Users/Lloyd Gibbs/Claude Projects/voice-claude/chief-home/tmp/rec0614/audio.wav"


class Note:
    def __init__(self, t, name, midi, dur):
        self.t, self.name, self.midi, self.dur = t, name, midi, dur
        # pitch height 0..1: A3 (57) = 0, B4 (71) = 1. B3 low, A4 high.
        self.h = (midi - 57.0) / 14.0


# Pitch tracked from his clip (onsets.py): level D4, down C4, down B3, up A4 held.
NOTES = [Note(0.19, "D4", 62, 0.21), Note(0.41, "C4", 60, 0.20),
         Note(0.62, "B3", 59, 0.19), Note(0.81, "A4", 69, 0.40)]
ECHO_DT = 0.40      # the delay line, measured
ECHO_DECAY = 0.55   # gain per repeat
N_ECHO = 6
DOWNBEATS = [0.14, 1.74, 3.34]  # kick downbeats in the clip (bar = 1.6 s)

X = (np.arange(GW) + 0.5)[None, :] / GW            # (1, GW)
Y = 1.0 - (np.arange(GH) + 0.5)[:, None] / GH      # (GH, 1), 1 at top
ASPECT = GH / GW  # y units -> x units


def events(max_echo=N_ECHO):
    """Every hit: (t, note_index, echo_k, gain). echo_k 0 is the played note."""
    out = []
    for i, n in enumerate(NOTES):
        for k in range(max_echo + 1):
            t = n.t + k * ECHO_DT
            if t < DUR:
                out.append((t, i, k, ECHO_DECAY ** k))
    return sorted(out)


def env(t, t0, attack=0.012, decay=0.35):
    """0 before t0, fast smooth rise, exponential fall. Smooth, no steps."""
    d = t - t0
    if d < 0:
        return 0.0
    if d < attack:
        return 0.5 - 0.5 * math.cos(math.pi * d / attack)
    return math.exp(-(d - attack) / decay)


def smooth(a, b, x):
    x = np.clip((x - a) / (b - a), 0.0, 1.0)
    return x * x * (3 - 2 * x)


def blank():
    return np.zeros((GH, GW, 3), np.float32)


def col(c):
    return np.asarray(c, np.float32)


def dist(x, y):
    return np.sqrt((X - x) ** 2 + ((Y - y) * ASPECT) ** 2)


def splat(img, x, y, r, c, gain=1.0):
    """Soft round blob, radius r (x units)."""
    d = dist(x, y)
    img += (gain * np.exp(-(d * d) / (2 * r * r)))[..., None] * col(c)
    return img


def dist_seg(x0, y0, x1, y1):
    ax, ay = X - x0, (Y - y0) * ASPECT
    bx, by = x1 - x0, (y1 - y0) * ASPECT
    L = bx * bx + by * by + 1e-9
    h = np.clip((ax * bx + ay * by) / L, 0, 1)
    return np.sqrt((ax - bx * h) ** 2 + (ay - by * h) ** 2)


def line(img, x0, y0, x1, y1, w, c, gain=1.0):
    d = dist_seg(x0, y0, x1, y1)
    img += (gain * np.exp(-(d * d) / (2 * w * w)))[..., None] * col(c)
    return img


def ring(img, cx, cy, rad, w, c, gain=1.0):
    d = dist(cx, cy)
    img += (gain * np.exp(-((d - rad) ** 2) / (2 * w * w)))[..., None] * col(c)
    return img


def hsv(h, s, v):
    """h 0..1 -> rgb tuple."""
    h = h % 1.0
    i = int(h * 6) % 6
    f = h * 6 - int(h * 6)
    p, q, u = v * (1 - s), v * (1 - s * f), v * (1 - s * (1 - f))
    return [(v, u, p), (q, v, p), (p, v, u), (p, q, v), (u, p, v), (v, p, q)][i]


def rng(seed):
    return np.random.default_rng(seed)

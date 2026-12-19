"""Round 3 camera: both garage films as one unbroken take by a person walking with a camera.
Lloyd 2026-12-19 19:30: "the camera movements are almost too perfect ... Like a videographer is taking the footage?"; 00:18 one continuous shot, never
fading between shots; 17:18 the orbit is a 360 orbit around the car; 17:17 the wander takes "cinematic shots of the ceiling and the car and the room".

Three layers, all worked out once for the whole film, so every render card gets the same camera:
  1 the walk    where the camera goes: waypoints with human timing (slow, uneven, short stops), never faster than SPEED_MAX
  2 the eye     the operator aims to keep the whole car in the picture, reacting a little late and never dead centre
  3 the hands   real recorded handheld motion (handheld-motion.json: CC0 data, EatTheFuture camera_shakify), stronger while walking
One fixed wide lens per film: a person filming does not zoom while walking.

Blender coordinates, metres: room x -3.75..3.75, y -4.25..4.25, ceiling 3.0. Car nose toward -y (lounge and workshop wall), tail toward +y (roller door).
Mirror wall at -x, display cases and wall art at +x. The car's outline is car-hull.json (blender_garage.py GARAGE_HULL).
Resource cost: numpy on 1800 rows, under 2 s, nothing left running.  Failure modes: a missing data file raises at import; no silent fallback.
"""
import json, math, os
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
FPS, FILM_S = 30, 60.0
N = int(FPS * FILM_S)
HULL = np.array(json.load(open(os.path.join(HERE, 'car-hull.json'))), float)
HANDS = json.load(open(os.path.join(HERE, 'handheld-motion.json')))
HALF_H, HALF_W = 18.0, 18.0 * 9 / 16     # mm on the 36 mm tall sensor
SPEED_MAX = 1.0                          # m/s: a careful walk with a camera
MARGIN = 0.04                            # share of the half frame kept clear round the car

# (seconds, camera x, y, height, pitch in degrees, what the operator is doing)
ORBIT_START = 0.80                        # rear three-quarter, tail lights
ORBIT_RADII = dict(right=3.12, left=3.40, back=3.70, front=3.42)   # in front of the cases, off the mirror, off the door, in front of the workshop bench
ORBIT_H = [(0, 1.10, 5), (9, 1.30, 5), (18, 1.12, 5), (27, 1.02, 5), (36, 1.18, 6), (46, 1.38, 5), (54, 1.15, 6), (60, 1.10, 5)]   # seconds, height, pitch
ORBIT_PACE = [(0, 0.55), (4, 1.0), (12, 1.12), (18, 0.88), (25, 1.05), (31, 0.86), (39, 1.15), (47, 0.95), (55, 1.05), (60, 0.6)]   # uneven human pace (relative)

WANDER = [
    (0.0,   2.45,  3.45, 0.50,  6, 'crouched at the tail lights, holds'),
    (3.5,   2.40,  3.45, 0.50,  6, 'still crouched'),
    (10.5,  0.35,  3.72, 1.00, 12, 'stands up and walks behind the car, ceiling over the wing'),
    (15.0,  0.00,  3.72, 1.05, 20, 'stops square on the tail, tips up: the ceiling fills the frame over the car'),
    (18.0, -0.30,  3.72, 1.10, 16, 'holds the ceiling'),
    (25.5, -2.85,  2.95, 1.85,  2, 'walks round the corner, camera lifted to eye height: cases and wall art behind the car'),
    (28.5, -3.05,  2.55, 1.85,  2, 'slows for the cases'),
    (38.0, -3.25, -1.85, 1.15,  7, 'walks along the mirror wall, coming down to waist height'),
    (43.0, -2.10, -3.05, 0.85, 10, 'low at the front corner, roller door behind'),
    (49.5,  0.30, -3.42, 1.05,  4, 'crosses the nose in front of the bench'),
    (55.0,  2.15, -3.05, 1.30, 14, 'front corner by the tyre rack, tips up: ceiling, car and mirror wall'),
    (60.0,  2.75, -2.55, 1.45, 12, 'eases back along the car and ends there'),
]

def _smooth(x, sec):
    """zero-lag Gaussian, ends held"""
    s = sec * FPS; k = int(3 * s) + 1; w = np.exp(-0.5 * (np.arange(-k, k + 1) / s) ** 2); w /= w.sum()
    return np.convolve(np.pad(x, k, mode='edge'), w, 'valid')

def _keys(rows, col, t):
    """smooth through the keys without overshoot: eased between neighbours, then rounded like a body in motion"""
    ks = np.array([r[0] for r in rows], float); vs = np.array([r[col] for r in rows], float)
    return _smooth(np.interp(t, ks, vs), 0.9)

def _hands(ch, idx, strength_t):
    """a recorded take played end to end over the whole film: each join cross-faded for a second so it never jumps"""
    src = np.array(HANDS[ch][idx], float); src = src - src.mean(); fps0 = HANDS['fps']
    one = np.interp(np.arange(0, (len(src) - 1) / fps0, 1 / FPS), np.arange(len(src)) / fps0, src); L, x = len(one), FPS
    out = np.zeros(N + L + x); wt = np.zeros_like(out); env = np.ones(L); r = 0.5 - 0.5 * np.cos(np.linspace(0, math.pi, x)); env[:x] = r; env[-x:] = r[::-1]
    for s in range(-L // 3, N, L - x):
        a, b = max(0, s), min(len(out), s + L); out[a:b] += (one * env)[a - s:b - s]; wt[a:b] += env[a - s:b - s]
    return (out / np.maximum(wt, 1e-6))[:N] * strength_t

def _axes(yaw, pitch):
    f = np.stack([np.sin(yaw) * np.cos(pitch), np.cos(yaw) * np.cos(pitch), np.sin(pitch)], -1)
    r = np.stack([np.cos(yaw), -np.sin(yaw), np.zeros_like(yaw)], -1)
    return f, r, np.cross(r, f)

def extent(pos, f, r, u):
    """the car's edges in tangent units for every frame: left, right, bottom, top, nearest depth"""
    d = HULL[None] - pos[:, None]; z = np.einsum('nkj,nj->nk', d, f); zc = np.maximum(z, 0.10)
    x = np.einsum('nkj,nj->nk', d, r) / zc; y = np.einsum('nkj,nj->nk', d, u) / zc
    return x.min(1), x.max(1), y.min(1), y.max(1), z.min(1)

def _orbit_path(t):
    pace = _smooth(np.interp(t, *zip(*ORBIT_PACE)), 1.0); ang = np.concatenate([[0], np.cumsum(pace)[:-1]]); ang = ORBIT_START + 2 * math.pi * ang / ang[-1]
    R = ORBIT_RADII; s, c = np.sin(ang), np.cos(ang); n = 3.0
    ax = np.where(s > 0, R['right'], R['left']); ay = np.where(c > 0, R['back'], R['front'])
    rad = ((np.abs(s) / ax) ** n + (np.abs(c) / ay) ** n) ** (-1 / n)
    return _smooth(rad * s, 0.5), _smooth(rad * c, 0.5), _keys(ORBIT_H, 1, t), np.radians(_keys(ORBIT_H, 2, t))

def build(mode):
    t = np.arange(N) / FPS
    if mode == 'orbit-walk': x, y, z, pitch = _orbit_path(t)
    elif mode == 'wander-walk': x, y, z = (_keys(WANDER, i, t) for i in (1, 2, 3)); pitch = np.radians(_keys(WANDER, 4, t))
    else: raise ValueError('unknown camera ' + mode)
    speed = _smooth(np.hypot(np.gradient(x), np.gradient(y)) * FPS, 0.5)
    walk = 0.45 + 0.55 * np.clip(speed / 0.35, 0, 1)              # hands are steadier standing still
    pos = np.stack([x, y, z], -1) + np.stack([_hands('location', i, walk * HANDS['use_location']) for i in range(3)], -1)
    yaw = np.arctan2(-pos[:, 0], -0.3 - pos[:, 1])
    for _ in range(25):
        f, r, u = _axes(yaw, pitch); e = extent(pos, f, r, u); yaw = yaw + 0.6 * np.arctan((e[0] + e[1]) / 2)
    yaw = np.unwrap(yaw)
    late = np.concatenate([np.full(8, yaw[0]), yaw[:-8]])         # the operator follows the car about a quarter second late
    eye = _smooth(late, 0.45) + np.radians(0.9) * np.sin(t * 0.61 + 0.7) * np.sin(t * 0.23 + 1.9)   # and never holds it dead centre
    rot = [_hands('rotation_euler', i, walk * HANDS['use_rotation']) for i in range(3)]
    yaw2, pitch2, roll = eye + rot[2], pitch + rot[0], rot[1]
    f, r, u = _axes(yaw2, pitch2); cr, sr = np.cos(roll)[:, None], np.sin(roll)[:, None]; r, u = r * cr + u * sr, u * cr - r * sr
    e = extent(pos, f, r, u)
    need = np.minimum(HALF_W / np.maximum(-e[0], e[1]), HALF_H / np.maximum(-e[2], e[3])) * (1 - MARGIN)   # longest lens that still holds the whole car, frame by frame
    lens = float(min(need.min(), 16.0))
    return dict(t=t, pos=pos, f=f, r=r, u=u, lens=lens, need=need, ext=e, speed=speed)

_CACHE = {}
def film(mode):
    if mode not in _CACHE: _CACHE[mode] = build(mode)
    return _CACHE[mode]
MODES = ('orbit-walk', 'wander-walk')

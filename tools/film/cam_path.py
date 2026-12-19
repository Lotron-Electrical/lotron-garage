"""Camera paths for the garage films, shared by blender_garage.py (render) and cam_check.py (the check before any rental).

Blender coordinates: car centred on the origin lying along y (4.6 m long, 1.93 m wide), floor z=0, ceiling z=3.0,
room x -3.5..3.5, y -4.05..4.05.

orbit(t): one full turn around the car over the film (Lloyd 17:23: "supposed to be doing a 360 orbit around the car").
wander(t): planned shots of the car, the ceiling and the room (Lloyd 17:17: "cinematic shots of the ceiling and the car
and the room"); every aim point is on the car or the ceiling, never a bare wall.
"""
import math

FILM_S = 60.0

def orbit(t, r=3.3, h=1.0, c=0.8, turns=1.0, aim=(0.0, 0.55, 0.6)):
    a = c + 2 * math.pi * turns * t / FILM_S
    return (r * math.sin(a), r * math.cos(a), h), aim, 13.0

# t (s), camera (x, y, z), aim (x, y, z), lens mm
WANDER = [   # car front is -y, rear (tail lights) is +y
    (0.0,  ( 2.6,  3.4, 0.50), ( 0.0,  1.8, 0.60), 16.0),   # low rear three-quarter on the tail lights
    (7.5,  ( 2.8,  0.0, 0.50), ( 0.0,  0.0, 0.60), 16.0),   # side profile, low
    (15.0, ( 2.2, -3.5, 0.80), ( 0.0, -1.8, 0.60), 15.0),   # front three-quarter
    (19.0, ( 1.2, -3.7, 1.30), ( 0.0, -1.6, 1.00), 15.0),   # hold on the nose as the camera climbs
    (22.5, ( 0.0, -3.6, 1.80), ( 0.0, -0.5, 3.00), 14.0),   # crane up in front, tilt to the ceiling show
    (30.0, (-2.2, -2.0, 2.00), ( 0.5,  1.5, 3.00), 13.0),   # high, looking across the ceiling
    (34.0, (-2.9, -2.8, 2.10), ( 0.6,  0.5, 1.30), 13.0),   # tilt down onto the car from above
    (40.0, (-2.0, -2.3, 1.50), ( 0.0,  0.3, 0.60), 13.0),   # front-left three-quarter, 3 m from the car centre: car reads, room and ceiling behind
    (46.0, (-2.7,  1.2, 0.35), ( 0.0,  0.0, 1.40), 14.0),   # far side at wheel height, looking up past the car
    (52.5, ( 0.0,  3.7, 0.90), ( 0.0,  0.0, 0.60), 16.0),   # push to the tail lights
    (60.0, ( 0.0,  3.3, 1.20), ( 0.0,  0.0, 0.90), 16.0),
]

def _cr(p0, p1, p2, p3, u):
    """Catmull-Rom between p1 and p2: passes through every key with no jolt."""
    return tuple(0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u ** 3)
                 for a, b, c, d in zip(p0, p1, p2, p3))

def wander(t, keys=WANDER):
    t = max(keys[0][0], min(keys[-1][0], t))
    i = max(j for j in range(len(keys) - 1) if keys[j][0] <= t) if t < keys[-1][0] else len(keys) - 2
    k0, k1 = keys[max(i - 1, 0)], keys[i]; k2, k3 = keys[i + 1], keys[min(i + 2, len(keys) - 1)]
    u = (t - k1[0]) / (k2[0] - k1[0])
    pos = _cr(k0[1], k1[1], k2[1], k3[1], u); aim = _cr(k0[2], k1[2], k2[2], k3[2], u)
    lens = k1[3] + (k2[3] - k1[3]) * (3 * u * u - 2 * u ** 3)
    return pos, aim, lens

def at(mode, t):
    return orbit(t) if mode == 'orbit360' else wander(t)

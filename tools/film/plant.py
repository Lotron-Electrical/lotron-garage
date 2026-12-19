"""The film's rubber plants (Lloyd 2026-12-19 21:34 "the plant leaves should be attached to the stems properly", 21:35 "the plant should have proper soil",
and the leaves move out of the way when the camera goes through, then settle). Shapes and bending are plain numpy, so test_plant.py checks them without Blender.
  Attached   every leaf (stalk and blade) is one sheet whose first ring sits inside its stem; bending turns it about that joint and the joint never moves.
  Brush      leaves within REACH of the lens turn away from it at once; when it has gone they spring back with a small wobble. Whatever is still inside LENS of the lens is moved out of it.
  Same on every card: a frame's leaves are worked out from the camera's last SETTLE seconds, never from the frame rendered before.
Resource cost: a few hundredths of a second a plant a frame.  Failure modes: a lens inside the pot or a woody stem is not handled here; walk_check.py refuses that path."""
import math
import numpy as np
REACH, LENS, SETTLE, FPS = 0.50, 0.13, 2.5, 30
# centre x, centre y (Blender room metres), half width, half depth, height, seed: the two front corners; the left one stands off the side wall so the sliding door can run and park behind it
PLANTS = [(-2.95, 3.40, 0.51, 0.49, 1.13, 2), (2.951, 3.732, 0.38, 0.385, 0.90, 5)]
NT, NS, NU = 13, 5, 7      # rings along the blade, along the stalk, points across


def boxes():   # for walk_check.py, in the page's axes (x, up, -y)
    return [dict(tag='dec', name='plant_%d' % i, pad=False, min=[x - hx, 0, -y - hy], max=[x + hx, h, -y + hy]) for i, (x, y, hx, hy, h, _) in enumerate(PLANTS)]


def _unit(v): return v / max(1e-9, float(np.linalg.norm(v)))


def _leaf(root, d, out, L, H):
    """one leaf: a round stalk that flattens into the blade, all one sheet"""
    up = np.array([0, 0, 1.0]); side = np.cross(up, out); S, W = L * 0.22, L * 0.50; v, s, t_, u_ = [], [], [], []
    for m in range(NS + NT):
        stalk = m < NS; t = 0.0 if stalk else (m - NS) / (NT - 1); l = S * m / NS if stalk else S + L * t
        c = root + d * l - up * 0.32 * L * (l / (S + L)) ** 2
        w = 0.0030 * H if stalk else max(0.0030 * H, W / 2 * max(0.0, math.sin(math.pi * t ** 0.80)) ** 0.75)
        if t >= 1: w = 0.0008
        n = _unit(np.cross(d, side)); n = n if n[2] > 0 else -n
        for b in range(NU):
            e = 2 * b / (NU - 1) - 1
            if stalk: o = side * math.sin(e * math.pi) * w + n * math.cos(e * math.pi) * w
            else: o = side * e * w + n * (abs(e) * w * 0.28 - (0.0016 * H if b == NU // 2 else 0) + 0.006 * L * math.sin(t * 15 + e * 2) * abs(e))      # folded along the rib, slightly wavy edge
            v.append(c + o); s.append(l / (S + L)); t_.append(-1.0 if stalk else t); u_.append(e)
    return np.array(v), np.array(s), t_, u_


CLEAR = 0.012      # leaves keep this share of the plant's height apart
def fine(v):
    """blade points at twice the density, so a crossing between two points is not missed"""
    g = v.reshape(-1, NU, 3)[NS:]; g = np.concatenate([g, (g[1:] + g[:-1]) / 2]); return np.concatenate([g, (g[:, 1:] + g[:, :-1]) / 2], axis=1).reshape(-1, 3)


def gap(v, s, others, stems, H):
    """how near a new blade comes to the blades and stems already there"""
    a = fine(v); lo, hi = a.min(0), a.max(0); res = 0.05      # anything further off than 5 cm counts as 5 cm
    for b, off in [(fine(o), 0.0) for o in others] + [(p, 0.004 * H) for p in stems]:
        b = b[((b > lo - res) & (b < hi + res)).all(1)]
        if len(b): res = min(res, math.sqrt(max(0.0, float(((a * a).sum(1)[:, None] + (b * b).sum(1)[None] - 2 * a @ b.T).min()))) - off)
    return res


def build(p):
    """shape of one plant, floor centre at 0"""
    x, y, hx, hy, H, seed = p; rnd = np.random.default_rng(seed); ph = 0.36 * H; R = 0.185 * H; soil = ph - 0.028; stems, leaves = [], []
    up = np.array([0, 0, 1.0])
    stems_all = []
    for k in range(3):
        a = k * 2.1 + rnd.uniform(-.3, .3); dirn = np.array([math.cos(a), math.sin(a), 0]); q = np.linspace(0, 1, 22)[:, None]
        top = (H - soil) * (0.80, 0.66, 0.54)[k]
        pts = dirn * R * 0.32 + dirn * rnd.uniform(.05, .11) * H * q ** 1.4 + np.array([-dirn[1], dirn[0], 0]) * 0.012 * H * np.sin(q * 5 + k) + up * (soil - 0.03 + (top + 0.03) * q)
        stems.append((pts, (0.0105 - 0.0055 * q[:, 0]) * H)); stems_all.append(pts)
    for k in range(3):
        pts = stems_all[k]; n = (11, 9, 7)[k]; a = math.atan2(pts[0][1], pts[0][0])
        for i in range(n):
            f = 0.20 + 0.80 * i / (n - 1); g = f * 21; j = min(20, int(g)); root = pts[j] + (pts[j + 1] - pts[j]) * (g - j)
            best = None
            for tr in range(40):      # grow it where it does not run through a leaf or a stem already there; the roomiest try wins
                az = a + i * 2.39996 + rnd.uniform(-.25, .25) * (1 + tr * 0.3); out = np.array([math.cos(az), math.sin(az), 0])
                rise = 0.30 + 0.95 * f ** 2 + rnd.uniform(-.1, .1) * (1 + tr * 0.06)      # young top leaves stand up, old low ones lie out
                d = _unit(out * math.cos(rise) + up * math.sin(rise)); L = H * rnd.uniform(.21, .28) * (1.0 - 0.25 * f) * (1 - 0.008 * tr)
                while True:      # a leaf too long for its corner is made shorter; it is never moved off its stem
                    v, s, t_, u_ = _leaf(root, d, out, L, H)
                    if (np.abs(v[:, 0]).max() <= hx and np.abs(v[:, 1]).max() <= hy and v[:, 2].max() <= H) or L < 0.05 * H: break
                    L *= 0.94
                room = gap(v, s, [q['v'] for q in leaves], [c for c in stems_all if c is not stems_all[k]], H)
                if best is None or room > best[0]: best = (room, d, v, s, t_, u_)
                if room > CLEAR * H: break
            room, d, v, s, t_, u_ = best; leaves.append(dict(root=root, stem=k, d=d, v=v, s=s, t=t_, u=u_, mid=v[s > 0.45].mean(0), len=float(np.linalg.norm(v - root, axis=1).max())))
    return dict(pot=(R, R * 0.78, ph), soil=soil, stems=stems, leaves=leaves, at=np.array([x, y, 0.0]))


def grid_faces(): return [(a * NU + b, a * NU + b + 1, (a + 1) * NU + b + 1, (a + 1) * NU + b) for a in range(NS + NT - 1) for b in range(NU - 1)]


def push(pl, cams):
    """how far each leaf is turned away (a vector, length 0 to 1) at the last of cams: the lens positions, one a frame, oldest first"""
    mid = np.array([l['mid'] for l in pl['leaves']]) + pl['at']; x = np.zeros_like(mid); vel = np.zeros_like(mid); wn, z, sub = 8.0, 0.30, 4; dt = 1 / FPS / sub
    for c in cams:
        away = mid - np.asarray(c, float); dist = np.linalg.norm(away, axis=1); w = np.clip((REACH - dist) / (REACH - LENS), 0, 1); w = w * w * (3 - 2 * w)
        tgt = away / np.maximum(dist, 1e-6)[:, None] * w[:, None]
        for _ in range(sub): vel = vel + (wn * wn * (tgt - x) - 2 * z * wn * vel) * dt; x = x + vel * dt
        late = (w > 0) & (np.einsum('ij,ij->i', x, tgt) < w * w); x[late] = tgt[late]; vel[late] = 0      # a touched leaf moves with the lens, never late
    return x


def leaves_at(pl, cams):
    """leaf points in the room for this frame, one array a leaf"""
    X = push(pl, cams); c = np.asarray(cams[-1], float) - pl['at']; res = []
    for lf, p in zip(pl['leaves'], X):
        v, n = lf['v'], float(np.linalg.norm(p))
        if n > 1e-4:
            ax = np.cross(lf['d'], p); ln = np.linalg.norm(ax); ax = ax / ln if ln > 1e-6 else np.array([1.0, 0, 0])
            an = min(1.35, 1.35 * n) * np.clip(lf['s'] / 0.35, 0, 1) ** 0.8      # the stalk takes the bend, the joint stays put
            q = v - lf['root']; co, si = np.cos(an)[:, None], np.sin(an)[:, None]; v = lf['root'] + q * co + np.cross(ax, q) * si + ax * (q @ ax)[:, None] * (1 - co)
        d = v - c; r = np.linalg.norm(d, axis=1); near = (r < LENS) & (lf['s'] > 0.02)
        if near.any(): v = np.where(near[:, None], c + d / np.maximum(r, 1e-6)[:, None] * LENS, v)
        res.append(v + pl['at'])
    return res

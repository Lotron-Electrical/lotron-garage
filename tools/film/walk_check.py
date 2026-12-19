"""Round 3 camera check, must pass before any card is rented. Every one of the 1800 frames, on the camera as rendered (shake included):
  whole     the car's whole outline sits inside the upright 9:16 picture
  clear     the camera is inside the room and at least CLEAR m off the car, the fittings, the walls and the ceiling
  walkable  a person (RADIUS body) can stand within REACH m of the camera, on free floor, out of the picture, and get from frame to frame at a walk
  circle    orbit only: one full 360 degrees round the car, never turning back
  alive     the camera is not machine-smooth: it carries hand motion, but no jolt
It also draws the top-down plot. Round 2's paths go through the same check (--old), which is how it was shown to fail on them.
usage: python walk_check.py <orbit-walk|wander-walk> <decor.json> [--plot out.png] | --old <orbit360|wander> <decor.json>
Resource cost: numpy, one process, about 20 s.  Failure modes: missing decor.json or outline file raises; nothing is passed by default."""
import argparse, json, math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cam_walk as cw

ROOM = (3.75, 4.25, 3.0); CLEAR, RADIUS, REACH, WALK = 0.12, 0.20, 0.85, 1.2

def boxes(path):
    """fittings in Blender axes: x, -z, y"""
    out = []
    for i in json.load(open(path)):
        if 'name' not in i or i['pad'] or i['max'][1] < 0.03: continue
        a, b = i['min'], i['max']; out.append((a[0], b[0], -b[2], -a[2], a[1], b[1], i['name']))
    return out

def old_film(mode):
    import cam_path
    pos, f = [], []; lens = []
    for k in range(cw.N):
        p, aim, L = cam_path.at(mode, k / cw.FPS); p = np.array(p, float) ; d = np.array(aim, float) - p; pos.append(p); f.append(d / np.linalg.norm(d)); lens.append(L)
    pos, f = np.array(pos), np.array(f); r = np.cross(f, [0, 0, 1.0]); r /= np.linalg.norm(r, axis=1, keepdims=True); u = np.cross(r, f)
    hull = cw.HULL + [0, 0.295, 0]; save = cw.HULL; cw.HULL = hull; e = cw.extent(pos, f, r, u); cw.HULL = save      # round 2 parked the car on the origin
    return dict(pos=pos, f=f, r=r, u=u, lens=np.array(lens), ext=e, speed=np.hypot(np.gradient(pos[:, 0]), np.gradient(pos[:, 1])) * cw.FPS)

def cut(F):
    L = F['lens']; e = F['ext']
    return (e[0] * L < -cw.HALF_W) | (e[1] * L > cw.HALF_W) | (e[2] * L < -cw.HALF_H) | (e[3] * L > cw.HALF_H) | (e[4] <= 0.05)

def clearance(pos, bx):
    """distance from each camera position to the nearest fitting, car part or room face"""
    best = np.full(len(pos), 9.0); who = np.array([''] * len(pos), dtype=object)
    allb = bx + [(-.97, .97, -2.6, 2.0, 0, 1.39, 'car')]
    for b in allb:
        d = np.sqrt(sum(np.maximum(0, np.maximum(b[2 * k] - pos[:, k], pos[:, k] - b[2 * k + 1])) ** 2 for k in range(3))); m = d < best; best[m] = d[m]; who[m] = b[6]
    for k, lim in ((0, ROOM[0]), (1, ROOM[1])):
        d = lim - np.abs(pos[:, k]); m = d < best; best[m] = d[m]; who[m] = 'wall'
    d = np.minimum(pos[:, 2], ROOM[2] - pos[:, 2]); m = d < best; best[m] = d[m]; who[m] = 'floor or ceiling'
    return best, who

def body_path(F, bx, reach):
    """can one person carry it? free floor cells out of the picture within reach of the camera, joined over time at walking pace. Returns the body path or the second it breaks."""
    g = 0.1; xs = np.arange(-3.7, 3.71, g); ys = np.arange(-4.2, 4.21, g); X, Y = np.meshgrid(xs, ys, indexing='ij'); free = np.ones_like(X, bool)
    for b in bx + [(-.97, .97, -2.6, 2.0, 0, 1.39, 'car')]:
        if b[4] < 1.9: free &= np.hypot(np.maximum(0, np.maximum(b[0] - X, X - b[1])), np.maximum(0, np.maximum(b[2] - Y, Y - b[3]))) > (RADIUS if b[6] != 'car' else RADIUS * 0.75)
    free &= (np.abs(X) < ROOM[0] - RADIUS) & (np.abs(Y) < ROOM[1] - RADIUS)
    step = 6; idx = list(range(0, cw.N, step)); can = int(round(WALK * step / cw.FPS / g)); prev = None; back = []
    for i in idx:
        p, f = F['pos'][i], F['f'][i]; dx, dy = X - p[0], Y - p[1]; dist = np.hypot(dx, dy)
        half = math.atan(cw.HALF_W / float(np.atleast_1d(F['lens'])[-1])); ang = np.arccos(np.clip((dx * f[0] + dy * f[1]) / np.maximum(dist * math.hypot(f[0], f[1]), 1e-6), -1, 1))
        ok = free & (dist < reach) & (ang > half + math.radians(12))
        if prev is None: cur, src = np.where(ok, dist, 1e9), None
        else:
            best = np.full(X.shape, 1e9); src = np.full(X.shape, -1)
            for a in range(-can, can + 1):
                for b in range(-can, can + 1):
                    if a * a + b * b > can * can: continue
                    sh = np.full(X.shape, 1e9); A0, A1 = max(0, a), min(X.shape[0], X.shape[0] + a); B0, B1 = max(0, b), min(X.shape[1], X.shape[1] + b)
                    sh[A0:A1, B0:B1] = prev[A0 - a:A1 - a, B0 - b:B1 - b]; c = sh + 2.0 * math.hypot(a, b) * g; m = c < best; best[m] = c[m]; src[m] = (a + 50) * 1000 + (b + 50)
            cur = np.where(ok, best + 0.2 * dist, 1e9)
        if cur.min() >= 1e8: return None, i / cw.FPS
        back.append(src); prev = cur
    k = np.unravel_index(prev.argmin(), prev.shape); out = []
    for s in reversed(back):
        out.append((xs[k[0]], ys[k[1]]))
        if s is None: break
        v = s[k]; k = (k[0] - (v // 1000 - 50), k[1] - (v % 1000 - 50))
    return np.array(out[::-1]), None

def jolts(F):
    """a one-frame kick on any axis: degrees for turn, tilt and roll, millimetres for position"""
    out = []; yaw = np.unwrap(np.arctan2(F['f'][:, 0], F['f'][:, 1])); pitch = np.arcsin(np.clip(F['f'][:, 2], -1, 1)); roll = np.arcsin(np.clip(F['r'][:, 2], -1, 1))
    for nm, v in (('turn', yaw), ('tilt', pitch), ('roll', roll)):
        j = math.degrees(np.abs(np.diff(v, 2)).max())
        if j > 0.6: out.append('camera jolts %.2f degrees (%s) in one frame' % (j, nm))
    j = 1000 * np.abs(np.diff(F['pos'], 2, axis=0)).max()
    if j > 10: out.append('camera jumps %.0f mm in one frame' % j)
    return out

def check(mode, decor, old=False):
    F = old_film(mode) if old else cw.film(mode); bx = boxes(decor); faults = []; n = cw.N; c = cut(F)
    if c.any(): faults.append('car cut off in %d of %d frames, first at %.1f s' % (c.sum(), n, c.argmax() / cw.FPS))
    d, who = clearance(F['pos'], bx); i = int(d.argmin())
    if d[i] < CLEAR: faults.append('camera %.2f m from %s at %.1f s' % (d[i], who[i], i / cw.FPS))
    if F['speed'].max() > cw.SPEED_MAX: faults.append('camera moves %.2f m/s' % F['speed'].max())
    reach = REACH; body, brk = body_path(F, bx, reach)
    while body is None and reach < 1.6: reach += 0.15; body, brk = body_path(F, bx, reach)
    if body is None: faults.append('nobody can stand where the camera needs holding at %.1f s' % brk)
    elif reach > REACH + 1e-6: faults.append('camera must be held %.2f m from the body, more than an arm' % reach)
    turn = None
    if 'orbit' in mode:
        a = np.unwrap(np.arctan2(F['pos'][:, 0], F['pos'][:, 1] + (0 if old else 0.3))); turn = math.degrees(abs(a[-1] - a[0])); slow = cw._smooth(np.diff(a), 0.5)
        if turn < 358.5: faults.append('turns %.1f degrees, not 360' % turn)
        if (slow * np.sign(a[-1] - a[0]) < 0).any(): faults.append('turns back on itself')
    yaw = np.unwrap(np.arctan2(F['f'][:, 0], F['f'][:, 1])); live = yaw - cw._smooth(yaw, 0.4); hand = math.degrees(live.std()); jolt = math.degrees(np.abs(np.diff(yaw, 2)).max())
    if hand < 0.03: faults.append('camera is machine-smooth (hand motion %.3f degrees)' % hand)
    faults += jolts(F)
    L = np.atleast_1d(F['lens']); e = F['ext']; edge = np.maximum.reduce([-e[0] * L / cw.HALF_W, e[1] * L / cw.HALF_W, -e[2] * L / cw.HALF_H, e[3] * L / cw.HALF_H])
    info = dict(frames=n, car_cut=int(c.sum()), closest_car_edge_pct=round(100 * float(1 - edge.max()), 1), lens_mm=round(float(L.min()), 2), clear_m=round(float(d[i]), 2), clear_of=str(who[i]), clear_at_s=round(i / cw.FPS, 1), speed_max=round(float(F['speed'].max()), 2),
                arm_or_pole_m=round(reach, 2) if body is not None else None, turn_deg=None if turn is None else round(turn, 1), hand_deg=round(hand, 3), jolt_deg=round(jolt, 3))
    return info, faults, F, body, bx

def plot(mode, F, body, bx, path):
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(9, 10.5), facecolor='#101014'); ax.set_facecolor('#101014')
    ax.add_patch(plt.Rectangle((-3.75, -4.25), 7.5, 8.5, fill=False, ec='white', lw=2))
    for b in bx: ax.add_patch(plt.Rectangle((b[0], b[2]), max(b[1] - b[0], .03), max(b[3] - b[2], .03), fc='#8a6a3a', ec='none', alpha=.8))
    hull = cw.HULL[:, :2]; cen = hull.mean(0); o = np.argsort(np.arctan2(*(hull - cen).T)); from matplotlib.patches import Rectangle
    ax.add_patch(Rectangle((-.97, -2.6), 1.94, 4.6, fc='#4a4fae', ec='white')); ax.text(0, 1.6, 'TAIL', color='w', ha='center', fontsize=16, weight='bold'); ax.text(0, -2.4, 'NOSE', color='w', ha='center', fontsize=16, weight='bold')
    p = F['pos']; ax.plot(p[:, 0], p[:, 1], color='#59d0ff', lw=3, label='camera')
    if body is not None: ax.plot(body[:, 0], body[:, 1], color='#ffb340', lw=2, ls=':', label='where the person walks')
    for s in range(0, 60, 5):
        i = s * 30; ax.annotate('', xy=p[i, :2] + F['f'][i, :2] * .7, xytext=p[i, :2], arrowprops=dict(arrowstyle='-|>', color='#ff5a5a', lw=2)); ax.plot(*p[i, :2], 'o', color='w', ms=6)
        ax.text(p[i, 0] + .09, p[i, 1] + .09, '%ds' % s, color='w', fontsize=15, weight='bold')
    for x, y, t, r in ((-3.95, 0, 'MIRROR WALL', 90), (3.95, 1.5, 'DISPLAY CASES, WALL ART', 90), (0, 4.45, 'ROLLER DOOR', 0), (-1.9, -4.5, 'LOUNGE', 0), (1.7, -4.5, 'WORKSHOP', 0)): ax.text(x, y, t, color='#ffd9a0', rotation=r, ha='center', va='center', fontsize=13)
    ax.set_xlim(-4.3, 4.3); ax.set_ylim(-4.8, 4.8); ax.set_aspect('equal'); ax.axis('off'); ax.legend(loc='upper left', fontsize=13, facecolor='#22222a', labelcolor='w')
    ax.set_title(('Orbit film' if 'orbit' in mode else 'Wander film') + ': seen from above', color='w', fontsize=20); fig.tight_layout(); fig.savefig(path, dpi=110); plt.close(fig)

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('mode'); ap.add_argument('decor'); ap.add_argument('--old', action='store_true'); ap.add_argument('--plot')
    a = ap.parse_args(); info, faults, F, body, bx = check(a.mode, a.decor, a.old); print('WALK CHECK', a.mode, json.dumps(info))
    for x in faults: print('FAULT', x)
    if a.plot: plot(a.mode, F, body, bx, a.plot)
    print('FAIL' if faults else 'PASS'); sys.exit(1 if faults else 0)

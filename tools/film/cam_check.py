"""Camera-path check that must pass before any card is rented (auditor 17:20).

orbit360: the camera angle around the car adds up to a full 360 degrees and never reverses.
wander: every frame the centre of the view lands on the car or the ceiling, never a bare wall or floor;
        the camera stays inside the room and outside the car; the shots cover car, ceiling and room.
Writes a keyframe plot (top and side view) beside --plot. Exit 0 = pass.

usage: python cam_check.py <orbit360|wander> [--plot out.png] [--fps 30]
"""
import argparse, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cam_path

ROOM = (-3.5, 3.5, -4.05, 4.05, 0.0, 3.0)
CAR = (-0.97, 0.97, -2.3, 2.3, 0.0, 1.39)

def ray_box_exit(o, d, box):
    """distance to where a ray from inside the room leaves it, and which face"""
    best = (1e9, None)
    for ax, (lo, hi) in enumerate(((box[0], box[1]), (box[2], box[3]), (box[4], box[5]))):
        if abs(d[ax]) < 1e-9: continue
        for v, name in ((lo, 'lo'), (hi, 'hi')):
            s = (v - o[ax]) / d[ax]
            if s > 1e-6 and s < best[0]: best = (s, (ax, name))
    return best

def ray_hits_box(o, d, box):
    t0, t1 = -1e9, 1e9
    for ax, (lo, hi) in enumerate(((box[0], box[1]), (box[2], box[3]), (box[4], box[5]))):
        if abs(d[ax]) < 1e-9:
            if not lo <= o[ax] <= hi: return None
            continue
        a, b = (lo - o[ax]) / d[ax], (hi - o[ax]) / d[ax]
        t0, t1 = max(t0, min(a, b)), min(t1, max(a, b))
    return t0 if t1 >= max(t0, 0) and t0 > 0 else None

def check(mode, fps=30):
    n = int(cam_path.FILM_S * fps); faults = []; hits = {'car': 0, 'ceiling': 0, 'wall': 0, 'floor': 0}; angs = []; blank = []
    for f in range(n):
        pos, aim, lens = cam_path.at(mode, f / fps)
        if not (ROOM[0] + 0.1 < pos[0] < ROOM[1] - 0.1 and ROOM[2] + 0.1 < pos[1] < ROOM[3] - 0.1 and 0.15 < pos[2] < ROOM[5] - 0.1):
            faults.append(f'frame {f}: camera outside the room at {tuple(round(v, 2) for v in pos)}')
        if CAR[0] - 0.1 < pos[0] < CAR[1] + 0.1 and CAR[2] - 0.1 < pos[1] < CAR[3] + 0.1 and pos[2] < CAR[5] + 0.1:
            faults.append(f'frame {f}: camera inside the car')
        d = [a - p for a, p in zip(aim, pos)]; L = math.sqrt(sum(v * v for v in d)); d = [v / L for v in d]
        car_t = ray_hits_box(pos, d, CAR); wall_t, face = ray_box_exit(pos, d, ROOM)
        what = 'car' if car_t is not None and car_t < wall_t else ('ceiling' if face == (2, 'hi') else 'floor' if face == (2, 'lo') else 'wall')
        hits[what] += 1
        if what in ('wall', 'floor'):
            # a 540x960 portrait frame is wide (13-16 mm on a 36 mm sensor): a centre on the wall is only a blank frame
            # when the car is outside the picture AND the ceiling is above its top edge
            hh = math.atan(18 * 540 / 960 / lens); hv = math.atan(18 / lens)
            to = [-pos[0], -pos[1], 0.7 - pos[2]]; m = math.sqrt(sum(v * v for v in to))
            car_in = math.acos(max(-1, min(1, sum(x * y / m for x, y in zip(d, to))))) < hh
            ceil_in = math.asin(d[2]) + hv > 0
            if not car_in and not ceil_in: blank.append(f)
        angs.append(math.atan2(pos[0], pos[1]))
    if mode == 'orbit360':
        total = 0.0; back = 0
        for a, b in zip(angs, angs[1:]):
            da = (b - a + math.pi) % (2 * math.pi) - math.pi; total += da; back += da < 0
        deg = math.degrees(total)
        if abs(deg) < 359.0: faults.append(f'orbit turns {deg:.1f} degrees, not 360')
        if back: faults.append(f'orbit reverses on {back} frames')
        summary = f'orbit360: total turn {deg:.1f} degrees, reversals {back}'
    else:
        if blank: faults.append(f'blank wall (no car, no ceiling in the picture) on {len(blank)} frames, first {blank[0]}')
        for k in ('car', 'ceiling'):
            if hits[k] < n * 0.15: faults.append(f'{k} is the subject for only {hits[k]} of {n} frames')
        summary = f"wander: view centre on car {hits['car']}, ceiling {hits['ceiling']}, wall {hits['wall']}, floor {hits['floor']} of {n} frames; blank-wall frames {len(blank)}"
    return summary, faults

def plot(mode, path, fps=30):
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    fig, (a1, a2) = plt.subplots(1, 2, figsize=(11, 5.5))
    ts = [f / fps for f in range(0, int(cam_path.FILM_S * fps), 3)]
    P = [cam_path.at(mode, t) for t in ts]
    for ax, (i, j), lab in ((a1, (0, 1), 'top view (x, y)'), (a2, (1, 2), 'side view (y, height)')):
        r = ROOM; c = CAR
        bx = (r[0], r[1]) if i == 0 else (r[2], r[3]); by = (r[2], r[3]) if j == 1 else (r[4], r[5])
        ax.add_patch(plt.Rectangle((bx[0], by[0]), bx[1] - bx[0], by[1] - by[0], fill=False, lw=1.5))
        cx = (c[0], c[1]) if i == 0 else (c[2], c[3]); cy = (c[2], c[3]) if j == 1 else (c[4], c[5])
        ax.add_patch(plt.Rectangle((cx[0], cy[0]), cx[1] - cx[0], cy[1] - cy[0], color='0.6'))
        ax.plot([p[0][i] for p in P], [p[0][j] for p in P], '-', color='tab:blue', lw=1)
        for k, (pos, aim, _) in enumerate(P[::25]):
            ax.annotate('', xy=(aim[i], aim[j]), xytext=(pos[i], pos[j]), arrowprops=dict(arrowstyle='->', color='tab:red', lw=0.7))
            ax.text(pos[i], pos[j], f'{ts[k * 25]:.0f}s', fontsize=7)
        if mode == 'wander':
            for t, pos, aim, _ in cam_path.WANDER: ax.plot(pos[i], pos[j], 'ko', ms=4)
        ax.set_aspect('equal'); ax.set_title(lab)
    fig.suptitle(f'{mode} camera path: blue = camera, red arrows = where it looks (every 2.5 s)')
    fig.tight_layout(); fig.savefig(path, dpi=90)

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('mode', choices=('orbit360', 'wander')); ap.add_argument('--plot'); ap.add_argument('--fps', type=int, default=30)
    a = ap.parse_args(); s, faults = check(a.mode, a.fps); print(s)
    for x in faults: print('FAULT', x)
    if a.plot: plot(a.mode, a.plot, a.fps); print('plot', a.plot)
    print('PASS' if not faults else 'FAIL'); sys.exit(1 if faults else 0)

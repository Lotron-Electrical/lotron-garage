"""Camera continuity (Lloyd 2026-12-19: "Must be continuous seamless", "Not fading between shots"): the film is one camera move.
poses = per frame [heroOff, x, y, z, qx, qy, qz, qw, fov] (render_film.py poses.json). A sudden change of the frame-to-frame step in position or aim
(a cut or a pose jump) is a jump. Two runs of the same frames must also agree (compare()).
usage: python seam_check.py poses.json [other_poses.json]     exit 0 PASS, 1 FAIL
Resource cost: one JSON read.   Failure modes: too few frames or a pose list of the wrong shape: FAIL with the reason."""
import sys, json, math

POS_ACC, ANG_ACC = .01, 5.0   # m and degrees: the largest change of a frame's step from the frame before it (the 18 Dec joins jumped 5 to 15 cm; the smoothest film path changes by 2 mm and 1.8 degrees)


def steps(poses):
    out = []
    for a, b in zip(poses, poses[1:]):
        dp = math.dist(a[1:4], b[1:4]); dot = abs(sum(x * y for x, y in zip(a[4:8], b[4:8]))); da = math.degrees(2 * math.acos(min(1, dot)))
        out.append((dp, da, abs(b[8] - a[8])))
    return out


def jumps(poses):
    """frames where the camera's per-frame step changes by more than POS_ACC / ANG_ACC against the step before: a cut, a pose jump or a dissolve between two paths"""
    if len(poses) < 3: return [('too few frames', len(poses))]
    st = steps(poses); bad = []
    for i in range(1, len(st)):
        if abs(st[i][0] - st[i - 1][0]) > POS_ACC or abs(st[i][1] - st[i - 1][1]) > ANG_ACC: bad.append((i + 1, round(st[i][0], 4), round(st[i][1], 3)))
    return bad


def compare(a, b, tol=1e-3):
    n = min(len(a), len(b)); w = [(i, round(math.dist(a[i][1:4], b[i][1:4]), 4)) for i in range(n) if math.dist(a[i][1:4], b[i][1:4]) > tol]
    return w


if __name__ == '__main__':
    A = json.load(open(sys.argv[1])); bad = jumps(A); ok = not bad
    print(f'SEAM: {len(A)} frames, {len(bad)} jumps {bad[:10]}')
    if len(sys.argv) > 2:
        d = compare(A, json.load(open(sys.argv[2]))); print(f'SEAM: two runs differ in {len(d)} frames {d[:5]}'); ok = ok and not d
    print('SEAM:', 'PASS' if ok else 'FAIL'); sys.exit(0 if ok else 1)

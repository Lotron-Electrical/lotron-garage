"""Frozen-render guard (Lloyd 2026-12-18 19:39 "How was this mistake allowed?": both 1800-frame films were one picture repeated after about
10 real frames and nobody saw it until every frame was done; film_check.py gave FILM: PASS on frames that were byte-identical).

frozen(paths, window=5)    the first run of `window` consecutive frames in which any two neighbours are byte-identical, else None
too_fast(ms, ref_ms)       True when a frame took under a fifth of the measured test frame time (a tracer that no longer traces)
usage:  python tools/film/guard.py <frames dir> [need=60]   needs `need` DIFFERENT frames (byte level) and no repeated neighbours:
        prints GUARD: PASS or GUARD: FAIL, exit 0/1. The pod fleet starts only after one pod's 60-frame test passes this.
Resource cost: one process; reads each file once for its hash; no frames held in memory."""
import sys, os, hashlib


def digest(p):
    with open(p, 'rb') as f:
        return hashlib.md5(f.read()).hexdigest()


def frozen(paths, window=5):
    h = [digest(p) for p in paths]
    for i in range(len(h) - 1):
        if h[i] == h[i + 1]:
            return i
    return None


def too_fast(ms, ref_ms):
    return bool(ref_ms) and ms < ref_ms / 5.0


if __name__ == '__main__':
    d = sys.argv[1]; need = int(sys.argv[2]) if len(sys.argv) > 2 else 60
    fs = sorted(os.path.join(d, f) for f in os.listdir(d) if f.startswith('f') and f.endswith('.jpg'))
    hs = [digest(p) for p in fs]
    distinct = len(set(hs)); rep = [i for i in range(len(hs) - 1) if hs[i] == hs[i + 1]]
    print(f'frames {len(fs)} distinct {distinct} need {need} repeated-neighbour pairs {len(rep)} first at {rep[0] if rep else None}')
    ok = len(fs) >= need and distinct >= need and not rep
    print('GUARD: PASS' if ok else 'GUARD: FAIL'); sys.exit(0 if ok else 1)

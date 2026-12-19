"""Does the floor show the ceiling show? (Lloyd 2026-12-19 09:57: "The floor didn't reflect the ceiling animations either", "During the music visualizer")
For a clip's frames: the floor band's (bottom third) mean brightness must be at least MIN_SHARE of the ceiling band's (top third), and the floor band
must change with the ceiling over the clip (correlation of their frame-to-frame brightness at least MIN_CORR): a mirror that only shows the car fails.
usage: python tools/film/floor_show_check.py <frames dir>   -> prints FLOORSHOW PASS/FAIL, exit 0/1
Resource cost: reads each jpg once (PIL), no process, no network. Failure modes: no frames -> FAIL; flat ceiling -> correlation counted as 0 -> FAIL."""
import sys, glob, os
from PIL import Image

MIN_SHARE, MIN_CORR, LIT = 0.10, 0.3, 90   # correlation is the real test (old clip N 0.08, Blender clip D 0.90); the ratio only rules out a black floor


def bands(p):
    im = Image.open(p).convert('L'); w, h = im.size; px = im.load()
    def share(y0, y1):
        n = lit = 0
        for y in range(y0, y1, 4):
            for x in range(0, w, 4):
                n += 1; lit += px[x, y] > LIT
        return lit / max(n, 1)
    def mean(y0, y1):
        return sum(px[x, y] for y in range(y0, y1, 4) for x in range(0, w, 4)) / (((y1 - y0) // 4) * (w // 4) or 1)
    return share(0, h // 3), share(2 * h // 3, h), mean(0, h // 3), mean(2 * h // 3, h)


def corr(a, b):
    da = [y - x for x, y in zip(a, a[1:])]; db = [y - x for x, y in zip(b, b[1:])]
    if len(da) < 2: return 0.0
    ma, mb = sum(da) / len(da), sum(db) / len(db)
    sa = sum((x - ma) ** 2 for x in da) ** .5; sb = sum((x - mb) ** 2 for x in db) ** .5
    return 0.0 if sa == 0 or sb == 0 else sum((x - ma) * (y - mb) for x, y in zip(da, db)) / (sa * sb)


def judge(d):
    fs = sorted(glob.glob(os.path.join(d, 'f[0-9]*.jpg')))
    if not fs: return False, 'no frames'
    r = [bands(f) for f in fs]
    share = min(fm / max(cm, 1e-6) for _, _, cm, fm in r)   # floor brightness against the ceiling's: the floor carries the show's light
    c = corr([x[2] for x in r], [x[3] for x in r])
    ok = share >= MIN_SHARE and c >= MIN_CORR
    return ok, 'floor/ceiling brightness ratio min %.2f (need %.2f), brightness correlation %.2f (need %.2f), %d frames' % (share, MIN_SHARE, c, MIN_CORR, len(fs))


if __name__ == '__main__':
    ok, why = judge(sys.argv[1]); print('FLOORSHOW', 'PASS' if ok else 'FAIL', why); sys.exit(0 if ok else 1)

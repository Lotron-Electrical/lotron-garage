"""Find and mend one-frame black tiles in a traced film's frames (r34 film 2026-12-15: about one frame in 20 came back from the
GPU with a square of the picture black, e.g. a 125 x 120 px block in the ceiling, while the frames either side were whole).

A tile is a run of 8 x 8 blocks that are near black (max under DARK) in this frame while the same blocks are lit (mean over LIT)
in both neighbour frames. It is mended from the neighbours: the box (8 px out) is replaced by the mean of the frame before and
after. A dark area that stays dark (a real shadow) is never touched, because its neighbours are dark too.

usage: python tools/film/fix_tiles.py <frames dir> [--check]     --check only counts (exit 1 if any), else mends in place
Resource cost: one process, three frames in memory at a time; one pass over the folder. Writes only frames it mends (JPEG q95)
and tiles.json (frame, box) beside them.
"""
import sys, os, glob, json
import numpy as np
from PIL import Image

DARK, LIT, B = 6, 20, 8


def blocks(a):
    h, w = a.shape[:2]; g = a.mean(2) if a.ndim == 3 else a
    g = g[:h // B * B, :w // B * B].reshape(h // B, B, w // B, B)
    return g.max((1, 3)), g.mean((1, 3))


def main():
    d = sys.argv[1]; check = '--check' in sys.argv
    fs = sorted(glob.glob(os.path.join(d, 'f[0-9][0-9][0-9][0-9][0-9].jpg')))
    load = lambda f: np.asarray(Image.open(f).convert('RGB')).astype(np.float32)
    found = []
    for i in range(1, len(fs) - 1):
        a = load(fs[i]); mx, _ = blocks(a)
        if not (mx < DARK).any(): continue
        p, n = load(fs[i - 1]), load(fs[i + 1]); _, mp = blocks(p); _, mn = blocks(n)
        bad = (mx < DARK) & (mp > LIT) & (mn > LIT)
        if not bad.any(): continue
        ys, xs = np.where(bad)
        y0, y1 = max(0, ys.min() * B - B), min(a.shape[0], (ys.max() + 1) * B + B)
        x0, x1 = max(0, xs.min() * B - B), min(a.shape[1], (xs.max() + 1) * B + B)
        found.append({'frame': os.path.basename(fs[i]), 'box': [int(x0), int(y0), int(x1), int(y1)], 'blocks': int(bad.sum())})
        if not check:
            a[y0:y1, x0:x1] = (p[y0:y1, x0:x1] + n[y0:y1, x0:x1]) / 2
            Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(fs[i], quality=95)
    json.dump(found, open(os.path.join(d, 'tiles.json'), 'w'), indent=1)
    print(f'TILES: {len(found)} frame(s) {"found" if check else "mended"}', [f['frame'] for f in found][:20])
    sys.exit(1 if check and found else 0)


if __name__ == '__main__':
    main()

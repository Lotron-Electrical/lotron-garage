"""Find and mend one-frame black tiles in a traced film's frames (r34 film 2026-12-15: about one frame in 20 came back from the
GPU with a square of the picture black, e.g. a 125 x 120 px block in the ceiling, while the frames either side were whole).

A tile is a patch of 8 x 8 blocks (at least MIN_BLOCKS joined) that differs from the mean of the frame before and after by more
than OUT grey levels while those two neighbours agree with each other (under AGREE): a black square, or a square left at a few
samples (dark speckle). Each patch is mended from the neighbours: its box (8 px out) becomes their mean. Real change (the camera
moving, the dots twinkling) shows in the neighbours too, so it is never touched; a lone twinkling dot is under MIN_BLOCKS.

usage: python tools/film/fix_tiles.py <frames dir> [--check]     --check only counts (exit 1 if any), else mends in place
  --check is the proof tool. Mending is a last resort: it also smooths a real one-frame highlight or a fast edge, so the film
  pipeline does not mend; it fixes the cause (the NaN guard in photo/photo.js) and checks with --check.
Resource cost: one process, three frames in memory at a time; one pass over the folder. Writes only frames it mends (JPEG q95)
and tiles.json (frame, box) beside them.
"""
import sys, os, glob, json
import numpy as np
from PIL import Image

OUT, AGREE, MIN_BLOCKS, B = 22, 10, 6, 8


def bmean(a):
    h, w = a.shape[:2]; g = a.mean(2)
    return g[:h // B * B, :w // B * B].reshape(h // B, B, w // B, B).mean((1, 3))


def patches(bad):
    """joined groups of flagged blocks (4-neighbour flood fill), each as its list of (y, x)"""
    seen = np.zeros_like(bad); out = []
    for y, x in zip(*np.where(bad)):
        if seen[y, x]: continue
        st, grp = [(y, x)], []; seen[y, x] = True
        while st:
            cy, cx = st.pop(); grp.append((cy, cx))
            for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                if 0 <= ny < bad.shape[0] and 0 <= nx < bad.shape[1] and bad[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True; st.append((ny, nx))
        out.append(grp)
    return out


def main():
    d = sys.argv[1]; check = '--check' in sys.argv
    fs = sorted(glob.glob(os.path.join(d, 'f[0-9][0-9][0-9][0-9][0-9].jpg')))
    load = lambda f: np.asarray(Image.open(f).convert('RGB')).astype(np.float32)
    found = []
    for i in range(1, len(fs) - 1):
        p, a, n = load(fs[i - 1]), load(fs[i]), load(fs[i + 1])
        mp, ma, mn = bmean(p), bmean(a), bmean(n)
        bad = (np.abs(ma - (mp + mn) / 2) > OUT) & (np.abs(mp - mn) < AGREE)
        boxes = []
        for g in patches(bad):
            if len(g) < MIN_BLOCKS: continue
            ys = [q[0] for q in g]; xs = [q[1] for q in g]
            y0, y1 = max(0, min(ys) * B - B), min(a.shape[0], (max(ys) + 1) * B + B)
            x0, x1 = max(0, min(xs) * B - B), min(a.shape[1], (max(xs) + 1) * B + B)
            boxes.append([int(x0), int(y0), int(x1), int(y1)])
            if not check: a[y0:y1, x0:x1] = (p[y0:y1, x0:x1] + n[y0:y1, x0:x1]) / 2
        if boxes:
            found.append({'frame': os.path.basename(fs[i]), 'boxes': boxes})
            if not check: Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(fs[i], quality=95)
    json.dump(found, open(os.path.join(d, 'tiles.json'), 'w'), indent=1)
    print(f'TILES: {len(found)} frame(s) {"found" if check else "mended"}', [f['frame'] for f in found][:20])
    sys.exit(1 if check and found else 0)


if __name__ == '__main__':
    main()

"""Noise squares in a traced film (Lloyd 2026-12-19: "visual glitches, flashing"; frames of 18 Dec with blocky speckled squares on the car).
A square is a patch of at least MIN_BLOCKS joined 16 x 16 blocks of the lower 62 % of a frame that differs from the mean of the frame before and
after by more than OUT grey levels while those two neighbours agree with each other: real change (camera, show) is in the neighbours too.
usage: python tools/film/noise_check.py <frames dir>      prints NOISE: PASS or NOISE: FAIL with the frames; exit 0 / 1
Resource cost: three frames in memory at a time; one pass.   Failure modes: under 3 frames or an unreadable frame: FAIL with the reason."""
import sys, os, glob
import numpy as np
from PIL import Image
from scipy import ndimage

OUT, AGREE, MIN_BLOCKS, B = 4, 2.5, 60, 16


def blocks(a):
    h, w = a.shape[0] // B, a.shape[1] // B
    return a[:h * B, :w * B].reshape(h, B, w, B).mean((1, 3))


def gray(path):
    g = np.asarray(Image.open(path).convert('L'), np.float32); return g[int(g.shape[0] * .38):]


def patches(a, b, c):
    d, agree = blocks(np.abs(b - .5 * (a + c))), blocks(np.abs(a - c))
    bad = (d > OUT) & (agree < AGREE); lab, n = ndimage.label(bad)
    return [int(x) for x in (ndimage.sum(bad, lab, range(1, n + 1)) if n else []) if x >= MIN_BLOCKS]


def check(folder):
    return check_files(sorted(glob.glob(os.path.join(folder, 'f[0-9][0-9][0-9][0-9][0-9].jpg'))))


def check_files(fs):
    if len(fs) < 3: return False, 'under 3 frames', {}
    g = [gray(f) for f in fs[:3]]; found = {}
    for i in range(1, len(fs) - 1):
        p = patches(*g)
        if p: found[os.path.basename(fs[i])] = p
        if i + 2 < len(fs): g = [g[1], g[2], gray(fs[i + 2])]
    return not found, f'{len(fs)} frames, {len(found)} with a noise square', found


if __name__ == '__main__':
    ok, msg, found = check(sys.argv[1]); print('NOISE:', msg, found); print('NOISE:', 'PASS' if ok else 'FAIL'); sys.exit(0 if ok else 1)

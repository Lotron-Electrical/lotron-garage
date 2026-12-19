"""Noise squares in a traced film (Lloyd 2026-12-19: "visual glitches, flashing"; frames of 18 Dec with blocky speckled squares on the car).
A square is a patch of at least MIN_BLOCKS joined 8 x 8 blocks of the whole frame, in colour (not grey: the 19 Dec blue tile on frame 765 is dark and
barely changes in grey), that differs from the mean of the frame before and after by more than OUT levels while those two neighbours agree with each
other: real change (camera, show) is in the neighbours too. The cause it catches (negative trace pixels -> NaN in the denoise) paints a 125 px square:
about 120 blocks. First and last frame of a clip have one neighbour and are not judged.
usage: python tools/film/noise_check.py <frames dir>      prints NOISE: PASS or NOISE: FAIL with the frames; exit 0 / 1
Resource cost: three frames in memory at a time; one pass.   Failure modes: under 3 frames or an unreadable frame: FAIL with the reason."""
import sys, os, glob
import numpy as np
from PIL import Image
from scipy import ndimage

OUT, AGREE, MIN_BLOCKS, B = 4, 3, 80, 8   # 80: the NaN square is about 120 blocks; 40 also flagged the shimmer of a strip light's reflection in the glossy floor (frame 767 of the 19 Dec clip H: 57 blocks, looked at, no square)


def blocks(a):
    h, w = a.shape[0] // B, a.shape[1] // B
    return a[:h * B, :w * B].reshape(h, B, w, B).mean((1, 3))


def gray(path):
    return np.asarray(Image.open(path).convert('RGB'), np.float32)


def patches(a, b, c):
    d, agree = blocks(np.abs(b - .5 * (a + c)).mean(2)), blocks(np.abs(a - c).mean(2))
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

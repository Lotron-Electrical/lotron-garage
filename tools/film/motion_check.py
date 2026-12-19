"""Jitter and snap check on a finished film's frames (brief: "no jitter or snapping"). Per consecutive pair, the picture's
global shift by phase correlation (downscaled to 320 px); a snap is a frame whose shift differs from the one before by more than
SNAP_PX (at 320 px wide), a jitter is a sign flip of a shift over JIT_PX in both pairs either side.
usage: python tools/film/motion_check.py <frames dir>      prints MOTION: PASS/FAIL, exit 0/1
Resource cost: one process, two 320 px frames in memory at a time."""
import sys, os, glob, json
import numpy as np
from PIL import Image
SNAP_PX, JIT_PX = 3.0, 1.0


def small(p):
    im = Image.open(p).convert('L'); w, h = im.size
    a = np.asarray(im.resize((320, round(320 * h / w)), Image.BILINEAR), dtype=np.float32)
    return (a - a.mean()) * np.outer(np.hanning(a.shape[0]), np.hanning(a.shape[1]))


def shift(a, b):
    F = np.fft.fft2(a) * np.conj(np.fft.fft2(b)); r = np.fft.ifft2(F / (np.abs(F) + 1e-6)).real
    y, x = np.unravel_index(np.argmax(r), r.shape)
    if y > r.shape[0] // 2: y -= r.shape[0]
    if x > r.shape[1] // 2: x -= r.shape[1]
    return np.array([x, y], dtype=float)


def main():
    fs = sorted(glob.glob(os.path.join(sys.argv[1], 'f[0-9][0-9][0-9][0-9][0-9].jpg')))
    prev = small(fs[0]); sh = []
    for f in fs[1:]:
        cur = small(f); sh.append(shift(prev, cur)); prev = cur
    sh = np.array(sh); d = np.linalg.norm(np.diff(sh, axis=0), axis=1)
    snaps = [int(i + 2) for i in np.where(d > SNAP_PX)[0]]
    jit = [int(i + 1) for i in range(1, len(sh) - 1) if np.all(np.abs(sh[i]) > JIT_PX) and np.all(np.sign(sh[i]) == -np.sign(sh[i - 1])) and np.all(np.sign(sh[i]) == -np.sign(sh[i + 1]))]
    rep = {'frames': len(fs), 'max_shift_px': float(np.abs(sh).max()), 'max_shift_change_px': float(d.max()), 'snaps': snaps[:20], 'snaps_n': len(snaps), 'jitter': jit[:20], 'jitter_n': len(jit)}
    print(json.dumps(rep)); ok = not snaps and not jit; print('MOTION:', 'PASS' if ok else 'FAIL'); sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()

"""Look check (Lloyd 2026-12-19: "the last ones were dark and glitchy", "black epoxy floor? So we get reflections off the floor?").
The 04:36 test clip passed every other check with a near black car, a floor that showed nothing and a car cut off by the tall frame.
Three measures, per frame, on the frames and carbox.json (the car's box on screen from the page's __carBox(), -1..1):
  whole   the whole car box sits inside the frame (margin MARGIN)          carlit  the car is bright enough to read (the 90th percentile of the pixels in its box >= CAR_P90 of 255; the 04:36 clip sat at 26, the lit car's frames 59 to 68)
  floor   the floor under the car shows reflections: enough bright pixels below the car's lowest edge (FLOOR_FRAC of pixels over FLOOR_LEVEL, and a 99th percentile over FLOOR_P99)
usage: python look_check.py <frames dir> <carbox.json> [first] [frames]    exit 0 PASS, 1 FAIL
Resource cost: reads each frame once, one frame in memory at a time.   Failure modes: no frames, no carbox rows, a frame with no car box: FAIL with the reason."""
import sys, os, json, glob
import numpy as np
from PIL import Image

MARGIN, CAR_P90, FLOOR_LEVEL, FLOOR_FRAC, FLOOR_P99 = .02, 45.0, 50, .02, 90   # CAR_P90: the 04:36 clip's car sat at 26, the lit clip's lowest frame is 59: 45 lies between


def car_whole(b):
    return b is not None and not b['behind'] and b['x0'] >= -1 + MARGIN and b['x1'] <= 1 - MARGIN and b['y0'] >= -1 + MARGIN and b['y1'] <= 1 - MARGIN


def px_box(b, w, h):
    x0, x1 = max(0, int((b['x0'] + 1) / 2 * w)), min(w, int((b['x1'] + 1) / 2 * w))
    y0, y1 = max(0, int((1 - b['y1']) / 2 * h)), min(h, int((1 - b['y0']) / 2 * h))
    return x0, x1, y0, y1


def measure(img, b):
    """(car 90th percentile level, floor fraction over FLOOR_LEVEL, floor 99th percentile) for one frame (L plane, 0-255) and its car box."""
    h, w = img.shape; x0, x1, y0, y1 = px_box(b, w, h)
    box = img[y0:y1, x0:x1]       # the box holds the body, glass, wheels and its own dark shadow: a lit car shows bright panels, an unlit one has none
    fl = img[y1:, :]
    car = float(np.percentile(box, 90)) if box.size else 0.0
    if fl.shape[0] < h * .04: return car, 0.0, 0.0
    return car, float((fl > FLOOR_LEVEL).mean()), float(np.percentile(fl, 99))


def run(files, boxes):
    if not files or len(files) != len(boxes): return False, f'{len(files)} frames, {len(boxes)} car boxes', {}
    cut = [i for i, b in enumerate(boxes) if not car_whole(b)]
    cars, fracs, p99s = [], [], []
    for f, b in zip(files, boxes):
        if b is None: cars.append(0.0); fracs.append(0.0); p99s.append(0.0); continue
        c, fr, p = measure(np.asarray(Image.open(f).convert('L'), np.float32), b); cars.append(c); fracs.append(fr); p99s.append(p)
    dark = [i for i, c in enumerate(cars) if c < CAR_P90]
    flat = [i for i in range(len(files)) if fracs[i] < FLOOR_FRAC or p99s[i] < FLOOR_P99]
    res = {'whole': not cut, 'carlit': not dark, 'floor': not flat}
    msg = f'car cut off in {len(cut)} frames {cut[:5]}; car 90th percentile level min {min(cars):.0f} (need {CAR_P90:.0f}), dark in {len(dark)}; floor bright share min {min(fracs):.3f} (need {FLOOR_FRAC}), p99 min {min(p99s):.0f} (need {FLOOR_P99}), flat in {len(flat)}'
    return all(res.values()), msg, res


if __name__ == '__main__':
    d, bj = sys.argv[1], sys.argv[2]; first = int(sys.argv[3]) if len(sys.argv) > 3 else 0; n = int(sys.argv[4]) if len(sys.argv) > 4 else 0
    fs = sorted(glob.glob(os.path.join(d, 'f[0-9][0-9][0-9][0-9][0-9].jpg'))); fs = [f for f in fs if int(os.path.basename(f)[1:6]) >= first and (not n or int(os.path.basename(f)[1:6]) < first + n)]
    bx = json.load(open(bj))[first:first + len(fs)]
    ok, msg, res = run(fs, bx); print('LOOK:', msg); print('LOOK:', json.dumps(res), 'PASS' if ok else 'FAIL'); sys.exit(0 if ok else 1)

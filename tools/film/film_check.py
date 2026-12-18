"""Frame-by-frame proof of a traced film (brief 2026-12-15: "no black frames, no jitter or snapping, steady lights").

Reads every f%05d.jpg in a frames folder and measures:
  black    a frame whose mean brightness is under BLACK_ABS, or under BLACK_REL of the median of its 15 neighbours
           (a dropped or failed trace shows as one dark frame)
  flash    a frame-to-frame change in mean brightness over FLASH_REL of the pair's mean, with the frames after it not
           following (a pump or a one-frame flash; a slow drift as the camera turns is not one)
  lights   how steady the light is: the frame-to-frame brightness change, median and 99th percentile, in %
  shimmer  trace noise between frames: the mean absolute difference of the darkest-quarter pixels of a frame and its two
           neighbours' average (where noise shows most), in grey levels
Also writes a contact sheet (one frame every 2 s) and film-check.json. Prints FILM: PASS or FILM: FAIL.

usage: python tools/film/film_check.py <frames dir> [fps] [expected frames]      exit 0 = PASS, 1 = FAIL
Resource cost: one process, one frame pair in memory at a time (downscaled to 480 px), about 1800 JPEG reads.
"""
import sys, os, glob, json
import numpy as np
from PIL import Image

BLACK_ABS, BLACK_REL, FLASH_REL = 3.0, .45, .18


def small(p):
    im = Image.open(p).convert('L'); w, h = im.size
    return np.asarray(im.resize((480, max(1, round(480 * h / w))), Image.BILINEAR), dtype=np.float32)


def main():
    d = sys.argv[1]; fps = int(sys.argv[2]) if len(sys.argv) > 2 else 30
    fs = sorted(glob.glob(os.path.join(d, 'f[0-9][0-9][0-9][0-9][0-9].jpg')))
    if not fs: print('FILM: FAIL no frames'); sys.exit(1)
    want = int(sys.argv[3]) if len(sys.argv) > 3 else 60 * fps          # a minute unless told otherwise
    gaps = [i for i, f in enumerate(fs) if os.path.basename(f) != f'f{i:05d}.jpg']
    means, shimmer = [], []
    prev2 = prev1 = None
    for f in fs:
        a = small(f); means.append(float(a.mean()))
        if prev2 is not None:
            m = prev1 < np.quantile(prev1, .25)
            shimmer.append(float(np.abs(prev1 - (prev2 + a) / 2)[m].mean()) if m.any() else 0.)
        prev2, prev1 = prev1, a
    m = np.array(means); n = len(m)
    black = []
    for i in range(n):
        nb = np.median(m[max(0, i - 7):i + 8])
        if m[i] < BLACK_ABS or m[i] < BLACK_REL * nb: black.append([i, round(m[i], 2), round(float(nb), 2)])
    dm = np.abs(np.diff(m)) / np.maximum(1, (m[1:] + m[:-1]) / 2)
    flash = []
    for i in range(len(dm)):
        if dm[i] > FLASH_REL:
            back = i + 2 < n and abs(m[i + 2] - m[i]) / max(1, m[i]) < FLASH_REL / 2    # it came straight back: a one-frame flash
            flash.append([i + 1, round(float(dm[i]) * 100, 1), 'one-frame' if back else 'step'])
    rep = {'frames': n, 'want': want, 'gaps': gaps[:10], 'black': black[:20], 'black_n': len(black), 'flash': flash[:20], 'flash_n': len(flash),
           'mean_min': round(float(m.min()), 2), 'mean_median': round(float(np.median(m)), 2), 'mean_max': round(float(m.max()), 2),
           'lights_change_pct_median': round(float(np.median(dm)) * 100, 2), 'lights_change_pct_p99': round(float(np.quantile(dm, .99)) * 100, 2),
           'shimmer_median': round(float(np.median(shimmer or [0])), 2), 'shimmer_p99': round(float(np.quantile(shimmer or [0], .99)), 2)}
    # contact sheet: a frame every 2 s, 4 across, 320 px each
    picks = list(range(0, n, 2 * fps)); cols = 4; tw = 320
    th = round(tw * Image.open(fs[0]).size[1] / Image.open(fs[0]).size[0]); rows = (len(picks) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * tw, rows * th))
    for k, i in enumerate(picks): sheet.paste(Image.open(fs[i]).convert('RGB').resize((tw, th)), ((k % cols) * tw, (k // cols) * th))
    sheet.save(os.path.join(d, 'contact.jpg'), quality=85)
    json.dump({'report': rep, 'means': [round(x, 3) for x in means], 'shimmer': [round(x, 3) for x in shimmer]}, open(os.path.join(d, 'film-check.json'), 'w'))
    ok = not gaps and not black and not flash and n == want
    print(json.dumps(rep)); print('FILM:', 'PASS' if ok else 'FAIL'); sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()

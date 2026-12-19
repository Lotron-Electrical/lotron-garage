"""Two small tables from the painted show frames (show_tex.py), used by blender_garage.py:
  gain.json   one number a frame: evens the show's brightness over time. Round 2 faults: near black ends, a red wash from 4 s, blown light at 12 s and 24 s.
              The show's colours, shapes and beats stay the page's own: the gain moves slowly (SMOOTH_S), so a beat still hits.
  cells.json  the show averaged over GX x GY ceiling cells a frame: the Eevee draft lights the car and the haze with one lamp a cell.
  calm.json   0 to 1 a frame: 1 where the light is bunched into one hot patch (12 s), 0 at ordinary moments. blender_garage.py holds the dots the camera sees down by it.
usage: python show_gain.py <tex dir> <gain.json> <cells.json> [calm.json]
       python show_gain.py --calm <gain.json> <cells.json> <calm.json>     calm alone, from the two tables already made
Resource cost: 6 threads for about 20 s, one frame a thread in memory.  Failure modes: a missing frame raises naming it; nothing is written."""
import json, os, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

N, FPS, GX, GY, SMOOTH_S = 1800, 30, 6, 7, 0.5
KNEE, MID = 0.06, 0.021    # dots far brighter than the usual lit dot (MID) are eased down, hue kept: the same curve as blender_garage.py
LOW, HIGH = 0.15, 2.5        # the gain never leaves this range
CALM_FROM, CALM_FULL = 1.4, 1.75   # the hottest cell against its usual level: below 1.4 times nothing changes, from 1.75 times the dots are held down fully
EVEN = 0.75                  # 1 = every moment equally bright, 0 = the show untouched
EYE = np.array([6.0, 1.0, 0.6], np.float32)   # how strongly each colour fills this room: red haze washes the picture first (round 2, 4 s to 9.5 s)

def smooth(x, s):
    k = int(3 * s) + 1; w = np.exp(-0.5 * (np.arange(-k, k + 1) / s) ** 2); w /= w.sum(); return np.convolve(np.pad(x, k, mode='edge'), w, 'valid')

def cells(path):
    a = np.asarray(Image.open(path).convert('RGB').resize((GX * 160, GY * 160), Image.BOX), np.float32) / 255
    a = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)         # the picture's colour curve, as Blender reads it
    a = a * ((KNEE + MID) / (KNEE + a.max(-1, keepdims=True)))
    return a.reshape(GY, 160, GX, 160, 3).mean((1, 3))

def gain_of(c):
    """c: frames x GY x GX x 3. Level = the room's whole light plus its brightest cell, so a tight bright cluster counts as bright too."""
    lum = (c * EYE).sum(-1); level = lum.mean((1, 2)) + 0.12 * lum.max((1, 2)); lit = level > 1e-6
    i = np.arange(len(level)); level = np.interp(i, i[lit], level[lit])          # dark first and last frames take their neighbour's level
    h = int(0.4 * FPS); level = np.array([level[max(0, k - h):k + h + 1].max() for k in range(len(level))])     # a flash sets the level for the 0.4 s round it, so it is never turned up
    level = np.exp(smooth(np.log(level), SMOOTH_S * FPS)); ref = float(np.median(level))
    return np.clip((ref / level) ** EVEN, LOW, HIGH)

def calm_of(c, g):
    """c: frames x cells (any shape) x 3, g: the gain. The hottest cell's light against the film's own usual hottest cell."""
    hot = np.asarray(c, np.float64).reshape(len(g), -1).max(1) * np.asarray(g, np.float64); mid = float(np.median(hot))
    x = np.clip((hot / mid - CALM_FROM) / (CALM_FULL - CALM_FROM), 0, 1); h = int(0.3 * FPS)
    x = np.array([x[max(0, k - h):k + h + 1].max() for k in range(len(x))])      # held through a burst, so the dots do not pump inside it
    return np.clip(smooth(x, 0.15 * FPS), 0, 1)

if __name__ == '__main__':
    if sys.argv[1] == '--calm':
        gp, cp, kp = sys.argv[2:5]; k = calm_of(json.load(open(cp)), json.load(open(gp))); json.dump([round(float(v), 3) for v in k], open(kp, 'w'))
        print('SHOW GAIN: calm over 0.5 in %d of %d frames' % ((k > 0.5).sum(), len(k))); sys.exit(0)
    tex, gp, cp = sys.argv[1:4]
    with ThreadPoolExecutor(6) as e: c = np.stack(list(e.map(lambda f: cells(os.path.join(tex, 's%05d.png' % f)), range(N))))
    g = gain_of(c); json.dump([round(float(v), 4) for v in g], open(gp, 'w')); json.dump([[round(float(v), 5) for v in f.ravel()] for f in c], open(cp, 'w'))
    if len(sys.argv) > 4: json.dump([round(float(v), 3) for v in calm_of(c, g)], open(sys.argv[4], 'w'))
    print('SHOW GAIN: every 4 s', [round(float(v), 2) for v in g[::120]], 'last', round(float(g[-1]), 2))

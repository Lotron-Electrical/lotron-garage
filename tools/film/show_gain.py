"""Two small tables from the painted show frames (show_tex.py), used by blender_garage.py:
  gain.json   one number a frame: evens the show's brightness over time. Round 2 faults: near black ends, a red wash from 4 s, blown light at 12 s and 24 s.
              The show's colours, shapes and beats stay the page's own: the gain moves slowly (SMOOTH_S), so a beat still hits.
  cells.json  the show averaged over GX x GY ceiling cells a frame: the Eevee draft lights the car and the haze with one lamp a cell.
usage: python show_gain.py <tex dir> <gain.json> <cells.json>
Resource cost: 6 threads for about 20 s, one frame a thread in memory.  Failure modes: a missing frame raises naming it; nothing is written."""
import json, os, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

N, FPS, GX, GY, SMOOTH_S = 1800, 30, 6, 7, 0.5
KNEE, MID = 0.06, 0.021    # dots far brighter than the usual lit dot (MID) are eased down, hue kept: the same curve as blender_garage.py
LOW, HIGH = 0.15, 2.5        # the gain never leaves this range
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

if __name__ == '__main__':
    tex, gp, cp = sys.argv[1:4]
    with ThreadPoolExecutor(6) as e: c = np.stack(list(e.map(lambda f: cells(os.path.join(tex, 's%05d.png' % f)), range(N))))
    g = gain_of(c); json.dump([round(float(v), 4) for v in g], open(gp, 'w')); json.dump([[round(float(v), 5) for v in f.ravel()] for f in c], open(cp, 'w'))
    print('SHOW GAIN: every 4 s', [round(float(v), 2) for v in g[::120]], 'last', round(float(g[-1]), 2))

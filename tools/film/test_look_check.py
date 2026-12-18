"""Tests for look_check.py (Lloyd 2026-12-19: dark car, no floor reflection, car cut by the tall frame; Joe rejected the 04:36 clip). usage: python tools/film/test_look_check.py
Resource cost: writes a few tiny images to a temp folder, removes it; one process.   Failure modes: an assertion names the case that failed."""
import os, sys, tempfile, shutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import look_check as lc

W, H = 270, 480
BOX = {'x0': -.8, 'x1': .8, 'y0': -.3, 'y1': .1, 'behind': 0}      # car in the middle, floor below it


def frame(car, floor_bright):
    a = np.zeros((H, W), np.uint8)
    a[int(H * .45):int(H * .65), int(W * .1):int(W * .9)] = car
    if floor_bright: a[int(H * .7):, ::3] = 200            # reflected dots on the floor
    return a


d = tempfile.mkdtemp()
try:
    def go(name, arr, box):
        p = os.path.join(d, name); Image.fromarray(arr).save(p); return lc.run([p], [box])
    ok, _, r = go('good.png', frame(90, True), BOX); assert ok and all(r.values()), r
    ok, _, r = go('dark.png', frame(8, True), BOX); assert not ok and not r['carlit'] and r['floor'] and r['whole'], r      # the 04:36 clip: car near black
    ok, _, r = go('flat.png', frame(90, False), BOX); assert not ok and not r['floor'] and r['carlit'], r                  # no reflections on the floor
    ok, _, r = go('cut.png', frame(90, True), dict(BOX, x1=1.3)); assert not ok and not r['whole'], r                      # car runs off the frame
    ok, _, r = go('none.png', frame(90, True), None); assert not ok and not r['whole'], r                                  # no car box at all
    assert lc.run([], []) [0] is False
    print('TEST: PASS 6 of 6 (good clip passes; dark car, flat floor, cut car, missing box and no frames each fail)')
finally:
    shutil.rmtree(d)

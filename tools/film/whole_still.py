"""whole_still.py: hand on a finished still only when it is whole (Lloyd 2026-12-25 "Please always send me any results even if they are bad": two stills went to him with 150 of 1920 rows).
Blender writes a picture where it will stay, bit by bit; on a busy disk that took 48 and 65 s, and a copy made 3 s after the file appeared caught the first 136 KB.
usage: python whole_still.py <still> <copy> [seconds to wait, default 600]     prints WHOLE <copy> <w>x<h> and exits 0, or NOT WHOLE <why> and exits 1 with no copy left behind
Resource cost: one short Python process that looks every 2 s. Failure modes: a still that never becomes whole is reported, never copied; the copy is opened too, so a full disk is caught."""
import os, shutil, sys, time
from PIL import Image

def size(p):
    """(w, h) when every row of the picture opens, else raises"""
    with Image.open(p) as i: i.load(); return i.size

def hand_on(src, dst, wait=600, nap=2):
    end = time.time() + wait; why = 'never appeared'
    while True:
        try: s = size(src); break
        except FileNotFoundError: pass
        except Exception as e: why = str(e) or type(e).__name__
        if time.time() >= end: raise SystemExit('NOT WHOLE %s: %s' % (src, why))
        time.sleep(nap)
    part = dst + '.part'
    try:
        shutil.copyfile(src, part)
        if size(part) != s or os.path.getsize(part) != os.path.getsize(src): raise SystemExit('NOT WHOLE %s: the copy differs' % dst)
        os.replace(part, dst)
    except OSError as e: raise SystemExit('NOT WHOLE %s: %s' % (dst, e))   # no folder, no room, no permission
    finally:
        if os.path.exists(part): os.remove(part)
    return s

if __name__ == '__main__': print('WHOLE', sys.argv[2], '%dx%d' % hand_on(sys.argv[1], sys.argv[2], float(sys.argv[3]) if len(sys.argv) > 3 else 600))

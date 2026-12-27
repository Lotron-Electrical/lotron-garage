"""beside_reference.py <out.jpg> <view:still>...: each still under the 13 Dec frame nearest its view, so the look is judged against the clip Lloyd approved and never only against a draft.
view is side, rear or front. Stacked, the 13 Dec frame on top: Lloyd reads these on a phone. The 13 Dec frames are in reference-1213/ beside this file.
Resource cost: the pictures of one sheet in memory. Failure modes: an unknown view or a missing picture exits with its name."""
import os, sys
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); VIEWS = ('side', 'rear', 'front')

def main(out, items, w=1080, gap=16):
    ims = []
    for it in items:
        view, _, path = it.partition(':')
        if view not in VIEWS: raise SystemExit('beside_reference: view must be side, rear or front, got ' + view)
        for p in (os.path.join(HERE, 'reference-1213', view + '.jpg'), path):
            if not os.path.exists(p): raise SystemExit('beside_reference: missing ' + p)
            i = Image.open(p).convert('RGB'); ims.append(i.resize((w, round(i.height * w / i.width)), Image.LANCZOS))
    s = Image.new('RGB', (w, sum(i.height for i in ims) + gap * (len(ims) - 1)), 'white'); y = 0
    for i in ims: s.paste(i, (0, y)); y += i.height + gap
    s.save(out, quality=92); return len(items)

if __name__ == '__main__':
    if len(sys.argv) < 3: raise SystemExit(__doc__)
    print('BESIDE:', main(sys.argv[1], sys.argv[2:]), 'stills in', sys.argv[1])

"""film_sheets.py <frames dir> <out prefix>: what is needed to look a finished film over: one frame from every second on numbered sheets, every frame's brightness, and each jump over 18 % beside its neighbours.
Resource cost: None left after; up to 6 threads for about a minute. Failure modes: a frame of another size stops it by name; frames not home yet are left out and counted."""
import os, sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw, ImageStat
JUMP = 0.18

def mean(p):
    with Image.open(p) as im:
        if im.size != (1080, 1920): raise SystemExit('SHEETS REFUSED: %s is %dx%d' % (os.path.basename(p), *im.size))
        im.draft('RGB', (270, 480)); return ImageStat.Stat(im.convert('L')).mean[0]

def jumps(v):
    """frame numbers where brightness steps more than JUMP from the frame before; v is {frame: brightness}"""
    return [f for f in sorted(v) if f - 1 in v and abs(v[f] / max(v[f - 1], 0.01) - 1) > JUMP]

def sheet(d, frames, cols, w, out):
    h = w * 16 // 9; S = Image.new('RGB', (cols * w, -(-len(frames) // cols) * h))
    for i, f in enumerate(frames):
        with Image.open('%s/f%05d.jpg' % (d, f)) as im: im = im.convert('RGB').resize((w, h), Image.LANCZOS)
        ImageDraw.Draw(im).text((6, 6), '%.1fs f%d' % (f / 30, f), fill='white'); S.paste(im, (i % cols * w, i // cols * h))
    S.save(out, quality=88)

def main(d, out):
    have = sorted(int(n[1:6]) for n in os.listdir(d) if n.startswith('f') and n.endswith('.jpg'))
    with ThreadPoolExecutor(6) as p: v = dict(zip(have, p.map(lambda f: mean('%s/f%05d.jpg' % (d, f)), have)))
    for a in (0, 900):
        fs = [f for f in range(a, a + 900, 30) if f in v]
        if fs: sheet(d, fs, 10, 190, '%s-every-second-%d-%ds.jpg' % (out, a // 30, a // 30 + 29))
    j = sorted(jumps(v), key=lambda f: -abs(v[f] / v[f - 1] - 1))
    big = [x for f in j[:6] for x in (f - 2, f - 1, f, f + 1, f + 2)]
    if big: sheet(d, [min(have, key=lambda h: abs(h - x)) for x in big], 5, 200, out + '-light-steps.jpg')
    print('SHEETS: %d frames, brightness %.1f to %.1f of 255, %d jumps over 18 %%: %s' % (len(v), min(v.values()), max(v.values()), len(j), ', '.join('%.1fs %+.0f%%' % (f / 30, 100 * (v[f] / v[f - 1] - 1)) for f in j[:8])))

if __name__ == '__main__': main(*sys.argv[1:3])

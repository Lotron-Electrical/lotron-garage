"""Paint the garage page's real ceiling show (render_film.py FILM_SHOW_EXPORT) into one image per frame for blender_garage.py (GARAGE_SHOW).
Lloyd 2026-12-19: "the ceiling animation needs to be the correct one associated with the music". Each dot is drawn at its page position as a disc of its
lit colour; the image spans the dots' own box, which blender_garage.py stretches over the ceiling.
usage: python show_tex.py <show.json> <out dir> <first> <last> [px=1024] [dot radius as a fraction of the pitch=0.2]
Resource cost: none running; one PNG per frame written (about 30 KB each); PIL only.
Failure modes: frame with no show (page not ready) -> black image, logged; frame past the export -> exit 2 naming it; no positions -> exit 2."""
import json, os, sys
from PIL import Image, ImageDraw

def box(pos):
    xs = [p[0] for p in pos]; zs = [p[1] for p in pos]
    return min(xs), max(xs), min(zs), max(zs)

def paint(pos, rgb, px, r_frac=0.2):
    """One frame: dots as discs on black. rgb is the page's per-dot colour (0..~1, may exceed 1 for HDR); stored /4 so 4.0 is white (Blender multiplies back)."""
    x0, x1, z0, z1 = box(pos); sx = (px - 1) / max(1e-6, x1 - x0); sz = (px - 1) / max(1e-6, z1 - z0)
    xs = sorted(set(round(p[0], 2) for p in pos)); pitch = min((b - a for a, b in zip(xs, xs[1:]) if b - a > 0.01), default=0.15)
    r = max(1.0, pitch * sx * r_frac)
    im = Image.new('RGB', (px, px)); d = ImageDraw.Draw(im)
    if rgb:
        for i, (x, z) in enumerate(pos):
            c = tuple(max(0, min(255, int(rgb[i * 3 + k] / 4 * 255 + 0.5))) for k in range(3))
            if c != (0, 0, 0):
                cx, cz = (x - x0) * sx, (z - z0) * sz; d.ellipse((cx - r, cz - r, cx + r, cz + r), fill=c)
    return im

def main(a):
    show = json.load(open(a[0])); out = a[1]; f0, f1 = int(a[2]), int(a[3]); px = int(a[4]) if len(a) > 4 else 1024; rf = float(a[5]) if len(a) > 5 else 0.2
    if not show.get('pos'): print('SHOW: no dot positions in export', flush=True); sys.exit(2)
    if f1 >= len(show['rgb']): print(f'SHOW: frame {f1} past the export ({len(show["rgb"])} frames)', flush=True); sys.exit(2)
    os.makedirs(out, exist_ok=True)
    x0, x1, z0, z1 = box(show['pos']); json.dump({'x0': x0, 'x1': x1, 'z0': z0, 'z1': z1, 'n': len(show['pos'])}, open(os.path.join(out, 'box.json'), 'w'))
    for f in range(f0, f1 + 1):
        if not show['rgb'][f]: print('SHOW: frame', f, 'empty (page not ready)', flush=True)
        paint(show['pos'], show['rgb'][f], px, rf).save(os.path.join(out, 's%05d.png' % f))
    print('SHOW: painted', f0, f1, flush=True)

if __name__ == '__main__': main(sys.argv[1:])

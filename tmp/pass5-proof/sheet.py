# contact sheet for tmp/pass5-proof/results.json -> sheet.jpg
import json, os
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.dirname(os.path.abspath(__file__))
R = json.load(open(os.path.join(OUT, 'results.json')))
try:
    F = ImageFont.truetype('C:/Windows/Fonts/arial.ttf', 12)
    FB = ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', 20)
except Exception:
    F = FB = ImageFont.load_default()
W = 1920
PW, PH = 120, 267
LW, LH = 240, 108
LAB = 44
sections = []


def tile(path, w, h, lines):
    im = Image.new('RGB', (w, h + LAB), (24, 24, 24))
    if os.path.exists(path):
        im.paste(Image.open(path).convert('RGB').resize((w, h)), (0, LAB))
    d = ImageDraw.Draw(im)
    for q, s in enumerate(lines):
        d.text((2, 1 + q * 14), s, font=F, fill=(255, 215, 80) if q == 0 else (225, 225, 225))
    return im


def grid(title, tiles, w, h, cols):
    rows = (len(tiles) + cols - 1) // cols
    im = Image.new('RGB', (W, 32 + rows * (h + LAB)), (16, 16, 16))
    d = ImageDraw.Draw(im)
    d.text((6, 5), title, font=FB, fill=(255, 255, 255))
    for j, t in enumerate(tiles):
        im.paste(t, ((j % cols) * w, 32 + (j // cols) * (h + LAB)))
    sections.append(im)


for tag, w, h, cols, name in (('p', PW, PH, 16, 'PORTRAIT 412x915'), ('l', LW, LH, 8, 'LANDSCAPE 915x412')):
    M = R['moves'][tag]
    for part in ('drop', 'quiet'):
        fr = [f for f in M['frames'] if f['part'] == part]
        tiles = []
        for f in fr:
            s = f['share']
            tiles.append(tile(os.path.join(OUT, f['shot']['file']), w, h,
                              [f"{f['i']}{f['which'][0]} {f['k'][:(16 if tag == 'p' else 34)]}",
                               f"ceil {s['ceil']:.2f} car {s['car']:.2f}" + (f" floor {s['floor']:.2f}" if tag == 'l' else ''),
                               f"px {f['shot']['mean']}  lm {f['lm']:.2f}" + (f"  wall {s['wall']:.2f}" if tag == 'l' else '')]))
        st = fr[0]['status'] if fr else ''
        grid(f"{name}, song wo held at {'the drop (141 s)' if part == 'drop' else 'the quiet intro (5 s)'} [{st}]; each move: s = start frame, e = end frame",
             tiles, w, h, cols)

# six-point frames
tiles = []
for i, (sid, S) in enumerate(R['songs'].items()):
    for k in ('a', 'c'):
        tiles.append(tile(os.path.join(OUT, S[k]['shot']['file']), PW, PH, [f'{sid} {k}', f"{S[k]['mu']['status'][:14]}", f"lm {S[k]['lit']['lm_mean']:.3f}"]))
for x in R['wander']:
    tiles.append(tile(os.path.join(OUT, x['shot']['file']), PW, PH, [f"wander {x['t_song']:.0f}s mv{x['w']['mi']}", x['w']['kind'][:16], f"UI visible {len(x['ui'])}"]))
tiles.append(tile(os.path.join(OUT, R['tap']['shot']['file']), PW, PH, ['after tap', f"wander {R['tap']['after']['wander']['on']}", f"UI {len(R['tap']['after']['ui'])}"]))
for k in ('car_tap_1', 'car_tap_2'):
    tiles.append(tile(os.path.join(OUT, R[k]['shot']['file']), PW, PH, [k.replace('_', ' '), f"ray hits car {R[k]['ray_hits_car']}", f"picker {R[k]['picker_after']}"]))
grid('SIX-POINT CHECK (portrait): a = 5 s in, c = 75 %; wander frames 5 s apart; tap; car taps', tiles, PW, PH, 16)
t = R['turn']
tiles = [tile(os.path.join(OUT, 'b-turned-landscape.png'), LW * 2, LH * 2,
              ['turned to landscape mid-move', f"mv{t['portrait']['mi']} {t['portrait']['kind'][:30]} -> mv{t['landscape']['mi']} {t['landscape']['kind'][:30]}",
               f"scene {t['landscape_cv']['w']}x{t['landscape_cv']['h']} on a {t['landscape_cv']['iw']}x{t['landscape_cv']['ih']} screen"])]
grid('TURNING THE PHONE', tiles, LW * 2, LH * 2, 1)
H = sum(s.height for s in sections)
im = Image.new('RGB', (W, H), (16, 16, 16))
y = 0
for s in sections:
    im.paste(s, (0, y))
    y += s.height
im.save(os.path.join(OUT, 'sheet.jpg'), quality=82)
print('sheet', im.size)

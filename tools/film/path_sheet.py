"""Phone-readable contact sheet of path preview stills: big time label and a top-down map inset per still
(room outline, car with FRONT/REAR marked, camera dot and view arrow) so the sheet itself proves where the camera is.

usage: python path_sheet.py <orbit360|wander> <stills dir with f%05d.jpg> <out.jpg> [fps]
"""
import os, sys
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cam_path, cam_check

mode, src, out = sys.argv[1:4]; fps = float(sys.argv[4]) if len(sys.argv) > 4 else 30.0
files = sorted(f for f in os.listdir(src) if f.startswith('f') and f.endswith('.jpg'))
ims = [Image.open(os.path.join(src, f)).convert('RGB') for f in files]
W, H = ims[0].size; cols = 4; rows = (len(ims) + cols - 1) // cols
sheet = Image.new('RGB', (W * cols, H * rows), 'black')
font = ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', int(W * 0.13))
small = ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', int(W * 0.05))
R = cam_check.ROOM; C = cam_check.CAR
for k, (f, im) in enumerate(zip(files, ims)):
    fr = int(f[1:6]); t = fr / fps; pos, aim, _ = cam_path.at(mode, t)
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, W * 0.42, W * 0.17), fill=(0, 0, 0)); d.text((W * 0.03, W * 0.01), f'{t:.0f}s', font=font, fill='white')
    # map inset, bottom right: x to the right, y up the image (rear at the top)
    mw = int(W * 0.42); mh = int(mw * (R[3] - R[2]) / (R[1] - R[0])); ox, oy = W - mw - 6, H - mh - 6
    sx = lambda x: ox + (x - R[0]) / (R[1] - R[0]) * mw
    sy = lambda y: oy + (R[3] - y) / (R[3] - R[2]) * mh
    d.rectangle((ox - 3, oy - 3, ox + mw + 3, oy + mh + 3), fill=(0, 0, 0), outline='white', width=2)
    d.rectangle((sx(C[0]), sy(C[3]), sx(C[1]), sy(C[2])), fill=(150, 150, 150))
    d.text((sx(-0.9), sy(C[3]) - small.size - 2), 'REAR', font=small, fill='white')
    d.text((sx(-0.9), sy(C[2]) + 2), 'FRONT', font=small, fill='white')
    cx, cy = sx(pos[0]), sy(pos[1]); ax, ay = sx(aim[0]), sy(aim[1])
    d.line((cx, cy, ax, ay), fill=(255, 60, 60), width=3); r = 7
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(80, 200, 255))
    sheet.paste(im, ((k % cols) * W, (k // cols) * H))
sheet.save(out, quality=88); print('sheet', out, sheet.size, len(ims), 'stills')

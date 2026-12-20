# scene_compare.py <page view> <still> <out.jpg>: the page's view and the still, same height, side by side with a label each
import sys
from PIL import Image, ImageDraw, ImageFont
page, still, out = sys.argv[1:4]; ims = [Image.open(p).convert('RGB') for p in (page, still)]; H = 1400 if ims[0].height > ims[0].width else 800
ims = [i.resize((round(i.width * H / i.height), H), Image.LANCZOS) for i in ims]
sheet = Image.new('RGB', (sum(i.width for i in ims) + 16, H + 64), (16, 16, 16)); dr = ImageDraw.Draw(sheet); x = 0
try: ft = ImageFont.truetype('arial.ttf', 32)
except OSError: ft = ImageFont.load_default()
for i, t in zip(ims, ('Simulator', 'Render')): sheet.paste(i, (x, 64)); dr.text((x + 16, 12), t, fill=(255, 255, 255), font=ft); x += i.width + 16
sheet.save(out, quality=92); print(out, sheet.size)

"""Contact sheet of all key frames: out/.../twenty/contact-sheet.jpg, big numbers readable on a phone."""
import glob, os
from PIL import Image, ImageDraw, ImageFont
OUT = "C:/Users/Lloyd Gibbs/Claude Projects/voice-claude/chief-home/out/webmage-garage-motif/twenty"
mods = sorted(glob.glob("a[0-9][0-9]_*.py"))
cols, cw = 5, 216
ch = 252
rows = (len(mods) + cols - 1) // cols
sheet = Image.new("RGB", (cw * cols, ch * rows), (8, 8, 12))
d = ImageDraw.Draw(sheet)
font = ImageFont.truetype("arialbd.ttf", 48)
for i, m in enumerate(mods):
    nn = m[1:3]
    x, y = (i % cols) * cw, (i // cols) * ch
    sheet.paste(Image.open(f"{OUT}/{nn}-key.png").resize((cw - 4, ch - 4), Image.LANCZOS), (x + 2, y + 2))
    label = str(int(nn))
    w = d.textlength(label, font=font)
    d.rectangle([x + 4, y + 4, x + 16 + w, y + 60], fill=(0, 0, 0))
    d.text((x + 10, y + 6), label, fill=(255, 255, 255), font=font)
sheet.save(f"{OUT}/contact-sheet.jpg", quality=88)
print("sheet", len(mods))

"""python render.py NN [--strip-only]  -> out/twenty/NN-<slug>.mp4 + NN-strip.png + NN-key.png"""
import glob, importlib, math, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from common import GW, GH, FPS, DUR, AUDIO

OUT = "C:/Users/Lloyd Gibbs/Claude Projects/voice-claude/chief-home/out/webmage-garage-motif/twenty"
P = 6                      # dot pitch px -> 360 x 420
W, H = GW * P, GH * P

# one LED dot, anti-aliased disc radius 2.4 px
yy, xx = np.mgrid[0:P, 0:P] + 0.5
DOT = np.clip(2.4 - np.sqrt((xx - P / 2) ** 2 + (yy - P / 2) ** 2) + 0.5, 0, 1).astype(np.float32)
DOTS = np.tile(DOT, (GH, GW))[..., None]


def tone(f):
    f = np.maximum(f, 0)
    return 1.0 - np.exp(-1.6 * f)          # soft shoulder, never hard clips


def to_image(field):
    f = tone(field.astype(np.float32))
    up = np.repeat(np.repeat(f, P, 0), P, 1)
    # tint unlit dots a cool grey
    unlit = np.array([0.09, 0.09, 0.12], np.float32)
    img = DOTS * (unlit + (1 - unlit) * up)   # lit dots never darker than unlit ones
    im = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))
    glow_src = Image.fromarray((np.clip(up * 0.85, 0, 1) * 255).astype(np.uint8))
    glow = np.asarray(glow_src.filter(ImageFilter.GaussianBlur(7)), np.float32) / 255
    out = np.asarray(im, np.float32) / 255 + glow * 0.55
    bg = np.array([0.035, 0.03, 0.05], np.float32)
    out = out + bg * (1 - DOTS)
    return (np.clip(out, 0, 1) * 255).astype(np.uint8)


def frame_at(mod, t):
    # two time subframes = light motion blur, no stepping
    return 0.5 * (mod.frame(t - 0.25 / FPS) + mod.frame(t + 0.25 / FPS))


def load(nn):
    path = glob.glob(f"a{nn}_*.py")
    if not path:
        sys.exit(f"no module a{nn}_*.py")
    name = os.path.splitext(path[0])[0]
    return importlib.import_module(name), name.split("_", 1)[1]


def strip(mod, nn, slug):
    ts = [0.15, 0.25, 0.45, 0.66, 0.88, 1.10, 1.30, 1.70, 2.20, 3.00]
    ims = [Image.fromarray(to_image(frame_at(mod, t))).resize((180, 210), Image.LANCZOS) for t in ts]
    sheet = Image.new("RGB", (180 * 5, 230 * 2), (10, 10, 14))
    d = ImageDraw.Draw(sheet)
    for i, (t, im) in enumerate(zip(ts, ims)):
        x, y = (i % 5) * 180, (i // 5) * 230
        sheet.paste(im, (x, y))
        d.text((x + 4, y + 212), f"{nn} t={t:.2f}", fill=(220, 220, 220))
    sheet.save(f"{OUT}/{nn}-strip.png")
    sheet.save(f"{OUT}/{nn}-{slug}-strip.png")


def main():
    nn = sys.argv[1].zfill(2)
    mod, slug = load(nn)
    os.makedirs(OUT, exist_ok=True)
    strip(mod, nn, slug)
    Image.fromarray(to_image(frame_at(mod, getattr(mod, "KEY_T", 0.95)))).save(f"{OUT}/{nn}-key.png")
    if "--strip-only" in sys.argv:
        print("strip", nn)
        return
    n = int(math.ceil(DUR * FPS))
    mp4 = f"{OUT}/{nn}-{slug}.mp4"
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
           "-i", "-", "-i", AUDIO, "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "medium", "-crf", "18",
           "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", mp4]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i in range(n):
        p.stdin.write(to_image(frame_at(mod, i / FPS)).tobytes())
    p.stdin.close()
    p.wait()
    print("wrote", mp4, p.returncode)


if __name__ == "__main__":
    main()

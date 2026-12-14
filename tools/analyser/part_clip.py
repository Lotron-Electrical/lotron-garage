"""A phone-size proof clip of one pitched part's written notes and its patterns (Lloyd 2026-12-15 00:00 on the Dream Dog vocal clip:
"Mrs random you need to find the patterns").

Sound: the part's own stem, plus a soft tone on every written note, so a wrong note clashes with the voice at once.
Picture: a scrolling note roll, the playhead a third of the way in. Every note row is named. Each pattern (a motif: a phrase the
part plays 2+ times) has one letter and one colour, and every play of it is drawn with the same notes. A phrase heard once is grey.
The singer's own pitch (pYIN off the stem) is the thin white line, so a written note that is not sung shows as a box off the line.

usage: python tools/analyser/part_clip.py <sheet id> <element id> <stem wav> <start s> <secs> <out.mp4> [title]
Resource cost: one process and one ffmpeg child (frames piped, audio from a temp wav beside out.mp4, deleted at the end, also on an
error); about 400 MB; pYIN over the window only (under 30 s CPU for 30 s of audio). Run it through hwq --gb 2.
"""
import sys, os, json, subprocess, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
W, H, FPS, SR = 720, 1280, 30, 44100
NAMES = 'C C# D D# E F F# G G# A A# B'.split()
COLS = [(255, 92, 92), (80, 200, 255), (255, 196, 60), (120, 230, 120), (220, 120, 255), (255, 140, 200), (100, 240, 220), (255, 160, 90)]
GREY = (95, 95, 105)
VIEW = 5.0           # seconds of notes on screen
HEAD = .33           # playhead at a third of the width

def nn(m): return NAMES[m % 12] + str(m // 12 - 1)
def mmss(t): return '%d:%04.1f' % (int(t // 60), t % 60)
def font(sz, bold=False):
    for f in (('arialbd.ttf' if bold else 'arial.ttf'), 'DejaVuSans.ttf'):
        try: return ImageFont.truetype(os.path.join('C:/Windows/Fonts', f), sz)
        except OSError: pass
    return ImageFont.load_default()

def main():
    sid, eid, stem, t0, secs, out = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4]), float(sys.argv[5]), sys.argv[6]
    title = sys.argv[7] if len(sys.argv) > 7 else sid
    sh = json.load(open(os.path.join(ROOT, 'mus', 'cues', sid + '.json')))
    E = next(e for e in sh['elements'] if e['id'] == eid); PH = {p['id']: p for p in E.get('phrases', [])}
    ev = [e for e in E['events'] if e[0] + e[1] > t0 - VIEW and e[0] < t0 + secs + VIEW]
    win = [e for e in ev if t0 <= e[0] < t0 + secs]
    # motifs heard in the window get letters in the order they first sound
    order = []
    for e in sorted(win):
        if len(e) > 4 and len(PH.get(e[4], {}).get('times', [])) >= 2 and e[4] not in order: order.append(e[4])
    letter = {m: 'ABCDEFGH'[i] if i < 8 else str(i) for i, m in enumerate(order)}
    col = {m: COLS[i % len(COLS)] for i, m in enumerate(order)}
    # the singer's pitch over the window
    import librosa
    y, sr = librosa.load(stem, sr=22050, mono=True, offset=max(0, t0 - VIEW), duration=secs + 2 * VIEW)
    f0, _, _ = librosa.pyin(y, fmin=70, fmax=1100, sr=sr, frame_length=2048, hop_length=256)
    ft = max(0, t0 - VIEW) + np.arange(len(f0)) * 256 / sr; fm = np.where(np.isfinite(f0), librosa.hz_to_midi(np.nan_to_num(f0, nan=1.0)), np.nan)
    ps = [e[2] for e in win] + [float(x) for x in fm[(ft >= t0) & (ft < t0 + secs)] if np.isfinite(x)]
    lo = int(np.floor(np.percentile(ps, 2))) - 1 if ps else 55; hi = int(np.ceil(np.percentile(ps, 98))) + 1 if ps else 70
    lo = min(lo, min((e[2] for e in win), default=lo) - 1); hi = max(hi, max((e[2] for e in win), default=hi) + 1)
    top, bot, left = 330, H - 150, 70
    rowh = (bot - top) / (hi - lo + 1)
    Y = lambda m: bot - (m - lo + .5) * rowh
    # sound: the stem plus a soft tone on each written note
    ya, _ = librosa.load(stem, sr=SR, mono=True, offset=t0, duration=secs); n = len(ya); tone = np.zeros(n)
    for e in win:
        a, b = int((e[0] - t0) * SR), min(n, int((e[0] + e[1] - t0) * SR))
        if b <= a: continue
        tt = np.arange(b - a) / SR; env = np.minimum(1, np.minimum(tt / .01, (b - a) / SR - tt) / .03).clip(0, 1)
        tone[a:b] += .18 * env * np.sin(2 * np.pi * 440 * 2 ** ((e[2] - 69) / 12) * tt)
    mix = ya / (np.abs(ya).max() + 1e-9) * .75 + tone; mix = np.clip(mix, -1, 1)
    aw = out + '.wav'
    with wave.open(aw, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32000).astype('<i2').tobytes())
    F1, F2, F3, FB = font(30, True), font(23), font(21), font(26, True)
    cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '%dx%d' % (W, H), '-r', str(FPS), '-i', '-', '-i', aw,
           '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-shortest', out]
    pr = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    try:
        bars = sh['bars']
        for f in range(int(secs * FPS)):
            t = t0 + f / FPS; im = Image.new('RGB', (W, H), (12, 12, 16)); d = ImageDraw.Draw(im)
            X = lambda s: left + (W - left - 20) * (HEAD + (s - t) / VIEW)
            # header: what this is and what you hear
            d.text((24, 22), title, font=F1, fill=(255, 255, 255))
            d.text((24, 64), 'You hear: the singer, plus a soft tone on each written note.', font=F3, fill=(200, 200, 210))
            d.text((24, 92), 'Same letter and colour = the same pattern, same notes each time.', font=F3, fill=(200, 200, 210))
            d.text((24, 120), 'Grey = a phrase sung once.  White line = the singer\'s pitch.', font=F3, fill=(200, 200, 210))
            # legend: each pattern in the clip, its notes, every time it plays in the song
            yy = 160
            for m in order[:5]:
                p = PH[m]; c = col[m]
                d.rounded_rectangle((24, yy + 3, 52, yy + 29), 5, fill=c); d.text((31, yy + 2), letter[m], font=FB, fill=(0, 0, 0))
                notes = ' '.join(p['notes']); notes = notes if len(notes) <= 40 else notes[:38] + '..'
                d.text((62, yy), notes, font=F2, fill=c)
                d.text((62, yy + 26), 'x%d in the song: %s' % (len(p['times']), ', '.join(mmss(x) for x in p['times'][:6]) + (' ..' if len(p['times']) > 6 else '')), font=F3, fill=(170, 170, 180))
                yy += 56
            if len(order) > 5: d.text((24, yy), '+%d more patterns' % (len(order) - 5), font=F3, fill=(170, 170, 180))
            # note rows, every one named
            for m in range(lo, hi + 1):
                yc = Y(m); black = NAMES[m % 12].endswith('#')
                d.rectangle((left, yc - rowh / 2, W, yc + rowh / 2), fill=(20, 20, 26) if black else (28, 28, 36))
                if rowh >= 14: d.text((8, yc - 11), nn(m), font=F3 if rowh >= 20 else font(int(rowh * .9)), fill=(150, 150, 160))
            # bar lines and numbers
            for i, b in enumerate(bars):
                if t - VIEW * HEAD - 1 < b < t + VIEW: x = X(b); d.line((x, top, x, bot), fill=(55, 55, 70), width=2); d.text((x + 4, bot + 6), 'bar %d' % (i + 1), font=F3, fill=(120, 120, 135))
            # the singer's pitch
            sel = (ft > t - VIEW * HEAD - .2) & (ft < t + VIEW); pts = []
            for tt_, mm in zip(ft[sel], fm[sel]):
                if np.isfinite(mm) and lo - .5 <= mm <= hi + .5: pts.append((X(tt_), Y(mm)))
                elif len(pts) > 1: d.line(pts, fill=(235, 235, 245), width=2); pts = []
                else: pts = []
            if len(pts) > 1: d.line(pts, fill=(235, 235, 245), width=2)
            # the written notes
            seen = set()
            for e in ev:
                x0, x1 = X(e[0]), X(e[0] + e[1])
                if x1 < left or x0 > W: continue
                m = e[4] if len(e) > 4 else -1; c = col.get(m, GREY); on = e[0] <= t < e[0] + e[1]
                fill = tuple(min(255, int(v * 1.25) + 40) for v in c) if on else c
                d.rounded_rectangle((max(left, x0), Y(e[2]) - rowh * .42, max(left + 2, x1 - 1), Y(e[2]) + rowh * .42), 4, fill=fill, outline=(255, 255, 255) if on else None, width=2)
                key = (m, e[6] if len(e) > 6 else 0)
                if m in letter and key not in seen and e[5] == 0:
                    seen.add(key); lab = '%s %d/%d' % (letter[m], e[6] + 1, len(PH[m]['times']))
                    ly = max(top - 34, Y(max(x[2] for x in ev if len(x) > 6 and x[4] == m and x[6] == e[6])) - rowh / 2 - 34)
                    d.text((max(left, x0), ly), lab, font=FB, fill=c)
            # playhead and clock
            xh = X(t); d.line((xh, top, xh, bot), fill=(255, 255, 255), width=3)
            bi = max(i for i, b in enumerate(bars) if b <= t + 1e-6) + 1 if bars[0] <= t else 0
            d.text((24, H - 80), '%s   bar %d' % (mmss(t), bi), font=F1, fill=(255, 255, 255))
            pr.stdin.write(im.tobytes())
        pr.stdin.close(); rc = pr.wait()
        if rc: raise SystemExit('ffmpeg failed: %d' % rc)
    finally:
        if pr.poll() is None: pr.kill()
        if os.path.exists(aw): os.remove(aw)
    print('%s: %d notes in the window, patterns %s' % (out, len(win), ', '.join('%s=%s x%d' % (letter[m], ' '.join(PH[m]['notes']), len(PH[m]['times'])) for m in order)))

if __name__ == '__main__':
    main()

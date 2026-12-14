"""Every light starts where its sound starts, and only where a sound really plays (Lloyd 2026-12-14 16:16 "nothing was on time",
16:28 "it knows when a sound starts but what about when it ends ... we should be transposing the music from the sound files").

Measured on Dream Dog (tools/analyser/timing_check.py): 97 % of the onsets heard in the drum and synth stems sit within 35 ms of the
song's 16th-note grid, but only 68-86 % of the cue onsets did (the note transcriber and the onset picker run 7-19 ms early and
scatter), and 65 % of the "vocal" notes sat where the vocal stem is silent (the transcriber reading bleed), leading the intro.

Three fixes, written into the cue sheet, so what timing_check and the tests measure is what plays:
  anchor  the beat grid sits where the onset detector peaks, about 20 ms after a drum hit's attack (Dream Dog: every kick and
          snare light 20 ms late once on the grid). The kicks' and snares' attacks are measured on the drum stem (or the song
          when there are no stems): the first 2.5 ms block within 10 dB of the hit's peak. The grid, the section lines and
          every cue move by the median gap, so the grid lines sit on the attacks.
  grid    in a track whose kick or snare sits on the 16th grid (75 % within 35 ms), every cue onset within half a 16th (at most
          50 ms) of a grid line moves onto it. The note keeps its end, so its length still ends when the sound ends.
          Impacts are left exactly where they are (the explosion with glitter is the bar, 14:29).
  ghosts  with the split stems: a pitched note (vocal, synth lines, pad, bass, echoes) whose stem is silent through its first
          0.2 s (30 dB under the stem's own loud level) is removed.
usage: python tools/analyser/note_fit.py <sheet id> [stems dir] [--song <mp3>] [--check]
  --song: the song, for the attacks when there is no drum stem
  --check: change nothing, exit 1 when the grid is more than 5 ms off the attacks, any onset is more than 5 ms off the grid
  or any ghost note is left (the gate)
Resource cost: the four stems in memory when given (about 200 MB at 22 kHz mono), a few seconds of CPU; writes only the sheet.
"""
import sys, os, json
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
KEEP = {'impact-flash', 'riser-fill'}
STEM_OF = lambda eid, eff: ('vocals' if eff == 'voice-ribbon' else 'bass' if eff == 'bass-bar'
                            else 'other' if eff.startswith(('stars', 'echo')) or eff == 'chord-bed' else None)

def grid16(bars):
    b = np.array(bars); return np.concatenate([b[i] + np.arange(16) * (b[i + 1] - b[i]) / 16 for i in range(len(b) - 1)] + [b[-1:]])

def nearest(g, t):
    i = np.clip(np.searchsorted(g, t), 1, len(g) - 1); return np.where(np.abs(g[i - 1] - t) < np.abs(g[i] - t), g[i - 1], g[i])

def quantised(sheet, g):
    for eid in ('kick', 'snare'):
        e = next((x for x in sheet['elements'] if x['id'] == eid and x['events']), None)
        if e:
            t = np.array([v[0] for v in e['events']]); return float(np.mean(np.abs(nearest(g, t) - t) < .035)) >= .75
    return False

def attack_gap(sheet, audio):
    # median of (cue time - attack) over the kicks and snares: the attack is the first 2.5 ms block within 10 dB of the hit's
    # peak, looked for from 60 ms before the cue to 80 ms after it
    import librosa
    y, sr = librosa.load(audio, sr=22050, mono=True); h = int(sr * .0025)
    db = 10 * np.log10(np.convolve(y * y, np.ones(h) / h, 'same') + 1e-12); top = db.max(); d = []
    for eid in ('kick', 'snare'):
        e = next((x for x in sheet['elements'] if x['id'] == eid), None)
        for v in (e['events'] if e else []):
            a, b = int((v[0] - .06) * sr), int((v[0] + .08) * sr)
            if a < 0 or b >= len(db): continue
            w = db[a:b]; pk = w.max()
            # a hit inside held sound (a busy mix, a ringing tail) shows no attack: skip it, never read the window's edge
            if pk < top - 40 or w[:int(.015 * sr)].max() >= pk - 10: continue
            d.append(v[0] - (a + int(np.argmax(w >= pk - 10))) / sr)
    return (float(np.median(d)), len(d)) if len(d) >= 16 else (0.0, len(d))

def shift(sheet, dt):
    sheet['bars'] = [round(b - dt, 4) for b in sheet['bars']]
    for s in sheet['sections']: s['t0'] = round(max(0, s['t0'] - dt), 4); s['t1'] = round(s['t1'] - dt, 4)
    for e in sheet['elements']:
        for v in e['events']: v[0] = round(v[0] - dt, 4)

def stem_rms(stems):
    import librosa
    out = {}
    for s in ('vocals', 'other', 'bass'):
        f = os.path.join(stems, s + '.wav')
        if os.path.exists(f):
            y, sr = librosa.load(f, sr=22050, mono=True); r = librosa.feature.rms(y=y, frame_length=2048, hop_length=512)[0]
            out[s] = (r, 512 / sr, np.percentile(r, 99) * 10 ** (-30 / 20))
    return out

def main():
    av = sys.argv[2:]; song = None
    if '--song' in av: i = av.index('--song'); song = av[i + 1]; av = av[:i] + av[i + 2:]
    args = [a for a in av if not a.startswith('--')]; sid = sys.argv[1]; stems = args[0] if args else None
    check = '--check' in sys.argv
    p = os.path.join(ROOT, 'mus', 'cues', sid + '.json'); sheet = json.load(open(p))
    drums = os.path.join(stems, 'drums.wav') if stems and os.path.exists(os.path.join(stems, 'drums.wav')) else song
    g = grid16(sheet['bars'])
    half = min(.05, (sheet['bars'][1] - sheet['bars'][0]) / 32)
    q = quantised(sheet, g); R = stem_rms(stems) if stems else {}
    moved = off = ghosts = dup = 0
    for e in sheet['elements']:
        if e['effect'] in KEEP: continue
        keep = []
        for v in e['events']:
            s = STEM_OF(e['id'], e['effect'])
            if s in R:
                r, dt, floor = R[s]; a, b = int(v[0] / dt), int((v[0] + min(.2, max(v[1], .05))) / dt) + 1
                if a < len(r) and r[a:b].max() < floor: ghosts += 1; continue
            if q:
                n = float(nearest(g, np.array([v[0]]))[0]); d = n - v[0]
                if .005 < abs(d) <= half: off += 1   # a note between the 16ths (a triplet, a swung note) is not off the grid
                if .0005 < abs(d) <= half: end = v[0] + v[1]; v[0] = round(n, 4); v[1] = round(max(.03, end - v[0]), 4); moved += 1
            keep.append(v)
        # two hits snapped onto the same grid line are one hit (the louder, the longer), never a ring born twice in one frame
        keep.sort(key=lambda v: v[0]); merged = []
        for v in keep:
            if merged and abs(v[0] - merged[-1][0]) < .001:
                m = merged[-1]; m[1] = max(m[1], v[1]); m[3] = max(m[3], v[3]); dup += 1
            else: merged.append(v)
        e['events'] = merged
    # the anchor comes after the snap: fresh analyser onsets already sit on their attacks, so measured first the gap read 0 and
    # the snap then carried every hit onto the late grid (Dream Dog re-analysed: kick 83 % -> 22 % on its attacks). Read again
    # after each move (which hits show a clean attack depends on where the window falls): up to 3 passes
    gap, ng = attack_gap(sheet, drums) if drums else (0.0, 0); moved_ms = 0.0
    for _ in range(3 if not check else 0):
        if abs(gap) <= .002: break
        shift(sheet, gap); moved_ms += gap * 1000; gap, ng = attack_gap(sheet, drums)
    print(f'{sid}: kick and snare cues sit {gap*1000:+.1f} ms from their attacks ({ng} hits, {"drum stem" if drums != song else "the song" if drums else "no audio given"}); moved {moved_ms:+.1f} ms')
    print(f'{sid}: grid {"16th, quantised track" if q else "off (the drums do not sit on a grid)"}; '
          f'{off} onsets more than 5 ms off the grid; {ghosts} ghost notes (stem silent){"" if R else " (no stems given)"}; {dup} doubled hits')
    if check:
        bad = (off if q else 0) + ghosts + dup + (abs(gap) > .005); print(f'{"FAIL" if bad else "PASS"} {sid}: {bad} cue(s) off the music'); sys.exit(1 if bad else 0)
    sheet['fit'] = {'grid': q, 'stems': bool(R), 'attack_gap_ms': round(gap * 1000, 1)}
    json.dump(sheet, open(p, 'w'), separators=(',', ':'))
    print(f'{sid}: {moved} onsets moved onto the grid, {ghosts} ghost notes removed, {dup} doubled hits merged')

if __name__ == '__main__':
    main()

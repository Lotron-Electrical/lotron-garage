"""Section lines on the bar the music really changes (Lloyd 2026-12-14 16:23: "the drop happens a few seconds before the lights react").

The analyser finds a section boundary as the bar where the next 4 bars differ most from the last 4. A drop that comes in after a
bar of near-silence (Dream Dog 1:04.07) scores highest one bar LATE (1:05.67), because the silent bar drags the "before" average
down for one more bar, and a peak that enters after a thinning run lands two bars late (2:46.46 marked 2:49.66). The scene, its
lead, its colours and the impact all sit on that line, so the room changed 1.6 to 3.2 s after the ear did.

This step moves each boundary to the bar, within 2 bars of it, where the song's loudness changes most in the same direction as the
section change (louder into a drop, quieter into a breakdown). It moves only when that bar's change is at least 6 dB and at least
3 dB larger than the change at the current line. Impacts on the old line move with it; a riser ending on it ends on the new line.

usage: python tools/analyser/drop_align.py <song mp3> <sheet id> [--check]
  --check: change nothing, exit 1 when any boundary would move (the gate)
Then node tools/analyser/compose.mjs <id> re-composes the scenes on the new lines (run_tracks.sh does both).
Resource cost: the song in memory (about 50 MB as float32 at 22 kHz mono), about 2 s of CPU; it writes only mus/cues/<id>.json.
"""
import sys, os, json
import numpy as np, librosa

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
REACH, MIN_DB, BETTER_DB = 2, 6.0, 3.0

def bar_db(y, sr, bars, dur):
    edges = list(bars) + [dur]; out = []
    for a, b in zip(edges[:-1], edges[1:]):
        s = y[int(a * sr):int(b * sr)]; out.append(10 * np.log10(float(np.mean(s * s)) + 1e-10) if len(s) else -100.0)
    return np.array(out)

def plan(sheet, y, sr):
    bars = sheet['bars']; secs = sheet['sections']; dB = bar_db(y, sr, bars, sheet['dur']); moves = []
    idx = lambda t: int(np.argmin(np.abs(np.array(bars) - t)))
    for k in range(1, len(secs)):
        i = idx(secs[k]['t0']); up = secs[k].get('level', .5) >= secs[k - 1].get('level', .5)
        ch = lambda j: (dB[j] - dB[j - 1]) * (1 if up else -1) if 1 <= j < len(dB) else -1e9
        lo = idx(secs[k - 1]['t0']) + 2; hi = idx(secs[k]['t1']) - 2 if k + 1 < len(secs) else len(bars) - 2
        cand = [j for j in range(i - REACH, i + REACH + 1) if lo <= j <= hi]
        if not cand: continue
        j = max(cand, key=ch)
        if j != i and ch(j) >= MIN_DB and ch(j) - ch(i) >= BETTER_DB:
            moves.append((k, secs[k]['t0'], round(float(bars[j]), 3), round(float(ch(j)), 1), round(float(ch(i)), 1)))
    return moves

def apply(sheet, moves):
    for k, old, new, *_ in moves:
        sheet['sections'][k]['t0'] = new; sheet['sections'][k - 1]['t1'] = new
        for e in sheet['elements']:
            if e['effect'] == 'impact-flash':
                for v in e['events']:
                    if abs(v[0] - old) < .05: v[0] = new
            if e['effect'] == 'riser-fill':
                for v in e['events']:
                    if abs(v[0] + v[1] - old) < .05 and v[0] < new - .1: v[1] = round(new - v[0], 3)
            e['events'].sort(key=lambda v: v[0])
    sheet['aligned'] = 'drop_align'

def main():
    song, sid = sys.argv[1], sys.argv[2]; check = '--check' in sys.argv
    p = os.path.join(ROOT, 'mus', 'cues', sid + '.json'); sheet = json.load(open(p))
    y, sr = librosa.load(song, sr=22050, mono=True); moves = plan(sheet, y, sr)
    for k, old, new, c, c0 in moves:
        print(f'{sid}: section {k} line {old:.2f} s -> {new:.2f} s (the bar where the music changes {c:+.1f} dB; at the old line {c0:+.1f} dB)')
    if check:
        print(f'{"FAIL" if moves else "PASS"} {sid}: {len(moves)} section line(s) off the bar where the music changes'); sys.exit(1 if moves else 0)
    if moves: apply(sheet, moves); json.dump(sheet, open(p, 'w'), separators=(',', ':'))
    print(f'{sid}: {len(moves)} line(s) moved')

if __name__ == '__main__':
    main()

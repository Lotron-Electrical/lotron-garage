"""Notes of one stem read straight off its spectrum (Lloyd 2026-12-14 17:11 on the moving scores of Dream Dog: "Synths and vocals
are way way off"; measured with tools/analyser/part_score.py: vocal 26 %, pad 42 %, synth lines 64-69 % of written notes on a
bright line of their own stem; Basic Pitch on t8 was no better, vocal 66 %, synth-B 52 %).

What the moving score shows is what is written: a constant-Q spectrum (3 bins a semitone, folded to the strongest of each
semitone's three, 11.6 ms frames) of the stem, and a note wherever a semitone is a bright line:
  lit      the semitone is a peak (at least both neighbours), within 10 dB of the frame's loudest and no more than 35 dB under
           the stem's loudest moment
  overtone a lit semitone an octave, an octave and a fifth or two octaves over a lit one that is no more than 6 dB quieter
           is that note's overtone, not a note
  note     a run of lit frames at least 58 ms long (gaps of up to 2 frames bridged); a run splits where the semitone strikes
           again (rises 6 dB within 35 ms after falling), so a repeated note is two notes
  one voice  for the vocal and the bass only the loudest lit semitone in a frame is kept (a voice sings one note at a time)
Writes <stem dir>/<stem>.notes.json as [onset s, length s, midi, amplitude 0..1] (the shape Basic Pitch wrote; analyse.py
reads it the same way).
usage: python tools/analyser/transcribe_cqt.py <stem dir> [stem ...] [--out <dir>]   (default: other vocals; --out: write the
notes there instead of beside the stems, so a stem folder another job owns is only read)
Resource cost: one stem in memory (about 85 MB) and a 252-bin spectrum (about 90 MB); about 15 s CPU per stem.
"""
import sys, os, json
import numpy as np, librosa

SR, HOP, LO, BPO = 22050, 256, 24, 36
DT = HOP / SR
RANGE = {'other': (36, 96, False), 'vocals': (45, 84, True), 'bass': (24, 60, True), 'pluck': (36, 96, False), 'pad': (28, 96, False)}
# the held part (tools/analyser/split_synth.py): a pad pumps (ducked on every kick), so its notes bridge dips of up to 0.3 s, never
# split on a re-strike, last 0.4 s or more, and a chord tone counts within 15 dB of the loudest
HELD = {'pad': {'bridge': 26, 'split': False, 'min': .4, 'within': 15}}

def spectrum(path):
    y, _ = librosa.load(path, sr=SR, mono=True)
    C = np.abs(librosa.cqt(y, sr=SR, hop_length=HOP, fmin=librosa.midi_to_hz(LO - 1 / 3), n_bins=84 * 3, bins_per_octave=BPO))
    D = librosa.amplitude_to_db(C, ref=np.max)
    return D.reshape(84, 3, -1).max(1)          # the strongest of each semitone's three bins

def lit(D, lo, hi, mono, within=10):
    S = D.shape[0]; up = np.vstack([D[1:], np.full((1, D.shape[1]), -200)]); dn = np.vstack([np.full((1, D.shape[1]), -200), D[:-1]])
    L = (D >= up) & (D >= dn) & (D >= D.max(0) - within) & (D >= -35)
    for k in (12, 19, 24):                       # overtones of a lit semitone below
        below = np.vstack([np.zeros((k, D.shape[1]), bool), L[:-k]]); bel_db = np.vstack([np.full((k, D.shape[1]), -200), D[:-k]])
        L &= ~(below & (bel_db >= D - 6))
    L[:lo - LO] = False; L[hi - LO + 1:] = False
    if mono:
        Z = np.where(L, D, -999); best = Z.argmax(0); M = np.zeros_like(L); M[best, np.arange(L.shape[1])] = L[best, np.arange(L.shape[1])]; L = M
    return L

def notes(D, L, bridge=3, split=True, mn=.058):
    out = []
    for m in range(L.shape[0]):
        row = L[m].copy()
        # bridge gaps of up to 2 frames
        idx = np.flatnonzero(row)
        for a, b in zip(idx[:-1], idx[1:]):
            if 1 < b - a <= bridge: row[a:b] = True
        i, n = 0, len(row)
        while i < n:
            if not row[i]: i += 1; continue
            j = i
            while j < n and row[j]: j += 1
            # strikes again inside the run: a 6 dB rise within 3 frames after a fall
            cuts = [i]; d = D[m]
            for k in (range(i + 3, j - 3) if split else ()):
                if k - cuts[-1] >= 5 and d[k + 3] - d[k] >= 6 and d[k] < d[cuts[-1]:k].max() - 3: cuts.append(k + 1)
            cuts.append(j)
            for a, b in zip(cuts[:-1], cuts[1:]):
                if (b - a) * DT >= mn: out.append([round(a * DT, 3), round((b - a) * DT, 3), m + LO, round(float(np.clip((d[a:b].max() + 35) / 35, 0, 1)), 3)])
            i = j
    return sorted(out)

def main():
    av = sys.argv[1:]; od = None
    if '--out' in av: i = av.index('--out'); od = av[i + 1]; av = av[:i] + av[i + 2:]
    sd = av[0]; stems = av[1:] or ['other', 'vocals']; od = od or sd; os.makedirs(od, exist_ok=True)
    for s in stems:
        D = spectrum(os.path.join(sd, s + '.wav')); lo, hi, mono = RANGE[s]
        h = HELD.get(s, {})
        N = notes(D, lit(D, lo, hi, mono, h.get('within', 10)), h.get('bridge', 3), h.get('split', True), h.get('min', .058)); json.dump(N, open(os.path.join(od, s + '.notes.json'), 'w'))
        print(f'{os.path.basename(sd)} {s}: {len(N)} notes')

if __name__ == '__main__':
    main()

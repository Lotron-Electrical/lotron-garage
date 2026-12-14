"""Hit rate per part: how many written notes are really in the sound (Lloyd 2026-12-14 17:11 on the moving scores of Dream Dog:
"Cymbals are wrong. Synths and vocals are way way off").

A pitched note (bass, vocal, pad, each synth line and its echo) is a hit when, through its first 200 ms (or its whole length
if shorter), the written semitone on its own stem is a peak of the constant-Q spectrum (at least as loud as both neighbours),
within 10 dB of that frame's loudest semitone and no more than 35 dB under the stem's loudest moment (so a note written over
silence is a miss), in at least half the frames. This is what the moving score shows: a box on
a bright line is a hit, a box on dark is a miss.
A drum hit (kick, snare, hat) is a hit when the drum stem's attack (first 2.5 ms block within 10 dB of the hit's peak, 60 ms
before to 80 ms after the cue) is within 20 ms of the cue and rises at least 6 dB from just before it.
A cymbal is a hit when its high band (6 kHz up) attack is within 20 ms of the cue and its written length is within 50 % of the
real ring: until the high band falls back within 3 dB of where it was before the hit (3 s at most).

Recall per stem: of the frames where a semitone of the stem is lit by the same rule (in the part's range: other 36-96,
vocals 45-84, bass 24-60; an overtone of a lit semitone below is not counted, and on the vocal and bass stems only the loudest
lit semitone is), the share a written note of that stem covers. A transcription can only score high on both by
writing what is there and nothing else.
usage: python tools/analyser/part_score.py <sheet.json> <stems dir> [label]
Resource cost: one stem at a time (about 85 MB) plus its constant-Q spectrum (about 30 MB); about 10 s CPU per stem.
"""
import sys, os, json
import numpy as np, librosa

SR, HOP, LO = 22050, 256, 24
DT = HOP / SR
def stem_of(eff):
    if eff == 'bass-bar': return 'bass'
    if eff == 'voice-ribbon': return 'vocals'
    if eff == 'chord-bed' or eff.startswith(('stars-', 'echo-')): return 'other'
    return None

def main():
    sheet = json.load(open(sys.argv[1])); stems = sys.argv[2]; label = sys.argv[3] if len(sys.argv) > 3 else os.path.basename(sys.argv[1])
    cq, rows = {}, []
    for e in sheet['elements']:
        s = stem_of(e['effect']); n = hit = 0
        if s:
            if s not in cq:
                y, _ = librosa.load(os.path.join(stems, s + '.wav'), sr=SR, mono=True)
                cq[s] = librosa.amplitude_to_db(np.abs(librosa.cqt(y, sr=SR, hop_length=HOP, fmin=librosa.midi_to_hz(LO), n_bins=84, bins_per_octave=12)), ref=np.max)
            D = cq[s]
            for v in e['events']:
                m = int(round(v[2])) - LO
                if m < 1 or m > 82: continue
                a = int(v[0] / DT); b = a + max(2, int(min(.2, v[1]) / DT))
                if b >= D.shape[1]: continue
                W = D[:, a:b]; peak = (W[m] >= W[m - 1]) & (W[m] >= W[m + 1]) & (W[m] >= W.max(0) - 10) & (W[m] >= -35)
                n += 1; hit += float(np.mean(peak)) >= .5
        elif e['effect'] in ('kick-frame', 'snare-close', 'hat-lane', 'cymbal-edge'):
            if 'drums' not in cq:
                y, _ = librosa.load(os.path.join(stems, 'drums.wav'), sr=SR, mono=True); h = int(SR * .0025)
                hp = librosa.effects.preemphasis(y, coef=.97); yh = np.diff(hp, prepend=0)   # crude high band for the cymbal
                sm = lambda x: 10 * np.log10(np.convolve(x * x, np.ones(h) / h, 'same') + 1e-12)
                cq['drums'] = (sm(y), sm(yh))
            full, hi = cq['drums']; cym = e['effect'] == 'cymbal-edge'; L = hi if cym else full
            for v in e['events']:
                a, b = int((v[0] - .06) * SR), int((v[0] + .08) * SR)
                if a < 0 or b + 3 * SR >= len(L): continue
                w = L[a:b]; pk = w.max(); i = int(np.argmax(w >= pk - 10)); att = (a + i) / SR
                pre = L[max(0, a + i - int(.03 * SR)):a + i].mean() if i > int(.03 * SR) else L[max(0, a - int(.03 * SR)):a].mean()
                ok = abs(att - v[0]) <= .02 and pk - pre >= 6
                if cym and ok:
                    tail = L[a + i:a + i + 3 * SR]; k = np.argmax(tail[int(.05 * SR):] < pre + 3); ring = (k + int(.05 * SR)) / SR if tail[int(.05 * SR):].min() < pre + 3 else 3.0
                    ok = abs(v[1] - ring) <= .5 * ring
                n += 1; hit += ok
        if n: rows.append((e['id'], n, hit))
    print(f'{label}: hit rate per part (a written note on a bright line of its own track)')
    for el, n, h in rows: print(f'  {el:14s} {h:5d} of {n:5d} = {100 * h / n:5.1f} %')
    RNG = {'other': (36, 96), 'vocals': (45, 84), 'bass': (24, 60)}
    for st, D in cq.items():
        if st not in RNG: continue
        up = np.vstack([D[1:], np.full((1, D.shape[1]), -200)]); dn = np.vstack([np.full((1, D.shape[1]), -200), D[:-1]])
        L = (D >= up) & (D >= dn) & (D >= D.max(0) - 10) & (D >= -35)
        for k in (12, 19, 24):   # a note's overtones are not notes; a voice sings one note at a time
            below = np.vstack([np.zeros((k, D.shape[1]), bool), L[:-k]]); bd = np.vstack([np.full((k, D.shape[1]), -200), D[:-k]]); L &= ~(below & (bd >= D - 6))
        L[:RNG[st][0] - LO] = False; L[RNG[st][1] - LO + 1:] = False
        if st != 'other': Z = np.where(L, D, -999); bi = Z.argmax(0); M1 = np.zeros_like(L); M1[bi, np.arange(L.shape[1])] = L[bi, np.arange(L.shape[1])]; L = M1
        C = np.zeros_like(L)
        for e in sheet['elements']:
            if stem_of(e['effect']) != st: continue
            for v in e['events']:
                m = int(round(v[2])) - LO
                if 0 <= m < 84: C[m, int(v[0] / DT):int((v[0] + v[1]) / DT) + 1] = True
        print(f'  recall {st:7s} {100 * (L & C).sum() / max(1, L.sum()):5.1f} % of the lit frames have a written note')

if __name__ == '__main__':
    main()

"""Every written note against its own instrument track: pitch, start and end (Lloyd 2026-12-14 17:06 on the Dream Dog bass score:
"there was one bit where the notes went up a tone and you miss that / You can literally see it / You should look at all the other
sounds as well"; 16:28 "it knows when a sound starts but what about when it sound ends").

The transcriber (Basic Pitch) writes one note per held sound. When the bass slides or steps up a tone inside a held note (Dream
Dog bars 35, 39, 43: B held, the stem steps to C about 0.9 bar in), the note keeps its first pitch to the end.

Per pitched element, on its stem (bass -> bass.wav, voice -> vocals.wav, pad, synth lines and echoes -> other.wav), a constant-Q
spectrum (one bin per semitone, 11.6 ms frames) is read through each note:
  pitch   the strongest semitone within 2 of the written one, frame by frame. A stretch of at least 120 ms on another semitone
          that is the loudest of the five and within 10 dB of the frame's loudest bin is a pitch change: the note splits there.
          A note that is on another semitone for most of its length is a wrong pitch.
  end     where the written semitone (and the one it moved to) falls more than 15 dB under the note's own peak and stays under
          for 60 ms. A written end more than 100 ms from it is moved there (never past the element's next note), so the light
          holds while the sound holds. Judged on the one-instrument stems only (bass, vocals): on the shared 'other' stem a
          pad, the reverb and the other synth lines keep a semitone sounding (Dream Dog: every synth note read as still
          sounding at the 1.5 s look-ahead), so its ends are not read.
  start   reported when the written semitone's rise is more than 40 ms from the written onset (not moved: note_fit.py puts
          starts on the grid and the drums' attacks).
Drums (kick, snare, hat, cymbal) are checked for start only: the attack on the drum stem (first 2.5 ms block within 10 dB of the
hit's peak) more than 15 ms from the cue.

usage: python tools/analyser/note_check.py <sheet id> <stems dir> [--fix] [--report <file>]
  without --fix: change nothing, list every miss, exit 1 when any pitch change, wrong pitch or end miss is left in a held note (the gate)
  --fix: split notes at pitch changes, correct wrong pitches, move ends, write the sheet
Resource cost: one stem at a time in memory (about 85 MB) and its constant-Q spectrum (about 30 MB); about 10 s CPU per stem.
"""
import sys, os, json
import numpy as np, librosa

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SR, HOP, LO = 22050, 256, 24                 # constant-Q from C1 (MIDI 24), 84 semitones
DT = HOP / SR
STEM = {'bass-bar': 'bass', 'voice-ribbon': 'vocals', 'chord-bed': 'other'}
DRUM = {'kick-frame', 'snare-close', 'hat-lane', 'cymbal-edge'}
def stem_of(eff):
    if eff in STEM: return STEM[eff]
    if eff.startswith(('stars-', 'echo-')): return 'other'
    return None

def cqt_db(path):
    y, _ = librosa.load(path, sr=SR, mono=True)
    C = np.abs(librosa.cqt(y, sr=SR, hop_length=HOP, fmin=librosa.midi_to_hz(LO), n_bins=84, bins_per_octave=12))
    return librosa.amplitude_to_db(C, ref=np.max)

def check_note(D, v, fix, judge_end=True, nxt=None):
    """returns (misses, new events) for one note [t, len, midi, ...]"""
    t0, ln, m = v[0], v[1], int(round(v[2]))
    if m < LO + 2 or m > LO + 81 or ln < .12: return [], [v]
    a, b = int(t0 / DT), int((t0 + ln) / DT) + 1
    if b >= D.shape[1] - 8 or b - a < 4: return [], [v]
    lo = m - LO - 2; W = D[lo:lo + 5, a:b]; top = D[:, a:b].max(0)
    best = W.argmax(0) + m - 2; strong = W.max(0) >= top - 10
    # per frame: the semitone heard (only where it is strong), smoothed by a 5-frame median
    heard = np.where(strong, best, -1); hs = heard.copy()
    for i in range(len(heard)): w = heard[max(0, i - 2):i + 3]; w = w[w >= 0]; hs[i] = int(np.median(w)) if len(w) else -1
    misses, out = [], []
    on = hs[hs >= 0]
    if len(on) >= 4 and np.mean(on == m) < .3 and np.mean(np.abs(on - m) <= 2) > .6:
        misses.append(('wrong pitch', t0, m, int(np.bincount(on - m + 2).argmax() + m - 2)))
    # pitch change: a run of >= 120 ms on one other semitone after the note has sounded its own
    seg, runs = [], []
    for i, p in enumerate(hs):
        if seg and p == seg[-1][0]: seg[-1][2] = i
        else: seg.append([p, i, i])
    split = None; own = False
    for p, i0, i1 in seg:
        if p == m and (i1 - i0 + 1) * DT >= .06: own = True
        if own and p >= 0 and p != m and (i1 - i0 + 1) * DT >= .12: split = (i0, p); break
    # end: the written (or moved-to) semitone under peak - 15 dB for 60 ms
    pk = W.max(); E = np.maximum(D[m - LO, a:min(D.shape[1], b + int(1.5 / DT))], D[split[1] - LO, a:min(D.shape[1], b + int(1.5 / DT))] if split else -200)
    quiet = E < pk - 15; end_i = None; run = 0
    for i in range(int(.05 / DT), len(quiet)):
        run = run + 1 if quiet[i] else 0
        if run >= int(.06 / DT): end_i = i - run + 1; break
    heard_end = min(t0 + (end_i if end_i is not None else len(E)) * DT, nxt if nxt is not None else 1e9)
    end_off = heard_end - (t0 + ln) if judge_end and end_i is not None else 0.0
    if abs(end_off) > .1: misses.append(('end', t0, m, round(end_off * 1000)))
    if split: misses.append(('pitch change', round(t0 + split[0] * DT, 3), m, int(split[1])))
    if not fix: return misses, [v]
    wrong = next((x for k, _, _, x in misses if k == 'wrong pitch'), None)
    if wrong is not None and not split: v = v[:]; v[2] = wrong   # the semitone the stem plays through the note
    end = t0 + ln if abs(end_off) <= .1 else heard_end
    if split and t0 + split[0] * DT < end - .06:
        ts = round(t0 + split[0] * DT, 4)
        first = v[:]; first[1] = round(ts - t0, 4)
        second = v[:]; second[0] = ts; second[1] = round(end - ts, 4); second[2] = int(split[1])
        return misses, [first, second]
    w = v[:]; w[1] = round(max(.05, end - t0), 4); return misses, [w]

def drum_misses(y_db, e):
    out = []
    for v in e['events']:
        a, b = int((v[0] - .06) * SR), int((v[0] + .08) * SR)
        if a < 0 or b >= len(y_db): continue
        w = y_db[a:b]; pk = w.max()
        if pk < y_db.max() - 40 or w[:int(.015 * SR)].max() >= pk - 10: continue
        d = v[0] - (a + int(np.argmax(w >= pk - 10))) / SR
        if abs(d) > .015: out.append(('start', v[0], -1, round(d * 1000)))
    return out

def main():
    av = sys.argv[1:]; rep = None
    if '--report' in av: i = av.index('--report'); rep = av[i + 1]; av = av[:i] + av[i + 2:]
    fix = '--fix' in av; av = [a for a in av if not a.startswith('--')]; sid, stems = av[0], av[1]
    p = os.path.join(ROOT, 'mus', 'cues', sid + '.json'); sheet = json.load(open(p)); lines = []; gate = 0; tally = {}
    cache = {}
    for e in sheet['elements']:
        s = stem_of(e['effect'])
        if s:
            f = os.path.join(stems, s + '.wav')
            if not os.path.exists(f): continue
            if s not in cache: cache[s] = cqt_db(f)
            new = []; ev = e['events']
            for j, v in enumerate(ev):
                ms, nv = check_note(cache[s], v, fix, s != 'other', ev[j + 1][0] if j + 1 < len(ev) else None); new += nv
                for k, t, m, x in ms:
                    tally[(e['id'], k)] = tally.get((e['id'], k), 0) + 1
                    if k in ('pitch change', 'end', 'wrong pitch') and v[1] >= .3: gate += 1
                    lines.append(f"{e['id']:13s} {k:12s} at {t:8.3f} s  written MIDI {m:3d}  " + (f'heard MIDI {x}' if k != 'end' else f'sound ends {x:+d} ms from the written end'))
            if fix: e['events'] = sorted(new, key=lambda v: v[0])
        elif e['effect'] in DRUM and os.path.exists(os.path.join(stems, 'drums.wav')):
            if 'drums' not in cache:
                y, _ = librosa.load(os.path.join(stems, 'drums.wav'), sr=SR, mono=True); h = int(SR * .0025)
                cache['drums'] = 10 * np.log10(np.convolve(y * y, np.ones(h) / h, 'same') + 1e-12)
            for k, t, m, x in drum_misses(cache['drums'], e):
                tally[(e['id'], k)] = tally.get((e['id'], k), 0) + 1
                lines.append(f"{e['id']:13s} {k:12s} at {t:8.3f} s  attack {x:+d} ms from the cue")
    head = f"{sid}: {sum(tally.values())} misses" + ''.join(f"; {el} {k} {n}" for (el, k), n in sorted(tally.items()))
    print(head)
    if rep: open(rep, 'w', encoding='utf8').write(head + '\n' + '\n'.join(sorted(lines, key=lambda L: float(L.split(' at ')[1].split(' s')[0]))) + '\n')
    if fix:
        json.dump(sheet, open(p, 'w'), separators=(',', ':')); print(f'{sid}: sheet written')
    else:
        print(f'{"FAIL" if gate else "PASS"} {sid}: {gate} pitch change(s), wrong pitch(es) or end miss(es) in held notes (0.3 s or longer)'); sys.exit(1 if gate else 0)

if __name__ == '__main__':
    main()

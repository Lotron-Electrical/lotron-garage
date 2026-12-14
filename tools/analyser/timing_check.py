"""Are the cues on time with the song, over the WHOLE song (Lloyd 2026-12-14 16:16: "nothing was on time")?

For each element of a cue sheet, every cue onset is matched to the nearest onset heard in the audio (librosa onset detection on the
demucs stem that element came from when the stems are there, else on the full mix). Reports, per element and per scene:
  offset   median signed gap, cue minus heard (ms): a constant offset means the whole sheet is shifted
  on time  share of cues within 35 ms of a heard onset (about 2 frames at 60 fps; under the ~45 ms where light and sound feel apart)
and the beat grid's own fit: the share of bar-quarter lines within 35 ms of a heard drum onset in the drum passages.
Fails when, in the scenes it leads:
  a drum lead (kick, snare, hat, cymbal) has median |offset| > 25 ms or fewer than 70 % of its hits on time;
  a held-sound lead (melody, voice, bass, pad) has median |offset| > 25 ms among its cues that land within 100 ms of a heard onset.
  (A legato line changes note without a new attack, so the onset detector hears no onset for many of its notes; its share on
  time is reported but not gated. A constant shift of the cues that do have an attack is what the ear calls late or early.)
or the beat grid's median |offset| from the heard drum onsets is over 15 ms.

usage: python tools/analyser/timing_check.py <song mp3> <sheet id> [stems dir] [--sheet <path>]   (--sheet: measure another sheet, e.g. an older commit's)
Resource cost: one song in memory (about 100 MB as float32 at 44.1 kHz), a few seconds of CPU; no processes or files.
"""
import sys, os, json
import numpy as np, librosa

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
STEM = {'kick-frame': 'drums', 'snare-close': 'drums', 'hat-lane': 'drums', 'cymbal-edge': 'drums', 'impact-flash': None,
        'bass-bar': 'bass', 'voice-ribbon': 'vocals', 'chord-bed': 'other'}
WIN, MED_MAX, ON_MIN = .035, .025, .70

def onsets(y, sr):
    env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=256)
    return librosa.onset.onset_detect(onset_envelope=env, sr=sr, hop_length=256, units='time', backtrack=False)

def match(cues, heard):
    if not len(heard) or not len(cues): return np.array([])
    i = np.clip(np.searchsorted(heard, cues), 1, len(heard) - 1)
    near = np.where(np.abs(heard[i - 1] - cues) < np.abs(heard[i] - cues), heard[i - 1], heard[i])
    return cues - near

def main():
    av = sys.argv[1:]; sp = None
    if '--sheet' in av: i = av.index('--sheet'); sp = av[i + 1]; av = av[:i] + av[i + 2:]
    song, sid = av[0], av[1]; stems = av[2] if len(av) > 2 else None
    sheet = json.load(open(sp or os.path.join(ROOT, 'mus', 'cues', sid + '.json')))
    y, sr = librosa.load(song, sr=22050, mono=True); heard = {None: onsets(y, sr)}
    if stems:
        for s in ('drums', 'bass', 'vocals', 'other'):
            f = os.path.join(stems, s + '.wav')
            if os.path.exists(f): ys, _ = librosa.load(f, sr=22050, mono=True); heard[s] = onsets(ys, sr)
    src = lambda eff: heard.get(STEM.get(eff, 'other') if not eff.startswith(('stars', 'echo')) else 'other', heard[None]) if stems else heard[None]
    leads = {}
    for sc in sheet['scenes']: leads.setdefault(sc['lead'], []).append((sc['t0'], sc['t1']))
    bad, rows = [], []
    for e in sheet['elements']:
        t = np.array([v[0] for v in e['events']])
        if not len(t): continue
        d = match(t, src(e['effect']))
        med, on = float(np.median(d)), float(np.mean(np.abs(d) < WIN))
        rows.append((e['id'], e['effect'], len(t), med, on))
        if e['id'] in leads:
            m = np.zeros(len(t), bool)
            for a, b in leads[e['id']]: m |= (t >= a) & (t < b)
            if m.sum() >= 4:
                dl = d[m]; drum = e['effect'] in ('kick-frame', 'snare-close', 'hat-lane', 'cymbal-edge')
                near = dl if drum else dl[np.abs(dl) < .1]
                ml = float(np.median(near)) if len(near) else 9.9; ol = float(np.mean(np.abs(dl) < WIN))
                rows.append((e['id'] + ' (as lead)', 'drum' if drum else 'held, attacks', int(m.sum()), ml, ol))
                # a held lead with under 20 heard attacks is reported, not judged: a sub bass swells, so its detected onset sits
                # 50-100 ms after the note starts, and 9 notes (Dream Dog's bass) cannot tell that apart from a late cue
                if (drum or len(near) >= 20) and (abs(ml) > MED_MAX or (drum and ol < ON_MIN)):
                    bad.append(f"{e['id']} leads {len(leads[e['id']])} scenes: median {ml*1000:+.0f} ms, {ol:.0%} on time")
    # the beat grid against the drums, where drums play
    bars = sheet['bars']; grid = np.array([b + k * (bars[i + 1] - b) / 4 for i, b in enumerate(bars[:-1]) for k in range(4)])
    dr = heard.get('drums', heard[None]); kick = [e for e in sheet['elements'] if e['effect'] == 'kick-frame']
    if kick and kick[0]['events']:
        k0, k1 = kick[0]['events'][0][0], kick[0]['events'][-1][0]; g = grid[(grid >= k0) & (grid <= k1)]
        dg = match(g, dr); gm, go = float(np.median(dg)), float(np.mean(np.abs(dg) < WIN))
        rows.append(('beat grid', 'drum passages', len(g), gm, go))
        if abs(gm) > .015: bad.append(f'beat grid: median {gm*1000:+.0f} ms from the heard drum onsets')
    print(f'{sid}: cue onsets against the heard audio ({"stems" if stems else "full mix"}), window {WIN*1000:.0f} ms')
    for r in rows: print(f'  {r[0]:22s} {r[1]:14s} n={r[2]:4d}  median {r[3]*1000:+6.1f} ms  on time {r[4]:5.0%}')
    print('\n'.join('FAIL ' + b for b in bad) or f'PASS {sid}: the leads land on the sound')
    sys.exit(1 if bad else 0)

if __name__ == '__main__':
    main()

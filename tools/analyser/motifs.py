"""The patterns in each pitched part, written as one shape every time they come back (Lloyd 2026-12-15 00:00, on the Dream Dog vocal
clip: "Mrs random you need to find the patterns").

Why this exists: the vocal was written note by note from a tracker that slips octaves and splits a held note into short stray notes
(Dream Dog: 357 vocal notes, 40 phrase types, 33 of them heard once). The same sung line came out different every time, so its light
drew a different shape every time: random. The proof gate scored each written note against the stem, never whether a phrase that
returns is drawn the same.

Per pitched part:
  1. grid     a 16th-step pitch line: the vocal from its stem's own pitch (pYIN, one voice) when the stems are given, the other
              parts from their written notes (top note per step). A step 9+ semitones off its line's median is an octave slip
              and is folded back.
  2. phrases  cut at a rest (2 sixteenths for a sung line, a beat for a played one), where a line falls to its low note and leaps
              back up 4+ semitones, and where a held note moves 2+ semitones; a moving line still over 24 steps is cut at its own
              repeat length.
  3. match    every phrase against every other by dtw (stretching allowed: a note sung a step long or late), semitones apart per
              step, an octave slip free, a played line's note starts counted too. Complete link: a phrase joins a motif only when
              it matches every play already in it.
  4. write    a group heard 2+ times is a motif. Its notes are read off the median of all its plays laid over its most typical
              play (the plays outvote the tracker's slips) and every play is written with exactly those notes. A phrase heard
              once keeps its own notes, a semitone drift inside a held note held. A phrase under 3 sixteenths is a stray: dropped.
The element's events become [t, dur, midi, vel, motif id, note index, play index]; its 'phrases' list says every motif, its notes
and every time it plays; 'motifs' on the element marks the pass ran.

usage: python tools/analyser/motifs.py <sheet id> [stems dir] [--parts vocal,bass,...] [--check]
  --check: change nothing; exit 1 when a part's repeated phrase is written differently in two plays (the gate)
Resource cost: one process, run once per analysis (never at playback). pYIN on the vocal stem: about 140 s CPU and 2.5 GB peak
for a 3.5-minute stem (run it through hwq --gb 3); the matching is under 10 s a part. Opens the stem read-only, writes only
mus/cues/<id>.json.
"""
import sys, os, json
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
PITCHED = ('voice-ribbon', 'bass-bar', 'chord-bed', 'stars-')
F0_STEM = {'voice-ribbon': 'vocals'}   # the bass sits under pYIN's 70 Hz floor: its notes are already 94 % on its stem
REST, MIN_STEPS, MATCH = 2, 3, .55

def grid16(bars):
    b = np.array(bars); return np.concatenate([b[i] + np.arange(16) * (b[i + 1] - b[i]) / 16 for i in range(len(b) - 1)] + [b[-1:]])

# ---------------------------------------------------------------- 1. grid
def grid_from_f0(wav, g):
    import librosa
    y, sr = librosa.load(wav, sr=22050, mono=True); hop = 256
    f0, _, _ = librosa.pyin(y, fmin=70, fmax=1100, sr=sr, frame_length=2048, hop_length=hop)
    rms = librosa.feature.rms(y=y, frame_length=2048, hop_length=hop)[0][:len(f0)]
    m = np.where(np.isfinite(f0), librosa.hz_to_midi(np.nan_to_num(f0, nan=1.0)), np.nan)
    ref = float(np.percentile(rms[np.isfinite(m)], 95)) if np.isfinite(m).any() else 1.0
    P, V, O = [None] * (len(g) - 1), np.zeros(len(g) - 1), np.zeros(len(g) - 1, bool)
    for k in range(len(g) - 1):
        a, b = int(g[k] * sr / hop), max(int(g[k] * sr / hop) + 1, int(g[k + 1] * sr / hop))
        s = m[a:b]; ok = s[np.isfinite(s)]
        if len(ok) >= max(1, (b - a) // 2): P[k] = int(round(float(np.median(ok)))); V[k] = min(1.0, float(rms[a:b].mean()) / (ref + 1e-9))
    # a new note where the pitch changes, after a rest, or where the voice swells again by 4 dB or more
    for k in range(len(P)):
        if P[k] is None: continue
        O[k] = k == 0 or P[k - 1] is None or P[k - 1] != P[k] or (V[k] > 0 and V[k - 1] > 0 and 20 * np.log10(V[k] / V[k - 1]) >= 4)
    return P, V, O

def grid_from_events(ev, g):
    P, V, O = [None] * (len(g) - 1), np.zeros(len(g) - 1), np.zeros(len(g) - 1, bool)
    for e in sorted(ev, key=lambda e: e[3]):          # the louder note wins a step
        k0 = int(np.clip(np.searchsorted(g, e[0] - 1e-3), 0, len(g) - 2))
        if k0 + 1 < len(g) and abs(g[k0 + 1] - e[0]) < abs(g[k0] - e[0]): k0 += 1
        k1 = max(k0 + 1, int(np.searchsorted(g, e[0] + e[1] - .02)))
        for k in range(k0, min(k1, len(P))):
            P[k] = int(round(e[2])); V[k] = max(V[k], e[3]); O[k] = O[k] or k == k0
    return P, V, O

def fold_octaves(P):
    """A step 9+ semitones off its line's median is an octave slip of the tracker: folded back. The line is a stretch of sound
    with rests of at most 3 steps (a far-off squeak in another line does not pull this one)."""
    P = list(P); reg, cur, gap = [], [], 0
    for k in range(len(P)):
        if P[k] is None:
            gap += 1
            if gap > 3 and cur: reg.append(cur); cur = []
        else: gap = 0; cur.append(k)
    if cur: reg.append(cur)
    for r in reg:
        if len(r) < 4: continue
        md = float(np.median([P[k] for k in r]))
        for k in r:
            d = P[k] - md
            if abs(d) >= 9: P[k] = P[k] - 12 * int(round(d / 12))
    return P

# ---------------------------------------------------------------- 2. phrases
def period(r, P):
    """The repeat length of a long moving line (6..32 steps): where the line agrees with itself shifted by it."""
    pa = {k: P[k] for k in r}; best = (0, 0.)
    for L in range(6, min(33, (r[-1] - r[0]) // 2 + 1)):
        sc = n = 0
        for k in r:
            if k + L in pa:
                d = (pa[k] - pa[k + L]) % 12; n += 1; sc += 1 if d == 0 else .5 if d in (1, 11) else 0
        v = sc / max(1, len(r) - L) - .004 * L
        if n >= 6 and v > best[1]: best = (L, v)
    return best

def cut_phrases(P, rest=REST):
    """Phrases: cut at a rest of REST+ steps, and where the line has fallen to its low note and leaps back up 4+ semitones
    (Dream Dog's hook: E4 D#4 C4 A3, then E4 again). A line still longer than 24 steps is cut at its own repeat length when it
    moves (or on the bar lines when it has none); a held note is never cut, and a held note (4+ steps) that moves 2+ semitones
    ends its phrase."""
    runs, cur, gap = [], [], 0
    for k, p in enumerate(P):
        if p is None:
            gap += 1
            if gap >= rest and cur: runs.append(cur); cur = []
        else: gap = 0; cur.append(k)
    if cur: runs.append(cur)
    runs2 = []
    for r in runs:
        cur = [r[0]]
        for i in range(1, len(r)):
            a = P[r[i - 1]]; b0 = P[r[i - 2]] if i >= 2 else a
            held = len(cur) >= 4 and all(P[k] == a for k in cur[-4:])
            if len(cur) >= 4 and len(r) - i >= 4 and ((P[r[i]] - a >= 4 and a <= b0) or (held and abs(P[r[i]] - a) >= 2)): runs2.append(cur); cur = []
            cur.append(r[i])
        runs2.append(cur)
    out = []
    for r in runs2:
        moving = sum(1 for i in range(1, len(r)) if P[r[i]] != P[r[i - 1]]) >= len(r) / 4
        if r[-1] - r[0] < 24 or not moving: out.append(r); continue
        per, sc = period(r, P); L = per if sc >= .6 else 16
        ch = {}
        for k in r: ch.setdefault((k - r[0]) // L, []).append(k)
        out += list(ch.values())
    return [r for r in out if len(r) >= MIN_STEPS or len({P[k] for k in r}) >= 2 and rest > REST]

# ---------------------------------------------------------------- 3. match
def dtw(a, b, oa=None, ob=None):
    """Note-line distance: the two pitch lines laid over each other with stretching (a held note sung a step longer, a note a
    step late), cost per pair = semitones apart (an octave slip is free, capped at 3), plus .6 where one starts a note and the
    other holds one (so a line of one repeated pitch still lines up on its rhythm); returns (mean cost, path)."""
    n, m = len(a), len(b); INF = 1e9
    D = np.full((n + 1, m + 1), INF); Ln = np.zeros((n + 1, m + 1)); D[0, 0] = 0; bk = np.zeros((n + 1, m + 1), int)
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            d = abs(a[i - 1] - b[j - 1]); d = min(d % 12, 12 - d % 12) if d > 7 else d
            o = ((D[i - 1, j - 1], 0), (D[i - 1, j] + .3, 1), (D[i, j - 1] + .3, 2)); v, w = min(o)
            D[i, j] = v + min(d, 3) + (.6 if oa is not None and oa[i - 1] != ob[j - 1] else 0); bk[i, j] = w; Ln[i, j] = Ln[(i - 1, i - 1, i)[w], (j - 1, j, j - 1)[w]] + 1
    path, i, j = [], n, m
    while i > 0 and j > 0:
        path.append((i - 1, j - 1)); w = bk[i, j]; i, j = (i - 1, i - 1, i)[w], (j - 1, j, j - 1)[w]
    return D[n, m] / Ln[n, m], path[::-1]

def sim(A, B, P, O):
    a = [P[k] for k in A]; b = [P[k] for k in B]; ra = min(len(a), len(b)) / max(len(a), len(b))
    if ra < .6: return 0.
    oa, ob = ([bool(O[k]) for k in A], [bool(O[k]) for k in B]) if O is not None else (None, None)
    return 1 - dtw(a, b, oa, ob)[0] / 2 - (1 - ra) * .5

def group(ph, P, O):
    """Complete link: a phrase joins a motif only when it matches every play already in it (one loose match cannot chain two
    different phrases together)."""
    n = len(ph); S = np.zeros((n, n))
    for i in range(n):
        for j in range(i + 1, n): S[i, j] = S[j, i] = sim(ph[i], ph[j], P, O)
    cl = {i: [i] for i in range(n)}; C = S.copy(); np.fill_diagonal(C, -1)
    while len(cl) > 1:
        x, y = np.unravel_index(int(np.argmax(C)), C.shape)
        if C[x, y] <= MATCH: break
        cl[x] += cl.pop(y); C[x, :] = np.minimum(C[x, :], C[y, :]); C[:, x] = C[x, :]; C[x, x] = -1; C[y, :] = -1; C[:, y] = -1
    return list(cl.values()), S

# ---------------------------------------------------------------- 4. write
def notes_of(steps, pitch, onset, wobble=False):
    """steps (relative), pitch and onset per step -> [[step, length, midi]]. A one-step note between two of one pitch is a slide;
    with wobble (a phrase heard once), a semitone drift inside a held note holds the note."""
    out = []
    for s, q, o in zip(steps, pitch, onset):
        if out and out[-1][0] + out[-1][1] == s and not o and (q == out[-1][2] or (wobble and abs(q - out[-1][2]) == 1)): out[-1][1] += 1
        else: out.append([s, 1, q])
    i = 1
    while i < len(out) - 1:
        a, b, c = out[i - 1], out[i], out[i + 1]
        if b[1] == 1 and a[2] == c[2] and a[0] + a[1] == b[0] and b[0] + 1 == c[0]: a[1] += 1 + c[1]; del out[i:i + 2]
        else: i += 1
    return out

def consensus(ph, c, med, P, O, Om=None):
    """The motif's notes: on the most typical play's steps, each step's pitch is the median of what every play sings there (each
    play laid over it by dtw; an octave slip folded), so the plays outvote the tracker's slips."""
    A = ph[med]; a = [P[k] for k in A]; vals = [[x] for x in a]; ons = [[bool(O[k])] for k in A]
    for i in c:
        if i == med: continue
        b = [P[k] for k in ph[i]]; _, path = dtw(a, b, *(([bool(Om[k]) for k in A], [bool(Om[k]) for k in ph[i]]) if Om is not None else (None, None)))
        for x, y in path:
            v = b[y]; v += 12 * int(round((a[x] - v) / 12)) if abs(a[x] - v) > 7 else 0
            vals[x].append(v); ons[x].append(bool(O[ph[i][y]]))
    pitch = [int(round(float(np.median(v)))) for v in vals]
    onset = [sum(o) * 2 > len(o) for o in ons]
    return notes_of([k - A[0] for k in A], pitch, onset)

def run_part(el, P, V, O, g, eff, sung=True):
    # a sung line breathes between phrases (a rest of 2 sixteenths ends one); a played line keeps its stabs and the gaps between
    # them in one phrase up to a beat of silence, and a single stab is a stray only when it is also short
    P = fold_octaves(P); ph = cut_phrases(P, REST if sung else 4)
    if len(ph) < 4: return None
    Om = None if sung else O      # a sung line's note starts are a guess (pitch moves, swells): it is matched on pitch alone
    cl, S = group(ph, P, Om)
    cl.sort(key=lambda c: (-len(c) * sum(len(ph[i]) for i in c), ph[c[0]][0]))
    ev, phrases = [], []
    for c in cl:
        mid = len(phrases)
        if len(c) > 1:
            med = max(c, key=lambda i: sum(S[i, j] for j in c)); shape = consensus(ph, c, med, P, O, Om)
        else:
            A = ph[c[0]]; shape = notes_of([k - A[0] for k in A], [P[k] for k in A], [bool(O[k]) for k in A], wobble=True)
        if sum(n[1] for n in shape) < MIN_STEPS and (sung or len(shape) < 2): continue   # a stray: under the motif length
        times = []
        for play, i in enumerate(sorted(c, key=lambda i: ph[i][0])):
            k0 = ph[i][0]
            for j, (s, ln, m) in enumerate(shape):
                k = k0 + s
                if k + ln >= len(g): continue
                vel = float(np.max(V[k:k + ln]))
                ev.append([round(float(g[k]), 4), round(float(g[k + ln] - g[k]) * .95, 4), int(m), round(max(.25, min(1, vel)), 3), mid, j, play])
            times.append(round(float(g[k0]), 3))
        phrases.append({'id': mid, 'n': len(shape), 'notes': [nn(m) for _, _, m in shape], 'rhythm': [s for s, _, _ in shape],
                        'lens': [ln for _, ln, _ in shape], 'times': times, 'shift': [0] * len(times), 'bars': round((shape[-1][0] + shape[-1][1]) / 16, 2)})
    ev.sort(key=lambda e: e[0])
    return ev, phrases

def nn(m):
    m = int(round(m)); return 'C C# D D# E F F# G G# A A# B'.split()[m % 12] + str(m // 12 - 1)

def same_shape_faults(el):
    """The gate: every play of a motif must carry exactly the motif's notes (same steps, same lengths, same intervals)."""
    bad = []
    by = {}
    for e in el['events']:
        if e[4] >= 0: by.setdefault((e[4], e[6]), []).append(e)
    shapes = {}
    for (mid, play), L in by.items():
        L.sort(key=lambda e: e[0]); t0, p0 = L[0][0], L[0][2]
        sig = tuple((round((e[0] - t0) * 20), e[2] - p0) for e in L)
        shapes.setdefault(mid, set()).add(sig)
    for mid, s in shapes.items():
        if len(s) > 1: bad.append(mid)
    return bad

def main():
    a = [x for x in sys.argv[1:] if not x.startswith('--')]
    check = '--check' in sys.argv
    parts = None
    if '--parts' in sys.argv: parts = sys.argv[sys.argv.index('--parts') + 1].split(','); a = [x for x in a if x != ','.join(parts)]
    sid = a[0]; stems = a[1] if len(a) > 1 else None
    p = os.path.join(ROOT, 'mus', 'cues', sid + '.json')
    if not os.path.exists(p): print('no sheet', p); sys.exit(2)
    sh = json.load(open(p)); g = grid16(sh['bars']); fails = 0
    for el in sh['elements']:
        eff = el['effect']
        if not eff.startswith(PITCHED) or (parts and el['id'] not in parts) or el['id'].endswith('-echo'): continue
        if check:
            bad = same_shape_faults(el)
            if bad: fails += 1; print('FAIL %s %s: motif(s) %s written differently between plays' % (sid, el['id'], bad))
            else: print('PASS %s %s: every play of each of its %d motifs carries the same notes' % (sid, el['id'], sum(1 for q in el['phrases'] if len(q['times']) > 1)))
            continue
        wav = os.path.join(stems, F0_STEM[eff] + '.wav') if stems and eff in F0_STEM else None
        if wav and os.path.exists(wav): P, V, O = grid_from_f0(wav, g); src = 'stem pitch'
        else: P, V, O = grid_from_events(el['events'], g); src = 'written notes'
        r = run_part(el, P, V, O, g, eff, sung=src == 'stem pitch')
        if r is None: print('%s %s: too few phrases, left as it is' % (sid, el['id'])); continue
        ev, phr = r; n0 = len(el['events'])
        el['events'], el['phrases'], el['motifs'] = ev, phr, {'from': src, 'notes_before': n0}
        mot = [q for q in phr if len(q['times']) > 1]
        print('%s %s (%s): %d notes -> %d; %d motifs heard 2+ times cover %d of %d phrases; %d one-off phrases' % (
            sid, el['id'], src, n0, len(ev), len(mot), sum(len(q['times']) for q in mot), sum(len(q['times']) for q in phr), len(phr) - len(mot)))
        for q in mot[:8]: print('   motif %d: %s  x%d at %s' % (q['id'], ' '.join(q['notes']), len(q['times']), ', '.join('%d:%04.1f' % (t // 60, t % 60) for t in q['times'])))
    if check: sys.exit(1 if fails else 0)
    with open(p, 'w') as f: json.dump(sh, f, separators=(',', ':'), default=float)

if __name__ == '__main__': main()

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
  2. repeats  the patterns are found straight off the line (repeats()): every step against every other, a stretch matching
              where 85 % of its steps agree (within a semitone for a sung line, a step early or late allowed); the stretch whose
              plays cover the most steps, weighted by how often it plays, is taken first, then the search goes on over the rest.
              (Cutting phrases first and matching them after put the cut in a different place each time the Dream Dog hook came
              back, so only a 2-note scrap matched: cut_phrases/group/dtw are kept for the leftover phrases and the old path.)
  3. write    each motif's notes are what most of its plays sing at each step; every play is written with exactly those
              notes, and a play that does not really sing them (under 80 %) is never written over. A pattern is 3+ notes, or 2
              held over half a bar. What no motif holds is cut at rests into phrases heard once, each with its own notes; a
              phrase under 3 sixteenths is a stray: dropped.
The element's events become [t, dur, midi, vel, motif id, note index, play index]; its 'phrases' list says every motif, its notes
and every time it plays; 'motifs' on the element marks the pass ran.

usage: python tools/analyser/motifs.py <sheet id> [stems dir] [--parts vocal,bass,...] [--check]
  --check: change nothing; exit 1 when a part's repeated phrase is written differently in two plays (the gate)
Resource cost: one process, run once per analysis (never at playback). pYIN on the vocal stem: about 140 s CPU and 2.5 GB peak
for a 3.5-minute stem (run it through hwq --gb 3). The repeat search holds a few N x N arrays (N = 16th steps: about 2,400 for
4 minutes, 60 MB each at most) and takes 10-30 s a part. Opens the stem read-only, writes only
mus/cues/<id>.json.
"""
import sys, os, json
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
PITCHED = ('voice-ribbon', 'bass-bar', 'chord-bed', 'stars-')
F0_STEM = {'voice-ribbon': 'vocals'}   # the bass sits under pYIN's 70 Hz floor: its notes are already 94 % on its stem
REST, MIN_STEPS, MATCH, SLIP = 2, 3, .55, 1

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
    """A step or two 9+ semitones off its line's median is an octave slip of the tracker: folded back. The line is a stretch of sound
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
        # only a short slip (1-2 steps) is the tracker's: a whole stretch an octave away is the singer going there
        i = 0
        while i < len(r):
            j = i
            while j + 1 < len(r) and abs(P[r[j + 1]] - md) >= 9 and abs(P[r[i]] - md) >= 9 and r[j + 1] - r[j] == 1: j += 1
            if abs(P[r[i]] - md) >= 9 and j - i < 2:
                for k in r[i:j + 1]: P[k] = P[k] - 12 * int(round((P[k] - md) / 12))
            i = j + 1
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

def pattern_ok(notes, sung):
    """What can be a pattern: 3+ notes, or 2 notes held over half a bar or more (Infohazard's long sung A4 falling to G#4, 13 times);
    a sung one moves (2+ pitches): one note sung again is not a pattern."""
    span = notes[-1][0] + notes[-1][1] - notes[0][0] if notes else 0
    return (len(notes) >= 3 or (len(notes) == 2 and span >= 8)) and (not sung or len({x[2] for x in notes}) >= 2)

# ---------------------------------------------------------------- 3b. repeats: the patterns found straight off the line
def repeats(P, O, sung=True, lengths=(64, 48, 32, 24, 16, 12, 8, 6), thr=.85, tol=None):
    """The patterns, found as stretches of the pitch line that come back, not as phrases cut first and matched after.

    Why: cutting first put the cut in a different place each time a line came back (Dream Dog's hook, 2:37-2:49, cut after
    8, 5, 9, 4, 5 and 12 sixteenths), so no two plays matched as wholes and only a 2-note scrap (E4 D#4) was found to repeat;
    the rest of the hook was written as one-off phrases in grey: random to the eye (Lloyd 2026-12-15 00:00).

    How: every step is compared with every other (same pitch within tol semitones, an octave slip free, a step early or late
    allowed; for a played line the note starts must agree too; rest against rest agrees). A stretch of L steps at k matches the
    one at j when thr of its steps agree. Over every length, the stretch whose plays cover the most sung steps, weighted by the
    root of how often it plays, is taken as a motif (every play matches the first and each other, plays never overlap), its
    steps are claimed, and the search goes on over what is left. A motif has 3+ notes (a sung one 2+ pitches).
    returns ([[anchor start, [play starts], L]], claimed steps)."""
    N = len(P); tol = (1 if sung else 0) if tol is None else tol
    pv = np.array([np.nan if p is None else float(p) for p in P]); vo = np.isfinite(pv)
    on = np.array([bool(O[k]) for k in range(N)]) if O is not None else np.zeros(N, bool)
    d = np.abs(pv[:, None] - pv[None, :]); d = np.where(d > 7, np.minimum(d % 12, 12 - d % 12), d)
    A0 = vo[:, None] & vo[None, :] & (np.nan_to_num(d, nan=99) <= tol + .01)
    if not sung: A0 &= on[:, None] == on[None, :]
    A0 |= ~vo[:, None] & ~vo[None, :]
    # a step or two early or late (a held note sung a 16th longer pushes the rest of the line late)
    A = A0.copy()
    for sh in range(1, SLIP + 1): A[:, sh:] |= A0[:, :-sh]; A[:, :-sh] |= A0[:, sh:]
    C = np.zeros((N + 1, N + 1), np.int32)                                   # running sums down each diagonal
    for k in range(N): C[k + 1, 1:] = C[k, :-1] + A[k]
    cv = np.concatenate([[0], np.cumsum(vo)])
    # a stretch starts on a sung note's start and ends on a sung step
    start_ok = vo & np.concatenate([[True], (~vo[:-1]) | (pv[1:] != pv[:-1]) | on[1:]])
    claimed = np.zeros(N, bool); out = []
    def best_at(L):
        K = N - L + 1; ks = np.arange(K); cc = np.concatenate([[0], np.cumsum(claimed)])
        free = (cc[ks + L] - cc[ks]) == 0; voiced = cv[ks + L] - cv[ks]
        ok = free & start_ok[:K] & vo[ks + L - 1] & (voiced >= .6 * L)
        if ok.sum() < 2: return None
        S = C[L:L + K, L:L + K] - C[:K, :K]
        M = (S >= thr * L) & ok[:, None] & ok[None, :] & (np.abs(ks[:, None] - ks[None, :]) >= L)
        rows = M.sum(1)
        if rows.max() < 1: return None
        best = None
        for k in np.argsort(-(rows + 1) * voiced, kind='stable')[:12]:
            if rows[k] < 1: break
            plays = [int(k)]
            for j in np.nonzero(M[k])[0]:
                if all(abs(int(j) - q) >= L and (q == k or M[q, j]) for q in plays): plays.append(int(j))
            if len(plays) < 2: continue
            notes = [x for x in notes_of(list(range(L)), [P[k + s] if P[k + s] is not None else -1 for s in range(L)], [O is not None and bool(O[k + s]) for s in range(L)]) if x[2] >= 0]
            if not pattern_ok(notes, sung): continue
            # a pattern that comes back more often beats one long stretch heard twice that holds the same steps: the hook
            # sung four times is the pattern, not two 2-bar runs of it
            sc = sum(int(voiced[q]) for q in plays) * np.sqrt(len(plays))
            if best is None or sc > best[0]: best = (sc, int(k), sorted(plays), L)
        return best
    while True:
        cands = [c for c in (best_at(L) for L in lengths if L <= N // 2) if c]
        if not cands: break
        _, k, plays, L = max(cands); out.append([k, plays, L])
        for q in plays: claimed[q:q + L] = True
    return out, claimed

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

def agrees(P, k0, shape, end, tol=1):
    """How much of a motif this stretch really plays: the share of the motif's notes that sound here within a semitone (an octave
    slip allowed, a step early or late allowed). A note past the stretch's own end, or where it is silent, does not agree. A
    motif is never written over a voice that sings something else (sceptic 2026-12-15: a play copied over what was sung)."""
    ok = 0
    for s, ln, m in shape:
        if k0 + s + ln - 1 > end + 1: continue
        for d in (0, -1, 1):
            vals = [P[k] for k in range(k0 + s + d, k0 + s + d + ln) if 0 <= k < len(P) and P[k] is not None]
            if vals and len(vals) * 2 >= ln:
                x = abs(float(np.median(vals)) - m) % 12
                if min(x, 12 - x) <= tol + .01: ok += 1; break
    return ok / len(shape)

def run_part(el, P, V, O, g, eff, sung=True):
    # a sung line breathes between phrases (a rest of 2 sixteenths ends one); a played line keeps its stabs and the gaps between
    # them in one phrase up to a beat of silence
    P = fold_octaves(P)
    if sum(1 for p in P if p is not None) < 12: return None
    found, _ = repeats(P, None if sung else O, sung)
    span_of = lambda shape: shape[-1][0] + shape[-1][1]
    motifs = []
    for k, plays, L in found:
        # the notes: each step's pitch is the median of what every play sings there, an octave slip folded onto the first play
        # (the plays outvote the tracker's slips); a step most plays rest on is a rest
        # each play is first slid a step early or late, whichever lines it up with the first play best (a step is 1/16 bar: a
        # sung line comes back a hair early or late, and a step-wise mix of two neighbouring notes is neither of them)
        # (a slide never runs a play into its neighbour: back-to-back plays stay L apart, or the writer has to drop one)
        def fit(q, lo, hi):
            sc = lambda dq: sum(1 for s in range(L) if 0 <= q + dq + s < len(P) and P[q + dq + s] is not None and P[k + s] is not None
                                and min(abs(P[q + dq + s] - P[k + s]) % 12, 12 - abs(P[q + dq + s] - P[k + s]) % 12) == 0)
            return q + max((dq for dq in (0, -1, 1) if lo <= q + dq <= hi), key=lambda dq: (sc(dq), -abs(dq)))
        plays = sorted(plays); fitted = []
        for i, q in enumerate(plays):
            lo = fitted[-1] + L if fitted else 0; hi = plays[i + 1] - L if i + 1 < len(plays) else len(P) - L
            fitted.append(fit(q, lo, hi) if lo <= hi else q)
        plays = fitted
        pitch, onset = [], []
        for s in range(L):
            vals = []
            for q in plays:
                v = P[q + s] if q + s < len(P) else None
                if v is not None and P[k + s] is not None and abs(v - P[k + s]) > 7: v += 12 * int(round((P[k + s] - v) / 12))
                if v is not None: vals.append(v)
            # the note most plays sing there (a median of A3, C4 and E4 is a B3 nobody sang); a tie goes to the first play's note
            if len(vals) * 2 > len(plays):
                cnt = {}
                for v in vals: cnt[v] = cnt.get(v, 0) + 1
                pitch.append(max(cnt, key=lambda v: (cnt[v], v == P[k + s])))
            else: pitch.append(None)
            onset.append(sum(bool(O[q + s]) for q in plays if q + s < len(P)) * 2 > len(plays))
        steps = [s for s in range(L) if pitch[s] is not None]
        if not steps: continue
        s0 = steps[0]; shape = notes_of([s - s0 for s in steps], [pitch[s] for s in steps], [onset[s] for s in steps])
        starts = [q + s0 for q in plays]
        # a play that does not really sing the motif is never written over (sceptic 2026-12-15: a play copied over what was sung)
        keep = [q for q in starts if agrees(P, q, shape, q + span_of(shape) - 1) >= .8]
        if len(keep) >= 2 and pattern_ok(shape, sung): motifs.append([shape, keep])
    motifs.sort(key=lambda m: -len(m[1]) * span_of(m[0]))
    ev, phrases = [], []
    def write(shape, starts, end_of):
        mid = len(phrases); times = []
        for play, k0 in enumerate(sorted(starts)):
            for j, (s, ln, m) in enumerate(shape):
                k = k0 + s
                if k + ln >= len(g): continue
                vel = float(np.max(V[k:k + ln])) if (V[k:k + ln] > 0).any() else .25
                ev.append([round(float(g[k]), 4), round(float(g[k + ln] - g[k]) * .95, 4), int(m), round(max(.25, min(1, vel)), 3), mid, j, play])
            times.append(round(float(g[k0]), 3))
        phrases.append({'id': mid, 'n': len(shape), 'notes': [nn(m) for _, _, m in shape], 'rhythm': [s for s, _, _ in shape],
                        'lens': [ln for _, ln, _ in shape], 'times': times, 'shift': [0] * len(times), 'bars': round(span_of(shape) / 16, 2)})
    # plays never overlap (sceptic 15 Dec: a play's tail and the next play's first note sounded at once, 158.844 s): a motif's
    # play is written only on steps nothing else holds yet; a play that would run into one already written stays its own phrase
    occ = set()
    for shape, starts in motifs:
        sp, ok = span_of(shape), []
        for k in sorted(starts):
            if any(x in occ for x in range(k, k + sp)) or (ok and k < ok[-1] + sp): continue
            ok.append(k)
        if len(ok) >= 2:
            write(shape, ok, None)
            for k in ok: occ.update(range(k, k + sp))
    # what no motif holds: phrases heard once, cut at rests, each with its own notes
    for A in cut_phrases([None if k in occ else p for k, p in enumerate(P)], REST if sung else 4):
        A = [k for k in A if P[k] is not None and k not in occ]
        if not A: continue
        shape = notes_of([k - A[0] for k in A], [P[k] for k in A], [bool(O[k]) for k in A], wobble=True)
        if span_of(shape) < MIN_STEPS: continue          # a stray: under the motif length
        write(shape, [A[0]], None); occ.update(A)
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
            if not el.get('motifs'): print('SKIP %s %s: the pattern pass has not run on it' % (sid, el['id'])); continue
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

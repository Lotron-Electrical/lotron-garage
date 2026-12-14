# The light-show analyser: one run per track, ahead of play (Lloyd 2026-12-14 08:35-09:00).
#   "The wave form needs to be analysed so that the elements of the music are individually understood."
#   "We can't have multiple sounds triggering the same behaviour in the same effect"
#   "This is a light show not a visualizer"
#
# In:  a song file. Out: mus/cues/<id>.json (the cue sheet the page plays) and a readable cue sheet (<id>-cues.md) with
# every element, its phrases at their real lengths, and every cue: which element, which effect, when, why.
#
# How:
#   1. real source separation: demucs htdemucs splits the song into drums, bass, other (synths) and vocals stems
#      (run here when the stems are not on disk; needs the GPU or about 2 minutes of CPU per song, so run this through hwq)
#   2. each stem is split again into the sounds the ear follows, each with its own event list (onset, pitch, length, loudness):
#        drums  -> kick, snare/clap, hats, cymbals   (each from its own band of the isolated drum stem; a hit that only
#                  leaks into a neighbour band is not counted twice)
#        bass   -> bass notes (pitch-tracked)
#        other  -> pads/chords (held notes), then each synth line (notes clustered by register, length and tone),
#                  and a line's delay echoes as their own element
#        vocals -> vocal notes
#        fx     -> risers into a section, impacts on a section's first beat
#   3. every element's phrases at whatever length they are (a run up to its gap, or the bar period it repeats on), matched by
#      shape (rhythm + intervals) so a phrase that comes back, or comes back moved in pitch, is the same phrase again
#   4. sections from what plays (which elements, how loud each stem is), each with an intensity; the peak is the section with
#      the most going on, and every section's light level is ranked from it (peak = full level, quieter = less)
#   5. the cue sheet: each element owns exactly one effect; each event of it is one cue
import argparse, json, math, os, subprocess, sys
import numpy as np, soundfile as sf, librosa

SR = 22050; HOP = 256; FPS = SR / HOP
NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
def nn(m): m = int(round(m)); return NAMES[m % 12] + str(m // 12 - 1)
def db(x): return 10 * np.log10(np.maximum(x, 1e-12))

# ------------------------------------------------------------------ helpers
def load_mono(path, sr=SR):
    y, s = sf.read(path, dtype='float32', always_2d=True); y = y.mean(1)
    return librosa.resample(y, orig_sr=s, target_sr=sr) if s != sr else y

def pick(env, wait, k=1.4, floor=0.05):
    """peaks of an onset curve: above k x the local mean (0.4 s each side) plus a floor, highest within +-30 ms, at least wait frames apart"""
    n = len(env); W = int(.4 * FPS); w = max(1, int(.03 * FPS)); mx = env.max() if n else 0
    if mx <= 0: return []
    cs = np.concatenate([[0], np.cumsum(env)]); out = []; last = -10 ** 9
    for i in range(1, n - 1):
        a, b = max(0, i - W), min(n, i + W + 1); m = (cs[b] - cs[a]) / (b - a)
        if env[i] < m * k + floor * mx: continue
        if env[max(0, i - w):i + w + 1].max() > env[i]: continue
        if i - last < wait: continue
        out.append(i); last = i
    return out

def band_db(S, f, lo, hi):
    k = (f >= lo) & (f < hi); return db((S[k] ** 2).sum(0))

def flux(e_db):
    d = np.diff(e_db, prepend=e_db[:1]); return np.maximum(0, d)

def refine(y, frames, lo=None, hi=None, sr=SR):
    """re-time each onset to the millisecond: the 1 ms block within +-20 ms where its band's energy rises steepest"""
    if lo or hi:
        from scipy.signal import butter, sosfilt
        if lo and hi: sos = butter(4, [lo, hi], btype='band', fs=sr, output='sos')
        elif lo: sos = butter(4, lo, btype='high', fs=sr, output='sos')
        else: sos = butter(4, hi, btype='low', fs=sr, output='sos')
        y = sosfilt(sos, y)
    bs = int(sr / 1000); nb = len(y) // bs; e = np.log(1e-12 + (y[:nb * bs].reshape(nb, bs) ** 2).sum(1))
    out = []
    for fr in frames:
        c = int(fr * HOP / sr * 1000) + 6; a, b = max(3, c - 20), min(nb - 1, c + 20)
        if b <= a: out.append(fr * HOP / sr); continue
        r = e[a:b] - e[a - 3:b - 3]; out.append((a + int(np.argmax(r)) - 1) / 1000)
    return out

# ------------------------------------------------------------------ 1. stems
def stems_for(audio, stems_dir):
    name = os.path.splitext(os.path.basename(audio))[0]
    d = os.path.join(stems_dir, 'htdemucs', name)
    if not all(os.path.exists(os.path.join(d, k + '.wav')) for k in ('drums', 'bass', 'other', 'vocals')):
        subprocess.run([sys.executable, '-m', 'demucs', '-n', 'htdemucs', '-o', stems_dir, audio], check=True)
    return {k: load_mono(os.path.join(d, k + '.wav')) for k in ('drums', 'bass', 'other', 'vocals')}

# ------------------------------------------------------------------ 2a. drums -> kick, snare, hats, cymbals
def drums(y):
    S = np.abs(librosa.stft(y, n_fft=1024, hop_length=HOP)); f = librosa.fft_frequencies(sr=SR, n_fft=1024)
    lo, mid, hi = band_db(S, f, 30, 150), band_db(S, f, 200, 4000), band_db(S, f, 6000, 11000)
    ref = {k: np.percentile(v, 99) for k, v in (('lo', lo), ('mid', mid), ('hi', hi))}
    live = lambda e, r, fr: e[min(len(e) - 1, fr + 2)] > r - 30
    K = [i for i in pick(flux(lo), int(.09 * FPS), 1.5, .06) if live(lo, ref['lo'], i)]
    Sn = [i for i in pick(flux(mid), int(.09 * FPS), 1.6, .08) if live(mid, ref['mid'], i)]
    H = [i for i in pick(flux(hi), int(.05 * FPS), 1.4, .06) if live(hi, ref['hi'], i)]
    # a kick's click leaks into the mid band and a snare's top into the hats band: a coincident hit only counts when its own
    # band is clearly louder than that leak usually is (measured on this song's lone kicks / lone snares)
    def keep(cands, own, other_hits, own_e):
        near = lambda i: any(abs(i - j) <= 2 for j in other_hits)
        alone = [own_e[min(len(own_e) - 1, j + 2)] for j in other_hits if not any(abs(j - i) <= 2 for i in cands)]
        leak = np.percentile(alone, 90) + 3 if len(alone) >= 8 else -1e9
        return [i for i in cands if not near(i) or own_e[min(len(own_e) - 1, i + 2)] > leak]
    Sn = keep(Sn, 'mid', K, mid); H = keep(H, 'hi', Sn, hi)
    def ev(frames, e, r, lo_hz, hi_hz):
        # a hit rings until its band falls 20 dB under its peak or back within 3 dB of where it was just before the hit,
        # whichever comes first (Lloyd 17:11 "Cymbals are wrong": over busy hats the band never fell 20 dB, so every hat rang
        # 2 s, was filed as a cymbal, and the cymbal line was one block across whole bars). 'rise' is how far it jumped.
        ts = refine(y, frames, lo_hz, hi_hz); out = []
        for fr, t in zip(frames, ts):
            pk = e[min(len(e) - 1, fr + 2)]; j = fr + 2; pre = float(np.median(e[max(0, fr - int(.1 * FPS)):max(1, fr - 1)]))
            while j < len(e) - 1 and e[j] > max(pk - 20, pre + 3) and (j - fr) < FPS * 2: j += 1
            out.append([round(t, 3), round((j - fr) / FPS, 3), -1, round(float(np.clip((pk - (r - 24)) / 24, 0, 1)), 2), round(pk - pre, 1)])
        return out
    kick = ev(K, lo, ref['lo'], None, 150); snare = ev(Sn, mid, ref['mid'], 200, 4000); hat_all = ev(H, hi, ref['hi'], 6000, None)
    # a cymbal is a high hit that jumps at least 9 dB over the band just before it and rings half a second or more; the rest
    # are hats. The jump is dropped once used: events are [onset, length, pitch, strength]
    cym = [h for h in hat_all if h[1] >= .45 and h[4] >= 9]; hats = [h for h in hat_all if not (h[1] >= .45 and h[4] >= 9)]
    if len(cym) < 6: hats, cym = hat_all, []
    hats = [[h[0], min(h[1], .3)] + h[2:4] for h in hats]; cym = [h[:4] for h in cym]; kick = [h[:4] for h in kick]; snare = [h[:4] for h in snare]
    return {'kick': kick, 'snare': snare, 'hat': hats, 'cymbal': cym}

# ------------------------------------------------------------------ 2b. pitched lines (bass, vocals): pyin + segmentation
def mono_notes(y, fmin, fmax, sr=11025, min_len=.05):
    y = librosa.resample(y, orig_sr=SR, target_sr=sr); hop = 128; fps = sr / hop
    # pitch in 60 s pieces: pyin holds every frame's autocorrelation at once, and a 6-minute track asked for 857 MB in one array
    # and was stopped at its 4 GB cap (Strobe, 12-14). Pieces overlap by 2 s and keep only their own middle part
    fl = 2048 if fmin < 60 else 1024; CH = int(60 * fps) * hop; PAD = int(2 * fps) * hop; parts = []
    for a in range(0, len(y), CH):
        lo = max(0, a - PAD); seg = y[lo:a + CH + PAD]
        f, _, _ = librosa.pyin(seg, fmin=fmin, fmax=fmax, sr=sr, frame_length=fl, hop_length=hop, fill_na=np.nan)
        k0 = (a - lo) // hop; parts.append(f[k0:k0 + CH // hop])
    f0 = np.concatenate(parts)
    rms = db(librosa.feature.rms(y=y, frame_length=1024, hop_length=hop)[0] ** 2); n = min(len(f0), len(rms)); f0, rms = f0[:n], rms[:n]
    ref = np.percentile(rms, 99); midi = librosa.hz_to_midi(f0)
    ok = np.isfinite(midi) & (rms > ref - 30)
    on = flux(rms); onp = set(pick(on, int(.06 * fps), 1.8, .1)) if n > 10 else set()
    notes = []; s = None; acc = []
    def close(e):
        nonlocal s, acc
        if s is not None and (e - s) / fps >= min_len and len(acc) >= 3:
            m = float(np.median(acc)); L = float(rms[s:e].max())
            notes.append([round(s / fps, 3), round((e - s) / fps, 3), round(m, 2), round(float(np.clip((L - (ref - 30)) / 30, 0, 1)), 2)])
        s = None; acc = []
    for i in range(n):
        if not ok[i]: close(i); continue
        if s is not None:
            med = np.median(acc[-6:])
            if abs(midi[i] - med) > .7 and i + 2 < n and ok[i + 2] and abs(midi[i + 2] - med) > .7: close(i)
            elif i in onp and len(acc) > 4: close(i)
        if s is None: s = i
        acc.append(midi[i])
    close(n)
    return notes

# ------------------------------------------------------------------ 2c. other stem: polyphonic notes -> pads + synth lines + echoes
def poly_notes(y, per):
    C = np.abs(librosa.cqt(y, sr=SR, hop_length=HOP, fmin=librosa.note_to_hz('C2'), n_bins=72, bins_per_octave=12))
    D = db(C ** 2); n = D.shape[1]; fmax = D.max(0); ref = np.percentile(fmax, 99)
    sal = np.zeros_like(D, dtype=bool)
    for k in range(72):
        x = D[k]; up = D[k + 1] if k < 71 else -1e9; dn = D[k - 1] if k else -1e9
        s = (x > fmax - 24) & (x > ref - 36) & (x >= up) & (x >= dn)
        for h in (12, 19, 24):   # a harmonic of a louder lower note is that note, not a new one
            if k - h >= 0: s &= ~(D[k - h] > x + 1)
        sal[k] = s
    notes = []
    for k in range(72):
        s = sal[k]; x = D[k]; i = 0
        while i < n:
            if not s[i]: i += 1; continue
            j = i
            while j + 1 < n and (s[j + 1] or (j + 2 < n and s[j + 2])):
                j += 1
                if x[j] - x[j - 2] > 6 and j - i > 4: break   # struck again on the same pitch: a new note
            if j - i >= 4:
                L = float(x[i:j + 1].max()); m = i + int(np.argmax(x[i:j + 1]))
                h2 = float(D[k + 12, m] - x[m]) if k + 12 < 72 else -30.; h3 = float(D[k + 19, m] - x[m]) if k + 19 < 72 else -30.
                dec = float((x[m] - x[min(j, m + 8)]) / max(1, min(j, m + 8) - m) * FPS)   # dB per second over its first ~90 ms
                notes.append([i / FPS, (j - i) / FPS, 36 + k, float(np.clip((L - (ref - 36)) / 36, 0, 1)), max(-30, h2), max(-30, h3), min(400, dec)])
            i = j + 1
    notes.sort()
    if notes:   # onsets to the ms from the stem's own rise
        ts = refine(y, [int(nt[0] * FPS) for nt in notes])
        for nt, t in zip(notes, ts): nt[0] = t if abs(t - nt[0]) < .03 else nt[0]
    return notes

def split_other(notes, per, held=None):
    """held notes are the pads; the rest are clustered into synth lines; each line's delay echoes become their own element.
    held: notes of the stem's held part (tools/analyser/split_synth.py). Then the pads are those, and a struck note on a pitch
    the pad holds at that moment is the pad pumping (ducked on the kick), not a line (Dream Dog bars 73-88: four of the six
    struck rows were the pad's own chord tones)"""
    # one note heard twice: the same pitch struck again under 0.12 s later and no louder is the transcriber splitting one note
    notes = sorted(notes); keep = []; last = {}
    for x in notes:
        j = last.get(x[2])
        if j is not None and x[0] - keep[j][0] < .12 and x[3] <= keep[j][3] + .1: keep[j][1] = max(keep[j][1], x[0] + x[1] - keep[j][0]); continue
        last[x[2]] = len(keep); keep.append(list(x))
    notes = keep
    notes = [x for x in notes if x[3] >= .3]   # under 0.3 (about 25 dB down on the stem's loud level) is bleed and reverb, not a note played
    pads = [x for x in notes if x[1] >= 1.5 * per]; rest = [x for x in notes if x[1] < 1.5 * per]
    if held is not None:
        pads = sorted(x for x in held if x[3] >= .3 and x[1] >= .4); byp = {}
        for x in pads: byp.setdefault(x[2], []).append(x)
        rest = [x for x in notes if not any(p[0] - .06 <= x[0] < p[0] + p[1] for p in byp.get(x[2], ()))]
    out = {}
    if len(pads) >= 8:   # chords: pad notes starting together are one chord event
        ch = []
        for x in pads:
            if ch and x[0] - ch[-1][0] < .08: ch[-1][4].append(x[2]); ch[-1][1] = max(ch[-1][1], x[1]); ch[-1][3] = max(ch[-1][3], x[3])
            else: ch.append([x[0], x[1], x[2], x[3], [x[2]]])
        out['pad'] = [[round(c[0], 3), round(c[1], 3), int(min(c[4])), round(c[3], 2)] for c in ch]
    if len(rest) < 12: return out
    # the lines: at every onset the top note is the lead line, the notes sounding under it are the harmony line (the skyline
    # rule of melody extraction). Grouping by note length (first try) cut one Infohazard riff into three lines, and grouping by
    # tone (second try) into two, so one sound fired two effects; a monophonic riff stays whole under this rule.
    rest.sort(); lead, harm = [], []; i = 0
    while i < len(rest):
        j = i
        while j + 1 < len(rest) and rest[j + 1][0] - rest[i][0] < .03: j += 1
        # the line the ear follows is the loudest note at that moment (a quieter higher note does not take it: Dream Dog's
        # B3 at 70.09 s lost to a faint F4 above it under a plain top-note rule), the highest of the near-loudest
        grp = rest[i:j + 1]; top = max(x[3] for x in grp); grp = sorted(grp, key=lambda x: (x[3] < top - .12, -x[2]))
        lead.append(grp[0]); harm.extend(grp[1:]); i = j + 1
    groups = {0: lead}
    if len(harm) >= .15 * len(rest): groups[1] = sorted(harm)
    order = [0, 1] if 1 in groups else [0]
    for i, g in enumerate(order):
        L = groups[g]
        if len(L) < 12: continue
        name = 'synth-' + 'ABCD'[i]; L.sort()
        # delay echoes: the same pitch again after one fixed lag, quieter. Found as the lag most notes have such a copy at.
        lags = np.arange(.15, 1.0, .005); best_l, best_c = 0, 0   # a repeat closer than 0.15 s is the riff itself, not a delay
        ts = np.array([x[0] for x in L]); ps = np.array([x[2] for x in L])
        for lg in lags:
            j = np.searchsorted(ts, ts + lg - .05); c = 0
            for a, b in enumerate(j):
                while b < len(ts) and ts[b] <= ts[a] + lg + .05:
                    if ps[b] == ps[a] and L[b][3] < L[a][3] - .03: c += 1; break
                    b += 1
            if c > best_c: best_c, best_l = c, lg
        echo = set()
        if best_c >= max(8, .06 * len(L)) and best_l > .12:
            for a in range(len(L)):   # an echo's own echo counts too (the delay feeds back)
                for b in range(a + 1, len(L)):
                    if L[b][0] > L[a][0] + best_l + .05: break
                    if abs(L[b][0] - L[a][0] - best_l) <= .05 and L[b][2] == L[a][2] and L[b][3] < L[a][3] - .03: echo.add(b); break
        out[name] = [[round(x[0], 3), round(x[1], 3), int(x[2]), round(x[3], 2)] for k, x in enumerate(L) if k not in echo]
        if len(echo) >= 8: out[name + '-echo'] = [[round(x[0], 3), round(x[1], 3), int(x[2]), round(x[3], 2)] for k, x in enumerate(L) if k in echo]
        out[name + '#delay'] = round(best_l, 3) if len(echo) >= 8 else 0
    return out

# ------------------------------------------------------------------ beat grid
def grid(y_mix, y_drums):
    src = y_drums if np.abs(y_drums).max() > .02 else y_mix
    oe = librosa.onset.onset_strength(y=src, sr=SR, hop_length=HOP)
    bpm, bt = librosa.beat.beat_track(onset_envelope=oe, sr=SR, hop_length=HOP, start_bpm=125, tightness=200)
    beats = librosa.frames_to_time(bt, sr=SR, hop_length=HOP)
    bpm = float(np.atleast_1d(bpm)[0]); per = 60 / bpm if bpm > 0 else .5
    # the tempo to 0.01 BPM: a comb over the whole song's onset curve, +-3 BPM round the tracker's guess. The tracker alone was
    # 0.7 % slow on Dream Dog (148.9 against 149.9), so the bar grid drifted a beat every 35 bars and the motif's eight plays,
    # 8 bars apart, fell on different steps of the bar and never matched
    oe = oe / (oe.max() + 1e-9); n = len(oe); t = np.arange(n)
    def comb(b, ph): q = ph + np.arange(0, n, 60 * FPS / b); q = q[q < n - 1]; i = q.astype(int); f = q - i; return float((oe[i] * (1 - f) + oe[i + 1] * f).mean())
    best = (-1, bpm, 0)
    for b in np.arange(bpm - 3, bpm + 3, .02):
        P = 60 * FPS / b
        for ph in np.arange(0, P, P / 24): c = comb(b, ph); best = max(best, (c, b, ph))
    _, bpm, ph = best
    for b in np.arange(bpm - .03, bpm + .03, .002):
        P = 60 * FPS / b
        for p2 in np.arange(ph - P / 24, ph + P / 24, P / 96): c = comb(b, p2); best = max(best, (c, b, p2))
    _, bpm, ph = best; per = 60 / bpm; t0 = ph / FPS
    while t0 - per >= 0: t0 -= per
    beats = np.arange(t0, n / FPS, per)
    return bpm, per, beats

# ------------------------------------------------------------------ 3. phrases at their real lengths
def phrases(ev, per, bars, pitched):
    """An element's phrases at their real lengths. The element's notes are cut into windows of P bars on the bar grid; P (1, 2,
    4 or 8) is the period the line repeats on (the smallest P at which window k matches window k+P as well as any longer one
    does, so a call-and-answer 2-bar phrase is not split into two halves, and a 1-bar riff is not doubled). Windows are matched
    by their notes (16th step inside the window, and pitch; a window moved in pitch matches as a variation), stray notes
    allowed. A phrase type's notes are the ones heard in most of its plays (the consensus), so its length is what the line
    really plays: 3, 7, 16 notes, whatever it is. Each play is one occurrence, with its time and its transposition.
    Returns [{id, n, notes, rhythm, times, shift, bars, members}], members = per play the event index of each phrase note or -1."""
    if len(ev) < 4 or len(bars) < 4: return []
    step = per / 4
    a16 = [int(round((e[0] - bars[0]) / step)) for e in ev]
    pc = [int(round(e[2])) if pitched else 0 for e in ev]
    # runs: the line's notes up to a pause (a beat, or twice its usual spacing); a phrase starts where its first note is, so a
    # pickup before the bar line stays with its phrase (Dream Dog's motif starts on the bar's 13th step)
    ioi = np.diff([e[0] for e in ev]); gap = max(per, 2.2 * float(np.median(ioi))) if len(ioi) else per
    runs = [[0]]
    for i in range(1, len(ev)):
        if ev[i][0] - ev[i - 1][0] > gap: runs.append([i])
        else: runs[-1].append(i)
    def windows(P, off):
        # a run longer than two bars is a line that keeps going: it is cut on a P-bar grid (off = which bar the grid starts on)
        W, k = {}, 0
        for r in runs:
            if a16[r[-1]] - a16[r[0]] <= 32: chunks = [(a16[r[0]], r)]
            else:
                ch = {}
                for i in r: ch.setdefault((a16[i] - off * 16) // (16 * P), []).append(i)
                chunks = [(c * 16 * P + off * 16, ii) for c, ii in sorted(ch.items())]
            for s0, ii in chunks:
                if len(ii) >= 2: W[k] = [(a16[i] - s0, pc[i], i) for i in ii]; k += 1
        return W
    def sim(A, B, shift=0):
        sb = {}
        for p, m, _ in B: sb.setdefault((p, m + shift), 0); sb[(p, m + shift)] += 1
        hit = 0
        for p, m, _ in A:
            for dp in (0, -1, 1):
                if sb.get((p + dp, m), 0) > 0: sb[(p + dp, m)] -= 1; hit += 1; break
        return 2 * hit / (len(A) + len(B))
    def best_sim(A, B):
        s0 = sim(A, B)
        if not pitched or s0 >= .6: return s0, 0
        ma = sorted(m for _, m, _ in A)[len(A) // 2]; mb = sorted(m for _, m, _ in B)[len(B) // 2]
        best = (s0, 0)
        for d in range(ma - mb - 2, ma - mb + 3):
            if d and -12 <= d <= 12: s = sim(A, B, d); best = max(best, (s, d))
        return best
    def cluster(W):
        lead, lab = [], {}
        for k in sorted(W):
            got = None
            for c, (lk, _) in enumerate(lead):
                s, d = best_sim(W[k], W[lk])
                if s >= .6: got = (c, d); break
            if got is None: lead.append((k, 0)); got = (len(lead) - 1, 0)
            lab[k] = got
        return lab
    # the period: windows of 1 bar, labelled; the period is where the labels repeat
    best = None
    for P in (1, 2, 4, 8):
        for off in range(P):
            W = windows(P, off)
            if len(W) < 3: continue
            lab = cluster(W); cnt = {}
            for k, (c, _) in lab.items(): cnt[c] = cnt.get(c, 0) + 1
            cover = sum(1 for k, (c, _) in lab.items() if cnt[c] >= 2) / len(W)
            notes_cov = sum(len(W[k]) for k, (c, _) in lab.items() if cnt[c] >= 2) / max(1, sum(len(w) for w in W.values()))
            score = notes_cov
            if best is None or score > best[0] + .08: best = (score, P, off, W, lab)
    if best is None: return []
    _, P, off, W, lab = best
    groups = {}
    for k, (c, d) in lab.items(): groups.setdefault(c, []).append((k, d))
    res = []
    for c, mem in sorted(groups.items(), key=lambda g: -len(g[1])):
        lk = mem[0][0]; L = W[lk]
        # consensus: each note of the first play counted over every play (allowing the play's transposition); kept if heard in
        # at least 60 % of plays (a phrase heard once keeps all its notes)
        keep = []
        for p, m, _ in sorted(L):
            n_here = sum(1 for k, d in mem if any(abs(p2 - p) <= 1 and m2 - d == m for p2, m2, _ in W[k]))
            if n_here >= max(1, .6 * len(mem)): keep.append((p, m))
        if len(keep) < 2: keep = [(p, m) for p, m, _ in sorted(L)]
        pid = len(res); members = []; times = []; shifts = []
        for k, d in mem:
            used = set(); row = []
            for p, m in keep:
                j = next((i for p2, m2, i in W[k] if abs(p2 - p) <= 1 and m2 - d == m and i not in used), -1)
                if j >= 0: used.add(j)
                row.append(j)
            members.append(row); first = next((ev[j][0] for j in row if j >= 0), ev[W[k][0][2]][0]); times.append(round(first, 3)); shifts.append(d)
        res.append({'id': pid, 'n': len(keep), 'notes': [nn(m) if pitched else 'x' for _, m in keep], 'rhythm': [p for p, _ in keep],
                    'times': times, 'shift': shifts, 'bars': P, 'members': members})
    return res

# ------------------------------------------------------------------ 4. sections and the peak
def sections(stems, els, per, bars, dur):
    NB = len(bars); edges = list(bars) + [dur]
    hop = 2048; lev = {}
    for k, y in stems.items():
        r = librosa.feature.rms(y=y, frame_length=4096, hop_length=hop)[0]; ref = np.percentile(r, 98) + 1e-9
        t = np.arange(len(r)) * hop / SR
        lev[k] = np.array([float(np.clip(1 + db((r[(t >= edges[i]) & (t < edges[i + 1])].mean() / ref) ** 2 + 1e-12) / 40, 0, 1)) if ((t >= edges[i]) & (t < edges[i + 1])).any() else 0 for i in range(NB)])
    cnt = {k: np.histogram([e[0] for e in v], bins=edges)[0] if v else np.zeros(NB) for k, v in els.items()}
    act = np.array([sum(1 for k in cnt if cnt[k][i] > 0) for i in range(NB)])
    feat = np.stack([lev[k] for k in ('drums', 'bass', 'other', 'vocals')] + [np.minimum(1, cnt[k] / 8) for k in ('kick', 'snare', 'hat') if k in cnt], 1)
    # boundaries: where the next 4 bars differ from the last 4, at least 4 bars apart
    nov = np.zeros(NB)
    for i in range(2, NB - 1): nov[i] = np.linalg.norm(feat[max(0, i - 4):i].mean(0) - feat[i:i + 4].mean(0))
    th = nov[nov > 0].mean() + .5 * nov[nov > 0].std() if (nov > 0).any() else 1
    cut = [0]
    for i in range(2, NB - 1):
        if nov[i] >= th and nov[i] == nov[max(0, i - 3):i + 4].max() and i - cut[-1] >= 4 and NB - i >= 2: cut.append(i)
    cut.append(NB)
    secs = []
    for a, b in zip(cut[:-1], cut[1:]):
        L = {k: float(lev[k][a:b].mean()) for k in lev}
        dens = float(sum(cnt[k][a:b].sum() for k in cnt) / max(1e-3, edges[b] - edges[a]))
        secs.append({'t0': round(float(edges[a]), 3), 't1': round(float(edges[b]), 3), 'a': a, 'b': b, 'stems': {k: round(v, 2) for k, v in L.items()},
                     'active': int(round(act[a:b].mean())), 'density': round(dens, 2)})
    dmax = max(s['density'] for s in secs) or 1; amax = max(s['active'] for s in secs) or 1
    for s in secs:   # intensity: how loud each part is, how many sounds play, how busy they are
        L = s['stems']; s['intensity'] = round(.32 * L['drums'] + .26 * L['bass'] + .2 * L['other'] + .1 * L['vocals'] + .07 * s['active'] / amax + .05 * s['density'] / dmax, 3)
    I = np.array([s['intensity'] for s in secs]); lo, hi = I.min(), I.max(); pk = int(np.argmax(I))
    for i, s in enumerate(secs):
        x = (s['intensity'] - lo) / (hi - lo + 1e-9)
        s['level'] = round(float(.22 + .63 * x ** 1.3), 3)
        s['peak'] = bool(s['intensity'] >= lo + .94 * (hi - lo))   # every section within 6 % of the top is the peak (Infohazard 2:15 and 3:07)
        if s['peak']: s['level'] = 1.0
    first_hi = next(i for i, s in enumerate(secs) if s['intensity'] >= lo + .7 * (hi - lo))
    last_hi = max(i for i, s in enumerate(secs) if s['intensity'] >= lo + .7 * (hi - lo))
    for i, s in enumerate(secs):
        x = (s['intensity'] - lo) / (hi - lo + 1e-9); p = secs[i - 1] if i else None
        s['role'] = ('peak' if s['peak'] else 'intro' if i < first_hi and x < .7 else 'outro' if i > last_hi and x < .7
                     else 'drop' if p and x >= .7 and s['intensity'] - p['intensity'] > .12 * (hi - lo) else 'groove' if x >= .55 else 'breakdown')
    return secs

# ------------------------------------------------------------------ 2d. fx: risers and impacts
def fx_events(stems, secs, per):
    y = stems['other'] + stems['drums']; S = np.abs(librosa.stft(y, n_fft=1024, hop_length=HOP)); f = librosa.fft_frequencies(sr=SR, n_fft=1024)
    hi = band_db(S, f, 3000, 11000); flat = librosa.feature.spectral_flatness(S=S)[0]
    risers, impacts = [], []
    for i in range(1, len(secs)):
        s, p = secs[i], secs[i - 1]
        if s['intensity'] <= p['intensity']: continue
        t1 = s['t0']; t0 = max(p['t0'], t1 - 16 * per); a, b = int(t0 * FPS), int(t1 * FPS)
        if b - a < FPS * 2: continue
        seg = hi[a:b]; x = np.arange(len(seg)); sl, ic = np.polyfit(x, seg, 1); r2 = np.corrcoef(x, seg)[0, 1] ** 2
        if sl * FPS * 4 * per > 1.0 and r2 > .4 and flat[a:b].mean() > np.median(flat) * .8:
            # where the climb starts: the last point the high band was at its low
            st = a + int(np.argmin(seg[:max(1, len(seg) // 2)])); risers.append([round(st / FPS, 3), round(t1 - st / FPS, 3), -1, round(min(1, r2), 2)])
        fr = int(t1 * FPS); pre = hi[max(0, fr - 8):fr].mean(); post = hi[fr:fr + 6].max() if fr + 6 < len(hi) else pre
        if post - pre > 8: impacts.append([round(t1, 3), round(2 * per, 3), -1, round(min(1, (post - pre) / 20), 2)])
    return risers, impacts

# ------------------------------------------------------------------ 5. effects: one per element, never shared
EFFECT_OF = {'kick': 'kick-frame', 'snare': 'snare-close', 'hat': 'hat-lane', 'cymbal': 'cymbal-edge', 'bass': 'bass-bar', 'pad': 'chord-bed',
             'vocal': 'voice-ribbon', 'riser': 'riser-fill', 'impact': 'impact-flash'}
def effect_of(el):
    if el in EFFECT_OF: return EFFECT_OF[el]
    if el.endswith('-echo'): return 'echo-' + el.split('-')[1].lower()
    if el.startswith('synth-'): return 'stars-' + el.split('-')[1].lower()
    raise ValueError(el)
WHAT = {'kick-frame': 'a frame of light thrown out from the section\'s origin', 'snare-close': 'two lines closing in from the long walls',
        'hat-lane': 'a short streak in the lane of its 16th step', 'cymbal-edge': 'the room edge glows and fades with the cymbal',
        'bass-bar': 'a bar across the room, its place set by the bass note\'s pitch, held for the note', 'chord-bed': 'the background colour, set by the chord, changes only on a chord',
        'voice-ribbon': 'a ribbon down the room that bends with the voice\'s pitch', 'riser-fill': 'light fills in from both ends as the riser climbs',
        'impact-flash': 'a white flash from the centre on the section\'s first beat'}
def what(eff):
    if eff.startswith('stars-'): return 'a star per note in this line\'s own lane, placed by pitch, joined through the phrase'
    if eff.startswith('echo-'): return 'a smaller, colder copy of the note it echoes, in the same place'
    return WHAT[eff]

CACHE_V = 2

def fingerprint(y_mix, sr=SR):
    """what the page computes from the decoded song to find its cue sheet, and to line up to the ms: 1 s loudness over the
    first 60 s, and 10 ms loudness over the first 30 s"""
    # frame i spans samples round(i * win * sr) .. round((i + 1) * win * sr), exactly as mus/cues.js envOf does: a whole-sample
    # frame (220 at 22.05 kHz = 9.977 ms) drifted 68 ms against the page's 10 ms frames over the 30 s window (review 12-14)
    def env(win, secs):
        k = min(int(len(y_mix) / (win * sr)), int(round(secs / win))); b = np.round(np.arange(k + 1) * win * sr).astype(int)
        c = np.concatenate([[0], np.cumsum(y_mix.astype(np.float64) ** 2)])
        return db((c[b[1:]] - c[b[:-1]]) / np.diff(b))
    e1 = env(1, 60); e100 = env(.01, 30)
    q = lambda e: [int(v) for v in np.clip(np.round(e - e.max() + 99), 0, 99)]
    return {'env1': q(e1), 'env100': q(e100)}

def analyse(audio, out_dir, stems_dir, sid, title, report_dir):
    st = stems_for(audio, stems_dir)
    n = min(len(v) for v in st.values()); st = {k: v[:n] for k, v in st.items()}; mix = sum(st.values()); dur = n / SR
    y_full = load_mono(audio);
    # the slow part (drum and bass tracking) is kept beside the stems; it is stale when any stem or note file is newer, or when
    # CACHE_V changes (bump it when drums() / mono_notes() / poly_notes() change)
    import pickle, glob; cache = os.path.join(stems_dir, '%s.events.v%d.pkl' % (sid, CACHE_V))
    nd = os.path.join(stems_dir, 'htdemucs', os.path.splitext(os.path.basename(audio))[0])
    newest = max([os.path.getmtime(f) for f in glob.glob(os.path.join(nd, '*'))] + [0])
    if os.path.exists(cache) and os.path.getmtime(cache) > newest and not os.environ.get('ANALYSER_FRESH'):
        _, _, _, els, other_notes = pickle.load(open(cache, 'rb')); bpm, per, beats = grid(mix, st['drums'])   # the grid is cheap: always fresh
    else:
        bpm, per, beats = grid(mix, st['drums'])
        # the slow trackers run only where Basic Pitch's notes are not on disk (it misses sub bass, so the bass is always pitch-tracked)
        nd = os.path.join(stems_dir, 'htdemucs', os.path.splitext(os.path.basename(audio))[0])
        has = lambda k: os.path.exists(os.path.join(nd, k + '.notes.json'))
        els = drums(st['drums']); els['bass'] = mono_notes(st['bass'], 30, 400); els['vocal'] = [] if has('vocals') else mono_notes(st['vocals'], 80, 1000)
        other_notes = [] if has('other') else poly_notes(st['other'], per); pickle.dump((bpm, per, beats, els, other_notes), open(cache, 'wb'))
    els = {k: [list(x) for x in v] for k, v in els.items()}
    # downbeat: the beat of 4 where most kicks land
    kt = np.array([k[0] for k in els['kick']]) if els['kick'] else np.array([])
    best = max(range(4), key=lambda o: sum(np.min(np.abs(kt - b)) < .05 for b in beats[o::4]) if len(kt) else 0)
    bars = np.array(beats[best::4]);
    while len(bars) and bars[0] - 4 * per > -per / 2: bars = np.concatenate([[max(0, bars[0] - 4 * per)], bars])
    # Basic Pitch's notes for the pitched stems when they are on disk (tools/analyser/transcribe.py): far cleaner than the
    # fallback trackers above (Dream Dog's synth stem: 1,376 notes against 3,600 with stray bleed)
    sd = os.path.join(stems_dir, 'htdemucs', os.path.splitext(os.path.basename(audio))[0])
    # ANALYSER_NOTES: read the notes (tools/analyser/transcribe_cqt.py) from <dir>/<song name>/ instead of beside the stems
    if os.environ.get('ANALYSER_NOTES'): sd = os.path.join(os.environ['ANALYSER_NOTES'], os.path.splitext(os.path.basename(audio))[0])
    def bp(stem, audio=None):
        f = os.path.join(sd, stem + '.notes.json')
        if not os.path.exists(f): return None
        L = json.load(open(f)); 
        if not L: return []
        ref = float(np.percentile([x[3] for x in L], 95)) or 1
        L = [[x[0], x[1], x[2], round(min(1, x[3] / ref), 3)] for x in L]
        ts = refine(st[audio or stem], [int(x[0] * FPS) for x in L])   # onsets to the ms from the stem's own rise
        for x, t in zip(L, ts):
            if abs(t - x[0]) < .025: x[0] = round(t, 3)
        return sorted(L)
    src = {}
    for stem, key in (('bass', 'bass'), ('vocals', 'vocal')):
        L = bp(stem)
        if L is not None and len(L) >= 20:
            # a stem is one voice: where Basic Pitch hears two notes at once, the louder is the line
            mono = []
            for x in L:
                if mono and x[0] - mono[-1][0] < .03:
                    if x[3] > mono[-1][3]: mono[-1] = x
                else: mono.append(x)
            els[key] = [x for x in mono if x[3] >= .25]; src[key] = 'basic-pitch'
    on = bp('other')
    if on is not None: other_notes = on; src['other'] = 'basic-pitch'
    pn, kn = bp('pad', 'other'), bp('pluck', 'other')   # the synth stem split held/struck (tools/analyser/split_synth.py)
    if pn and kn: oth = split_other([list(x) for x in kn], per, held=[list(x) for x in pn]); src['other'] = 'held/struck split'
    else: oth = split_other([list(x) for x in other_notes], per)
    delays = {k.split('#')[0]: v for k, v in oth.items() if '#' in k}
    for k, v in oth.items():
        if '#' not in k: els[k] = v
    els = {k: v for k, v in els.items() if len(v) >= 6}
    secs = sections(st, els, per, bars, dur)
    ris, imp = fx_events(st, secs, per)
    if ris: els['riser'] = ris
    if imp: els['impact'] = imp
    # phrases per element
    ph = {}
    for k, v in els.items():
        ph[k] = phrases(v, per, bars, pitched=v[0][2] >= 0)
        for p in ph[k]:
            for o, r in enumerate(p['members']):
                for j, i in enumerate(r):
                    if i >= 0: v[i] = v[i][:4] + [p['id'], j, o]
    for k, v in els.items():
        for i in range(len(v)):
            if len(v[i]) == 4: v[i] = v[i] + [-1, 0, 0]
    sheet = {'v': 1, 'id': sid, 'title': title, 'dur': round(dur, 3), 'bpm': round(bpm, 3), 'per': round(per, 5),
             'bars': [round(float(b), 3) for b in bars], 'sections': [{k: s[k] for k in ('t0', 't1', 'role', 'level', 'peak', 'intensity', 'stems', 'active')} for s in secs],
             'elements': [{'id': k, 'effect': effect_of(k), 'delay': delays.get(k.replace('-echo', ''), 0), 'events': v,
                           'phrases': [{q: p[q] for q in ('id', 'n', 'notes', 'rhythm', 'times', 'shift', 'bars')} for p in ph[k]]} for k, v in els.items()],
             'fp': fingerprint(y_full), 'notes_from': src}
    owners = {}
    for e in sheet['elements']:
        assert e['effect'] not in owners, 'effect shared: ' + e['effect']; owners[e['effect']] = e['id']
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, sid + '.json'), 'w') as f: json.dump(sheet, f, separators=(',', ':'), default=float)
    idx_p = os.path.join(out_dir, 'index.json'); idx = json.load(open(idx_p)) if os.path.exists(idx_p) else []
    idx = [x for x in idx if x['id'] != sid] + [{'id': sid, 'title': title, 'dur': sheet['dur'], 'env1': sheet['fp']['env1']}]
    with open(idx_p, 'w') as f: json.dump(sorted(idx, key=lambda x: x['id']), f, separators=(',', ':'), default=float)
    if report_dir: write_report(sheet, ph, os.path.join(report_dir, sid + '-cues.md'))
    return sheet

def mmss(t): return '%d:%06.3f' % (int(t // 60), t % 60)
def write_report(sh, ph, path):
    os.makedirs(os.path.dirname(path), exist_ok=True); L = []
    L.append('# Cue sheet: %s (%s)\n' % (sh['title'], sh['id']))
    L.append('%.1f BPM, %s long. Every element owns one effect; every event of it is one cue.\n' % (sh['bpm'], mmss(sh['dur'])))
    L.append('## Sections (level = how much light; the peak is full)\n')
    L.append('| from | to | role | level | intensity | drums | bass | synths | vocals | sounds playing |\n|---|---|---|---|---|---|---|---|---|---|')
    for s in sh['sections']:
        L.append('| %s | %s | %s | %.2f | %.3f | %.2f | %.2f | %.2f | %.2f | %d |' % (mmss(s['t0']), mmss(s['t1']), s['role'] + (' (PEAK)' if s['peak'] else ''), s['level'], s['intensity'], s['stems']['drums'], s['stems']['bass'], s['stems']['other'], s['stems']['vocals'], s['active']))
    L.append('\n## Elements: each sound, its one effect, its phrases at their real lengths\n')
    L.append('| element | effect (owner of it alone) | events | phrase types | longest phrase (notes) |\n|---|---|---|---|---|')
    for e in sh['elements']:
        L.append('| %s | %s: %s | %d | %d | %d |' % (e['id'], e['effect'], what(e['effect']), len(e['events']), len(e['phrases']), max([p['n'] for p in e['phrases']] or [0])))
    L.append('\n## Phrase table (each phrase type: its length, its notes, every time it plays)\n')
    for e in sh['elements']:
        P = sorted(e['phrases'], key=lambda p: -len(p['times']))[:12]
        if not P: continue
        L.append('### %s%s' % (e['id'], ' (delay %.3f s)' % e['delay'] if e.get('delay') else ''))
        L.append('| phrase | notes | shape | bars | plays (moved in pitch) | at |\n|---|---|---|---|---|---|')
        for p in P:
            at = ', '.join(mmss(t) for t in p['times'][:10]) + (' ... (%d more)' % (len(p['times']) - 10) if len(p['times']) > 10 else '')
            L.append('| P%d | %d | %s | %d | %d (%d) | %s |' % (p['id'], p['n'], ' '.join(p['notes'][:24]) + (' ...' if p['n'] > 24 else ''), p['bars'], len(p['times']), sum(1 for d in p['shift'] if d), at))
        L.append('')
    L.append('\n## Every cue (time, element, effect, what it plays, why)\n')
    L.append('```')
    allc = []
    for e in sh['elements']:
        for v in e['events']: allc.append((v[0], e['id'], e['effect'], v))
    allc.sort()
    for t, el, eff, v in allc:
        sec = next((s for s in sh['sections'] if s['t0'] <= t < s['t1']), sh['sections'][-1])
        note = nn(v[2]) if v[2] >= 0 else '-'
        why = '%s plays%s' % (el, (' note %s, note %d of phrase P%d' % (note, v[5] + 1, v[4])) if v[4] >= 0 and v[2] >= 0 else (' hit %d of phrase P%d' % (v[5] + 1, v[4]) if v[4] >= 0 else ''))
        L.append('%s  %-14s %-14s len %.3f loud %.2f  [%s %.2f]  why: %s' % (mmss(t), el, eff, v[1], v[3], sec['role'], sec['level'], why))
    L.append('```')
    open(path, 'w', encoding='utf-8').write('\n'.join(L))

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('audio'); ap.add_argument('--id', required=True); ap.add_argument('--title', default='')
    ap.add_argument('--stems', required=True); ap.add_argument('--out', required=True); ap.add_argument('--report', default='')
    a = ap.parse_args()
    sh = analyse(a.audio, a.out, a.stems, a.id, a.title or a.id, a.report)
    pk = [s for s in sh['sections'] if s['peak']]
    print('%s: %.1f BPM, %d sections, peak %s, elements %s' % (a.id, sh['bpm'], len(sh['sections']), ', '.join('%s-%s' % (mmss(s['t0']), mmss(s['t1'])) for s in pk),
          ' '.join('%s:%d' % (e['id'], len(e['events'])) for e in sh['elements'])))

"""Section ranking: light level, the peak and each section's role, from the sections' intensities alone.

Used by analyse.py when it writes a sheet, and by rerank.py to re-rank a written sheet without re-running the stems.

The peak line: every section within 8 % of the top section is the peak. It was 6 %, and a re-analysis moves a section's
intensity by 2-3 % of the range (14 Dec: Infohazard 3:07 94.5 -> 93.7 %, Track 2's 3:43 drop 96.4 -> 93.9 %, Track 6 0:08
98.3 -> 95.8 %), so peaks Lloyd had named (Infohazard 2:15 and 3:07) fell off a line that sat inside the noise.
"""
PEAK_WITHIN = .08


def rank_sections(secs):
    I = [s['intensity'] for s in secs]; lo, hi = min(I), max(I); span = hi - lo + 1e-9
    for s in secs:
        x = (s['intensity'] - lo) / span
        s['level'] = round(float(.22 + .63 * x ** 1.3), 3)
        s['peak'] = bool(s['intensity'] >= lo + (1 - PEAK_WITHIN) * (hi - lo) - 1e-9)
        if s['peak']: s['level'] = 1.0
    first_hi = next(i for i, s in enumerate(secs) if s['intensity'] >= lo + .7 * (hi - lo))
    last_hi = max(i for i, s in enumerate(secs) if s['intensity'] >= lo + .7 * (hi - lo))
    for i, s in enumerate(secs):
        x = (s['intensity'] - lo) / span; p = secs[i - 1] if i else None
        s['role'] = ('peak' if s['peak'] else 'intro' if i < first_hi and x < .7 else 'outro' if i > last_hi and x < .7
                     else 'drop' if p and x >= .7 and s['intensity'] - p['intensity'] > .12 * (hi - lo) else 'groove' if x >= .55 else 'breakdown')
    return secs

"""Re-rank a written cue sheet's sections (level, peak, role) from their stored intensities, without re-running the stems.
usage: python tools/analyser/rerank.py [id ...]   (no ids: every sheet in mus/cues/index.json); then node tools/analyser/compose.mjs
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from rank import rank_sections
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
ids = sys.argv[1:] or [x['id'] for x in json.load(open(os.path.join(ROOT, 'mus', 'cues', 'index.json')))]
for i in ids:
    p = os.path.join(ROOT, 'mus', 'cues', i + '.json'); sh = json.load(open(p))
    was = [s['peak'] for s in sh['sections']]; rank_sections(sh['sections'])
    ch = ['%s %s' % (s['t0'], 'peak' if s['peak'] else 'not peak') for s, w in zip(sh['sections'], was) if s['peak'] != w]
    with open(p, 'w') as f: json.dump(sh, f, separators=(',', ':'))
    print('%s: %s' % (i, ', '.join(ch) if ch else 'no change'))

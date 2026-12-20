"""scene_sweep.py: fill master.blend with every car, finish, decor piece and light style the garage page offers, so a sent scene finds its pieces ready made.
usage: python -u scene_sweep.py <a sent scene.jpg to start from> <work dir> [only these numbers, such as 3,7]      each step goes through hwq by itself
One set-up a car, the other choices dealt out over them, so every choice is met at least once. Done set-ups are remembered beside the master (swept.json): run again after the page gains a piece with a changed list, or to carry on after a stop.
Resource cost: one browser or one Blender at a time, both under hwq, ended before the next starts; about 2 minutes a set-up. Failure modes: a set-up that fails is named and the rest go on; exit 1 at the end with the names."""
import json, os, re, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); import scene_file
from scene_render import BLENDER, HOME

def options(html):
    """what the page offers, read from the page itself, so a new car or piece is swept without touching this file"""
    vals = lambda a, k: sorted(set(re.findall(r'data-k="%s" data-v="([^"]+)"' % k, html))) if a == 'k' else sorted(set(re.findall(r'data-%s="([^"]+)"' % k, html)))
    lib = html[html.index('const LIB=['):html.index('const libCache')]
    return {'car': re.findall(r"^  \{name:'([^']+)'", lib, re.M), 'wall': vals('k', 'wall'), 'floor': vals('k', 'floor'), 'ceil': vals('k', 'ceil'), 'style': [s for s in vals('k', 'style') if s != 'custom'], 'feat': vals('d', 'feat'), 'gdoor': vals('d', 'gdoor'), 'dec': vals('d', 'dec')}

def setups(o, base):
    out = []
    for i in range(max(map(len, o.values()))):
        at = lambda k: o[k][i % len(o[k])]; d = {k: v for k, v in base.items() if k not in ('moment', 'panel', 'custom')}
        d.update(learn=1, moment={}, panel={}, car=at('car'), carCol=0, custom=None, haze=0, mode='orbit'); d['state'] = dict(base['state'], wall=at('wall'), floor=at('floor'), ceil=at('ceil'), style=at('style'), diff='white' if i % 2 else 'black')
        d['dec'] = dict(base['dec'], **{k: True for k in o['dec']}, print='print%d' % (1 + i % 2), feat=at('feat'), glight=bool(i % 2), door=at('gdoor')); out.append(d)
    return out

def main(jpg, work, only=''):
    html = open(os.path.join(HERE, '..', '..', 'index.html'), encoding='utf-8').read(); L = setups(options(html), scene_file.read(jpg)); kept = os.path.join(HOME, 'swept.json'); done = json.load(open(kept)) if os.path.exists(kept) else {}; bad = []
    hwq = [sys.executable, os.path.expanduser('~/.claude/scripts/hwq.py'), 'run']
    for i, d in enumerate(L):
        if only and str(i) not in only.split(','): continue
        k = scene_file.key(d, code=False); say = '%s, %s wall, %s floor, %s ceiling, %s lights, %s feature wall' % (d['car'], d['state']['wall'], d['state']['floor'], d['state']['ceil'], d['state']['style'], d['dec']['feat'])
        if k in done: print('SWEEP %d/%d kept already: %s' % (i + 1, len(L), say), flush=True); continue
        w = os.path.join(work, 'sweep%d' % i); os.makedirs(w, exist_ok=True); js = os.path.join(w, 'set-up.json'); json.dump(d, open(js, 'w')); log = open(os.path.join(w, 'log.txt'), 'w')
        rc = subprocess.run(hwq + ['--gb', '5', '--label', 'garage master page %d' % i, '--', sys.executable, '-u', os.path.join(HERE, 'scene_export.py'), os.path.join(HERE, '..', '..'), js, w], stdout=log, stderr=log).returncode
        if not rc: rc = subprocess.run(hwq + ['--gb', '4', '--label', 'garage master learn %d' % i, '--', BLENDER, '-b', '--python-exit-code', '1', '-P', os.path.join(HERE, 'scene_learn.py'), '--', w], stdout=log, stderr=log).returncode
        log.close(); says = [l.strip() for l in open(os.path.join(w, 'log.txt'), encoding='utf-8', errors='replace') if re.match(r'MASTER:|SCENE: .*(skipped|not written)|.*Error', l)]
        print('SWEEP %d/%d %s: %s\n   %s' % (i + 1, len(L), 'FAILED' if rc else 'ok', say, '\n   '.join(s[:260] for s in says[-4:])), flush=True)
        if rc: bad.append(i); continue
        done[k] = say; json.dump(done, open(kept, 'w'), indent=1)
        for f in ('scene.glb', 'page.png', 'scene.json'): os.path.exists(os.path.join(w, f)) and os.remove(os.path.join(w, f))
    print('SWEEP:', 'all in the master' if not bad else 'failed %s' % bad, flush=True); return 1 if bad else 0
if __name__ == '__main__': sys.exit(main(*sys.argv[1:4]))

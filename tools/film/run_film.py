"""run_film.py: render film frames in the 13 Dec look (real_look.py refuses any other), on a Colab card that setup_vm.py prepared.
JOBS: json list of [name, orbit|wander, frames, w, h, samples, look changes, fixes, renders at once]. Frames are JPGs in /content/out/<name>/fNNNNN.jpg; a whole one already there is kept (a cut-off one is made again), so the same line carries on after a drop.
Resource cost: "renders at once" Blender processes on the card, None left after. Failure modes: blender_garage.py's frame loop changing stops it with a message; a failed render fails the run."""
import json, os, re, subprocess, time
from pathlib import Path
import film_vm, real_look
B = '/content/b'; OUT = '/content/out'; LOOP = "for f in range(F0, F1 + 1, int(os.environ.get('GARAGE_EVERY', '1'))):"

def patched(src):
    """the film script with film_fixes.py put in front of its frame loop, and a frame list"""
    if src.count(LOOP) != 1: raise SystemExit('run_film: blender_garage.py changed, its frame loop was not found')
    return src.replace(LOOP, "exec(compile(open('%s/film_fixes.py').read(), 'film_fixes.py', 'exec'))\nfor f in json.loads(os.environ['GARAGE_FRAMES']):" % B)

def split(frames, n):
    """frames dealt out to n renders at once, none of them empty"""
    return [g for g in (frames[i::n] for i in range(n)) if g]

def set_aside_cut_off(name, mode, frames):
    """a cut-off frame is set aside as fNNNNN.<time>.cut, or Blender would keep it; nothing is deleted, and only a render folder of ours is touched"""
    d = '%s/%s' % (OUT, name)
    if mode not in ('orbit', 'wander') or not re.fullmatch(mode + r'-\d{5}', name, re.A) or os.path.islink(d): raise SystemExit('FILM REFUSED: %r is not a render folder' % name)
    for p in (Path(d, 'f%05d.jpg' % f) for f in frames):
        try:
            if p.is_file() and not film_vm.marks(p): p.rename(p.with_suffix('.%d.cut' % time.time_ns()))
        except OSError as e: raise SystemExit('run_film: cannot check or set aside %s (%s)' % (p, e))

def main():
    for j in json.loads(os.environ['JOBS']): real_look.refuse(real_look.merged(j[6]), j[7] if len(j) > 7 else {})   # every job, before the first frame
    base = json.load(open(B + '/look-round3.json')); open(B + '/bg_film.py', 'w').write(patched(open(B + '/blender_garage.py').read())); bad = 0
    for name, mode, frames, w, h, spp, look, fixes, par in json.loads(os.environ['JOBS']):
        t = time.time(); env = dict(os.environ, GARAGE_DECOR=B + '/decor2.glb', GARAGE_SHOW=B + '/tex', GARAGE_AMP=B + '/amp.json', GARAGE_GAIN=B + '/gain.json', GARAGE_CELLS=B + '/cells.json', GARAGE_CALM=B + '/calm.json',
                                    GARAGE_PATH=mode + '-walk', GARAGE_LOOK=json.dumps(dict(base, **look)), GARAGE_FIXES=json.dumps(fixes)); run = []
        set_aside_cut_off(name, mode, frames)
        for k, part in enumerate(split(frames, par)):
            log = '/content/%s-%d.log' % (name, k); out = open(log, 'w')
            run.append((log, subprocess.Popen(['/content/blender/blender', '-b', '--python-exit-code', '1', '-P', B + '/bg_film.py', '--', B + '/r34-plain.glb', '/content/out/' + name, str(min(part)), str(max(part)), str(w), str(h), str(spp)], env=dict(env, GARAGE_FRAMES=json.dumps(part)), stdout=out, stderr=subprocess.STDOUT)))
        for log, p in run:
            rc = p.wait(); bad += rc != 0; L = open(log).read().splitlines()
            print(log, 'rc', rc, '%ds' % (time.time() - t), [l for l in L if l.startswith(('FIXES', 'GARAGE: device')) or 'Error' in l][:6], [l.split('Time: ')[1][:8] for l in L if 'Saving:' in l and 'Time: ' in l][:4], flush=True)
    return bad

if __name__ == '__main__' and os.environ.get('JOBS') and main(): raise SystemExit('run_film: a render failed, read /content/<name>.log')

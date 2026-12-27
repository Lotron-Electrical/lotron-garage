"""run_stills.py: render single Cycles stills on a Colab card that setup_vm.py prepared. JOBS: json list of [name, orbit|wander, frames, w, h, samples, and, only to try another look, look changes and fixes for film_fixes.py]. A job that names no look gets the saved one (real_look.py), so editing that file changes the stills.
Stills are PNGs in /content/out/<name>/fNNNNN.png. A still already there is kept."""
import json, os, subprocess, time
import real_look
B = '/content/b'; LOOP = "for f in range(F0, F1 + 1, int(os.environ.get('GARAGE_EVERY', '1'))):"

def patched(src):
    """the film script with the still settings put in front of its frame loop, a frame list, and png names"""
    if src.count(LOOP) != 1 or src.count("'f%05d.jpg' % f") != 1: raise SystemExit('run_stills: blender_garage.py changed, its frame loop was not found')
    q = "exec(compile(open('%s/still_quality.py').read(), 'still_quality.py', 'exec'))\n" % B
    q += "exec(compile(open('%s/film_fixes.py').read(), 'film_fixes.py', 'exec'))\n" % B
    return src.replace(LOOP, q + "for f in json.loads(os.environ['GARAGE_FRAMES']):").replace("'f%05d.jpg' % f", "'f%05d.png' % f")

def jobs(): return [j if len(j) > 6 else j + list(real_look.load()) for j in json.loads(os.environ['JOBS'])]

def main():
    for j in jobs(): real_look.refuse(real_look.merged(j[6]), j[7] if len(j) > 7 else {})   # every job, before the first frame
    base = json.load(open(B + '/look-round3.json')); open(B + '/bg_still.py', 'w').write(patched(open(B + '/blender_garage.py').read())); bad = 0
    for name, mode, frames, w, h, spp, look, *fix in jobs():
        t = time.time(); env = dict(os.environ, GARAGE_DECOR=B + '/decor2.glb', GARAGE_SHOW=B + '/tex', GARAGE_AMP=B + '/amp.json', GARAGE_GAIN=B + '/gain.json', GARAGE_CELLS=B + '/cells.json', GARAGE_CALM=B + '/calm.json',
                                    GARAGE_PATH=mode + '-walk', GARAGE_LOOK=json.dumps(dict(base, **look)), GARAGE_FRAMES=json.dumps(frames), GARAGE_FIXES=json.dumps(fix[0] if fix else {}))
        p = subprocess.run(['/content/blender/blender', '-b', '--python-exit-code', '1', '-P', B + '/bg_still.py', '--', B + '/r34-plain.glb', '/content/out/' + name, str(min(frames)), str(max(frames)), str(w), str(h), str(spp)], env=env, capture_output=True, text=True)
        log = p.stdout + p.stderr; open('/content/%s.log' % name, 'w').write(log); L = log.splitlines(); bad += p.returncode != 0
        print(name, 'rc', p.returncode, '%ds' % (time.time() - t), [l for l in L if l.startswith('STILL') or ('Saving:' in l and 'Time: ' in l) or 'device' in l or 'Error' in l][:20], flush=True)
    return bad

if __name__ == '__main__' and os.environ.get('JOBS') and main(): raise SystemExit('run_stills: a still failed, read /content/<name>.log')

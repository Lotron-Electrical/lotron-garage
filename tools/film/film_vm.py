"""film_vm.py: runs on the Colab card in a second or two. Starts run_film.py on its own (so a lost connection stops nothing), or looks in on the one already running, and packs the new frames.
env: JOBS (start this if nothing is running), HAVE (json list of frame numbers already home). Prints FILM running|idle <new frames packed>.
Resource cost: None of its own. Failure modes: a half written frame is never packed (the JPG end mark is checked), and is cleared before the film is started again, or Blender would keep it."""
import glob, json, os, re, subprocess, tarfile

def whole(p):
    with open(p, 'rb') as f:
        f.seek(0, 2)
        if f.tell() < 1000: return False
        f.seek(-2, 2); return f.read() == b'\xff\xd9'

def main(out='/content/out', pack='/content/new.tgz'):
    job = json.loads(os.environ['JOBS'])[0]; have = set(json.loads(os.environ.get('HAVE', '[]'))); here = '%s/%s' % (out, job[0])
    if not re.fullmatch(r'[a-z]+-\d+', job[0]) or os.path.islink(here): raise SystemExit('FILM REFUSED: %r is not a render folder' % job[0])
    live = subprocess.run(['pgrep', '-f', 'run_film.py$'], capture_output=True, text=True).stdout.split()
    new = [p for p in sorted(glob.glob('%s/%s-*/f*.jpg' % (out, job[1]))) if int(os.path.basename(p)[1:6]) not in have and whole(p)]
    with tarfile.open(pack, 'w') as t:
        for p in new: t.add(p, os.path.basename(p))
    got = have | {int(os.path.basename(p)[1:6]) for p in new}; left = [f for f in job[2] if f not in got]
    if not live and left:
        for f in left:
            p = '%s/f%05d.jpg' % (here, f)
            if os.path.exists(p) and not whole(p): os.remove(p)
        subprocess.Popen(['python3', '/content/b/run_film.py'], env=dict(os.environ, JOBS=json.dumps([job[:2] + [left] + job[3:]])), stdout=open('/content/film.log', 'a'), stderr=subprocess.STDOUT, start_new_session=True)
    print('FILM', 'running' if live or left else 'idle', len(new), open('/content/film.log').read()[-300:].replace('\n', ' ') if os.path.exists('/content/film.log') else '', flush=True)

if __name__ == '__main__' and os.environ.get('JOBS'): main()

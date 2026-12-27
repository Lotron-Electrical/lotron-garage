"""film_vm.py: runs on the Colab card in a second or two. Starts run_film.py on its own (so a lost connection stops nothing), or looks in on the one already running, and packs the new frames.
env: JOBS (start this if nothing is running), HAVE (json list of frame numbers already home). Prints FILM running|idle <new frames packed>.
Resource cost: None of its own. Failure modes: a half written frame is never packed (the JPG end mark is checked); a card that holds this film in another look is refused, and go_film.sh takes a fresh card when nothing comes home."""
import glob, json, os, subprocess, tarfile

def marks(p):
    """the one rule for a finished frame (runner, scheduler and finisher use it too): the JPG start mark and the JPG end mark. A file that cannot be read raises.
    Only Blender and tar write these files: a stop cuts one short, neither adds bytes. film_sheets.py decodes every frame before a film is made."""
    with open(p, 'rb') as f:
        if f.read(2) != b'\xff\xd8' or f.seek(0, 2) < 4: return False
        f.seek(-2, 2); return f.read() == b'\xff\xd9'

def whole(p):
    """a real file, readable, with both marks"""
    try: return os.path.isfile(p) and marks(p)
    except OSError: return False

def main(out='/content/out', pack='/content/new.tgz'):
    job = json.loads(os.environ['JOBS'])[0]; have = set(json.loads(os.environ.get('HAVE', '[]')))
    p = '%s/%s-look.json' % (out, job[1]); now = json.dumps(job[3:8], sort_keys=True)   # a card left over from another look or size must not send its frames home
    if (open(p).read() != now) if os.path.exists(p) else glob.glob('%s/%s-*/f*.jpg' % (out, job[1])): raise SystemExit('FILM REFUSED: this card holds %s frames of another look' % job[1])
    os.makedirs(out, exist_ok=True); open(p, 'w').write(now)
    live = subprocess.run(['pgrep', '-f', 'run_film.py$'], capture_output=True, text=True).stdout.split()
    new = [p for p in sorted(glob.glob('%s/%s-*/f*.jpg' % (out, job[1]))) if int(os.path.basename(p)[1:6]) not in have and whole(p)]
    with tarfile.open(pack, 'w') as t:
        for p in new: t.add(p, os.path.basename(p))
    got = have | {int(os.path.basename(p)[1:6]) for p in new}; left = [f for f in job[2] if f not in got]
    if not live and left:
        subprocess.Popen(['python3', '/content/b/run_film.py'], env=dict(os.environ, JOBS=json.dumps([job[:2] + [left] + job[3:]])), stdout=open('/content/film.log', 'a'), stderr=subprocess.STDOUT, start_new_session=True)
    print('FILM', 'running' if live or left else 'idle', len(new), open('/content/film.log').read()[-300:].replace('\n', ' ') if os.path.exists('/content/film.log') else '', flush=True)

if __name__ == '__main__' and os.environ.get('JOBS'): main()

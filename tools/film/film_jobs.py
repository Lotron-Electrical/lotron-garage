"""film_jobs.py <orbit|wander> <frames dir> <first> <last> <piece>: the next piece still missing, as one JOBS line for run_film.py in the look real_look.py names; nothing when all are home."""
import json, os, re, sys
import film_vm, real_look
HERE = os.path.dirname(os.path.abspath(__file__))

def missing(d, a, z):
    return [i for i in range(a, z + 1) if not film_vm.whole('%s/f%05d.jpg' % (d, i))]

def home(d):
    """the finished frames in <d>, by number; a copy or any other picture is no frame"""
    return sorted(int(n[1:6]) for n in os.listdir(d) if re.fullmatch(r'f\d{5}\.jpg', n, re.A) and film_vm.whole('%s/%s' % (d, n)))

def line(film, d, a, z, n):
    m = missing(d, a, z)[:n]; look, fixes = real_look.load()
    return json.dumps([['%s-%05d' % (film, m[0]), film, m, 1080, 1920, 64, look, fixes, 1]]) if m else ''

def stamp(d):
    """the whole look a film's frames are made in, kept in <frames dir>-look.json: a folder with frames of another look, or of none named, is refused, so one film never mixes two looks; an empty folder takes the look of today"""
    p = d.rstrip('/\\') + '-look.json'; look, fixes = real_look.load(); now = json.dumps([real_look.merged(look), fixes], sort_keys=True)
    os.makedirs(d, exist_ok=True); had = open(p).read() if os.path.exists(p) else None
    if had == now: return
    if any(n.endswith('.jpg') for n in os.listdir(d)): raise SystemExit('film_jobs: %s holds frames %s, move them away first' % (d, 'of another look' if had else 'with no look named'))
    open(p, 'w').write(now)

if __name__ == '__main__': stamp(sys.argv[2]); print(line(sys.argv[1], sys.argv[2], *map(int, sys.argv[3:6])))

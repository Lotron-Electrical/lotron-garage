"""film_jobs.py <orbit|wander> <frames dir> <first> <last> <piece>: the next piece still missing, as one JOBS line for run_film.py in the look real_look.py names; nothing when all are home."""
import json, os, sys
import real_look
HERE = os.path.dirname(os.path.abspath(__file__))

def missing(d, a, z):
    return [i for i in range(a, z + 1) if not (os.path.exists('%s/f%05d.jpg' % (d, i)) and os.path.getsize('%s/f%05d.jpg' % (d, i)) > 1000)]

def line(film, d, a, z, n):
    m = missing(d, a, z)[:n]; look, fixes = real_look.load()
    return json.dumps([['%s-%05d' % (film, m[0]), film, m, 1080, 1920, 64, look, fixes, 1]]) if m else ''

def stamp(d):
    """the look a film's frames are made in, kept in <frames dir>-look.json: a folder with frames of another look, or of none named, is refused, so one film never mixes two looks"""
    p = d.rstrip('/') + '-look.json'; now = json.dumps(real_look.load(), sort_keys=True)
    if os.path.exists(p):
        if open(p).read() != now: raise SystemExit('film_jobs: %s holds frames of another look, move them away first' % d)
    elif os.path.isdir(d) and any(n.endswith('.jpg') for n in os.listdir(d)): raise SystemExit('film_jobs: %s holds frames with no look named, move them away first' % d)
    else: os.makedirs(d, exist_ok=True); open(p, 'w').write(now)

if __name__ == '__main__': stamp(sys.argv[2]); print(line(sys.argv[1], sys.argv[2], *map(int, sys.argv[3:6])))

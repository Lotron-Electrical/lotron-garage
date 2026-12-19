"""film_jobs.py <orbit|wander> <frames dir> <first> <last> <piece>: the next piece still missing, as one JOBS line for run_film.py in the look of look-film-1220.json; nothing when all are home."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))

def missing(d, a, z):
    return [i for i in range(a, z + 1) if not (os.path.exists('%s/f%05d.jpg' % (d, i)) and os.path.getsize('%s/f%05d.jpg' % (d, i)) > 1000)]

def line(film, d, a, z, n):
    m = missing(d, a, z)[:n]; k = json.load(open(HERE + '/look-film-1220.json'))
    return json.dumps([['%s-%05d' % (film, m[0]), film, m, 1080, 1920, 64, k['look'], k['fixes'], 1]]) if m else ''

if __name__ == '__main__': print(line(sys.argv[1], sys.argv[2], *map(int, sys.argv[3:6])))

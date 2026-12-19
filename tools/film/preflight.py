"""The render tool's own pre-flight (Lloyd 2026-12-19: "We should run smaller tests on our PC before spending $. Maybe 3 seconds").

A render of more than TEST_MAX frames (a test clip is 90 frames, 3 s) starts only when a PASSED test clip record exists for exactly this
code: the record carries a fingerprint of the page, the tracer and the film harness, so a change after the test clip voids it. Paid pods
get the record with the job (FILM_TESTCLIP_RECORD=<path>). A test clip itself (90 frames or fewer) always starts: it is how the record is made.

Resource cost: reads four small files and one JSON record; opens nothing else.
A page without the film hooks is refused at once (page_ready), not after a 3 min wait in the browser or on a rented card.
Failure modes: no record, unreadable record, record not passed, code changed since the record, record too short: each refuses with its reason (exit 4).
"""
import os, json, hashlib, time

TEST_MAX = 90
FILES = ('index.html', 'photo/photo.js', 'tools/film/render_film.py', 'tools/film/guard.py')


NO_HOOKS = 'this page has no film hooks (window.__film): give the site folder of a checkout that has them, branch garage-round3-1219'


def has_hooks(html):
    return 'window.__film=' in html.replace(' ', '')


def page_ready(site, page='index.html'):
    p = os.path.join(site, page.split('?')[0])
    return os.path.isfile(p) and has_hooks(open(p, encoding='utf-8', errors='replace').read())


def fingerprint(site):
    h = hashlib.sha256()
    for f in FILES:
        p = os.path.join(site, f)
        h.update(f.encode()); h.update(open(p, 'rb').read().replace(b'\r\n', b'\n') if os.path.exists(p) else b'MISSING')   # line endings do not change the code
    return h.hexdigest()


def write_record(path, site, frames, checks):
    rec = {'passed': all(v is True for v in checks.values()), 'frames': frames, 'checks': checks, 'fingerprint': fingerprint(site), 'made': time.strftime('%Y-%m-%d %H:%M:%S')}
    json.dump(rec, open(path, 'w'), indent=1)
    return rec


def check(record, site, todo):
    """(ok, reason). todo = how many frames this run will trace."""
    if todo <= TEST_MAX: return True, f'test clip size ({todo} frames)'
    if not record or not os.path.exists(record): return False, f'{todo} frames asked, no passed PC test clip record (FILM_TESTCLIP_RECORD={record or "unset"}): render a 3 s test clip on the PC first'
    try: rec = json.load(open(record))
    except Exception as e: return False, f'test clip record unreadable: {e}'
    if not rec.get('passed'): return False, 'the PC test clip record did not pass: ' + ', '.join(k for k, v in rec.get('checks', {}).items() if v is not True)
    if rec.get('frames', 0) < TEST_MAX: return False, f'the PC test clip had {rec.get("frames")} frames, under {TEST_MAX}'
    if rec.get('fingerprint') != fingerprint(site): return False, 'the code changed since the PC test clip passed: render the test clip again'
    return True, 'passed PC test clip record for this code'

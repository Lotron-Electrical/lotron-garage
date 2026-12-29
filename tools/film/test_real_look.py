"""The 13 Dec look rule (Lloyd 2026-12-22 17:09 "Feels more like eevee than cycles in these stills"): hidden lamps, painted glow and thin haze never reach a finished picture again."""
import json, os, pytest
HERE = os.path.dirname(os.path.abspath(__file__))
def src(n): return open(os.path.join(HERE, n), encoding='utf-8').read()

def test_the_look_he_turned_down_is_refused():
    import real_look
    for f in ('look-film-1220.json', 'look-stills-1220.json'):
        k = json.loads(src(f)); look, fixes = (k['look'], k['fixes']) if 'look' in k else (k, {})
        with pytest.raises(SystemExit) as e: real_look.refuse(real_look.merged(look), fixes)
        for word in ('beside the car', 'on the walls', 'painted ceiling glow', 'head height', 'dulled wheels', 'flecks that glow'): assert word in str(e.value), (f, word)

def test_the_saved_look_passes_and_uses_only_known_settings():
    import real_look
    look, fixes = real_look.load(); real_look.refuse(real_look.merged(look), fixes)
    assert set(look) <= set(json.loads(src('look-round3.json'))) and fixes['plate']['text'] == 'LOTRON' and fixes['no_rear_white'] == 'off'

@pytest.mark.parametrize('k', ['key', 'key_side', 'wall_key', 'decor_key', 'ceil_wash', 'wash_far', 'speck_glow', 'rim', 'dot_cap'])
def test_each_trick_alone_is_refused(k):
    import real_look
    look, fixes = real_look.load()
    with pytest.raises(SystemExit): real_look.refuse(dict(real_look.merged(look), **{k: 1}), fixes)

def test_painted_glow_and_thin_haze_are_refused():   # 0.03 looks like 'almost none' and is all of it
    import real_look
    look, fixes = real_look.load()
    for k, v in (('glow_mix', 0.03), ('haze', 0.02), ('haze', 0.12), ('haze', 0.6), ('haze', '0.13'), ('haze', None), ('haze_low', 0.5), ('haze_low', 1.1), ('haze_low', None), ('glow_mix', 'x'), ('haze_low', 0.03), ('haze', float('nan')), ('haze_low', float('nan')), ('glow_mix', float('nan')), ('haze', float('inf')), ('haze_low', float('inf')), ('glow_mix', -float('inf')), ('view', 'Standard')):
        with pytest.raises(SystemExit) as e: real_look.refuse(dict(real_look.merged(look), **{k: v}), fixes)
        assert 'LOOK REFUSED' in str(e.value) and '(%s)' % k in str(e.value)
    for v in (0.13, 0.3): real_look.refuse(dict(real_look.merged(look), haze=v), fixes)   # the look he liked, and the thickest haze he did not call heavy

@pytest.mark.parametrize('v', [0, 1.5, 'x', True])
def test_dots_the_camera_cannot_see_are_refused(v):
    import real_look
    look, fixes = real_look.load()
    with pytest.raises(SystemExit): real_look.refuse(real_look.merged(look), dict(fixes, dots_seen=v))

@pytest.mark.parametrize('runner', ['run_stills', 'run_film'])
def test_the_runners_stop_before_a_frame(runner, monkeypatch):
    import importlib; m = importlib.import_module(runner); k = json.loads(src('look-film-1220.json')); good = json.loads(src('look-real-1222.json'))
    started = []; monkeypatch.setattr(m.subprocess, 'run', lambda *a, **q: started.append(a)); monkeypatch.setattr(m.subprocess, 'Popen', lambda *a, **q: started.append(a)); monkeypatch.setattr(m, 'B', HERE)
    monkeypatch.setenv('JOBS', json.dumps([['a', 'orbit', [675], 1080, 1920, 64, good['look'], good['fixes'], 1], ['b', 'orbit', [675], 1080, 1920, 64, k['look'], k['fixes'], 1]]))
    with pytest.raises(SystemExit) as e: m.main()
    assert 'LOOK REFUSED' in str(e.value) and not started

def test_a_still_with_no_look_named_gets_the_saved_one(monkeypatch):
    import run_stills, real_look
    monkeypatch.setenv('JOBS', json.dumps([['a', 'orbit', [675], 1080, 1920, 64], ['b', 'orbit', [675], 1080, 1920, 64, {'haze': 0.2}, {}]]))
    a, b = run_stills.jobs(); assert tuple(a[6:]) == real_look.load() and b[6:] == [{'haze': 0.2}, {}]

def test_the_films_use_the_saved_look(tmp_path):
    import film_jobs, real_look
    job = json.loads(film_jobs.line('orbit', str(tmp_path), 0, 5, 3))[0]; assert tuple(job[6:8]) == real_look.load()

def test_the_exposure_setting_is_live():   # it sat behind a comment mark, so no look could brighten the picture
    line = next(l for l in src('blender_garage.py').splitlines() if 'sc.view_settings.view_transform' in l)
    assert "sc.view_settings.exposure = LOOK['exposure']" in line.split('#')[0]

def test_a_still_goes_under_the_13_dec_frame(tmp_path):
    import beside_reference
    from PIL import Image
    p = tmp_path / 's.png'; Image.new('RGB', (1080, 1920), (9, 9, 9)).save(p); out = tmp_path / 'b.jpg'
    assert beside_reference.main(str(out), ['rear:%s' % p, 'side:%s' % p]) == 2 and Image.open(out).size == (1080, 2 * (608 + 1920) + 3 * 16)
    with pytest.raises(SystemExit): beside_reference.main(str(out), ['roof:%s' % p])

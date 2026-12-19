"""run_stills.py puts the still settings in front of the film script's own frame loop, and the stills look changes only what it names."""
import json, os, pytest
import run_stills
HERE = os.path.dirname(os.path.abspath(__file__))
def src(n): return open(os.path.join(HERE, n), encoding='utf-8').read()

def test_still_settings_run_before_the_frame_loop():
    out = run_stills.patched(src('blender_garage.py')); compile(out, 'film', 'exec')
    a, b = out.index('still_quality.py'), out.index("for f in json.loads(os.environ['GARAGE_FRAMES'])")
    assert out.index('os.makedirs(OUT') < a < b < out.index('render.render(')

def test_stills_are_png_and_the_film_loop_is_gone():
    out = run_stills.patched(src('blender_garage.py'))
    assert "f%05d.png" in out and "f%05d.jpg" not in out and 'GARAGE_EVERY\', \'1\'' not in out

def test_a_changed_film_script_is_refused():
    with pytest.raises(SystemExit): run_stills.patched('for f in range(3): pass')

def test_stills_look_keeps_the_room_floor_and_dots_of_the_film():
    film, still = json.loads(src('look-round3.json')), json.loads(src('look-stills-1220.json'))
    assert {k for k in still if still[k] != film.get(k)} == {'coat_ior', 'key_side', 'wash_far', 'ceil_wash', 'glow_mix', 'paint', 'paint_metal', 'wall_key'} and set(still) == set(film)

def test_still_quality_glow_is_blenders_own_mix():
    s = src('still_quality.py'); compile(s, 'q', 'exec')
    mix = 0.25; v = 0.5 + 0.5 * mix; part = 2.0 - 2.0 * abs(v - 0.5)
    assert 'v = 0.5 + 0.5 * LOOK' in s and 'part = 2.0 - 2.0 * abs(v - 0.5)' in s and part * v == pytest.approx(1.09375)

def test_a_failed_still_fails_the_run():
    tail = src('run_stills.py').rstrip().splitlines()[-1]
    for failed in (0, 1):
        ns = {'__name__': '__main__', 'os': os, 'main': lambda n=failed: n}; os.environ['JOBS'] = '[]'
        try:
            if failed:
                with pytest.raises(SystemExit): exec(tail, ns)
            else: exec(tail, ns)
        finally: del os.environ['JOBS']

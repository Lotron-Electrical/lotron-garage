"""The 12 s white-out (approved draft, 20 Dec): the ceiling lights must be held down where they bunch up, and left alone everywhere else."""
import os, subprocess, sys, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import show_gain

def film(hot_from=None, hot_to=None, n=300):
    c = np.full((n, 42, 3), 0.002); c[:, 5] = 0.004
    if hot_from is not None: c[hot_from:hot_to, 9] = 0.0085
    return c, np.ones(n)

def test_ordinary_moments_are_untouched(): assert show_gain.calm_of(*film()).max() == 0

def test_bunched_lights_are_held_down_and_only_there():
    k = show_gain.calm_of(*film(100, 130)); assert k[100:130].min() > 0.95 and k[:75].max() < 0.01 and k[155:].max() < 0.01

def test_it_comes_and_goes_smoothly():
    assert np.abs(np.diff(show_gain.calm_of(*film(100, 101)))).max() < 0.12

def test_the_gain_counts():   # bright cells turned down by the gain are not a hot patch
    c, g = film(100, 130); g[100:130] = 0.4; assert show_gain.calm_of(c, g).max() == 0

def test_full_film_look_needs_the_table():
    here = os.path.dirname(os.path.abspath(__file__)); look = json.load(open(os.path.join(here, 'look-round3.json'))); src = open(os.path.join(here, 'blender_garage.py'), encoding='utf-8').read()
    assert look['dot_cap'] and look['wall_key'] and look['rim']
    line = next(l for l in src.splitlines() if l.startswith("if LOOK['dot_cap'] and DECOR and SHOW and not CALM"))
    for calm, stops in ((None, True), ([0.0], False)):
        p = subprocess.run([sys.executable, '-c', 'import sys\nLOOK, DECOR, SHOW, CALM = {"dot_cap": 18}, "d", "s", %r\n%s' % (calm, line)], capture_output=True, text=True); assert (p.returncode != 0) == stops

def test_the_record_keeps_the_look():   # 20 Dec: the pinned settings record came out without GARAGE_LOOK, the whole look
    import render_log
    assert 'GARAGE_LOOK'.startswith(render_log.ENV_PREFIXES)

def test_the_ceiling_wash_never_makes_a_white_blob():   # the draft's coloured ceiling, levelled off where the lights bunch
    here = os.path.dirname(os.path.abspath(__file__)); src = open(os.path.join(here, 'blender_garage.py'), encoding='utf-8').read()
    line = next(l.strip() for l in src.splitlines() if l.strip().startswith('c_ = [v / (1 + max('))
    for level in (0.0005, 0.05):
        env = dict(c_=[level, level / 2, 0.0] * 42, k_=640.0, WASH_CAP=0.22); exec(line, env); out = [v * 640 for v in env['c_']]
        assert max(out) < 0.22 and abs(out[0] / out[1] - 2) < 1e-6      # capped, hue kept

def test_the_far_ceiling_takes_the_room_colour():   # the approved draft's haze coloured the whole ceiling, not only next to the lights
    here = os.path.dirname(os.path.abspath(__file__)); src = open(os.path.join(here, 'blender_garage.py'), encoding='utf-8').read()
    line = next(l.strip() for l in src.splitlines() if l.strip().startswith('av_ = [sum('))
    env = dict(c_=[0.0, 0.0, 0.42] + [0.0] * 123, LOOK={'wash_far': 1.0}); exec(line, env)
    assert abs(env['c_'][125] - 0.01) < 1e-9 and env['c_'][123] == 0

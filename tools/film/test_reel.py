"""Round 3: finished films are 1080x1920, and the camera keeps the whole car in frame. python -m pytest tools/film/test_reel.py"""
import json, os, re, sys
import pytest
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)

def info(w=1080, h=1920, codec='h264', rate='30/1', n=1800, song=60.0):
    s = [dict(codec_type='video', width=w, height=h, codec_name=codec, avg_frame_rate=rate, nb_read_packets=str(n))]
    return dict(streams=s + ([dict(codec_type='audio', duration=str(song))] if song else []))

def test_right_film_passes():
    import reel
    assert reel.faults(info()) == []

@pytest.mark.parametrize('kw', [dict(w=540, h=960), dict(w=1920, h=1080), dict(codec='hevc'), dict(rate='24/1'), dict(n=1799), dict(song=False), dict(song=5.0)])
def test_wrong_film_refused(kw):
    import reel
    assert reel.faults(info(**kw))

def test_unreadable_film_refused(tmp_path):
    import reel
    p = tmp_path / 'x.mp4'; p.write_bytes(b'not a film'); assert reel.main(['--check', str(p)]) == 1

@pytest.mark.parametrize('name', ['pod_render.py', 'pod_export.py'])
def test_rented_cards_render_the_reel_size(name):
    src = open(os.path.join(HERE, name), encoding='utf-8').read()
    assert not re.search(r'\b540 960\b', src) and 'reel.W' in src and 'reel.H' in src

def test_old_bundle_refused_before_any_card(tmp_path):
    src = open(os.path.join(HERE, 'pod_render.py'), encoding='utf-8').read(); ns = {'os': os, 'json': json}
    exec(src[src.index('WALK_FILES ='):src.index('class Spend')], ns)
    for f in ('blender_garage.py', 'render_log.py', 'r34-plain.glb', 'film_fixes.py', 'plate-film.json', 'BarlowCondensed-Medium.ttf'): (tmp_path / f).write_text('x')   # the plate files every film bundle now carries
    assert 'cam_walk.py' in ns['missing'](str(tmp_path), [('GARAGE_PATH', 'orbit-walk'), ('GARAGE_DECOR', 'BUNDLE/decor.glb')])
    assert ns['missing'](str(tmp_path), [('GARAGE_AMP', 'BUNDLE/amp.json')]) == ['amp.json']

@pytest.mark.parametrize('axis', ['pitch', 'position'])
def test_jump_on_any_axis_fails(axis):
    import cam_walk, walk_check
    F = {k: v.copy() if hasattr(v, 'copy') else v for k, v in cam_walk.film('orbit-walk').items()}; assert not walk_check.jolts(F)
    if axis == 'pitch': F['f'][900:, 2] += 0.05
    else: F['pos'][900:, 2] += 0.05
    assert walk_check.jolts(F)

@pytest.mark.parametrize('mode', ['orbit-walk', 'wander-walk'])
def test_whole_car_in_every_frame(mode):
    import cam_walk, walk_check
    F = cam_walk.film(mode); assert len(F['pos']) == 1800 and not walk_check.cut(F).any()

@pytest.mark.parametrize('mode', ['orbit360', 'wander'])
def test_round_2_paths_fail_the_same_check(mode):
    import walk_check
    assert walk_check.cut(walk_check.old_film(mode)).any()

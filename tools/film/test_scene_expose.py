"""The still's exposure is set by the room, not by the ceiling lights (Lloyd 21 Dec 2026, on the garage scene render: "It looks good. It's still pretty dark").
The lights are drawn at the page's own brightness whatever the exposure, so counting them in the match pulled the room darker than his picture."""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scene_expose


def scene(n_room=900, n_light=100):
    """a room that needs +1 stop to match the page, and lights already held at the page's brightness (so they read too bright when the room is lifted)"""
    rng = np.random.default_rng(1)
    page_room = rng.uniform(0.15, 0.35, (n_room, 3)) * [1.0, 0.8, 0.4]          # his warm, dim room
    lin_room = np.where(page_room <= 0.04045, page_room / 12.92, ((page_room + 0.055) / 1.055) ** 2.4) / 2.0   # the render's room, one stop under
    page_light = np.tile([0.87, 0.76, 0.59], (n_light, 1))                     # warm dots
    lin_light = np.tile([0.75, 0.55, 0.30], (n_light, 1))                      # held near the page's dots at exposure 0
    return np.vstack([lin_room, lin_light]), np.vstack([page_room, page_light])


def test_room_matches_his_picture():
    a, page = scene()
    ex, _ = scene_expose.fit(a, page)
    room = page @ scene_expose.LUM < 0.5
    got = scene_expose.shown(a[room], ex).mean(); want = page[room].mean()
    assert abs(ex - 1.0) <= 0.15, ex
    assert abs(got - want) < 0.01, (got, want)


def test_never_burns_more_white_than_the_page():
    a, page = scene()
    a = np.vstack([a, np.full((300, 3), 0.6)])                                 # a big bright patch the page shows unburnt
    page = np.vstack([page, np.full((300, 3), 0.8)])
    ex, _ = scene_expose.fit(a, page)
    burnt = (scene_expose.shown(a, ex).min(axis=1) > 0.97).mean()
    assert burnt <= (page.min(axis=1) > 0.97).mean() + 0.03 + 1e-9


def test_black_render_is_refused():
    assert scene_expose.fit(np.zeros((10, 3)), np.full((10, 3), 0.5)) is None


def test_scene_stills_keep_their_settings():
    """every scene still saves its settings and log, under its own project so it never becomes the film's starting settings"""
    here = os.path.dirname(os.path.abspath(__file__))
    for f in ('scene_blender.py', 'scene_again.py'):
        src = open(os.path.join(here, f), encoding='utf-8').read()
        assert 'render_log.begin(' in src and "project='garage-scene'" in src and 'RECORD.finish(0)' in src, f


def test_lift_brightens_the_room_but_never_burns_it():
    a, page = scene()
    base, _ = scene_expose.fit(a, page)
    up, _ = scene_expose.fit(a, page, 0.7)
    assert abs(up - base - 0.7) < 1e-9
    bright = np.vstack([a, np.full((300, 3), 0.9)]); pg = np.vstack([page, np.full((300, 3), 0.9)])
    ex, _ = scene_expose.fit(bright, pg, 2.0)
    assert (scene_expose.shown(bright, ex).min(axis=1) > 0.97).mean() <= (pg.min(axis=1) > 0.97).mean() + 0.03 + 1e-9


def test_the_record_never_takes_the_pictures_path():
    """render_log makes its output folder: given the still's own path, Blender could not write the picture (a folder named still.png)"""
    here = os.path.dirname(os.path.abspath(__file__))
    for f in ('scene_blender.py', 'scene_again.py'):
        src = open(os.path.join(here, f), encoding='utf-8').read()
        assert "[0] + '-record'" in src.split('render_log.begin(', 1)[-1].split('\n', 1)[0], f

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
    a, page = scene(n_light=0)                       # nothing near burning: the lift is taken whole
    base, _ = scene_expose.fit(a, page)
    up, _ = scene_expose.fit(a, page, 0.7)
    assert abs(up - base - 0.7) < 1e-9
    a, page = scene()                                # bright lights: the burn guard may take some back, never add
    base, _ = scene_expose.fit(a, page)
    up, _ = scene_expose.fit(a, page, 0.7)
    assert base < up <= base + 0.7 + 1e-9
    bright = np.vstack([a, np.full((300, 3), 0.9)]); pg = np.vstack([page, np.full((300, 3), 0.9)])
    ex, _ = scene_expose.fit(bright, pg, 2.0)
    assert (scene_expose.shown(bright, ex).min(axis=1) > 0.97).mean() <= (pg.min(axis=1) > 0.97).mean() + 0.03 + 1e-9


def test_the_record_never_takes_the_pictures_path():
    """render_log makes its output folder: given the still's own path, Blender could not write the picture (a folder named still.png)"""
    here = os.path.dirname(os.path.abspath(__file__))
    for f in ('scene_blender.py', 'scene_again.py'):
        src = open(os.path.join(here, f), encoding='utf-8').read()
        assert "[0] + '-record'" in src.split('render_log.begin(', 1)[-1].split('\n', 1)[0], f


def test_soak_many_stills_leave_nothing_behind(tmp_path, monkeypatch):
    """200 exposure fits and 80 still records after 10 to warm up (the work one scene still adds): this process's handles, threads and memory stay flat.
    The system-wide counters (paged and nonpaged pool, handles, threads, commit, disk free) are printed, never asserted: other jobs share the host."""
    psutil = __import__('pytest').importorskip('psutil')
    import render_log
    monkeypatch.setenv('RENDER_RECORDS', str(tmp_path / 'store'))
    me = psutil.Process()
    def own(): return (me.num_handles() if hasattr(me, 'num_handles') else me.num_fds(), me.num_threads(), me.memory_info().rss)
    def system():
        vm = psutil.virtual_memory(); du = psutil.disk_usage(str(tmp_path))
        return 'system: memory used %.2f GB, disk free %.2f GB, processes %d' % (vm.used / 2**30, du.free / 2**30, len(psutil.pids()))
    a, page = scene()
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'scene_again.py')
    def records(n, tag):
        for i in range(n):
            out = tmp_path / ('%s-%d-record' % (tag, i))
            render_log.Run(str(out), script, project='garage-scene', argv=[str(out) + '.png']).begin().finish(0)
    for _ in range(20): scene_expose.fit(a, page, 0.7)
    records(10, 'warm')        # warm up: the first git calls and imports open handles the process keeps for good
    print('SOAK before', system()); h0, t0, m0 = own()
    for i in range(200): scene_expose.fit(a, page, 0.7)
    records(40, 'a'); h1, t1, m1 = own()
    records(40, 'b'); h2, t2, m2 = own()
    print('SOAK after', system(), 'own handles %d->%d->%d threads %d->%d->%d rss %.1f->%.1f->%.1f MB' % (h0, h1, h2, t0, t1, t2, m0 / 2**20, m1 / 2**20, m2 / 2**20))
    assert h2 - h1 <= 2 and t2 <= t0 and m2 - m1 < 16 * 2**20        # the second 40 stills add nothing: no growth per still
    assert len([d for d in (tmp_path / 'store' / 'garage-scene').iterdir() if d.is_dir()]) == 90


def test_stills_never_fall_back_to_the_processor():
    """Lloyd 2026-12-20 "we don't have cpu to spare": no graphics card found stops the still instead of drawing it on the processor"""
    here = os.path.dirname(os.path.abspath(__file__))
    for f, dev in (('scene_blender.py', 'cy.device'), ('scene_again.py', 'sc.cycles.device')):
        src = open(os.path.join(here, f), encoding='utf-8').read()
        assert "if %s != 'GPU': sys.exit(" % dev in src and 'GARAGE_ALLOW_CPU' not in src, f      # no way round it

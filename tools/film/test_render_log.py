"""Every render saves its settings and log by itself (Lloyd 2026-12-19 09:17 "Make sure they are saved, because we will be doing more
renders in the future"). Run: python -m pytest tools/film/test_render_log.py"""
import json, os, re, subprocess, sys, textwrap
import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import render_log  # noqa: E402

FAKE = '''
import os, sys, json
sys.path.insert(0, {here!r})
import render_log
LOOK = {{'floor': {{'color': 0x8c8c96, 'metal': 1.0}}, 'hazeK': 1.2}}
HUE = 200
CAR, PAINT = 'Nissan Skyline GT-R R34', 'Midnight Purple II'
CODE = """{long}"""
out = sys.argv[2]
os.makedirs(out, exist_ok=True)
render_log.begin(out, __file__)
open(os.path.join(out, 'render.log'), 'a').write('09:00:00 look: haze 1.2\\n')
json.dump({{'dots': 2438}}, open(os.path.join(out, 'design.json'), 'w'))
for i in range(3): open(os.path.join(out, 'f%05d.jpg' % i), 'wb').write(b'x' * 10)
mode = os.environ.get('FAKE_END', 'os_exit')
if mode == 'raise': raise RuntimeError('gpu lost')
if mode == 'sys_exit': sys.exit(4)
os._exit(0)
'''


def fake(tmp_path):
    p = tmp_path / 'render_film_fake.py'
    p.write_text(FAKE.format(here=HERE, long='x' * 500))
    return p


def run_fake(tmp_path, store, end='os_exit', extra=None):
    env = dict(os.environ, RENDER_RECORDS=str(store), FILM_MODE='orbit', FILM_GAIN='0.8', FAKE_END=end,
               FILM_LOOK=json.dumps({'hazeK': 1.2}))
    env.update(extra or {})
    out = tmp_path / ('out-' + end)
    r = subprocess.run([sys.executable, str(fake(tmp_path)), str(tmp_path), str(out), '90', '24', '540', '960'], env=env,
                       capture_output=True, text=True, timeout=60)
    return r, out


def records(store):
    proj = store / 'garage-film'
    return sorted(d for d in proj.iterdir() if d.is_dir()) if proj.exists() else []


def test_hook_saves_settings_log_and_outputs_on_os_exit(tmp_path):
    store = tmp_path / 'store'
    r, out = run_fake(tmp_path, store)
    assert r.returncode == 0, r.stderr
    [d] = records(store)
    rec = json.loads((d / 'record.json').read_text())
    assert rec['status'] == 'ok' and rec['exit'] == 0 and rec['ended'] and rec['runtime_s'] is not None
    s = rec['settings']
    assert s['script']['LOOK'] == {'floor': {'color': 0x8c8c96, 'metal': 1.0}, 'hazeK': 1.2}
    assert s['script']['HUE'] == 200 and s['script']['PAINT'] == 'Midnight Purple II'
    assert 'CODE' not in s['script']                       # long code strings are not settings
    assert s['env']['FILM_MODE'] == 'orbit' and s['env']['FILM_LOOK'] == {'hazeK': 1.2} and 'RENDER_RECORDS' not in s['env']
    assert s['argv'][2:] == ['90', '24', '540', '960']
    assert rec['outputs']['frames'] == 3 and rec['outputs']['last_frame'] == 'f00002.jpg'
    assert {f['path'] for f in rec['outputs']['files']} == {'render.log', 'design.json'}
    assert (d / 'render.log').read_text().startswith('09:00:00 look') and (d / 'design.json').exists()
    assert 'LOOK = ' in (d / 'script.py').read_text()
    assert json.loads((out / 'render-record.json').read_text())['record_dir'] == str(d)
    cur = json.loads((store / 'garage-film' / 'CURRENT.json').read_text())
    assert cur['dialled_in'] == str(d) and cur['settings']['script']['HUE'] == 200
    idx = (store / 'garage-film' / 'INDEX.jsonl').read_text().splitlines()
    assert len(idx) == 1 and json.loads(idx[0])['status'] == 'ok'


def test_failed_render_is_recorded_and_never_becomes_current(tmp_path):
    store = tmp_path / 'store'
    r, _ = run_fake(tmp_path, store, end='raise')
    assert r.returncode == 1 and 'gpu lost' in r.stderr      # the render's own error and exit code unchanged
    [d] = records(store)
    rec = json.loads((d / 'record.json').read_text())
    assert rec['status'] == 'failed' and rec['exit'] == 1 and 'gpu lost' in rec['note']
    assert not (store / 'garage-film' / 'CURRENT.json').exists()


def test_sys_exit_code_is_kept(tmp_path):
    store = tmp_path / 'store'
    r, _ = run_fake(tmp_path, store, end='sys_exit')
    assert r.returncode == 4
    [d] = records(store)
    assert json.loads((d / 'record.json').read_text())['exit'] == 4


def test_killed_run_leaves_started_record(tmp_path, monkeypatch):
    monkeypatch.setenv('RENDER_RECORDS', str(tmp_path / 'store'))
    out = tmp_path / 'o'
    run = render_log.Run(str(out), str(fake(tmp_path)), argv=[str(tmp_path), str(out)]).begin()   # begin, then never finish (SIGKILL)
    rec = json.loads(open(os.path.join(run.dir, 'record.json')).read())
    assert rec['status'] == 'started' and rec['ended'] is None and rec['settings']['script']['HUE'] == 200


def test_pinned_current_is_not_overwritten_by_a_later_run(tmp_path):
    store = tmp_path / 'store'
    run_fake(tmp_path, store)
    [d1] = records(store)
    assert render_log.main(['pin', str(d1), '--why', 'Lloyd 19 Dec look']) == 0
    run_fake(tmp_path, store, extra={'FILM_MODE': 'wander'})
    d2 = [d for d in records(store) if d != d1][0]
    proj = store / 'garage-film'
    assert json.loads((proj / 'CURRENT.json').read_text())['dialled_in'] == str(d1)
    assert json.loads((proj / 'LATEST.json').read_text())['dialled_in'] == str(d2)


def test_store_not_writable_keeps_record_in_output_and_exit_code(tmp_path):
    blocker = tmp_path / 'blocker'
    blocker.write_text('a file where the store folder should be')
    r, out = run_fake(tmp_path, blocker / 'store')
    assert r.returncode == 0
    rec = json.loads((out / 'render-record.json').read_text())
    assert rec['settings']['script']['HUE'] == 200 and 'not writable' in r.stderr


def test_run_wrapper_records_any_command_and_passes_exit_code(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv('RENDER_RECORDS', str(tmp_path / 'store'))
    monkeypatch.setenv('BLENDER_SAMPLES', '256')
    out = tmp_path / 'blend-out'
    code = render_log.main(['run', '--out', str(out), '--label', 'blender-orbit', '--', sys.executable, '-c',
                            'import sys; print("Fra:1 Mem:12M"); sys.exit(3)'])
    assert code == 3
    [d] = records(tmp_path / 'store')
    rec = json.loads((d / 'record.json').read_text())
    assert rec['exit'] == 3 and rec['settings']['env']['BLENDER_SAMPLES'] == '256' and d.name.endswith('blender-orbit')
    assert rec['git']['commit'] is None              # no script of ours ran: the cwd's repo is not its code
    assert 'Fra:1' in (d / 'run.log').read_text()


def test_current_env_prints_export_lines(tmp_path, monkeypatch, capsys):
    store = tmp_path / 'store'
    run_fake(tmp_path, store)
    monkeypatch.setenv('RENDER_RECORDS', str(store))
    capsys.readouterr()
    assert render_log.main(['current', '--env']) == 0
    o = capsys.readouterr().out
    assert '# script settings (' in o and 'LOOK' in o and 'script.py' in o
    assert "export FILM_MODE='orbit'" in o and 'export FILM_LOOK=\'{"hazeK":1.2}\'' in o


def test_ingest_files_a_pod_folder_with_its_own_record(tmp_path, monkeypatch):
    pod_store = tmp_path / 'pod-store'
    r, out = run_fake(tmp_path, pod_store)           # the pod's own store; the folder comes home with render-record.json
    home = tmp_path / 'home-store'
    monkeypatch.setenv('RENDER_RECORDS', str(home))
    assert render_log.main(['ingest', str(out), '--label', 'pod-shard-3']) == 0
    [d] = records(home)
    rec = json.loads((d / 'record.json').read_text())
    assert rec['settings']['env']['FILM_MODE'] == 'orbit' and rec['settings']['script']['HUE'] == 200 and rec['exit'] == 0


def test_render_film_calls_the_hook():
    """The film script itself starts the record, so no render can skip it. (Skipped only where the film script is not in this tree.)"""
    p = os.path.join(HERE, 'render_film.py')
    if not os.path.exists(p): pytest.skip('render_film.py not in this tree')
    src = open(p, encoding='utf-8').read()
    assert re.search(r'^(import [^#\n]*\brender_log\b|from render_log import)', src, re.M)      # also inside a list: import guard, preflight, render_log
    assert 'render_log.begin(out' in src


def test_ingest_never_writes_into_the_folder_it_reads(tmp_path, monkeypatch):
    src = tmp_path / 'proof'
    src.mkdir(); (src / 'run.log').write_text('EXIT 0\n')
    monkeypatch.setenv('RENDER_RECORDS', str(tmp_path / 'store'))
    assert render_log.main(['ingest', str(src), '--label', 'old-clip', '--log', str(src / 'run.log'), '--exit', '0',
                            '--started', '2026-12-19T07:49:00+11:00', '--ended', '2026-12-19T07:59:00+11:00']) == 0
    assert sorted(p.name for p in src.iterdir()) == ['run.log']
    [d] = records(tmp_path / 'store')
    rec = json.loads((d / 'record.json').read_text())
    assert rec['runtime_s'] == 600 and (d / 'run.log').exists()


def test_ingest_without_end_time_records_unknown_not_now(tmp_path, monkeypatch):
    src = tmp_path / 'old'; src.mkdir(); (src / 'clip.mp4').write_bytes(b'0')
    monkeypatch.setenv('RENDER_RECORDS', str(tmp_path / 'store'))
    assert render_log.main(['ingest', str(src), '--started', '2026-12-13T01:14:00+11:00', '--exit', '0']) == 0
    [d] = records(tmp_path / 'store')
    rec = json.loads((d / 'record.json').read_text())
    assert rec['ended'] == 'unknown' and rec['runtime_s'] == 'unknown' and rec['git']['commit'] is None


def test_ingest_of_an_older_run_never_replaces_newer_current(tmp_path, monkeypatch):
    store = tmp_path / 'store'
    run_fake(tmp_path, store)                                     # a run now: CURRENT
    cur0 = json.loads((store / 'garage-film' / 'CURRENT.json').read_text())['dialled_in']
    old = tmp_path / 'old'; old.mkdir(); (old / 'run.log').write_text('x')
    monkeypatch.setenv('RENDER_RECORDS', str(store))
    assert render_log.main(['ingest', str(old), '--started', '2026-12-13T01:14:00+11:00', '--exit', '0', '--env', 'FILM_MODE=orbit']) == 0
    assert render_log.main(['ingest', str(old), '--label', 'empty', '--exit', '0']) == 0     # no settings at all: never CURRENT
    proj = store / 'garage-film'
    assert json.loads((proj / 'CURRENT.json').read_text())['dialled_in'] == cur0
    assert json.loads((proj / 'LATEST.json').read_text())['dialled_in'] == cur0


def test_pod_folder_ingest_keeps_the_pods_host_inputs_and_script(tmp_path, monkeypatch):
    r, out = run_fake(tmp_path, tmp_path / 'pod-store')
    own = json.loads((out / 'render-record.json').read_text())
    own['host'], own['cwd'] = 'pod-a1b2', '/workspace/lotron-garage'
    own['inputs'] = [{'path': '/workspace/lotron-garage/tools/film/render_film.py', 'sha256': 'abc'}]
    (out / 'render-record.json').write_text(json.dumps(own))
    monkeypatch.setenv('RENDER_RECORDS', str(tmp_path / 'home'))
    assert render_log.main(['ingest', str(out), '--label', 'pod']) == 0
    [d] = records(tmp_path / 'home')
    rec = json.loads((d / 'record.json').read_text())
    assert rec['host'] == 'pod-a1b2' and rec['cwd'] == '/workspace/lotron-garage' and rec['inputs'][0]['sha256'] == 'abc'
    assert 'LOOK = ' in (d / 'script.py').read_text() and (d / 'pod-record.json').exists()
    assert json.loads((tmp_path / 'home' / 'garage-film' / 'CURRENT.json').read_text())['script_copy'] == str(d / 'script.py')


def test_run_wrapper_takes_a_blend_as_input_not_script(tmp_path, monkeypatch):
    monkeypatch.setenv('RENDER_RECORDS', str(tmp_path / 'store'))
    blend = tmp_path / 'scene.blend'; blend.write_bytes(bytes(range(256)) * 4)
    code = render_log.main(['run', '--out', str(tmp_path / 'o'), '--', sys.executable, '-c', 'pass', str(blend)])
    assert code == 0
    [d] = records(tmp_path / 'store')
    rec = json.loads((d / 'record.json').read_text())
    assert rec['script'] is None and not (d / 'script.py').exists()
    assert any(i['path'] == str(blend) and i['sha256'] for i in rec['inputs'])


def test_dirty_files_keep_their_first_character(tmp_path):
    repo = tmp_path / 'r'; repo.mkdir()
    g = lambda *a: subprocess.run(['git', '-C', str(repo)] + list(a), check=True, capture_output=True)
    g('init', '-q'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't')
    (repo / 'film.py').write_text('A = 1\n'); g('add', '.'); g('commit', '-qm', 'x')
    (repo / 'film.py').write_text('A = 2\n')                       # unstaged: porcelain ' M film.py'
    st = render_log.git_state(str(repo / 'film.py'))
    assert st['dirty'] is True and st['dirty_files'] == ['film.py']


def test_blender_command_hashes_the_scene_before_the_script(tmp_path, monkeypatch):
    monkeypatch.setenv('RENDER_RECORDS', str(tmp_path / 'store'))
    blend = tmp_path / 'scene.blend'; blend.write_bytes(b'BLENDER' * 50)
    script = tmp_path / 'render.py'; script.write_text('SAMPLES = 256\n')
    code = render_log.main(['run', '--out', str(tmp_path / 'o'), '--', sys.executable, '-c', 'pass', str(blend), '-P', str(script)])
    assert code == 0
    [d] = records(tmp_path / 'store')
    rec = json.loads((d / 'record.json').read_text())
    assert rec['script'] == str(script) and rec['settings']['script'] == {'SAMPLES': 256}
    assert [i for i in rec['inputs'] if i['path'] == str(blend) and i['sha256']]


def test_starting_the_real_render_film_saves_its_settings(tmp_path):
    """render_film.py itself, started as a process with a browser that dies at once: the settings are on disk all the same."""
    stub = tmp_path / 'stub' / 'playwright'; stub.mkdir(parents=True); (stub / '__init__.py').write_text('')
    (stub / 'sync_api.py').write_text("def sync_playwright(): raise RuntimeError('no browser in this test')\n")
    site = tmp_path / 'site'; site.mkdir(); (site / 'index.html').write_text('<script>window.__film=()=>1</script>'); store = tmp_path / 'store'; look = json.dumps({'hazeK': 1.2})
    env = dict(os.environ, RENDER_RECORDS=str(store), PYTHONPATH=str(tmp_path / 'stub'), FILM_MODE='orbit', FILM_LOOK=look)
    r = subprocess.run([sys.executable, os.path.join(HERE, 'render_film.py'), str(site), str(tmp_path / 'out'), '2', '24', '540', '960'],
                       env=env, capture_output=True, text=True, timeout=60)
    assert r.returncode != 0 and 'no browser in this test' in r.stderr + r.stdout
    [d] = records(store)
    rec = json.loads((d / 'record.json').read_text())
    assert rec['settings']['env']['FILM_MODE'] == 'orbit' and rec['settings']['env']['FILM_LOOK'] in (look, json.loads(look))
    assert rec['settings']['script']['HUE'] is not None and rec['status'] != 'ok' and (d / 'script.py').exists()
    assert not (store / 'garage-film' / 'CURRENT.json').exists()      # a failed run is never the one to start from


def test_a_page_without_film_hooks_is_refused_at_once_and_still_recorded(tmp_path):
    """The live page has no film hooks: say so straight away, not after three minutes of waiting in a browser."""
    stub = tmp_path / 'stub' / 'playwright'; stub.mkdir(parents=True); (stub / '__init__.py').write_text('')
    (stub / 'sync_api.py').write_text("def sync_playwright(): raise RuntimeError('the browser was reached')\n")
    site = tmp_path / 'site'; site.mkdir(); (site / 'index.html').write_text('<html></html>'); store = tmp_path / 'store'
    env = dict(os.environ, RENDER_RECORDS=str(store), PYTHONPATH=str(tmp_path / 'stub'), FILM_MODE='orbit')
    r = subprocess.run([sys.executable, os.path.join(HERE, 'render_film.py'), str(site), str(tmp_path / 'out'), '2'], env=env, capture_output=True, text=True, timeout=60)
    assert r.returncode == 5 and 'garage-round3-1219' in r.stdout
    [d] = records(store)
    rec = json.loads((d / 'record.json').read_text())
    assert rec['exit'] == 5 and rec['settings']['env']['FILM_MODE'] == 'orbit'


def blender(tmp_path, stub, **extra):
    """blender_garage.py itself, started with a stand-in bpy, the way Blender starts it."""
    s = tmp_path / 'stub'; (s / 'mathutils').mkdir(parents=True); (s / 'mathutils' / '__init__.py').write_text('Vector = tuple'); (s / 'bpy.py').write_text(stub)
    (tmp_path / 'car.glb').write_text('car'); (tmp_path / 'gain.json').write_text('[1, 1]'); (tmp_path / 'decor.glb').write_text('d'); (tmp_path / 'decor.json').write_text('{}')
    env = {k: v for k, v in os.environ.items() if not k.startswith('GARAGE_')}
    env.update(RENDER_RECORDS=str(tmp_path / 'store'), PYTHONPATH=str(s), GARAGE_LOOK=json.dumps({'haze': 0.3}), GARAGE_GAIN='gain.json', GARAGE_DECOR='decor.glb', **extra)
    cmd = [sys.executable, os.path.join(HERE, 'blender_garage.py'), '--', 'car.glb', 'out', '0', '1', '64', '96', '8']
    return cmd, env


DEAD = "class _O:\n    def __getattr__(s, n): raise RuntimeError('no blender in this test')\nops = _O()\n"


def test_starting_the_real_blender_render_saves_its_settings(tmp_path):
    cmd, env = blender(tmp_path, DEAD)
    r = subprocess.run(cmd, env=env, cwd=tmp_path, capture_output=True, text=True, timeout=60)
    assert r.returncode != 0 and 'no blender in this test' in r.stderr
    [d] = records(tmp_path / 'store')
    rec = json.loads((d / 'record.json').read_text()); s = rec['settings']
    assert rec['status'] == 'failed' and json.loads(s['env']['GARAGE_LOOK']) == {'haze': 0.3}
    assert s['script']['LOOK']['cam_lens'] == 13.0 and s['args']['samples'] == '8' and s['args']['car'] == 'car.glb'
    assert {os.path.basename(i['path']) for i in rec['inputs'] if i.get('sha256')} >= {'car.glb', 'gain.json', 'blender_garage.py'}
    assert (d / 'inputs' / 'GARAGE_GAIN-gain.json').read_text() == '[1, 1]' and (d / 'script.py').exists()
    assert (d / 'inputs' / 'CAR-car.glb').read_text() == 'car' and (d / 'inputs' / 'GARAGE_DECOR-decor.json').exists()
    assert (d / 'code' / 'cam_walk.py').exists() and (d / 'code' / 'options.py').exists()      # their settings count too


def test_the_wrapper_and_the_blender_hook_leave_one_record(tmp_path):
    cmd, env = blender(tmp_path, DEAD)
    r = subprocess.run([sys.executable, os.path.join(HERE, 'render_log.py'), 'run', '--out', 'out', '--'] + cmd, env=env, cwd=tmp_path, capture_output=True, text=True, timeout=60)
    assert r.returncode != 0
    [d] = records(tmp_path / 'store')
    rec = json.loads((d / 'record.json').read_text())
    assert rec['settings']['args']['samples'] == '8' and (d / 'run.log').exists()


@pytest.mark.parametrize('trial', [{'FILM_CAMONLY': '1'}, {'FILM_CAMONLY': '0'}, {'FILM_PC_LITE': '1'}, {'GARAGE_STILL': '[[0,0,0],[1,1,1],35]'}, {'GARAGE_EVERY': '30'}, {'GARAGE_ENGINE': 'eevee'}])
def test_a_trial_run_is_saved_but_never_the_one_to_start_from(tmp_path, trial):
    run_fake(tmp_path, tmp_path / 'store', extra=trial)
    [d] = records(tmp_path / 'store')
    assert json.loads((d / 'record.json').read_text())['status'] == 'ok' and not (d.parent / 'CURRENT.json').exists()


@pytest.mark.parametrize('full', [{'GARAGE_EVERY': '1'}, {'FILM_PC_LITE': '0'}, {'GARAGE_ENGINE': 'cycles'}])
def test_a_full_run_with_a_default_setting_is_the_one_to_start_from(tmp_path, full):
    """GARAGE_EVERY=1 is blender_garage.py's own default (every frame), FILM_PC_LITE=0 the full model: neither is a trial."""
    run_fake(tmp_path, tmp_path / 'store', extra=full)
    [d] = records(tmp_path / 'store')
    assert (d.parent / 'CURRENT.json').exists()


def test_the_film_tools_data_files_are_kept_with_the_code(tmp_path):
    rec = tmp_path / 'rec'; rec.mkdir()
    render_log.copy_code(str(rec), HERE)
    kept = {p.name for p in (rec / 'code').iterdir()}
    assert {'ngv_bar.npz', 'handheld-motion.json', 'car-hull.json', 'render_film.py'} <= kept and not any(n.startswith('test_') for n in kept)


def test_a_tool_file_too_big_to_keep_is_said_not_skipped_silently(tmp_path, capsys):
    tools = tmp_path / 'tools'; tools.mkdir(); (tools / 'render_log.py').write_text('x'); (tools / 'big.npz').write_bytes(b'0' * (render_log.SOURCE_MAX + 1))
    rec = tmp_path / 'rec'; rec.mkdir()
    render_log.copy_code(str(rec), str(tools))
    assert (rec / 'code' / 'render_log.py').exists() and not (rec / 'code' / 'big.npz').exists()
    assert 'big.npz not kept in code/' in capsys.readouterr().err

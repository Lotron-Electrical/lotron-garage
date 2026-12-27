"""The film runner: fixes go in front of the film script's frame loop, only missing frames are asked for, a failed render fails the run, and the film look changes only what it names."""
import json, os, pytest
import run_film, film_jobs
HERE = os.path.dirname(os.path.abspath(__file__))
def src(n): return open(os.path.join(HERE, n), encoding='utf-8').read()

def test_fixes_run_before_the_frame_loop():
    out = run_film.patched(src('blender_garage.py')); compile(out, 'film', 'exec'); compile(src('film_fixes.py'), 'fixes', 'exec')
    assert out.index('film_fixes.py') < out.index("for f in json.loads(os.environ['GARAGE_FRAMES'])") < out.index('render.render(')

def test_a_changed_film_script_is_refused():
    with pytest.raises(SystemExit): run_film.patched('for f in range(3): pass')

def test_only_missing_frames_are_asked_for(tmp_path):
    for i, end in ((0, b'\xff\xd9'), (1, b''), (3, b'\xff\xd9')): (tmp_path / ('f%05d.jpg' % i)).write_bytes(b'\xff\xd8' + b'x' * 2000 + end)
    job = json.loads(film_jobs.line('orbit', str(tmp_path), 0, 5, 3))[0]
    assert job[2] == [1, 2, 4] and job[3:6] == [1080, 1920, 64]
    for i in range(6): (tmp_path / ('f%05d.jpg' % i)).write_bytes(b'\xff\xd8' + b'x' * 2000 + b'\xff\xd9')
    assert film_jobs.line('orbit', str(tmp_path), 0, 5, 3) == ''

def test_only_a_real_frame_counts_as_home(tmp_path):   # go_film.sh tells the card these are done
    good = b'\xff\xd8' + b'x' * 2000 + b'\xff\xd9'
    for n in ('f00003.jpg', 'f00007-copy.jpg', 'cover.jpg', 'f7.jpg'): (tmp_path / n).write_bytes(good)
    (tmp_path / 'f00004.jpg').write_bytes(good[:-1]); assert film_jobs.home(str(tmp_path)) == [3]
    s = src('go_film.sh'); assert 'film_jobs.home(' in s and s.count('$(home_list) || exit 1') == 2

def test_frames_are_dealt_out_once_each():
    got = run_film.split(list(range(7)), 3); assert sorted(sum(got, [])) == list(range(7)) and len(run_film.split([1], 3)) == 1

def test_film_look_uses_only_known_settings():
    k = json.loads(src('look-film-1220.json')); assert set(k['look']) <= set(json.loads(src('look-round3.json'))) and set(k['fixes']) == {'see_past', 'floor_lift', 'no_rear_white', 'plate', 'keep_colour'} and k['fixes']['plate']['text'] == 'LOTRON' and k['fixes']['no_rear_white'] == 'off'

def test_the_card_packs_only_whole_new_frames(tmp_path, monkeypatch, capsys):
    import film_vm, tarfile
    d = tmp_path / 'orbit-00000'; d.mkdir(); good = b'\xff\xd8' + b'x' * 2000 + b'\xff\xd9'
    for i, data in ((0, good), (1, good), (2, b'x' * 2000)): (d / ('f%05d.jpg' % i)).write_bytes(data)
    monkeypatch.setenv('JOBS', json.dumps([['orbit-00000', 'orbit', [0, 1, 2], 1080, 1920, 64, {}, {}, 1]])); monkeypatch.setenv('HAVE', '[0]')
    class R: stdout = '42\n'
    monkeypatch.setattr(film_vm.subprocess, 'run', lambda *a, **k: R()); monkeypatch.setattr(film_vm.subprocess, 'Popen', lambda *a, **k: pytest.fail('a second render was started'))
    film_vm.main(str(tmp_path), str(tmp_path / 'new.tgz')); assert tarfile.open(tmp_path / 'new.tgz').getnames() == ['f00001.jpg']
    assert capsys.readouterr().out.startswith('FILM running 1')

def test_a_call_that_hangs_is_ended():
    import call_limit, sys, time
    t = time.time(); assert call_limit.call(2, [sys.executable, '-c', 'import time; time.sleep(60)']) == 124 and time.time() - t < 30
    assert call_limit.call(30, [sys.executable, '-c', 'raise SystemExit(3)']) == 3

def test_a_dropped_upload_is_sent_again():
    import shutil, subprocess
    bash = shutil.which('bash') or pytest.skip('no bash here'); line = [l for l in src('go_film.sh').splitlines() if l.startswith('set_up()')]
    assert line, 'go_film.sh has no set_up()'
    def run(fails):
        s = 'n=0; cl() { if [ "$2" = upload ]; then n=$((n+1)); echo up; [ $n -gt %d ]; else echo setup; fi; }\n%s\nset_up; echo rc=$?' % (fails, line[0])
        return subprocess.run([bash, '-c', s], capture_output=True, text=True).stdout.split()
    assert run(0) == ['up', 'setup', 'rc=0'] and run(1) == ['up', 'up', 'setup', 'rc=0'] and run(9) == ['up'] * 3 + ['rc=1']

def test_sheets_name_the_light_jumps(tmp_path):
    import film_sheets
    from PIL import Image
    assert film_sheets.jumps({0: 30, 1: 31, 2: 40, 4: 80}) == [2]
    d = tmp_path / 'fr'; d.mkdir()
    for f, g in ((0, 60), (1, 60), (2, 120), (30, 60)): Image.new('RGB', (1080, 1920), (g,) * 3).save(d / ('f%05d.jpg' % f))
    film_sheets.main(str(d), str(tmp_path / 'x')); assert (tmp_path / 'x-every-second-0-29s.jpg').exists() and (tmp_path / 'x-light-steps.jpg').exists()
    Image.new('RGB', (540, 960)).save(d / 'f00003.jpg')
    with pytest.raises(SystemExit): film_sheets.main(str(d), str(tmp_path / 'x'))

def test_the_card_is_sent_every_tool_the_film_calls():   # go_film.sh named setup_vm.py, and it was never kept with the tools
    import re
    names = set(re.findall(r'[a-z_]+\.py', src('go_film.sh'))) | {'blender_garage.py', 'render_log.py', 'run_film.py', 'film_fixes.py', 'real_look.py', 'look-round3.json', 'look-real-1222.json'}
    assert 'setup_vm.py' in names and not [n for n in sorted(names) if not os.path.exists(os.path.join(HERE, n))]

def test_a_cut_off_frame_is_set_aside_before_blender_starts(tmp_path, monkeypatch):   # Blender keeps any file already there
    import film_vm, real_look
    look, fixes = real_look.load(); d = tmp_path / 'orbit-00000'; d.mkdir(); (d / 'f00000.jpg').write_bytes(b'\xff\xd8' + b'x' * 2000 + b'\xff\xd9'); (d / 'f00001.jpg').write_bytes(b'x' * 2000); (d / 'f00002.jpg').write_bytes(b'\xff\xd8tiny\xff\xd9'); (d / 'f00003.jpg').mkdir(); seen = []
    def start(*a, **k): seen.append(sorted(n for n in os.listdir(d) if n.endswith('.jpg'))); raise KeyboardInterrupt
    b = tmp_path / 'b'; b.mkdir(); (b / 'look-round3.json').write_text(src('look-round3.json')); (b / 'blender_garage.py').write_text(src('blender_garage.py'), encoding='utf-8')
    monkeypatch.setattr(run_film, 'OUT', str(tmp_path)); monkeypatch.setattr(run_film, 'B', str(b)); monkeypatch.setattr(run_film, 'open', lambda p, m='r', **k: open(tmp_path / 'log' if str(p).startswith('/content/') else p, m, **dict({'encoding': 'utf-8'}, **k)), raising=False)
    monkeypatch.setattr(run_film.subprocess, 'Popen', start)
    def go(look_, name='orbit-00000'): monkeypatch.setenv('JOBS', json.dumps([[name, 'orbit', [0, 1, 2, 3], 1080, 1920, 64, look_, fixes, 1]])); run_film.main()
    with pytest.raises(SystemExit): go(dict(look, haze=0.01))
    assert len(os.listdir(d)) == 4 and not seen   # a refused look clears nothing
    for bad in ('../orbit-00000', '..', '', 'keep', 'wander-00000'):
        with pytest.raises(SystemExit) as e: go(look, bad)
        assert 'not a render folder' in str(e.value) and len(os.listdir(d)) == 4
    with monkeypatch.context() as m:   # a frame that cannot be read is no cut-off frame: stop, move nothing
        def no(p): raise PermissionError(p)
        m.setattr(film_vm, 'marks', no)
        with pytest.raises(SystemExit) as e: go(look)
        assert 'cannot check' in str(e.value) and len(os.listdir(d)) == 4 and not seen and film_vm.whole(str(d / 'f00000.jpg')) is False
    with pytest.raises(KeyboardInterrupt): go(look)
    assert seen == [['f00000.jpg', 'f00002.jpg', 'f00003.jpg']]
    (d / 'f00001.jpg').write_bytes(b'second'); pytest.raises(KeyboardInterrupt, go, look)
    assert sorted(p.read_bytes()[:6] for p in d.glob('f00001.*.cut')) == [b'second', b'xxxxxx']   # both cut-off copies are still there

def test_only_a_whole_film_is_finished(tmp_path):   # frame 7 missing, 9 cut off, 1800 not in the film
    import shutil, subprocess
    bash = shutil.which('bash') or pytest.skip('no bash here'); good = b'\xff\xd8' + b'x' * 2000 + b'\xff\xd9'
    for n in ('finish_film.sh', 'film_vm.py'): shutil.copy(os.path.join(HERE, n), tmp_path)
    (tmp_path / 'film_sheets.py').write_text("raise SystemExit('SHEETS REACHED')"); d = tmp_path / 'frames-orbit'; d.mkdir()
    for i in range(1801):
        if i != 7: (d / ('f%05d.jpg' % i)).write_bytes(good if i != 9 else good[:-1])
    def go(): return subprocess.run([bash, 'finish_film.sh', 'orbit', '.'], cwd=tmp_path, capture_output=True, text=True)
    r = go(); assert r.returncode and 'FINISH REFUSED: 3 frames' in r.stdout
    for i in (7, 9): (d / ('f%05d.jpg' % i)).write_bytes(good)
    assert 'FINISH REFUSED: 1 frames' in go().stdout
    (d / 'f01800.jpg').unlink(); assert 'SHEETS REACHED' in go().stderr

@pytest.mark.parametrize('data,ok', [(b'\xff\xd8x\xff\xd9', True), (b'\xff\xd9', False), (b'\xff\xd8', False), (b'x' * 2000 + b'\xff\xd9', False), (b'\xff\xd8' + b'x' * 2000, False), (b'', False)])
def test_a_frame_is_whole_only_with_both_jpg_marks(data, ok, tmp_path):
    import film_vm
    p = tmp_path / 'f.jpg'; p.write_bytes(data); assert film_vm.whole(str(p)) is ok and film_vm.whole(str(tmp_path)) is False

def test_no_card_is_taken_without_the_car_and_the_room(tmp_path):
    import re, shutil, subprocess
    bash = shutil.which('bash') or pytest.skip('no bash here'); colab = tmp_path / 'colab'
    if os.name == 'nt': pytest.skip('the stand-in for Colab is a shell script')
    for n in ('go_film.sh', 'call_limit.py', 'film_jobs.py', 'film_vm.py', 'real_look.py', 'look-round3.json', 'look-real-1222.json'): shutil.copy(os.path.join(HERE, n), tmp_path)
    def card(up): colab.write_text('#!/bin/sh\necho "$1" >> "%s/calls"\n[ "$1" = sessions ] && echo "%s" && exit 0\nexit 1\n' % (tmp_path, '[garage] up' if up else '')); colab.chmod(0o755)
    def go():
        (tmp_path / 'calls').write_text('')
        r = subprocess.run([bash, 'go_film.sh', 'orbit', '0', '3'], cwd=tmp_path, capture_output=True, text=True, env=dict(os.environ, COLAB=str(colab), WAIT='0', STALL='99'), timeout=100); assert r.returncode == 1; return r.stdout, (tmp_path / 'calls').read_text().split()
    kit = ['r34-plain.glb', 'decor2.glb', 'decor2.json', 'tex', 'amp.json', 'gain.json', 'cells.json', 'calm.json']
    assert set(re.findall(r"B \+ '/([\w.-]+)'", src('run_film.py'))) - {'bg_film.py', 'blender_garage.py', 'look-round3.json'} <= set(kit)   # all that run_film.py opens
    card(False)
    for n in kit:
        out, calls = go(); assert 'STOPPED: %s is not in this folder' % n in out and 'new' not in calls and calls.count('download') == 3   # a card that only looked gone is still asked for its frames
        (tmp_path / n).mkdir() if n == 'tex' else (tmp_path / n).write_text('x')
    s = src('go_film.sh'); (tmp_path / 'go_film.sh').write_text(s.replace('STALL=${STALL:-1500}', 'STALL=-1')); out, calls = go(); assert 'is not in this folder' not in out and 'new' in calls
    (tmp_path / 'tex').rmdir(); card(True); out, calls = go(); assert 'is not in this folder' not in out and 'download' in calls   # a card at work needs none of it

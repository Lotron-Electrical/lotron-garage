"""Two film runs at once never touch each other's cards. On 2026-12-19 18:11 one film's clean-up deleted the other film's last
card mid render and 200 frames were lost (wander 400-599). Both runs here go through the real main(); only RunPod, ssh and the
clock are fakes, so nothing is rented. Run: python -m pytest tools/film/test_pod_render.py"""
import json, os, sys, tarfile, threading, time, types
import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
# the fleet's RunPod client lives on one PC only: a stand-in, so these tests run anywhere and can never reach the real account
sys.modules['suite_offsite'] = types.SimpleNamespace(Api=None, api_key=lambda: 'fake', ssh_key=lambda: 'fake')
import pod_render as pr  # noqa: E402

REAL_SLEEP = time.sleep
CARD_RECORD = {'status': 'ok', 'exit': 0, 'started': '2026-12-20T07:00:00+00:00', 'ended': '2026-12-20T07:30:00+00:00', 'runtime_s': 1800, 'host': 'card',
               'script': '/root/b/blender_garage.py', 'script_source': 'FPS = 30\n', 'settings': {'env': {'GARAGE_LOOK': '{"haze":0.3}'}, 'argv': ['a']}}


def filed(tmp): return [(json.loads(p.read_text()), p.parent) for p in (tmp / 'store' / 'garage-film').glob('*/record.json')]


class Account:
    """One RunPod account, shared by every run on it, like the real one."""
    def __init__(self):
        self.live, self.deleted, self.lose_reply, self.n, self.lock = {}, [], set(), 0, threading.Lock()

    def balance(self): return 50.0

    def pods(self):
        with self.lock: return [dict(p) for p in self.live.values()]

    def create(self, name, pub, **k):
        with self.lock:
            self.n += 1; pid = 'pod%d' % self.n
            self.live[pid] = {'id': pid, 'name': name, 'costPerHr': 0.5, 'publicIp': pid, 'portMappings': {'22': 22}}
            if any(name.endswith(r) for r in self.lose_reply): return None, 'HTTP 0 timed out'   # made, but the answer never came back
            return dict(self.live[pid]), ''

    def get(self, pid):
        with self.lock: return (200, dict(self.live[pid])) if pid in self.live else (404, 'gone')

    def delete(self, pid):
        with self.lock: self.live.pop(pid, None); self.deleted.append(pid)
        return True

    def id_of(self, rng): return next((p['id'] for p in self.pods() if p['name'].endswith(rng)), None)


@pytest.fixture
def rig(tmp_path, monkeypatch):
    acct, gate = Account(), threading.Event()   # gate: the wander film's render finishes only once this is set
    (tmp_path / 'key.pub').write_text('ssh-ed25519 fake')
    bundle = tmp_path / 'bundle'; bundle.mkdir()
    monkeypatch.setenv('RENDER_RECORDS', str(tmp_path / 'store'))
    for n in ('blender_garage.py', 'render_log.py', 'r34-plain.glb', 'gain.json', 'film_fixes.py', 'plate-film.json', 'BarlowCondensed-Medium.ttf'): (bundle / n).write_text('x')

    def fake_run(cmd, timeout):
        line = ' '.join(cmd)
        host = next(c for c in cmd if 'root@' in c).split('root@')[1].split(':')[0]
        if acct.get(host)[0] != 200: return 255, 'Connection refused'
        if 'echo RC=' in line and 'render.rc' in line and host == acct.id_of('400-599') and not gate.is_set(): return 1, ''
        if cmd[0] == 'scp' and cmd[-1].endswith('.tgz') and 'root@' not in cmd[-1]:
            f0, f1 = (int(x) for x in os.path.basename(cmd[-1])[4:-4].split('-'))
            src = tmp_path / ('frames-' + host) / 'out'; src.mkdir(parents=True)
            for f in range(f0, f1 + 1): (src / ('f%05d.jpg' % f)).write_text('x')
            (src / 'render-record.json').write_text(json.dumps(CARD_RECORD))      # what blender_garage.py leaves beside its frames
            with tarfile.open(cmd[-1], 'w:gz') as t: t.add(src, arcname='out')
        if cmd[0] == 'scp' and cmd[-1].endswith('render-record.json'): open(cmd[-1], 'w').write(json.dumps(CARD_RECORD))
        return 0, 'RC=0'

    monkeypatch.setattr(pr, 'run', fake_run)
    monkeypatch.setattr(pr.time, 'sleep', lambda s: REAL_SLEEP(0.01))
    monkeypatch.setattr(pr.so, 'Api', lambda key: acct)
    monkeypatch.setattr(pr.so, 'api_key', lambda: 'fake')
    monkeypatch.setattr(pr.so, 'ssh_key', lambda: tmp_path / 'key')

    def film(name, rng):
        """main() as one film run: {'code': exit code}, and its thread"""
        res = {}
        def go():
            try: pr.main()
            except SystemExit as e: res['code'] = e.code
        monkeypatch.setattr(sys, 'argv', ['pod_render.py', '--bundle', str(bundle), '--out', str(tmp_path / name), '--ranges', rng,
                                          '--cap-usd', '5', '--ledger', str(tmp_path / (name + '.jsonl')), '--gpu', 'X', '--stock-wait', '0.05', '--env', 'GARAGE_GAIN=BUNDLE/gain.json'])
        before = acct.n
        th = threading.Thread(target=go, daemon=True); th.start()
        t0 = time.time()
        while acct.n == before and time.time() - t0 < 10: REAL_SLEEP(0.01)   # argv is read by now, the next film may set its own
        return res, th
    yield acct, gate, film, tmp_path
    gate.set()


def test_a_finished_run_leaves_the_other_runs_card_alone(rig):
    acct, gate, film, tmp = rig
    wander, wt = film('wander', '400-599'); card = acct.id_of('400-599')
    orbit, ot = film('orbit', '1000-1199')
    ot.join(20); assert orbit == {'code': 0}
    assert card not in acct.deleted, "the orbit run deleted the wander run's card"
    gate.set(); wt.join(20)
    assert wander == {'code': 0}
    assert len(list((tmp / 'wander' / 'pod-400-599' / 'out').glob('f*.jpg'))) == 200
    assert acct.pods() == []


def test_a_run_still_clears_its_own_card_when_the_create_answer_is_lost(rig):
    """The end sweep exists for this: the card is up and billing but its id never reached the run."""
    acct, gate, film, tmp = rig
    wander, wt = film('wander', '400-599'); card = acct.id_of('400-599')
    acct.lose_reply.add('1000-1199')
    orbit, ot = film('orbit', '1000-1199')
    ot.join(20); assert orbit == {'code': 1}
    assert [p['id'] for p in acct.pods()] == [card], "only the wander run's card may be left"
    gate.set(); wt.join(20); assert wander == {'code': 0}


def test_a_run_leaves_an_export_card_alone(rig):
    """pod_export.py names its cards from the same PREFIX."""
    acct, gate, film, tmp = rig
    export = acct.create(pr.PREFIX + 'export-gpu', 'k')[0]['id']
    orbit, ot = film('orbit', '1000-1199')
    ot.join(20); assert orbit == {'code': 0}
    assert [p['id'] for p in acct.pods()] == [export]


def test_a_lost_create_answer_never_starts_a_second_card(rig):
    """Each retry after a lost answer would be one more card billing outside the cap."""
    acct, gate, film, tmp = rig
    acct.lose_reply.add('1000-1199')
    orbit, ot = film('orbit', '1000-1199')
    ot.join(20); assert orbit == {'code': 1}
    assert acct.n == 1 and acct.pods() == []


def test_a_cards_settings_come_home_before_it_is_deleted(rig):
    acct, gate, film, tmp = rig
    orbit, ot = film('orbit', '1000-1199')
    ot.join(20); assert orbit == {'code': 0}
    [(rec, d)] = filed(tmp)
    assert rec['settings'] == CARD_RECORD['settings'] and rec['host'] == 'card' and rec['outputs']['frames'] == 200
    assert (d / 'script.py').exists() and (d / 'inputs' / 'GARAGE_GAIN-gain.json').exists()
    assert (d / 'inputs' / 'CAR-r34-plain.glb').exists() and (d / 'code' / 'blender_garage.py').exists()      # no git on a card: the code itself is kept
    assert not (d.parent / 'CURRENT.json').exists()      # a card's own paths are never the settings the next render starts from


def test_a_bundle_without_the_recorder_rents_nothing(rig):
    acct, gate, film, tmp = rig
    os.remove(tmp / 'bundle' / 'render_log.py')
    assert 'render_log.py' in pr.missing(str(tmp / 'bundle'), [])


def export(tmp, monkeypatch, html):
    import subprocess
    import pod_export
    repo = tmp / 'repo'; (repo / 'tools' / 'film').mkdir(parents=True); (repo / 'index.html').write_text(html); (tmp / 'song.mp3').write_text('x')
    (repo / 'tools' / 'film' / 'render_log.py').write_text('sent')
    for c in (['init', '-q'], ['add', '.'], ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x']): subprocess.run(['git', '-C', str(repo)] + c, check=True)
    (repo / 'tools' / 'film' / 'render_log.py').write_text('edited after the commit, never sent')
    monkeypatch.setattr(sys, 'argv', ['pod_export.py', '--repo', str(repo), '--song', str(tmp / 'song.mp3'), '--out', str(tmp / 'exp'), '--ledger', str(tmp / 'exp.jsonl'), '--gpu', 'X', '--variant', 'gpu=--x'])
    with pytest.raises(SystemExit) as e: pod_export.main()
    return e.value.code


def test_an_export_leaves_another_exports_card_alone(rig, monkeypatch):
    acct, gate, film, tmp = rig
    other = acct.create(pr.PREFIX + 'export-gpu', 'k')[0]['id']
    assert export(tmp, monkeypatch, '<script>window.__film=()=>1</script>') == 0
    assert [p['id'] for p in acct.pods()] == [other]
    [(rec, d)] = filed(tmp); assert rec['settings'] == CARD_RECORD['settings']      # the export's settings came home too
    assert (d / 'code' / 'render_log.py').read_text() == 'sent'      # the code the card got, not the working tree's later edit
    assert not (d.parent / 'CURRENT.json').exists()


def test_an_export_of_a_page_without_film_hooks_rents_nothing(rig, monkeypatch):
    acct, gate, film, tmp = rig
    assert 'no film hooks' in str(export(tmp, monkeypatch, '<html></html>')) and acct.n == 0

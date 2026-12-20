"""Render garage-film frames on rented RunPod GPUs (Lloyd 2026-12-19 15:17 "Yes" to up to US$10 for both garage films).
One pod per frame range: make it, copy the scene bundle, install Blender, render blender_garage.py over the range, bring the
frames home, delete the pod and prove it gone. Every dollar is logged to <ledger> and the cap is enforced across all pods.

usage: python pod_render.py --bundle <dir> --out <frames dir> --ranges 0-899,900-1799 --cap-usd 10 --ledger <jsonl>
          [--gpu "NVIDIA GeForce RTX 4090"] [--env KEY=VALUE ...] [--spp 128]
  the bundle holds: blender_garage.py, render_log.py (each card's settings record comes home and is filed), r34-plain.glb, film_fixes.py, plate-film.json and
  BarlowCondensed-Medium.ttf (the number plate; not with GARAGE_FIXES={}), amp.json, tex/ (show_tex.py frames), optionally cam.json, for the walked
  films also cam_path.py and WALK_FILES below; GARAGE_* paths in
  --env are relative to the bundle (they are rewritten to the pod's copy).
Resource cost: one pod per range (bounded by --ranges, at most 16); one ssh/scp at a time per pod (subprocess, ends with it);
  a thread per pod; spend bounded by --cap-usd (all pods stopped at 95% of it). Nothing left running: every pod is deleted in a
  finally block and the final pod list is checked for any this run made (never another run's).
Failure modes: create refused (no stock / HTTP error) -> that range is logged and skipped, exit 1 at the end naming it; pod not
  ready in 10 min -> deleted, range skipped; Blender install or render fails -> its log is pulled, pod deleted, range skipped;
  cap reached -> every pod deleted, partial frames kept, exit 2; ctrl-c -> pods deleted."""
import argparse, json, os, shlex, subprocess, sys, tarfile, threading, time, uuid
sys.path.insert(0, r'C:/Users/Lloyd Gibbs/Claude Projects/voice-claude/chief-home/bin')
import suite_offsite as so   # the fleet's one RunPod client (REST v2, SECURE cloud only)
import reel, render_log

BLENDER_URL = 'https://download.blender.org/release/Blender4.1/blender-4.1.1-linux-x64.tar.xz'
PREFIX = 'vc-garagefilm-'
SSH = ['-i', str(so.ssh_key()), '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=20', '-o', 'ServerAliveInterval=30']
NOW = time.time

WALK_FILES = ('cam_path.py', 'cam_walk.py', 'options.py', 'ngv_bar.py', 'ngv_bar.npz', 'boulders.py', 'aquarium.py', 'plant.py', 'plant_draw.py', 'car-hull.json', 'handheld-motion.json', 'gain.json')
def no_fixes(env):
    """GARAGE_FIXES is an empty JSON object: blender_garage.py draws no plate, so the card needs none of its files"""
    v = (env.get('GARAGE_FIXES') or '').strip()
    try: return bool(v) and json.loads(v) == {}
    except ValueError: return False
def missing(bundle, env):
    """what the render will open that the bundle lacks: asked before a card is rented"""
    env = dict(env); need = ['blender_garage.py', 'render_log.py', 'r34-plain.glb'] + [v.split('BUNDLE/', 1)[1] for v in env.values() if 'BUNDLE/' in v]
    if not no_fixes(env): need += ['film_fixes.py', 'plate-film.json', 'BarlowCondensed-Medium.ttf']   # the Lotron number plate every film wears (blender_garage.py film_fixes_here)
    if env.get('GARAGE_PATH'): need.append('cam_path.py')
    if env.get('GARAGE_PATH', '').endswith('-walk'): need += WALK_FILES + (() if env.get('GARAGE_DECOR') else ('decor.glb (GARAGE_DECOR is not set)',))
    if env.get('GARAGE_DECOR'): need += ['plant.py', 'plant_draw.py', env['GARAGE_DECOR'].split('BUNDLE/', 1)[-1].rsplit('.', 1)[0] + '.json']
    if env.get('GARAGE_ENGINE') == 'eevee': need.append('eevee_draft.py')
    look = json.loads(env.get('GARAGE_LOOK') or '{}')
    if look.get('rock_wall') or look.get('bars') or look.get('aquarium'): need += ['options.py', 'ngv_bar.py', 'ngv_bar.npz', 'boulders.py', 'aquarium.py']
    return sorted({n for n in need if not os.path.exists(os.path.join(bundle, n))})

class Spend:
    def __init__(self, cap, ledger):
        self.cap, self.ledger, self.lock, self.pods = cap, ledger, threading.Lock(), {}   # id -> [rate, start, end]
        self.prefix = PREFIX + uuid.uuid4().hex[:12] + '-'   # in the name of every card this run makes; no other run has it
    def log(self, **row):
        row['at'] = time.strftime('%Y-%m-%d %H:%M:%S')
        with self.lock, open(self.ledger, 'a', encoding='utf-8') as f: f.write(json.dumps(row) + '\n')
    def start(self, pid, rate):
        with self.lock: self.pods[pid] = [float(rate or 0), NOW(), None]
    def stop(self, pid):
        with self.lock:
            if pid in self.pods and self.pods[pid][2] is None: self.pods[pid][2] = NOW()
    def total(self):
        with self.lock: return sum(r * ((e or NOW()) - s) / 3600 for r, s, e in self.pods.values())

def run(cmd, timeout):
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        return p.returncode, (p.stdout + p.stderr)[-3000:]
    except subprocess.TimeoutExpired:
        return 124, 'timeout %ss' % timeout

def ssh(pod, script, timeout=3600):
    return run(['ssh'] + SSH + ['-p', str(pod['portMappings']['22']), 'root@' + pod['publicIp'], script], timeout)

def detached(pod, script, marker, timeout, poll=20, stop=None):
    """Run script on the pod under nohup, writing <marker> with its exit code; poll with short ssh calls. (rc, tail of log)."""
    body = script.replace("'", "'\\''")
    rc, out = ssh(pod, f"rm -f {marker}; nohup bash -c '{body}; echo $? > {marker}' > {marker}.log 2>&1 < /dev/null & echo started", 120)
    if rc: return rc, out
    t0 = time.time()
    while time.time() - t0 < timeout:
        if stop is not None and stop.is_set(): return 130, 'stopped'
        time.sleep(poll)
        rc, out = ssh(pod, f'test -e {marker} && echo RC=$(cat {marker}) && tail -c 400 {marker}.log', 60)
        if rc == 0 and 'RC=' in out:
            code = out.split('RC=', 1)[1].split()[0]
            return (0 if code == '0' else int(code) if code.isdigit() else 1), out
    return 124, 'timeout'

def scp(pod, src, dst, timeout=1800):
    return run(['scp'] + SSH + ['-P', str(pod['portMappings']['22']), src, dst], timeout)

def create_card(api, name, pub, gpus, wait, stop, **kw):
    """(card, why, gpu). Only 'no stock' tries again: the next card at once, the whole ladder every 30 s for <wait> s. Any other answer ends
    it: the card may be up with its reply lost, so asking again would start a second one billing outside the cap. One found by name is deleted."""
    why, t0 = 'not asked', NOW()
    while NOW() - t0 < wait and not stop.is_set():
        for g in gpus.split('|'):
            pod, why = api.create(name, pub, flavor='gpu:' + g, cloud='SECURE', disk=40, **kw)
            if pod: return pod, '', g
            if 'no longer any instances' not in why and 'available' not in why:
                for p in api.pods() or []:
                    if p.get('name') == name: api.delete(p['id'])
                return None, why, g
        time.sleep(30)
    return None, why, None

def one(api, spend, a, rng, bundle_tar, results, stop):
    f0, f1 = rng; name = '%s%d-%d' % (spend.prefix, f0, f1); pid = None
    def note(**k): spend.log(range=f'{f0}-{f1}', pod=pid, **k); print(f'[{f0}-{f1}]', k, flush=True)
    try:
        pub = open(str(so.ssh_key()) + '.pub', encoding='utf-8').read().strip()
        pod, why, gpu = create_card(api, name, pub, a.gpu, a.stock_wait, stop, vcpus=8)
        if not pod: note(step='create', ok=False, why=why); results[rng] = 'create refused: ' + why; return
        pid = pod['id']; spend.start(pid, pod.get('costPerHr')); note(step='create', ok=True, gpu=gpu, rate=pod.get('costPerHr'))
        t0 = NOW()
        while NOW() - t0 < 600 and not stop.is_set():
            st, p = api.get(pid)
            if st == 200 and isinstance(p, dict) and p.get('publicIp') and (p.get('portMappings') or {}).get('22'):
                rc, _ = ssh(p, 'echo up', 60)
                if rc == 0: pod = p; break
            time.sleep(10)
        else:
            note(step='ready', ok=False); results[rng] = 'not ready in 10 min'; return
        note(step='ready', ok=True, secs=round(NOW() - t0))
        my_tar = bundle_tar
        if a.tex_per_range:   # this card's own show frames only: a 1800-frame bundle to every card was the slow part (upload)
            my_tar = bundle_tar.replace('.tgz', f'-{f0}-{f1}.tgz')
            with tarfile.open(my_tar, 'w:gz') as t:
                for e in os.listdir(a.bundle):
                    if e != 'tex': t.add(os.path.join(a.bundle, e), arcname=e)
                t.add(os.path.join(a.bundle, 'tex', 'box.json'), arcname='tex/box.json')
                for f in range(f0, f1 + 1): t.add(os.path.join(a.bundle, 'tex', 's%05d.png' % f), arcname='tex/s%05d.png' % f)
        rc, out = scp(pod, my_tar, 'root@%s:/root/bundle.tgz' % pod['publicIp'])
        if rc: note(step='upload', ok=False, out=out[-300:]); results[rng] = 'upload failed'; return
        env = ' '.join('%s=%s' % (k, shlex.quote(v.replace('BUNDLE', '/root/b'))) for k, v in a.env)
        setup = ('set -e; mkdir -p /root/b && tar xzf /root/bundle.tgz -C /root/b; '
                 'apt-get update -qq >/dev/null && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq libxi6 libxrender1 libgl1 libsm6 libxkbcommon0 libxxf86vm1 libxfixes3 libegl1 xz-utils >/dev/null; '
                 f'cd /root && (test -d blender || (wget -q {BLENDER_URL} -O bl.tar.xz && mkdir blender && tar xf bl.tar.xz -C blender --strip-components 1)); echo SETUP-OK')
        rc, out = detached(pod, setup.replace('set -e; ', ''), '/root/setup.rc', 1800, stop=stop); note(step='setup', ok=rc == 0, secs=round(NOW() - t0), out=out[-200:])
        if rc: results[rng] = 'setup failed'; return
        r0 = NOW()
        cmd = f'cd /root/b && env {env} /root/blender/blender -b --python-exit-code 1 -P blender_garage.py -- r34-plain.glb /root/out {f0} {f1} {reel.W} {reel.H} {a.spp} > /root/render.log 2>&1'
        rc, out = detached(pod, cmd, '/root/render.rc', 6 * 3600, stop=stop)
        out = ('RC=0 ' if rc == 0 else 'RC=%s ' % rc) + out
        n = f1 - f0 + 1; secs = NOW() - r0
        note(step='render', ok='RC=0' in out, secs=round(secs), s_per_frame=round(secs / n, 2), out=out[-300:])
        ssh(pod, 'cd /root && tar czf out.tgz out render.log', 600)
        os.makedirs(a.out, exist_ok=True); tgz = os.path.join(a.out, f'pod-{f0}-{f1}.tgz')
        rc, o2 = scp(pod, 'root@%s:/root/out.tgz' % pod['publicIp'], tgz)
        if rc == 0:
            old = os.path.join(a.out, f'pod-{f0}-{f1}', 'out', 'render-record.json')
            if os.path.exists(old): os.remove(old)      # an earlier run's record is never filed as this one's
            with tarfile.open(tgz) as t: t.extractall(os.path.join(a.out, f'pod-{f0}-{f1}'), filter='data')
        home = os.path.join(a.out, f'pod-{f0}-{f1}')
        got = len([x for x in os.listdir(os.path.join(home, 'out')) if x.endswith('.jpg')]) if rc == 0 and os.path.isdir(os.path.join(home, 'out')) else 0
        if rc == 0:
            sent = [(k, os.path.join(a.bundle, v.split('BUNDLE/', 1)[1])) for k, v in a.env if 'BUNDLE/' in v] + [('CAR', os.path.join(a.bundle, 'r34-plain.glb'))]
            kept = render_log.keep_card_record(os.path.join(home, 'out'), os.path.join(home, 'render.log'), f'card-{f0}-{f1}', sent, code=a.bundle)
            note(step='record', ok=bool(kept), record=kept)
        note(step='download', ok=got == n, frames=got); results[rng] = 'ok' if got == n else f'{got} of {n} frames'
    except Exception as e:
        note(step='error', ok=False, why=repr(e)[:300]); results[rng] = 'error'
    finally:
        if pid:
            gone = api.delete(pid); spend.stop(pid); note(step='delete', ok=bool(gone), spent_total=round(spend.total(), 3))

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--bundle', required=True); ap.add_argument('--out', required=True)
    ap.add_argument('--ranges', required=True); ap.add_argument('--cap-usd', type=float, required=True); ap.add_argument('--ledger', required=True)
    ap.add_argument('--gpu', default='NVIDIA GeForce RTX 4090|NVIDIA GeForce RTX 5090|NVIDIA L40S|NVIDIA RTX 6000 Ada Generation|NVIDIA GeForce RTX 3090|NVIDIA RTX A6000|NVIDIA RTX A5000|NVIDIA L4')   # tried in order on every create (Joe 15:30: next card the same minute)
    ap.add_argument('--stock-wait', type=float, default=1800)
    ap.add_argument('--tex-per-range', action='store_true', help='send each card only its own range of show frames'); ap.add_argument('--spp', type=int, default=128)
    ap.add_argument('--env', action='append', default=[], type=lambda s: tuple(s.split('=', 1)))
    a = ap.parse_args()
    rngs = [tuple(int(x) for x in r.split('-')) for r in a.ranges.split(',')]
    if len(rngs) > 24: sys.exit('at most 24 pods')
    lack = missing(a.bundle, a.env)
    if lack: sys.exit('bundle lacks ' + ', '.join(lack))
    api = so.Api(so.api_key()); spend = Spend(a.cap_usd, a.ledger)
    os.makedirs(a.out, exist_ok=True); tgz = os.path.join(a.out, 'bundle.tgz')
    if not a.tex_per_range:
        with tarfile.open(tgz, 'w:gz') as t: t.add(a.bundle, arcname='.')
    spend.log(step='start', ranges=a.ranges, cap=a.cap_usd, gpu=a.gpu, balance=api.balance())
    results, stop, ths = {}, threading.Event(), []
    try:
        for r in rngs:
            th = threading.Thread(target=one, args=(api, spend, a, r, tgz, results, stop), daemon=True); th.start(); ths.append(th)
        while any(t.is_alive() for t in ths):
            time.sleep(15)
            if spend.total() >= 0.95 * a.cap_usd and not stop.is_set():
                stop.set(); spend.log(step='cap', spent=round(spend.total(), 3))
        for t in ths: t.join(900)
    finally:
        # this run's cards only: the account is shared, and on 2026-12-19 a sweep by PREFIX deleted another film's card mid render
        left = [p for p in (api.pods() or []) if str(p.get('name', '')).startswith(spend.prefix)]
        for p in left: api.delete(p['id'])
        left = [p for p in (api.pods() or []) if str(p.get('name', '')).startswith(spend.prefix)]
        spend.log(step='end', spent=round(spend.total(), 3), pods_left=len(left), results={f'{k[0]}-{k[1]}': v for k, v in results.items() if k and k[0] != 'rc'})
    bad = [k for k, v in results.items() if k[0] != 'rc' and v != 'ok']
    sys.exit(2 if stop.is_set() else 1 if bad else 0)

if __name__ == '__main__': main()

"""Run the garage page's show + camera export (render_film.py FILM_CAMONLY + FILM_SHOW_EXPORT) on a rented pod instead of the PC.
Why: 2026-12-19 15:40 the PC sat at 100% CPU from other jobs and the page export stalled twice (steps 840 and 240), holding up
every remaining film frame (Lloyd 15:39 "I don't want to wait 7 hours"). A pod has its own cores.
usage: python pod_export.py --repo <worktree> --song <mp3> --out <dir> --ledger <jsonl> [--mode wander] [--frames 1800]
          [--variant 'name=FILM_ARGS' ...]   one pod per variant (browser flags), the first good export wins, all pods deleted
Resource cost: one pod per variant (default 2); a thread each; one ssh/scp at a time per pod; every pod deleted in finally.
Failure modes: page without the film hooks -> refused before a card is rented; no stock -> next card on the ladder, then retry every
  30 s for 20 min; any other create error -> that variant stops; setup/export fails -> its log is
  pulled to <out>/<variant>.log, pod deleted; no variant succeeds -> exit 1."""
import argparse, os, subprocess, sys, tarfile, threading, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pod_render as pr
import preflight, reel, render_log
so = pr.so

def sent_tools(tgz, dest):
    """tools/film out of the archive the cards are sent: the code that ran, not the working tree (it can hold edits HEAD has not)."""
    import shutil, tarfile
    shutil.rmtree(dest, ignore_errors=True); os.makedirs(dest)
    with tarfile.open(tgz) as t:
        for m in t.getmembers():
            rest = m.name[len('repo/tools/film/'):]
            if m.isfile() and m.name.startswith('repo/tools/film/') and rest and '/' not in rest:
                with t.extractfile(m) as src, open(os.path.join(dest, rest), 'wb') as out: shutil.copyfileobj(src, out)
    return dest


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--repo', required=True); ap.add_argument('--song', required=True)
    ap.add_argument('--out', required=True); ap.add_argument('--ledger', required=True); ap.add_argument('--mode', default='wander')
    ap.add_argument('--frames', type=int, default=1800)
    ap.add_argument('--variant', action='append', default=[])
    ap.add_argument('--gpu', default='NVIDIA GeForce RTX 4090|NVIDIA GeForce RTX 5090|NVIDIA L40S|NVIDIA RTX 6000 Ada Generation|NVIDIA GeForce RTX 3090|NVIDIA RTX A6000')
    a = ap.parse_args()
    variants = [tuple(v.split('=', 1)) for v in a.variant] or [('swiftshader', '--use-angle=swiftshader --enable-unsafe-swiftshader'), ('gpu', '--use-angle=vulkan --enable-gpu --ignore-gpu-blocklist')]
    page = subprocess.run(['git', '-C', a.repo, 'show', 'HEAD:index.html'], capture_output=True, encoding='utf-8', errors='replace').stdout   # what the card will get
    if not preflight.has_hooks(page): sys.exit('refused, no card rented: ' + preflight.NO_HOOKS)
    os.makedirs(a.out, exist_ok=True); tgz = os.path.join(a.out, 'repo.tgz')
    subprocess.run(['git', '-C', a.repo, 'archive', '--format=tar.gz', '--prefix=repo/', '-o', tgz, 'HEAD'], check=True)
    sent = sent_tools(tgz, os.path.join(a.out, 'sent-tools'))      # the film tools as the cards get them, for each record's code/
    api = so.Api(so.api_key()); spend = pr.Spend(1e9, a.ledger); won = threading.Event(); res = {}
    mine = spend.prefix + 'export-'   # this run's cards only: a sweep by the shared prefix deleted another run's
    pub = open(str(so.ssh_key()) + '.pub', encoding='utf-8').read().strip()
    def one(vname, flags):
        pid = None
        def note(**k): spend.log(range='export-' + vname, pod=pid, **k); print('[export-%s]' % vname, k, flush=True)
        try:
            pod, why, _ = pr.create_card(api, mine + vname, pub, a.gpu, 1200, won, vcpus=16)
            if not pod: note(step='create', ok=False, why=why); return
            pid = pod['id']; spend.start(pid, pod.get('costPerHr')); note(step='create', ok=True, rate=pod.get('costPerHr'))
            while not won.is_set():
                st, p = api.get(pid)
                if st == 200 and p.get('publicIp') and (p.get('portMappings') or {}).get('22') and pr.ssh(p, 'echo up', 60)[0] == 0: pod = p; break
                time.sleep(10)
            for src, dst in ((tgz, '/root/repo.tgz'), (a.song, '/root/song.mp3')):
                rc, out = pr.scp(pod, src, 'root@%s:%s' % (pod['publicIp'], dst))
                if rc: note(step='upload', ok=False, out=out[-200:]); return
            rc, out = pr.detached(pod, 'cd /root && tar xzf repo.tgz && pip install -q playwright==1.62.0 >/dev/null 2>&1 && python -m playwright install --with-deps chromium >/root/pw.log 2>&1', '/root/setup.rc', 1500)
            note(step='setup', ok=rc == 0, out=out[-200:])
            if rc: return
            env = ('FILM_MODE=%s FILM_FROM=0 FILM_TO=%d FILM_SONG=/root/song.mp3 FILM_GAIN=0.8 FILM_CAMONLY=1 FILM_SHOW_EXPORT=/root/show.json FILM_ARGS=%s'
                   % (a.mode, a.frames, pr.shlex.quote(flags)))
            rc, out = pr.detached(pod, 'cd /root/repo && env %s python -u tools/film/render_film.py /root/repo /root/exp 1800 8 %d %d 30 > /root/export.log 2>&1' % (env, reel.W, reel.H), '/root/export.rc', 3 * 3600)
            out = ('RC=0 ' if rc == 0 else 'RC=%s ' % rc) + out
            note(step='export', ok='RC=0' in out, out=out[-300:])
            pr.scp(pod, 'root@%s:/root/export.log' % pod['publicIp'], os.path.join(a.out, vname + '.log'))
            rd = os.path.join(a.out, vname + '-record'); os.makedirs(rd, exist_ok=True); old = os.path.join(rd, 'render-record.json')
            if os.path.exists(old): os.remove(old)      # an earlier run's record is never filed as this one's
            pr.scp(pod, 'root@%s:/root/exp/render-record.json' % pod['publicIp'], os.path.join(rd, 'render-record.json'))
            note(step='record', ok=bool(render_log.keep_card_record(rd, os.path.join(a.out, vname + '.log'), 'export-' + vname, code=sent)))
            if 'RC=0' in out and not won.is_set():
                rc, _ = pr.scp(pod, 'root@%s:/root/show.json' % pod['publicIp'], os.path.join(a.out, vname + '-show.json'))
                if rc == 0: res['winner'] = vname; won.set(); note(step='download', ok=True)
        except Exception as e:
            note(step='error', ok=False, why=repr(e)[:300])
        finally:
            if pid: gone = api.delete(pid); spend.stop(pid); note(step='delete', ok=bool(gone), spent=round(spend.total(), 3))
    ths = [threading.Thread(target=one, args=v, daemon=True) for v in variants]
    for t in ths: t.start()
    for t in ths: t.join()
    left = [p for p in (api.pods() or []) if str(p.get('name', '')).startswith(mine)]
    for p in left: api.delete(p['id'])
    print('WINNER', res.get('winner'), 'pods left', len([p for p in (api.pods() or []) if str(p.get('name', '')).startswith(mine)]), flush=True)
    sys.exit(0 if res.get('winner') else 1)

if __name__ == '__main__': main()

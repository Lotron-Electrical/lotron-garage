"""Every 30 s, one plain line to Joe for Lloyd on the garage films (Lloyd 2026-12-19 15:33 "give me updates every 30 seconds"):
cards rendering, frames done of the total, measured seconds per frame, spend so far, finish time. Every figure is read live
(the pod list, each pod's render log, the frames already home, the spend ledger); nothing is guessed: a figure that cannot be
read yet is said as not known yet.
usage: python pod_progress.py --ledger <pod-spend.jsonl> --frames-root <dir with *-out/pod-*/out> --total 3600 [--every 30] [--pidfile p]
Resource cost: one light process; per tick one pod-list call and one short ssh per live pod (10 s timeout each), one agents.sh say.
  Stops by itself when the frames home reach --total, or on the stop file <pidfile>.stop.
Failure modes: pod list unreadable -> cards said as not known; an ssh that fails -> that pod counted from its last good read;
  agents.sh say fails -> logged to stderr, next tick tries again."""
import argparse, glob, json, os, subprocess, sys, time
sys.path.insert(0, r'C:/Users/Lloyd Gibbs/Claude Projects/voice-claude/chief-home/bin')
import suite_offsite as so
from pod_render import SSH, PREFIX

AGENTS = r'C:/Users/Lloyd Gibbs/Claude Projects/voice-claude/chief-home/bin/agents.sh'
NOWIN = getattr(subprocess, 'CREATE_NO_WINDOW', 0)

def spend(ledger, now):
    """US$ so far: each pod's rate from its create row, from then to its delete row (or now)."""
    pods = {}
    for line in open(ledger, encoding='utf-8'):
        try: r = json.loads(line)
        except ValueError: continue
        t = time.mktime(time.strptime(r['at'], '%Y-%m-%d %H:%M:%S')) if r.get('at') else None
        if r.get('step') == 'create' and r.get('ok') and r.get('rate') is not None: pods[r.get('pod')] = [float(r['rate']), t, None]
        if r.get('step') == 'delete' and r.get('pod') in pods: pods[r['pod']][2] = t
    return sum(rate * (((e or now) - s) / 3600) for rate, s, e in pods.values() if s)

def home(root):
    return len([f for d in ('orbit*-out', 'wander*-out') for f in glob.glob(os.path.join(root, d, 'pod-*', 'out', 'f*.jpg'))])   # the sample frame (test-out) is not a film frame

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--ledger', required=True); ap.add_argument('--frames-root', required=True)
    ap.add_argument('--total', type=int, default=3600); ap.add_argument('--every', type=float, default=30); ap.add_argument('--pidfile'); ap.add_argument('--waiting-file', help='a plain line said instead of a finish time while no card renders')
    a = ap.parse_args()
    if a.pidfile: open(a.pidfile, 'w').write(str(os.getpid()))
    api = so.Api(so.api_key()); last = {}; hist = []
    while True:
        if a.pidfile and os.path.exists(a.pidfile + '.stop'): break
        now = time.time(); pods = api.pods()
        ours = [p for p in (pods or []) if str(p.get('name', '')).startswith(PREFIX)]
        for p in ours:
            if p.get('publicIp') and (p.get('portMappings') or {}).get('22'):
                try:
                    r = subprocess.run(['ssh'] + SSH + ['-o', 'ConnectTimeout=8', '-p', str(p['portMappings']['22']), 'root@' + p['publicIp'],
                                        'grep -c "GARAGE: frame" /root/render.log 2>/dev/null || echo 0'], capture_output=True, text=True, timeout=10, creationflags=NOWIN)
                    last[p['id']] = int((r.stdout.strip().splitlines() or ['0'])[-1])
                except (subprocess.TimeoutExpired, ValueError): pass
        live = {p['id'] for p in ours}
        done_home = home(a.frames_root); on_pods = sum(v for k, v in last.items() if k in live)
        done = done_home + on_pods; hist.append((now, done)); hist = [h for h in hist if now - h[0] <= 600]
        rate = (hist[-1][1] - hist[0][1]) / (hist[-1][0] - hist[0][0]) if len(hist) > 1 and hist[-1][0] > hist[0][0] else 0
        cards = len(ours) if pods is not None else None
        spf = (len(live) / rate) if rate > 0 and live else None
        wait_note = open(a.waiting_file, encoding='utf-8').read().strip() if a.waiting_file and os.path.exists(a.waiting_file) else ''
        if cards == 0 and wait_note:
            fin = wait_note   # no card is rendering: a finish time from an old speed would be a guess
        else:
            fin = ('finish about ' + time.strftime('%H:%M', time.localtime(now + (a.total - done) / rate))) if rate > 0 and live else 'finish time not known yet'
        line = ('Garage films: %s cards rendering, %d of %d frames done, %s, US$%.2f spent so far, %s.'
                % ('not known' if cards is None else cards, done, a.total,
                   ('about %.1f seconds a frame per card' % spf) if spf else 'speed not measured yet', spend(a.ledger, now), fin))
        r = subprocess.run(['bash', AGENTS, 'say', 'joe', line], capture_output=True, text=True, creationflags=NOWIN)
        print(time.strftime('%H:%M:%S'), line, 'say rc', r.returncode, flush=True)
        if done_home >= a.total: break
        time.sleep(max(1, a.every - (time.time() - now)))

if __name__ == '__main__': main()

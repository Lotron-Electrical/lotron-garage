"""Walk the film's whole camera path before a single frame is traced, and fail on what would ruin it (Lloyd 2026-12-15 brief:
"no black frames, no jitter or snapping"; the first probe's opening 3 s were the inside of the lounge).

Sets the page up exactly as render_film.py does, steps the same clock 1/fps at a time (raster only) and measures every frame:
  inside  the camera sits inside the box of a visible object (room shell excluded: a box over 2.5 m on two sides)
  snap    the camera's move or turn this frame differs from the last frame's by more than SNAP_* (a jump or a jolt)
Writes path.json (per-frame position, aim, fov, shot) and prints PATH: PASS or PATH: FAIL with the counts.

usage (through hwq):  python tools/film/path_check.py <site dir> <out dir> [frames] [w] [h] [fps]     exit 0 = PASS, 1 = FAIL
  FILM_PAGE=<page> checks another copy of the page (the failing-first run uses the page without the decor fix)
Resource cost: one headless Chromium and one local HTTP thread, closed on exit; about 3 GB; a few minutes for 1800 frames.
"""
import sys, os, json, math, threading, functools, http.server, socketserver
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render_film as RF
from playwright.sync_api import sync_playwright

SNAP_POS = .02     # m/frame of change in the per-frame move (at 30 fps: 0.6 m/s of sudden speed change)
SNAP_ANG = .6      # degrees/frame of change in the per-frame turn

PROBE = """() => { const f = window.__film(), C = f.C, p = C.position, inside = [];
  const d = new f.C.position.constructor(); C.getWorldDirection(d);
  if (!window.__pcBoxes) { window.__pcBoxes = [];                                // the room stands still: every box once
    f.S.traverseVisible(o => { if (!o.isMesh || !o.geometry) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld), s = b.getSize(d.clone());
      if ([s.x, s.y, s.z].filter(v => v > 2.5).length >= 2) return;               // room shell, ceiling, floor
      const path = []; for (let x = o; x && path.length < 4; x = x.parent) path.push(x.name || x.type); window.__pcBoxes.push([b, path.join('<')]) }) }
  for (const [b, n] of window.__pcBoxes) if (b.containsPoint(p)) inside.push(n);
  const w = window.__wander();
  return { p: p.toArray(), d: d.toArray(), fov: C.fov, shot: w.kind, mi: w.mi, inside } }"""


def main():
    site, out = sys.argv[1], sys.argv[2]
    if not RF.preflight.page_ready(site, os.environ.get('FILM_PAGE', 'index.html')): sys.exit('refused: ' + RF.preflight.NO_HOOKS)
    n = int(sys.argv[3]) if len(sys.argv) > 3 else 1800
    w = int(sys.argv[4]) if len(sys.argv) > 4 else 1920; h = int(sys.argv[5]) if len(sys.argv) > 5 else 1080
    fps = int(sys.argv[6]) if len(sys.argv) > 6 else 30; preroll = float(os.environ.get('FILM_PREROLL', RF.PREROLL))
    os.makedirs(out, exist_ok=True)
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=site)); srv.daemon_threads = True
    port = srv.server_address[1]; threading.Thread(target=srv.serve_forever, daemon=True).start()
    fr = []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(channel='chromium', headless=True, args=['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'])
            try:
                pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=1)
                pg.add_init_script(RF.CLOCK)
                pg.goto(f'http://127.0.0.1:{port}/' + os.environ.get('FILM_PAGE', 'index.html'), wait_until='load')
                RF.setup(pg, lambda s: None)
                pg.evaluate("document.querySelector('[data-mode=\"wander\"]').click()"); pg.wait_for_timeout(1500)
                pg.add_style_tag(content='body *{visibility:hidden !important} canvas{visibility:visible !important}')
                pg.evaluate('window.__vstart()')
                for _ in range(int(preroll * fps)): pg.evaluate(RF.STEP, fps)
                moves = pg.evaluate('window.__wanderGeo().moves')
                for i in range(n):
                    pg.evaluate(RF.STEP, fps); fr.append(pg.evaluate(PROBE))
                    if i % 300 == 0: print('frame', i, fr[-1]['shot'], len(fr[-1]['inside']), flush=True)
                    if i in (0, n // 2, n - 1): pg.screenshot(path=os.path.join(out, f'path-raster-{i:05d}.jpg'), type='jpeg', quality=80)
                verdict(fr, moves, out, fps)          # the verdict before any close: the GPU process can hang a clean close
            except BaseException:
                import traceback; traceback.print_exc(); print('PATH: ERROR', flush=True); os._exit(2)
    finally:
        srv.shutdown(); srv.server_close()


def verdict(fr, moves, out, fps):
    inside = [i for i, f in enumerate(fr) if f['inside']]
    def sub(a, b): return [x - y for x, y in zip(a, b)]
    def norm(v): return math.sqrt(sum(x * x for x in v))
    def ang(a, b): return math.degrees(math.acos(max(-1, min(1, sum(x * y for x, y in zip(a, b)) / (norm(a) * norm(b) or 1)))))
    snaps = []
    for i in range(2, len(fr)):
        v1, v0 = sub(fr[i]['p'], fr[i - 1]['p']), sub(fr[i - 1]['p'], fr[i - 2]['p'])
        a1, a0 = ang(fr[i]['d'], fr[i - 1]['d']), ang(fr[i - 1]['d'], fr[i - 2]['d'])
        dp, da = norm(sub(v1, v0)), abs(a1 - a0)
        if dp > SNAP_POS or da > SNAP_ANG: snaps.append([i, round(dp, 4), round(da, 3), fr[i]['shot']])
    speed = [norm(sub(fr[i]['p'], fr[i - 1]['p'])) * fps for i in range(1, len(fr))]
    shots = []
    for f in fr:
        if not shots or shots[-1][0] != f['shot']: shots.append([f['shot'], 0])
        shots[-1][1] += 1
    rep = {'frames': len(fr), 'fps': fps, 'moves': moves, 'shots': shots, 'inside': [[i, fr[i]['inside'][:3]] for i in inside][:50],
           'inside_n': len(inside), 'snaps': snaps[:50], 'snaps_n': len(snaps), 'max_speed_mps': round(max(speed or [0]), 3)}
    json.dump({'report': rep, 'frames': fr}, open(os.path.join(out, 'path.json'), 'w'))
    ok = not inside and not snaps
    print(json.dumps({k: rep[k] for k in ('frames', 'inside_n', 'snaps_n', 'max_speed_mps', 'shots')}))
    if inside: print('inside e.g.', rep['inside'][:3])
    if snaps: print('snaps e.g.', snaps[:5])
    print('PATH:', 'PASS' if ok else 'FAIL', flush=True)
    os._exit(0 if ok else 1)          # the GPU process can hang a clean close (probe 2): the verdict is already written


if __name__ == '__main__':
    main()

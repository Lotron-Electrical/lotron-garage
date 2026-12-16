"""What the ceiling actually DRAWS while a song's cue show plays, measured on the rendered picture (Lloyd 2026-12-14 14:27: "Ceiling is
washed out most of the time"; 14:57 "can't you look at how the animations are executing against the sound waves").

Why it exists: the earlier checks measured the cue layer (13-21 % of the ceiling lit) and passed, while his phone showed every dot lit.
The cue layer was right; the render was not: under a song's quiet-floor exposure every unlit pixel's milky lens reflected the room's
light in the show's colour. Only the rendered frame shows that, so this reads it.

How: the page is served from this checkout and opened in headless Chromium on the real GPU at phone size (390 x 844, 2x). A car is
parked first (the picker's Select, then the arrival firework runs out), as on his phone: while a car is arriving the arrival sequence
owns the ceiling, not the show. Each song is picked through the page's own song path (so its cue sheet is found and lined up as on the
phone) and played in real time over two windows: the start of its longest peak scene and its quietest section. Every ~0.1 s the
ceiling is rendered from just under it (orthographic, looking up) and every pixel's rendered brightness is read at its centre, beside
the cue colour the show gave that pixel.

Fails a track when, averaged over a window:
  wash  > 3 %   pixels the show keeps dark (cue < 0.02) that read lit on screen (> 0.15)
  lit   > 40 %  pixels that read lit on screen. The composition rule (tests/compose.test.mjs) caps the cue layer at 35 %; on screen a
                 lit pixel's glow also lifts its neighbours past the line (measured 1.0-1.3x the cue share on every track), so the
                 picture gets 5 points on top. Before this fix the peaks read 34-73 %.

usage: python tools/analyser/render_check.py <songs dir> [id ...]      (needs playwright with Chromium; run it through hwq)
  <songs dir> holds the analysed songs: ih/ih.mp3, dd.mp3, lloyd/t<N>.mp3 (strobe is lloyd/t9.mp3)
Writes tools/analyser/render_check.json next to itself (or RC_OUT) (per track, per window: wash, lit, fps, samples) and exits 1 on a failure.
Resource cost: one headless Chromium (closed at the end, also on an error), one local HTTP server thread on a free port (shut down at
the end); about 1.5 GB; real time: about 40 s a track.
"""
import sys, os, json, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

# RC_ROOT: measure another checkout of the site (an older commit, to show a red run) with this same check
ROOT = os.environ.get('RC_ROOT') or os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FILES = {'ih': 'ih/ih.mp3', 'dd': 'dd.mp3', 'strobe': 'lloyd/t9.mp3'}
WASH_MAX, LIT_MAX, PEAK_S, CALM_S = .03, .40, 15, 10

SAMPLE = r"""(() => {
  const T = window.__THREE, R = window.__R, S = window.__S, IM = window.__IM(), GW = window.__GW(), GD = window.__GD();
  const n = IM.count, m = new T.Matrix4(), p = new T.Vector3(), pos = [];
  for (let i = 0; i < n; i++) { IM.getMatrixAt(i, m); p.setFromMatrixPosition(m); pos.push([p.x, p.y, p.z]) }
  const cy = Math.min(...pos.map(q => q[1])) - .25, cam = new T.OrthographicCamera(-GW / 2 - .1, GW / 2 + .1, GD / 2 + .1, -GD / 2 - .1, .01, 2);
  cam.position.set(0, cy, 0); cam.up.set(0, 0, 1); cam.lookAt(0, cy + 1, 0); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const scr = pos.map(q => new T.Vector3(...q).project(cam));
  let fr = 0; const tick = () => { fr++; requestAnimationFrame(tick) }; requestAnimationFrame(tick); const f0 = performance.now();
  window.__rcFps = () => fr / ((performance.now() - f0) / 1000);
  window.__rc = () => {
    const gl = R.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, ic = IM.instanceColor.array;
    R.render(S, cam); const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let wash = 0, lit = 0, cue = 0;
    for (let i = 0; i < n; i++) { const c = .2126 * ic[i * 3] + .7152 * ic[i * 3 + 1] + .0722 * ic[i * 3 + 2];
      const x = Math.round((scr[i].x + 1) / 2 * (W - 1)), y = Math.round((scr[i].y + 1) / 2 * (H - 1)); let s = 0, k = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const o = (Y * W + X) * 4; s += (.2126 * px[o] + .7152 * px[o + 1] + .0722 * px[o + 2]) / 255; k++ }
      const r = k ? s / k : 0; if (r > .15) lit++; if (c < .02 && r > .15) wash++; if (c > .05) cue++ }
    return { t: window.__mu.el.currentTime, wash: wash / n, lit: lit / n, cue: cue / n, arr: window.__arr().on } };
})()"""

def windows(sheet):
    sc = [s for s in sheet.get('scenes', []) if s.get('peak') and not s.get('fill')]
    pk = max(sc, key=lambda s: s['t1'] - s['t0']) if sc else max(sheet['sections'], key=lambda s: s['level'])
    # the quietest section long enough to measure, and not the last one (the song ends inside it and the player closes)
    secs = [s for s in sheet['sections'][:-1] if s['t1'] - s['t0'] >= 6] or sheet['sections'][:1]
    calm = min(secs, key=lambda s: (s.get('level', .5), s['t0']))
    return [('peak', pk['t0'], min(PEAK_S, pk['t1'] - pk['t0'])), ('calm', calm['t0'] + 1, min(CALM_S, calm['t1'] - calm['t0'] - 1))]

def main():
    songs = sys.argv[1]; idx = json.load(open(os.path.join(ROOT, 'mus', 'cues', 'index.json')))
    ids = sys.argv[2:] or [x['id'] for x in idx]
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT)); srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start(); port = srv.server_address[1]
    out, bad, cur = {}, [], {'mp3': b''}
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(channel='chromium', headless=True, args=['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'])
            try:
                pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
                errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
                pg.route('**/__song.mp3*', lambda r: r.fulfill(status=200, body=cur['mp3'], headers={'content-type': 'audio/mpeg'}))
                pg.goto(f'http://127.0.0.1:{port}/index.html', wait_until='load')
                pg.wait_for_function('window.__enter && window.__musFile && window.__IM && window.__IM()', timeout=120000)
                pg.wait_for_timeout(4000); pg.evaluate('window.__enter()'); pg.wait_for_timeout(5000)
                pg.evaluate("document.getElementById('selOk').click()"); pg.wait_for_timeout(3000)
                pg.wait_for_function('!window.__arr().on', timeout=120000, polling=500); pg.wait_for_timeout(1500)
                pg.evaluate(SAMPLE)
                for id in ids:
                    f = os.path.join(songs, FILES.get(id, f'lloyd/{id}.mp3'))
                    if not os.path.exists(f): out[id] = {'missing': f}; bad.append(f'{id}: no audio at {f}, nothing measured'); continue
                    cur['mp3'] = open(f, 'rb').read(); sheet = json.load(open(os.path.join(ROOT, 'mus', 'cues', id + '.json')))
                    pg.evaluate('window.__mu.show = null')
                    pg.evaluate("fetch('/__song.mp3?" + id + "').then(r=>r.blob()).then(b=>window.__musFile(new File([b],'song.mp3',{type:'audio/mpeg'})))")
                    pg.wait_for_function('window.__mu.on && window.__mu.el && window.__mu.show', timeout=180000)
                    # a song opens in the ceiling view, which pauses the room's 3D colours: back to the room to measure it
                    pg.evaluate("document.getElementById('ceilingShow').hidden || document.getElementById('ceilingRoom').click()")
                    # only Dream Dog keeps its hand score; every other song is played by the automatic director (sheet 'live')
                    got = pg.evaluate('window.__sheet && window.__sheet.id'); res = {'sheet': got}; want = id if id == 'dd' else 'live'
                    for name, t0, secs in windows(sheet):
                        pg.evaluate(f'window.__mu.el.currentTime={t0}'); pg.wait_for_timeout(1200); rows = []
                        while True:
                            r = pg.evaluate('window.__mu.el ? window.__rc() : null')
                            if r is None: break   # the song ended
                            if r['t'] >= t0 + secs or r['t'] < t0 - 1: break
                            if not r['arr']: rows.append(r)
                            pg.wait_for_timeout(80)
                        w = sum(r['wash'] for r in rows) / max(1, len(rows)); l = sum(r['lit'] for r in rows) / max(1, len(rows)); c = sum(r['cue'] for r in rows) / max(1, len(rows))
                        res[name] = {'t0': round(t0, 2), 'secs': round(secs, 1), 'samples': len(rows), 'wash': round(w, 4), 'lit': round(l, 4), 'cue': round(c, 4)}
                        why = [] if rows else ['no samples']
                        if w > WASH_MAX: why.append(f'{w:.1%} of the ceiling the show keeps dark reads lit on screen (max {WASH_MAX:.0%})')
                        if l > LIT_MAX: why.append(f'{l:.1%} of the ceiling reads lit on screen (max {LIT_MAX:.0%})')
                        if got != want: why.append(f'the page found sheet {got}, not {want}')
                        if why: bad.append(f'{id} {name} at {t0:.1f} s: ' + '; '.join(why))
                        print(f'{id} {name} {t0:7.1f}s +{secs:4.1f}s: wash {w:6.1%}  lit on screen {l:6.1%}  cue lit {c:6.1%}  ({len(rows)} samples)', flush=True)
                    out[id] = res; pg.evaluate('window.__mu.el && window.__mu.el.pause()')
                out['_fps'] = round(pg.evaluate('window.__rcFps()'), 1); out['_errors'] = errs[:10]
            finally:
                b.close()
    finally:
        srv.shutdown(); srv.server_close()
    json.dump({'root': ROOT, 'tracks': out, 'fail': bad}, open(os.environ.get('RC_OUT') or os.path.join(os.path.dirname(__file__), 'render_check.json'), 'w'), indent=1)
    print('\n'.join(['FAIL ' + x for x in bad]) or f'PASS {len(ids)} tracks: the ceiling draws only what the show lights')
    sys.exit(1 if bad else 0)

if __name__ == '__main__':
    main()

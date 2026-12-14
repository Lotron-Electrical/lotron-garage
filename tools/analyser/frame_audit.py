"""Frame-by-frame audit of what the ceiling draws while a song's cue show plays (Lloyd 2026-12-15 02:13-02:16 on his screen recording
of the live show: "Too much full screen wash. It loses the contrast impact of an effect", "Patterns are still jittery sometimes",
"Smoother is better than slamming and snapping. No snapping", "Full ceiling flashes are too much. Only okay for a very short amount
of uses, not for long drawn out sections ... The true climax shouldn't be drawn out too long").

The page is opened as render_clip.py does (headless Chromium on the real GPU, phone size, a car parked first, the song picked through
the page's own path) and the song is stepped frame by frame (paused, the page's clock stepped by the same 1/fps). Each frame the
ceiling is rendered from just under it (orthographic, looking up) and every pixel's rendered brightness is read at its centre.

Per frame:  lit    share of pixels reading lit (> 0.15)
            full   lit > FULL: a full-ceiling frame
            snap   share of pixels whose brightness jumps by more than 0.35 in ONE frame, up or down. A hit's attack is allowed
                   (a cue starts within the frame before), anything else over SNAP is a slam: a pattern changing in one frame
            flick  the light's centre moving one way and straight back inside 0.25 s, more than 0.12 of the room each way
Per song:   the full-ceiling seconds, the longest unbroken run of them, and how many fall outside the climax (compose.js: one
            short climax a song)

usage: python tools/analyser/frame_audit.py <songs dir> <out.json> <id>[:t0:secs] ... [--fps N]
  no window: the whole song. <songs dir> as render_check.py (ih/ih.mp3, dd.mp3, lloyd/t<N>.mp3).
Exit 1 when a song breaks its budget: full-ceiling frames over FULL_MAX_S seconds or any outside its climax, any slam, any flick.
Resource cost: one headless Chromium (closed at the end, also on an error), one local HTTP server thread on a free port (shut down at
the end); about 1.5 GB; about 15 frames a second of work. Run it through hwq.
"""
import sys, os, json, math, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.environ.get('RC_ROOT') or os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FILES = {'ih': 'ih/ih.mp3', 'dd': 'dd.mp3', 'strobe': 'lloyd/t9.mp3', 'funk': 'Funkorama.mp3', 'volatile': 'Volatile_Reaction.mp3'}
# FULL_RUN_S, DARK: the sceptic's bar from round 1 (out/garage-sceptic/list-1.md): no full-ceiling run over half a second, and a
# 'mostly dark' frame has at most a quarter of the ceiling lit
LIT, FULL, FULL_MAX_S, FULL_RUN_S, DARK, JUMP, SNAP, FLICK_D, FLICK_T = .15, .5, 4.0, .5, .25, .35, .08, .12, .25

CLOCK = """(() => { const real = performance.now.bind(performance); let base = null, v = 0;
  performance.now = () => base === null ? real() : base + v;
  window.__vstart = () => { base = real(); v = 0 }; window.__vstep = ms => { v += ms } })();"""

SAMPLE = r"""(() => {
  const T = window.__THREE, R = window.__R, S = window.__S, IM = window.__IM(), GW = window.__GW(), GD = window.__GD();
  const n = IM.count, m = new T.Matrix4(), p = new T.Vector3(), pos = [];
  for (let i = 0; i < n; i++) { IM.getMatrixAt(i, m); p.setFromMatrixPosition(m); pos.push([p.x, p.y, p.z]) }
  const cy = Math.min(...pos.map(q => q[1])) - .25, cam = new T.OrthographicCamera(-GW / 2 - .1, GW / 2 + .1, GD / 2 + .1, -GD / 2 - .1, .01, 2);
  cam.position.set(0, cy, 0); cam.up.set(0, 0, 1); cam.lookAt(0, cy + 1, 0); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const scr = pos.map(q => new T.Vector3(...q).project(cam));
  window.__faPos = scr.map(s => [s.x, s.y]);
  window.__fa = () => {
    const gl = R.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    R.render(S, cam); const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const out = new Array(n);
    for (let i = 0; i < n; i++) { const x = Math.round((scr[i].x + 1) / 2 * (W - 1)), y = Math.round((scr[i].y + 1) / 2 * (H - 1)); let s = 0, k = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const o = (Y * W + X) * 4; s += (.2126 * px[o] + .7152 * px[o + 1] + .0722 * px[o + 2]) / 255; k++ }
      out[i] = k ? Math.round(s / k * 1000) / 1000 : 0 }
    return { t: window.__mu.el.currentTime, r: out, arr: window.__arr().on } };
})()"""

def onsets_of(sheet):
    on = sorted(v[0] for e in sheet['elements'] for v in e['events'])
    return on

def audit(frames, pos, sheet, fps):
    """frames: [(t, [brightness per pixel])] in order. Returns per-frame rows and the song's findings."""
    on = onsets_of(sheet); clim = sheet.get('climax'); rows = []; prev = None; cen = []
    import bisect
    for t, r in frames:
        n = len(r); lit = sum(1 for x in r if x > LIT) / n; tot = sum(r) or 1e-9
        cx = sum(x * p[0] for x, p in zip(r, pos)) / tot; cy = sum(x * p[1] for x, p in zip(r, pos)) / tot
        jump = 0.
        if prev is not None: jump = sum(1 for a, b in zip(r, prev) if abs(a - b) > JUMP) / n
        i = bisect.bisect_right(on, t + .5 / fps); hit = i > 0 and t - on[i - 1] <= 1.5 / fps
        rows.append({'t': round(t, 3), 'lit': round(lit, 3), 'jump': round(jump, 3), 'hit': hit, 'cx': round(cx, 3), 'cy': round(cy, 3), 'sum': round(tot, 1)})
        prev = r
    full = [x for x in rows if x['lit'] > FULL]
    out_clim = [x for x in full if not (clim and clim[0] - .05 <= x['t'] <= clim[1] + .05)]
    slams = [x for x in rows if x['jump'] > SNAP and not x['hit']]
    flicks = []
    for i in range(2, len(rows)):
        # the centre goes one way and comes straight back: a -> b -> a within FLICK_T, each leg over FLICK_D of the room, while lit
        a, b, c = rows[max(0, i - int(FLICK_T * fps))], rows[i - int(FLICK_T * fps / 2)], rows[i]
        if min(a['sum'], b['sum'], c['sum']) < 2: continue
        d1 = math.hypot(b['cx'] - a['cx'], b['cy'] - a['cy']); d2 = math.hypot(c['cx'] - b['cx'], c['cy'] - b['cy']); back = math.hypot(c['cx'] - a['cx'], c['cy'] - a['cy'])
        if d1 > FLICK_D and d2 > FLICK_D and back < .4 * d1 and (not flicks or c['t'] - flicks[-1]['t'] > FLICK_T): flicks.append(c)
    run = best = 0
    for x in rows: run = run + 1 if x['lit'] > FULL else 0; best = max(best, run)
    return rows, {'frames': len(rows), 'full_s': round(len(full) / fps, 2), 'full_run_max_s': round(best / fps, 2), 'full_outside_climax_s': round(len(out_clim) / fps, 2),
                  'climax': clim, 'lit_mean': round(sum(x['lit'] for x in rows) / max(1, len(rows)), 3),
                  'dark_frames': round(sum(1 for x in rows if x['lit'] <= DARK) / max(1, len(rows)), 3),
                  'slams': [[x['t'], x['jump']] for x in slams][:40], 'n_slams': len(slams),
                  'flicks': [x['t'] for x in flicks][:40], 'n_flicks': len(flicks),
                  'full_at': [x['t'] for x in full][:60]}

def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]; fps = 20
    if '--fps' in sys.argv: fps = int(sys.argv[sys.argv.index('--fps') + 1]); args.remove(str(fps))
    songs, outp, specs = args[0], args[1], args[2:]
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT)); srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start(); port = srv.server_address[1]
    res, bad, cur, errs = {}, [], {'mp3': b''}, []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(channel='chromium', headless=True, args=['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'])
            try:
                pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
                pg.on('pageerror', lambda e: errs.append(str(e))); pg.add_init_script(CLOCK)
                pg.route('**/__song.mp3*', lambda r: r.fulfill(status=200, body=cur['mp3'], headers={'content-type': 'audio/mpeg'}))
                pg.goto(f'http://127.0.0.1:{port}/index.html', wait_until='load')
                pg.wait_for_function('window.__enter && window.__musFile && window.__IM && window.__IM()', timeout=120000)
                pg.wait_for_timeout(4000); pg.evaluate('window.__enter()'); pg.wait_for_timeout(5000)
                pg.evaluate("document.getElementById('selOk').click()"); pg.wait_for_timeout(3000)
                pg.wait_for_function('!window.__arr().on', timeout=120000, polling=500); pg.wait_for_timeout(1500)
                pg.evaluate(SAMPLE); pos = pg.evaluate('window.__faPos')
                for spec in specs:
                    sid, *w = spec.split(':'); f = os.path.join(songs, FILES.get(sid, f'lloyd/{sid}.mp3'))
                    if not os.path.exists(f): bad.append(f'{sid}: no audio at {f}'); continue
                    cur['mp3'] = open(f, 'rb').read()
                    pg.evaluate('window.__mu.show = null')
                    pg.evaluate("fetch('/__song.mp3?" + sid + "').then(r=>r.blob()).then(b=>window.__musFile(new File([b],'song.mp3',{type:'audio/mpeg'})))")
                    pg.wait_for_function('window.__mu.on && window.__mu.el && window.__mu.show', timeout=180000)
                    # the sheet the page plays: the analysed one it found, or the one it built on the phone path for a song it does not know
                    pg.wait_for_timeout(1500)
                    sheet = pg.evaluate('(() => { const s = window.__sheet; if (!s) return null; return { id: s.id, dur: s.dur || window.__mu.el.duration, climax: s.climax || null, elements: (s.elements || []).map(e => ({ id: e.id, events: e.events.map(v => [v[0]]) })) } })()')
                    if not sheet: sheet = {'id': None, 'dur': pg.evaluate('window.__mu.el.duration'), 'climax': None, 'elements': []}
                    if not sheet.get('climax'):
                        fp = os.path.join(ROOT, 'mus', 'cues', sid + '.json')
                        if sheet.get('id') == sid and os.path.exists(fp): sheet['climax'] = json.load(open(fp)).get('climax')
                    t0 = float(w[0]) if w else .5; secs = float(w[1]) if len(w) > 1 else sheet['dur'] - t0 - 1.5
                    pg.evaluate(f'window.__mu.el.currentTime={max(0, t0 - 3)}'); pg.wait_for_timeout(3500)
                    pg.evaluate('window.__mu.el.pause(); window.__vstart()'); frames = []
                    for i in range(int(secs * fps)):
                        t = t0 + i / fps
                        pg.evaluate("""t => new Promise(ok => { const el = window.__mu.el; window.__vstep(1000 / %d);
                          const go = () => requestAnimationFrame(() => requestAnimationFrame(() => ok()));
                          if (Math.abs(el.currentTime - t) < 1e-4) go(); else { el.addEventListener('seeked', go, { once: true }); el.currentTime = t } })""" % fps, t)
                        r = pg.evaluate('window.__fa()')
                        if not r['arr']: frames.append((t, r['r']))
                    rows, fnd = audit(frames, pos, sheet, fps); fnd['window'] = [t0, round(secs, 2)]; res[spec] = fnd
                    why = []
                    if fnd['full_s'] > FULL_MAX_S: why.append(f"{fnd['full_s']} s of full-ceiling frames (max {FULL_MAX_S})")
                    if fnd['full_run_max_s'] > FULL_RUN_S: why.append(f"a full-ceiling run of {fnd['full_run_max_s']} s (max {FULL_RUN_S})")
                    if fnd['full_outside_climax_s'] > 0: why.append(f"{fnd['full_outside_climax_s']} s of full-ceiling frames outside the climax")
                    if fnd['n_slams']: why.append(f"{fnd['n_slams']} slam frame(s), first at {fnd['slams'][0][0]} s")
                    if fnd['n_flicks']: why.append(f"{fnd['n_flicks']} flick(s), first at {fnd['flicks'][0]} s")
                    if why: bad.append(f'{spec}: ' + '; '.join(why))
                    print(f"{spec} (sheet {sheet.get('id')}): {fnd['frames']} frames, lit mean {fnd['lit_mean']:.0%}, mostly-dark frames {fnd['dark_frames']:.0%}, full-ceiling {fnd['full_s']} s, longest run {fnd['full_run_max_s']} s "
                          f"({fnd['full_outside_climax_s']} s outside the climax {fnd['climax']}), slams {fnd['n_slams']}, flicks {fnd['n_flicks']}", flush=True)
                    json.dump(rows, open(outp + '.' + sid + '.frames.json', 'w'))
                    pg.evaluate('window.__mu.el && window.__mu.el.pause()')
            finally:
                b.close()
    finally:
        srv.shutdown(); srv.server_close()
    json.dump({'root': ROOT, 'fps': fps, 'songs': res, 'fail': bad, 'errors': errs[:10]}, open(outp, 'w'), indent=1)
    print('\n'.join('FAIL ' + x for x in bad) or f'PASS {len(specs)}: full-ceiling frames inside each climax and under {FULL_MAX_S} s, no slams, no flicks')
    sys.exit(1 if bad else 0)

if __name__ == '__main__':
    main()

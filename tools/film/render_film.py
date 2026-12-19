"""The 1-minute ray-traced film of the garage with the wandering camera (Lloyd 2026-12-14 00:18: "once we have good simulation and
camera wandering we should do a 1 minute raytraced render with r34, roller door, mirror, trophy case").

The real site is loaded headless and set up the way his 00:17 screenshots show it (DESIGN below), by clicking the site's own
buttons. The camera goes into Wander. Then, frame by frame: the page's clock is stepped by exactly 1/fps (performance.now is
replaced, so the wander path, the Twinkle motion and every ease move by the frame's time and nothing else), the live view draws
once (that moves the camera and lights the dots), and the site's own path tracer (photo/photo.js) re-lights its one scene build
for this camera and light state and traces SAMPLES samples. The traced frame is written as a JPEG. The room's haze is the page's
own haze pass for the same camera, laid over the trace.

usage (always through hwq):  python tools/film/render_film.py <site dir> <frames dir> [frames] [samples] [w] [h] [fps]
  frames already on disk are kept: a rerun fast-forwards the clock past them (raster only) and traces the rest.
  encode: ffmpeg -framerate 30 -i <frames dir>/f%05d.jpg -c:v libx264 -pix_fmt yuv420p -crf 18 -movflags +faststart film.mp4
Resource cost: one headless Chromium (GPU) and one local HTTP server thread, both closed on exit (also on an error). Frames are
streamed to disk one at a time (about 0.4 MB each, 1800 for a minute); nothing is held in memory between frames.
"""
import sys, os, time, json, base64, threading, functools, http.server, socketserver
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import guard, preflight, render_log
from playwright.sync_api import sync_playwright

CLOCK = """(() => { let sd = 0x2f6b1215; Math.random = () => { sd = (sd + 0x6D2B79F5) | 0; let t = Math.imul(sd ^ sd >>> 15, 1 | sd);
    t = (t + Math.imul(t ^ t >>> 7, 61 | t)) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 };   // seeded: a resumed run matches
  const real = performance.now.bind(performance); let base = null, v = 0;
  performance.now = () => base === null ? real() : base + v;
  window.IntersectionObserver = class { constructor(cb) { this.cb = cb } observe(t) { setTimeout(() => this.cb([{ isIntersecting: true, target: t }]), 0) } unobserve() {} disconnect() {} };   // the page skips all 3D work once its hero is 'scrolled away': a film always counts as in view
  window.__vstart = () => { base = real(); v = 0 }; window.__vstep = ms => { v += ms } })();"""

# His design (voice-claude chief-home/inbox/2026-12-18/Screenshot_20261218_1604*.jpg and _1609*.jpg, Lloyd 2026-12-18 16:11 and 16:11:20
# "Make sure you follow the settings. No people in the scene"), as the site's own buttons. Pages he did not show keep the site defaults.
CLICKS = [
    ('[data-k="style"][data-v="dots"]', 'Ceiling Dots'),
    ('[data-sp="150"]', 'Dots 150 mm'),
    ('#diffBlack', 'Diffuser black'),
    ('[data-gdoor="roll"]', 'Garage door Roller'),
    ('[data-glight="on"]', 'Garage light On'),
    ('[data-haze="3"]', 'Haze Heavy'),
    ('[data-k="anim"][data-v="ripple"]', 'Motion Ripple (the site default; the car preset otherwise picks a different one on each load, which would change the dot motion between pods)'),
]
TOGGLES_ON = ['[data-dec="cab"]', '[data-dec="lounge"]', '[data-dec="shop"]', '[data-dec="plant"]']
TOGGLES_OFF = ['[data-dec="mirror"]', '[data-hid="cove"]', '[data-hid="graze"]', '[data-hid="kick"]', '[data-dec="people"]', '[data-dec="art"]', '[data-dec="sign"]', '[data-dec="turn"]', '[data-dec="logo"]']
if os.environ.get('FILM_GLIGHT') == 'off':   # trial: the door opener's lamp off (suspect for the white boxes behind the car)
    CLICKS[:] = [('[data-glight="off"]', 'Garage light Off') if c[0] == '[data-glight="on"]' else c for c in CLICKS]
# FILM_DEC_OFF: comma list of data-dec names to switch off for one run (trial which decor piece shows as the white boxes behind the car, Joe 2026-12-19 10:37)
for _n in filter(None, os.environ.get('FILM_DEC_OFF', '').split(',')):
    _s = '[data-dec="%s"]' % _n.strip()
    if _s in TOGGLES_ON: TOGGLES_ON.remove(_s)
    if _s not in TOGGLES_OFF: TOGGLES_OFF.append(_s)
# The look of the film (Lloyd 2026-12-19: "the last ones were dark and glitchy", "black epoxy floor? So we get reflections off the floor?"; Joe rejected the 04:36 clip:
# near black car, no floor reflection, car cut by the tall frame). Colours are 0xRRGGBB integers; x/y/z are metres from the car's centre.
#   floor  the black epoxy as a polished, glossy finish (metal 0.9 = it mirrors the ceiling dots and the car; colour sets how strongly)
#   keys   soft box strips that exist in the trace only (photo.js filmKey): one over the car, one each side; thin strips, so their reflection in the floor stays a strip
#   arc    the orbit camera sweeps +-0.12 rad (a = c + A sin) about the rear three-quarter view (c = 3.68 rad: behind the car, to its left), 4.5 to 5 m back (aim 0.45: the aim point is 0.45 m to the camera's left of the car, which puts the car in the middle of the tall frame): the whole car fits a tall frame
#          there, the floor is open, and no unit stands against the camera. The side-on views of the full orbit do not fit (the walls leave 2.4 m, the car is 4.9 m long) and the
#          +z corner has a plant and a workbench 0.3 m from where the camera would stand (the workbench top flickered at 24 samples: clip G, 29 frames flagged by the noise check)
LOOK = {'floor': {'color': 0x909090, 'metal': 1.0, 'rough': 0.11, 'flat': True, 'solid': True,   # black epoxy as ONE opaque surface that mirrors (a dark metal reads black until it reflects), with fine white flake. The live floor is a see-through coat over a chrome plate, which the tracer reads as glass over chrome
                  'speck': {'n': 1100, 'size': 3, 'rep': 2, 'base': '#8c8c8c', 'tint': 0xffffff}},
        'paint': {'rough': 0.05, 'metal': 0.9, 'ccr': 0.01, 'irid': 0.5}, 'hazeK': 0.8, 'glow': 3, 'hideWall': 1,   # paint: clearcoat over metallic flake with a colour shift; hazeK: veil strength; glow: the haze's scatter round every lit ceiling dot; hideWall: no pictures on the far wall
        'keys': [{'spot': 1, 'color': 0xffffff, 'i': 500, 'x': 0, 'y': 2.7, 'z': 0.01, 'angle': 0.9},      # spot lights: they light the car and have no body for the floor to mirror (the strip lamps drew a white streak in the floor)
                 {'spot': 1, 'color': 0xdde6ff, 'i': 300, 'x': 3.0, 'y': 1.6, 'z': 0, 'ay': 0.5, 'angle': 0.9},
                 {'spot': 1, 'color': 0xffe8d8, 'i': 300, 'x': -3.0, 'y': 1.6, 'z': 0, 'ay': 0.5, 'angle': 0.9}],
        'r': 5.2, 'arc': {'c': 3.68, 'A': 0.12, 'T': 40}, 'aim': 0.45}
PC_LITE = {'dotKeep': 4, 'tex': 512}   # the PC's 8 GB card runs out of memory on the 2.34 M triangles of the 2438 dots (GL_OUT_OF_MEMORY, 'gpu lost'): FILM_PC_LITE=1 traces every triangle of the lit lens and one in four of the black housing and 512 px textures. Pods (24 GB) trace the full model
UPRIGHT_FOV = 92   # vertical degrees: at 9:16 the sideways view is 72 deg, enough for the car at 5 m
HUE = 200      # Show 3/3 colour slider where his screenshot has it (the page's own default position, blue)
# the film starts 6 s into Wander: its opening trip, from wherever the live view left the camera to the first shot, can cross a
# corner piece (path check 2026-12-15: 76 frames inside at 2 s, 0 at 6 s), so the film cuts in once that trip is well under way
PREROLL = '6'   # wander only; orbit starts at once
CAR, PAINT = 'Nissan Skyline GT-R R34', 'Midnight Purple II'   # Lloyd 2026-12-18: "the r34 in midnight purple 2"

TRACE = """async ([n, gain]) => {
  window.__hold(true); const f = window.__film();   // the live view stands still while this frame traces
  if (!window.__P) { const m = await import('./photo/photo.js'); f.R.render(f.S, f.C); window.__live = m.canvasMean(f.R.domElement);
    window.__P = await m.start({ S: f.S, C: f.C, R: f.R, phone: false, film: true, onFail: w => { window.__filmFail = w } }) }
  const P = window.__P; P.refresh();
  const t0 = Date.now();
  if (gain && !window.__gainSet) { P.setGain(gain); window.__gainSet = 1 }   // a resumed run keeps the first run's exposure
  if (!window.__gainSet) {                                   // exposure once, on the first frame, then held: steady lights
    P.setHaze(null); while (P.samples < 24) { P.tick(); if (P.samples < 1) await new Promise(r => setTimeout(r, 0)) }
    for (let i = 0; i < 2; i++) { const t = P.probe(); if (t > .5) P.setGain(Math.min(4, Math.max(.8, P.gain * window.__live / t))) }
    window.__gainSet = 1; P.refresh() }
  P.setHaze(window.__hazeOff ? null : f.haze); const s0 = P.samples, ctxLost = f.R.getContext().isContextLost();
  let k = 0; while (P.samples < n) { P.tick(); if (++k % 8 === 0 || P.samples < 1) await new Promise(r => setTimeout(r, 0)); if (window.__filmFail) throw new Error('gpu ' + window.__filmFail) }
  return { url: P.snapshot('image/jpeg', .95), samples: P.samples, ms: Date.now() - t0, gain: P.gain, live: window.__live, s0, ctxLost, mem: [f.R.info.memory.textures, f.R.info.memory.geometries, (f.R.info.programs || []).length], err: f.R.getContext().getError() }
}"""

STEP = """fps => new Promise((ok, no) => { setTimeout(() => no(new Error('animation frame did not fire in 30 s: the tab is throttled or the GPU stalled')), 30000); window.__hold(false); window.__vstep(1000 / fps);
  requestAnimationFrame(() => requestAnimationFrame(() => ok([window.__heroOff ? window.__heroOff() : null, ...window.__film().C.position.toArray().map(x => +x.toFixed(3)), ...window.__film().C.quaternion.toArray().map(x => +x.toFixed(4)), +window.__film().C.fov.toFixed(2)]))) })"""


def setup(pg, log):
    pg.wait_for_function('window.__enter && window.__IM && window.__IM() && window.__film', timeout=180000)
    pg.wait_for_timeout(3000); pg.evaluate('window.__enter()'); pg.wait_for_timeout(4000)
    pg.evaluate("document.getElementById('selOk') && document.getElementById('selOk').click()"); pg.wait_for_timeout(2000)
    pg.wait_for_function('!window.__arr().on', timeout=180000, polling=500)
    pg.evaluate('n => window.__showCar(n)', CAR)
    pg.wait_for_function('n => window.__svDesign().car === n', arg=CAR, timeout=180000, polling=1000)
    pg.wait_for_timeout(3000)
    pg.evaluate('() => window.__setSize(7.5, 8.5, 3)')        # Double
    for sel, what in CLICKS:
        ok = pg.evaluate('s => { const b = document.querySelector(".designer " + s) || document.querySelector(s); if (!b) return false; b.click(); return true }', sel)
        log(f'click {what}: {"ok" if ok else "MISSING"}')
        pg.wait_for_timeout(300)
    for sel in TOGGLES_ON + TOGGLES_OFF:
        want = sel in TOGGLES_ON
        r = pg.evaluate('''([s, want]) => { const b = document.querySelector(s); if (!b) return 'missing';
          const on = () => b.classList.contains('on') || b.getAttribute('aria-pressed') === 'true';
          if (on() !== want) b.click(); return on() === want ? 'ok' : 'stuck' }''', [sel, want])
        log(f'toggle {sel} -> {"on" if want else "off"}: {r}'); pg.wait_for_timeout(300)
    sw = pg.evaluate('''p => { const s = [...document.querySelectorAll('.sw')].find(x => (x.title || x.getAttribute('aria-label') || x.textContent).trim() === p);
      if (!s) return [...document.querySelectorAll('.sw')].map(x => x.title || x.getAttribute('aria-label')).slice(0, 30); s.click(); return 'ok' }''', PAINT)
    log(f'paint {PAINT}: {sw}')
    pg.evaluate("h => { const e = document.getElementById('hueR'); e.value = h; e.dispatchEvent(new Event('input', {bubbles: true})) }", HUE)
    pg.wait_for_timeout(6000)                                   # door, decor loads and eases settle on the real clock
    # the scene is complete only when the page has uploaded everything it will: wait until the renderer's texture, geometry and
    # program counts stay put for 10 s (a slower pod started tracing at 128 of 257 textures: no decor, wrong exposure)
    last, still = None, 0
    mintex = int(os.environ.get('FILM_MIN_TEX', '0'))                  # optional floor; the live view alone holds about 128 before the tracer adds its own
    for _ in range(120):
        cur = pg.evaluate('() => { const m = window.__film().R.info; return [m.memory.textures, m.memory.geometries, (m.programs || []).length] }')
        still = still + 1 if cur == last else 0; last = cur
        if still >= 5 and cur[0] >= mintex: break
        pg.wait_for_timeout(2000)
    log(f'scene ready: renderer counts {last} (stable {still} reads)')
    d = pg.evaluate('() => { const d = window.__svDesign(); return { space: d.space, size: d.size, state: d.state, dotSp: d.dotSp, car: d.car, carCol: d.carCol, dec: d.dec, wall: d.wall, hid: d.hid, door: d.door, light: document.getElementById("designer").dataset.light, haze: window.__haze(), hue: document.getElementById("hueR").value } }')
    log('design ' + json.dumps(d))
    return d


def main():
    site, out = sys.argv[1], sys.argv[2]
    n = int(sys.argv[3]) if len(sys.argv) > 3 else 1800; spp = int(sys.argv[4]) if len(sys.argv) > 4 else 96
    w = int(sys.argv[5]) if len(sys.argv) > 5 else 1920; h = int(sys.argv[6]) if len(sys.argv) > 6 else 1080
    fps = int(sys.argv[7]) if len(sys.argv) > 7 else 30; preroll = float(os.environ.get('FILM_PREROLL', PREROLL))
    first, every = int(os.environ.get('FILM_FROM', '0')), int(os.environ.get('FILM_EVERY', '1'))
    done = []; ref_ms = float(os.environ.get('FILM_REF_MS', '0'))
    last = int(os.environ.get('FILM_TO', str(n))); fgain = float(os.environ.get('FILM_GAIN', '0'))   # shards of one film: a frame range each, one shared exposure
    todo = 0 if os.environ.get('FILM_CAMONLY') else (min(n, last) - first + every - 1) // every      # a camera-only run traces nothing, so spends nothing
    ok, why = preflight.check(os.environ.get('FILM_TESTCLIP_RECORD', ''), site, todo)      # a render of more than a test clip starts only on a passed PC test clip record
    if not ok:
        print('PREFLIGHT: refused: ' + why, flush=True); sys.exit(4)
    os.makedirs(out, exist_ok=True); logf = open(os.path.join(out, 'render.log'), 'a', encoding='utf-8')
    render_log.begin(out, __file__)   # every run saves its settings and log (render-records/garage-film/)
    if not preflight.page_ready(site, os.environ.get('FILM_PAGE', 'index.html')):
        print('PREFLIGHT: refused: ' + preflight.NO_HOOKS, flush=True); sys.exit(5)
    def log(s):
        line = time.strftime('%H:%M:%S ') + s; print(line, flush=True); logf.write(line + '\n'); logf.flush()

    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=site)); srv.daemon_threads = True
    port = srv.server_address[1]; threading.Thread(target=srv.serve_forever, daemon=True).start()
    errs = []
    camonly = [] if os.environ.get('FILM_CAMONLY') else None
    show = [] if os.environ.get('FILM_SHOW_EXPORT') else None   # the page's real ceiling show per frame (blender_garage.py GARAGE_SHOW)
    dotlog = []      # every stepped frame: the ceiling's grid pitch (pitch_check.py)
    poses = []       # every stepped frame: the camera pose (seam_check.py)
    carbox = []      # every stepped frame: the car's box on screen (look_check.py)
    raster = {int(x) for x in os.environ.get('FILM_RASTER', '').split(',') if x}; raster_n = {}
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(channel='chromium', headless=True, args=os.environ.get('FILM_ARGS', '--use-angle=vulkan --ignore-gpu-blocklist --enable-gpu --disable-gpu-watchdog --disable-renderer-backgrounding --disable-background-timer-throttling --disable-backgrounding-occluded-windows').split())
            try:
                pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=1)
                pg.on('pageerror', lambda e: errs.append(str(e)))
                pg.on('console', lambda m: m.type in ('error', 'warning') and errs.append(m.text[:200]))
                pg.add_init_script(CLOCK)
                if os.environ.get('FILM_HAZE_OFF') == '1': pg.add_init_script('window.__hazeOff = true')   # proof only: the same frame without the haze layer, beside the film's own
                reqs = []; pg.on('request', lambda r: '/people/' in r.url and reqs.append(r.url))
                pg.goto(f'http://127.0.0.1:{port}/' + os.environ.get('FILM_PAGE', 'index.html'), wait_until='load')
                d = setup(pg, log)
                json.dump(d, open(os.path.join(out, 'design.json'), 'w'), indent=1)
                mode = os.environ.get('FILM_MODE', 'wander'); pg.evaluate("m => document.querySelector('[data-mode=\"' + m + '\"]').click()", mode); pg.wait_for_timeout(1500)
                song, sT0 = os.environ.get('FILM_SONG'), float(os.environ.get('FILM_SONG_T0', '0'))
                if song:      # Lloyd 2026-12-18 19:49: the track plays, with its light show. The page's own music mode reads the file (its analyser builds the cue sheet, no new show); the song clock is then ours: window.__songT = song seconds of this frame
                    t_an = time.time()
                    pg.evaluate("async b64 => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);"
                                " await window.__musFile(new File([u], 'song.mp3', { type: 'audio/mpeg' })); const el = window.__mu.el; el.pause(); window.__songT = 0; el.presentationTime = () => window.__songT; Object.defineProperty(el, 'currentTime', { get: () => window.__songT, set: () => {}, configurable: true }) }",   # the page's room-light follower reads currentTime, not presentationTime: without this it never advanced, so the room light, the car light and the haze stayed at the first (dark) value
                                base64.b64encode(open(song, 'rb').read()).decode())
                    log(f'SONG: {os.path.basename(song)} read by the page music code in {time.time() - t_an:.0f} s, show on: ' + json.dumps(pg.evaluate('() => ({on: window.__mu.on, kind: window.__mu.kind, bpm: window.__mu.bpm, cue: !!(window.__mu.show && window.__mu.show.cue)})')))
                    log('SHEET: ' + json.dumps(pg.evaluate('() => { const s = window.__sheet || {}; return {keys: Object.keys(s), dur: s.duration || s.dur, sections: (s.sections || s.parts || []).slice(0, 40) } }'))[:1500])
                if song:      # the song read can move the view (it scrolls the garage into frame): pick the camera mode again
                    pg.evaluate("m => document.querySelector('[data-mode=\"' + m + '\"]').click()", mode); pg.wait_for_timeout(1500)
                pg.add_style_tag(content='body *{visibility:hidden !important} canvas{visibility:visible !important}')
                look = dict(json.loads(os.environ['FILM_LOOK']) if os.environ.get('FILM_LOOK') else LOOK)      # the floor finish, the trace-only key lights and the camera arc (index.html __filmLook)
                if os.environ.get('FILM_PC_LITE') == '1': look.update(PC_LITE)
                log('look (black epoxy floor, key lights, camera arc, PC lite %s): ' % os.environ.get('FILM_PC_LITE', '0') + str(pg.evaluate('o => window.__filmLook(o)', look)))
                pg.wait_for_timeout(int(os.environ.get('FILM_PRE_JITTER_MS', '0')))   # test only: simulate a slower or faster machine before the clock starts
                pg.evaluate('window.__vstart()')
                if os.environ.get('FILM_NO_RESET') != '1': log('camera reset to the fixed first pose: ' + str(pg.evaluate('([m, f]) => window.__filmReset(m, f)', [mode, float(os.environ.get('FILM_FOV', str(UPRIGHT_FOV) if h > w else '0'))])))   # pure function of the frame number; FILM_NO_RESET=1 only to reproduce the old fault
                if song: pg.evaluate(f'window.__songT = {sT0}')
                for _ in range(int((preroll if mode == 'wander' else 0) * fps)): pg.evaluate(STEP, fps)
                cv = pg.evaluate('[window.__film().R.domElement.width, window.__film().R.domElement.height]'); wd = json.dumps(pg.evaluate('window.__wander()'))[:300]
                log(f'{mode} {wd} canvas {cv}')
                sk = pg.evaluate('() => { let n = 0, v = 0; window.__film().S.traverse(o => { if (o.isSkinnedMesh) { n++; if (o.visible) v++ } }); return [n, v] }')
                log(f'PEOPLE CHECK: skinned meshes in scene {sk[0]} (visible {sk[1]}); people files requested {reqs}; decor people flag {d["dec"]["people"]}')
                for i in range(min(n, last)):
                    if song: pg.evaluate(f'window.__songT = {sT0 + i / fps}')
                    st = pg.evaluate(STEP, fps)
                    if camonly is not None: camonly.append(st)
                    if show is not None: show.append(pg.evaluate('p => window.__dotExport(p)', not show))
                    if i % 30 == 0 and os.environ.get('FILM_STATE_LOG'): log('state ' + str(i) + ' ' + json.dumps(pg.evaluate("() => ({arr: window.__arr(), hero: (document.querySelector('.hero') || {}).className, body: document.body.className, t: performance.now() | 0, mu: window.__mu && window.__mu.on})")))
                    if i % 120 == 0: log(f'step {i} camera {st[1:4]}')
                    poses.append(st); carbox.append(pg.evaluate('() => window.__carBox()')); dotlog.append(pg.evaluate('() => window.__dotCheck()'))
                    if i < first or (every > 1 and i % every): continue
                    if camonly is not None and i in raster:      # FILM_RASTER=<frames>: the live view with Heavy haze and with none, same frame (haze proof, no trace)
                        for lvl in (3, 0, 3):
                            pg.evaluate('l => window.__haze(l)', lvl); pg.evaluate(STEP, 1e9); pg.wait_for_timeout(300)
                            if lvl == 0 or raster_n.get(i) is None: pg.screenshot(path=os.path.join(out, f'raster-{i:05d}-haze{lvl}.png')); raster_n[i] = 1
                        log('CEIL STAT ' + json.dumps(pg.evaluate('() => window.__ceilStat()')))
                        for sg in [x for x in os.environ.get('FILM_RASTER_SIGS', '').split(',') if x]:
                            pg.evaluate('v => window.__hazeSig(v)', float(sg)); pg.evaluate(STEP, 1e9); pg.wait_for_timeout(300)
                            pg.screenshot(path=os.path.join(out, f'raster-{i:05d}-sig{sg}.png'))
                        pg.evaluate('() => window.__hazeSig && window.__hazeSig(1)')
                        log(f'raster frame {i}: haze3 + haze0 saved, haze state {pg.evaluate("() => window.__haze()")}')
                    if camonly is not None: continue      # FILM_CAMONLY: camera poses only, nothing traced
                    fp = os.path.join(out, f'f{i:05d}.jpg')
                    if os.path.exists(fp) and os.path.getsize(fp) > 1000:
                        continue
                    gp = os.path.join(out, 'gain.txt'); g0 = fgain or (float(open(gp).read()) if os.path.exists(gp) else 0)
                    r = pg.evaluate(TRACE, [spp, g0])
                    if os.environ.get('FILM_DIAG'): log('DIAG frame %d: %s' % (i, json.dumps(pg.evaluate('() => window.__P.diag()'))))
                    if not g0: open(gp, 'w').write(f'{r["gain"]:.6f}')
                    open(fp, 'wb').write(base64.b64decode(r['url'].split(',', 1)[1]))
                    done.append(fp)
                    # FROZEN GUARD (2026-12-18): after the first 20 traced frames, then every 100, neighbours must differ; and a frame
                    # under a fifth of the measured test time (FILM_REF_MS) means the tracer stopped tracing. Stop loud, exit 3.
                    if len(done) >= 6 and (len(done) == 20 or len(done) % 100 == 0 or guard.too_fast(r['ms'], ref_ms) and len(done) > 3):
                        bad = guard.frozen(done[-6:])
                        if bad is not None or guard.too_fast(r['ms'], ref_ms):
                            log(f'FROZEN: frame {i} repeats its neighbour or traced in {r["ms"]} ms against a test frame of {ref_ms} ms: render stopped'); os._exit(3)
                    if os.environ.get('FILM_DEBUG') or i < 3 or i % 30 == 0:
                        log(f'  step heroOff {st[0]} camera {st[1:]}')
                        log(f'frame {i} mem {r["mem"]} glerr {r["err"]} s0 {r["s0"]} lost {r["ctxLost"]} samples {r["samples"]:.1f} {r["ms"]} ms gain {r["gain"]:.2f} live {r["live"]:.1f} cam {pg.evaluate("window.__wander().mi")}')
            except BaseException:
                import traceback; log('FAILED ' + traceback.format_exc()[-1500:]); log('PAGE MESSAGES before the failure: ' + json.dumps(errs[-12:])); os._exit(1)
            json.dump(dotlog, open(os.path.join(out, 'dotcheck.json'), 'w')); json.dump(poses, open(os.path.join(out, 'poses.json'), 'w')); json.dump(carbox, open(os.path.join(out, 'carbox.json'), 'w'))
            if camonly is not None: json.dump(camonly, open(os.path.join(out, 'camera.json'), 'w'))
            if show is not None: json.dump({'fps': fps, 'first': 0, 'song_t0': float(os.environ.get('FILM_SONG_T0', '0')), 'pos': show[0]['pos'] if show and show[0] else None, 'car': show[0].get('car') if show and show[0] else None, 'poses': poses, 'rgb': [s['rgb'] if s else None for s in show]}, open(os.environ['FILM_SHOW_EXPORT'], 'w'))
            log(f'all {n} frames on disk; page errors {errs[:5]}')
            os._exit(0)               # never b.close(): the GPU process can hang a clean close (probe 2); exiting ends the browser with us
    finally:
        srv.shutdown()


if __name__ == '__main__':
    main()

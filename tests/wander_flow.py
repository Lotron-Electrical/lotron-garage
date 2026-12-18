# Wander keep-test (Lloyd 2026-12-14 06:35: "the camera needs to flow between shots. No cutting", "One continuous shot. No fast
# movements", "But don't get stuck looking at the wall for too long either"). Red on the cut version (9 cuts in 75 s, 5.4 m jumps).
# A full Wander pass per song at phone size, every frame's camera logged in the page; exit 1 on any cut.
#  cut   = one frame where the camera moves > 0.20 m or turns > 15 deg (a teleport; the page caps 0.3 m/s and 10 deg/s)
#  slow  = over any half second the camera stays under 0.35 m/s and 12 deg/s (else exit 1)
#  wall  = longest stretch (1 s samples) where walls fill > 50 % of the frame
#  fails also when: Wander never ran or saw under 3 shots (give it 120 s+ a song: a trip can take 23 s), a planned trip is over the
#  caps, in the car or the walls, or over 30 s; turning the phone mid-shot lands on another shot or cuts; a frame passes through the car
# MUS_DIR=<songs> python tests/wander_flow.py <url> <out_dir> <tag> <orient p|l> <seconds_per_song> <song ids comma> [video]
import json, os, sys, time, math
from playwright.sync_api import sync_playwright

URL, OUT, TAG, ORI, SECS, IDS = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], float(sys.argv[5]), sys.argv[6].split(',')
VIDEO = len(sys.argv) > 7 and sys.argv[7] == 'video'
A = os.environ.get('MUS_DIR', '').rstrip('/') + '/'   # the folder holding the test songs (not in this repo)
SONGS = {'wo': A + 'wo/wo.mp3', 'uw': A + 'uw/uw.mp3', 'rb': A + 'rb/rb.mp3', 'ih': A + 'ih/ih.mp3', 'dd': A + 'dd.mp3', 'strobe': A + 'lloyd/t9.mp3'}
VW, VH = (412, 915) if ORI == 'p' else (915, 412)
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
def log(*a): print(f'[{time.time()-T0:7.1f}s]', TAG, *a, flush=True)

LOGGER = """()=>{if(window.__flowOn)return;window.__flowOn=true;window.__flowLog=[];window.__wallLog=[];const C=window.__C,d=new window.__THREE.Vector3(),pv=C.position.clone();let lastWall=0;window.__flowCross=0;
  const f=()=>{const t=performance.now(),w=window.__wander();C.getWorldDirection(d);
    window.__flowLog.push([t,C.position.x,C.position.y,C.position.z,d.x,d.y,d.z,C.fov,w.on?1:0,w.mi,w.flow?1:0]);
    if(w.on&&pv.distanceTo(C.position)>1e-4&&window.__crossCheck(pv.clone(),C.position.clone()))window.__flowCross++;pv.copy(C.position);   // through the car's surface
    if(w.on&&t-lastWall>1000){lastWall=t;const s=window.__wanderShare(14);window.__wallLog.push([t,s.wall,s.ceil,s.car,s.floor,w.mi,w.flow?1:0])}
    if(window.__flowOn)requestAnimationFrame(f)};requestAnimationFrame(f)}"""

def analyse(fr, wl):
    jumps, vmax, wmax, cuts, n = 0.0, 0.0, 0.0, [], 0
    worst = None
    for a, b in zip(fr, fr[1:]):
        if not (a[8] and b[8]): continue
        dt = (b[0] - a[0]) / 1000
        if dt <= 0: continue
        dp = math.dist(a[1:4], b[1:4])
        dot = max(-1, min(1, a[4]*b[4] + a[5]*b[5] + a[6]*b[6]))
        da = math.degrees(math.acos(dot))
        n += 1
        if dp > jumps: jumps = dp
        if dp > 0.20 or da > 15: cuts.append({'t': round((b[0]-fr[0][0])/1000, 2), 'dp': round(dp, 2), 'deg': round(da, 1), 'mi': [a[9], b[9]]})
        if dt >= 0.012 and dt < 0.2:
            v, w = dp / dt, da / dt
            if v > vmax: vmax = v; worst = {'t': round((b[0]-fr[0][0])/1000, 2), 'v': round(v, 3), 'dt': round(dt, 3), 'mi': b[9], 'flow': b[10]}
            wmax = max(wmax, w)
    # what the eye sees: speed and turn over half-second windows (single frames carry the logger's timing jitter)
    vw = ww = 0.0; j = 0; on = [f for f in fr if f[8]]
    for i in range(len(on)):
        while j < len(on) and on[j][0] - on[i][0] < 500: j += 1
        if j >= len(on): break
        a, b = on[i], on[j]; dt = (b[0] - a[0]) / 1000
        vw = max(vw, math.dist(a[1:4], b[1:4]) / dt)
        ww = max(ww, math.degrees(math.acos(max(-1, min(1, a[4]*b[4] + a[5]*b[5] + a[6]*b[6])))) / dt)
    # longest wall stretch: consecutive 1 s samples with wall > 0.5
    best, cur, start = 0.0, 0.0, None
    for a, b in zip(wl, wl[1:]):
        if a[1] > 0.5 and b[1] > 0.5:
            cur += (b[0] - a[0]) / 1000; best = max(best, cur)
        else: cur = 0
    walls = [x[1] for x in wl]
    return {'frames': n, 'cuts': len(cuts), 'cut_list': cuts[:12], 'max_frame_jump_m': round(jumps, 3), 'top_speed_mps': round(vw, 3), 'top_turn_dps': round(ww, 1), 'frame_speed_max_mps': round(vmax, 3), 'frame_turn_max_dps': round(wmax, 1), 'wall_samples': len(wl), 'wall_over_half_samples': sum(1 for x in walls if x > .5),
            'longest_wall_s': round(best, 1), 'mean_wall': round(sum(walls)/max(1, len(walls)), 3), 'mean_ceil': round(sum(x[2] for x in wl)/max(1, len(wl)), 3),
            'mean_car': round(sum(x[3] for x in wl)/max(1, len(wl)), 3), 'moves_seen': sorted(set(x[9] for x in fr if x[8]))}

R = {'url': URL, 'tag': TAG, 'orient': ORI, 'viewport': [VW, VH], 'songs': {}, 'console_errors': []}
with sync_playwright() as pw:
    b = pw.chromium.launch(headless=True, args=['--autoplay-policy=no-user-gesture-required', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
    kw = dict(viewport={'width': VW, 'height': VH}, device_scale_factor=2, is_mobile=True, has_touch=True)
    if VIDEO: kw['record_video_dir'] = OUT; kw['record_video_size'] = {'width': VW, 'height': VH}
    ctx = b.new_context(**kw)
    page = ctx.new_page(); page.set_default_timeout(300000)
    page.on('console', lambda m: m.type == 'error' and R['console_errors'].append(m.text[:200]))
    page.on('pageerror', lambda e: R['console_errors'].append('pageerror ' + str(e)[:200]))
    page.goto(URL, wait_until='load', timeout=300000)
    page.wait_for_function('!!(window.__enter&&window.__wander&&window.__musFile&&window.__wanderShare)', timeout=300000)
    page.wait_for_timeout(4000)
    page.evaluate("window.__enter('garage')")
    page.wait_for_selector('#selOk', state='visible', timeout=300000)
    page.wait_for_timeout(3000)
    page.click('#selOk')
    page.wait_for_timeout(9000)
    page.evaluate('scrollTo(0,0)')
    for sid in IDS:
        page.evaluate('()=>{window.__flowOn=false}')
        page.wait_for_timeout(100)
        page.set_input_files('#musFile', SONGS[sid])
        page.wait_for_function("window.__mu&&window.__mu.on&&window.__mu.el&&window.__mu.el.currentTime>0.2", timeout=600000)
        # A song now opens in Orbit. Exercise Wander by choosing it explicitly.
        if page.evaluate("__exit()==='orbit'"):
            page.mouse.click(180, 240)
        if not page.evaluate("__wander().on"):
            page.evaluate("document.querySelector('[data-mode=wander]').click()")
        page.wait_for_function("__wander().on")
        page.evaluate(LOGGER)
        t_end = time.time() + SECS
        while time.time() < t_end:
            page.wait_for_timeout(5000)
        w = page.evaluate('window.__wander()')
        fr = page.evaluate('window.__flowLog'); wl = page.evaluate('window.__wallLog')
        page.evaluate('()=>{window.__flowOn=false}')
        a = analyse(fr, wl); a['wander_on_end'] = w['on']; a['moves'] = w['moves']; a['through_car'] = page.evaluate('window.__flowCross')
        R['songs'][sid] = a
        json.dump({'frames': fr, 'wall': wl}, open(os.path.join(OUT, f'{TAG}-{sid}-frames.json'), 'w'))
        log(sid, 'cuts', a['cuts'], 'jump', a['max_frame_jump_m'], 'v', a['top_speed_mps'], 'turn', a['top_turn_dps'], 'wall', a['longest_wall_s'], 'through', a['through_car'], 'moves', a['moves_seen'])
        json.dump(R, open(os.path.join(OUT, f'{TAG}-results.json'), 'w'), indent=1)
    # every planned trip (shot end to next shot start) under the caps, never in the car or the walls, none over 30 s
    T = page.evaluate('window.__wanderTrips?window.__wanderTrips():[]'); R['trips'] = T   # none on a version without the hook: fails
    R['trips_bad'] = [x for x in T if x['v'] > .31 or x['turn'] > 10.5 or x['inCar'] or x['out'] or x['dur'] > 30]
    log('trips', len(T), 'bad', len(R['trips_bad']), 'max dur', max((x['dur'] for x in T), default=None))
    # turning the phone mid-shot keeps the same shot (by its place in the shot list), and flows there with no cut
    # ensure that the turn is tested inside Wander
    if not page.evaluate('window.__wander().on'): page.evaluate("document.querySelector('[data-mode=wander]').click()"); page.wait_for_timeout(1500)
    page.evaluate('window.__wanderSeek(1,1)')   # shot 1 is a different shot in the two orders (review round 2)
    page.wait_for_timeout(800)
    w0 = page.evaluate('window.__wander()'); page.evaluate(LOGGER)
    page.set_viewport_size({'width': VH, 'height': VW}); page.wait_for_timeout(2500)
    w1 = page.evaluate('window.__wander()'); fr = page.evaluate('window.__flowLog'); xc = page.evaluate('window.__flowCross'); page.evaluate('()=>{window.__flowOn=false}')
    page.set_viewport_size({'width': VW, 'height': VH}); page.wait_for_timeout(1500)
    rt = analyse(fr, []); R['turn'] = {'before': [w0.get('si'), w0['kind']], 'after': [w1.get('si'), w1['kind']], 'cuts': rt['cuts'], 'max_frame_jump_m': rt['max_frame_jump_m'], 'through_car': xc, 'frames': rt['frames']}
    log('turn', R['turn'])
    page.evaluate("document.querySelector('[data-mus=off]')&&document.querySelector('[data-mus=off]').click()")
    vid = page.video.path() if VIDEO else None
    ctx.close(); b.close()
    if vid: R['video'] = vid
json.dump(R, open(os.path.join(OUT, f'{TAG}-results.json'), 'w'), indent=1)
tot = sum(s['cuts'] for s in R['songs'].values())
fast = [k for k, s in R['songs'].items() if s['top_speed_mps'] > .35 or s['top_turn_dps'] > 12 or s['through_car']]
empty = [k for k, s in R['songs'].items() if s['frames'] < 500 or len(s['moves_seen']) < 3]   # Wander ran and went through shots
turn_ok = R['turn']['before'][0] is not None and R['turn']['before'][0] == R['turn']['after'][0] and R['turn']['cuts'] == 0 and not R['turn']['through_car'] and R['turn']['frames'] > 30
ok = tot == 0 and not fast and not empty and not R['trips_bad'] and R['trips'] and turn_ok and not R['console_errors']
print('empty', empty, 'trips_bad', len(R['trips_bad']), 'turn_ok', turn_ok, flush=True)
print('RESULT', TAG, 'cuts', tot, 'fast', fast, 'PASS' if ok else 'FAIL', flush=True)
sys.exit(0 if ok else 1)

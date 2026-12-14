# Custom designer keep-test, Big list #5 (TODO 2026-12-10: "Custom designer: mixed bar/dots/neon per run, curves/shapes,
# suspended runs, draw in 3D"). Red on the build before it (no Neon kind, no per-run panel, no In 3D tool).
# At phone size it proves, exit 1 on any miss:
#  mixed   a bar ceiling with a neon run and a hung dot run builds both extra runs, lights them, prices them in the estimate
#  panel   a tapped point opens "This run" + "Hang"; Neon / 0.3 m change that run; both rows sit inside the screen
#  3d      In 3D closes the plan, shows its bar, two taps on the ceiling + Finish run add a run, Done closes the bar
#  text    every new control's text is 12 px or more; no script error (a file the local test server drops is not one)
# python tests/designer_mix.py <url> <cdp_port> <out_dir> [w h]
import json, os, sys, time
from playwright.sync_api import sync_playwright

URL, PORT, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
VW, VH = (int(sys.argv[4]), int(sys.argv[5])) if len(sys.argv) > 5 else (390, 844)
os.makedirs(OUT, exist_ok=True)
fails, errs = [], []
def ok(name, cond, info=''):
    print(('PASS ' if cond else 'FAIL ') + name + (' ' + str(info) if info else ''), flush=True)
    if not cond: fails.append(name)

with sync_playwright() as p:
    br = p.chromium.connect_over_cdp(f'http://127.0.0.1:{PORT}')
    ctx = br.new_context(viewport={'width': VW, 'height': VH}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('requestfailed', lambda r: print('REQFAIL', r.url[:120], flush=True))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'favicon' not in m.text and 'Failed to load resource' not in m.text else None)
    pg.goto(URL, wait_until='load')
    pg.wait_for_function('()=>window.__custom&&window.__GW', timeout=60000)
    time.sleep(4)
    pg.evaluate("()=>document.getElementById('enter').click()"); time.sleep(5)   # the real way in: Start your design
    pg.evaluate("()=>{const b=document.getElementById('selOk');if(b&&b.offsetParent)b.click()}"); time.sleep(3)   # then Select the car
    has = pg.evaluate("()=>({neon:!!document.getElementById('dNeon'),d3:!!document.getElementById('dIn3'),run:!!document.getElementById('dRun'),mix:typeof window.__mix})")
    ok('ui present (Neon kind, In 3D tool, per-run row, mix engine)', has['neon'] and has['d3'] and has['run'] and has['mix'] == 'function', has)
    if fails:
        print('RESULT: FAIL', fails); ctx.close(); sys.exit(1)
    # a bar ceiling: one main run, one neon run, one dot run hung 0.6 m
    pg.evaluate("""()=>{const W=window.__GW(),D=window.__GD(),x=W/2-.8,z=D/2-.8;
      window.__custom([[[-x,-z],[x,-z]],[[-x,0],[x,0]],[[-x,z],[x,z]]],'bar',[0,{k:'neon'},{k:'dots',h:.6}])}""")
    try: pg.wait_for_function('()=>window.__mix().length===2&&window.__mix().every(m=>m.lit>0)', timeout=20000)   # the arrival scan lights the room front to back
    except Exception: pass
    mix = pg.evaluate('()=>window.__mix()')
    ok('mixed: two extra runs built (neon + hung dots)', sorted((m['k'], m['h']) for m in mix) == [('dots', 0.6), ('neon', 0)], mix)
    ok('mixed: both extra runs lit by the show', all(m['lit'] > 0 for m in mix), [m['lit'] for m in mix])
    est = pg.evaluate("()=>{const e=document.getElementById('est');return e?e.textContent:''}")
    ok('mixed: estimate names the mixed runs', 'Mixed runs' in est and 'neon flex' in est and 'hung' in est, est[:160])
    ok('mixed: mixed runs priced', pg.evaluate('()=>window.__mixTot()') > 0)
    # open the plan, tap the neon run's first point
    pg.evaluate("()=>{const b=document.querySelector('[data-k=style][data-v=custom]');b?b.click():null}")
    time.sleep(1)
    ok('plan open', pg.evaluate("()=>!document.getElementById('draw').hidden"))
    pg.screenshot(path=f'{OUT}/plan-mixed-{VW}.png')
    pt = pg.evaluate("""()=>{const c=document.getElementById('plan'),b=c.getBoundingClientRect(),W=window.__GW(),D=window.__GD(),PX=b.width/W,r=window.__custom()[1][0];
      return {x:b.left+(r[0]+W/2)*PX,y:b.top+(r[1]+D/2)*PX}}""")
    pg.mouse.click(pt['x'], pt['y']); time.sleep(.5)
    vis = pg.evaluate("""()=>['dRun','dHang'].map(id=>{const e=document.getElementById(id);e.scrollIntoView({block:'nearest'});const b=e.getBoundingClientRect();
      return {id,hidden:e.hidden,in:b.top>=0&&b.bottom<=innerHeight&&b.left>=0&&b.right<=innerWidth+1}})""")
    ok('panel: This run + Hang open on a tapped point, inside the screen', all(not v['hidden'] and v['in'] for v in vis), vis)
    on = pg.evaluate("()=>document.querySelector('#dRun .on')?.dataset.rk")
    ok('panel: shows the run is neon', on == 'neon', on)
    pg.screenshot(path=f'{OUT}/plan-panel-{VW}.png')
    pg.click('#dRun [data-rk=dots]'); time.sleep(.6)
    pg.click('#dHang [data-rh=".3"]'); time.sleep(.6)
    mix = pg.evaluate('()=>window.__mix()')
    ok('panel: Dots + 0.3 m changed that run', sorted((m['k'], m['h']) for m in mix) == [('dots', 0.3), ('dots', 0.6)], mix)
    pg.click('#dRun [data-rk=bar]'); time.sleep(.6)
    mix = pg.evaluate('()=>window.__mix()')
    ok('panel: Bar + hung stays a hung bar run', ('bar', 0.3) in [(m['k'], m['h']) for m in mix], mix)
    small = pg.evaluate("""()=>[...document.querySelectorAll('#dNeon,#dIn3,#dRun button,#dRun .dlab,#dHang button:not([hidden]),#dHang .dlab')]
      .map(e=>[e.textContent,parseFloat(getComputedStyle(e).fontSize)]).filter(x=>x[1]<12)""")
    ok('text: new plan controls 12 px or more', not small, small)
    # draw in 3D
    n0 = len(pg.evaluate('()=>window.__custom()'))
    pg.click('#dIn3'); time.sleep(3.5)
    st = pg.evaluate('()=>window.__d3()')
    ok('3d: plan closed, bar shown', st['on'] and st['bar'] and pg.evaluate("()=>document.getElementById('draw').hidden"), st)
    bars = pg.evaluate("""()=>[...document.querySelectorAll('#d3Bar button,#d3Msg')].map(e=>{const b=e.getBoundingClientRect(),
      t=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);return {t:e.textContent,in:b.top>=0&&b.bottom<=innerHeight&&b.left>=0&&b.right<=innerWidth,
      top:!!t&&(t===e||e.contains(t)),px:parseFloat(getComputedStyle(e).fontSize)}})""")
    jo = pg.evaluate("""()=>{const d=document.getElementById('d3Bar').getBoundingClientRect();return [...document.querySelectorAll('.joy')].filter(j=>getComputedStyle(j).display!=='none')
      .map(j=>{const b=j.getBoundingClientRect();return b.left<d.right&&b.right>d.left&&b.top<d.bottom&&b.bottom>d.top})}""")
    ok('3d: bar clear of the Move / Look sticks', not any(jo), jo)
    ok('3d: every bar control on screen, on top, 12 px+', all(b['in'] and b['top'] and b['px'] >= 12 for b in bars), bars)
    pg.screenshot(path=f'{OUT}/d3-start-{VW}.png')
    for fx in (.35, .65):
        pg.mouse.click(VW * fx, VH * .3); time.sleep(.5)
    st = pg.evaluate('()=>window.__d3()')
    ok('3d: two taps on the ceiling lay two points', st['pts'] == 2, st)
    pg.screenshot(path=f'{OUT}/d3-points-{VW}.png')
    pg.click('#d3Fin'); time.sleep(1)
    st = pg.evaluate('()=>window.__d3()')
    ok('3d: Finish run adds the run', st['runs'] == n0 + 1 and st['pts'] == 0, st)
    pg.screenshot(path=f'{OUT}/d3-run-{VW}.png')
    pg.click('#d3Undo'); pg.click('#d3Undo'); time.sleep(.8)
    st = pg.evaluate('()=>window.__d3()')
    ok('3d: Undo removes only the run laid in 3D, never a plan run', st['runs'] == n0, st)
    pg.click('#d3Done'); time.sleep(.6)
    st = pg.evaluate('()=>window.__d3()')
    ok('3d: Done closes the bar', not st['on'] and not st['bar'], st)
    pg.screenshot(path=f'{OUT}/d3-done-{VW}.png')
    ok('no console error', not errs, errs[:5])
    ctx.close()
print('RESULT:', 'PASS' if not fails else 'FAIL ' + json.dumps(fails))
sys.exit(1 if fails else 0)

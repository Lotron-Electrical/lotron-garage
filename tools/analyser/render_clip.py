"""A frame-exact clip of the garage show at phone size, with the song's sound (Lloyd 2026-12-14: "Can you show me the clip").

The song is paused and stepped to each frame's time; the page draws a paused song at exactly el.currentTime. The page's clock is
stepped by the same 1/fps, so its easing (exposure) runs at real speed. Each frame is a screenshot with the page's controls hidden,
so only the 3D view shows. The audio is cut from the same song at the same times. A car is parked first, as on his phone: while a
car arrives, the arrival sequence owns the ceiling.

usage: python tools/analyser/render_clip.py <site dir> <song mp3> <start s> <secs> <out.mp4> [fps] [label]    (run it through hwq)
       RC_LOOKUP=0.68 films looking up at the ceiling from the front of the room, as Lloyd holds his phone
Resource cost: one headless Chromium and one local HTTP server thread, both closed at the end (also on an error); about 3 GB; frames
are written next to out.mp4 (out.mp4.frames, deleted after the mux); about 5 frames a second on the RTX 3060 Ti.
"""
import sys, os, threading, functools, http.server, socketserver, subprocess, shutil
from playwright.sync_api import sync_playwright

CLOCK = """(() => { const real = performance.now.bind(performance); let base = null, v = 0;
  performance.now = () => base === null ? real() : base + v;
  window.__vstart = () => { base = real(); v = 0 }; window.__vstep = ms => { v += ms } })();"""

def main():
    site, song, t0, secs, out = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]), sys.argv[5]
    fps = int(sys.argv[6]) if len(sys.argv) > 6 else 30; label = sys.argv[7] if len(sys.argv) > 7 else ''
    fr = out + '.frames'; shutil.rmtree(fr, ignore_errors=True); os.makedirs(fr)
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=site)); srv.daemon_threads = True
    port = srv.server_address[1]; threading.Thread(target=srv.serve_forever, daemon=True).start()
    mp3 = open(song, 'rb').read(); errs = []; n = int(secs * fps)
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(channel='chromium', headless=True, args=['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'])
            try:
                pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
                pg.on('pageerror', lambda e: errs.append(str(e)))
                pg.add_init_script(CLOCK)
                pg.route('**/__song.mp3', lambda r: r.fulfill(status=200, body=mp3, headers={'content-type': 'audio/mpeg'}))
                pg.goto(f'http://127.0.0.1:{port}/index.html', wait_until='load')
                pg.wait_for_function('window.__enter && window.__musFile && window.__IM && window.__IM()', timeout=120000)
                pg.wait_for_timeout(4000); pg.evaluate('window.__enter()'); pg.wait_for_timeout(5000)
                pg.evaluate("document.getElementById('selOk').click()"); pg.wait_for_timeout(3000)
                pg.wait_for_function('!window.__arr().on', timeout=120000, polling=500); pg.wait_for_timeout(1500)
                pg.evaluate("fetch('/__song.mp3').then(r=>r.blob()).then(b=>window.__musFile(new File([b],'song.mp3',{type:'audio/mpeg'})))")
                pg.wait_for_function('window.__mu.on && window.__mu.el && window.__mu.show', timeout=180000)
                pg.add_style_tag(content='body *{visibility:hidden !important} canvas{visibility:visible !important}')
                # RC_LOOKUP=<pitch rad>: film from where Lloyd held his phone (02:13 recording): standing at the front of the room,
                # eye height, looking up at the ceiling's middle at that pitch, so the ceiling fills the top of the frame (sceptic list 2
                # fault 1: the wander's shots looked down at the car). Uses window.__fly, which the live site has too
                lk = os.environ.get('RC_LOOKUP')
                if lk:
                    # a song puts the camera in Wander; a tap on the scene leaves it (as on his phone), then the camera flies to the spot
                    for _ in range(3):
                        if 'wandering' not in pg.evaluate('document.body.className'): break
                        pg.touchscreen.tap(195, 420); pg.wait_for_timeout(1200)
                    pg.evaluate('''p => { const d = window.__GD() / 2 - .6, y = 1.5; window.__fly([0, y, d], [0, y + d * Math.tan(p), 0]) }''', float(lk))
                    pg.wait_for_timeout(4000)
                    print('look-up camera', pg.evaluate("[window.__camPos(), window.__yaw(), document.body.className, window.__GD()]"), flush=True)
                # play up to the start for real (exposure settles on the song), then step
                pg.evaluate(f'window.__mu.el.currentTime={max(0, t0 - 6)}'); pg.wait_for_timeout(int(min(6, t0) * 1000) + 500)
                pg.evaluate('window.__mu.el.pause(); window.__vstart()')
                for i in range(n):
                    t = t0 + i / fps
                    pg.evaluate("""t => new Promise(ok => { const el = window.__mu.el; window.__vstep(1000 / %d);
                      const go = () => requestAnimationFrame(() => requestAnimationFrame(() => ok()));
                      if (Math.abs(el.currentTime - t) < 1e-4) go(); else { el.addEventListener('seeked', go, { once: true }); el.currentTime = t } })""" % fps, t)
                    pg.screenshot(path=f'{fr}/f{i:05d}.jpg', type='jpeg', quality=85)
            finally:
                b.close()
    finally:
        srv.shutdown(); srv.server_close()
    vf = 'scale=540:-2'
    if label: vf += ",drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':text='%s':x=16:y=h-60:fontsize=28:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=8" % label.replace(':', '\\:')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', str(fps), '-i', f'{fr}/f%05d.jpg', '-ss', str(t0), '-t', str(secs), '-i', song,
      '-vf', vf, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-shortest', out], check=True)
    shutil.rmtree(fr, ignore_errors=True)
    print('wrote', out, 'frames', n, 'errors', errs[:3])

if __name__ == '__main__':
    main()

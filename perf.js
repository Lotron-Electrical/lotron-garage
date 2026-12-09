// Phone performance test (Lloyd 2026-12-09: "I'm concerned the website performance will be ass").
// Loaded only when the page is opened with ?perf. Runs three 12 s stages on the visitor's own device,
// shows the result on screen and posts it to /perf on the same server, so the numbers come back to us.
(function () {
  if (!/[?&]perf\b/.test(location.search)) return;
  const W = ms => new Promise(r => setTimeout(r, ms));
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:99999;background:rgba(0,0,0,.85);color:#efeae2;font:14px/1.5 system-ui,sans-serif;padding:14px 16px;border:1px solid #c9a46a;border-radius:10px';
  const say = h => { box.innerHTML = h };
  addEventListener('load', () => { document.body.appendChild(box); run() });

  // frames per second over ms, plus the slowest 5 % of frames (what stutter feels like)
  function sample(ms) {
    return new Promise(res => {
      const dts = []; let last = performance.now(); const end = last + ms;
      const f = () => { const n = performance.now(); dts.push(n - last); last = n; if (n < end) requestAnimationFrame(f); else done() };
      const done = () => {
        dts.shift(); const s = dts.slice().sort((a, b) => a - b), avg = dts.reduce((a, b) => a + b, 0) / dts.length;
        const p95 = s[Math.floor(s.length * .95)] || avg;
        res({ fps: +(1000 / avg).toFixed(1), low5: +(1000 / p95).toFixed(1), worstMs: +Math.max(...dts).toFixed(0), frames: dts.length });
      };
      requestAnimationFrame(f);
    });
  }
  function device() {
    let gpu = '';
    try { const gl = window.__R && window.__R.getContext(), e = gl && gl.getExtension('WEBGL_debug_renderer_info'); gpu = e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '' } catch (_) {}
    const cv = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];   // the 3D view, not the logo
    return { ua: navigator.userAgent, gpu, dpr: devicePixelRatio, screen: [screen.width, screen.height], canvas: cv ? [cv.width, cv.height] : null, cores: navigator.hardwareConcurrency || null, mem: navigator.deviceMemory || null };
  }
  async function run() {
    const t0 = performance.now(), out = { stages: {} };
    say('<b>Garage speed test</b><br>Loading the garage…<br>Keep the screen on, don\'t touch it.');
    // first-load timeline from the moment the page was requested: headline, garage, button (Lloyd: "takes a long time")
    for (let i = 0; i < 240 && !document.getElementById('intro')?.classList.contains('ready'); i++) await W(250);
    const nav = performance.timing.navigationStart;
    out.firstLoad = { headlineSec: window.__fontsAt ? +(window.__fontsAt / 1000).toFixed(1) : null,
      pageReadySec: +((performance.timing.domContentLoadedEventEnd - nav) / 1000).toFixed(1),
      buttonSec: +((Date.now() - nav) / 1000).toFixed(1) };
    const btn = document.getElementById('enter'); if (btn) btn.click();
    for (let i = 0; i < 160 && !(window.__carObj && window.__carObj()); i++) await W(250);
    out.loadSec = +((performance.now() - t0) / 1000).toFixed(1);
    await W(2500);
    say('<b>Garage speed test</b><br>1 of 3: choosing a car…'); out.stages.picker = await sample(12000);
    const ok = document.getElementById('selOk'); if (ok) ok.click(); await W(2000);
    say('<b>Garage speed test</b><br>2 of 3: ceiling animation…'); out.stages.garage = await sample(12000);
    if (window.__select && window.__selGo) { window.__select(); await W(800); window.__selGo(1) }
    say('<b>Garage speed test</b><br>3 of 3: car driving in…'); out.stages.drive = await sample(12000);
    out.device = device();
    let sent = 'sent ✓';
    try { const r = await fetch('perf', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(out) }); if (!r.ok) sent = 'not sent (' + r.status + ')' } catch (_) { sent = 'not sent' }
    const row = (n, s) => `<tr><td style="padding-right:14px;color:#c9a46a">${n}</td><td><b>${s.fps}</b> fps</td><td style="padding-left:14px;opacity:.7">low ${s.low5}</td></tr>`;
    say(`<b>Garage speed test: done</b> <span style="opacity:.6">(${sent})</span><table style="margin-top:6px">${row('Choosing a car', out.stages.picker)}${row('Ceiling', out.stages.garage)}${row('Driving in', out.stages.drive)}</table><div style="opacity:.6;margin-top:6px">Load ${out.loadSec} s · 60 fps = smooth · under 30 = choppy</div>`);
  }
})();

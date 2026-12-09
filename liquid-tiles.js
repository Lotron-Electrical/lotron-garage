// Kinetic light wall: 126 curved light bars on a triangular grid.
// Each bar turns on its own pivot. A pattern is a distance field: every bar turns so its arc lies along the
// field's contour through its pivot, and lights up when it sits on an outline. Neighbours on the same outline
// then line up end to end into one glowing curve. Bars turn at a motor-like limited speed, so a new pattern
// appears by every bar turning together, never by fading images.
(() => {
  const cv = document.getElementById('ltWall'); if (!cv || document.documentElement.classList.contains('in-studio')) return;   // hidden inside the studio: nothing to draw into
  const ctx = cv.getContext('2d'), nameEl = document.getElementById('ltName');

  // ---- distance-field helpers (q space: short axis x in -1..1, long axis y) ----
  const len = (x, y) => Math.hypot(x, y);
  const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25 };
  const circle = (x, y, cx, cy, r) => len(x - cx, y - cy) - r;
  function capsule(x, y, ax, ay, bx, by, r) {
    const px = x - ax, py = y - ay, bx2 = bx - ax, by2 = by - ay, h = Math.max(0, Math.min(1, (px * bx2 + py * by2) / (bx2 * bx2 + by2 * by2)));
    return len(px - bx2 * h, py - by2 * h) - r }
  function hexagon(x, y, r) {                                       // flat-top hexagon
    const kx = -.866025, ky = .5, kz = .57735; x = Math.abs(x); y = Math.abs(y);
    const d = 2 * Math.min(kx * x + ky * y, 0); x -= d * kx; y -= d * ky;
    x -= Math.max(-kz * r, Math.min(kz * r, x)); y -= r; return len(x, y) * Math.sign(y) }
  function triangle(x, y, r) {                                      // equilateral, pointing +x
    [x, y] = [y, -x]; const k = Math.sqrt(3); x = Math.abs(x) - r; y = y + r / k;
    if (x + k * y > 0) [x, y] = [(x - k * y) / 2, (-k * x - y) / 2];
    x -= Math.max(-2 * r, Math.min(0, x)); return -len(x, y) * Math.sign(y) }

  const AMBER = [255, 168, 72], BLUE = [96, 156, 255], VIOLET = [92, 70, 255];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  // ---- patterns: f = signed distance (outline at 0), lit(f,x,y,t), col(x,y,t) ----
  const outline = w => f => 1 - smooth(w * .55, w * 1.05, Math.abs(f));
  const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t) };
  const P = [
    { name: 'Triangle', f: (x, y) => triangle(x, y, .78), col: () => AMBER },
    { name: 'Hexagon ring', f: (x, y) => Math.max(hexagon(x, y, .62), -(len(x, y) - .24)), col: () => AMBER },
    { name: 'Turtle', f: (x, y) => {
        let b = capsule(x, y, 0, -.5, 0, .5, .36);
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) b = smin(b, capsule(x, y, sx * .2, sy * .5, sx * .66, sy * .82, .13), .18);
        b = smin(b, circle(x, y, 0, 1.08, .19), .16); b = smin(b, capsule(x, y, 0, -.8, 0, -1.12, .08), .14);
        return Math.max(b, -Math.min(circle(x, y, 0, .24, .13), circle(x, y, 0, -.24, .13))) }, col: () => AMBER },
    { name: 'Capsule', f: (x, y) => {
        let o = hexagon(y, x, .5) - .12; o = smin(o, capsule(x, y, -.78, 0, .78, 0, .14), .2);
        return Math.max(o, -capsule(x, y, 0, -.36, 0, .36, .15)) }, col: () => AMBER },
    { name: 'Beans', f: (x, y) => {
        const cy = .66, iy = Math.round(y / cy), ly = y - iy * cy, side = x < 0 ? -1 : 1, lx = (x - side * .5) * side;
        const flip = iy % 2 ? -1 : 1;
        const b = smin(circle(lx, ly, -.13, .05 * flip, .13), circle(lx, ly, .13, -.05 * flip, .13), .14);
        return Math.abs(iy) > 2 ? 9 : b }, col: () => AMBER },
    { name: 'Ripples', ripple: true,
      centres: t => [[.15 * Math.sin(t * .23), -.75 + .1 * Math.cos(t * .19)], [-.1 * Math.cos(t * .21), .8]],
      col: (x, y, t, c) => { const a = len(x - c[0][0], y - c[0][1]), b = len(x - c[1][0], y - c[1][1]); return mix(AMBER, BLUE, smooth(-.15, .15, a - b)) } },
    { name: 'Chevrons', f: (x, y, t) => { const g = y + .62 * Math.abs(x) - t * .06, Pd = .62; return (g / Pd - Math.round(g / Pd)) * Pd },
      col: (x, y, t) => { const g = y + .62 * Math.abs(x) - t * .06; return Math.round(g / .62) % 2 ? AMBER : VIOLET } },
    { name: 'Lattice', f: (x, y) => { const c = .5, ix = Math.round(x / c), iy = Math.round(y / c); return len(x - ix * c, y - iy * c) - .11 },
      col: (x, y) => mix(BLUE, VIOLET, smooth(.3, 1, len(x, y) / 1.4)) },
  ];
  const HOLD = 8.5;                                                  // seconds per pattern

  // ---- wall layout: 126 bars, 14 x 9 triangular grid (portrait on narrow screens) ----
  let W = 0, H = 0, dpr = 1, S = 0, portrait = false, bars = [], scale = 1, cx0 = 0, cy0 = 0;
  function layout() {
    const w = cv.clientWidth; portrait = w < 640; const cols = portrait ? 9 : 14, rows = portrait ? 14 : 9;
    S = w / (cols + .5); const rh = S * .8660254; H = Math.round(rh * (rows - 1) + S * 1.6); W = w;
    dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.height = H + 'px';
    const old = bars; bars = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = S * (.5 + c + (r % 2 ? .5 : 0)), y = S * .8 + r * rh, i = bars.length;
      bars.push({ x, y, a: old[i] ? old[i].a : Math.random() * 6.283, b: 0, c: [40, 30, 20] }) }
    cx0 = W / 2; cy0 = H / 2; scale = Math.min(W, H) / 2;            // short half-axis = 1 in q space
  }
  // screen -> q (long axis always y)
  const toQ = (x, y) => portrait ? [(x - cx0) / scale, (y - cy0) / scale] : [(y - cy0) / scale, (x - cx0) / scale];

  let pi = 0, t0 = performance.now(), last = t0, visible = true, seed = 0;
  function next() { pi = (pi + 1) % P.length; t0 = performance.now(); nameEl.textContent = P[pi].name }
  cv.addEventListener('click', next);

  const RC = .66, SWEEP = 1.28;                                     // arc radius (x spacing) and sweep (rad): arc length ~0.85 spacing
  function step(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now; const t = (now - t0) / 1000, T = now / 1000;
    if (t > HOLD) next();
    const pat = P[pi], sQ = S / scale, w = sQ * .62, lit = outline(w), e = 1e-3;
    const cen = pat.ripple ? pat.centres(T) : null;
    for (const bar of bars) {
      const [qx, qy] = toQ(bar.x, bar.y);
      let f, gx, gy, b;
      if (pat.ripple) {                                              // rings round the nearer centre, waves travelling out
        const d0 = len(qx - cen[0][0], qy - cen[0][1]), d1 = len(qx - cen[1][0], qy - cen[1][1]), k = d0 < d1 ? 0 : 1, d = Math.min(d0, d1);
        gx = qx - cen[k][0]; gy = qy - cen[k][1];
        const reach = Math.min(3, t * .45);                          // the ripple grows out from the centres
        b = (.45 + .55 * Math.max(0, Math.cos((d - T * .12) / .3 * 6.283))) * (1 - smooth(reach - .3, reach, d));
      } else {
        f = pat.f(qx, qy, T); gx = pat.f(qx + e, qy, T) - pat.f(qx - e, qy, T); gy = pat.f(qx, qy + e, T) - pat.f(qx, qy - e, T); b = lit(f) }
      // gradient back to screen space; arc bulges along it (outward from the shape)
      let nx = portrait ? gx : gy, ny = portrait ? gy : gx; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      const target = Math.atan2(ny, nx);
      let da = target - bar.a; da = Math.atan2(Math.sin(da), Math.cos(da));
      if (b > .02 || pat.ripple) bar.a += Math.max(-2.4 * dt, Math.min(2.4 * dt, da * Math.min(1, dt * 3.2)));   // motor: eased, top speed ~140 deg/s
      else bar.a += Math.max(-.8 * dt, Math.min(.8 * dt, da * dt * 1.2));                                        // dark bars drift slowly into place
      bar.b += (b - bar.b) * Math.min(1, dt * 3);
      const c = pat.col(qx, qy, T, cen); for (let j = 0; j < 3; j++) bar.c[j] += (c[j] - bar.c[j]) * Math.min(1, dt * 2.5);
    }
    draw();
  }

  function arcPath(bar) {
    const r = RC * S, cx = bar.x - Math.cos(bar.a) * r, cy = bar.y - Math.sin(bar.a) * r;
    ctx.beginPath(); ctx.arc(cx, cy, r, bar.a - SWEEP / 2, bar.a + SWEEP / 2) }
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    const bg = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * .7);
    bg.addColorStop(0, '#0d0b0a'); bg.addColorStop(1, '#050404'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.lineCap = 'round';
    // unlit bars: thin dark arcs with a faint top edge
    for (const bar of bars) { arcPath(bar); ctx.lineWidth = S * .075; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.stroke();
      ctx.lineWidth = S * .02; ctx.strokeStyle = 'rgba(200,190,175,.07)'; ctx.stroke() }
    ctx.globalCompositeOperation = 'lighter';
    // light spilling onto the wall
    for (const bar of bars) { if (bar.b < .02) continue; const [r, g, b] = bar.c, R = S * 1.15;
      const gr = ctx.createRadialGradient(bar.x, bar.y, 0, bar.x, bar.y, R);
      gr.addColorStop(0, `rgba(${r | 0},${g | 0},${b | 0},${.16 * bar.b})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr; ctx.fillRect(bar.x - R, bar.y - R, R * 2, R * 2) }
    // the bars themselves: soft halo, then a hot core
    for (const [wd, al, hot] of [[.42, .10, 0], [.2, .22, 0], [.085, .75, .35], [.035, .9, .8]])
      for (const bar of bars) { if (bar.b < .02) continue; const c = bar.c.map(v => v + (255 - v) * hot);
        arcPath(bar); ctx.lineWidth = S * wd; ctx.strokeStyle = `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${al * bar.b})`; ctx.stroke() }
  }

  function loop(now) { if (visible) step(now); else last = now; requestAnimationFrame(loop) }
  layout(); nameEl.textContent = P[0].name;
  new ResizeObserver(() => { const w = cv.clientWidth; if (Math.abs(w - W) > 1) layout() }).observe(cv);
  new IntersectionObserver(es => { visible = es[0].isIntersecting }, { rootMargin: '100px' }).observe(cv);
  requestAnimationFrame(loop);
  window.__lt = { next, get i() { return pi }, bars: () => bars };
})();

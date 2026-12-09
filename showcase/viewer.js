// Showcase render viewer: one small WebGL view at a time, started only on a tap.
// Lloyd 2026-12-09 19:55: "real footage on the left and then the render on the right".
// Phone cost rules (he called the site laggy on phone): nothing 3D loads until the visitor taps,
// only one render runs at once, it stops drawing when scrolled off screen, and closing it frees the GPU.
import * as THREE from 'three';

let active = null;   // the one running view, or null
let opening = 0;     // bumps on every open; a slower earlier open sees it changed and gives up

export function stopActive() {
  if (active) { active.close(); active = null; }
}

export async function openRender(host, id, onClose) {
  stopActive();
  const mine = ++opening;
  const mod = await import(`./renders/${id}.js`);
  if (mine !== opening) return null;   // a newer tap won while this module loaded
  const meta = mod.meta || {};
  const renderer = new THREE.WebGLRenderer({ antialias: devicePixelRatio < 2, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setClearColor(meta.bg ?? 0x05060a, 1);
  const canvas = renderer.domElement;
  canvas.className = 'sc-canvas';
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0x8899aa, 0x111111, 0.6));
  const cam = new THREE.PerspectiveCamera(meta.cam?.fov ?? 50, 1, 0.05, 400);
  const target = new THREE.Vector3(...(meta.cam?.target ?? [0, 1, 0]));
  const start = new THREE.Vector3(...(meta.cam?.pos ?? [6, 3, 6]));
  const off = start.clone().sub(target);
  const radius = off.length();
  let yaw = Math.atan2(off.x, off.z);
  const pitch = Math.asin(off.y / radius);
  let job;
  try {
    job = mod.build(THREE, scene) || {};
  } catch (err) {
    renderer.dispose(); renderer.forceContextLoss(); canvas.remove();   // never leave a dead canvas over the button
    throw err;
  }

  // Horizontal drag turns the view; vertical moves still scroll the page (touch-action: pan-y),
  // so a phone visitor can never get stuck inside the render.
  let dragX = null, idle = 0;
  const down = e => { dragX = e.clientX; idle = 0; };
  const move = e => { if (dragX === null) return; yaw -= (e.clientX - dragX) * 0.008; dragX = e.clientX; };
  const up = () => { dragX = null; };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  const size = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(size);
  ro.observe(host);
  size();

  let onScreen = true, raf = 0, last = performance.now(), t = 0;
  const io = new IntersectionObserver(es => {
    onScreen = es[0].isIntersecting;
    if (onScreen && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  });
  io.observe(host);

  function frame(now) {
    raf = 0;
    if (!onScreen) return;              // off screen: no frames at all until it comes back
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.1));
    last = now; t += dt; idle += dt;
    if (dragX === null && idle > 2) yaw += dt * 0.12;   // slow turn when nobody is touching it
    cam.position.set(
      target.x + Math.sin(yaw) * Math.cos(pitch) * radius,
      target.y + Math.sin(pitch) * radius,
      target.z + Math.cos(yaw) * Math.cos(pitch) * radius);
    cam.lookAt(target);
    if (job.update) job.update(t, dt);
    renderer.render(scene, cam);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  const view = {
    id,
    close() {
      cancelAnimationFrame(raf); raf = 0;
      io.disconnect(); ro.disconnect();
      removeEventListener('pointerup', up);
      scene.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        const m = o.material;
        if (m) (Array.isArray(m) ? m : [m]).forEach(x => x.dispose());
      });
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      if (active === view) active = null;
      if (onClose) onClose();
    },
  };
  active = view;
  return view;
}

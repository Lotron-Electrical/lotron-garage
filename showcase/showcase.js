// Showcase section behaviour. Phone cost first (Lloyd: the site is laggy on phone):
// - clips have preload="none" and a poster; the file is fetched only when the card nears the screen,
//   plays muted while on screen, pauses off screen.
// - the 3D view loads only on a tap of "Explore in 3D", one at a time (viewer.js), with a close button.
const jobs = [...document.querySelectorAll('#showcase .sc-job')];

const vio = new IntersectionObserver(es => {
  for (const e of es) {
    const v = e.target;
    if (e.isIntersecting) {
      if (!v.src) v.src = v.dataset.src;
      const p = v.play();
      if (p && p.catch) p.catch(() => {});   // autoplay refused (data saver): the poster stays
    } else if (!v.paused) {
      v.pause();
    }
  }
}, { rootMargin: '200px 0px' });
for (const v of document.querySelectorAll('#showcase video, #work video')) vio.observe(v);

let viewer = null;   // viewer.js, imported on the first tap only (it pulls in three.js)
for (const job of jobs) {
  const pane = job.querySelector('.sc-3d');
  if (!pane) continue;   // home jobs: footage only until Lloyd says list their renders
  const go = pane.querySelector('.sc-go');
  const x = pane.querySelector('.sc-x');
  const reset = () => { pane.classList.remove('sc-on'); x.hidden = true; go.disabled = false; go.textContent = 'View 3D render'; };
  go.addEventListener('click', async () => {
    go.disabled = true;
    go.textContent = 'Loading 3D';
    try {
      viewer = viewer || await import('./viewer.js');
      const view = await viewer.openRender(pane, job.dataset.job, reset);
      if (!view) { reset(); return; }   // another card was tapped while this one loaded
      pane.classList.add('sc-on');
      x.hidden = false;
    } catch (err) {
      reset();
      go.textContent = '3D did not load. Try again';
    }
  });
  x.addEventListener('click', () => { if (viewer) viewer.stopActive(); reset(); });
}

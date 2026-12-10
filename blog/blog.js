/* Photo stepper for the showcase blog posts. Reader-driven only: buttons, dots, arrow keys, swipe.
   No timers, no autoplay. Without JS every photo but the first stays hidden, so a no-JS reader still sees one. */
(function () {
  document.querySelectorAll('.stepper').forEach(function (st) {
    var slides = st.querySelectorAll('.st-slide'), dots = st.querySelectorAll('.st-dot'), at = 0;
    if (slides.length < 2) { st.querySelector('.st-ctl').hidden = true; return; }
    function go(n) {
      at = (n + slides.length) % slides.length;
      slides.forEach(function (s, i) { s.hidden = i !== at; });
      dots.forEach(function (d, i) { if (i === at) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
    }
    st.querySelector('.st-prev').addEventListener('click', function () { go(at - 1); });
    st.querySelector('.st-next').addEventListener('click', function () { go(at + 1); });
    dots.forEach(function (d, i) { d.addEventListener('click', function () { go(i); }); });
    st.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { go(at - 1); e.preventDefault(); }
      if (e.key === 'ArrowRight') { go(at + 1); e.preventDefault(); }
    });
    var x0 = null, frame = st.querySelector('.st-frame');
    frame.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    frame.addEventListener('touchend', function (e) {
      if (x0 === null) return;
      var dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 48) go(at + (dx < 0 ? 1 : -1));
    }, { passive: true });
  });
})();

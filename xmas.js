/* MONEYBALL year-end event: snowfall over the home hero + a santa cap on the logo.
 * Runs only in December (auto-off Jan 1). Respects prefers-reduced-motion (no snow, cap stays).
 * Perf: 2D canvas, <=70 flakes, rAF paused when the hero is off-screen or the tab is hidden. */
(function () {
  if (new Date().getMonth() !== 11) return;
  document.documentElement.classList.add('xmas');

  // santa cap on the logo's first letter
  var logo = document.querySelector('header .logo');
  if (logo && !logo.querySelector('.xhat')) {
    var hat = document.createElement('span');
    hat.className = 'xhat';
    hat.setAttribute('aria-hidden', 'true');
    hat.innerHTML =
      '<svg viewBox="0 0 28 20" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M3,14 C4,6.2 10.5,2.2 16.5,3.2 C20.6,3.9 22.3,6.6 22.8,9.6 C23,10.9 23.1,12 23.1,13 L3,14 Z" fill="#CE3B3B"/>' +
      '<circle cx="24.6" cy="12.6" r="2.7" fill="#F4F6FA"/>' +
      '<rect x="1.4" y="12.2" width="22" height="4.6" rx="2.3" fill="#F4F6FA"/>' +
      '</svg>';
    logo.appendChild(hat);
  }

  var hero = document.getElementById('coinhero');
  if (!hero) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var cv = document.createElement('canvas');
  cv.className = 'xsnow';
  cv.setAttribute('aria-hidden', 'true');
  hero.appendChild(cv);
  var ctx = cv.getContext('2d');
  if (!ctx) { cv.remove(); return; }

  var W = 0, H = 0, flakes = [], raf = 0, last = 0, vis = true;
  var N = window.innerWidth < 768 ? 34 : 68;

  function size() {
    var w = hero.clientWidth, h = hero.clientHeight;
    if (!w || !h || (w === W && h === H)) return;
    W = w; H = h;
    var d = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(W * d); cv.height = Math.round(H * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
  }
  function mk(top) {
    return {
      x: Math.random() * W, y: top ? -5 : Math.random() * H,
      r: 0.8 + Math.random() * 1.9,          // px radius
      s: 14 + Math.random() * 30,            // px/s fall speed
      a: 0.18 + Math.random() * 0.5,         // alpha
      p: Math.random() * Math.PI * 2,        // sway phase
      w: 0.4 + Math.random() * 0.9           // sway speed
    };
  }
  function step(t) {
    raf = 0;
    var dt = last ? Math.min((t - last) / 1000, 0.1) : 0.016;
    last = t;
    size();
    if (!W) { raf = requestAnimationFrame(step); return; }
    if (!flakes.length) for (var i = 0; i < N; i++) flakes.push(mk(false));
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    for (var j = 0; j < flakes.length; j++) {
      var f = flakes[j];
      f.y += f.s * dt; f.p += f.w * dt; f.x += Math.sin(f.p) * 12 * dt;
      if (f.y > H + 5) { flakes[j] = mk(true); continue; }
      ctx.globalAlpha = f.a;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.2832); ctx.fill();
    }
    ctx.globalAlpha = 1;
    raf = requestAnimationFrame(step);
  }
  function go() {
    var want = vis && !document.hidden && hero.offsetWidth > 0;
    if (want && !raf) { last = 0; raf = requestAnimationFrame(step); }
    else if (!want && raf) { cancelAnimationFrame(raf); raf = 0; }
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { vis = es[es.length - 1].isIntersecting; go(); }, { threshold: 0 }).observe(hero);
  }
  document.addEventListener('visibilitychange', go);
  window.addEventListener('hashchange', function () { setTimeout(go, 0); });
  go();
})();

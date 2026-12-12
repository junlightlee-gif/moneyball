/* 홈 히어로 배경 애니메이션 (2026-12-10 리디자인) — 의존성 없음, <canvas class="hero-canvas"> 하나.
 * ?bg= flow(기본, 딜 파이프라인) | ticks(시그널 보드) | dots(점 격자 파도) | net(노드 네트워크)
 * 성능: DPR ≤ 2 · rAF · 탭 숨김/화면 밖이면 정지 · prefers-reduced-motion 이면 정지 프레임 1장 · ≤768px 개체 수 절반 */
(function () {
  var cv = document.querySelector('.hero-canvas');
  if (!cv || !cv.getContext) return;
  var ctx = cv.getContext('2d');
  var MODES = ['flow', 'ticks', 'dots', 'net'];
  var q = new URLSearchParams(location.search).get('bg');
  var mode = MODES.indexOf(q) >= 0 ? q : (cv.dataset.bg || 'flow');
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var W = 0, H = 0, dpr = 1, mobile = false, raf = 0, running = false, visible = true, T = 0;
  var ACC = [41, 98, 255], GRY = [150, 158, 170], INK = [91, 100, 114], CARD = '#fff';
  // 테마 색은 CSS 변수에서 읽는다 (다크/라이트 전환 시 즉시 반영)
  function hex(v, dflt) {
    v = (v || '').trim(); if (v.charAt(0) !== '#') return dflt;
    if (v.length === 4) v = '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
    return [parseInt(v.substr(1, 2), 16), parseInt(v.substr(3, 2), 16), parseInt(v.substr(5, 2), 16)];
  }
  function readColors() {
    var cs = getComputedStyle(document.documentElement), dark = document.documentElement.getAttribute('data-theme') === 'dark';
    ACC = hex(cs.getPropertyValue('--acc'), ACC);
    GRY = dark ? [120, 128, 142] : [150, 158, 170];
    INK = hex(cs.getPropertyValue('--ink2'), INK);
    CARD = (cs.getPropertyValue('--card') || '#fff').trim();
  }
  readColors();
  var S = {};                                         // 모드별 상태

  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + (a < 0 ? 0 : a).toFixed(3) + ')'; }
  function dot(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill(); }
  // 왼쪽(헤드라인 자리)은 비우고 오른쪽으로 갈수록 진해지는 마스크
  function mask(x, y) {
    var k = (x / W - (mobile ? 0.4 : 0.32)) / (mobile ? 0.45 : 0.4); k = k < 0 ? 0 : k > 1 ? 1 : k;
    var v = y < H * 0.1 ? y / (H * 0.1) : 1;
    return k * k * (3 - 2 * k) * v;
  }

  /* ── flow: 비상장(왼쪽) → 주관계약 → 예비심사 → 상장(오른쪽). 일부는 중간에 꺾여 사라짐(철회) ── */
  var STAGES = [[0.6, '주관계약'], [0.78, '예비심사'], [0.93, '상장']];
  function laneY(l, u) {                              // u: 0..1 (가로 진행)
    var e = u * u * (3 - 2 * u);
    return l.y0 + (l.y1 - l.y0) * e + Math.sin(u * 5 + l.ph) * 6 * (1 - e);
  }
  function laneX(u) { return W * (mobile ? 0.3 : 0.34) + u * W * (mobile ? 0.7 : 0.66); }
  function spawn(p, anyU) {
    p.l = S.lanes[(Math.random() * S.lanes.length) | 0];
    p.u = anyU ? Math.random() : -Math.random() * 0.3;
    p.v = 0.0009 + Math.random() * 0.0012;
    p.drop = Math.random() < 0.35 ? (Math.random() < 0.6 ? 0 : 1) : -1;  // 철회 단계
    p.fall = 0; p.hot = false; p.st = 0;
  }
  function setupFlow() {
    var n = mobile ? 12 : 24, cy = H * 0.56;
    S.lanes = [];
    for (var i = 0; i < n; i++) {
      var f = (i + 0.5) / n - 0.5;
      S.lanes.push({ y0: cy + f * H * 1.05, y1: cy + f * H * 0.32, ph: Math.random() * 6, glow: [0, 0, 0] });
    }
    S.parts = [];
    for (var j = 0; j < (mobile ? 22 : 44); j++) { var p = {}; spawn(p, true); S.parts.push(p); }
    S.hotIn = 30;
  }
  function drawFlow(dt) {
    var L = S.lanes, P = S.parts, i, j, u, x, y, m;
    ctx.lineWidth = 1;
    for (i = 0; i < L.length; i++) {                  // 궤적선
      ctx.beginPath();
      for (u = 0; u <= 1.001; u += 0.04) { x = laneX(u); y = laneY(L[i], u); if (u === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.strokeStyle = rgba(GRY, 0.3); ctx.stroke();
    }
    if (!mobile) {                                    // 단계 라벨 (아주 옅게)
      ctx.font = '700 12px "Pretendard Variable", Pretendard, sans-serif'; ctx.textAlign = 'center';
      for (j = 0; j < STAGES.length; j++) {
        x = laneX(STAGES[j][0]); ctx.fillStyle = rgba(INK, 0.8 * mask(x, H));
        ctx.fillText(STAGES[j][1], x, laneY(L[0], STAGES[j][0]) - 14);
      }
    }
    S.hotIn -= dt;
    if (S.hotIn <= 0) {                               // 이따금 "지금 움직이는 딜" 하나
      var h = P[(Math.random() * P.length) | 0]; spawn(h); h.u = 0; h.v = 0.0042; h.drop = -1; h.hot = true;
      S.hotIn = 100 + Math.random() * 80;
    }
    for (i = 0; i < P.length; i++) {
      var p = P[i];
      p.u += p.v * dt;
      for (j = p.st; j < STAGES.length; j++) {        // 단계 통과 → 노드 점등
        if (p.u >= STAGES[j][0]) { p.st = j + 1; if (p.drop === j) p.fall = 0.001; else p.l.glow[j] = p.hot ? 1.6 : 1; }
      }
      if (p.fall) p.fall += 0.035 * dt;
      if (p.u > 1.05 || p.fall > 1) { spawn(p); continue; }
      if (p.u < 0) continue;
      var tail = p.hot ? 0.09 : 0.035;
      ctx.beginPath();
      for (j = 0; j <= 6; j++) {
        u = Math.max(0, p.u - tail * (1 - j / 6)); x = laneX(u);
        y = laneY(p.l, u) + (p.fall ? Math.max(0, u - STAGES[p.drop][0]) * W * 0.5 * p.fall : 0);
        if (j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      m = mask(x, y) * (p.fall ? 1 - p.fall : 1);
      ctx.strokeStyle = rgba(p.hot ? ACC : INK, (p.hot ? 0.95 : 0.5) * m); ctx.lineWidth = p.hot ? 2.4 : 1.4; ctx.stroke();
      ctx.fillStyle = rgba(p.hot ? ACC : INK, (p.hot ? 1 : 0.55) * m); dot(x, y, p.hot ? 3.2 : 1.6);
      if (p.hot) { ctx.fillStyle = rgba(ACC, 0.15 * m); dot(x, y, 9); }
    }
    ctx.lineWidth = 1;
    for (i = 0; i < L.length; i++) for (j = 0; j < STAGES.length; j++) {   // 단계 노드
      var g = L[i].glow[j]; x = laneX(STAGES[j][0]); y = laneY(L[i], STAGES[j][0]); m = mask(x, y);
      ctx.fillStyle = CARD; dot(x, y, 2.6);
      ctx.strokeStyle = rgba(g > 0.05 ? ACC : GRY, (0.35 + 0.6 * Math.min(1, g)) * m); ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 6.2832); ctx.stroke();
      if (g > 0.05) { ctx.fillStyle = rgba(ACC, 0.22 * Math.min(1, g) * m); dot(x, y, 4 + 5 * g); L[i].glow[j] = g * Math.pow(0.95, dt); }
    }
  }

  /* ── ticks: 시그널 보드. 저주파로 숨쉬는 눈금 + 간헐적 오렌지 공시 이벤트 ── */
  function setupTicks() {
    var gap = mobile ? 9 : 6; S.ticks = [];
    for (var x = W * (mobile ? 0.35 : 0.3); x < W - 8; x += gap) S.ticks.push({ x: x, spike: 0, ghost: 0 });
    S.evIn = 8; S.base = H * 0.84;
  }
  function drawTicks(dt) {
    var K = S.ticks, s = T * 0.00045, i, k, h, m;
    S.evIn -= dt;
    if (S.evIn <= 0 && K.length) {
      k = K[(K.length * (0.15 + 0.85 * Math.random())) | 0];
      k.spike = 1; k.amp = H * (0.25 + Math.random() * 0.3); S.evIn = 18 + Math.random() * 45;
    }
    ctx.lineWidth = 1;
    for (i = 0; i < K.length; i++) {
      k = K[i]; m = mask(k.x, S.base);
      var n = 0.5 + 0.28 * Math.sin(k.x * 0.011 + s * 3.1) + 0.17 * Math.sin(k.x * 0.031 - s * 4.7) + 0.05 * Math.sin(k.x * 0.21 + s * 9);
      h = 6 + n * n * H * 0.3;
      ctx.strokeStyle = rgba(GRY, (0.3 + 0.45 * n) * m);
      ctx.beginPath(); ctx.moveTo(k.x + 0.5, S.base); ctx.lineTo(k.x + 0.5, S.base - h); ctx.stroke();
      if (k.spike > 0.01 || k.ghost > 0.01) {
        var sh = h + k.amp * k.spike;
        if (k.spike > 0.01) {
          ctx.strokeStyle = rgba(ACC, 0.9 * m * Math.min(1, k.spike * 1.5)); ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(k.x + 0.5, S.base); ctx.lineTo(k.x + 0.5, S.base - sh); ctx.stroke(); ctx.lineWidth = 1;
          if (k.spike > k.ghost) k.ghost = k.spike, k.gh = sh;
        }
        ctx.fillStyle = rgba(ACC, 0.55 * k.ghost * m); ctx.fillRect(k.x - 3, S.base - k.gh - 1, 7, 2);   // 잔상
        k.spike *= Math.pow(0.975, dt); k.ghost *= Math.pow(0.992, dt);
      }
    }
    ctx.strokeStyle = rgba(GRY, 0.3); ctx.beginPath(); ctx.moveTo(K.length ? K[0].x : 0, S.base + 0.5); ctx.lineTo(W, S.base + 0.5); ctx.stroke();
  }

  /* ── dots: 점 격자 파도 (오른쪽 아래로 흐름) ── */
  function setupDots() {
    var budget = mobile ? 700 : 1400, gap = Math.max(16, Math.sqrt((W * H) / budget)); S.pts = [];
    for (var y = gap / 2; y < H; y += gap) for (var x = gap / 2; x < W; x += gap) { var m = mask(x, y); if (m > 0.02) S.pts.push([x, y, m]); }
  }
  function drawDots() {
    var s = T * 0.0011, P = S.pts;
    for (var i = 0; i < P.length; i++) {
      var x = P[i][0], y = P[i][1];
      var z = 0.5 + 0.32 * Math.sin(x * 0.012 + y * 0.008 - s * 2.2) + 0.18 * Math.sin(x * 0.005 - y * 0.017 - s * 1.3);
      var a = P[i][2] * (0.08 + 0.5 * z * z), hot = z > 0.78;
      ctx.fillStyle = rgba(hot ? ACC : GRY, hot ? a * 1.1 : a); dot(x, y, 0.5 + 2.1 * z * z);
    }
  }

  /* ── net: 떠다니는 노드와 생겼다 사라지는 연결선 ── */
  function setupNet() {
    S.nodes = [];
    for (var i = 0, n = mobile ? 34 : 70; i < n; i++)
      S.nodes.push({ x: W * (mobile ? Math.random() : 0.3 + 0.7 * Math.random()), y: Math.random() * H,
        vx: (Math.random() - 0.5) * 0.18, vy: (Math.random() - 0.5) * 0.18, r: 1.2 + Math.random() * 1.8, hot: Math.random() < 0.14 });
  }
  function drawNet(dt) {
    var N = S.nodes, L = mobile ? 110 : 150, L2 = L * L, i, j, a, b;
    for (i = 0; i < N.length; i++) {
      a = N[i]; a.x += a.vx * dt; a.y += a.vy * dt;
      if (a.x < -20) a.x = W + 20; else if (a.x > W + 20) a.x = -20;
      if (a.y < -20) a.y = H + 20; else if (a.y > H + 20) a.y = -20;
    }
    ctx.lineWidth = 1;
    for (i = 0; i < N.length; i++) for (j = i + 1; j < N.length; j++) {
      a = N[i]; b = N[j];
      var dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
      if (d2 > L2) continue;
      ctx.strokeStyle = rgba(a.hot && b.hot ? ACC : GRY, (1 - d2 / L2) * 0.35 * mask((a.x + b.x) / 2, (a.y + b.y) / 2));
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    for (i = 0; i < N.length; i++) { a = N[i]; ctx.fillStyle = rgba(a.hot ? ACC : GRY, (a.hot ? 0.75 : 0.5) * mask(a.x, a.y)); dot(a.x, a.y, a.hot ? a.r + 1 : a.r); }
  }

  var IMPL = { flow: [setupFlow, drawFlow], ticks: [setupTicks, drawTicks], dots: [setupDots, drawDots], net: [setupNet, drawNet] };
  function setup() {
    var r = cv.parentNode.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    dpr = Math.min(2, window.devicePixelRatio || 1); mobile = W <= 768;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    S = {}; IMPL[mode][0]();
  }
  function paint(dt) { ctx.clearRect(0, 0, W, H); IMPL[mode][1](dt); }

  var last = 0;
  function frame(now) {
    if (!running) return;
    var dt = last ? Math.min(50, now - last) / 16.7 : 1; last = now; T += dt * 16.7;
    paint(dt); raf = requestAnimationFrame(frame);
  }
  function start() { if (reduce || running || !visible || document.hidden) return; running = true; last = 0; raf = requestAnimationFrame(frame); }
  function stop() { running = false; cancelAnimationFrame(raf); }
  function still() { for (var i = 0; i < 90; i++) { T += 16.7; paint(1); } }   // 정지 프레임은 약간 진행된 상태로

  setup(); if (reduce) still(); else paint(1); start();
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else start(); });
  if ('IntersectionObserver' in window)
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) start(); else stop(); }).observe(cv);
  var rt = 0;
  window.addEventListener('mb-theme', function () { readColors(); if (!running) still(); });
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { setup(); if (!running) still(); }, 150); });
})();

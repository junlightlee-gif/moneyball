/* MONEYBALL home hero: 3D gold coins floating over a terminal panel collage (three.js 0.160 via import map).
 * Coin finish is the approved proof finish (24k yellow gold: GOLD 0xFFDC6E, roughness base 0.115, no anisotropy).
 * The canvas is transparent: the CSS panel collage (.ch-panels) and hero gradient show through behind the coins.
 * Coins sit in the right ~45% of the hero, slowly tumbling and bobbing in place.
 * Fallbacks: no WebGL or prefers-reduced-motion -> static hero (CSS only, three.js never loaded).
 * Perf: rAF stops when the hero is off-screen, the home tab is hidden or document.hidden.
 *       <768px: 3 coins, pixelRatio <= 1.5, wider FOV, 1024px face relief, panels hidden by CSS. */
const host = document.getElementById('coinhero');
const stage = host && host.querySelector('.ch-stage');

function webglOK() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) { return false; }
}
const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

if (host && stage && !reduce && webglOK()) {
  const boot = () => start().catch(() => host.classList.add('ch-static'));
  if ('requestIdleCallback' in window) requestIdleCallback(boot, { timeout: 600 }); else setTimeout(boot, 60);
} else if (host) {
  host.classList.add('ch-static');
}

async function start() {
  const THREE = await import('three');
  const [{ RoomEnvironment }, { RGBELoader }, { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
    import('three/addons/environments/RoomEnvironment.js'),
    import('three/addons/loaders/RGBELoader.js'),
    import('three/addons/postprocessing/EffectComposer.js'),
    import('three/addons/postprocessing/RenderPass.js'),
    import('three/addons/postprocessing/UnrealBloomPass.js'),
    import('three/addons/postprocessing/OutputPass.js'),
  ]);
  // emblem is drawn with canvas strokes, so no font wait is needed

  const mobile = window.innerWidth < 768;
  const HDR_URL = 'assets/env.hdr';

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobile ? 1.5 : 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = null;              // transparent: panels + gradient behind

  // ---------- environment: local HDR (fallback: RoomEnvironment) ----------
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture; // shown until HDR arrives
  new RGBELoader().load(HDR_URL, (hdr) => {
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const env = pmrem.fromEquirectangular(hdr).texture;
    const old = scene.environment;
    scene.environment = env;
    scene.environmentRotation && scene.environmentRotation.set(0, 0.6, 0);
    old && old.dispose(); hdr.dispose(); pmrem.dispose();
    host.dataset.env = 'hdr';
    if (!running) renderOnce();
  }, undefined, () => { host.dataset.env = 'room'; pmrem.dispose(); });

  const CAM_Z = 12;
  const camera = new THREE.PerspectiveCamera(mobile ? 40 : 32, 1, 0.1, 100);
  camera.position.set(0, 0, CAM_Z);
  camera.lookAt(0, 0, 0);

  // Lights: HDR is the base, these add a warm key, a warm fill on the cluster and a cool rim
  scene.add(new THREE.HemisphereLight(0xfff2d6, 0x1a1408, 0.35));
  const key = new THREE.DirectionalLight(0xfff0d8, 1.2);
  key.position.set(-5, 7, 9);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fc4ff, 0.6);
  rim.position.set(8, 3, -6);
  scene.add(rim);
  const fill = new THREE.PointLight(0xffd27a, 12, 30, 1.6);
  fill.position.set(2, 1, 6);
  scene.add(fill);

  // ---------- procedural helpers ----------
  function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function makeNoise(seed, cells) {           // tileable value noise, returns f(u,v) in 0..1
    const r = mulberry(seed), g = new Float32Array(cells * cells);
    for (let i = 0; i < g.length; i++) g[i] = r();
    const s = (t) => t * t * (3 - 2 * t);
    return (u, v) => {
      const x = u * cells, y = v * cells, xi = Math.floor(x), yi = Math.floor(y);
      const fx = s(x - xi), fy = s(y - yi);
      const G = (a, b) => g[(((b % cells) + cells) % cells) * cells + (((a % cells) + cells) % cells)];
      const a = G(xi, yi), b = G(xi + 1, yi), c = G(xi, yi + 1), d = G(xi + 1, yi + 1);
      return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
    };
  }
  function fbm(noises, u, v) { let s = 0, w = 0.5, n = 0; for (const f of noises) { s += f(u, v) * w; n += w; w *= 0.5; } return s / n; }

  function heightToNormalTex(H, w, h, strength, wrapX) {
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const octx = out.getContext('2d'); const img = octx.createImageData(w, h); const d = img.data;
    const at = (x, y) => {
      if (wrapX) x = (x + w) % w; else x = Math.min(w - 1, Math.max(0, x));
      y = Math.min(h - 1, Math.max(0, y));
      return H[y * w + x];
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const nx = -dx, ny = dy, nz = 1; const l = Math.hypot(nx, ny, nz);
      const i = (y * w + x) * 4;
      d[i] = (nx / l * 0.5 + 0.5) * 255; d[i + 1] = (ny / l * 0.5 + 0.5) * 255; d[i + 2] = (nz / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
    octx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(out);
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return tex;
  }
  function dataTex(fill, w, h, srgb) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); const img = g.createImageData(w, h);
    fill(img.data, w, h); g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  // ---------- face relief (2048 desktop / 1024 mobile, shallow relief with crisp edges) ----------
  const castNoise = [makeNoise(11, 64), makeNoise(12, 160), makeNoise(13, 400)];
  function makeFaceNormal() {
    const S = mobile ? 1024 : 2048, k = S / 2048, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'), m = S / 2;
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(m, m, m, 0, Math.PI * 2); g.fill();          // rim
    g.fillStyle = '#383838'; g.beginPath(); g.arc(m, m, m * 0.865, 0, Math.PI * 2); g.fill(); // field
    g.fillStyle = '#b4b4b4';                                                                // bead ring
    for (let i = 0; i < 90; i++) {
      const a = i / 90 * Math.PI * 2;
      g.beginPath(); g.arc(m + Math.cos(a) * m * 0.80, m + Math.sin(a) * m * 0.80, 14 * k, 0, Math.PI * 2); g.fill();
    }
    g.strokeStyle = '#8a8a8a'; g.lineWidth = 12 * k;
    g.beginPath(); g.arc(m, m, m * 0.71, 0, Math.PI * 2); g.stroke();
    // emblem: empty-set glyph (the MONEYBALL mark), drawn so no font is needed
    g.strokeStyle = '#e0e0e0'; g.lineCap = 'round';
    const er = m * 0.335;
    g.lineWidth = m * 0.085;
    g.beginPath(); g.arc(m, m, er, 0, Math.PI * 2); g.stroke();
    const sd = er * 1.42 * Math.SQRT1_2;
    g.lineWidth = m * 0.075;
    g.beginPath(); g.moveTo(m - sd, m + sd); g.lineTo(m + sd, m - sd); g.stroke();
    // tiny bevel only, keeps edges crisp
    const b = document.createElement('canvas'); b.width = b.height = S;
    const bg = b.getContext('2d'); bg.filter = `blur(${2.2 * k}px)`; bg.drawImage(c, 0, 0);
    const src = bg.getImageData(0, 0, S, S).data;
    const H = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      const cast = (fbm(castNoise, u, v) - 0.5) * 0.018;   // shallow casting texture
      H[y * S + x] = src[(y * S + x) * 4] / 255 * 0.35 + cast;
    }
    return heightToNormalTex(H, S, S, 14.0 * k, false);
  }

  // ---------- face roughness + albedo (proof finish, faint handling marks) ----------
  const smudge = [makeNoise(21, 5), makeNoise(22, 11), makeNoise(23, 23)];
  function makeFaceRough() {
    const S = 1024, rnd = mulberry(77);
    const rough = new Float32Array(S * S);
    const ringPhase = new Float32Array(4096); for (let i = 0; i < ringPhase.length; i++) ringPhase[i] = rnd();
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S, dx = u - 0.5, dy = v - 0.5, r = Math.hypot(dx, dy);
      const ringIdx = Math.floor(r * 2 * 2600);                // ~2600 hairline rings across radius
      const hair = (ringPhase[ringIdx % 4096] - 0.5) * 0.018;  // proof finish: near-mirror fields
      const sm = fbm(smudge, u, v);                            // faint handling marks only
      const blot = Math.max(0, sm - 0.52) * 0.18;
      rough[y * S + x] = 0.115 + hair + blot;
    }
    // micro scratches (straight-ish lines)
    const scratch = (n, lenMin, lenMax, amp) => {
      for (let q = 0; q < n; q++) {
        let x = rnd() * S, y = rnd() * S; const a = rnd() * Math.PI, len = lenMin + rnd() * (lenMax - lenMin);
        const curve = (rnd() - 0.5) * 0.004;
        let ang = a;
        for (let s = 0; s < len; s++) {
          ang += curve; x += Math.cos(ang); y += Math.sin(ang);
          const xi = x | 0, yi = y | 0; if (xi < 0 || yi < 0 || xi >= S || yi >= S) break;
          const fade = Math.sin(s / len * Math.PI);
          rough[yi * S + xi] += amp * fade;
        }
      }
    };
    scratch(22, 30, 200, 0.05);
    scratch(3, 160, 380, 0.05);
    const roughTex = dataTex((d) => {
      for (let i = 0; i < S * S; i++) {
        const vv = Math.min(0.24, Math.max(0.08, rough[i])) * 255;
        d[i * 4] = vv; d[i * 4 + 1] = vv; d[i * 4 + 2] = vv; d[i * 4 + 3] = 255;
      }
    }, S, S);
    // subtle albedo variation (slight tarnish in the blotches)
    const colorTex = dataTex((d) => {
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const sm = fbm(smudge, x / S, y / S), t = 1 - Math.max(0, sm - 0.5) * 0.1, i = (y * S + x) * 4;
        d[i] = 255 * t; d[i + 1] = 255 * (t - 0.012); d[i + 2] = 255 * (t - 0.03); d[i + 3] = 255;
      }
    }, S, S, true);
    return { roughTex, colorTex };
  }

  // ---------- edge (reeded) ----------
  function makeEdgeMaps() {
    const W = 2048, Hh = 64, rnd = mulberry(91), ridges = 180;
    const H = new Float32Array(W * Hh);
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      const p = (x / W * ridges) % 1;
      const tri = 1 - Math.abs(p - 0.5) * 2;                    // sharper reed profile than sine
      H[y * W + x] = Math.pow(tri, 0.7) * 0.5;
    }
    const normal = heightToNormalTex(H, W, Hh, 3.0, true);
    normal.wrapS = THREE.RepeatWrapping;
    const n1 = makeNoise(31, 12);
    const rough = dataTex((d) => {
      for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
        const v = 0.12 + (rnd() - 0.5) * 0.03 + (n1(x / W, y / Hh * 0.05) - 0.5) * 0.06;
        const vv = Math.min(0.22, Math.max(0.05, v)) * 255, i = (y * W + x) * 4;
        d[i] = vv; d[i + 1] = vv; d[i + 2] = vv; d[i + 3] = 255;
      }
    }, W, Hh);
    rough.wrapS = THREE.RepeatWrapping;
    return { normal, rough };
  }

  // ---------- coin assets ----------
  const GOLD = new THREE.Color(0xFFDC6E);   // 24k yellow gold, less copper tint
  const faceNormal = makeFaceNormal();
  const fr = makeFaceRough();
  const edge = makeEdgeMaps();
  const edgeMat = new THREE.MeshPhysicalMaterial({
    color: GOLD.clone().multiplyScalar(0.95), metalness: 1.0, roughness: 1.0, roughnessMap: edge.rough,
    normalMap: edge.normal, normalScale: new THREE.Vector2(1, 1), envMapIntensity: 1.25
  });
  const faceMat = new THREE.MeshPhysicalMaterial({
    color: GOLD, map: fr.colorTex, metalness: 1.0, roughness: 1.0, roughnessMap: fr.roughTex,
    normalMap: faceNormal, normalScale: new THREE.Vector2(1, 1), envMapIntensity: 1.5
  });
  // unit coin: radius 1, thickness 0.14, axis along Z so the face looks at the camera at rest
  const coinGeo = new THREE.CylinderGeometry(1, 1, 0.14, 128, 1);
  coinGeo.rotateX(Math.PI / 2);
  const coinMats = [edgeMat, faceMat, faceMat];

  // ---------- layouts: screen fractions (fx from left, fy from top), depth z, radius r ----------
  // desktop keeps every coin right of ~62% so the left copy column stays clear
  const LAYOUTS = {
    desktop: [
      { fx: 0.735, fy: 0.50, z: 1.2, r: 0.72 },
      { fx: 0.655, fy: 0.29, z: -1.5, r: 0.46 },
      { fx: 0.865, fy: 0.27, z: -0.6, r: 0.52 },
      { fx: 0.660, fy: 0.74, z: -0.4, r: 0.48 },
      { fx: 0.880, fy: 0.72, z: 0.6, r: 0.42 },
      { fx: 0.790, fy: 0.13, z: -4.0, r: 0.38 },
    ],
    tablet: [
      { fx: 0.84, fy: 0.30, z: -0.6, r: 0.42 },
      { fx: 0.80, fy: 0.62, z: 0.6, r: 0.54 },
      { fx: 0.93, fy: 0.80, z: -1.0, r: 0.35 },
      { fx: 0.70, fy: 0.86, z: -2.0, r: 0.33 },
    ],
    // mobile: the copy sits on top, coins float in the lower band
    mobile: [
      { fx: 0.60, fy: 0.78, z: 0.8, r: 0.46 },
      { fx: 0.18, fy: 0.90, z: -1.5, r: 0.36 },
      { fx: 0.90, fy: 0.64, z: -2.0, r: 0.33 },
    ],
  };
  const COIN_COUNT = mobile ? 3 : 6;
  const rnd = mulberry(4242);
  const rand = (a, b) => a + rnd() * (b - a);

  const coins = [];
  for (let i = 0; i < COIN_COUNT; i++) {
    const pivot = new THREE.Group();
    const spin = new THREE.Mesh(coinGeo, coinMats);
    pivot.add(spin); scene.add(pivot);
    coins.push({
      pivot, spin,
      bx: rand(-0.55, 0.55), by: rand(-0.5, 0.5), bz: rand(-0.4, 0.4),   // resting 3/4 tilt
      spinY: (i % 2 ? -1 : 1) * rand(0.22, 0.42),                       // yaw sway speed
      wx: rand(0.35, 0.6), wz: rand(0.25, 0.5),
      bob: rand(0.45, 0.7), ph: rand(0, Math.PI * 2),
      home: new THREE.Vector3(), r: 1, amp: 0.15,
    });
  }

  function place(layout) {
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    coins.forEach((c, i) => {
      const L = layout[i];
      c.pivot.visible = !!L;
      if (!L) return;
      const d = CAM_Z - L.z, halfH = d * tanH, halfW = halfH * camera.aspect;
      c.home.set((L.fx * 2 - 1) * halfW, (1 - L.fy * 2) * halfH, L.z);
      c.r = L.r; c.amp = 0.12 + L.r * 0.1;
      c.pivot.scale.setScalar(L.r);
    });
  }

  function updateCoin(c, t) {
    if (!c.pivot.visible) return;
    c.pivot.position.set(
      c.home.x + Math.sin(t * c.bob * 0.6 + c.ph) * 0.06,
      c.home.y + Math.sin(t * c.bob + c.ph) * c.amp,
      c.home.z
    );
    c.pivot.rotation.set(
      c.bx + Math.sin(t * c.wx + c.ph) * 0.32,
      c.by + Math.sin(t * c.spinY + c.ph * 0.7) * 0.5,  // sway, never fully edge-on
      c.bz + Math.sin(t * c.wz + c.ph * 1.3) * 0.18,
      'XYZ'
    );
  }

  // ---------- post: restrained bloom ----------
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.16, 0.25, 0.97);
  // the blur passes write alpha=1; add glow to color only and keep the scene alpha so the canvas stays transparent
  // (premultiplied canvas: glow outside the coins composites additively over the panels)
  Object.assign(bloom.blendMaterial, {
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---------- resize / loop ----------
  let lastW = 0, lastH = 0;
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h || (w === lastW && h === lastH)) return;
    lastW = w; lastH = h;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    place(w < 768 ? LAYOUTS.mobile : w < 1024 ? LAYOUTS.tablet : LAYOUTS.desktop);
  }
  window.addEventListener('resize', () => { resize(); if (!running) renderOnce(); });
  resize();

  const clock = new THREE.Clock();
  let running = false, onScreen = true;
  function frame() {
    clock.getDelta();
    const t = clock.elapsedTime;
    for (const c of coins) updateCoin(c, t);
    composer.render();
  }
  function renderOnce() { if (lastW) composer.render(); }
  function sync() {
    resize();
    const want = onScreen && !document.hidden && stage.clientWidth > 0;
    if (want && !running) { running = true; clock.getDelta(); renderer.setAnimationLoop(frame); }
    else if (!want && running) { running = false; renderer.setAnimationLoop(null); }
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((ents) => { onScreen = ents[ents.length - 1].isIntersecting; sync(); }, { threshold: 0 }).observe(host);
  }
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('hashchange', () => setTimeout(sync, 0));

  frame();                               // first frame, then fade the canvas in
  host.classList.add('ch-live');
  sync();
}

/* MONEYBALL home hero: 3D gold coins rolling toward the viewer (three.js 0.160 via import map).
 * Scene, materials and motion are ported 1:1 from the approved coin_hero demo
 * (proof finish, 24k yellow gold: GOLD 0xFFDC6E, roughness base 0.115, no anisotropy, envMapIntensity 1.45).
 * Fallbacks: no WebGL or prefers-reduced-motion -> static gradient hero (CSS only, three.js never loaded).
 * Perf: rAF stops when the hero is off-screen, the home tab is hidden or document.hidden.
 *       <768px: 5 coins, pixelRatio <= 1.5, wider FOV, 1024px face relief. */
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
  // emblem font: wait (bounded) so the face relief is generated once, with the final glyph
  if (document.fonts && document.fonts.load) {
    await Promise.race([document.fonts.load('600 100px "IBM Plex Mono"'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
  }

  const mobile = window.innerWidth < 768;
  const BG = 0x0A0B0E;
  const HDR_URL = 'assets/env.hdr';

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobile ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  scene.fog = new THREE.Fog(BG, 14, 58);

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

  const camera = new THREE.PerspectiveCamera(mobile ? 50 : 38, 1, 0.1, 200);
  camera.position.set(0, 1.35, 9);
  camera.lookAt(0, 1.2, -12);

  // Lights: HDR is the key light, these only add a warm kick and a cool rim
  scene.add(new THREE.HemisphereLight(0x8899aa, 0x0a0b0e, 0.08));
  const key = new THREE.DirectionalLight(0xfff0d8, 0.9);
  key.position.set(-6, 9, 6);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fc4ff, 0.55);
  rim.position.set(7, 4, -14);
  scene.add(rim);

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
    g.fillStyle = '#e0e0e0';
    g.font = `600 ${Math.round(S * 0.42)}px "IBM Plex Mono", monospace`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('M', m, m + S * 0.02);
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
    normalMap: edge.normal, normalScale: new THREE.Vector2(1, 1), envMapIntensity: 1.15
  });
  const faceMat = new THREE.MeshPhysicalMaterial({
    color: GOLD, map: fr.colorTex, metalness: 1.0, roughness: 1.0, roughnessMap: fr.roughTex,
    normalMap: faceNormal, normalScale: new THREE.Vector2(1, 1), envMapIntensity: 1.45
  });
  // unit coin: radius 1, thickness 0.14, axis along X so it rolls toward +Z
  const coinGeo = new THREE.CylinderGeometry(1, 1, 0.14, 128, 1);
  coinGeo.rotateZ(Math.PI / 2);
  const coinMats = [edgeMat, faceMat, faceMat];
  // mirrored copies fade out with distance below the floor, like a real semi-gloss floor reflection
  function fadeReflection(mat) {
    const m = mat.clone();
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vMirY;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvMirY = (modelMatrix * vec4(transformed, 1.0)).y;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vMirY;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.rgb *= 0.55 * exp(1.6 * min(vMirY, 0.0));');
    };
    m.customProgramCacheKey = () => 'mirror-fade';
    return m;
  }
  const mirrorMats = [fadeReflection(edgeMat), fadeReflection(faceMat), null];
  mirrorMats[2] = mirrorMats[1];

  // ---------- floor + faint reflection ----------
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.MeshStandardMaterial({ color: 0x101216, roughness: 0.9, metalness: 0, envMapIntensity: 0.16, transparent: true, opacity: 0.95 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.renderOrder = 2;
  scene.add(floor);

  const grid = new THREE.GridHelper(240, 120, 0x1c2230, 0x141821);
  grid.position.y = 0.002;
  grid.material.transparent = true; grid.material.opacity = 0.5; grid.material.depthWrite = false;
  grid.renderOrder = 3;
  scene.add(grid);

  // contact shadow texture: soft radial falloff
  const shadowTex = (() => {
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'), gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, 'rgba(0,0,0,0.95)'); gr.addColorStop(0.25, 'rgba(0,0,0,0.7)');
    gr.addColorStop(0.6, 'rgba(0,0,0,0.22)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    return new THREE.CanvasTexture(c);
  })();
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, color: 0x000000 });
  const shadowGeo = new THREE.PlaneGeometry(1, 1); shadowGeo.rotateX(-Math.PI / 2);

  const world = new THREE.Group();
  const mirror = new THREE.Group();
  mirror.scale.y = -1;            // mirrored copies under the semi-transparent floor
  scene.add(world, mirror);

  // ---------- coins ----------
  const COIN_COUNT = mobile ? 5 : 9;
  const FAR_Z = -58, NEAR_Z = camera.position.z + 1.5;
  const rand = (a, b) => a + Math.random() * (b - a);

  function makeCoin() {
    const pivot = new THREE.Group();
    const spin = new THREE.Mesh(coinGeo, coinMats);
    pivot.add(spin); world.add(pivot);
    const mPivot = new THREE.Group();
    const mSpin = new THREE.Mesh(coinGeo, mirrorMats);
    mPivot.add(mSpin); mirror.add(mPivot);
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.renderOrder = 4; scene.add(shadow);
    const shadowWide = new THREE.Mesh(shadowGeo, shadowMat.clone());
    shadowWide.material.opacity = 0.45; shadowWide.renderOrder = 4; scene.add(shadowWide);
    return { pivot, spin, mPivot, mSpin, shadow, shadowWide };
  }

  function resetCoin(c, z) {
    c.r = rand(0.55, 1.05);
    c.speed = rand(3.2, 6.5);
    c.yaw = (Math.random() < 0.5 ? -1 : 1) * rand(0.26, 0.55);
    const zCross = rand(-10, 3.5), xCross = rand(-2.4, 2.4);
    c.x = xCross + Math.tan(c.yaw) * (z - zCross);
    c.lean = rand(-0.14, 0.14);
    c.wobble = rand(0, Math.PI * 2);
    c.z = z;
    c.angle = rand(0, Math.PI * 2);
    c.pivot.scale.setScalar(c.r);
    c.mPivot.scale.setScalar(c.r);
  }

  const coins = [];
  for (let i = 0; i < COIN_COUNT; i++) {
    const c = makeCoin();
    resetCoin(c, FAR_Z + (i + Math.random() * 0.8) * ((NEAR_Z - 4 - FAR_Z) / COIN_COUNT));
    coins.push(c);
  }

  // horizontal framing shift: the coin lane sits right of center so the left copy stays clear
  let shiftFrac = 0;
  function updateCoin(c, dt, t) {
    c.z += Math.cos(c.yaw) * c.speed * dt;
    c.x += Math.sin(c.yaw) * c.speed * dt;
    c.angle += (c.speed * dt) / c.r;
    const lean = c.lean + Math.sin(t * 1.3 + c.wobble) * 0.025;
    const y = c.r * Math.cos(lean);
    c.pivot.position.set(c.x, y, c.z);
    c.pivot.rotation.set(0, c.yaw, lean, 'YZX');
    c.spin.rotation.x = c.angle;
    c.mPivot.position.copy(c.pivot.position);
    c.mPivot.rotation.copy(c.pivot.rotation);
    c.mSpin.rotation.x = c.angle;
    // contact shadow: tight core at the touch point + wide soft ellipse along the rolling direction,
    // offset slightly toward the lean side
    const lx = -Math.sin(lean) * c.r * 0.5;
    const sx = c.x + Math.cos(c.yaw) * lx, sz = c.z - Math.sin(c.yaw) * lx;
    c.shadow.position.set(c.x, 0.004, c.z);
    c.shadow.rotation.y = c.yaw;
    c.shadow.scale.set(0.34 * c.r, 1, 1.3 * c.r);
    c.shadowWide.position.set(sx, 0.003, sz);
    c.shadowWide.rotation.y = c.yaw;
    c.shadowWide.scale.set((0.9 + Math.abs(lean) * 3) * c.r, 1, 2.4 * c.r);
    const depth = camera.position.z - c.z;
    const halfW = depth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
    // the view is shifted right by shiftFrac of the frame, so the visible band is offset by that much
    const off = -2 * shiftFrac * halfW;
    const leaving = Math.sign(c.x - off) === Math.sign(c.yaw) && Math.abs(c.x - off) > halfW * (1 + 2 * shiftFrac) + 2.2 * c.r + 0.5;
    if (c.z > NEAR_Z || leaving) resetCoin(c, FAR_Z - rand(0, 12));
  }

  function separate() {
    for (let i = 0; i < coins.length; i++) for (let j = i + 1; j < coins.length; j++) {
      const a = coins[i], b = coins[j];
      const dx = a.x - b.x, dz = a.z - b.z, min = (a.r + b.r) * 1.05;
      const d = Math.hypot(dx, dz);
      if (d < min) {
        const back = a.z < b.z ? a : b;
        const push = min - d;
        back.z -= Math.cos(back.yaw) * push;
        back.x -= Math.sin(back.yaw) * push;
        back.speed = Math.min(back.speed, (back === a ? b : a).speed);
        back.pivot.position.set(back.x, back.pivot.position.y, back.z);
        back.mPivot.position.copy(back.pivot.position);
      }
    }
  }

  // ---------- post: very restrained bloom ----------
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.25, 0.08, 1.0);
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
    // desktop: push the vanishing point right so coins roll in beside the copy
    // mobile: copy sits on top, so drop the horizon lower instead
    shiftFrac = w >= 900 ? 0.17 : w >= 768 ? 0.1 : 0;
    const dropY = w < 768 ? 0.17 : 0;
    if (shiftFrac || dropY) camera.setViewOffset(w, h, -w * shiftFrac, -h * dropY, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', () => { resize(); if (!running) renderOnce(); });
  resize();

  const clock = new THREE.Clock();
  let running = false, onScreen = true;
  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    for (const c of coins) updateCoin(c, dt, t);
    separate();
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

/* Flynn — Volumetric Tron grid void (three.js).
   Renders to #grid-void: a perspective grid receding into fog, lines
   flowing toward the viewer, with moderate mouse + scroll parallax.

   One engine, many looks. A page selects a variant:
       window.FLYNN_GRID_CONFIG = { variant: 'home' };
   ...before this script runs. Falls back to 'home'.

   Public API:  window.__gridVoid.setMotion(bool)
   Respects prefers-reduced-motion, pauses when the tab is hidden,
   caps pixel ratio, and trims the grid on small screens.
*/
(function () {
  if (typeof THREE === 'undefined') return;
  const canvas = document.getElementById('grid-void');
  if (!canvas) return;

  // ---- per-page variants --------------------------------------------------
  // colour stays in the cyan brand family; the feel changes per page via
  // density, speed, camera height/tilt, fog depth and a floor/tunnel toggle.
  const VARIANTS = {
    home:       { color: 0x47d8ff, cell: 4.0, half: 44, camY: 7.0,  look: -46, speed: 7.5,  opacity: 0.55, ceiling: true,  ceilH: 26, fog: [26, 188], parallax: 9 },
    whitepaper: { color: 0x3fb9e6, cell: 2.6, half: 52, camY: 5.0,  look: -54, speed: 3.0,  opacity: 0.34, ceiling: true,  ceilH: 22, fog: [20, 150], parallax: 5 },
    validation: { color: 0x4fe2ff, cell: 3.4, half: 46, camY: 6.0,  look: -48, speed: 6.0,  opacity: 0.5,  ceiling: true,  ceilH: 24, fog: [24, 172], parallax: 8 },
    roadmap:    { color: 0x52e6ff, cell: 4.4, half: 40, camY: 8.5,  look: -40, speed: 9.5,  opacity: 0.58, ceiling: true,  ceilH: 30, fog: [30, 200], parallax: 11 },
    tiers:      { color: 0x44d2f5, cell: 4.0, half: 44, camY: 6.4,  look: -50, speed: 5.0,  opacity: 0.48, ceiling: true,  ceilH: 24, fog: [26, 180], parallax: 7 },
    // industries: wide, calm, expansive
    industries: { color: 0x46cfee, cell: 5.4, half: 38, camY: 9.5,  look: -38, speed: 4.0,  opacity: 0.46, ceiling: true,  ceilH: 32, fog: [30, 210], parallax: 8 }
  };

  const want = (window.FLYNN_GRID_CONFIG && window.FLYNN_GRID_CONFIG.variant) || 'home';
  const cfg = Object.assign({}, VARIANTS[want] || VARIANTS.home, (window.FLYNN_GRID_CONFIG || {}));

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = Math.min(window.innerWidth, window.innerHeight) < 680;
  if (small) { cfg.half = Math.round(cfg.half * 0.62); } // trim grid on phones
  let motion = !reduce;

  // ---- game hooks ---------------------------------------------------------
  // The arcade game (assets/js/grid-game.js) is loaded on demand. Until then the
  // engine runs with these no-op hooks; the game module fills them in once.
  const game = { active: false, over: false, attract: false, paused: false, pausedAt: 0, score: 0, high: 0, prevHigh: 0, wave: 0, combo: 0, lives: 3, timeScale: 1, slowUntil: 0, toSpawn: 0, spawnTimer: 0, waveBreak: 0, blossomReady: false, blossoming: false };
  try { game.high = +(localStorage.getItem('flynn-ah-high') || 0) || 0; } catch (e) {}
  const NOOP = function () {};
  const G = {
    ready: false,
    updateGame: NOOP, updateAttract: NOOP, updateFx: NOOP, updateDebris: NOOP, updateMissiles: NOOP,
    busy() { return false; },
    gameFire: NOOP, updateReticle: NOOP, updateMusicBtn: NOOP,
    openSplash: NOOP, startGame: NOOP, endGame: NOOP, pauseGame: NOOP, resumeGame: NOOP, deathBlossom: NOOP,
    stats: null, accuracy(h, s) { return s > 0 ? Math.round((h / s) * 100) : 0; },
    career: null, anomalyCount: 0
  };

  // ---- renderer / scene ---------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !small });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.25 : 1.6));

  const scene = new THREE.Scene();
  const fogColor = 0x05080e;
  scene.fog = new THREE.Fog(fogColor, cfg.fog[0], cfg.fog[1]);

  const camera = new THREE.PerspectiveCamera(64, 1, 0.1, 600);
  const baseCamY = cfg.camY;
  camera.position.set(0, baseCamY, 14);
  camera.lookAt(0, 0, cfg.look);

  // ---- build the grid -----------------------------------------------------
  const cell = cfg.cell;
  const half = cfg.half;                 // cells out from centre on x
  const xMax = half * cell;
  const zNear = 24;                      // a little behind the camera
  const zFar = -(cfg.fog[1] + cell * 2); // beyond the fog so it fades out
  const zCount = Math.ceil((zNear - zFar) / cell);

  function buildPlane(y) {
    const pts = [];
    // lines running into the distance (parallel to z)
    for (let i = -half; i <= half; i++) {
      const x = i * cell;
      pts.push(x, y, zNear, x, y, zFar);
    }
    // cross lines (parallel to x) — these read as the flow
    for (let j = 0; j <= zCount; j++) {
      const z = zNear - j * cell;
      pts.push(-xMax, y, z, xMax, y, z);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const mat = new THREE.LineBasicMaterial({
      color: cfg.color,
      transparent: true,
      opacity: cfg.opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: true
    });
    return new THREE.LineSegments(geo, mat);
  }

  const grid = new THREE.Group();
  grid.add(buildPlane(0));
  if (cfg.ceiling) {
    const ceil = buildPlane(cfg.ceilH);
    ceil.material.opacity = cfg.opacity * 0.6;
    grid.add(ceil);
  }
  scene.add(grid);

  // a soft horizon glow plane far down the tunnel
  const glowGeo = new THREE.PlaneGeometry(xMax * 2.4, cfg.ceiling ? cfg.ceilH * 2.2 : 60);
  const glowMat = new THREE.MeshBasicMaterial({
    color: cfg.color, transparent: true, opacity: 0.06,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false
  });
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.position.set(0, cfg.ceiling ? cfg.ceilH / 2 : 6, cfg.fog[1] * -0.78);
  scene.add(glow);

  // ---- orange tracers (click → streak into the vanishing point) ----------
  const TRACER_COLOR = 0xff9a40;
  const headTex = (function () {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0.0, 'rgba(255,214,158,1)');
    grd.addColorStop(0.35, 'rgba(255,150,64,0.85)');
    grd.addColorStop(1.0, 'rgba(255,120,40,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const tracers = [];
  const _head = new THREE.Vector3(), _tail = new THREE.Vector3();

  // cyan event-horizon burst textures
  const cyanTex = (function () {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0.0, 'rgba(216,250,255,1)');
    grd.addColorStop(0.35, 'rgba(90,224,255,0.8)');
    grd.addColorStop(1.0, 'rgba(60,200,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const fanTex = (function () {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    // bright horizontal band, soft vertical falloff
    const vg = g.createLinearGradient(0, 0, 0, 64);
    vg.addColorStop(0.0, 'rgba(150,245,255,0)');
    vg.addColorStop(0.5, 'rgba(195,250,255,1)');
    vg.addColorStop(1.0, 'rgba(150,245,255,0)');
    g.fillStyle = vg; g.fillRect(0, 0, 256, 64);
    // fade the horizontal ends
    g.globalCompositeOperation = 'destination-in';
    const hg = g.createLinearGradient(0, 0, 256, 0);
    hg.addColorStop(0.0, 'rgba(0,0,0,0)');
    hg.addColorStop(0.5, 'rgba(0,0,0,1)');
    hg.addColorStop(1.0, 'rgba(0,0,0,0)');
    g.fillStyle = hg; g.fillRect(0, 0, 256, 64);
    g.globalCompositeOperation = 'source-over';
    return new THREE.CanvasTexture(c);
  })();
  const bursts = [];

  function spawnTracer(clientX, clientY, power = 0, target = null, onArrive = null) {
    const mx = (clientX / window.innerWidth) * 2 - 1;
    const my = -(clientY / window.innerHeight) * 2 + 1;
    const ray = new THREE.Vector3(mx, my, 0.5).unproject(camera);
    const dir = ray.sub(camera.position).normalize();
    const start = camera.position.clone().add(dir.multiplyScalar(9)); // just ahead of the click
    // homing target (a game anomaly), else shoot parallel to -z toward the
    // true vanishing point — the horizon between the floor and ceiling.
    const dest = target ? target.mesh.position.clone()
      : start.clone().add(new THREE.Vector3(0, 0, -1).multiplyScalar(Math.abs(cfg.fog[1]) * 1.4));

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([start.x, start.y, start.z, start.x, start.y, start.z], 3));
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({
      color: TRACER_COLOR, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    line.frustumCulled = false;
    scene.add(line);

    const head = new THREE.Sprite(new THREE.SpriteMaterial({
      map: headTex, color: TRACER_COLOR, transparent: true, opacity: 1,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false
    }));
    const baseScale = 3 * (1 + power * 1.8);
    head.scale.set(baseScale, baseScale, baseScale);
    head.position.copy(start);
    scene.add(head);

    tracers.push({ start, dest, t: 0, life: 0.7 + power * 0.25, line, head, baseScale, power, target, onArrive });
    if (tracers.length > 18) disposeTracer(tracers.shift());
  }

  function disposeTracer(tr) {
    scene.remove(tr.line); tr.line.geometry.dispose(); tr.line.material.dispose();
    scene.remove(tr.head); tr.head.material.dispose();
  }

  function updateTracers(dt) {
    for (let i = tracers.length - 1; i >= 0; i--) {
      const tr = tracers[i];
      tr.t += dt / tr.life;
      if (tr.target && tr.target.alive) tr.dest.copy(tr.target.mesh.position); // home onto the anomaly
      const e = 1 - Math.pow(1 - Math.min(tr.t, 1), 3);      // easeOutCubic
      _head.lerpVectors(tr.start, tr.dest, e);
      _tail.lerpVectors(tr.start, tr.dest, Math.max(0, e - 0.24));
      const p = tr.line.geometry.attributes.position;
      p.setXYZ(0, _tail.x, _tail.y, _tail.z);
      p.setXYZ(1, _head.x, _head.y, _head.z);
      p.needsUpdate = true;
      tr.head.position.copy(_head);
      const fade = tr.t < 0.8 ? 1 : Math.max(0, 1 - (tr.t - 0.8) / 0.2);
      tr.line.material.opacity = 0.95 * fade;
      tr.head.material.opacity = fade;
      const s = tr.baseScale * (0.5 + 0.5 * (1 - e));
      tr.head.scale.set(s, s, s);
      if (tr.t >= 1) {
        if (tr.onArrive) tr.onArrive();
        else if (tr.power >= 0.9) horizonBurst(tr.dest);   // max-power shot detonates at the horizon
        disposeTracer(tr); tracers.splice(i, 1);
      }
    }
  }

  // ---- cyan event-horizon burst (max-power shot reaches the vanishing pt) -
  function horizonBurst(pos) {
    // small bright core flash at the horizon
    const core = new THREE.Sprite(new THREE.SpriteMaterial({
      map: cyanTex, color: 0xbff6ff, transparent: true, opacity: 1,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false
    }));
    core.position.copy(pos); core.scale.set(10, 10, 1); scene.add(core);
    // bright horizontal fan beam spreading along the horizon
    const fan = new THREE.Sprite(new THREE.SpriteMaterial({
      map: fanTex, color: 0x7fecff, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false
    }));
    fan.position.copy(pos); fan.scale.set(24, 8, 1); scene.add(fan);
    // wider, softer glow fan behind it
    const fan2 = new THREE.Sprite(new THREE.SpriteMaterial({
      map: fanTex, color: 0x4fd8ff, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false
    }));
    fan2.position.copy(pos); fan2.scale.set(30, 16, 1); scene.add(fan2);
    bursts.push({ core, fan, fan2, t: 0, life: 0.62 });
    horizonBurstSfx();
    ensureRunning();
  }
  function updateBursts(dt) {
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      b.t += dt / b.life;
      const e = Math.min(1, b.t);
      const ease = 1 - Math.pow(1 - e, 2);
      // core: quick bright pop
      b.core.scale.setScalar(10 + ease * 26);
      b.core.material.opacity = Math.max(0, 1 - e * 1.4);
      // fan: spreads wide horizontally, stays thin vertically
      b.fan.scale.set(24 + ease * 250, 8 + ease * 8, 1);
      b.fan.material.opacity = Math.max(0, 0.95 * (1 - e * e));
      // soft wide glow
      b.fan2.scale.set(30 + ease * 340, 16 + ease * 22, 1);
      b.fan2.material.opacity = Math.max(0, 0.5 * (1 - e));
      if (b.t >= 1) {
        [b.core, b.fan, b.fan2].forEach((s) => { scene.remove(s); s.material.dispose(); });
        bursts.splice(i, 1);
      }
    }
  }

  // ---- muzzle flash + charge-shot (DOM at the cursor) --------------------
  let muzzleLayer = null;
  function ensureMuzzleLayer() {
    if (!muzzleLayer) {
      muzzleLayer = document.createElement('div');
      muzzleLayer.className = 'muzzle-layer';
      document.body.appendChild(muzzleLayer);
    }
    return muzzleLayer;
  }
  function muzzleFlash(x, y, power) {
    ensureMuzzleLayer();
    const size = 128 * (1 + (power || 0) * 2.6);
    const m = document.createElement('div');
    m.className = 'muzzle';
    m.style.left = x + 'px';
    m.style.top = y + 'px';
    m.style.width = m.style.height = size + 'px';
    m.style.margin = (-size / 2) + 'px 0 0 ' + (-size / 2) + 'px';
    m.innerHTML = '<div class="burst" style="transform:rotate(' + (Math.random() * 360 | 0) + 'deg)"></div><div class="core"></div>';
    muzzleLayer.appendChild(m);
    setTimeout(() => m.remove(), 300);
  }

  // fire everything together, scaled by charge power (0..1)
  function fire(x, y, power) {
    if (game.over || game.attract) return;
    power = Math.min(1, Math.max(0, power || 0));
    muzzleFlash(x, y, power);
    playTracerSfx(power);
    if (musicOn) duck(power >= 0.9 ? 900 : 220);   // music dips under the shot
    if (game.active && !game.paused) G.gameFire(x, y, power);
    else spawnTracer(x, y, power);
    ensureRunning();
  }

  // ---- press & hold to charge a bigger shot ------------------------------
  const CHARGE_MAX = 1200; // ms to full power
  const WEB_HOLD_MIN = 240; // ms: off the game, only a deliberate hold fires (quick taps are silent)
  let charging = false, chargeStart = 0, cx = 0, cy = 0, chargeEl = null, chargeRaf = 0, chargeArmTimer = 0;
  function chargeTick() {
    if (!charging || !chargeEl) return;
    const p = Math.min(1, (performance.now() - chargeStart) / CHARGE_MAX);
    const size = 24 + p * 170;
    chargeEl.style.width = chargeEl.style.height = size + 'px';
    chargeEl.style.margin = (-size / 2) + 'px 0 0 ' + (-size / 2) + 'px';
    chargeEl.style.opacity = String(0.3 + p * 0.55);
    if (chargeEl._logo) {
      // the Flynn mark blooms into the core: grows + fades + slowly spins up
      chargeEl._logo.style.opacity = String(Math.min(1, Math.max(0, (p - 0.08) * 1.3)));
      chargeEl._logo.style.transform = 'translate(-50%, -50%) scale(' + (0.62 + p * 0.38) + ') rotate(' + (p * 44) + 'deg)';
    }
    chargeRaf = requestAnimationFrame(chargeTick);
  }
  function beginChargeVisuals() {
    if (chargeEl) return;
    ensureMuzzleLayer();
    chargeEl = document.createElement('div');
    chargeEl.className = 'charge';
    chargeEl.style.left = cx + 'px'; chargeEl.style.top = cy + 'px';
    const logo = document.createElement('img');
    logo.className = 'charge-logo'; logo.alt = ''; logo.decoding = 'async';
    logo.src = LOGO_SRC;
    chargeEl.appendChild(logo);
    chargeEl._logo = logo;
    muzzleLayer.appendChild(chargeEl);
    startChargeSound();
    chargeRaf = requestAnimationFrame(chargeTick);
  }
  function startCharge(x, y) {
    if (game.over || game.attract) return;
    // Commercial site: no press-and-hold-to-fire. Charging/firing only exists
    // during active gameplay; on the marketing pages a hold does nothing.
    if (!(game.active && !game.paused)) return;
    charging = true; chargeStart = performance.now(); cx = x; cy = y;
    beginChargeVisuals();
  }
  function moveCharge(x, y) {
    cx = x; cy = y;
    if (chargeEl) { chargeEl.style.left = x + 'px'; chargeEl.style.top = y + 'px'; }
  }
  function endCharge(x, y) {
    if (!charging) return;
    charging = false;
    clearTimeout(chargeArmTimer);
    cancelAnimationFrame(chargeRaf);
    const held = performance.now() - chargeStart;
    const p = Math.min(1, held / CHARGE_MAX);
    if (chargeEl) { chargeEl.remove(); chargeEl = null; }
    stopChargeSound();
    // On the marketing site (not in-game), ignore quick taps — only a deliberate
    // press-and-hold fires the charged blast. In-game, every click fires.
    if (!(game.active && !game.paused) && held < WEB_HOLD_MIN) return;
    const fx2 = typeof x === 'number' ? x : cx, fy2 = typeof y === 'number' ? y : cy;
    fire(fx2, fy2, p);
    if (p >= 0.12) launchLogoProjectile(fx2, fy2, p);   // the charged mark flies down the tunnel
  }

  // the bloomed Flynn mark rides the charged shot into the vanishing point —
  // it mirrors the tracer 1:1 by sampling the tracer's exact 3D path each frame
  // and projecting it to screen (same curve, same perspective recede, same timing).
  function launchLogoProjectile(x, y, power) {
    ensureMuzzleLayer();
    const orbSize = 24 + power * 170;
    const startSize = Math.max(34, orbSize * 0.86 * (0.62 + power * 0.38));
    const el = document.createElement('img');
    el.className = 'charge-logo-fly'; el.alt = ''; el.decoding = 'async';
    el.src = LOGO_SRC;
    muzzleLayer.appendChild(el);

    // replicate the tracer's own start→dest exactly (see spawnTracer)
    let tStart = null, tDest = null;
    try {
      const mx = (x / window.innerWidth) * 2 - 1, my = -(y / window.innerHeight) * 2 + 1;
      const ray = new THREE.Vector3(mx, my, 0.5).unproject(camera);
      const dir = ray.sub(camera.position).normalize();
      tStart = camera.position.clone().add(dir.multiplyScalar(9));
      tDest = tStart.clone().add(new THREE.Vector3(0, 0, -1).multiplyScalar(Math.abs(cfg.fog[1]) * 1.4));
    } catch (e) {}

    const _lp = new THREE.Vector3(), _lp2 = new THREE.Vector3(), _unitY = new THREE.Vector3(0, 1, 0);
    function proj(v) { const c = v.clone().project(camera); return { x: (c.x * 0.5 + 0.5) * window.innerWidth, y: (-c.y * 0.5 + 0.5) * window.innerHeight }; }
    // screen px per 1 world unit at a given world point (for perspective sizing)
    function pxPerWorld(v) { const a = proj(v); const b = proj(_lp2.copy(v).add(_unitY)); return Math.abs(b.y - a.y) || 0.0001; }
    const worldSize = tStart ? (startSize / pxPerWorld(tStart)) : 0;   // logo's size in world units

    const t0 = performance.now();
    const life = (0.7 + power * 0.25) * 1000;        // identical to the tracer's life
    (function fly() {
      const tt = Math.min(1, (performance.now() - t0) / life);
      const e = 1 - Math.pow(1 - tt, 3);             // easeOutCubic — identical to the tracer
      if (tStart) {
        _lp.lerpVectors(tStart, tDest, e);           // the tracer's exact 3D point at this t
        const s = proj(_lp);
        const sizePx = Math.max(2, pxPerWorld(_lp) * worldSize);
        el.style.left = s.x + 'px'; el.style.top = s.y + 'px';
        el.style.width = el.style.height = sizePx + 'px';
        el.style.transform = 'translate(-50%, -50%) rotate(' + (e * 200) + 'deg)';
      }
      const fade = tt < 0.8 ? 1 : Math.max(0, 1 - (tt - 0.8) / 0.2);   // matches the tracer head fade
      el.style.opacity = String(fade);
      if (tt < 1) requestAnimationFrame(fly); else el.remove();
    })();
  }

  window.addEventListener('pointerdown', (e) => { if (game.active && !game.paused) G.updateReticle(e.clientX, e.clientY); startCharge(e.clientX, e.clientY); }, { passive: true });
  window.addEventListener('pointerup', (e) => endCharge(e.clientX, e.clientY), { passive: true });
  window.addEventListener('pointercancel', () => endCharge(), { passive: true });
  window.addEventListener('blur', () => endCharge());

  // mobile: during play, suppress the native long-press text-selection / copy
  // callout (and scroll) on the playfield — but never on the buttons. The
  // pointer-driven charge/fire still works; we only cancel the touch default.
  window.addEventListener('touchstart', (e) => {
    if (!(game.active || game.attract || game.over) || game.paused) return;
    const t = e.target;
    if (t && t.closest && t.closest('button, a, input, textarea, select, .cas-howto, .svgo-btn, [role="button"]')) return;
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  window.addEventListener('touchmove', (e) => {
    if (!(game.active || game.attract) || game.paused) return;
    const t = e.target;
    if (t && t.closest && t.closest('.cas-howto')) return;   // allow the how-to panel to scroll
    if (e.cancelable) e.preventDefault();
  }, { passive: false });

  // ---- tracer sound — original photon-torpedo-style synth (no samples) ---
  let actx = null;
  let sfxOn = (function () { try { return localStorage.getItem('flynn-sfx') !== 'off'; } catch (e) { return true; } })();
  function ensureCtx() {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
    } catch (e) { return null; }
    return actx;
  }

  // rising "charge" whine while the button is held
  let chargeOsc = null, chargeGn = null;
  function startChargeSound() {
    if (!sfxOn || !ensureCtx()) return;
    stopChargeSound();
    const t0 = actx.currentTime;
    chargeOsc = actx.createOscillator(); chargeOsc.type = 'sawtooth';
    chargeOsc.frequency.setValueAtTime(180, t0);
    chargeOsc.frequency.linearRampToValueAtTime(1500, t0 + CHARGE_MAX / 1000);
    chargeGn = actx.createGain();
    chargeGn.gain.setValueAtTime(0.0001, t0);
    chargeGn.gain.exponentialRampToValueAtTime(0.06, t0 + 0.12);
    chargeOsc.connect(chargeGn); chargeGn.connect(actx.destination);
    chargeOsc.start(t0);
  }
  function stopChargeSound() {
    if (!actx || !chargeOsc) return;
    const o = chargeOsc, g = chargeGn, t0 = actx.currentTime;
    try {
      g.gain.cancelScheduledValues(t0);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
      o.stop(t0 + 0.06);
    } catch (e) {}
    setTimeout(() => { try { o.disconnect(); g.disconnect(); } catch (e) {} }, 220);
    chargeOsc = null; chargeGn = null;
  }

  // generic one-shot sample players — decoded once, a fresh source per shot
  // so rapid fire overlaps cleanly. Synth stays as the fallback until loaded.
  const sfxBuf = {}, sfxBufTried = {}, sfxOffset = {};
  // find where real sound starts so we can skip baked-in leading silence
  function leadingSilence(buf) {
    const thresh = 0.015, n = buf.length, chs = [];
    for (let c = 0; c < buf.numberOfChannels; c++) chs.push(buf.getChannelData(c));
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < chs.length; c++) {
        if (Math.abs(chs[c][i]) > thresh) return Math.max(0, i / buf.sampleRate - 0.004);
      }
    }
    return 0;
  }
  function loadSfxBuf(name, rel) {
    if (sfxBufTried[name] || !ensureCtx()) return;
    sfxBufTried[name] = true;
    fetch(MUSIC_BASE + rel)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
      .then((b) => actx.decodeAudioData(b))
      .then((buf) => { sfxBuf[name] = buf; sfxOffset[name] = leadingSilence(buf); })
      .catch(() => {});
  }
  function playSfxBuf(name, gain, rateVar) {
    const buf = sfxBuf[name]; if (!buf) return false;
    const s = actx.createBufferSource(); s.buffer = buf;
    if (rateVar) s.playbackRate.value = 1 - rateVar + Math.random() * rateVar * 2;
    const g = actx.createGain(); g.gain.value = gain;
    s.connect(g); g.connect(actx.destination);
    s.start(0, sfxOffset[name] || 0);          // skip leading silence → instant fire
    return true;
  }
  function ensureBlasters() {
    loadSfxBuf('blaster', 'assets/audio/sfx/blaster.mp3');
    loadSfxBuf('heavy', 'assets/audio/sfx/heavy-blaster.mp3');
    loadSfxBuf('hit', 'assets/audio/sfx/direct-hit-1.mp3');
    loadSfxBuf('slowmo', 'assets/audio/sfx/slow-mo.mp3');
  }
  function playHitSfx() { ensureBlasters(); playSfxBuf('hit', 0.6, 0.06); }
  function playSlowmoSfx() { ensureBlasters(); playSfxBuf('slowmo', 0.85, 0); }

  function playTracerSfx(power) {
    if (!sfxOn || !ensureCtx()) return;
    power = Math.min(1, Math.max(0, power || 0));
    ensureBlasters();
    // charged shots get the heavy blaster; light taps get the regular one
    const heavy = power >= 0.5;
    if (playSfxBuf(heavy ? 'heavy' : 'blaster', heavy ? 0.85 : 0.7, 0.05)) return;
    const t0 = actx.currentTime;
    const master = actx.createGain();
    master.connect(actx.destination);

    // descending dual-oscillator "vweer"
    const f0 = 1080 + Math.random() * 280;
    const f1 = (150 - power * 70) + Math.random() * 40;
    [['triangle', 0, 1.0], ['sawtooth', 7, 0.32]].forEach(([type, detune, gv]) => {
      const o = actx.createOscillator();
      o.type = type; o.detune.value = detune;
      o.frequency.setValueAtTime(f0, t0);
      o.frequency.exponentialRampToValueAtTime(f1, t0 + 0.34 + power * 0.3);
      const g = actx.createGain(); g.gain.value = gv;
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + 0.5 + power * 0.34);
    });

    // launch puff — short band-passed noise
    const nlen = Math.floor(actx.sampleRate * 0.09);
    const nbuf = actx.createBuffer(1, nlen, actx.sampleRate);
    const nd = nbuf.getChannelData(0);
    for (let i = 0; i < nlen; i++) nd[i] = (Math.random() * 2 - 1) * (1 - i / nlen);
    const noise = actx.createBufferSource(); noise.buffer = nbuf;
    const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = 0.8;
    const ng = actx.createGain(); ng.gain.value = 0.5;
    noise.connect(bp); bp.connect(ng); ng.connect(master);
    noise.start(t0); noise.stop(t0 + 0.1);

    // single sci-fi echo tap
    const delay = actx.createDelay(0.5); delay.delayTime.value = 0.1;
    const wet = actx.createGain(); wet.gain.value = 0.28;
    master.connect(delay); delay.connect(wet); wet.connect(actx.destination);

    // sub-bass thump for charged shots
    if (power > 0.05) {
      const sub = actx.createOscillator(); sub.type = 'sine';
      sub.frequency.setValueAtTime(90, t0);
      sub.frequency.exponentialRampToValueAtTime(46, t0 + 0.3);
      const sg = actx.createGain();
      sg.gain.setValueAtTime(0.0001, t0);
      sg.gain.exponentialRampToValueAtTime(0.34 * power, t0 + 0.02);
      sg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34 + power * 0.3);
      sub.connect(sg); sg.connect(actx.destination);
      sub.start(t0); sub.stop(t0 + 0.7 + power * 0.3);
    }

    // master envelope
    const peak = 0.18 + power * 0.16;
    const tEnd = 0.46 + power * 0.4;
    master.gain.setValueAtTime(0.0001, t0);
    master.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
    master.gain.exponentialRampToValueAtTime(0.0001, t0 + tEnd);

    setTimeout(() => { try { master.disconnect(); delay.disconnect(); wet.disconnect(); } catch (e) {} }, 1400);
  }

  // cyan impact when a max-power shot detonates at the event horizon —
  // a layered, world-cracking kaboom (crack + body + sub + rumble + reverb)
  let _softClip = null, _ir = null;
  function softClipCurve() {
    if (_softClip) return _softClip;
    const n = 2048, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(x * 2.4); }
    _softClip = curve; return curve;
  }
  function impulseResponse() {
    if (_ir) return _ir;
    const len = Math.floor(actx.sampleRate * 1.8);
    _ir = actx.createBuffer(2, len, actx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = _ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    return _ir;
  }
  function horizonBurstSfx() {
    if (!sfxOn || !ensureCtx()) return;
    const t0 = actx.currentTime, sr = actx.sampleRate;

    // master bus → soft-clip saturation → (dry + convolution reverb) → out
    const master = actx.createGain(); master.gain.value = 0.42;
    const shaper = actx.createWaveShaper(); shaper.curve = softClipCurve(); shaper.oversample = '4x';
    master.connect(shaper);
    const dry = actx.createGain(); dry.gain.value = 0.85;
    shaper.connect(dry); dry.connect(actx.destination);
    const conv = actx.createConvolver(); conv.buffer = impulseResponse();
    const wet = actx.createGain(); wet.gain.value = 0.55;
    shaper.connect(conv); conv.connect(wet); wet.connect(actx.destination);
    const nodes = [master, shaper, dry, conv, wet];

    function noiseSource(dur, exp) {
      const len = Math.max(1, Math.floor(sr * dur));
      const buf = actx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, exp);
      const s = actx.createBufferSource(); s.buffer = buf; return s;
    }

    // 1) leading CRACK — short bright transient
    const crack = noiseSource(0.07, 8);
    const chp = actx.createBiquadFilter(); chp.type = 'highpass'; chp.frequency.value = 2700;
    const cg = actx.createGain(); cg.gain.value = 0.85;
    crack.connect(chp); chp.connect(cg); cg.connect(master);
    crack.start(t0); crack.stop(t0 + 0.09);

    // 2) explosion BODY — big noise through a downward-sweeping lowpass
    const body = noiseSource(1.5, 1.4);
    const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.8;
    lp.frequency.setValueAtTime(2200, t0);
    lp.frequency.exponentialRampToValueAtTime(140, t0 + 1.1);
    const bg = actx.createGain();
    bg.gain.setValueAtTime(0.0001, t0);
    bg.gain.exponentialRampToValueAtTime(1.1, t0 + 0.015);
    bg.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.45);
    body.connect(lp); lp.connect(bg); bg.connect(master);
    body.start(t0); body.stop(t0 + 1.5);

    // 3) stacked SUB-BASS booms — the chest-thump
    [[120, 30, 1.2], [64, 20, 0.95]].forEach(([fa, fbz, gv]) => {
      const o = actx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(fa, t0);
      o.frequency.exponentialRampToValueAtTime(fbz, t0 + 0.5);
      const g = actx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gv, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.05);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + 1.1);
    });

    // 4) long low RUMBLE tail
    const rumble = noiseSource(1.9, 1.2);
    const rlp = actx.createBiquadFilter(); rlp.type = 'lowpass'; rlp.frequency.value = 230;
    const rg = actx.createGain();
    rg.gain.setValueAtTime(0.0001, t0);
    rg.gain.exponentialRampToValueAtTime(0.55, t0 + 0.08);
    rg.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.9);
    rumble.connect(rlp); rlp.connect(rg); rg.connect(master);
    rumble.start(t0); rumble.stop(t0 + 1.9);

    setTimeout(() => { try { nodes.forEach((n) => n.disconnect()); } catch (e) {} }, 2600);
  }

  // missile launch sample (user-uploaded). fire-z-missiles-2.mp3 contains TWO
  // missiles back-to-back; we isolate the FIRST one (clip below) and play it
  // per missile so the salvo layers into an Itano-Circus crescendo. Falls back
  // to the synth until it loads (or if it fails).
  let missileBuf = null, missileBufTried = false;
  // fire-z-missiles-3.mp3 holds two events; the SECOND (~0.66s on) is a full
  // launch + a long descending travel-whoosh tail — launch AND scream in one.
  const MISSILE_CLIP = { off: 0.66, dur: 1.7 };
  function ensureMissileBuf() {
    if (missileBufTried || !ensureCtx()) return;
    missileBufTried = true;
    fetch(MUSIC_BASE + 'assets/audio/sfx/fire-z-missiles-3.mp3')
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
      .then((b) => actx.decodeAudioData(b))
      .then((buf) => { missileBuf = buf; })
      .catch(() => {});
  }

  // a synth "travel whoosh" — descending (doppler-away) noise + whistle. Layered
  // under the sampled launch so the missile both fires AND screams off-screen.
  function missileWhoosh(prog) {
    const t0 = actx.currentTime, sr = actx.sampleRate;
    const master = actx.createGain(); master.gain.value = 0.24; master.connect(actx.destination);
    const len = Math.floor(sr * 0.42);
    const buf = actx.createBuffer(1, len, sr); const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) { const e = i / len; d[i] = (Math.random() * 2 - 1) * (1 - e * 0.15); }
    const src = actx.createBufferSource(); src.buffer = buf;
    const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(1550 + prog * 250, t0);
    bp.frequency.exponentialRampToValueAtTime(300, t0 + 0.4);       // pitch falls = flying away
    const g = actx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.9, t0 + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + 0.43);
    const o = actx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(1500 + Math.random() * 220, t0);
    o.frequency.exponentialRampToValueAtTime(380 + Math.random() * 60, t0 + 0.4);
    const og = actx.createGain();
    og.gain.setValueAtTime(0.0001, t0);
    og.gain.exponentialRampToValueAtTime(0.1, t0 + 0.05);
    og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.4);
    o.connect(og); og.connect(master); o.start(t0); o.stop(t0 + 0.42);
    setTimeout(() => { try { master.disconnect(); } catch (e) {} }, 600);
  }

  // a single missile launch — uses the real sample if loaded, else a synth
  // (ignition CRACK + motor whoosh that rises then falls + doppler whistle).
  // Staggered across the salvo they pile into an Itano-Circus crescendo.
  function playMissileSfx(prog) {
    if (!sfxOn || !ensureCtx()) return;
    ensureMissileBuf();
    if (missileBuf) {
      const t0 = actx.currentTime;
      const rate = 0.95 + Math.random() * 0.1;          // slight per-shot variation
      const realDur = MISSILE_CLIP.dur / rate;
      const s = actx.createBufferSource();
      s.buffer = missileBuf; s.playbackRate.value = rate;
      const g = actx.createGain();
      g.gain.setValueAtTime(0.55, t0);
      g.gain.setValueAtTime(0.55, t0 + Math.max(0, realDur - 0.18));
      g.gain.linearRampToValueAtTime(0.0001, t0 + realDur);   // gentle tail-fade so the cut doesn't click
      s.connect(g); g.connect(actx.destination);
      s.start(t0, MISSILE_CLIP.off, MISSILE_CLIP.dur);          // launch + travel-whoosh, in one sample
      return;
    }
    const t0 = actx.currentTime, sr = actx.sampleRate;
    const master = actx.createGain(); master.gain.value = 0.34; master.connect(actx.destination);

    // 1) ignition CRACK — sharp highpassed transient (the "chk" of launch)
    const clen = Math.floor(sr * 0.05);
    const cbuf = actx.createBuffer(1, clen, sr); const cd = cbuf.getChannelData(0);
    for (let i = 0; i < clen; i++) cd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / clen, 3);
    const crack = actx.createBufferSource(); crack.buffer = cbuf;
    const chp = actx.createBiquadFilter(); chp.type = 'highpass'; chp.frequency.value = 1700;
    const cg = actx.createGain(); cg.gain.value = 0.8;
    crack.connect(chp); chp.connect(cg); cg.connect(master);
    crack.start(t0); crack.stop(t0 + 0.06);

    // 2) motor ROAR — noise through a bandpass that rises then falls (whoosh away)
    const len = Math.floor(sr * 0.34);
    const buf = actx.createBuffer(1, len, sr); const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) { const e = i / len; d[i] = (Math.random() * 2 - 1) * (1 - e * 0.25); }
    const src = actx.createBufferSource(); src.buffer = buf;
    const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(300 + prog * 130, t0);
    bp.frequency.exponentialRampToValueAtTime(1500, t0 + 0.08);
    bp.frequency.exponentialRampToValueAtTime(360, t0 + 0.34);
    const g = actx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(1.0, t0 + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34);
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + 0.35);

    // 3) descending doppler whistle (the missile screaming away)
    const o = actx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(1300 + Math.random() * 240, t0);
    o.frequency.exponentialRampToValueAtTime(420 + Math.random() * 80, t0 + 0.32);
    const og = actx.createGain();
    og.gain.setValueAtTime(0.0001, t0);
    og.gain.exponentialRampToValueAtTime(0.13, t0 + 0.03);
    og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3);
    o.connect(og); og.connect(master); o.start(t0); o.stop(t0 + 0.33);
    setTimeout(() => { try { master.disconnect(); } catch (e) {} }, 400);
  }

  // ---- game music: 80s synthwave playlist (shuffles, ducks under SFX) -----
  const MUSIC = [
    { src: 'assets/audio/music/neon-nights.mp3', title: 'Neon Nights', artist: 'entropywalker', meta: 'SYNTHWAVE · ENTROMORPHIC' },
    { src: 'assets/audio/music/chasing-the-mirage.mp3', title: 'Chasing the Mirage', artist: 'entropywalker', meta: 'SYNTHWAVE · ENTROMORPHIC' },
    { src: 'assets/audio/music/silent-cinema.mp3', title: 'Silent Cinema', artist: 'entropywalker', meta: 'SYNTHWAVE · ENTROMORPHIC' }
  ];
  // resolve relative to this script so it works from /pages/* too
  const MUSIC_BASE = (function () {
    try {
      const s = document.currentScript || [].slice.call(document.scripts).find((x) => /grid-void\.js/.test(x.src));
      if (s && s.src) return s.src.replace(/[^/]*$/, '').replace(/assets\/js\/$/, '');
    } catch (e) {}
    return '';
  })();
  // versioned URLs, resolved like MUSIC_BASE from this script's own ?v= stamp
  const ASSET_V = (function () {
    try {
      const s = document.currentScript || [].slice.call(document.scripts).find((x) => /grid-void\.js/.test(x.src));
      const m = s && s.src && s.src.match(/\?v=[^&#]+/);
      if (m) return m[0];
    } catch (e) {}
    return '';
  })();
  const GAME_SRC = MUSIC_BASE + 'assets/js/grid-game.js' + ASSET_V;      // the arcade game, loaded on demand
  const LOGO_SRC = MUSIC_BASE + 'assets/img/flynn-logo.png' + ASSET_V;   // charge shot + game textures (same file + stamp as the footer: one download)
  let musicOn = (function () { try { return localStorage.getItem('flynn-music') !== 'off'; } catch (e) { return true; } })();
  const MUSIC_VOL = 0.5;
  let musicEl = null, order = [], orderPos = 0, duckUntil = 0, musicFadeId = 0, nowPlaying = null;

  // ---- MTV/VH1-style "now playing" lower-third chyron ---------------------
  // slides in from the lower-right whenever the track changes, holds, slides out.
  let npEl = null, npTimer = 0;
  function ensureNpEl() {
    if (npEl) return npEl;
    npEl = document.createElement('div');
    npEl.className = 'np-card';
    npEl.setAttribute('role', 'status');   // a live region: track changes are announced politely
    npEl.innerHTML =
      '<span class="np-bar"></span>' +
      '<div class="np-body">' +
        '<div class="np-eyebrow"><span class="np-eq"><i></i><i></i><i></i><i></i></span>NOW PLAYING</div>' +
        '<div class="np-title" data-np-title></div>' +
        '<div class="np-artist" data-np-artist></div>' +
        '<div class="np-meta" data-np-meta></div>' +
      '</div>';
    document.body.appendChild(npEl);
    return npEl;
  }
  function showNowPlaying(track) {
    if (!track) return;
    const el = ensureNpEl();
    el.querySelector('[data-np-title]').textContent = track.title;
    el.querySelector('[data-np-artist]').textContent = track.artist;
    el.querySelector('[data-np-meta]').textContent = track.meta || '';
    // restart the slide-in even if it's already showing
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(npTimer);
    npTimer = setTimeout(() => { if (npEl) npEl.classList.remove('show'); }, 6500);
  }
  function hideNowPlaying() { if (npEl) npEl.classList.remove('show'); clearTimeout(npTimer); }
  function shuffleOrder() {
    order = MUSIC.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    orderPos = 0;
  }
  function ensureMusicEl() {
    if (musicEl) return musicEl;
    musicEl = new Audio();
    musicEl.preload = 'auto';
    musicEl.addEventListener('ended', playNextTrack);
    return musicEl;
  }
  function playNextTrack() {
    if (!order.length) shuffleOrder();
    const el = ensureMusicEl();
    musicFadeId++;                              // abort any in-flight stop-fade
    const idx = order[orderPos % order.length]; orderPos++;
    const track = MUSIC[idx];
    nowPlaying = track;
    el.src = MUSIC_BASE + track.src;
    el.currentTime = 0; el.volume = MUSIC_VOL;
    if (musicOn) { el.play().catch(() => {}); showNowPlaying(track); }
  }
  function startMusic() {
    if (!musicOn) return;
    shuffleOrder(); playNextTrack();
  }
  function stopMusic() {                       // gentle fade then pause
    hideNowPlaying();
    const el = musicEl; if (!el || el.paused) return;
    const myId = ++musicFadeId;
    const v0 = el.volume, t0 = performance.now();
    (function fade() {
      if (myId !== musicFadeId) return;        // a newer start/stop superseded this fade
      const k = Math.min(1, (performance.now() - t0) / 700);
      el.volume = Math.max(0, v0 * (1 - k));
      if (k < 1) requestAnimationFrame(fade); else el.pause();
    })();
  }
  function duck(ms) { duckUntil = Math.max(duckUntil, performance.now() + ms); }
  function updateMusic(dt) {                    // smooth volume toward duck/idle target
    if (!musicEl || musicEl.paused) return;
    const target = (performance.now() < duckUntil) ? MUSIC_VOL * 0.28 : MUSIC_VOL;
    musicEl.volume = Math.max(0, Math.min(1, musicEl.volume + (target - musicEl.volume) * Math.min(1, dt * 9)));
  }
  function setMusic(on) {
    musicOn = !!on;
    try { localStorage.setItem('flynn-music', musicOn ? 'on' : 'off'); } catch (e) {}
    if (game.active || game.attract) {
      if (musicOn) { if (!musicEl || musicEl.paused) startMusic(); else { musicEl.play().catch(() => {}); showNowPlaying(nowPlaying); } }
      else { if (musicEl) musicEl.pause(); hideNowPlaying(); }
    }
    G.updateMusicBtn();
  }

  // ---- interaction state --------------------------------------------------
  const mouse = { x: 0, y: 0 };          // -1..1
  const target = { x: 0, y: 0 };
  let scrollFrac = 0;

  window.addEventListener('pointermove', (e) => {
    target.x = (e.clientX / window.innerWidth) * 2 - 1;
    target.y = (e.clientY / window.innerHeight) * 2 - 1;
    if (charging) moveCharge(e.clientX, e.clientY);
    if (game.active && !game.paused) G.updateReticle(e.clientX, e.clientY);
  }, { passive: true });

  function onScroll() {
    const max = (document.documentElement.scrollHeight - window.innerHeight) || 1;
    scrollFrac = Math.min(1, Math.max(0, window.scrollY / max));
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // ---- resize -------------------------------------------------------------
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    const aspect = w / h;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    // widen the grid horizontally so it always overshoots the screen edges
    // (the geometry is tuned for ~16:9; stretch X on wider/portrait viewports
    // so the void reads full-bleed instead of a centred panel)
    const sx = Math.max(1, aspect / 1.6);
    grid.scale.x = sx;
    glow.scale.x = sx;
  }
  window.addEventListener('resize', resize);
  resize();

  // ---- triggers: Konami code or type FLYNN; ESC exits --------------------
  const KONAMI = ['arrowup', 'arrowup', 'arrowdown', 'arrowdown', 'arrowleft', 'arrowright', 'arrowleft', 'arrowright', 'b', 'a'];
  let kbuf = [], fbuf = '';
  window.addEventListener('keydown', (e) => {
    const k = (e.key || '').toLowerCase();
    kbuf.push(k); if (kbuf.length > KONAMI.length) kbuf.shift();
    if (!cfg.noGame && kbuf.length === KONAMI.length && KONAMI.every((v, i) => kbuf[i] === v)) { kbuf = []; if (game.paused) G.resumeGame(); else launchGame(); }
    if (!cfg.noGame && k.length === 1) { fbuf = (fbuf + k).slice(-5); if (fbuf === 'flynn') { fbuf = ''; if (game.paused) G.resumeGame(); else launchGame(); } }
    if (k === 'escape') {
      if (game.paused) G.resumeGame();
      else if (game.active && !game.over) G.pauseGame();   // stash the run, back to the site
      else if (game.attract || game.over) G.endGame();
    }
    if ((k === 'enter' || k === ' ' || k === 'spacebar' || e.code === 'Space') && game.paused) { e.preventDefault(); G.resumeGame(); }
    else if ((k === 'enter' || k === ' ' || k === 'spacebar' || e.code === 'Space') && game.attract) { e.preventDefault(); G.startGame(); }
    else if ((k === ' ' || k === 'spacebar' || e.code === 'Space') && game.active && !game.paused) { e.preventDefault(); if (game.blossomReady) G.deathBlossom(); }
  });

  // ---- touch devices: rotate to landscape to enter the arcade -----------
  // phones & tablets (coarse pointer + landscape). The height cap is generous
  // enough to include tablets (~1024px tall in landscape) but bounded so a
  // desktop never qualifies; coarse-pointer + an actual rotation gate the rest.
  (function () {
    if (cfg.noGame) return;                  // game disabled on this page (e.g. 404)
    const coarse = () => { try { return window.matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } };
    let mq;
    try { mq = window.matchMedia('(orientation: landscape)'); } catch (e) { return; }
    function onOrient() {
      if (!coarse()) return;
      if (mq.matches) {                       // turned horizontal
        if (game.paused) G.resumeGame();        // back to your saved run
        else if (window.innerHeight <= 1200 && !game.active && !game.attract && !game.over) launchGame();
      } else {                                // back to portrait
        if (game.active && !game.paused) G.pauseGame();   // stash the run, look like you're reading
        else if (game.attract || game.over) G.endGame();
      }
    }
    if (mq.addEventListener) mq.addEventListener('change', onOrient);
    else if (mq.addListener) mq.addListener(onOrient);   // older Safari
  })();

  // ---- loop ---------------------------------------------------------------
  let raf = 0, last = performance.now(), running = false;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;

    if (motion) {
      grid.position.z += cfg.speed * dt;
      if (grid.position.z >= cell) grid.position.z -= cell;  // seamless wrap

      // ease mouse parallax + scroll descent
      mouse.x += (target.x - mouse.x) * 0.045;
      mouse.y += (target.y - mouse.y) * 0.045;
      const camYTarget = baseCamY * (1 - 0.34 * scrollFrac) + mouse.y * (cfg.parallax * 0.45);
      camera.position.x += (mouse.x * cfg.parallax - camera.position.x) * 0.05;
      camera.position.y += (camYTarget - camera.position.y) * 0.05;
      camera.lookAt(mouse.x * cfg.parallax * 0.3, 0, cfg.look);
    }

    updateTracers(dt);
    updateBursts(dt);
    G.updateFx(dt);
    G.updateDebris(dt);
    G.updateMissiles(dt);
    updateMusic(dt);
    if (game.active) G.updateGame(dt);
    else if (game.attract) G.updateAttract(dt);
    renderer.render(scene, camera);

    // keep animating while motion is on OR effects / the game / attract is active
    if (motion || tracers.length || bursts.length || G.busy() || game.active || game.attract) { raf = requestAnimationFrame(frame); running = true; }
    else { running = false; }
  }
  function ensureRunning() { if (!running) { running = true; last = performance.now(); raf = requestAnimationFrame(frame); } }
  function start() { ensureRunning(); }
  function stop() { cancelAnimationFrame(raf); running = false; }

  // render one static frame even when motion is off / reduced
  renderer.render(scene, camera);
  if (motion) start();
  else { camera.position.y = baseCamY; renderer.render(scene, camera); }

  // pause when tab hidden
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else if (motion || game.active || game.attract) start();
  });

  // ---- the game, on demand --------------------------------------------------
  // CYBERSPACE ANOMALOIDS lives in assets/js/grid-game.js and is fetched only when
  // a visitor asks for it (FLYNN, the Konami code, or a phone turned landscape).
  // A boot HUD shows the download; the code and the game's sounds then sit in the
  // browser + service-worker caches, so every later launch, on any page, reuses
  // them instead of downloading again. On the same page the loaded game instance
  // is kept and simply reopened.
  window.__gridVoidCore = {
    canvas, cfg, scene, camera, xMax, headTex, spawnTracer,
    ensureBlasters, playHitSfx, playSlowmoSfx, horizonBurstSfx, ensureMissileBuf, playMissileSfx,
    MUSIC_BASE, LOGO_SRC, showNowPlaying, hideNowPlaying, startMusic, stopMusic, setMusic, ensureRunning,
    game, G,
    get musicOn() { return musicOn; },
    get musicEl() { return musicEl; },
    get nowPlaying() { return nowPlaying; },
    resetClock() { last = performance.now(); }
  };

  const BOOT_ITEMS = [
    { label: 'GAME CORE', urls: [GAME_SRC], est: 95000 },
    { label: 'CRAFT SCHEMATICS', urls: [LOGO_SRC], est: 20000 },
    { label: 'BLASTER BANKS', urls: ['blaster', 'heavy-blaster', 'direct-hit-1', 'slow-mo', 'fire-z-missiles-3'].map((n) => MUSIC_BASE + 'assets/audio/sfx/' + n + '.mp3'), est: 323000 }
  ];
  let gameLoading = null, bootEl = null, bootWanted = false;

  function bootCss() {
    if (document.getElementById('gv-boot-css')) return;
    const st = document.createElement('style');
    st.id = 'gv-boot-css';
    st.textContent =
      '.gv-boot{position:fixed;inset:0;z-index:9994;display:grid;place-items:center;background:rgba(5,8,14,.86);' +
      'font-family:"Share Tech Mono",ui-monospace,monospace;color:#9fdcf0;opacity:0;transition:opacity .25s ease}' +
      '.gv-boot.on{opacity:1}' +
      '.gv-boot-panel{position:relative;width:min(560px,92vw);padding:30px 30px 24px;background:linear-gradient(180deg,rgba(10,16,26,.96),rgba(6,10,17,.96));' +
      'border:1px solid rgba(71,216,255,.28);box-shadow:0 0 40px rgba(71,216,255,.14),inset 0 0 40px rgba(71,216,255,.05)}' +
      '.gv-boot-panel::before,.gv-boot-panel::after{content:"";position:absolute;width:18px;height:18px;border:2px solid #47d8ff}' +
      '.gv-boot-panel::before{top:-2px;left:-2px;border-right:0;border-bottom:0}' +
      '.gv-boot-panel::after{bottom:-2px;right:-2px;border-left:0;border-top:0}' +
      '.gv-boot-eye{font-size:11px;letter-spacing:.28em;color:#ff8a3a;text-transform:uppercase}' +
      '.gv-boot-title{font-family:"Orbitron","Share Tech",sans-serif;font-weight:700;font-size:clamp(20px,4.2vw,30px);letter-spacing:.06em;' +
      'color:#eaf8ff;margin:8px 0 18px;text-shadow:0 0 18px rgba(71,216,255,.55)}' +
      '.gv-boot-list{list-style:none;margin:0 0 18px;padding:0;font-size:13px;letter-spacing:.12em;text-transform:uppercase}' +
      '.gv-boot-list li{display:flex;gap:10px;align-items:baseline;padding:3px 0;color:#6f8fa0}' +
      '.gv-boot-list li .dots{flex:1;border-bottom:1px dotted rgba(71,216,255,.25);transform:translateY(-3px)}' +
      '.gv-boot-list li.run{color:#cfefff}.gv-boot-list li.ok{color:#9fdcf0}.gv-boot-list li.ok b{color:#47d8ff}' +
      '.gv-boot-list li b{font-weight:400;min-width:7ch;text-align:right}' +
      '.gv-boot-bar{height:8px;border:1px solid rgba(71,216,255,.4);padding:1px}' +
      '.gv-boot-fill{height:100%;width:0;background:linear-gradient(90deg,#47d8ff,#8ff0ff);box-shadow:0 0 12px rgba(71,216,255,.8);transition:width .18s linear}' +
      '.gv-boot-foot{display:flex;justify-content:space-between;margin-top:10px;font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#6f8fa0}' +
      '.gv-boot-foot .pct{color:#eaf8ff}.gv-boot.err .gv-boot-fill{background:#ff8a3a;box-shadow:0 0 12px rgba(255,138,58,.8)}' +
      '@media (prefers-reduced-motion:reduce){.gv-boot,.gv-boot-fill{transition:none}}';
    document.head.appendChild(st);
  }

  function showBoot() {
    bootCss();
    if (bootEl) { bootEl.classList.add('on'); return bootEl; }
    bootEl = document.createElement('div');
    bootEl.className = 'gv-boot';
    bootEl.setAttribute('role', 'status');
    bootEl.setAttribute('aria-live', 'polite');
    bootEl.setAttribute('aria-label', 'Loading the Cyberspace Anomaloids game');
    bootEl.innerHTML =
      '<div class="gv-boot-panel">' +
        '<div class="gv-boot-eye">&#9670; Grid link requested</div>' +
        '<div class="gv-boot-title">CYBERSPACE ANOMALOIDS</div>' +
        '<ul class="gv-boot-list">' +
          BOOT_ITEMS.map((it) => '<li><span>' + it.label + '</span><span class="dots"></span><b>WAIT</b></li>').join('') +
          '<li class="ok"><span>SOUNDTRACK</span><span class="dots"></span><b>STREAMS</b></li>' +
        '</ul>' +
        '<div class="gv-boot-bar"><div class="gv-boot-fill"></div></div>' +
        '<div class="gv-boot-foot"><span class="msg">Loading assets</span><span class="pct">0%</span></div>' +
      '</div>';
    document.body.appendChild(bootEl);
    requestAnimationFrame(() => bootEl && bootEl.classList.add('on'));
    return bootEl;
  }
  function hideBoot() {
    if (!bootEl) return;
    const el = bootEl; bootEl = null;
    el.classList.remove('on');
    setTimeout(() => el.remove(), reduce ? 0 : 260);
  }
  function bootRow(i, state, text) {
    if (!bootEl) return;
    const li = bootEl.querySelectorAll('.gv-boot-list li')[i]; if (!li) return;
    li.className = state; li.querySelector('b').textContent = text;
  }
  function bootProgress(frac, msg) {
    if (!bootEl) return;
    const p = Math.max(0, Math.min(1, frac));
    bootEl.querySelector('.gv-boot-fill').style.width = (p * 100).toFixed(1) + '%';
    bootEl.querySelector('.pct').textContent = Math.round(p * 100) + '%';
    if (msg) bootEl.querySelector('.msg').textContent = msg;
  }

  // fetch one file, reporting bytes as they arrive (warms the HTTP + SW caches)
  function fetchWithProgress(url, onBytes) {
    return fetch(url, { credentials: 'same-origin' }).then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
      if (!r.body || !r.body.getReader) return r.arrayBuffer().then((b) => { onBytes(b.byteLength); return b.byteLength; });
      const reader = r.body.getReader(); let got = 0;
      const pump = () => reader.read().then((res) => {
        if (res.done) return got;
        got += res.value.byteLength; onBytes(got); return pump();
      });
      return pump();
    });
  }

  function loadGame() {
    if (G.ready) return Promise.resolve();
    if (gameLoading) return gameLoading;
    const t0 = performance.now();
    const totalEst = BOOT_ITEMS.reduce((a, it) => a + it.est, 0);
    const got = BOOT_ITEMS.map(() => 0);
    const tick = () => bootProgress(got.reduce((a, g, i) => a + Math.min(g, BOOT_ITEMS[i].est), 0) / totalEst * 0.96);
    gameLoading = Promise.all(BOOT_ITEMS.map((it, i) => {
      bootRow(i, 'run', 'LOAD');
      const parts = it.urls.map(() => 0);
      return Promise.all(it.urls.map((u, j) => fetchWithProgress(u, (n) => { parts[j] = n; got[i] = parts.reduce((a, b) => a + b, 0); tick(); })))
        .then(() => { got[i] = it.est; tick(); bootRow(i, 'ok', performance.now() - t0 < 120 ? 'CACHED' : 'OK'); });
    })).then(() => new Promise((resolve, reject) => {
      bootProgress(0.98, 'Linking');
      const s = document.createElement('script');
      s.src = GAME_SRC;
      s.onload = () => (G.ready ? resolve() : reject(new Error('game module did not register')));
      s.onerror = () => reject(new Error('game module failed to load'));
      document.body.appendChild(s);
    })).then(() => {
      try { ensureBlasters(); ensureMissileBuf(); } catch (e) {}   // decode the sounds before the first shot
      bootProgress(1, 'Grid link established');
    }).catch((err) => {
      gameLoading = null;                       // allow a retry
      if (bootEl) {
        bootEl.classList.add('err');
        bootProgress(1, 'Link failed. Type FLYNN to retry');
        setTimeout(hideBoot, 2400);
      }
      throw err;
    });
    return gameLoading;
  }

  function launchGame() {
    if (cfg.noGame) return;
    if (G.ready) { G.openSplash(); return; }
    bootWanted = true;
    showBoot();
    const t0 = performance.now();
    loadGame().then(() => {
      if (!bootWanted) return;                 // the visitor backed out while it loaded
      bootWanted = false;
      const hold = Math.max(0, (reduce ? 0 : 420) - (performance.now() - t0));   // let the HUD register, even when cached
      setTimeout(() => { hideBoot(); G.openSplash(); }, hold);
    }, () => { bootWanted = false; });
  }
  // ESC while the boot HUD is up: close it; the download finishes quietly in the background
  window.addEventListener('keydown', (e) => {
    if (bootEl && (e.key === 'Escape' || e.key === 'Esc')) { bootWanted = false; hideBoot(); }
  });

  window.__gridVoid = {
    get gameLoaded() { return G.ready; },
    setMotion(on) {
      motion = !!on;
      if (motion) start();
      else { stop(); renderer.render(scene, camera); }
    },
    spawn(x, y, power) {
      fire(
        typeof x === 'number' ? x : window.innerWidth / 2,
        typeof y === 'number' ? y : window.innerHeight * 0.6,
        typeof power === 'number' ? power : 0
      );
    },
    charge(power) { fire(window.innerWidth / 2, window.innerHeight * 0.55, typeof power === 'number' ? power : 1); },
    setSfx(on) {
      sfxOn = !!on;
      try { localStorage.setItem('flynn-sfx', sfxOn ? 'on' : 'off'); } catch (e) {}
    },
    get sfxEnabled() { return sfxOn; },
    setMusic(on) { setMusic(on); },
    get musicEnabled() { return musicOn; },
    get nowPlaying() { return nowPlaying ? { title: nowPlaying.title, artist: nowPlaying.artist, meta: nowPlaying.meta } : null; },
    get tracerCount() { return tracers.length; },
    startGame() { if (G.ready) G.startGame(); else loadGame().then(() => G.startGame(), NOOP); },
    openSplash() { launchGame(); },
    stopGame() { G.endGame(); },
    pauseGame() { G.pauseGame(); },
    resumeGame() { G.resumeGame(); },
    deathBlossom() { if (!G.ready) return; game.blossomReady = true; G.deathBlossom(); },
    get stats() { const stats = G.stats; if (!stats) return null; return { shots: stats.shots, hits: stats.hits, accuracy: G.accuracy(stats.hits, stats.shots), faults: stats.faults, breaches: stats.breaches, bestCombo: stats.bestCombo, blossoms: stats.blossoms, slowmo: stats.slowmo, elapsed: stats.elapsed }; },
    get career() { const career = G.career; if (!career) return null; return Object.assign({ accuracy: G.accuracy(career.hits, career.shots) }, career); },
    get game() { return { active: game.active, over: game.over, attract: game.attract, paused: game.paused, score: game.score, wave: game.wave, combo: game.combo, lives: game.lives, anomalies: G.anomalyCount, blossomReady: game.blossomReady }; }
  };

  // ---- auto-music (e.g. the 404 page): start the synthwave + now-playing card.
  // Browsers block audio until a user gesture, so try immediately; if that's
  // refused, arm a one-shot starter on the first real interaction. The card is
  // suppressed until playback is actually confirmed (no silent-card flash).
  // A visible Sound toggle sits in the lower-left corner whenever a page auto-plays
  // (WCAG 1.4.2: audio that starts on its own needs a way to pause it). The choice is
  // remembered in the same 'flynn-music' key the game's music button uses.
  if (cfg.autoMusic) {
    const evs = ['pointerdown', 'keydown', 'touchstart', 'click'];
    const QUIET_KEYS = ['Tab', 'Shift', 'Escape', 'Alt', 'Control', 'Meta'];
    let armed = false, hooked = false;
    const isPlaying = () => !!(musicEl && !musicEl.paused && musicOn);

    if (!document.getElementById('gv-sound-css')) {
      const st = document.createElement('style');
      st.id = 'gv-sound-css';
      st.textContent =
        '.gv-sound{position:fixed;left:18px;bottom:18px;z-index:9993;display:inline-flex;align-items:center;gap:9px;' +
        'padding:9px 14px 9px 12px;border-radius:999px;cursor:pointer;' +
        'font:400 11px/1 "Share Tech Mono",ui-monospace,monospace;letter-spacing:.22em;text-transform:uppercase;' +
        'color:#cfe9f3;background:rgba(6,10,17,.82);border:1px solid rgba(71,216,255,.35);' +
        'box-shadow:0 6px 24px rgba(0,0,0,.45);transition:border-color .2s,color .2s}' +
        '.gv-sound:hover{border-color:rgba(71,216,255,.8);color:#fff}' +
        '.gv-sound:focus-visible{outline:2px solid #47d8ff;outline-offset:3px}' +
        '.gv-sound svg{width:15px;height:15px;flex:none}' +
        '.gv-sound .gv-wave{opacity:.25;transition:opacity .2s}' +
        '.gv-sound[aria-pressed="true"] .gv-wave{opacity:1}' +
        '.gv-sound .gv-state{color:#7f93a1}' +
        '.gv-sound[aria-pressed="true"] .gv-state{color:#47d8ff}';
      document.head.appendChild(st);
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gv-sound';
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke="none"/>' +
        '<path class="gv-wave" d="M15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>' +
      '</svg>Sound <span class="gv-state" aria-hidden="true">off</span>';
    const stateEl = btn.querySelector('.gv-state');
    function render() {
      const on = isPlaying();
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      stateEl.textContent = on ? 'on' : 'off';
    }
    function hook() {
      if (hooked || !musicEl) return;
      hooked = true;
      ['play', 'playing', 'pause', 'ended'].forEach((ev) => musicEl.addEventListener(ev, render));
    }
    function disarm() { if (armed) { armed = false; evs.forEach((ev) => window.removeEventListener(ev, go, true)); } }
    function go(e) {
      if (e && e.target && e.target.closest && e.target.closest('.gv-sound')) return;   // the toggle decides for itself
      if (e && e.type === 'keydown' && QUIET_KEYS.includes(e.key)) return;              // keyboard navigation stays silent
      disarm();
      if (!musicOn) return;
      if (musicEl && musicEl.paused) { musicEl.play().then(() => showNowPlaying(nowPlaying)).catch(() => {}); }
      else { showNowPlaying(nowPlaying); }
    }
    btn.addEventListener('click', () => {
      disarm();
      if (isPlaying()) {
        musicOn = false;
        try { localStorage.setItem('flynn-music', 'off'); } catch (e) {}
        stopMusic();
      } else {
        musicOn = true;
        try { localStorage.setItem('flynn-music', 'on'); } catch (e) {}
        if (!musicEl || !musicEl.src) startMusic();
        else { musicFadeId++; musicEl.volume = MUSIC_VOL; musicEl.play().then(() => showNowPlaying(nowPlaying)).catch(() => {}); }
        hook();
      }
      render();
    });
    document.body.appendChild(btn);
    render();

    if (musicOn) {
      startMusic();
      hook();
      hideNowPlaying();                          // suppress premature card; show only once audio is confirmed
      setTimeout(() => {
        if (musicEl && !musicEl.paused) { showNowPlaying(nowPlaying); render(); return; }   // autoplay allowed
        armed = true;
        evs.forEach((ev) => window.addEventListener(ev, go, true));
      }, 250);
    }
  }
})();

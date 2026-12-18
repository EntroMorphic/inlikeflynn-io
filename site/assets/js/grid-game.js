/* Flynn — CYBERSPACE ANOMALOIDS (the hidden arcade game).

   Loaded on demand by assets/js/grid-void.js the first time a visitor types
   FLYNN or the Konami code (or rotates a phone to landscape). Nothing here is
   downloaded on a normal page view. Once loaded, the same instance serves every
   later launch on that page; across pages the browser + service-worker caches
   serve this file and the game's sounds, so it is fetched once per release.

   Plugs into the grid engine through window.__gridVoidCore (scene, camera,
   sound + music helpers, shared game state) and fills in its hook table (G).
*/
(function () {
  'use strict';
  const C = window.__gridVoidCore;
  if (!C || C.G.ready || typeof THREE === 'undefined') return;
  const { canvas, cfg, scene, camera, xMax, headTex, spawnTracer, ensureBlasters, playHitSfx, playSlowmoSfx,
    horizonBurstSfx, ensureMissileBuf, playMissileSfx, MUSIC_BASE, LOGO_SRC, showNowPlaying, hideNowPlaying,
    startMusic, stopMusic, setMusic, ensureRunning, game, G } = C;

  // ===== ANOMALY HUNT — hidden easter-egg game ============================
  const anomalyTex = (function () {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0.0, 'rgba(255,228,186,1)');
    grd.addColorStop(0.4, 'rgba(255,150,64,0.92)');
    grd.addColorStop(1.0, 'rgba(255,110,40,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    g.save(); g.translate(32, 32); g.rotate(Math.PI / 4);
    g.fillStyle = 'rgba(255,244,214,0.95)'; g.fillRect(-6, -6, 12, 12);
    g.restore();
    return new THREE.CanvasTexture(c);
  })();
  const slowTex = (function () {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0.0, 'rgba(216,250,255,1)');
    grd.addColorStop(0.4, 'rgba(90,224,255,0.9)');
    grd.addColorStop(1.0, 'rgba(60,200,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    g.save(); g.translate(32, 32); g.rotate(Math.PI / 4);
    g.strokeStyle = 'rgba(230,252,255,0.95)'; g.lineWidth = 2; g.strokeRect(-7, -7, 14, 14);
    g.restore();
    return new THREE.CanvasTexture(c);
  })();


  // ---- run + career stats -------------------------------------------------
  // stats: reset each run. career: accumulated across all runs (localStorage).
  const stats = { shots: 0, hits: 0, faults: 0, breaches: 0, bestCombo: 0, blossoms: 0, slowmo: 0, startedAt: 0, elapsed: 0 };
  function resetStats() {
    stats.shots = 0; stats.hits = 0; stats.faults = 0; stats.breaches = 0;
    stats.bestCombo = 0; stats.blossoms = 0; stats.slowmo = 0;
    stats.startedAt = performance.now(); stats.elapsed = 0;
  }
  let career = (function () { try { return JSON.parse(localStorage.getItem('flynn-ah-career')) || {}; } catch (e) { return {}; } })();
  function commitCareer() {
    career.games = (career.games || 0) + 1;
    career.shots = (career.shots || 0) + stats.shots;
    career.hits = (career.hits || 0) + stats.hits;
    career.faults = (career.faults || 0) + stats.faults;
    career.blossoms = (career.blossoms || 0) + stats.blossoms;
    career.playtime = (career.playtime || 0) + stats.elapsed;
    career.bestWave = Math.max(career.bestWave || 0, game.wave);
    career.bestCombo = Math.max(career.bestCombo || 0, stats.bestCombo);
    career.bestScore = Math.max(career.bestScore || 0, game.score);
    try { localStorage.setItem('flynn-ah-career', JSON.stringify(career)); } catch (e) {}
  }
  function fmtTime(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function accuracy(hits, shots) { return shots > 0 ? Math.round((hits / shots) * 100) : 0; }

  const anomalies = [];
  const fx = [];
  // real equipment faults — you're literally shooting down failures before they land
  const FAULT_NAMES = ['BEARING WEAR', 'CAVITATION', 'ARC FAULT', 'MISALIGNMENT', 'IMBALANCE', 'GEAR MESH', 'LOOSENESS', 'RESONANCE', 'STATOR FAULT', 'PUMP STALL', 'BELT SLIP', 'OVERTEMP'];
  const BLOSSOM_AT = 12;            // combo catches needed to arm Death Blossom
  const raycaster = new THREE.Raycaster();
  const _ndc = new THREE.Vector2();
  const breachZ = 9;
  const fieldH = cfg.ceiling ? cfg.ceilH : 12;
  const fieldY0 = cfg.ceiling ? 2 : 1.5;

  function popBurst(pos, color, big) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: headTex, color: color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false }));
    s.position.copy(pos); s.scale.setScalar(big ? 7 : 4); scene.add(s);
    fx.push({ s, t: 0, life: big ? 0.5 : 0.32, s0: big ? 7 : 4, s1: big ? 40 : 18 });
  }
  function updateFx(dt) {
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i]; f.t += dt / f.life;
      const e = Math.min(1, f.t), ease = 1 - Math.pow(1 - e, 2);
      f.s.scale.setScalar(f.s0 + ease * (f.s1 - f.s0));
      f.s.material.opacity = Math.max(0, 1 - e);
      if (f.t >= 1) { scene.remove(f.s); f.s.material.dispose(); fx.splice(i, 1); }
    }
  }

  // ---- Asteroids-style shatter: craft break into spinning wireframe shards -
  const _shardGeos = (function () {
    const geos = [];
    for (let n = 0; n < 6; n++) {
      const pts = [];
      const segs = 2 + (Math.random() * 2 | 0);
      for (let i = 0; i < segs; i++) {
        const ax = (Math.random() - 0.5) * 2, ay = (Math.random() - 0.5) * 2, az = (Math.random() - 0.5) * 2;
        pts.push(ax, ay, az, ax + (Math.random() - 0.5) * 1.7, ay + (Math.random() - 0.5) * 1.7, az + (Math.random() - 0.5) * 1.7);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      geos.push(g);
    }
    return geos;
  })();
  const debris = [];
  function shatter(pos, colorHex, count, force) {
    count = count || 8; force = force || 1;
    for (let i = 0; i < count; i++) {
      const geo = _shardGeos[(Math.random() * _shardGeos.length) | 0];
      const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false });
      const seg = new THREE.LineSegments(geo, mat);
      seg.position.copy(pos);
      seg.scale.setScalar(0.5 + Math.random() * 0.8);
      seg.renderOrder = 6;
      scene.add(seg);
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, (Math.random() - 0.5) * 0.6).normalize();
      const speed = (9 + Math.random() * 20) * force;
      debris.push({
        seg, vel: dir.multiplyScalar(speed),
        spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        spinRate: 2 + Math.random() * 5, t: 0, life: 0.5 + Math.random() * 0.45
      });
    }
  }
  function updateDebris(dt) {
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i];
      d.t += dt / d.life;
      d.seg.position.addScaledVector(d.vel, dt);
      d.vel.multiplyScalar(Math.max(0, 1 - dt * 1.4));   // drag, so shards coast to a stop
      d.seg.rotateOnAxis(d.spin, d.spinRate * dt);
      d.seg.material.opacity = Math.max(0, 1 - d.t * d.t); // fade out, easing
      if (d.t >= 1) { scene.remove(d.seg); d.seg.material.dispose(); debris.splice(i, 1); }
    }
  }

  // ---- Itano-Circus missile swarm (Death Blossom) ------------------------
  // missiles bloom outward from the viewer, draw smoke trails, then steer
  // (arc) back onto every on-screen anomaloid. ~6 per target.
  const missileTex = (function () {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0.0, 'rgba(255,255,250,1)');
    grd.addColorStop(0.35, 'rgba(255,210,150,0.95)');
    grd.addColorStop(0.7, 'rgba(255,140,60,0.5)');
    grd.addColorStop(1.0, 'rgba(255,110,40,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const missiles = [];
  // Flynn mark ridden in each missile's exhaust (38% opacity). loaded once.
  const logoTex = (function () {
    try { const t = new THREE.TextureLoader().load(LOGO_SRC); t.anisotropy = 2; return t; } catch (e) { return null; }
  })();
  const _mv1 = new THREE.Vector3(), _mv2 = new THREE.Vector3();
  function buildTrail(line, pts) {
    const n = pts.length;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = pts[i].x; pos[i * 3 + 1] = pts[i].y; pos[i * 3 + 2] = pts[i].z;
      const a = 1 - i / (n - 1 || 1);            // newest = brightest
      col[i * 3] = a; col[i * 3 + 1] = a * 0.55; col[i * 3 + 2] = a * 0.24;
    }
    const gg = line.geometry;
    gg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    gg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  function launchMissile(target) {
    const pos = new THREE.Vector3((Math.random() - 0.5) * 9, 2 + Math.random() * 2.5, 9 + Math.random() * 2.5);
    // initial OUTWARD spread (up + sideways, slightly toward camera) → forces an arc
    const spread = new THREE.Vector3((Math.random() - 0.5) * 2.6, 0.5 + Math.random() * 1.3, (Math.random() - 0.25) * 0.9).normalize();
    const vel = spread.multiplyScalar(18 + Math.random() * 16);
    const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: missileTex, color: 0xffe2b8, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false }));
    head.position.copy(pos); head.scale.setScalar(2.6); head.renderOrder = 7; scene.add(head);
    const line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false }));
    line.renderOrder = 6; line.frustumCulled = false; scene.add(line);
    const tpos = (target && target.alive) ? target.mesh.position.clone()
      : new THREE.Vector3((Math.random() - 0.5) * 64, 4 + Math.random() * 16, -(cfg.fog[1] * 0.66));
    // Flynn mark riding the exhaust (38% opacity), spinning as it flies
    let logo = null;
    if (logoTex) {
      logo = new THREE.Sprite(new THREE.SpriteMaterial({ map: logoTex, transparent: true, opacity: 0.21, depthTest: false, depthWrite: false, fog: false }));
      logo.scale.setScalar(4.4); logo.renderOrder = 5; logo.position.copy(pos); scene.add(logo);
    }
    missiles.push({ target, tpos, pos, vel, head, line, logo, trail: [pos.clone()], spin: Math.random() * Math.PI, t: 0, cruise: 52 + Math.random() * 18, max: 80, turn: 2.3 + Math.random() * 1.9 });
  }
  function disposeMissile(m) {
    scene.remove(m.head); m.head.material.dispose();
    scene.remove(m.line); m.line.geometry.dispose(); m.line.material.dispose();
    if (m.logo) { scene.remove(m.logo); m.logo.material.dispose(); }
  }
  function detonateMissile(m) {
    if (m.target && m.target.alive) {
      const slow = m.target.type === 'slow';
      shatter(m.target.mesh.position, slow ? 0x9ff0ff : 0xffae5c, 9, 1.2);
      popBurst(m.target.mesh.position, slow ? 0x9ff0ff : 0xffb060, false);
      playHitSfx();
      stats.faults++;
      game.score += 150; removeAnomaly(m.target); updateHUD();
      if (Math.random() < 0.45) shakeScreen(0.34);
    } else {
      popBurst(m.pos, 0xffc890, false);          // secondary airburst (overkill missiles)
    }
  }
  function updateMissiles(dt) {
    for (let i = missiles.length - 1; i >= 0; i--) {
      const m = missiles[i];
      m.t += dt;
      if (m.target && m.target.alive) m.tpos.copy(m.target.mesh.position);
      const desired = _mv1.copy(m.tpos).sub(m.pos);
      const dist = desired.length();
      desired.normalize().multiplyScalar(m.cruise);
      m.vel.addScaledVector(_mv2.copy(desired).sub(m.vel), Math.min(1, m.turn * dt));
      const sp = m.vel.length();
      if (sp > m.max) m.vel.multiplyScalar(m.max / sp);
      m.pos.addScaledVector(m.vel, dt);
      m.head.position.copy(m.pos);
      if (m.logo) {
        // sit in the exhaust: just behind the head, opposite the velocity
        const sp2 = m.vel.length() || 1;
        m.logo.position.copy(m.pos).addScaledVector(m.vel, -2.6 / sp2);
        m.logo.material.rotation = (m.spin += dt * 2.4);
      }
      m.trail.unshift(m.pos.clone()); if (m.trail.length > 16) m.trail.pop();
      buildTrail(m.line, m.trail);
      if (dist < 4 || m.t > 2.4) { detonateMissile(m); disposeMissile(m); missiles.splice(i, 1); }
    }
  }

  // ---- Last Starfighter-style wireframe craft ----------------------------
  // glowing vector polyhedra that tumble as they approach: elongated
  // octahedron "darts" and 4-sided "shards" for faults, a faceted icosahedron
  // "core" for power-ups. Edges are additive neon; a faint inner body adds bloom.
  const _craftGeo = {
    dart: new THREE.OctahedronGeometry(2.4, 0),
    shard: new THREE.ConeGeometry(2.0, 5.0, 4),
    core: new THREE.IcosahedronGeometry(2.3, 0)
  };
  const _craftEdge = {};
  function edgesOf(k) { if (!_craftEdge[k]) _craftEdge[k] = new THREE.EdgesGeometry(_craftGeo[k]); return _craftEdge[k]; }
  function makeCraft(type) {
    const slow = type === 'slow';
    const key = slow ? 'core' : (Math.random() < 0.5 ? 'dart' : 'shard');
    const col = slow ? 0x7fefff : 0xff9a40;
    const outer = new THREE.Group();
    const shape = new THREE.Group();          // holds fixed elongation so spin stays rigid
    const lines = new THREE.LineSegments(edgesOf(key), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.96, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false }));
    const body = new THREE.Mesh(_craftGeo[key], new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: slow ? 0.16 : 0.12, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false }));
    body.renderOrder = 4; lines.renderOrder = 6;
    shape.add(body); shape.add(lines);
    if (key === 'dart') shape.scale.set(0.78, 0.78, 1.9);
    else if (key === 'shard') shape.rotation.x = Math.PI / 2;   // point the pyramid forward
    outer.add(shape);
    const spin = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    return { outer, lines, body, spin, spinRate: 0.7 + Math.random() * 1.3 };
  }

  function spawnAnomaly(type) {
    const c = makeCraft(type);
    const corridor = xMax * 0.7;
    c.outer.position.set((Math.random() * 2 - 1) * corridor, fieldY0 + Math.random() * (fieldH - fieldY0 - 1), -(cfg.fog[1] * 0.92));
    scene.add(c.outer);
    const base = 16 + game.wave * 2;
    const slow = type === 'slow';
    const a = { mesh: c.outer, lines: c.lines, body: c.body, spin: c.spin, spinRate: c.spinRate, type, name: slow ? 'TANDEM SCAN' : FAULT_NAMES[(Math.random() * FAULT_NAMES.length) | 0], alive: true, speed: base * (0.82 + Math.random() * 0.5), radius: 6, warned: false, blip: makeBlip(slow) };
    anomalies.push(a);
  }
  function updateAnomalies(dt) {
    const d = dt * game.timeScale;
    const now = performance.now();
    const zFar = -(cfg.fog[1] * 0.92), corridor = xMax * 0.7;
    let nearest = 0;
    for (let i = anomalies.length - 1; i >= 0; i--) {
      const a = anomalies[i];
      if (!a) continue;                              // array can shrink mid-loop (breach → gameOver clears it)
      a.mesh.position.z += a.speed * d;
      a.mesh.rotateOnAxis(a.spin, a.spinRate * dt * (0.5 + game.timeScale * 0.5));
      const pulse = 1 + 0.06 * Math.sin(now * 0.006 + a.mesh.position.x);
      a.mesh.scale.setScalar(pulse);
      const frac = Math.max(0, Math.min(1, (a.mesh.position.z - zFar) / (breachZ - zFar)));
      updateBlip(a, frac, corridor);
      if (a.type === 'fault' && frac > nearest) nearest = frac;   // only real threats raise the alarm
      if (a.type === 'fault' && frac > 0.74) { a.body.material.opacity = 0.12 + 0.18 * (0.5 + 0.5 * Math.sin(now * 0.02)); }
      if (a.mesh.position.z > breachZ) breach(a);
      if (game.over) break;                          // the breach above ended the run — stop touching the (now-cleared) array
    }
    setBreachAlarm(game.active && nearest > 0.74 && anomalies.length > 0);
  }
  function removeAnomaly(a) {
    a.alive = false; scene.remove(a.mesh);
    a.mesh.traverse((o) => { if (o.material) o.material.dispose(); });
    if (a.blip && a.blip.parentNode) a.blip.parentNode.removeChild(a.blip);
    const idx = anomalies.indexOf(a); if (idx >= 0) anomalies.splice(idx, 1);
  }
  function breach(a) {
    if (!a.alive) return;
    if (game.attract) { removeAnomaly(a); return; }   // attract-mode craft just drift past
    if (a.type === 'slow') { popBurst(a.mesh.position, 0x6fe8ff, false); removeAnomaly(a); return; }   // missed power-ups are harmless
    shatter(a.mesh.position, 0xff5a2a, 11, 1.25);
    popBurst(a.mesh.position, 0xff5a2a, true);
    removeAnomaly(a);
    stats.breaches++;
    game.combo = 0; game.lives--; flashScreen('breach'); shakeScreen(0.6); updateHUD();
    if (game.lives <= 0) gameOver();
  }
  function destroyAnomaly(a, byPlayer) {
    if (!a.alive) return;
    const slow = a.type === 'slow';
    shatter(a.mesh.position, slow ? 0x9ff0ff : 0xffae5c, slow ? 10 : 8, 1);
    popBurst(a.mesh.position, slow ? 0x9ff0ff : 0xffb060, false);
    removeAnomaly(a);
    if (byPlayer) {
      if (slow) { activateSlowmo(); stats.slowmo++; } else playHitSfx();   // slow core → slow-mo sting; faults → hit
      stats.faults++;
      game.combo++;
      if (game.combo > stats.bestCombo) stats.bestCombo = game.combo;
      game.score += 100 * (1 + Math.floor(game.combo / 5));
      if (!game.blossomReady && game.combo >= BLOSSOM_AT) armBlossom();
      if (game.score > game.high) { game.high = game.score; try { localStorage.setItem('flynn-ah-high', String(game.high)); } catch (e) {} }
      updateHUD();
    }
  }
  function pickAnomaly(x, y) {
    _ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(_ndc, camera);
    let best = null, bestCam = Infinity;
    for (const a of anomalies) {
      if (!a.alive) continue;
      if (raycaster.ray.distanceToPoint(a.mesh.position) < a.radius) {
        const cd = camera.position.distanceToSquared(a.mesh.position);
        if (cd < bestCam) { bestCam = cd; best = a; }
      }
    }
    return best;
  }
  function gameFire(x, y, power) {
    stats.shots++;
    if (power >= 0.9) {                  // MAX-CHARGE BOMB → clears the field
      if (anomalies.some((a) => a.alive)) stats.hits++;   // bomb connects if anything's out there
      spawnTracer(x, y, power);          // cyan fan detonates at the horizon on arrival
      anomalies.slice().forEach((a, k) => setTimeout(() => { if (a.alive) destroyAnomaly(a, true); }, 80 + k * 45));
      flashScreen('bomb');
      return;
    }
    const hit = pickAnomaly(x, y);
    if (hit) { stats.hits++; spawnTracer(x, y, power, hit, () => destroyAnomaly(hit, true)); }
    else { spawnTracer(x, y, power); game.combo = 0; updateHUD(); }
  }
  function activateSlowmo() { game.slowUntil = performance.now() + 4000; flashScreen('slow'); playSlowmoSfx(); }

  // ---- radar blips: plot live anomalies on the SECTOR SCAN ---------------
  function makeBlip(slow) {
    if (!hudEls || !hudEls.radar) return null;
    const d = document.createElement('span');
    d.className = 'ah-blip' + (slow ? ' slow' : '');
    hudEls.radar.appendChild(d);
    return d;
  }
  function updateBlip(a, frac, corridor) {
    const b = a.blip; if (!b) return;
    const xn = Math.max(-1, Math.min(1, a.mesh.position.x / corridor));
    b.style.left = (50 + xn * 40) + '%';
    b.style.top = (10 + frac * 80) + '%';
    b.style.opacity = String(0.45 + frac * 0.55);
    if (frac > 0.74 && !a.type.indexOf('fault')) b.classList.add('hot');
  }
  function setBreachAlarm(on) { if (hud) hud.classList.toggle('alarm', !!on); }

  // ---- screen shake (translates the void canvas) -------------------------
  function shakeScreen(amp) {
    if (!canvas) return;
    canvas.style.setProperty('--shake', amp || 0.6);
    canvas.classList.remove('ah-shake'); void canvas.offsetWidth; canvas.classList.add('ah-shake');
  }

  // ---- DEATH BLOSSOM: armed at high combo, clears the field --------------
  function armBlossom() {
    game.blossomReady = true;
    if (hud) hud.classList.add('blossom');
    if (hudEls && hudEls.hint) hudEls.hint.classList.add('hot');
    showPrompt('DEATH BLOSSOM READY');
  }
  function blossomBolt(px, py) {
    const mx = (px / window.innerWidth) * 2 - 1, my = -(py / window.innerHeight) * 2 + 1;
    const ray = new THREE.Vector3(mx, my, 0.5).unproject(camera);
    const dir = ray.sub(camera.position).normalize();
    const dest = camera.position.clone().add(dir.multiplyScalar(140));
    spawnTracer(window.innerWidth / 2, window.innerHeight / 2, 0.72, { mesh: { position: dest }, alive: true }, null);
  }
  function deathBlossom() {
    if (!game.active || game.over || !game.blossomReady || game.blossoming) return;
    game.blossomReady = false; game.blossoming = true;
    stats.blossoms++;
    if (hud) hud.classList.remove('blossom');
    if (hudEls && hudEls.hint) hudEls.hint.classList.remove('hot');
    showPrompt('DEATH BLOSSOM');
    flashScreen('bomb'); shakeScreen(0.6);
    // ~6 missiles per on-screen target; if the field is empty, fire a display salvo
    // each target gets its own rolling salvo: ~6 missiles fired 0.1s apart;
    // groups start slightly staggered so the whole barrage ripples out.
    const targets = anomalies.filter((a) => a.alive);
    const per = 6;
    const groups = targets.length ? targets : [null, null, null];
    const groupGap = 80;      // ms between successive target-groups starting
    const missileGap = 100;   // ms between missiles within one group
    let n = 0, lastAt = 0;
    groups.forEach((t, gi) => {
      const count = targets.length ? per : 5;
      for (let m = 0; m < count; m++) {
        if (n >= 48) break;                         // safety cap
        const at = gi * groupGap + m * missileGap;
        lastAt = Math.max(lastAt, at);
        const prog = n;
        setTimeout(() => { if (!game.active) return; launchMissile(t); playMissileSfx(Math.min(1, prog / 30)); }, at);
        n++;
      }
    });
    // the convergence boom lands as the first salvos reach the horizon
    setTimeout(() => { if (!game.active) return; horizonBurstSfx(); flashScreen('bomb'); shakeScreen(1.0); }, lastAt * 0.5 + 520);
    game.combo = 0;
    if (game.score > game.high) { game.high = game.score; try { localStorage.setItem('flynn-ah-high', String(game.high)); } catch (e) {} }
    updateHUD();
    setTimeout(() => { game.blossoming = false; }, lastAt + 2200);
    ensureRunning();
  }

  function nextWave() {
    game.wave++;
    game.toSpawn = 3 + game.wave * 2;
    game.spawnTimer = 0.4;
    game.waveBreak = 2.2;
    flashWave(); updateHUD();
  }
  function updateGame(dt) {
    if (!game.active || game.over || game.paused) return;
    game.timeScale = performance.now() < game.slowUntil ? 0.4 : 1;
    updateAnomalies(dt);
    if (game.toSpawn > 0) {
      game.spawnTimer -= dt;
      if (game.spawnTimer <= 0) {
        spawnAnomaly(Math.random() < 0.08 && game.wave >= 2 ? 'slow' : 'fault');
        game.toSpawn--;
        game.spawnTimer = Math.max(0.45, 1.5 - game.wave * 0.08);
      }
    } else if (anomalies.length === 0) {
      game.waveBreak -= dt;
      if (game.waveBreak <= 0) nextWave();
    }
  }

  // ---- arcade flow: splash (attract) → start → game → over → menu -------
  let attractSpawn = 0;
  function updateAttract(dt) {
    if (!game.attract) return;
    game.timeScale = 1;
    updateAnomalies(dt);
    attractSpawn -= dt;
    if (attractSpawn <= 0 && anomalies.length < 7) {
      spawnAnomaly(Math.random() < 0.2 ? 'slow' : 'fault');
      attractSpawn = 0.5 + Math.random() * 0.7;
    }
  }
  function openHowto() { if (hud) hud.classList.add('howto'); }
  function closeHowto() { if (hud) hud.classList.remove('howto'); }

  function openSplash() {
    if (game.active || game.attract) return;
    buildHUD();
    anomalies.slice().forEach(removeAnomaly);
    game.attract = true; game.active = false; game.over = false;
    if (hud) hud.classList.add('menu');
    if (hud) hud.classList.remove('blossom', 'alarm', 'howto');
    document.body.classList.add('ah-playing', 'cas-menu');
    showHUD(true); hideGameOver(); closeHowto();
    if (hudEls && hudEls.hiscore) hudEls.hiscore.textContent = game.high;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    fadeSite(true);
    startMusic();
    ensureBlasters();            // preload blaster/hit/slow-mo while the player reads the splash
    ensureMissileBuf();          // ...and the Death Blossom launch sample
    attractSpawn = 0.2;
    ensureRunning();
  }

  function startGame() {
    if (game.active) return;
    clearGoCountdown();
    anomalies.slice().forEach(removeAnomaly);
    game.attract = false;
    game.active = true; game.over = false; game.score = 0; game.wave = 0; game.combo = 0; game.lives = 3;
    game.timeScale = 1; game.slowUntil = 0; game.toSpawn = 0; game.waveBreak = 0;
    game.blossomReady = false; game.blossoming = false;
    game.prevHigh = game.high;
    resetStats();
    buildHUD(); showHUD(true); hideGameOver(); closeHowto();
    if (hud) hud.classList.remove('blossom', 'alarm', 'menu');
    document.body.classList.remove('cas-menu');
    if (hudEls && hudEls.hint) hudEls.hint.classList.remove('hot');
    document.body.classList.add('ah-playing');
    if (hudEls && hudEls.reticle) updateReticle(window.innerWidth / 2, window.innerHeight / 2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    fadeSite(true);
    if (!C.musicEl || C.musicEl.paused) startMusic();
    ensureMissileBuf();          // preload the launch sample
    ensureBlasters();            // preload blaster + hit + slow-mo samples
    nextWave();
    ensureRunning();
  }
  function gameOver() {
    game.over = true;
    anomalies.slice().forEach(removeAnomaly);
    setBreachAlarm(false);
    stats.elapsed = performance.now() - stats.startedAt;
    commitCareer();
    const isNew = game.score > 0 && game.score > game.prevHigh;
    showGameOver(isNew);
  }
  function exitToMenu() { clearGoCountdown(); game.active = false; game.over = false; game.attract = false; openSplash(); }
  function endGame() {
    clearGoCountdown();
    game.active = false; game.over = false; game.attract = false; game.paused = false;
    anomalies.slice().forEach(removeAnomaly);
    if (hud) hud.classList.remove('menu', 'howto', 'paused');
    document.body.classList.remove('ah-playing', 'cas-menu', 'ah-paused');
    fadeSite(false);
    stopMusic();
    showHUD(false); hideGameOver();
  }

  // ---- pause: stash the run and return to the website ("play at work") ----
  // ESC (desktop) or rotating to portrait (mobile) pauses without losing the
  // run; FLYNN / Konami / ESC / rotate-to-landscape resumes exactly where it was.
  function pauseGame() {
    if (!game.active || game.paused || game.over) return;
    game.paused = true; game.pausedAt = performance.now();
    setBreachAlarm(false);
    anomalies.forEach((a) => { if (a.mesh) a.mesh.visible = false; });   // hide the craft behind the site
    if (hud) hud.classList.remove('blossom', 'alarm');
    showHUD(false);
    document.body.classList.remove('ah-playing');
    fadeSite(false);                       // bring the website back
    if (C.musicEl) C.musicEl.pause();          // silence — looks like normal browsing
    hideNowPlaying();
  }
  function resumeGame() {
    if (!game.paused) return;
    game.paused = false;
    // don't count paused time against survival / timers
    const delta = performance.now() - game.pausedAt;
    stats.startedAt += delta;
    if (game.slowUntil) game.slowUntil += delta;
    anomalies.forEach((a) => { if (a.mesh) a.mesh.visible = true; });
    showHUD(true);
    document.body.classList.add('ah-playing');
    fadeSite(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (C.musicOn && C.musicEl) { C.musicEl.play().catch(() => {}); showNowPlaying(C.nowPlaying); }
    C.resetClock();              // avoid a giant dt on the first resumed frame
    ensureRunning();
  }

  // ---- HUD (DOM) ----
  let hud = null, hudEls = null;
  function buildHUD() {
    if (hud) return;
    hud = document.createElement('div'); hud.className = 'ah-hud';
    hud.innerHTML =
      '<div class="ah-flash"></div>' +
      '<div class="ah-frame">' +
        '<span class="ah-corner tl"></span><span class="ah-corner tr"></span>' +
        '<span class="ah-corner bl"></span><span class="ah-corner br"></span>' +
        '<span class="ah-tick ah-tick-t"></span><span class="ah-tick ah-tick-b"></span>' +
        '<div class="ah-scan"></div>' +
      '</div>' +
      '<div class="ah-header">' +
        '<span class="ah-id">FLYNN // ANOMALY HUNT</span>' +
        '<span class="ah-sys">DEF GRID · ONLINE</span>' +
      '</div>' +
      '<div class="ah-stats">' +
        '<div class="ah-mod"><i>SCORE</i><b data-score>0</b></div>' +
        '<div class="ah-mod"><i>WAVE</i><b data-wave>1</b></div>' +
        '<div class="ah-mod"><i>COMBO</i><b data-combo>\u00d71</b></div>' +
        '<div class="ah-mod ah-lives"><i>THRESHOLD</i><b data-lives>\u25c6\u25c6\u25c6</b></div>' +
        '<div class="ah-mod"><i>BEST</i><b data-high>0</b></div>' +
      '</div>' +
      '<div class="ah-radar" aria-hidden="true">' +
        '<div class="ah-radar-grid"></div>' +
        '<div class="ah-radar-sweep"></div>' +
        '<div class="ah-radar-cross"></div>' +
        '<span class="ah-radar-cap">SECTOR SCAN</span>' +
      '</div>' +
      '<div class="ah-splash" data-splash></div>' +
      '<button class="ah-fs" data-fs type="button" aria-label="Toggle full screen">' +
        '<svg class="ah-fs-in" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/></svg>' +
        '<svg class="ah-fs-out" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H4v5"/><path d="M15 4h5v5"/><path d="M9 20H4v-5"/><path d="M15 20h5v-5"/></svg>' +
        '<span class="ah-fs-label">FULL SCREEN</span>' +
      '</button>' +
      '<button class="ah-music" data-music type="button" aria-label="Toggle music"><span class="ah-note">♪</span> <span data-musiclabel>MUSIC</span></button>' +
      '<div class="ah-hint">CLICK / HOLD TO FIRE \u00b7 MAX CHARGE = HORIZON BOMB \u00b7 ESC TO EXIT</div>' +
      '<div class="ah-armed"><span class="ah-armed-dot"></span>DEATH BLOSSOM ARMED \u00b7 PRESS SPACE</div>' +
      '<button class="ah-blossom-btn" data-blossom type="button" aria-label="Death Blossom">' +
        '<span class="bb-bracket tl"></span><span class="bb-bracket tr"></span>' +
        '<span class="bb-bracket bl"></span><span class="bb-bracket br"></span>' +
        '<span class="bb-word bb-word-l">DEATH</span>' +
        '<span class="bb-stripes"></span>' +
        '<span class="bb-word bb-word-r">BLOSSOM</span>' +
      '</button>' +
      '<div class="ah-prompt" data-prompt></div>' +
      '<div class="ah-reticle" data-reticle aria-hidden="true">' +
        '<span class="ah-ret-ring"></span>' +
        '<span class="ah-ret-tick t"></span><span class="ah-ret-tick r"></span>' +
        '<span class="ah-ret-tick b"></span><span class="ah-ret-tick l"></span>' +
        '<span class="ah-ret-dot"></span>' +
        '<span class="ah-ret-lock tl"></span><span class="ah-ret-lock tr"></span>' +
        '<span class="ah-ret-lock bl"></span><span class="ah-ret-lock br"></span>' +
        '<span class="ah-ret-label" data-retlabel></span>' +
      '</div>' +
      '<div class="ah-over" data-over role="dialog" aria-modal="true" aria-label="Game over">' +
        '<div class="ah-over-card">' +
          '<svg class="svgo" viewBox="0 0 520 600" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">' +
            '<defs>' +
              '<linearGradient id="svgoBg" x1="0" y1="0" x2="0" y2="1">' +
                '<stop offset="0" stop-color="#0c1320" stop-opacity="0.96"/>' +
                '<stop offset="1" stop-color="#060a12" stop-opacity="0.97"/>' +
              '</linearGradient>' +
            '</defs>' +
            '<rect x="6" y="6" width="508" height="588" rx="16" fill="url(#svgoBg)" stroke="rgba(255,138,90,0.40)" stroke-width="1.5"/>' +
            '<path class="svgo-bracket" d="M22 54 V22 H54"/>' +
            '<path class="svgo-bracket" d="M498 54 V22 H466"/>' +
            '<path class="svgo-bracket" d="M22 546 V578 H54"/>' +
            '<path class="svgo-bracket" d="M498 546 V578 H466"/>' +
            '<text class="svgo-new" data-new x="260" y="44" text-anchor="middle">\u2605 NEW HIGH SCORE \u2605</text>' +
            '<text class="svgo-title" x="260" y="98" text-anchor="middle">GAME OVER</text>' +
            '<text class="svgo-subtitle" x="260" y="122" text-anchor="middle">THRESHOLD BREACHED</text>' +
            '<text class="svgo-cont-lbl" x="260" y="152" text-anchor="middle">CONTINUE?</text>' +
            '<text class="svgo-cont-num" data-continue x="260" y="190" text-anchor="middle">9</text>' +
            '<text class="svgo-eyebrow" x="260" y="216" text-anchor="middle">SCORE</text>' +
            '<text class="svgo-score" data-fscore x="260" y="246" text-anchor="middle">0</text>' +
            '<text class="svgo-best" x="260" y="270" text-anchor="middle">BEST <tspan class="svgo-best-v" data-fhigh>0</tspan></text>' +
            '<g class="svgo-grid">' +
              '<rect x="26" y="288" width="468" height="208" rx="6"/>' +
              '<line x1="260" y1="288" x2="260" y2="496"/>' +
              '<line x1="26" y1="340" x2="494" y2="340"/>' +
              '<line x1="26" y1="392" x2="494" y2="392"/>' +
              '<line x1="26" y1="444" x2="494" y2="444"/>' +
            '</g>' +
            '<text class="svgo-lbl" x="146" y="312" text-anchor="middle">WAVE</text>' +
            '<text class="svgo-val" data-st-wave x="146" y="334" text-anchor="middle">0</text>' +
            '<text class="svgo-lbl" x="374" y="312" text-anchor="middle">TIME</text>' +
            '<text class="svgo-val" data-st-time x="374" y="334" text-anchor="middle">0:00</text>' +
            '<text class="svgo-lbl" x="146" y="364" text-anchor="middle">FAULTS CAUGHT</text>' +
            '<text class="svgo-val" data-st-faults x="146" y="386" text-anchor="middle">0</text>' +
            '<text class="svgo-lbl" x="374" y="364" text-anchor="middle">ACCURACY</text>' +
            '<text class="svgo-val" data-st-acc x="374" y="386" text-anchor="middle">0%</text>' +
            '<text class="svgo-lbl" x="146" y="416" text-anchor="middle">SHOTS FIRED</text>' +
            '<text class="svgo-val" data-st-shots x="146" y="438" text-anchor="middle">0</text>' +
            '<text class="svgo-lbl" x="374" y="416" text-anchor="middle">BEST COMBO</text>' +
            '<text class="svgo-val" data-st-combo x="374" y="438" text-anchor="middle">0</text>' +
            '<text class="svgo-lbl" x="146" y="468" text-anchor="middle">DEATH BLOSSOMS</text>' +
            '<text class="svgo-val" data-st-blossoms x="146" y="490" text-anchor="middle">0</text>' +
            '<text class="svgo-lbl" x="374" y="468" text-anchor="middle">SLOW-MO GRABBED</text>' +
            '<text class="svgo-val" data-st-slowmo x="374" y="490" text-anchor="middle">0</text>' +
            '<text class="svgo-career" data-career x="260" y="520" text-anchor="middle"></text>' +
            '<g class="svgo-btn svgo-btn-fill" data-retry role="button" tabindex="0">' +
              '<rect x="86" y="536" width="160" height="44" rx="22"/>' +
              '<text x="166" y="564" text-anchor="middle">CONTINUE</text>' +
            '</g>' +
            '<g class="svgo-btn svgo-btn-ghost" data-menu role="button" tabindex="0">' +
              '<rect x="274" y="536" width="160" height="44" rx="22"/>' +
              '<text x="354" y="564" text-anchor="middle">MAIN MENU</text>' +
            '</g>' +
          '</svg>' +
        '</div>' +
      '</div>' +
      '<div class="cas-splash">' +
        '<div class="cas-hi">HI-SCORE <b data-hiscore>0</b></div>' +
        '<div class="cas-titlewrap">' +
          '<h1 class="cas-title"><span>CYBERSPACE</span><span>ANOMALOIDS</span></h1>' +
          '<div class="cas-sub">A FLYNN DEFENSE SIMULATION</div>' +
        '</div>' +
        '<button class="cas-coin" data-start type="button" aria-label="Insert coin to play">' +
          '<span class="cas-coin-slot"></span>' +
          '<span class="cas-coin-body">' +
            '<span class="cas-coin-price">25<i>¢</i></span>' +
            '<span class="cas-coin-rule"></span>' +
            '<span class="cas-coin-cta"><span>INSERT COIN</span><span>TO PLAY</span></span>' +
          '</span>' +
        '</button>' +
        '<div class="cas-prompt">PRESS ENTER · INSERT COIN</div>' +
        '<button class="cas-howto-btn" data-howto type="button">HOW TO PLAY</button>' +
        '<div class="cas-credits">MUSIC BY ENTROPYWALKER · © 2026 ENTROMORPHIC</div>' +
        '<div class="cas-howto" data-howtopanel>' +
          '<div class="cas-howto-card">' +
            '<div class="cas-howto-t">HOW TO PLAY</div>' +
            '<ul class="cas-howto-list">' +
              '<li><b>AIM</b><span class="cas-keys"><kbd class="cas-key"><span class="cas-mouse"></span>MOVE</kbd></span><span>Track anomaloids streaming in from the void</span></li>' +
              '<li><b>FIRE</b><span class="cas-keys"><kbd class="cas-key">CLICK</kbd></span><span>Lock on and neutralize a fault</span></li>' +
              '<li><b>CHARGE</b><span class="cas-keys"><kbd class="cas-key">HOLD</kbd></span><span>A full charge detonates the horizon</span></li>' +
              '<li><b>SLOW-MO</b><span class="cas-keys"><kbd class="cas-key"><span class="cas-core"></span>CORE</kbd></span><span>Shoot a cyan core to bend time in your favor</span></li>' +
              '<li><b>THRESHOLD</b><span class="cas-keys"><span class="cas-pips">\u25c6\u25c6\u25c6</span></span><span>Three breaches and the run is over</span></li>' +
            '</ul>' +
            '<button class="ah-btn" data-howtoclose type="button">GOT IT</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(hud);
    hudEls = {
      score: hud.querySelector('[data-score]'), wave: hud.querySelector('[data-wave]'),
      combo: hud.querySelector('[data-combo]'), lives: hud.querySelector('[data-lives]'),
      high: hud.querySelector('[data-high]'), splash: hud.querySelector('[data-splash]'),
      over: hud.querySelector('[data-over]'), fscore: hud.querySelector('[data-fscore]'),
      fhigh: hud.querySelector('[data-fhigh]'), flash: hud.querySelector('.ah-flash'),
      music: hud.querySelector('[data-music]'), musicLabel: hud.querySelector('[data-musiclabel]'),
      reticle: hud.querySelector('[data-reticle]'), retLabel: hud.querySelector('[data-retlabel]'),
      radar: hud.querySelector('.ah-radar'), hint: hud.querySelector('.ah-hint'), prompt: hud.querySelector('[data-prompt]'),
      fs: hud.querySelector('[data-fs]'),
      hiscore: hud.querySelector('[data-hiscore]'), newhigh: hud.querySelector('[data-new]'),
      stWave: hud.querySelector('[data-st-wave]'), stTime: hud.querySelector('[data-st-time]'),
      stFaults: hud.querySelector('[data-st-faults]'), stAcc: hud.querySelector('[data-st-acc]'),
      stShots: hud.querySelector('[data-st-shots]'), stCombo: hud.querySelector('[data-st-combo]'),
      stBlossoms: hud.querySelector('[data-st-blossoms]'), stSlowmo: hud.querySelector('[data-st-slowmo]'),
      career: hud.querySelector('[data-career]')
    };
    hud.querySelector('[data-retry]').addEventListener('click', (e) => { e.stopPropagation(); game.active = false; game.over = false; startGame(); });
    hud.querySelector('[data-menu]').addEventListener('click', (e) => { e.stopPropagation(); exitToMenu(); });
    // keyboard activation for the SVG game-over buttons (role=button, tabindex=0)
    ['[data-retry]', '[data-menu]'].forEach((sel) => {
      const g = hud.querySelector(sel);
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar' || e.code === 'Space') {
          e.preventDefault(); e.stopPropagation();
          g.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }
      });
    });
    hud.querySelector('[data-start]').addEventListener('click', (e) => { e.stopPropagation(); startGame(); });
    hud.querySelector('[data-howto]').addEventListener('click', (e) => { e.stopPropagation(); openHowto(); });
    hud.querySelector('[data-howtoclose]').addEventListener('click', (e) => { e.stopPropagation(); closeHowto(); });
    // full-screen toggle
    const fsBtn = hud.querySelector('[data-fs]');
    if (fsBtn) {
      if (!fullscreenSupported()) {
        fsBtn.style.display = 'none';     // e.g. iPhone Safari — no element fullscreen; hide the dead button
      } else {
        fsBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleFullscreen(); });
        fsBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); }, { passive: true });
        document.addEventListener('fullscreenchange', updateFsBtn);
        document.addEventListener('webkitfullscreenchange', updateFsBtn);
        updateFsBtn();
      }
    }
    // touch devices have no Enter key — speak their language on the splash prompt
    try {
      if (window.matchMedia('(pointer: coarse)').matches) {
        const pr = hud.querySelector('.cas-prompt');
        if (pr) pr.textContent = 'TAP THE COIN TO PLAY';
        const hint = hud.querySelector('.ah-hint');
        if (hint) hint.textContent = 'TAP TO FIRE \u00b7 HOLD TO CHARGE \u00b7 ROTATE TO EXIT';
      }
    } catch (e) {}
    // mobile Death Blossom button — tap to fire it (no keyboard). stop the tap
    // from also triggering a normal shot via the window pointer handler.
    const bb = hud.querySelector('[data-blossom]');
    if (bb) {
      bb.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); if (game.blossomReady) deathBlossom(); }, { passive: false });
      bb.addEventListener('click', (e) => { e.stopPropagation(); });
    }
    hudEls.music.addEventListener('click', (e) => { e.stopPropagation(); setMusic(!C.musicOn); });
    updateMusicBtn();
  }
  function updateMusicBtn() {
    if (!hudEls || !hudEls.music) return;
    hudEls.music.classList.toggle('off', !C.musicOn);
    hudEls.musicLabel.textContent = C.musicOn ? 'MUSIC' : 'MUTED';
  }
  // full-screen toggle (cross-browser)
  function isFullscreen() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
  function fullscreenSupported() {
    const el = document.documentElement;
    return !!(el.requestFullscreen || el.webkitRequestFullscreen) && (document.fullscreenEnabled !== false);
  }
  function toggleFullscreen() {
    try {
      if (isFullscreen()) {
        (document.exitFullscreen || document.webkitExitFullscreen || function () {}).call(document);
      } else {
        const el = document.documentElement;
        (el.requestFullscreen || el.webkitRequestFullscreen || function () {}).call(el);
      }
    } catch (e) {}
  }
  function updateFsBtn() { if (hudEls && hudEls.fs) hudEls.fs.classList.toggle('on', isFullscreen()); }
  // targeting reticle follows the pointer; locks (orange) when over a craft
  let reticleSeen = false;
  function updateReticle(x, y) {
    if (!hudEls || !hudEls.reticle) return;
    const r = hudEls.reticle;
    r.style.left = x + 'px'; r.style.top = y + 'px';
    if (!reticleSeen) { reticleSeen = true; r.classList.add('seen'); }
    const a = pickAnomaly(x, y);
    r.classList.toggle('lock', !!a);
    if (a) { r.classList.toggle('slowlock', a.type === 'slow'); if (hudEls.retLabel) hudEls.retLabel.textContent = a.name; }
  }
  function showHUD(on) { if (hud) hud.classList.toggle('on', !!on); }
  function updateHUD() {
    if (!hudEls) return;
    hudEls.score.textContent = game.score;
    hudEls.wave.textContent = game.wave;
    hudEls.combo.textContent = '\u00d7' + (1 + Math.floor(game.combo / 5));
    hudEls.high.textContent = game.high;
    hudEls.lives.textContent = game.lives > 0 ? '\u25c6'.repeat(game.lives) : '\u2014';
  }
  function flashScreen(kind) {
    if (!hudEls) return;
    hudEls.flash.style.background = kind === 'breach'
      ? 'radial-gradient(circle at 50% 50%, rgba(255,60,30,0.30), transparent 60%)'
      : kind === 'bomb'
      ? 'radial-gradient(circle at 50% 45%, rgba(90,230,255,0.32), transparent 62%)'
      : 'radial-gradient(circle at 50% 50%, rgba(120,240,255,0.20), transparent 60%)';
    hudEls.flash.classList.remove('hit'); void hudEls.flash.offsetWidth; hudEls.flash.classList.add('hit');
  }
  function flashWave() {
    if (!hudEls) return;
    hudEls.splash.textContent = 'WAVE ' + game.wave;
    hudEls.splash.classList.remove('show'); void hudEls.splash.offsetWidth; hudEls.splash.classList.add('show');
  }
  function showPrompt(text) {
    if (!hudEls || !hudEls.prompt) return;
    hudEls.prompt.textContent = text;
    hudEls.prompt.classList.remove('show'); void hudEls.prompt.offsetWidth; hudEls.prompt.classList.add('show');
  }
  function showGameOver(isNew) {
    if (!hudEls) return;
    hudEls.fscore.textContent = game.score; hudEls.fhigh.textContent = game.high;
    if (hudEls.newhigh) hudEls.newhigh.style.display = isNew ? '' : 'none';
    if (hudEls.stWave) {
      hudEls.stWave.textContent = game.wave;
      hudEls.stTime.textContent = fmtTime(stats.elapsed);
      hudEls.stFaults.textContent = stats.faults;
      hudEls.stAcc.textContent = accuracy(stats.hits, stats.shots) + '%';
      hudEls.stShots.textContent = stats.shots;
      hudEls.stCombo.textContent = stats.bestCombo;
      hudEls.stBlossoms.textContent = stats.blossoms;
      hudEls.stSlowmo.textContent = stats.slowmo;
    }
    if (hudEls.career) {
      hudEls.career.textContent = 'CAREER · ' + (career.games || 0) + ' RUNS · ' +
        (career.faults || 0) + ' FAULTS · ' + accuracy(career.hits, career.shots) + '% ACC · ' +
        'BEST WAVE ' + (career.bestWave || 0);
    }
    hudEls.over.classList.add('show');
    // move focus to the primary action so keyboard users can act immediately
    try { var _r = hudEls.over.querySelector('[data-retry]'); if (_r) _r.focus(); } catch (e) {}
    startGoCountdown();
  }
  // CAPCOM-style continue countdown: 9 → 0; expiry drops back to the attract menu
  let goTimer = 0;
  function clearGoCountdown() { if (goTimer) { clearInterval(goTimer); goTimer = 0; } }
  function startGoCountdown() {
    clearGoCountdown();
    const numEl = hud && hud.querySelector('[data-continue]');
    const svg = hud && hud.querySelector('.svgo');
    if (svg) svg.classList.remove('go-expired');
    let n = 9;
    if (numEl) { numEl.textContent = n; numEl.classList.remove('low'); }
    goTimer = setInterval(function () {
      n--;
      if (numEl) { numEl.textContent = Math.max(0, n); if (n <= 3) numEl.classList.add('low'); }
      if (n <= 0) { clearGoCountdown(); if (svg) svg.classList.add('go-expired'); }   // keep the stats card up
    }, 1000);
  }
  function hideGameOver() { if (hudEls) hudEls.over.classList.remove('show'); }

  // ---- fade the whole site out/in for the game --------------------------
  // the site reveals elements via the Web Animations API (fill:forwards),
  // which override CSS opacity/filter. So we fade with the same API — a
  // later animation wins — and reverse it to restore.
  let fadeAnims = [];
  function fadeTargets() {
    return document.querySelectorAll('#site-nav, .nav, .void-haze, section, .footer, .strip, .crumb');
  }
  function fadeSite(out) {
    if (out) {
      fadeAnims.forEach((a) => { try { a.cancel(); } catch (e) {} });
      fadeAnims = [];
      fadeTargets().forEach((el) => {
        fadeAnims.push(el.animate(
          [{ opacity: 1, filter: 'blur(0px)' }, { opacity: 0, filter: 'blur(7px)' }],
          { duration: 600, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }
        ));
      });
    } else {
      // reverse the existing fade-outs back to visible, then drop them so the
      // elements revert to their natural (CSS) state
      fadeAnims.forEach((a) => {
        try { a.reverse(); a.onfinish = () => { try { a.cancel(); } catch (e) {} }; }
        catch (e) { try { a.cancel(); } catch (e2) {} }
      });
      fadeAnims = [];
    }
  }


  // ---- hand the engine its hooks ----------------------------------------
  Object.assign(G, {
    updateGame, updateAttract, updateFx, updateDebris, updateMissiles,
    busy() { return fx.length > 0 || debris.length > 0 || missiles.length > 0; },
    gameFire, updateReticle, updateMusicBtn,
    openSplash, startGame, endGame, pauseGame, resumeGame, deathBlossom,
    stats, accuracy,
    get career() { return career; },
    get anomalyCount() { return anomalies.length; }
  });
  G.ready = true;
})();

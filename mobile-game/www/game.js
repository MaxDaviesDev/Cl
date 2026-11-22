// Orbit Hop — a one-tap orbit-jumping arcade game.
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ── Persistence ───────────────────────────────────────────
  const SAVE_KEY = 'orbithop.save.v1';
  const save = Object.assign(
    { quality: 0, best: 0, coins: 0, skin: 'comet', owned: ['comet'], lastDaily: null, streak: 0, bestZone: 0, games: 0, sound: true },
    (() => { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch (e) { return {}; } })()
  );
  const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} };

  const SKINS = [
    { id: 'comet',  name: 'Comet',  cost: 0,    color: '#7df9ff' },
    { id: 'sun',    name: 'Sun',    cost: 100,  color: '#ffcc4d' },
    { id: 'mint',   name: 'Mint',   cost: 200,  color: '#5dffa8' },
    { id: 'rose',   name: 'Rose',   cost: 350,  color: '#ff5ea8' },
    { id: 'plasma', name: 'Plasma', cost: 500,  color: '#b07dff' },
    { id: 'ember',  name: 'Ember',  cost: 750,  color: '#ff6a3d' },
    { id: 'ice',    name: 'Ice',    cost: 1000, color: '#e6f6ff' },
    { id: 'void',   name: 'Void',   cost: 1500, color: '#1b1b2f', outline: '#b07dff' },
    { id: 'prism',  name: 'Prism',  cost: 2500, color: 'rainbow' },
  ];
  const skinOf = (id) => SKINS.find((s) => s.id === id) || SKINS[0];

  // ── Audio ─────────────────────────────────────────────────
  let actx = null, muted = false;
  function beep(freq, dur, type = 'sine', vol = 0.15, slide = 0) {
    if (!save.sound || muted) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const t = actx.currentTime;
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(actx.destination);
      o.start(t); o.stop(t + dur);
    } catch (e) {}
  }
  const sfx = {
    launch: () => beep(320, 0.12, 'triangle', 0.12, 280),
    land: (c) => beep(520 + c * 70, 0.14, 'sine', 0.16),
    perfect: (c) => { beep(660 + c * 60, 0.1, 'square', 0.07); setTimeout(() => beep(990 + c * 60, 0.16, 'square', 0.07), 70); },
    coin: () => { beep(1320, 0.06, 'square', 0.06); setTimeout(() => beep(1760, 0.1, 'square', 0.06), 50); },
    die: () => beep(220, 0.5, 'sawtooth', 0.14, -180),
    best: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.18, 'triangle', 0.12), i * 110)),
    click: () => beep(700, 0.05, 'sine', 0.08),
  };
  const vibrate = (ms) => { try { if (save.sound && navigator.vibrate) navigator.vibrate(ms); } catch (e) {} };

  // ── Canvas ────────────────────────────────────────────────
  const canvas = $('game');
  const ctx = canvas.getContext('2d', { alpha: false });
  let W = 0, H = 0, DPR = 1;

  // Quality levels. The game starts sharp and steps down automatically
  // only if the device can't keep up (remembered between sessions).
  //   dpr: max canvas pixel ratio, bg: backdrop buffer pixels per CSS pixel
  const QUALITY = [
    { dpr: 3,   bg: 1.5 },
    { dpr: 3,   bg: 1 },
    { dpr: 2,   bg: 0.75 },
    { dpr: 1.5, bg: 0.6 },
  ];
  let quality = clamp(save.quality | 0, 0, QUALITY.length - 1);

  function resize() {
    const q = QUALITY[quality];
    DPR = Math.min(window.devicePixelRatio || 1, q.dpr);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    Backdrop.resize(W, H, DPR, q.bg);
    spriteCache.clear();
    for (const p of planets) p.sprite = null;
  }

  // ── Sprites (pre-rendered once, so frames stay cheap and sharp) ──
  const spriteCache = new Map();
  function makeSprite(size, draw) {
    const c = document.createElement('canvas');
    c.width = c.height = Math.ceil(size * DPR);
    const g = c.getContext('2d');
    g.scale(c.width / size, c.height / size);
    draw(g, size / 2);
    return c;
  }
  function cached(key, size, draw) {
    let c = spriteCache.get(key);
    if (!c) { c = makeSprite(size, draw); spriteCache.set(key, c); }
    return c;
  }
  const glowSprite = () => cached('glow', 64, (g, c) => {
    const gr = g.createRadialGradient(c, c, 0, c, c, c);
    gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.35, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, c * 2, c * 2);
  });

  function planetSprite(p) {
    if (p.sprite) return p.sprite;
    const size = p.r * 5.4;
    p.sprite = makeSprite(size, (g, c) => {
      const r = p.r, h = p.hue;
      const rnd = (() => { let s = p.idx * 9301 + 49297; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
      // soft halo
      const halo = g.createRadialGradient(c, c, r * 0.8, c, c, c);
      halo.addColorStop(0, `hsla(${h},95%,62%,.55)`); halo.addColorStop(0.45, `hsla(${h},95%,58%,.14)`); halo.addColorStop(1, `hsla(${h},95%,55%,0)`);
      g.fillStyle = halo; g.fillRect(0, 0, size, size);
      const ring = (front) => {
        g.save();
        g.translate(c, c); g.rotate(p.ringTilt); g.scale(1, 0.32);
        g.beginPath(); g.arc(0, 0, r * 1.9, front ? 0 : Math.PI, front ? Math.PI : TAU);
        g.strokeStyle = `hsla(${h + 40},70%,78%,.75)`; g.lineWidth = r * 0.32; g.stroke();
        g.beginPath(); g.arc(0, 0, r * 1.55, front ? 0 : Math.PI, front ? Math.PI : TAU);
        g.strokeStyle = `hsla(${h + 20},60%,60%,.55)`; g.lineWidth = r * 0.16; g.stroke();
        g.restore();
      };
      if (p.ringTilt !== undefined) ring(false);
      // body
      const body = g.createRadialGradient(c - r * 0.4, c - r * 0.4, r * 0.05, c, c, r);
      body.addColorStop(0, `hsl(${h},95%,82%)`); body.addColorStop(0.55, `hsl(${(h + 15) % 360},80%,58%)`); body.addColorStop(1, `hsl(${(h + 35) % 360},70%,32%)`);
      g.fillStyle = body; g.beginPath(); g.arc(c, c, r, 0, TAU); g.fill();
      // surface detail: bands or craters
      g.save(); g.beginPath(); g.arc(c, c, r, 0, TAU); g.clip();
      if (rnd() < 0.5) {
        for (let i = 0; i < 4; i++) {
          g.fillStyle = `hsla(${h + (rnd() - 0.5) * 50},70%,${rnd() < 0.5 ? 30 : 85}%,.18)`;
          g.beginPath(); g.ellipse(c, c - r + (i + 0.5 + rnd() * 0.5) * r * 0.5, r * 1.2, r * (0.07 + rnd() * 0.09), (rnd() - 0.5) * 0.3, 0, TAU); g.fill();
        }
      } else {
        for (let i = 0; i < 5; i++) {
          const a = rnd() * TAU, d = rnd() * r * 0.7, cr = r * (0.08 + rnd() * 0.14);
          g.fillStyle = `hsla(${h + 20},60%,25%,.25)`;
          g.beginPath(); g.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, cr, 0, TAU); g.fill();
          g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1; g.stroke();
        }
      }
      // night-side shading
      const shade = g.createRadialGradient(c - r * 0.5, c - r * 0.5, r * 0.6, c - r * 0.2, c - r * 0.2, r * 1.6);
      shade.addColorStop(0, 'rgba(0,0,20,0)'); shade.addColorStop(1, 'rgba(0,0,20,.55)');
      g.fillStyle = shade; g.fillRect(c - r, c - r, r * 2, r * 2);
      g.restore();
      // crisp rim light
      g.strokeStyle = `hsla(${h},100%,88%,.55)`; g.lineWidth = 1.2;
      g.beginPath(); g.arc(c, c, r - 0.6, Math.PI * 0.95, Math.PI * 1.75); g.stroke();
      if (p.ringTilt !== undefined) ring(true);
    });
    return p.sprite;
  }

  const coinSprite = () => cached('coin', 34, (g, c) => {
    const halo = g.createRadialGradient(c, c, 6, c, c, c);
    halo.addColorStop(0, 'rgba(255,211,77,.5)'); halo.addColorStop(1, 'rgba(255,211,77,0)');
    g.fillStyle = halo; g.fillRect(0, 0, c * 2, c * 2);
    const body = g.createRadialGradient(c - 3, c - 3, 1, c, c, 9);
    body.addColorStop(0, '#fff6b8'); body.addColorStop(0.5, '#ffd34d'); body.addColorStop(1, '#c98500');
    g.fillStyle = body; g.beginPath(); g.arc(c, c, 9, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(150,90,0,.65)'; g.lineWidth = 1.2; g.beginPath(); g.arc(c, c, 6, 0, TAU); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(c - 3, c - 3.5, 1.8, 0, TAU); g.fill();
  });

  function playerSprite(color, outline) {
    return cached('p:' + color + ':' + (outline || ''), 56, (g, c) => {
      const halo = g.createRadialGradient(c, c, 4, c, c, c);
      halo.addColorStop(0, outline || color); halo.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 0.55; g.fillStyle = halo; g.fillRect(0, 0, c * 2, c * 2); g.globalAlpha = 1;
      g.fillStyle = color; g.beginPath(); g.arc(c, c, 9, 0, TAU); g.fill();
      if (outline) { g.strokeStyle = outline; g.lineWidth = 2; g.stroke(); }
      g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(c - 3, c - 3, 2.6, 0, TAU); g.fill();
    });
  }

  // ── Game state ────────────────────────────────────────────
  const FLY_SPEED = 560;
  // Spin speed ramps up with every planet you land on, then caps.
  const SPIN_BASE = 2.0;         // radians/second on the first planet
  const SPIN_MAX = 4.2;          // top speed
  const SPIN_RAMP_HOPS = 45;     // landings needed to reach top speed
  const spinSpeed = () => lerp(SPIN_BASE, SPIN_MAX, clamp(hops / SPIN_RAMP_HOPS, 0, 1));
  let state = 'menu';          // menu | play | dying | over
  let planets = [], coins = [], particles = [], floaters = [], trail = [];
  let player, camY = 0, score = 0, runCoins = 0, combo = 0, shake = 0, revived = false;
  let baseCamY = 0, zone = 0, debugAlt = null;
  let hops = 0, planetCount = 0, flyTime = 0, dyingT = 0, time = 0, firstTap = true;

  function makePlanet(y, idx) {
    const d = clamp(idx / 60, 0, 1);
    const orbitR = clamp(lerp(60, 40, d) + rand(-6, 6), 34, 70);
    const r = orbitR * rand(0.36, 0.5);
    const margin = orbitR + 12;
    let moving = null;
    let x = rand(margin, W - margin);
    if (idx > 8 && Math.random() < lerp(0.15, 0.55, d)) {
      const maxAmp = Math.max(0, (W - 2 * margin) / 2);
      const amp = Math.min(rand(30, 120), maxAmp);
      if (amp > 15) {
        x = rand(margin + amp, W - margin - amp);
        moving = { amp, freq: rand(0.45, lerp(0.8, 1.3, d)), phase: rand(0, TAU) };
      }
    }
    const spd = rand(0.92, 1.08) * (Math.random() < 0.5 ? -1 : 1);   // per-planet variation × global spin speed
    const ringTilt = Math.random() < 0.25 ? rand(-0.5, 0.5) : undefined;
    return { x, baseX: x, y, r, orbitR, spd, moving, hue: Math.floor(rand(0, 360)), idx, pulse: 0, ringTilt, sprite: null };
  }

  function addPlanet() {
    const prev = planets[planets.length - 1];
    const d = clamp(planetCount / 60, 0, 1);
    const gap = rand(lerp(170, 215, d), lerp(225, 285, d));
    const p = makePlanet(prev.y - gap, planetCount++);
    planets.push(p);
    // Coin between planets
    if (Math.random() < 0.55) {
      const t = rand(0.35, 0.65);
      coins.push({ x: lerp(prev.baseX, p.baseX, t) + rand(-40, 40), y: lerp(prev.y, p.y, t), spin: rand(0, TAU) });
    }
  }

  function resetRun() {
    planets = []; coins = []; particles = []; floaters = []; trail = [];
    score = 0; runCoins = 0; combo = 0; shake = 0; revived = false; hops = 0; planetCount = 0; firstTap = true;
    const first = makePlanet(H * 0.7, planetCount++);
    first.x = first.baseX = W / 2; first.moving = null; first.spd = 1;
    planets.push(first);
    while (planets.length < 8) addPlanet();
    player = { mode: 'orbit', planet: first, angle: -Math.PI / 2, r: first.orbitR, dir: 1, x: 0, y: 0, vx: 0, vy: 0 };
    camY = first.y - H * 0.7;
    baseCamY = camY;
    zone = 0;
    updateHud();
  }

  // ── Input ─────────────────────────────────────────────────
  function tap() {
    if (state !== 'play' || player.mode !== 'orbit') return;
    if (firstTap) { firstTap = false; $('tapHint').classList.add('hidden'); }
    const a = player.angle, s = player.dir;
    player.vx = -Math.sin(a) * s * FLY_SPEED;
    player.vy = Math.cos(a) * s * FLY_SPEED;
    player.mode = 'fly';
    flyTime = 0;
    sfx.launch();
    burst(player.x, player.y, skinColor(), 6, 120);
  }
  // Launch on RELEASE: press and hold, then let go to fly.
  let holding = false;
  const press = () => { if (state === 'play') holding = true; };
  const release = () => { if (holding) { holding = false; tap(); } };
  canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); press(); });
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', () => { holding = false; });
  const isLaunchKey = (e) => e.code === 'Space' || e.code === 'ArrowUp';
  window.addEventListener('keydown', (e) => { if (isLaunchKey(e)) { e.preventDefault(); if (!e.repeat) press(); } });
  window.addEventListener('keyup', (e) => { if (isLaunchKey(e)) { e.preventDefault(); release(); } });

  // ── Update ────────────────────────────────────────────────
  function planetX(p) { return p.moving ? p.baseX + Math.sin(time * p.moving.freq * TAU / 2 + p.moving.phase) * p.moving.amp : p.baseX; }

  function update(dt) {
    time += dt;
    for (const p of planets) { p.x = planetX(p); p.pulse = Math.max(0, p.pulse - dt * 2.5); }

    if (state === 'play') {
      if (player.mode === 'orbit') {
        const p = player.planet;
        player.angle += spinSpeed() * Math.abs(p.spd) * player.dir * dt;
        player.r = lerp(player.r, p.orbitR, 1 - Math.exp(-10 * dt));
        player.x = p.x + Math.cos(player.angle) * player.r;
        player.y = p.y + Math.sin(player.angle) * player.r;
      } else {
        flyTime += dt;
        // Sub-step so fast flights never tunnel past an orbit on a slow frame
        const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
        for (let i = 0; i < steps && player.mode === 'fly'; i++) {
          player.x += player.vx * dt / steps;
          player.y += player.vy * dt / steps;
          checkCapture();
        }
        if (player.mode === 'fly' &&
            (player.x < -30 || player.x > W + 30 || player.y > camY + H + 40 || player.y < camY - 80 || flyTime > 2.6)) {
          die();
        }
      }

      // Coins
      for (let i = coins.length - 1; i >= 0; i--) {
        const c = coins[i];
        if (Math.hypot(c.x - player.x, c.y - player.y) < 26) {
          coins.splice(i, 1);
          runCoins++;
          sfx.coin();
          burst(c.x, c.y, '#ffd34d', 10, 160);
          floaters.push({ x: c.x, y: c.y, text: '+1', color: '#ffd34d', t: 0 });
          updateHud();
        }
      }

      // Time-based trail: same length at 30, 60 or 120 fps
      trail.push({ x: player.x, y: player.y, t: time });
      while (trail.length > 2 && time - trail[0].t > 0.32) trail.shift();

      // Camera follows the current planet
      const target = (player.mode === 'orbit' ? player.planet.y : player.y) - H * 0.68;
      if (player.mode === 'orbit' || target < camY) camY = lerp(camY, target, 1 - Math.exp(-3 * dt));

      // Entering a new zone?
      const z = Backdrop.zoneIndex(altitude());
      if (z > zone) { zone = z; enterZone(z); }

      // Spawn / cull
      while (planets.length < 8 || planets[planets.length - 1].y > camY - H) addPlanet();
      planets = planets.filter((p) => p.y < camY + H + 200 || p === player.planet);
      coins = coins.filter((c) => c.y < camY + H + 100);
    } else if (state === 'dying') {
      dyingT += dt;
      if (dyingT > 0.9) showGameOver();
    }

    // Effects
    for (let i = particles.length - 1; i >= 0; i--) {
      const q = particles[i];
      const damp = Math.pow(0.96, dt * 60);
      q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= damp; q.vy *= damp;
      if (q.t > q.life) particles.splice(i, 1);
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      floaters[i].t += dt; floaters[i].y -= 40 * dt;
      if (floaters[i].t > 1) floaters.splice(i, 1);
    }
    shake = Math.max(0, shake - dt * 30);
  }

  function checkCapture() {
    const cur = player.planet;
    for (const p of planets) {
      if (p === cur || p.idx < cur.idx || p.idx > cur.idx + 3) continue;
      const rx = player.x - p.x, ry = player.y - p.y;
      const dist = Math.hypot(rx, ry);
      if (dist > p.orbitR) continue;

      // Captured!
      const cross = rx * player.vy - ry * player.vx;
      const miss = Math.abs(cross) / FLY_SPEED;          // closest-approach distance to the centre
      const perfect = miss < p.orbitR * 0.3;
      const skipped = p.idx - cur.idx;

      player.mode = 'orbit';
      player.planet = p;
      player.dir = cross >= 0 ? 1 : -1;
      player.angle = Math.atan2(ry, rx);
      player.r = dist;
      p.pulse = 1;

      let pts = skipped;
      if (perfect) {
        combo++;
        pts += combo;
        floaters.push({ x: p.x, y: p.y - p.orbitR - 10, text: combo > 1 ? `PERFECT ×${combo}` : 'PERFECT!', color: '#ffd34d', t: 0, big: true });
        sfx.perfect(Math.min(combo, 10));
        vibrate(25);
        burst(p.x, p.y, '#ffd34d', 18 + combo * 2, 240);
      } else {
        combo = 0;
        sfx.land(0);
        vibrate(10);
        burst(player.x, player.y, `hsl(${p.hue},90%,65%)`, 8, 140);
      }
      if (skipped > 1) floaters.push({ x: p.x, y: p.y + p.orbitR + 20, text: `SKIP +${skipped}`, color: '#7df9ff', t: 0 });
      score += pts;
      const tierBefore = Math.floor(clamp(hops / SPIN_RAMP_HOPS, 0, 1) * 4);
      hops += skipped;
      const tierAfter = Math.floor(clamp(hops / SPIN_RAMP_HOPS, 0, 1) * 4);
      if (tierAfter > tierBefore) {
        floaters.push({ x: W / 2, y: camY + H * 0.4, text: tierAfter >= 4 ? 'MAX SPEED!' : 'SPEED UP!', color: '#ff5ea8', t: 0, big: true });
        beep(440, 0.25, 'sawtooth', 0.08, 440);
      }
      updateHud(true);
      return;
    }
  }

  function altitude() { return debugAlt !== null ? debugAlt : baseCamY - camY; }

  function enterZone(z) {
    const firstTime = z > save.bestZone;
    const el = $('zoneBanner');
    $('zoneNum').textContent = `ZONE ${z + 1}`;
    $('zoneName').textContent = Backdrop.ZONES[z].name;
    $('zoneBonus').textContent = firstTime ? `NEW ZONE DISCOVERED · +${25 * z} coins` : '';
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    [523, 659, 784].forEach((f, i) => setTimeout(() => beep(f, 0.25, 'triangle', 0.1), i * 90));
    vibrate(30);
    if (firstTime) { save.bestZone = z; runCoins += 25 * z; persist(); updateHud(); }
  }

  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), v = rand(speed * 0.3, speed);
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: rand(0.35, 0.8), color, s: rand(1.5, 3.5) });
    }
  }

  // ── Render ────────────────────────────────────────────────
  function skinColor(t = time) {
    const s = skinOf(save.skin);
    return s.color === 'rainbow' ? `hsl(${(t * 180) % 360},100%,65%)` : s.color;
  }

  function render() {
    // Background: changes zone as you climb
    Backdrop.draw(ctx, altitude(), time);

    ctx.save();
    const sx = shake ? rand(-shake, shake) : 0, sy = shake ? rand(-shake, shake) : 0;
    ctx.translate(sx, -camY + sy);

    // Planets
    const cur = player && player.planet;
    for (const p of planets) {
      const isNext = cur && p.idx === cur.idx + 1;
      // orbit ring
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.orbitR + p.pulse * 10, 0, TAU);
      ctx.setLineDash(isNext ? [6, 6] : [3, 7]);
      ctx.lineDashOffset = -time * 20 * Math.sign(p.spd);
      ctx.strokeStyle = isNext ? `hsla(${p.hue},100%,75%,${0.55 + 0.25 * Math.sin(time * 6)})` : `hsla(${p.hue},80%,70%,.25)`;
      ctx.lineWidth = isNext ? 2 : 1.5;
      ctx.stroke();
      ctx.setLineDash([]);
      // body (cached sprite) + landing flash
      if (p.pulse > 0) {
        const gs = p.r * (3 + p.pulse * 3);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = p.pulse * 0.6;
        ctx.drawImage(glowSprite(), p.x - gs / 2, p.y - gs / 2, gs, gs);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }
      const ps = p.r * 5.4 * (1 + p.pulse * 0.15);
      ctx.drawImage(planetSprite(p), p.x - ps / 2, p.y - ps / 2, ps, ps);
      if (p.moving) {
        ctx.strokeStyle = `hsla(${p.hue},80%,70%,.15)`;
        ctx.beginPath(); ctx.moveTo(p.baseX - p.moving.amp, p.y); ctx.lineTo(p.baseX + p.moving.amp, p.y); ctx.stroke();
      }
    }

    // Coins
    for (const c of coins) {
      const sc = Math.max(Math.abs(Math.cos(time * 4 + c.spin)), 0.15);
      const cy = c.y + Math.sin(time * 3 + c.spin) * 4;
      ctx.drawImage(coinSprite(), c.x - 17 * sc, cy - 17, 34 * sc, 34);
    }

    // Aim guide while orbiting (first few planets help new players)
    if (state === 'play' && player.mode === 'orbit' && score < 3) {
      const a = player.angle, s = player.dir;
      const dx = -Math.sin(a) * s, dy = Math.cos(a) * s;
      ctx.strokeStyle = 'rgba(255,255,255,.18)';
      ctx.setLineDash([4, 8]);
      ctx.beginPath(); ctx.moveTo(player.x, player.y); ctx.lineTo(player.x + dx * 160, player.y + dy * 160); ctx.stroke();
      ctx.setLineDash([]);
    }

    // Player + trail
    if (player && state !== 'dying' && state !== 'over') {
      const col = skinColor();
      for (let i = 1; i < trail.length; i++) {
        const t = i / trail.length;
        ctx.strokeStyle = skinOf(save.skin).color === 'rainbow' ? `hsla(${(time * 180 - (trail.length - i) * 12) % 360},100%,65%,${t * 0.8})` : col;
        ctx.globalAlpha = skinOf(save.skin).color === 'rainbow' ? 1 : t * 0.7;
        ctx.lineWidth = t * 10;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(trail[i - 1].x, trail[i - 1].y); ctx.lineTo(trail[i].x, trail[i].y); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      const sk = skinOf(save.skin);
      // rainbow skin: quantise the hue so it reuses a small set of sprites
      const sprCol = sk.color === 'rainbow' ? `hsl(${Math.round(((time * 180) % 360) / 15) * 15},100%,65%)` : col;
      ctx.drawImage(playerSprite(sprCol, sk.outline), player.x - 28, player.y - 28, 56, 56);
    }

    // Particles
    for (const q of particles) {
      ctx.globalAlpha = 1 - q.t / q.life;
      ctx.fillStyle = q.color;
      ctx.beginPath(); ctx.arc(q.x, q.y, q.s, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Floating text
    ctx.textAlign = 'center';
    for (const f of floaters) {
      ctx.globalAlpha = 1 - f.t;
      ctx.fillStyle = f.color;
      ctx.font = `900 ${f.big ? 22 + (1 - f.t) * 6 : 16}px system-ui, sans-serif`;
      ctx.lineWidth = 4; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(10,8,30,.55)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // ── Loop ──────────────────────────────────────────────────
  let last = performance.now(), paused = false;
  let perfFrames = 0, perfSlow = 0;
  function frame(now) {
    const raw = (now - last) / 1000;
    const dt = Math.min(0.05, raw);
    last = now;
    if (!paused) {
      update(dt); render();
      // Auto quality: if over a third of frames miss ~45fps for a second, step down.
      if (raw < 0.25 && !document.hidden) {
        perfFrames++;
        if (raw > 1 / 45) perfSlow++;
        if (perfFrames >= 60) {
          if (perfSlow / perfFrames > 0.33 && quality < QUALITY.length - 1) {
            quality++; save.quality = quality; persist(); resize();
          }
          perfFrames = perfSlow = 0;
        }
      }
    }
    requestAnimationFrame(frame);
  }

  // ── Flow ──────────────────────────────────────────────────
  const screens = ['menu', 'over', 'shop', 'daily'];
  function show(id) {
    screens.forEach((s) => $(s).classList.toggle('hidden', s !== id));
    $('hud').classList.toggle('hidden', id !== null);
  }

  function updateHud(bump) {
    $('score').textContent = score;
    $('hudCoinCount').textContent = save.coins + runCoins;
    $('combo').textContent = combo > 1 ? `COMBO ×${combo}` : '';
    if (bump) {
      const el = $('score');
      el.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 180, easing: 'ease-out' });
    }
  }

  function startGame() {
    resetRun();
    state = 'play';
    show(null);
    $('tapHint').classList.remove('hidden');
    Ads.hideBanner();
  }

  function die() {
    state = 'dying';
    dyingT = 0;
    shake = 12;
    combo = 0;
    sfx.die();
    vibrate([40, 30, 60]);
    burst(player.x, player.y, skinColor(), 40, 320);
    $('tapHint').classList.add('hidden');
  }

  let lastRunWasBest = false;
  function showGameOver() {
    state = 'over';
    const isBest = score > save.best;
    if (isBest) { save.best = score; sfx.best(); }
    lastRunWasBest = isBest;
    save.coins += runCoins;
    save.games++;
    persist();

    $('overScore').textContent = score;
    $('overBest').textContent = save.best;
    $('overCoins').textContent = runCoins;
    $('newBest').classList.toggle('hidden', !isBest);
    $('continueBtn').classList.toggle('hidden', revived || score < 3 || !Ads.rewardedAvailable());
    $('doubleBtn').classList.toggle('hidden', runCoins < 3 || !Ads.rewardedAvailable());
    show('over');
    Ads.showBanner();
  }

  function revive() {
    revived = true;
    // Undo the coins banked at game over — the run continues.
    save.coins -= runCoins; save.games--;
    persist();
    const p = player.planet;
    player.mode = 'orbit';
    player.r = p.orbitR;
    trail = [];
    // Clear out anything weird and put the camera back
    camY = p.y - H * 0.68;
    state = 'play';
    show(null);
    $('tapHint').classList.remove('hidden');
    firstTap = true;
    Ads.hideBanner();
    updateHud();
  }

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.add('hidden'), 1800);
  }

  // ── Menu / shop / daily ───────────────────────────────────
  function refreshMenu() {
    $('menuBest').textContent = save.best;
    $('menuZone').textContent = Backdrop.ZONES[save.bestZone || 0].name;
    $('menuCoins').textContent = save.coins;
    $('soundBtn').textContent = save.sound ? '🔊' : '🔇';
    $('dailyBtn').hidden = save.lastDaily === today();
  }

  function goMenu() {
    state = 'menu';
    resetRun();
    refreshMenu();
    show('menu');
    Ads.showBanner();
  }

  function today(offset = 0) {
    const d = new Date(Date.now() + offset * 864e5);
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  }
  function dailyInfo() {
    const streak = save.lastDaily === today(-1) ? Math.min(save.streak + 1, 7) : 1;
    return { streak, amount: 25 * streak };
  }
  function openDaily() {
    const { streak, amount } = dailyInfo();
    $('streakDay').textContent = streak;
    $('dailyAmount').textContent = amount;
    $('dailyTriple').classList.toggle('hidden', !Ads.rewardedAvailable());
    show('daily');
  }
  function claimDaily(mult) {
    const { streak, amount } = dailyInfo();
    save.streak = streak;
    save.lastDaily = today();
    save.coins += amount * mult;
    persist();
    sfx.coin();
    toast(`+${amount * mult} coins!`);
    goMenu();
  }

  function renderShop() {
    $('shopCoins').textContent = save.coins;
    const grid = $('skinGrid');
    grid.innerHTML = '';
    for (const s of SKINS) {
      const owned = save.owned.includes(s.id);
      const b = document.createElement('button');
      b.className = 'skin' + (save.skin === s.id ? ' equipped' : '') + (owned ? '' : ' locked');
      const bg = s.color === 'rainbow'
        ? 'conic-gradient(red,orange,yellow,lime,cyan,blue,magenta,red)'
        : s.color;
      b.innerHTML = `<span class="ball" style="background:${bg};box-shadow:0 0 14px ${s.outline || (s.color === 'rainbow' ? '#fff' : s.color)};${s.outline ? 'border:2px solid ' + s.outline : ''}"></span>
        <span>${s.name}</span>
        ${owned ? `<span>${save.skin === s.id ? 'EQUIPPED' : 'Tap to use'}</span>` : `<span class="price"><span class="coin-ic"></span>${s.cost}</span>`}`;
      b.onclick = () => {
        if (owned) { save.skin = s.id; sfx.click(); }
        else if (save.coins >= s.cost) { save.coins -= s.cost; save.owned.push(s.id); save.skin = s.id; sfx.best(); toast(`Unlocked ${s.name}!`); }
        else { toast(`Need ${s.cost - save.coins} more coins`); return; }
        persist(); renderShop();
      };
      grid.appendChild(b);
    }
    $('freeCoinsBtn').classList.toggle('hidden', !Ads.rewardedAvailable());
  }

  async function rewarded(name, onReward) {
    sfx.click();
    const ok = await Ads.showRewarded(name);
    if (ok) onReward(); else toast('Ad not available — try again soon');
  }

  // Buttons
  const on = (id, f) => $(id).addEventListener('click', (e) => { e.stopPropagation(); f(); });
  on('playBtn', () => { sfx.click(); startGame(); });
  on('retryBtn', async () => { sfx.click(); await Ads.gameOverBreak(); startGame(); });
  on('homeBtn', () => { sfx.click(); goMenu(); });
  on('continueBtn', () => rewarded('continue', revive));
  on('doubleBtn', () => rewarded('double-coins', () => {
    save.coins += runCoins; persist();
    $('overCoins').textContent = runCoins * 2;
    $('doubleBtn').classList.add('hidden');
    sfx.coin(); toast(`+${runCoins} bonus coins!`);
  }));
  on('shopBtn', () => { sfx.click(); renderShop(); show('shop'); });
  on('shopBack', () => { sfx.click(); goMenu(); });
  on('freeCoinsBtn', () => rewarded('free-coins', () => { save.coins += 40; persist(); renderShop(); sfx.coin(); toast('+40 coins!'); }));
  on('dailyBtn', () => { sfx.click(); openDaily(); });
  on('dailyClaim', () => claimDaily(1));
  on('dailyTriple', () => rewarded('daily-x3', () => claimDaily(3)));
  on('soundBtn', () => { save.sound = !save.sound; persist(); refreshMenu(); sfx.click(); });

  // Pause the game & audio while an ad is on screen or the app is backgrounded
  Ads.on('pause', () => { paused = true; muted = true; });
  Ads.on('resume', () => { paused = false; muted = false; last = performance.now(); });
  document.addEventListener('visibilitychange', () => { last = performance.now(); });

  // ── Boot ──────────────────────────────────────────────────
  window.addEventListener('resize', resize);
  resize();
  goMenu();
  requestAnimationFrame(frame);
  Ads.init().then(() => { if (state === 'menu') { Ads.hideBanner(); Ads.showBanner(); refreshMenu(); } });

  // Debug hook for automated tests
  window.__orbit = { get state() { return state; }, get score() { return score; }, get player() { return player; }, get planets() { return planets; }, tap, set alt(v) { debugAlt = v; } };
})();

/* ============================================================
   УБЕГИ ОТ ДАВИДА — game loop, player, AI, UI
   ============================================================ */
(function () {
  'use strict';

  /* ---------------- helpers ---------------- */

  const $ = function (id) { return document.getElementById(id); };
  const clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  const fmt = function (s) {
    s = Math.max(0, Math.floor(s));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  };
  const CELL_METERS = 2.4;

  /* ---------------- config ---------------- */

  const DIFF = {
    easy: { speed: 1.70, chase: 2.35, patrol: 0.85, grace: 22, drain: 11, regen: 17, fuses: 5, label: 'ЛЕГКО' },
    normal: { speed: 2.00, chase: 2.72, patrol: 1.00, grace: 14, drain: 15, regen: 13, fuses: 6, label: 'НОРМА' },
    nightmare: { speed: 2.35, chase: 3.05, patrol: 1.20, grace: 8, drain: 19, regen: 10, fuses: 7, label: 'КОШМАР' }
  };

  const WALK_SPEED = 1.95;
  const RUN_SPEED = 3.45;
  const PLAYER_RADIUS = 0.26;

  // Родион гонится первым, пока не собрано столько предохранителей,
  // потом его сменяет Давид
  const SWITCH_FUSES = 3;

  /* ---------------- dom ---------------- */

  const canvas = $('view');
  const renderer = new Renderer(canvas);

  const el = {
    hud: $('hud'),
    touch: $('touch'),
    fuseCount: $('fuseCount'),
    fuseTotal: $('fuseTotal'),
    timer: $('timer'),
    staminaBar: $('staminaBar'),
    objective: $('objective'),
    toast: $('toast'),
    compass: $('compass'),
    compassArrow: $('compassArrow'),
    fuseCompass: $('fuseCompass'),
    fuseArrow: $('fuseArrow'),
    dangerFX: $('dangerFX'),
    flashFX: $('flashFX'),
    grain: $('grain'),
    powerNote: $('powerNote'),
    deathFace: $('deathFace'),
    deathTitle: $('deathTitle'),
    deathStats: $('deathStats'),
    winStats: $('winStats'),
    winBest: $('winBest'),
    bestTime: $('bestTime'),
    menu: $('menu'),
    pause: $('pause'),
    dead: $('dead'),
    win: $('win')
  };

  /* ---------------- state ---------------- */

  const game = {
    state: 'menu',
    difficulty: 'normal',
    level: null,
    player: null,
    david: null,
    chaser: 'rodyon',
    fuses: [],
    collected: 0,
    exit: null,
    power: false,
    grace: 0,
    time: 0,
    distance: 0,
    flicker: 1,
    flickerTarget: 1,
    flickerT: 0,
    shake: 0,
    keys: {},
    touch: { active: false, x: 0, y: 0, sprint: false, mode: false },
    dyingT: 0,
    dyingWobble: 0,
    exitHintT: 0,
    huntWarnT: 0,
    demo: null,
    lastPhrase: 0,
    steps: 0,
    dragLook: false,
    everLocked: false,
    lookHintShown: false
  };

  /* ---------------- demo (menu background) ---------------- */

  function buildDemo() {
    const sprites = [];
    for (let phase = 0; phase < 2; phase++) {
      let level = null, idx = 0;
      for (let t = 0; t < 12; t++) {
        level = Maze.generate(19, 19, (Math.random() * 1e9) | 0);
        const open = Maze.openCells(level);
        if (!open.length) continue;
        // prefer a spot where you can look down a long hallway
        let best = -1, bestLen = -1;
        for (let i = 0; i < open.length; i += 3) {
          const x = open[i] % level.w, y = (open[i] / level.w) | 0;
          for (let k = 0; k < 4; k++) {
            const dx = [1, -1, 0, 0][k], dy = [0, 0, 1, -1][k];
            let len = 0;
            while (len < 9 && level.map[(y + dy * len) * level.w + (x + dx * len)] === 0) len++;
            if (len > bestLen) { bestLen = len; best = open[i]; }
          }
          if (bestLen >= 8) break;
        }
        if (best >= 0) { idx = best; break; }
        idx = open[(Math.random() * open.length) | 0];
      }
      // look straight down the longest hallway
      let look = Math.random() * Math.PI * 2;
      const bx = idx % level.w, by = (idx / level.w) | 0;
      let bestLen = 0;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        let len = 0;
        while (len < 10) {
          const cx = Math.floor(bx + 0.5 + Math.cos(a) * len);
          const cy = Math.floor(by + 0.5 + Math.sin(a) * len);
          if (cx < 0 || cy < 0 || cx >= level.w || cy >= level.h) break;
          if (level.map[cy * level.w + cx] !== 0) break;
          len += 0.5;
        }
        if (len > bestLen) { bestLen = len; look = a; }
      }

      sprites.push({
        level: level,
        px: bx + 0.5,
        py: by + 0.5,
        angle: look,
        phase: phase,
        // the figure waiting at the far end of the hallway
        figure: { x: bx + 0.5 + Math.cos(look) * (bestLen * 0.62), y: by + 0.5 + Math.sin(look) * (bestLen * 0.62) }
      });
    }
    game.demo = sprites;
    game.demoAlpha = 0;
    game.demoIndex = 0;
  }

  function updateDemo(dt) {
    if (!game.demo) return;
    const cur = game.demo[game.demoIndex];
    if (!cur) return;
    game.demoAlpha += dt;
    if (game.demoAlpha > 9) {
      game.demoAlpha = 0;
      game.demoIndex = (game.demoIndex + 1) % game.demo.length;
    }
    cur.angle += dt * 0.075;
  }

  /* ---------------- level setup ---------------- */

  function newLevel() {
    for (let attempt = 0; attempt < 8; attempt++) {
      const level = Maze.generate(31, 31, (Math.random() * 1e9) | 0);
      const open = Maze.openCells(level);
      if (open.length < 200) continue;

      const startIdx = open[(Math.random() * open.length) | 0];
      const sx = startIdx % level.w;
      const sy = (startIdx / level.w) | 0;
      const dist = Maze.bfs(level, sx, sy);

      let exitIdx = -1, far = 0;
      for (let i = 0; i < dist.length; i++) {
        if (dist[i] > far) { far = dist[i]; exitIdx = i; }
      }
      if (exitIdx < 0 || far < 14) continue;

      const cfg = DIFF[game.difficulty];
      const need = cfg.fuses;

      // fuse candidates, spaced out
      const candidates = [];
      for (let i = 0; i < dist.length; i++) {
        if (dist[i] >= 7 && i !== exitIdx) candidates.push(i);
      }
      // shuffle
      for (let i = candidates.length - 1; i > 0; i--) {
        const j = (Math.random() * (i + 1)) | 0;
        const t = candidates[i]; candidates[i] = candidates[j]; candidates[j] = t;
      }

      const chosen = [];
      const spacing = 4;
      for (let i = 0; i < candidates.length && chosen.length < need; i++) {
        const idx = candidates[i];
        const x = idx % level.w, y = (idx / level.w) | 0;
        let ok = true;
        for (let k = 0; k < chosen.length; k++) {
          const cx = chosen[k] % level.w, cy = (chosen[k] / level.w) | 0;
          if (Math.abs(cx - x) < spacing && Math.abs(cy - y) < spacing) { ok = false; break; }
        }
        if (ok) chosen.push(idx);
      }
      if (chosen.length < need) continue;

      // David starts far enough away to give a moment of hope
      const davidPool = [];
      for (let i = 0; i < dist.length; i++) {
        if (dist[i] >= 9 && i !== exitIdx) davidPool.push(i);
      }
      const dIdx = davidPool.length
        ? davidPool[(Math.random() * davidPool.length) | 0]
        : exitIdx;

      return {
        level: level,
        start: { x: sx + 0.5, y: sy + 0.5 },
        exit: { x: (exitIdx % level.w) + 0.5, y: ((exitIdx / level.w) | 0) + 0.5 },
        fuses: chosen.map(function (i) {
          return { x: (i % level.w) + 0.5, y: ((i / level.w) | 0) + 0.5, taken: false };
        }),
        davidSpawn: { x: (dIdx % level.w) + 0.5, y: ((dIdx / level.w) | 0) + 0.5 }
      };
    }
    return null;
  }

  function lockPointer() {
    if (game.touch.mode) return;
    try {
      const p = canvas.requestPointerLock && canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') {
        p.catch(function () { showLookHint(); });
      }
    } catch (e) {
      // pointer lock is a nicety: holding the mouse button still looks around
      showLookHint();
    }
  }

  function showLookHint() {
    if (game.lookHintShown) return;
    game.lookHintShown = true;
    setTimeout(function () {
      if (game.state === 'play') toast('ЗАЖМИ МЫШЬ И ВЕДИ, ЧТОБЫ ОСМОТРЕТЬСЯ', 3200);
    }, 2500);
  }

  function startRun() {
    const setup = newLevel();
    if (!setup) { setTimeout(startRun, 30); return; }

    // face the most open direction
    const lvl = setup.level;
    let bestDir = 0, bestLen = -1;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      let len = 0;
      for (let r = 0.4; r < 4; r += 0.25) {
        const cx = Math.floor(setup.start.x + Math.cos(a) * r);
        const cy = Math.floor(setup.start.y + Math.sin(a) * r);
        if (cx < 0 || cy < 0 || cx >= lvl.w || cy >= lvl.h) break;
        if (lvl.map[cy * lvl.w + cx] !== 0) break;
        len = r;
      }
      if (len > bestLen) { bestLen = len; bestDir = a; }
    }

    game.level = setup.level;
    game.player = {
      x: setup.start.x, y: setup.start.y,
      angle: bestDir,
      pitch: 0, pitchTarget: 0,
      vx: 0, vy: 0,
      stamina: 100, tired: false,
      bobT: 0, bob: 0,
      stepAccum: 0,
      regenDelay: 0
    };
    game.david = {
      x: setup.davidSpawn.x, y: setup.davidSpawn.y,
      targetX: setup.davidSpawn.x, targetY: setup.davidSpawn.y,
      anim: 0, speed: 0, dist: 99, los: false, hunting: false,
      pathTimer: 0, losTimer: 0, field: null,
      lastX: Math.floor(setup.davidSpawn.x), lastY: Math.floor(setup.davidSpawn.y),
      alertT: 0, patrol: null, patrolT: -99, powerTrack: 0
    };
    game.openList = Maze.openCells(setup.level);
    game.fuses = setup.fuses;
    game.exit = setup.exit;
    game.collected = 0;
    game.chaser = 'rodyon';
    game.chaserSwapped = false;
    game.power = false;
    game.grace = DIFF[game.difficulty].grace;
    game.time = 0;
    game.distance = 0;
    game.shake = 0;
    game.flicker = 1;
    game.steps = 0;
    game.exitHintT = 0;
    game.huntWarnT = 0;
    game.lastPhrase = 0;
    game.whisperT = 0;
    game.dyingT = 0;

    el.fuseTotal.textContent = String(game.fuses.length);
    el.fuseCount.textContent = '0';
    el.objective.textContent = 'НАЙДИ ПРЕДОХРАНИТЕЛИ';
    el.compass.classList.add('hidden');
    el.fuseCompass.classList.add('hidden');
    el.powerNote.classList.add('hidden');
    el.staminaBar.classList.remove('low');
    el.staminaBar.style.width = '100%';
    el.dangerFX.style.opacity = '0';
    el.timer.textContent = '00:00';

    game.state = 'play';
    hideScreens();
    showHud();
    toast('НАЙДИ ' + game.fuses.length + ' ПРЕДОХРАНИТЕЛЕЙ', 2600);
  }

  /* ---------------- screens ---------------- */

  function hideScreens() {
    el.menu.classList.add('hidden');
    el.pause.classList.add('hidden');
    el.dead.classList.add('hidden');
    el.win.classList.add('hidden');
  }

  function showHud() {
    el.hud.classList.remove('hidden');
    if (game.touch.mode) el.touch.classList.remove('hidden');
  }

  function hideHud() {
    el.hud.classList.add('hidden');
    el.touch.classList.add('hidden');
  }

  function pauseGame() {
    if (game.state !== 'play') return;
    game.state = 'pause';
    el.pause.classList.remove('hidden');
    if (document.pointerLockElement) document.exitPointerLock();
  }

  function resumeGame() {
    if (game.state !== 'pause') return;
    game.state = 'play';
    el.pause.classList.add('hidden');
    lastT = performance.now();
  }

  function toMenu() {
    game.state = 'menu';
    hideHud();
    buildDemo();
    el.dead.classList.add('hidden');
    el.win.classList.add('hidden');
    el.pause.classList.add('hidden');
    el.menu.classList.remove('hidden');
    if (document.pointerLockElement) document.exitPointerLock();
    refreshBest();
  }

  /* ---------------- player ---------------- */

  function isSolid(x, y) {
    const lvl = game.level;
    const cx = Math.floor(x), cy = Math.floor(y);
    if (cx < 0 || cy < 0 || cx >= lvl.w || cy >= lvl.h) return true;
    return lvl.map[cy * lvl.w + cx] !== 0;
  }

  function canStand(x, y) {
    const r = PLAYER_RADIUS;
    return !isSolid(x - r, y - r) && !isSolid(x + r, y - r) &&
           !isSolid(x - r, y + r) && !isSolid(x + r, y + r);
  }

  function updatePlayer(dt) {
    const p = game.player;
    const cfg = DIFF[game.difficulty];
    const k = game.keys;
    const t = game.touch;

    let fwd = 0, str = 0;
    if (k.KeyW || k.ArrowUp) fwd += 1;
    if (k.KeyS || k.ArrowDown) fwd -= 1;
    if (k.KeyD || k.ArrowRight) str += 1;
    if (k.KeyA || k.ArrowLeft) str -= 1;
    if (t.active) { fwd += t.y; str += t.x; }
    fwd = clamp(fwd, -1, 1);
    str = clamp(str, -1, 1);

    let len = Math.hypot(fwd, str);
    if (len > 1) { fwd /= len; str /= len; len = 1; }
    const moving = len > 0.08;

    const wantSprint = (k.ShiftLeft || k.ShiftRight || t.sprint) && !p.tired;
    const sprinting = moving && wantSprint && p.stamina > 1;
    const speed = sprinting ? RUN_SPEED : WALK_SPEED;

    const cos = Math.cos(p.angle), sin = Math.sin(p.angle);
    const tvx = (cos * fwd - sin * str) * speed;
    const tvy = (sin * fwd + cos * str) * speed;

    const accel = Math.min(1, dt * (moving ? 13 : 9));
    p.vx += (tvx - p.vx) * accel;
    p.vy += (tvy - p.vy) * accel;

    let dx = p.vx * dt;
    let dy = p.vy * dt;

    const nx = p.x + dx;
    if (canStand(nx, p.y)) p.x = nx;
    else { p.vx *= 0.15; dx = 0; }

    const ny = p.y + dy;
    if (canStand(p.x, ny)) p.y = ny;
    else { p.vy *= 0.15; dy = 0; }

    const moved = Math.hypot(dx, dy);
    if (moved > 0.0001) game.distance += moved * CELL_METERS;

    // stamina
    if (sprinting) {
      p.stamina -= cfg.drain * dt;
      p.regenDelay = 0.55;
      if (p.stamina <= 0) { p.stamina = 0; p.tired = true; }
    } else {
      p.regenDelay = Math.max(0, p.regenDelay - dt);
      if (p.regenDelay <= 0) p.stamina = Math.min(100, p.stamina + cfg.regen * dt);
      if (p.tired && p.stamina > 32) p.tired = false;
    }

    // head bob + footsteps
    if (moved > 0.001) {
      p.bobT += dt * (sprinting ? 11.5 : 7.0);
      p.stepAccum += moved;
      const stepLen = sprinting ? 0.95 : 1.35;
      if (p.stepAccum >= stepLen) {
        p.stepAccum = 0;
        Sound.step(sprinting);
        game.steps++;
      }
    }
    p.bob = Math.sin(p.bobT) * (sprinting ? 1.9 : 1.1);

    // head pitch smoothing
    p.pitch += (p.pitchTarget - p.pitch) * Math.min(1, dt * 14);
  }

  /* ---------------- David ---------------- */

  function isOpenCell(lvl, x, y) {
    if (x < 0 || y < 0 || x >= lvl.w || y >= lvl.h) return false;
    return lvl.map[y * lvl.w + x] === 0;
  }

  /* David hunts by sight and sound:
     he only knows where you are while he can see you or hear you running. */

  function hearNoise(x, y, urgency) {
    const d = game.david;
    if (!d) return;
    d.lastX = x; d.lastY = y;
    d.alertT = 9;
    if (urgency) d.goalT = 0;
  }

  function planDavid() {
    const d = game.david;
    const lvl = game.level;
    const cx = Math.floor(d.x), cy = Math.floor(d.y);
    if (!isOpenCell(lvl, cx, cy)) return;

    // choose the cell he is walking towards
    let goalX, goalY;
    if (d.los) {
      goalX = Math.floor(game.player.x);
      goalY = Math.floor(game.player.y);
      d.lastX = goalX; d.lastY = goalY;
    } else if (d.alertT > 0) {
      goalX = d.lastX; goalY = d.lastY;
    } else {
      // patrol: pick a distant open cell now and then
      const now = game.time;
      if (!d.patrol || now - d.patrolT > 14 || (d.patrolX === goalX && d.patrolY === goalY)) {
        const open = game.openList;
        for (let tries = 0; tries < 40; tries++) {
          const idx = open[(Math.random() * open.length) | 0];
          const gx = idx % lvl.w, gy = (idx / lvl.w) | 0;
          if (Math.abs(gx - cx) + Math.abs(gy - cy) > 9) {
            d.patrol = { x: gx, y: gy };
            break;
          }
        }
        d.patrolT = now;
      }
      goalX = d.patrol ? d.patrol.x : cx;
      goalY = d.patrol ? d.patrol.y : cy;
    }

    if (!isOpenCell(lvl, goalX, goalY)) { goalX = cx; goalY = cy; }

    const field = Maze.bfs(lvl, goalX, goalY);
    d.field = field;

    let bestDist = field[cy * lvl.w + cx];
    if (bestDist < 0) bestDist = 1e9;
    let bx = d.targetX, by = d.targetY;
    const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];

    for (let i = 0; i < 4; i++) {
      const x = cx + nb[i][0], y = cy + nb[i][1];
      if (!isOpenCell(lvl, x, y)) continue;
      const v = field[y * lvl.w + x];
      if (v >= 0 && v < bestDist) {
        bestDist = v;
        bx = x + 0.5; by = y + 0.5;
      }
    }

    // once the goal is the player's own cell, walk straight at them
    if (d.los && Math.abs(game.player.x - d.x) < 4 && Math.abs(game.player.y - d.y) < 4) {
      bx = game.player.x; by = game.player.y;
    }

    d.targetX = bx;
    d.targetY = by;
  }

  function updateDavid(dt) {
    const d = game.david;
    const p = game.player;
    const cfg = DIFF[game.difficulty];

    game.grace = Math.max(0, game.grace - dt);

    const dx = p.x - d.x, dy = p.y - d.y;
    const dist = Math.hypot(dx, dy);
    d.dist = dist;

    d.losTimer -= dt;
    if (d.losTimer <= 0) {
      d.losTimer = 0.16;
      d.los = game.grace <= 0 && Maze.lineOfSight(game.level, d.x, d.y, p.x, p.y);
    }

    const playerSpeed = Math.hypot(p.vx, p.vy);

    // hearing: sprinting is loud, walking is quiet, standing still is silent
    if (game.grace <= 0 && playerSpeed > 2.8 && dist < 9) {
      hearNoise(p.x, p.y, false);
    }
    // he can smell you when you are almost on top of him
    if (game.grace <= 0 && dist < 2.4) {
      hearNoise(p.x, p.y, false);
    }
    // once the power is on, the lights give you away — he always has a rough idea
    if (game.power && game.grace <= 0) {
      if (!d.powerTrack || game.time - d.powerTrack > 4) {
        d.powerTrack = game.time;
        let gx = Math.floor(p.x), gy = Math.floor(p.y);
        if (Math.random() < 0.3) {
          gx += Math.random() < 0.5 ? 1 : -1;
          if (!isOpenCell(game.level, gx, gy)) { gx = Math.floor(p.x); gy = Math.floor(p.y); }
        }
        d.lastX = gx; d.lastY = gy;
        d.alertT = Math.max(d.alertT, 7);
      }
    }

    if (d.alertT > 0) d.alertT -= dt;

    let speed;
    // Родион мельче и осторожнее, Давид после него уже не сдерживается
    const phase = game.chaser === 'rodyon' ? 0.93 : 1;
    if (game.grace > 0) {
      speed = 0.95 * phase;
      d.los = false;
    } else if (d.los) {
      speed = cfg.chase * phase;
      if (dist < 3.5) speed += 0.22;
    } else if (d.alertT > 0) {
      speed = (game.power ? cfg.speed * 1.12 : cfg.speed) * phase;
    } else {
      speed = cfg.patrol * phase;
    }
    d.hunting = d.los;
    d.speed = speed;

    d.pathTimer -= dt;
    if (d.pathTimer <= 0) {
      d.pathTimer = 0.22;
      planDavid();
    }

    let tx = d.targetX, ty = d.targetY;
    let ddx = tx - d.x, ddy = ty - d.y;
    let dl = Math.hypot(ddx, ddy);
    if (dl < 0.06) {
      d.x = tx; d.y = ty;
      planDavid();
      tx = d.targetX; ty = d.targetY;
      ddx = tx - d.x; ddy = ty - d.y;
      dl = Math.hypot(ddx, ddy) || 1;
    }
    const step = Math.min(speed * dt, dl);
    if (dl > 0) {
      d.x += (ddx / dl) * step;
      d.y += (ddy / dl) * step;
    }
    d.anim += dt * (speed > 0.4 ? 5.6 : 1.0);

    // warning when he is close and sees you
    if (d.los && dist < 9 && game.huntWarnT <= 0) {
      game.huntWarnT = 16;
      toast((game.chaser === 'rodyon' ? 'РОДИОН' : 'ДАВИД') + ' ВИДИТ ТЕБЯ', 1700);
      Sound.sting();
      scarePulse(0.6);
    }
    game.huntWarnT = Math.max(0, game.huntWarnT - dt);

    // he grabs you before you ever touch him
    if (game.grace <= 0 && dist < 0.78) die();
  }

  /* ---------------- items & exit ---------------- */

  // всё для текущего преследователя: кадры, портрет, размеры
  function chaserSet() {
    return Tex.chaser(game.chaser);
  }

  // Родион доводит до третьего предохранителя и пропадает — дальше идёт Давид
  function switchToDavid() {
    if (game.chaserSwapped) return;
    game.chaserSwapped = true;
    game.chaser = 'david';

    // Давид входит в лабиринт заново: подальше от игрока, чтобы появление
    // читалось как смена охотника, а не как телепорт
    const d = game.david;
    const lvl = game.level;
    const px = Math.floor(game.player.x), py = Math.floor(game.player.y);
    const field = Maze.bfs(lvl, px, py);
    const pool = [];
    let best = -1;
    for (let i = 0; i < field.length; i++) {
      if (lvl.map[i] !== 0) continue;
      const fd = field[i];
      if (fd < 0) continue;
      if (fd > best) best = fd;
      if (fd >= 10) pool.push(i);
    }
    // если лабиринт слишком тесный, берём самую дальнюю клетку
    if (!pool.length && best >= 0) {
      for (let i = 0; i < field.length; i++) {
        if (field[i] === best) { pool.push(i); }
      }
    }
    if (pool.length) {
      const idx = pool[(Math.random() * pool.length) | 0];
      d.x = (idx % lvl.w) + 0.5;
      d.y = ((idx / lvl.w) | 0) + 0.5;
    }
    d.targetX = d.x; d.targetY = d.y;
    d.los = false; d.alertT = 0; d.pathTimer = 0; d.patrol = null;
    d.lastX = Math.floor(d.x); d.lastY = Math.floor(d.y);
    d.field = null;
    game.grace = Math.max(game.grace, 1.2);

    Sound.screech();
    flashScreen('rgba(190,20,10,0.5)');
    scarePulse(0.8);
    toast('РОДИОН ИСЧЕЗ СОВСЕМ', 2000);
    setTimeout(function () {
      if (game.state === 'play') toast('ТЕПЕРЬ ЗА ТОБОЙ ДАВИД', 2600);
    }, 2100);
  }

  function updateItems(dt) {
    const p = game.player;
    let picked = 0;
    for (let i = 0; i < game.fuses.length; i++) {
      const f = game.fuses[i];
      if (f.taken) continue;
      if (Math.hypot(f.x - p.x, f.y - p.y) < 0.55) {
        f.taken = true;
        game.collected++;
        picked++;
        Sound.pickup();
        hearNoise(p.x, p.y, true);   // the click echoes through the halls
        el.fuseCount.textContent = String(game.collected);
        pulseHudEl(el.fuseCount);
        if (game.collected >= game.fuses.length) {
          turnPowerOn();
        } else {
          toast('ПРЕДОХРАНИТЕЛЬ ' + game.collected + ' / ' + game.fuses.length, 1500);
        }
        if (game.collected >= SWITCH_FUSES) switchToDavid();
      }
    }
    if (picked && game.collected === 1) {
      toast('ОДИН ЕСТЬ. НЕ ОСТАНАВЛИВАЙСЯ.', 2200);
    }

    // exit
    game.exitHintT = Math.max(0, game.exitHintT - dt);
    const ex = game.exit;
    const dExit = Math.hypot(ex.x - p.x, ex.y - p.y);
    if (dExit < 0.85) {
      if (game.collected >= game.fuses.length) {
        winGame();
      } else if (game.exitHintT <= 0) {
        game.exitHintT = 3.5;
        toast('ВЫХОД ЗАКРЫТ. НУЖНЫ ВСЕ ПРЕДОХРАНИТЕЛИ', 2200);
      }
    }

    // compass
    if (game.power) {
      el.compass.classList.remove('hidden');
      const ang = Math.atan2(ex.y - p.y, ex.x - p.x) - p.angle;
      el.compassArrow.style.transform = 'rotate(' + (ang * 180 / Math.PI) + 'deg)';
    } else {
      el.compass.classList.add('hidden');

      // you sense a fuse when you are close to it
      let near = null, nd = 1e9;
      for (let i = 0; i < game.fuses.length; i++) {
        const f = game.fuses[i];
        if (f.taken) continue;
        const dd = Math.hypot(f.x - p.x, f.y - p.y);
        if (dd < nd) { nd = dd; near = f; }
      }
      if (near && nd < 9.5) {
        el.fuseCompass.classList.remove('hidden');
        const ang = Math.atan2(near.y - p.y, near.x - p.x) - p.angle;
        el.fuseArrow.style.transform = 'rotate(' + (ang * 180 / Math.PI) + 'deg)';
        el.fuseCompass.style.opacity = (0.35 + 0.6 * (1 - nd / 9.5)).toFixed(2);
      } else {
        el.fuseCompass.classList.add('hidden');
      }
    }
  }

  function turnPowerOn() {
    game.power = true;
    game.flickerTarget = 1;
    Sound.powerOn();
    el.objective.textContent = 'ДОБЕРИСЬ ДО ВЫХОДА';
    el.powerNote.classList.remove('hidden');
    el.powerNote.style.animation = 'none';
    void el.powerNote.offsetWidth;
    el.powerNote.style.animation = '';
    setTimeout(function () { el.powerNote.classList.add('hidden'); }, 3800);
    toast('ПИТАНИЕ ВОССТАНОВЛЕНО', 2400);
    flashScreen('rgba(180,255,190,0.55)');
  }

  /* ---------------- death / win ---------------- */

  function die() {
    if (game.state !== 'play') return;
    game.state = 'dying';
    game.dyingT = 1.15;
    game.dyingWobble = 0;
    game.shake = 1;
    Sound.screech();
    flashScreen('rgba(255,40,20,0.75)');
    el.dangerFX.style.opacity = '1';
    if (document.pointerLockElement) document.exitPointerLock();
  }

  function finishDeath() {
    game.state = 'dead';
    hideHud();
    if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) {} }
    const ch = chaserSet();
    if (ch.portraitURL) el.deathFace.style.backgroundImage = 'url(' + ch.portraitURL + ')';
    el.deathTitle.textContent = (game.chaser === 'rodyon' ? 'РОДИОН' : 'ДАВИД') + ' НАШЁЛ ТЕБЯ';
    el.deathStats.textContent = 'Пройдено ' + Math.round(game.distance) + ' м · Предохранителей ' +
      game.collected + '/' + game.fuses.length;
    el.dead.classList.remove('hidden');
    el.dangerFX.style.opacity = '0';
  }

  function winGame() {
    if (game.state !== 'play') return;
    game.state = 'win';
    Sound.win();
    flashScreen('rgba(210,255,220,0.6)');
    hideHud();
    if (document.pointerLockElement) document.exitPointerLock();

    el.winStats.textContent = 'Время ' + fmt(game.time) + ' · Пройдено ' + Math.round(game.distance) + ' м';
    const key = 'david_best_' + game.difficulty;
    let best = 0;
    try { best = parseFloat(localStorage.getItem(key) || '0') || 0; } catch (e) { best = 0; }
    if (!best || game.time < best) {
      best = game.time;
      try { localStorage.setItem(key, String(best)); } catch (e) {}
      el.winBest.textContent = 'НОВЫЙ РЕКОРД: ' + fmt(best);
    } else {
      el.winBest.textContent = 'ЛУЧШЕЕ ВРЕМЯ: ' + fmt(best);
    }
    el.win.classList.remove('hidden');
    refreshBest();
  }

  function refreshBest() {
    let best = 0;
    try { best = parseFloat(localStorage.getItem('david_best_' + game.difficulty) || '0') || 0; } catch (e) { best = 0; }
    el.bestTime.textContent = best ? ('ЛУЧШЕЕ ВРЕМЯ (' + DIFF[game.difficulty].label + '): ' + fmt(best)) : '';
  }

  /* ---------------- effects ---------------- */

  function toast(text, ms) {
    el.toast.textContent = text;
    el.toast.classList.add('show');
    if (toast._t) clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.toast.classList.remove('show'); }, ms || 1800);
  }

  function pulseHudEl(node) {
    node.style.transition = 'none';
    node.style.transform = 'scale(1.35)';
    node.style.filter = 'brightness(1.8)';
    requestAnimationFrame(function () {
      node.style.transition = 'transform 0.35s ease, filter 0.35s ease';
      node.style.transform = 'scale(1)';
      node.style.filter = '';
    });
  }

  function flashScreen(color) {
    el.flashFX.style.background = color;
    el.flashFX.style.transition = 'none';
    el.flashFX.style.opacity = '0.9';
    requestAnimationFrame(function () {
      el.flashFX.style.transition = 'opacity 0.7s ease-out';
      el.flashFX.style.opacity = '0';
    });
  }

  // the whole picture shakes for a moment when David gets close
  function scarePulse(power) {
    el.flashFX.style.background = 'rgba(150,10,0,0.85)';
    el.flashFX.style.transition = 'none';
    el.flashFX.style.opacity = String(0.10 + power * 0.18);
    requestAnimationFrame(function () {
      el.flashFX.style.transition = 'opacity 0.25s ease-out';
      el.flashFX.style.opacity = '0';
    });
  }

  function updateFlicker(dt) {
    game.flickerT -= dt;
    if (game.flickerT <= 0) {
      const danger = clamp(1 - game.david.dist / 9, 0, 1);
      let target = 0.9 + Math.random() * 0.16;
      const dropChance = 0.025 + danger * 0.12;
      if (Math.random() < dropChance) target = 0.42 + Math.random() * 0.3;
      game.flickerTarget = target;
      game.flickerT = 0.045 + Math.random() * 0.2;
    }
    game.flicker += (game.flickerTarget - game.flicker) * Math.min(1, dt * 22);
  }

  function updateHud(dt) {
    const p = game.player;

    // stamina
    const w = Math.round(p.stamina);
    el.staminaBar.style.width = w + '%';
    el.staminaBar.classList.toggle('low', w < 30);

    // timer
    el.timer.textContent = fmt(game.time);

    // danger vignette
    const d = game.david;
    const danger = clamp(1 - d.dist / 8, 0, 1);
    const huntingBonus = d.hunting ? 1 : 0.45;
    el.dangerFX.style.opacity = (danger * danger * 0.85 * huntingBonus).toFixed(3);

    // objective hint
    if (game.power) {
      el.objective.textContent = 'ДОБЕРИСЬ ДО ВЫХОДА';
    } else {
      const left = game.fuses.length - game.collected;
      el.objective.textContent = left > 0 ? ('ОСТАЛОСЬ ' + left) : 'ВКЛЮЧИ ПИТАНИЕ';
    }

    // ambient scripted lines + dynamic danger cues
    const hunter = game.chaser === 'rodyon' ? 'РОДИОН' : 'ДАВИД';
    if (game.grace > 0 && game.grace < 4 && game.lastPhrase === 0) {
      game.lastPhrase = -1;
      toast(hunter + ' УЖЕ ИЩЕТ ТЕБЯ', 2000);
      Sound.sting();
    }
    if (game.time > 9 && game.lastPhrase === 0) {
      game.lastPhrase = 1;
      toast(hunter + ' УЖЕ ИДЁТ', 1900);
    }
    if (game.time > 45 && game.lastPhrase === 1) {
      game.lastPhrase = 2;
      toast('НЕ ОСТАНАВЛИВАЙСЯ', 1600);
    }

    // David's proximity whisper
    if (d.dist < 4.5 && d.dist > 0.9 && game.whisperT <= 0) {
      game.whisperT = 9;
      const lines = ['ТИХО.', 'Я СЛЫШУ ТЕБЯ.', 'НЕ ОГЛЯДЫВАЙСЯ.', 'ТЫ РЯДОМ.'];
      toast(lines[(Math.random() * lines.length) | 0], 1500);
    }
    game.whisperT = Math.max(0, (game.whisperT || 0) - dt);
  }

  /* ---------------- input ---------------- */

  function rotateLook(mx, my) {
    const p = game.player;
    if (!p) return;
    p.angle += mx * 0.0022;
    p.pitchTarget = clamp(p.pitchTarget - my * 0.0014, -0.26, 0.26);
  }

  window.addEventListener('keydown', function (e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) e.preventDefault();
    game.keys[e.code] = true;

    if (e.code === 'Escape') {
      if (game.state === 'play') pauseGame();
      else if (game.state === 'pause') resumeGame();
    }
    if (e.code === 'KeyM') {
      game.muted = !game.muted;
      Sound.setMuted(game.muted);
      toast(game.muted ? 'ЗВУК ВЫКЛ' : 'ЗВУК ВКЛ', 1200);
    }
    if (e.code === 'KeyR' && (game.state === 'dead' || game.state === 'win')) {
      startRun();
    }
  });

  window.addEventListener('keyup', function (e) {
    game.keys[e.code] = false;
  });

  window.addEventListener('blur', function () {
    game.keys = {};
  });

  // mouse look
  canvas.addEventListener('mousedown', function (e) {
    if (game.state !== 'play') return;
    if (e.button !== 0) return;
    if (game.touch.mode) return;
    if (!document.pointerLockElement) {
      lockPointer();
    }
    game.dragLook = true;
  });
  window.addEventListener('mouseup', function () { game.dragLook = false; });

  document.addEventListener('mousemove', function (e) {
    if (game.state !== 'play') return;
    if (game.touch.mode) return;
    if (document.pointerLockElement === canvas) {
      rotateLook(e.movementX || 0, e.movementY || 0);
    } else if (game.dragLook) {
      // fallback for when the browser refuses pointer lock: hold the button and drag
      rotateLook(e.movementX || 0, e.movementY || 0);
    }
  });

  document.addEventListener('pointerlockchange', function () {
    game.pointerLocked = document.pointerLockElement === canvas;
    if (game.pointerLocked) game.everLocked = true;
    if (!game.pointerLocked && game.state === 'play' && !game.touch.mode && game.everLocked) {
      // user pressed Esc -> browser released the lock
      pauseGame();
    }
  });

  document.addEventListener('pointerlockerror', function () {
    showLookHint();
  });

  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  /* ---------------- touch controls ---------------- */

  function setupTouch() {
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    game.touch.mode = ('ontouchstart' in window) || coarse ||
      (navigator.maxTouchPoints > 0 && window.innerWidth < 1100);
    document.body.classList.toggle('touch', game.touch.mode);
    if (!game.touch.mode) return;

    const stick = $('stick');
    const knob = $('stickKnob');
    let stickId = null, cx = 0, cy = 0, radius = 56;

    stick.addEventListener('pointerdown', function (e) {
      stickId = e.pointerId;
      const r = stick.getBoundingClientRect();
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
      radius = r.width * 0.42;
      game.touch.active = true;
      moveStick(e);
      stick.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    stick.addEventListener('pointermove', function (e) {
      if (e.pointerId === stickId) moveStick(e);
    });
    function moveStick(e) {
      let dx = (e.clientX - cx) / radius;
      let dy = (e.clientY - cy) / radius;
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      game.touch.x = dx;
      game.touch.y = -dy;
      knob.style.transform = 'translate(' + (dx * radius) + 'px,' + (dy * radius) + 'px)';
    }
    function endStick(e) {
      if (e.pointerId !== stickId) return;
      stickId = null;
      game.touch.active = false;
      game.touch.x = 0; game.touch.y = 0;
      knob.style.transform = '';
    }
    stick.addEventListener('pointerup', endStick);
    stick.addEventListener('pointercancel', endStick);

    const sprintBtn = $('sprintBtn');
    sprintBtn.addEventListener('pointerdown', function (e) {
      game.touch.sprint = true;
      sprintBtn.classList.add('on');
      e.preventDefault();
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) {
      sprintBtn.addEventListener(ev, function () {
        game.touch.sprint = false;
        sprintBtn.classList.remove('on');
      });
    });

    // look by dragging on the canvas
    let lookId = null, lastX = 0, lastY = 0;
    canvas.addEventListener('pointerdown', function (e) {
      if (game.state !== 'play' || e.pointerType === 'mouse') return;
      lookId = e.pointerId;
      lastX = e.clientX; lastY = e.clientY;
    });
    canvas.addEventListener('pointermove', function (e) {
      if (game.state !== 'play' || e.pointerId !== lookId) return;
      rotateLook((e.clientX - lastX) * 1.5, (e.clientY - lastY) * 1.5);
      lastX = e.clientX; lastY = e.clientY;
    });
    function endLook(e) { if (e.pointerId === lookId) lookId = null; }
    canvas.addEventListener('pointerup', endLook);
    canvas.addEventListener('pointercancel', endLook);
  }

  /* ---------------- render ---------------- */

  function buildSprites() {
    const sprites = [];
    const p = game.player;
    if (!p) return;

    const ch = chaserSet();

    for (let i = 0; i < game.fuses.length; i++) {
      const f = game.fuses[i];
      if (f.taken) continue;
      // a floor-standing service box: sits on the carpet, no float
      sprites.push({
        x: f.x, y: f.y,
        tex: Tex.fuse,
        w: 0.26, h: 0.36,
        base: 0
      });
    }

    sprites.push({
      x: game.exit.x, y: game.exit.y,
      tex: game.power ? Tex.exitOn : Tex.exitOff,
      w: 0.82, h: 1.32,
      base: 0
    });

    if (game.state === 'dying') {
      const p = game.player;
      const reach = game.dyingReach || { x: 0.6, y: 0 };
      const dh = ch.dyingHeight || 1.35;
      sprites.push({
        x: p.x + reach.x,
        y: p.y + reach.y,
        tex: ch.rage,
        w: dh * (ch.aspect || (96 / 168)), h: dh,
        base: ch.dyingBase || 0
      });
    } else if (game.david) {
      const frame = ch.frames[(Math.floor(game.david.anim) % 4 + 4) % 4];
      const dh = ch.height || 0.86;
      sprites.push({
        x: game.david.x, y: game.david.y,
        tex: frame,
        w: dh * (ch.aspect || (96 / 168)), h: dh,
        base: ch.base || 0
      });
    }
    return sprites;
  }

  function renderScene() {
    const playing = game.level && game.player && game.state !== 'menu';
    if (playing) {
      const p = game.player;
      renderer.render({
        level: game.level,
        px: p.x, py: p.y,
        angle: p.angle,
        pitch: p.pitch,
        bob: p.bob,
        flicker: game.flicker,
        shake: game.shake,
        sprites: buildSprites()
      });
    } else if (game.demo) {
      const dem = game.demo[game.demoIndex] || game.demo[0];
      if (dem) {
        const sprites = [];
        if (dem.figure && Tex.david) {
          const frame = Tex.david[(Math.floor(game.time * 2) % 4 + 4) % 4];
          const dh = Tex.davidHeight || 0.94;
          sprites.push({
            x: dem.figure.x, y: dem.figure.y,
            tex: frame,
            w: dh * (Tex.davidAspect || (96 / 168)), h: dh,
            base: Tex.davidBase || 0
          });
        }
        renderer.render({
          level: dem.level,
          px: dem.px, py: dem.py,
          angle: dem.angle,
          pitch: 0,
          bob: 0,
          flicker: 1,
          shake: 0,
          sprites: sprites
        });
      }
    }
  }

  /* ---------------- loop ---------------- */

  let lastT = performance.now();
  let grainT = 0;
  let qualityCheckT = 0;
  let qualityFrames = 0;
  let qualityTime = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - lastT) / 1000;
    lastT = now;
    if (!isFinite(dt) || dt <= 0) dt = 0.016;
    dt = Math.min(dt, 0.05);

    if (game.state === 'play' || game.state === 'dying') {
      update(dt);
    } else if (game.state === 'menu' && game.demo) {
      updateDemo(dt);
    } else if (game.state === 'dead' || game.state === 'win') {
      // let the camera drift so the world keeps breathing behind the menus
      game.ambientSpin = (game.ambientSpin || 0) + dt;
      if (game.player) {
        game.player.pitch = Math.sin(game.ambientSpin * 0.4) * 0.05;
        game.player.bob = Math.sin(game.ambientSpin * 0.9) * 0.6;
      }
    }

    renderScene();


    // film grain jitter
    grainT += dt;
    if (grainT > 0.055) {
      grainT = 0;
      const x = (Math.random() * 40 - 20) | 0;
      const y = (Math.random() * 40 - 20) | 0;
      el.grain.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
    }

    // adaptive quality (skip while the tab is throttled in the background)
    qualityFrames++;
    qualityTime += dt;
    qualityCheckT += dt;
    if (qualityCheckT > 3 && qualityFrames > 30 && !document.hidden) {
      const avg = qualityTime / qualityFrames;
      if (avg > 0.021 && renderer.quality > 0.62) {
        renderer.quality = Math.max(0.62, renderer.quality - 0.12);
        renderer.resize();
      } else if (avg < 0.013 && renderer.quality < 1) {
        renderer.quality = Math.min(1, renderer.quality + 0.1);
        renderer.resize();
      }
      qualityCheckT = 0;
      qualityFrames = 0;
      qualityTime = 0;
    }
  }

  function update(dt) {
    game.time += dt;
    updateFlicker(dt);

    if (game.state === 'dying') {
      game.dyingT -= dt;
      game.dyingWobble += dt;
      game.shake = Math.max(0, game.dyingT) * 0.9;
      game.player.pitch = Math.sin(game.dyingWobble * 42) * 0.035;
      game.player.bob = Math.sin(game.dyingWobble * 33) * 8;
      if (game.dyingT <= 0) finishDeath();
      Sound.tick(dt, {
        proximity: 1,
        danger: 1,
        hunting: true,
        flicker: game.flicker,
        power: game.power
      });
      // keep scaring the player: David lurches closer every beat
      const p = game.player;
      const k = 1 - Math.max(0, game.dyingT) / 1.15;          // 0 -> 1
      const reach = 2.55 - k * 1.45;
      const sway = Math.sin(game.dyingWobble * 15) * 0.05;
      game.dyingReach = {
        x: Math.cos(p.angle + sway) * reach,
        y: Math.sin(p.angle + sway) * reach
      };
      p.pitch += (0.40 - p.pitch) * Math.min(1, dt * 5);
      return;
    }

    updatePlayer(dt);
    updateDavid(dt);
    updateItems(dt);
    updateHud(dt);

    const d = game.david;
    const proximity = clamp(1 - d.dist / 11, 0, 1);
    Sound.tick(dt, {
      proximity: proximity,
      danger: clamp(1 - d.dist / 7, 0, 1),
      hunting: d.hunting,
      flicker: game.flicker,
      power: game.power
    });
  }

  /* ---------------- boot ---------------- */

  function boot() {
    buildDemo();
    el.grain.style.backgroundImage = 'url(' + Tex.noiseURL + ')';
    el.deathFace.style.backgroundImage = 'url(' + Tex.screamURL + ')';

    // the stalker is a real photo, so it arrives asynchronously and
    // quietly replaces the placeholders drawn at load time
    Tex.loadCharacter().then(function (ch) {
      if (!ch) return;
      Tex.david = ch.frames;
      Tex.davidScream = ch.rage;
      Tex.davidAspect = ch.aspect;
      Tex.davidHeight = 0.86;
      Tex.davidBase = -0.05;
      Tex.dyingHeight = 1.6;
      Tex.dyingBase = -0.22;
      Tex.screamURL = ch.portraitURL;
      el.deathFace.style.backgroundImage = 'url(' + ch.portraitURL + ')';
    });

    // Родион — тот, кто гонится первым. Его фото обрезано по грудь, поэтому
    // под ним дорисовывается тёмное пальто, а низ фигуры уходит в ковёр
    Tex.loadCharacter(window.RodyonTexture, {
      body: true,
      fade: 0,
      dim: 0.78,
      warm: 3,
      portraitHead: true,
      portraitHeadH: 0.46
    }).then(function (ch) {
      if (!ch) return;
      Tex.rodyon = ch.frames;
      Tex.rodyonScream = ch.rage;
      Tex.rodyonAspect = ch.aspect;
      Tex.rodyonHeight = 0.80;
      Tex.rodyonBase = -0.03;
      Tex.rodyonDyingHeight = 1.32;
      Tex.rodyonDyingBase = -0.16;
      Tex.rodyonPortraitURL = ch.portraitURL;
    });

    setupTouch();
    refreshBest();

    // menu interactions
    Array.prototype.forEach.call(document.querySelectorAll('#difficulty button'), function (btn) {
      btn.addEventListener('click', function () {
        game.difficulty = btn.getAttribute('data-diff');
        Array.prototype.forEach.call(document.querySelectorAll('#difficulty button'), function (b) {
          b.classList.toggle('active', b === btn);
        });
        Sound.init();
        Sound.click();
        refreshBest();
      });
    });

    $('startBtn').addEventListener('click', function () {
      Sound.init();
      Sound.click();
      startRun();
      if (!game.touch.mode) {
        lockPointer();
      }
    });

    $('resumeBtn').addEventListener('click', function () {
      Sound.click();
      resumeGame();
      if (!game.touch.mode) {
        lockPointer();
      }
    });

    $('quitBtn').addEventListener('click', function () { Sound.click(); toMenu(); });
    $('retryBtn').addEventListener('click', function () { Sound.click(); startRun(); });
    $('againBtn').addEventListener('click', function () { Sound.click(); startRun(); });
    $('menuBtn').addEventListener('click', function () { Sound.click(); toMenu(); });
    $('menuBtn2').addEventListener('click', function () { Sound.click(); toMenu(); });

    window.addEventListener('resize', function () { renderer.resize(); });
    window.addEventListener('orientationchange', function () {
      setTimeout(function () { renderer.resize(); }, 250);
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && game.state === 'play') pauseGame();
    });

    // start the show
    requestAnimationFrame(frame);
  }

  // small hook for debugging / tinkering from the console
  window.Game = {
    state: game,
    start: startRun,
    difficulty: DIFF,
    step: function (dt) { update(dt); },
    switchChaser: switchToDavid,
    renderer: renderer
  };

  // textures are built synchronously at load; give the browser a frame
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 0); });
  } else {
    setTimeout(boot, 0);
  }
})();

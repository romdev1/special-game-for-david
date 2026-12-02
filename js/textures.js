/* ============================================================
   Procedural textures & sprites. No external assets.
   Texel format: Uint32Array with 0xAABBGGRR (little endian).
   ============================================================ */
window.Tex = (function () {
  'use strict';

  const T = 64;

  /* ---------- helpers ---------- */

  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function toTexture(c) {
    const g = c.getContext('2d', { willReadFrequently: true });
    const img = g.getImageData(0, 0, c.width, c.height);
    return {
      w: c.width,
      h: c.height,
      data: new Uint32Array(img.data.buffer.slice(0))
    };
  }

  function grain(g, w, h, amount, r) {
    const img = g.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      const n = (r() - 0.5) * amount;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n * 0.85));
    }
    g.putImageData(img, 0, 0);
  }

  /* ---------- walls ---------- */

  function makeWall(seed, variant) {
    const c = canvas(T, T);
    const g = c.getContext('2d');
    const r = rng(seed);

    const grad = g.createLinearGradient(0, 0, 0, T);
    grad.addColorStop(0, '#e0cb82');
    grad.addColorStop(0.5, '#d3bb6e');
    grad.addColorStop(0.84, '#bda45c');
    grad.addColorStop(1, '#a58c4b');
    g.fillStyle = grad;
    g.fillRect(0, 0, T, T);

    // wallpaper stripes
    for (let x = 0; x < T; x += 8) {
      g.fillStyle = 'rgba(255,244,200,0.05)';
      g.fillRect(x, 0, 4, T);
      g.fillStyle = 'rgba(66,50,18,0.045)';
      g.fillRect(x + 4, 0, 4, T);
    }

    // panel seams
    g.fillStyle = 'rgba(78,58,22,0.26)';
    g.fillRect(0, 0, 1, T);
    g.fillRect(31, 0, 1, T);
    g.fillStyle = 'rgba(255,248,210,0.09)';
    g.fillRect(1, 0, 1, T);
    g.fillRect(32, 0, 1, T);

    // grime
    for (let i = 0; i < 22; i++) {
      const x = r() * T, y = r() * T, rad = 3 + r() * 11;
      const gg = g.createRadialGradient(x, y, 0, x, y, rad);
      gg.addColorStop(0, 'rgba(70,52,20,' + (0.03 + r() * 0.06).toFixed(3) + ')');
      gg.addColorStop(1, 'rgba(70,52,20,0)');
      g.fillStyle = gg;
      g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    }

    // damp streaks
    for (let i = 0; i < 6; i++) {
      const x = 4 + r() * 56;
      const h = 12 + r() * 30;
      const gg = g.createLinearGradient(0, 22, 0, 22 + h);
      gg.addColorStop(0, 'rgba(62,46,18,0.12)');
      gg.addColorStop(1, 'rgba(62,46,18,0)');
      g.fillStyle = gg;
      g.fillRect(x, 22, 1 + r() * 2, h);
    }

    if (variant === 1) {
      const gg = g.createRadialGradient(46, 26, 2, 46, 26, 19);
      gg.addColorStop(0, 'rgba(52,40,16,0.22)');
      gg.addColorStop(1, 'rgba(52,40,16,0)');
      g.fillStyle = gg;
      g.beginPath(); g.arc(46, 26, 19, 0, 7); g.fill();
      // scratches
      g.strokeStyle = 'rgba(245,236,200,0.18)';
      g.lineWidth = 1;
      for (let i = 0; i < 5; i++) {
        const sx = 10 + i * 4.4 + r() * 2;
        g.beginPath();
        g.moveTo(sx, 24 + r() * 6);
        g.lineTo(sx + 1.6 + r() * 2.4, 38 + r() * 12);
        g.stroke();
      }
    } else {
      g.fillStyle = 'rgba(48,36,14,0.16)';
      g.fillRect(0, 52, T, 4);
    }

    // baseboard
    g.fillStyle = '#2a2418';
    g.fillRect(0, 56, T, 8);
    g.fillStyle = 'rgba(255,238,186,0.26)';
    g.fillRect(0, 55, T, 1);
    g.fillStyle = 'rgba(0,0,0,0.4)';
    g.fillRect(0, 63, T, 1);

    grain(g, T, T, 14, r);
    return toTexture(c);
  }

  /* ---------- floor ---------- */

  function makeFloor(seed) {
    const c = canvas(T, T);
    const g = c.getContext('2d');
    const r = rng(seed);

    g.fillStyle = '#86733f';
    g.fillRect(0, 0, T, T);
    for (let i = 0; i < 3000; i++) {
      const x = r() * T, y = r() * T;
      g.fillStyle = r() > 0.5
        ? 'rgba(176,152,90,' + (0.05 + r() * 0.16).toFixed(3) + ')'
        : 'rgba(54,44,22,' + (0.05 + r() * 0.2).toFixed(3) + ')';
      g.fillRect(x, y, 1, 1 + (r() > 0.82 ? 1 : 0));
    }
    // damp patches
    for (let i = 0; i < 6; i++) {
      const x = r() * T, y = r() * T, rad = 6 + r() * 16;
      const gg = g.createRadialGradient(x, y, 0, x, y, rad);
      gg.addColorStop(0, 'rgba(34,28,14,0.26)');
      gg.addColorStop(1, 'rgba(34,28,14,0)');
      g.fillStyle = gg;
      g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    }
    grain(g, T, T, 22, r);
    return toTexture(c);
  }

  /* ---------- ceiling ---------- */

  function makeCeiling(seed, light) {
    const c = canvas(T, T);
    const g = c.getContext('2d');
    const r = rng(seed);

    if (light) {
      // ordinary tile with one inset fluorescent panel
      const bg = g.createLinearGradient(0, 0, 0, T);
      bg.addColorStop(0, '#cec29a');
      bg.addColorStop(1, '#b9ad85');
      g.fillStyle = bg;
      g.fillRect(0, 0, T, T);
      g.fillStyle = 'rgba(78,74,58,0.45)';
      g.fillRect(0, 0, T, 1);
      g.fillRect(0, 32, T, 1);
      g.fillRect(0, 0, 1, T);
      g.fillRect(32, 0, 1, T);

      // metal frame
      g.fillStyle = '#8b8770';
      g.fillRect(14, 14, 36, 36);
      g.fillStyle = 'rgba(255,252,230,0.3)';
      g.fillRect(14, 14, 36, 2);

      // diffuser
      const gg = g.createLinearGradient(17, 17, 17, 47);
      gg.addColorStop(0, '#fffaea');
      gg.addColorStop(0.45, '#fdf2cd');
      gg.addColorStop(1, '#e8d9a8');
      g.fillStyle = gg;
      g.fillRect(17, 17, 30, 30);
      g.fillStyle = 'rgba(178,168,130,0.32)';
      for (let y = 21; y < 47; y += 7) g.fillRect(17, y, 30, 1);

      grain(g, T, T, 6, r);
      return toTexture(c);
    }

    const gg = g.createLinearGradient(0, 0, 0, T);
    gg.addColorStop(0, '#cec49c');
    gg.addColorStop(1, '#b6ac86');
    g.fillStyle = gg;
    g.fillRect(0, 0, T, T);

    // acoustic tile grid
    g.fillStyle = 'rgba(78,74,58,0.5)';
    g.fillRect(0, 0, T, 1);
    g.fillRect(0, 32, T, 1);
    g.fillRect(0, 0, 1, T);
    g.fillRect(32, 0, 1, T);
    g.fillStyle = 'rgba(255,252,225,0.18)';
    g.fillRect(1, 1, 31, 1);
    g.fillRect(33, 1, 31, 1);

    for (let i = 0; i < 400; i++) {
      const x = r() * T, y = r() * T;
      g.fillStyle = r() > 0.5 ? 'rgba(64,60,44,0.12)' : 'rgba(246,240,210,0.1)';
      g.fillRect(x | 0, y | 0, 1, 1);
    }
    // water damage
    for (let i = 0; i < 3; i++) {
      const x = r() * T, y = r() * T, rad = 5 + r() * 11;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(112,92,48,0.18)');
      gr.addColorStop(1, 'rgba(112,92,48,0)');
      g.fillStyle = gr;
      g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    }
    // fuzzy console vignette
    for (let i = 0; i < 32; i++) {
      const x = r() * T, y = r() * T, rad = 6 + r() * 16;
      const gg = g.createRadialGradient(x, y, 0, x, y, rad);
      gg.addColorStop(0, 'rgba(58,48,26,' + (0.03 + r() * 0.05).toFixed(3) + ')');
      gg.addColorStop(1, 'rgba(58,48,26,0)');
      g.fillStyle = gg;
      g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    }

    // ceiling junction box
    g.fillStyle = '#8e8a78';
    g.fillRect(24, 24, 16, 10);
    g.fillStyle = 'rgba(30,28,22,0.6)';
    g.fillRect(24, 33, 16, 1);
    g.fillStyle = '#6f6b5c';
    g.fillRect(22, 22, 20, 2);

    grain(g, T, T, 10, r);
    return toTexture(c);
  }

  /* ---------- David ---------- */

  const DW = 96, DH = 168;
  const SS = 2; // supersampling so he stays crisp up close

  // frame 0,2 = idle/step, 1,3 = stride, 4 = scream
  function davidFrame(frame) {
    const c = canvas(DW * SS, DH * SS);
    const g = c.getContext('2d');
    g.scale(SS, SS);
    const scream = frame === 4;
    const swing = scream ? 0 : (frame === 1 ? 1 : (frame === 3 ? -1 : 0));
    const hipY = 112;

    g.clearRect(0, 0, DW, DH);

    // soft shadow pool under the feet
    const sh = g.createRadialGradient(48, 158, 2, 48, 158, 26);
    sh.addColorStop(0, 'rgba(0,0,0,0.55)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sh;
    g.beginPath(); g.ellipse(48, 158, 24, 8, 0, 0, 7); g.fill();

    const suit = '#15161c';
    const suitHi = 'rgba(120,128,148,0.22)';
    const skin = '#e3dccd';
    const skinDark = '#a49b88';

    // glow rim so he never fully vanishes in the dark
    g.save();
    g.shadowColor = 'rgba(255,250,225,0.30)';
    g.shadowBlur = 7;

    // ---- legs ----
    g.fillStyle = suit;
    g.beginPath();
    g.moveTo(40, hipY - 6); g.lineTo(48, hipY - 6);
    g.lineTo(46 + swing * 6, 152); g.lineTo(39 + swing * 6, 152);
    g.closePath(); g.fill();
    g.beginPath();
    g.moveTo(48, hipY - 6); g.lineTo(56, hipY - 6);
    g.lineTo(57 - swing * 6, 152); g.lineTo(50 - swing * 6, 152);
    g.closePath(); g.fill();
    g.restore();

    // shoes
    g.fillStyle = '#0a0b0f';
    g.fillRect(35 + swing * 6, 150, 14, 7);
    g.fillRect(48 - swing * 6, 150, 14, 7);

    // ---- torso ----
    g.save();
    g.shadowColor = 'rgba(255,250,225,0.26)';
    g.shadowBlur = 7;
    g.fillStyle = suit;
    g.beginPath();
    g.moveTo(32, 62);
    g.bezierCurveTo(27, 80, 33, 100, 36, hipY + 2);
    g.lineTo(60, hipY + 2);
    g.bezierCurveTo(63, 100, 69, 80, 64, 62);
    g.quadraticCurveTo(48, 54, 32, 62);
    g.closePath();
    g.fill();
    g.restore();

    // shirt + tie
    g.fillStyle = '#d8d2c1';
    g.beginPath();
    g.moveTo(43, 60); g.lineTo(53, 60); g.lineTo(49.5, 86); g.lineTo(46.5, 86);
    g.closePath(); g.fill();
    g.fillStyle = '#2b1218';
    g.beginPath();
    g.moveTo(47.2, 64); g.lineTo(49.6, 64); g.lineTo(49.2, 92); g.lineTo(48.4, 99); g.lineTo(47.6, 92);
    g.closePath(); g.fill();

    // ---- arms ----
    function arm(side) {
      const sx = side < 0 ? 33 : 63;
      const sy = 66;
      let ex, ey, hx, hy;
      if (scream) {
        ex = sx + side * 9; ey = 74;
        hx = sx + side * 12; hy = 52;
      } else {
        ex = sx + side * 5; ey = 94 + Math.abs(swing) * 3;
        hx = sx + side * 6 + swing * 2; hy = 122 + Math.abs(swing) * 2;
      }
      g.save();
      g.shadowColor = 'rgba(255,250,225,0.2)';
      g.shadowBlur = 6;
      g.strokeStyle = suit;
      g.lineWidth = 8;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(sx, sy);
      g.quadraticCurveTo(ex, ey, hx, hy);
      g.stroke();
      g.restore();

      // thin bright edge along the outside of the arm
      g.strokeStyle = suitHi;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(sx + side * 3.4, sy);
      g.quadraticCurveTo(ex + side * 3.6, ey, hx + side * 2.6, hy);
      g.stroke();

      // hand
      g.fillStyle = skinDark;
      g.beginPath(); g.ellipse(hx, hy, 4, 5, side * 0.2, 0, 7); g.fill();

      // long grasping fingers
      g.strokeStyle = scream ? '#cfc7b3' : '#b8ae99';
      g.lineWidth = 1.6;
      for (let f = 0; f < 4; f++) {
        const spread = (f - 1.5) * 0.3;
        const fx = hx + Math.sin(spread) * 9;
        const fy = hy + Math.cos(spread) * (scream ? -11 : 11);
        g.beginPath();
        g.moveTo(hx, hy);
        g.quadraticCurveTo(hx + Math.sin(spread) * 6, hy + (scream ? -6 : 6), fx, fy);
        g.stroke();
      }
    }
    arm(-1); arm(1);

    // ---- neck ----
    g.fillStyle = skinDark;
    g.fillRect(43.5, 46, 9, 14);

    // ---- head ----
    const headY = scream ? 40 : 37;
    const headR = scream ? 17 : 15.5;

    g.save();
    g.shadowColor = 'rgba(255,252,238,0.5)';
    g.shadowBlur = 12;
    const hg = g.createRadialGradient(43, headY - 6, 2, 48, headY, headR * 1.4);
    hg.addColorStop(0, '#fbf7ec');
    hg.addColorStop(0.55, skin);
    hg.addColorStop(1, '#8e8674');
    g.fillStyle = hg;
    g.beginPath(); g.ellipse(48, headY, 12, headR, 0, 0, 7); g.fill();
    g.restore();

    // hollow cheeks / temple shading
    g.fillStyle = 'rgba(96,88,70,0.26)';
    g.beginPath(); g.ellipse(41, headY + 6, 3, 5.5, 0.35, 0, 7); g.fill();
    g.beginPath(); g.ellipse(55, headY + 6, 3, 5.5, -0.35, 0, 7); g.fill();
    g.fillStyle = 'rgba(120,110,90,0.16)';
    g.beginPath(); g.ellipse(48, headY + headR - 4, 8, 4, 0, 0, 7); g.fill();

    // ---- eyes ----
    const eyeY = headY - 2;
    const eyeR = scream ? 3.4 : 2.9;
    // dark sockets first
    g.fillStyle = 'rgba(46,38,34,0.45)';
    g.beginPath(); g.ellipse(42.5, eyeY, 5.2, 5.6, 0, 0, 7); g.fill();
    g.beginPath(); g.ellipse(53.5, eyeY, 5.2, 5.6, 0, 0, 7); g.fill();
    g.save();
    g.shadowColor = 'rgba(255,253,235,1)';
    g.shadowBlur = 14;
    g.fillStyle = '#fffef6';
    g.beginPath(); g.ellipse(42.5, eyeY, eyeR, eyeR * 1.3, 0, 0, 7); g.fill();
    g.beginPath(); g.ellipse(53.5, eyeY, eyeR, eyeR * 1.3, 0, 0, 7); g.fill();
    g.restore();

    g.fillStyle = '#08080a';
    g.beginPath(); g.arc(scream ? 42.8 : 43.4, eyeY + 0.6, scream ? 1.1 : 1.5, 0, 7); g.fill();
    g.beginPath(); g.arc(53.5, eyeY + 0.6, scream ? 1.1 : 1.5, 0, 7); g.fill();

    // heavy brows
    g.strokeStyle = 'rgba(58,52,42,0.5)';
    g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(37.5, eyeY - 6.5); g.lineTo(46, eyeY - 5.2); g.stroke();
    g.beginPath(); g.moveTo(50, eyeY - 5.2); g.lineTo(58.5, eyeY - 6.5); g.stroke();

    // ---- mouth ----
    if (scream) {
      g.fillStyle = '#07060a';
      g.beginPath(); g.ellipse(48, headY + 10, 6.8, 9, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(228,214,186,0.92)';
      for (let i = 0; i < 5; i++) {
        g.fillRect(41.6 + i * 2.8, headY + 2.6, 1.5, 3.2);
        g.fillRect(41.6 + i * 2.8, headY + 14.2, 1.5, 3.2);
      }
    } else {
      // wide grin
      g.fillStyle = '#100b0b';
      g.beginPath();
      g.ellipse(48, headY + 6.6, 8, 3.1, 0, 0, 7);
      g.fill();
      g.strokeStyle = 'rgba(46,36,32,0.55)';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(48, headY + 1, 11, 0.34, Math.PI - 0.34);
      g.stroke();
      // a few teeth
      g.fillStyle = 'rgba(214,204,182,0.9)';
      for (let i = 0; i < 6; i++) g.fillRect(41.2 + i * 2.3, headY + 5, 1.4, 2.6);
    }

    // ---- hair: a dark bowl-cut dome capping the skull ----
    const hairBottom = headY - 8.2;
    g.fillStyle = '#191613';
    g.beginPath();
    g.ellipse(48, hairBottom, 12.1, 9.2, 0, Math.PI, Math.PI * 2);
    g.closePath();
    g.fill();
    // ragged fringe hanging from the hairline
    for (let i = 0; i < 9; i++) {
      const x = 40.2 + i * 1.95;
      g.beginPath();
      g.moveTo(x - 1.0, hairBottom);
      g.lineTo(x, hairBottom + 1.3 + (i % 3) * 1.1);
      g.lineTo(x + 1.0, hairBottom);
      g.closePath();
      g.fill();
    }
    // a couple of stray strands for texture
    g.strokeStyle = 'rgba(24,21,18,0.9)';
    g.lineWidth = 1.1;
    g.beginPath(); g.moveTo(38.4, hairBottom - 1.2); g.lineTo(37.2, hairBottom - 6.4); g.stroke();
    g.beginPath(); g.moveTo(57.6, hairBottom - 1.2); g.lineTo(58.8, hairBottom - 6.4); g.stroke();

    // ---- film grain ----
    const img = g.getImageData(0, 0, DW * SS, DH * SS);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 8) continue;
      const n = (Math.random() - 0.5) * 13;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
    g.putImageData(img, 0, 0);

    return { tex: toTexture(c), canvas: c };
  }

  /* ---------- fuse pickup ---------- */

  function makeFuse() {
    const W = 36, H = 52;
    const c = canvas(W, H);
    const g = c.getContext('2d');

    const glow = g.createRadialGradient(18, 26, 1, 18, 26, 17);
    glow.addColorStop(0, 'rgba(255,190,80,0.30)');
    glow.addColorStop(0.45, 'rgba(255,160,40,0.10)');
    glow.addColorStop(1, 'rgba(255,150,30,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);

    // dark bronze housing
    const bg = g.createLinearGradient(9, 0, 27, 0);
    bg.addColorStop(0, '#3d2a0c');
    bg.addColorStop(0.22, '#c9a24a');
    bg.addColorStop(0.5, '#f0cd73');
    bg.addColorStop(0.8, '#8a6420');
    bg.addColorStop(1, '#2e2008');
    g.fillStyle = bg;
    g.fillRect(10, 12, 16, 28);

    // metal caps
    g.fillStyle = '#b9b6aa';
    g.fillRect(9, 6, 18, 7);
    g.fillRect(9, 39, 18, 7);
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.fillRect(9, 6, 18, 2);
    g.fillRect(9, 39, 18, 2);
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(9, 12, 18, 1);
    g.fillRect(9, 45, 18, 1);

    // dark bands
    g.fillStyle = 'rgba(30,18,2,0.85)';
    g.fillRect(10, 21, 16, 3);
    g.fillRect(10, 30, 16, 2);
    g.fillStyle = 'rgba(255,248,214,0.55)';
    g.fillRect(13, 26, 10, 1.5);

    return toTexture(c);
  }

  /* ---------- exit door ---------- */

  function makeExit(unlocked) {
    const W = 80, H = 150;
    const c = canvas(W, H);
    const g = c.getContext('2d');

    // frame
    g.fillStyle = '#191812';
    g.fillRect(2, 12, W - 4, H - 12);
    g.fillStyle = '#33312a';
    g.fillRect(4, 14, W - 8, H - 14);
    g.fillStyle = 'rgba(255,240,180,0.12)';
    g.fillRect(4, 14, W - 8, 2);

    // doorway
    const dg = g.createLinearGradient(0, 18, 0, H);
    if (unlocked) {
      dg.addColorStop(0, '#fbfff8');
      dg.addColorStop(0.3, '#c8ffd4');
      dg.addColorStop(0.75, '#5cb877');
      dg.addColorStop(1, '#1a4a29');
    } else {
      dg.addColorStop(0, '#3d0f09');
      dg.addColorStop(0.45, '#240706');
      dg.addColorStop(1, '#0b0202');
    }
    g.fillStyle = dg;
    g.fillRect(10, 22, W - 20, H - 26);

    // light spill
    g.save();
    g.shadowColor = unlocked ? 'rgba(150,255,185,0.95)' : 'rgba(255,60,40,0.8)';
    g.shadowBlur = 26;
    g.fillStyle = unlocked ? 'rgba(225,255,228,0.55)' : 'rgba(255,70,48,0.3)';
    g.fillRect(13, 26, W - 26, H - 32);
    g.restore();

    // lamp
    g.save();
    g.shadowColor = unlocked ? '#7dff9a' : '#ff2a1a';
    g.shadowBlur = 22;
    g.fillStyle = unlocked ? '#c6ffd2' : '#ff533d';
    g.beginPath(); g.arc(40, 13, 6, 0, 7); g.fill();
    g.restore();

    // bars
    g.fillStyle = 'rgba(20,18,14,0.5)';
    g.fillRect(21, 36, 5, H - 46);
    g.fillRect(37, 36, 5, H - 46);
    g.fillRect(53, 36, 5, H - 46);

    // handle
    g.fillStyle = '#a9a89c';
    g.fillRect(63, 82, 4, 13);

    if (!unlocked) {
      g.fillStyle = 'rgba(255,70,48,0.8)';
      g.fillRect(10, 96, W - 20, 5);
    }

    return toTexture(c);
  }

  /* ---------- noise tile for the CSS grain overlay ---------- */

  function noiseURL() {
    const S = 128;
    const c = canvas(S, S);
    const g = c.getContext('2d');
    const img = g.createImageData(S, S);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.random() * 255;
      d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c.toDataURL('image/png');
  }

  /* ---------- the stalker (photo cutout, embedded as a data URL) ---------- */

  function liftShadows(c) {
    const g = c.getContext('2d', { willReadFrequently: true });
    const img = g.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      for (let k = 0; k < 3; k++) {
        const v = d[i + k] / 255;
        // gentle midtone lift so she reads in the dark corridors
        d[i + k] = Math.max(0, Math.min(255, Math.round(255 * Math.pow(v, 0.82) * 1.04)));
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  function tint(c, rgb, amount, extraDarken) {
    const g = c.getContext('2d', { willReadFrequently: true });
    const img = g.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      for (let k = 0; k < 3; k++) {
        const v = d[i + k] * (1 - (extraDarken || 0));
        d[i + k] = Math.max(0, Math.min(255, Math.round(v + (rgb[k] - v) * amount)));
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  // the photo carries a faint translucent haze around the figure; cut it out
  // so no grey box shows up against the corridor
  function cleanAlpha(c, cutoff) {
    const g = c.getContext('2d', { willReadFrequently: true });
    const img = g.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a <= cutoff) { d[i + 3] = 0; continue; }
      d[i + 3] = Math.min(255, Math.round((a - cutoff) * 255 / (255 - cutoff)));
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  // the photo is cut off at the knees: sink the lower legs into darkness
  // (alpha stays solid, so the figure never looks like a ghost)
  function fadeBottom(c, frac) {
    const g = c.getContext('2d', { willReadFrequently: true });
    const img = g.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    const W = c.width, H = c.height;
    const y0 = H * (1 - frac);
    const span = H - y0;
    for (let y = Math.floor(y0); y < H; y++) {
      const t = (y - y0) / span;
      // quick falloff, with a little noise so the silhouette frays
      const k = Math.max(0, 1 - Math.pow(t, 0.72) * 1.06);
      // and only the very bottom row band dissolves into the carpet
      const soft = Math.max(0, (t - 0.88) / 0.12);
      const alpha = 1 - Math.pow(Math.min(1, soft), 1.4);
      for (let x = 0; x < W; x++) {
        const o = (y * W + x) * 4;
        if (d[o + 3] === 0) continue;
        const n = (((x * 37 + y * 91) % 13) / 13 - 0.5) * 0.07;
        const kk = Math.max(0, Math.min(1, k + n));
        d[o] = Math.round(d[o] * kk);
        d[o + 1] = Math.round(d[o + 1] * kk);
        d[o + 2] = Math.round(d[o + 2] * kk);
        if (alpha < 1) d[o + 3] = Math.round(d[o + 3] * alpha);
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  // a frame of the walk: the whole figure leans a couple of degrees,
  // pivoting on the ground, which reads as a slow menacing sway
  function swayFrame(src, deg, dy) {
    const pad = Math.round(src.height * 0.10);
    const c = canvas(src.width + pad * 2, src.height);
    const g = c.getContext('2d');
    g.translate(c.width / 2, c.height);
    g.rotate(deg * Math.PI / 180);
    g.drawImage(src, -src.width / 2, -src.height + dy);
    return c;
  }

  // Some photos stop at the chest, so the figure would hang in the air. Continue
  // the bust into a body: a dark coat whose collar swallows the photo's cut edge
  // and whose hem melts into the carpet.
  function composeFigure(photo, coat) {
    const pw = photo.width, ph = photo.height;

    // where the photo's silhouette ends, and how wide it is there
    const pd = photo.getContext('2d', { willReadFrequently: true })
      .getImageData(0, 0, pw, ph).data;
    let cutY = ph - 1, cutL = pw / 2, cutR = pw / 2;
    for (let y = ph - 1; y >= 0; y--) {
      let l = -1, r = -1;
      for (let x = 0; x < pw; x++) {
        if (pd[(y * pw + x) * 4 + 3] > 24) { if (l < 0) l = x; r = x; }
      }
      if (l >= 0) { cutY = y; cutL = l; cutR = r; break; }
    }
    const neckW = Math.max(1, cutR - cutL + 1);

    // the head's own width, so the shoulders scale to the person and not to the
    // narrow slice the photo happens to be cropped at
    let headW = neckW;
    for (let y = 0; y < Math.round(ph * 0.45); y++) {
      let l = -1, r = -1;
      for (let x = 0; x < pw; x++) {
        if (pd[(y * pw + x) * 4 + 3] > 24) { if (l < 0) l = x; r = x; }
      }
      if (l >= 0 && r - l + 1 > headW) headW = r - l + 1;
    }
    // the body axis: the middle of the cut edge. Anchoring photo and coat to it
    // keeps the head on the collar — the head's own box leans, because of hair.
    const axisX = (cutL + cutR) / 2;

    // the shot is head and chest: about the top third of a standing child
    const figH = Math.round(ph * 3.05);

    const collarY = cutY - ph * 0.14;         // the coat swallows the cut edge
    const shoulderY = cutY + ph * 0.26;
    const waistY = figH * 0.55;
    const hemY = figH;
    // shoulders about two heads wide, so the silhouette is a person
    const shoulderHalf = Math.max(neckW * 1.30, headW * 1.02);

    // the canvas has to hold the coat and the photo once the photo is shifted
    const off = axisX - pw / 2;
    const figW = Math.round(Math.max(pw * 1.6, shoulderHalf * 2.4,
                                      pw + Math.abs(off) * 2 + 8));
    const c = canvas(figW, figH);
    const g = c.getContext('2d');
    const cx = figW / 2;

    // the collar starts exactly as wide as the photo's cut edge, so the two
    // silhouettes join without a step; then the coat widens to the shoulders,
    // takes a shallow waist, and narrows toward the hem
    const halfAt = function (y) {
      if (y <= shoulderY) {
        const t = Math.min(1, Math.max(0, (y - collarY) / Math.max(1, shoulderY - collarY)));
        return neckW * 0.50 + (shoulderHalf - neckW * 0.50) * Math.pow(t, 0.55);
      }
      if (y <= waistY) {
        const t = (y - shoulderY) / Math.max(1, waistY - shoulderY);
        return shoulderHalf - shoulderHalf * 0.12 * t;
      }
      const t = (y - waistY) / Math.max(1, hemY - waistY);
      return shoulderHalf * 0.88 - shoulderHalf * 0.05 * t;
    };

    const bodyPath = function () {
      g.beginPath();
      g.moveTo(cx + halfAt(collarY), collarY);
      for (let y = collarY; y <= hemY; y += 4) g.lineTo(cx + halfAt(y), y);
      for (let y = hemY; y >= collarY; y -= 4) g.lineTo(cx - halfAt(y), y);
      g.closePath();
    };

    const grad = g.createLinearGradient(cx - shoulderHalf, 0, cx + shoulderHalf, 0);
    grad.addColorStop(0, coat[3]);
    grad.addColorStop(0.22, coat[1]);
    grad.addColorStop(0.5, coat[0]);
    grad.addColorStop(0.78, coat[1]);
    grad.addColorStop(1, coat[3]);
    g.fillStyle = grad;
    bodyPath();
    g.fill();

    g.save();
    bodyPath();
    g.clip();

    // soft folds
    for (let i = 0; i < 4; i++) {
      const fx = cx + shoulderHalf * [-0.58, -0.20, 0.22, 0.60][i];
      const fw = shoulderHalf * 0.18;
      const fg = g.createLinearGradient(fx - fw, 0, fx + fw, 0);
      const deep = i === 1 || i === 2 ? 0.26 : 0.14;
      fg.addColorStop(0, 'rgba(0,0,0,0)');
      fg.addColorStop(0.5, 'rgba(0,0,0,' + deep + ')');
      fg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = fg;
      g.fillRect(fx - fw, collarY, fw * 2, figH - collarY);
    }

    // a weak rim of corridor light down one side
    g.globalCompositeOperation = 'lighter';
    const rim = g.createLinearGradient(cx - shoulderHalf, 0, cx - shoulderHalf * 0.2, 0);
    rim.addColorStop(0, 'rgba(190,180,142,0.20)');
    rim.addColorStop(0.4, 'rgba(190,180,142,0.06)');
    rim.addColorStop(1, 'rgba(190,180,142,0)');
    g.fillStyle = rim;
    g.fillRect(cx - shoulderHalf * 1.02, collarY, shoulderHalf, figH - collarY);
    g.restore();

    // the hem sinks into the carpet: darken and dissolve it over the bottom
    // third, so the coat has no visible bottom edge at all
    g.save();
    bodyPath();
    g.clip();
    const sink = g.createLinearGradient(0, figH * 0.64, 0, figH);
    sink.addColorStop(0, 'rgba(0,0,0,0)');
    sink.addColorStop(0.55, 'rgba(0,0,0,0.38)');
    sink.addColorStop(1, 'rgba(0,0,0,0.90)');
    g.fillStyle = sink;
    g.fillRect(0, figH * 0.64, figW, figH * 0.36);
    g.restore();

    g.globalCompositeOperation = 'destination-out';
    const lift = g.createLinearGradient(0, figH * 0.68, 0, figH);
    lift.addColorStop(0, 'rgba(0,0,0,0)');
    lift.addColorStop(0.45, 'rgba(0,0,0,0.30)');
    lift.addColorStop(0.80, 'rgba(0,0,0,0.78)');
    lift.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = lift;
    g.fillRect(0, figH * 0.68, figW, figH * 0.32 + 2);
    g.globalCompositeOperation = 'source-over';

    // the photo on top, shifted so the head sits over the coat's centre
    const dx = Math.round(cx - axisX);
    g.drawImage(photo, dx, 0);

    // its last rows are a shirt: darken them into the coat so the join reads as
    // a shadow instead of a band of t-shirt
    g.globalCompositeOperation = 'source-atop';
    const seam = g.createLinearGradient(0, cutY - ph * 0.30, 0, cutY + 2);
    seam.addColorStop(0, 'rgba(0,0,0,0)');
    seam.addColorStop(0.55, 'rgba(0,0,0,0.30)');
    seam.addColorStop(0.85, 'rgba(0,0,0,0.62)');
    seam.addColorStop(1, 'rgba(0,0,0,0.86)');
    g.fillStyle = seam;
    g.fillRect(dx - 1, cutY - ph * 0.30, pw + 2, ph * 0.30 + 3);
    g.globalCompositeOperation = 'source-over';

    return c;
  }

  // pull the photo down to the corridor's exposure: a bright daylight face
  // would glow like a lamp in here
  function dim(c, k, warm) {
    const g = c.getContext('2d', { willReadFrequently: true });
    const img = g.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      d[i] = Math.min(255, Math.round(d[i] * k + (warm || 0)));
      d[i + 1] = Math.min(255, Math.round(d[i + 1] * k));
      d[i + 2] = Math.min(255, Math.round(d[i + 2] * k * 0.94));
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  // cut away the transparent padding the cutout tool leaves behind, so the
  // figure's own proportions drive its size and the drawn body lines up
  function trim(c) {
    const g = c.getContext('2d', { willReadFrequently: true });
    const img = g.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        if (d[(y * c.width + x) * 4 + 3] > 8) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < x0 || y1 < y0) return c;
    const out = canvas(x1 - x0 + 1, y1 - y0 + 1);
    out.getContext('2d').drawImage(c, -x0, -y0);
    return out;
  }

  // Resolves with { frames, rage, portraitURL, aspect } or null if unavailable.
  // srcUrl defaults to the first photo; opts lets a second character reuse the
  // same pipeline with its own silhouette.
  function loadCharacter(srcUrl, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      const url = srcUrl || window.CharTexture;
      if (!url) { resolve(null); return; }

      const img = new Image();
      img.onload = function () {
        try {
          const W = img.naturalWidth, H = img.naturalHeight;

          const base = trim((function () {
            const b = canvas(W, H);
            b.getContext('2d').drawImage(img, 0, 0);
            liftShadows(b);
            cleanAlpha(b, 34);
            fadeBottom(b, opts.fade != null ? opts.fade : 0.26);
            if (opts.dim) dim(b, opts.dim, opts.warm);
            return b;
          })());


          // a head-only cutout needs a body underneath so it can stand
          const subject = opts.body
            ? composeFigure(base, opts.coat || ['#22222a', '#101015', '#08080b', '#020204'])
            : base;

          // four frames of the sway
          const offsets = [[-1.7, -2], [0.6, 1], [1.7, -1], [-0.6, 2]];
          const frames = offsets.map(function (o) {
            return toTexture(swayFrame(subject, o[0], o[1]));
          });

          // the lunge: same pose, drowned in red
          const rageC = swayFrame(subject, 0, 0);
          tint(rageC, [190, 24, 14], 0.62, 0.16);
          const rage = toTexture(rageC);

          // death screen portrait: the whole figure (or just the head, for the
          // characters whose photo is only a bust), tinted and dissolved at the
          // borders so it looks like it is standing in the dark behind the text
          const PW = 760, PH = 1000;
          const pc = canvas(PW, PH);
          const pg = pc.getContext('2d');

          const RCW = rageC.width, RCH = rageC.height;
          if (opts.portraitHead) {
            // a bust has no legs to fill the frame, so instead of stretching it
            // the crop is drawn as a head-and-shoulders close-up sitting in the
            // upper middle, the same way a full figure would stand there
            const cropH = Math.round(RCH * (opts.portraitHeadH || 0.46));
            const dh = Math.round(PH * 0.42);
            const dw = Math.round(dh * RCW / cropH);
            const dx = Math.round((PW - dw) / 2);
            const dy = Math.round(PH * 0.07);
            pg.drawImage(rageC, 0, 0, RCW, cropH, dx, dy, dw, dh);

            // the crop cuts through the coat, so fade the cut away instead of
            // leaving a straight edge across the dark
            pg.globalCompositeOperation = 'destination-out';
            const band = pg.createLinearGradient(0, dy + dh * 0.74, 0, dy + dh);
            band.addColorStop(0, 'rgba(0,0,0,0)');
            band.addColorStop(0.6, 'rgba(0,0,0,0.5)');
            band.addColorStop(1, 'rgba(0,0,0,1)');
            pg.fillStyle = band;
            pg.fillRect(dx, dy + dh * 0.74, dw, dh * 0.26);
            pg.globalCompositeOperation = 'source-over';
          } else {
            const scale = Math.min(PW / RCW, (PH * 0.96) / RCH);
            const dw = Math.round(RCW * scale), dh = Math.round(RCH * scale);
            pg.drawImage(rageC, Math.round((PW - dw) / 2),
                         Math.round((PH - dh) / 2), dw, dh);
          }

          // lift the shadows so he reads on a black screen; a bust photo is
          // dimmer than the full-body one, and the CSS fades the whole layer
          // to half opacity, so this needs a strong lift
          const lift = opts.portraitHead ? 0.52 : 0.80;
          const gain = opts.portraitHead ? 1.30 : 1.0;
          const pimg = pg.getImageData(0, 0, PW, PH);
          const pd = pimg.data;
          for (let i = 0; i < pd.length; i += 4) {
            if (pd[i + 3] === 0) continue;
            for (let k = 0; k < 3; k++) {
              const v = pd[i + k] / 255;
              pd[i + k] = Math.min(255, Math.round(Math.pow(v, lift) * 235 * gain));
            }
          }
          pg.putImageData(pimg, 0, 0);

          // dissolve the borders: no rectangle, just a shape in the dark
          pg.globalCompositeOperation = 'destination-out';
          const rg2 = pg.createRadialGradient(PW / 2, PH * 0.46, PW * 0.42, PW / 2, PH * 0.46, PW * 0.85);
          rg2.addColorStop(0, 'rgba(0,0,0,0)');
          rg2.addColorStop(1, 'rgba(0,0,0,0.85)');
          pg.fillStyle = rg2;
          pg.fillRect(0, 0, PW, PH);
          pg.globalCompositeOperation = 'source-over';

          resolve({
            frames: frames,
            rage: rage,
            portraitURL: pc.toDataURL('image/png'),
            aspect: frames[0].w / frames[0].h
          });
        } catch (e) {
          resolve(null);
        }
      };
      img.onerror = function () { resolve(null); };
      img.src = url;
    });
  }

  /* ---------- build everything ---------- */

  const wallA = makeWall(1337, 0);
  const wallB = makeWall(4242, 1);
  const floor = makeFloor(90210);
  const ceil = makeCeiling(555, false);
  const ceilLight = makeCeiling(556, true);

  const walkFrames = [0, 1, 2, 3].map(davidFrame);
  const screamFrame = davidFrame(4);

  const portrait = (function () {
    const c = canvas(DW * SS, DH * SS);
    const g = c.getContext('2d');
    g.fillStyle = '#050403';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(screamFrame.canvas, 0, 0);
    return c.toDataURL('image/png');
  })();

  return {
    wallA: wallA,
    wallB: wallB,
    floor: floor,
    ceil: ceil,
    ceilLight: ceilLight,
    david: walkFrames.map(function (f) { return f.tex; }),
    davidScream: screamFrame.tex,
    davidAspect: DW / DH,
    davidHeight: 0.86,
    davidBase: 0,
    loadCharacter: loadCharacter,

    // второй преследователь: пока не загрузился, отдаём заглушки Давида,
    // чтобы игра работала и без фото
    rodyon: walkFrames.map(function (f) { return f.tex; }),
    rodyonScream: screamFrame.tex,
    rodyonAspect: DW / DH,
    rodyonHeight: 0.72,
    rodyonBase: -0.03,
    rodyonDyingHeight: 1.5,
    rodyonDyingBase: -0.2,
    rodyonPortraitURL: null,

    // всё, что нужно рендеру и экрану смерти, для текущего преследователя
    chaser: function (name) {
      const r = name === 'rodyon';
      return {
        frames: r ? Tex.rodyon : Tex.david,
        rage: r ? Tex.rodyonScream : Tex.davidScream,
        aspect: r ? Tex.rodyonAspect : Tex.davidAspect,
        height: r ? Tex.rodyonHeight : Tex.davidHeight,
        base: r ? Tex.rodyonBase : Tex.davidBase,
        dyingHeight: r ? Tex.rodyonDyingHeight : Tex.dyingHeight,
        dyingBase: r ? Tex.rodyonDyingBase : Tex.dyingBase,
        portraitURL: r ? (Tex.rodyonPortraitURL || Tex.screamURL) : Tex.screamURL
      };
    },

    fuse: makeFuse(),
    exitOff: makeExit(false),
    exitOn: makeExit(true),
    noiseURL: noiseURL(),
    screamURL: portrait,
    davidSize: { w: DW, h: DH }
  };
})();

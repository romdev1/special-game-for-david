/* ============================================================
   Raycasting renderer (walls + floor + ceiling + billboards)
   ============================================================ */
window.Renderer = (function () {
  'use strict';

  const CAM_H = 0.5;

  // distance haze tint (murky backrooms air)
  const FOG_R = 44, FOG_G = 40, FOG_B = 26;

  function Renderer(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.buffer = document.createElement('canvas');
    this.bctx = this.buffer.getContext('2d', { alpha: false });
    this.quality = 1;
    this.img = null;
    this.px = null;
    this.z = null;
    this.spotX = null;
    this.resize();
  }

  // focal scale: keep the vertical FOV at 72° and clamp the horizontal to 90°
  // so the image never stretches, whatever the window shape
  Renderer.prototype.setScale = function () {
    this.S = Math.max(this.bh * 0.688, this.bw * 0.5);
  };

  Renderer.prototype.resize = function () {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(2, rect.width || window.innerWidth || 2);
    const cssH = Math.max(2, rect.height || window.innerHeight || 2);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);

    let bw = Math.round(cssW * 0.72 * this.quality);
    bw = Math.max(320, Math.min(1600, bw));
    let bh = Math.round(bw * cssH / cssW);
    bh = Math.max(180, bh);

    // cap the workload so low-end machines still get 60 fps; the adaptive
    // quality in the main loop pulls this down further if frames get slow
    const maxPixels = 620000;
    if (bw * bh > maxPixels) {
      const k = Math.sqrt(maxPixels / (bw * bh));
      bw = Math.round(bw * k);
      bh = Math.round(bh * k);
    }

    this.cssW = cssW; this.cssH = cssH;
    this.bw = bw;
    this.bh = bh;
    this.setScale();

    this.buffer.width = bw;
    this.buffer.height = bh;
    this.img = this.bctx.createImageData(bw, bh);
    this.px = new Uint32Array(this.img.data.buffer);
    this.z = new Float32Array(bw);

    this.spotX = new Float32Array(bw);
    for (let x = 0; x < bw; x++) {
      const t = Math.abs((x + 0.5) / bw * 2 - 1);
      this.spotX[x] = 1 - 0.5 * Math.pow(t, 1.8);
    }
  };

  Renderer.prototype.render = function (scene) {
    const W = this.bw, H = this.bh;
    const buf = this.px;
    const S = this.S;
    const level = scene.level;
    const mw = level.w, mh = level.h;
    const map = level.map;
    const lights = level.lights;

    const px = scene.px, py = scene.py;
    const angle = scene.angle;
    const dirX = Math.cos(angle), dirY = Math.sin(angle);
    const planeLen = (W / 2) / S;
    const planeX = -dirY * planeLen, planeY = dirX * planeLen;

    const flicker = scene.flicker != null ? scene.flicker : 1;
    const bobPx = (scene.bob || 0) * (H / 300);
    const pitchPx = (scene.pitch || 0) * H;
    let shakeX = 0, shakeY = 0;
    if (scene.shake > 0) {
      shakeY = (Math.random() - 0.5) * scene.shake * 12;
      shakeX = (Math.random() - 0.5) * scene.shake * 12;
    }
    const horizon = H * 0.5 + pitchPx + bobPx + shakeY;
    const spot = this.spotX;

    /* ---------------- floor & ceiling ---------------- */

    const fdata = Tex.floor.data;
    const cdata = Tex.ceil.data;
    const ldata = Tex.ceilLight.data;
    // world textures are square and power-of-two; derive the mask/shift once
    const TW = Tex.floor.w;
    const TMASK = TW - 1;
    const TSHIFT = Math.log2(TW) | 0;
    // repeats per world metre. Carpet tiles are 50 cm, acoustic panels 1 m —
    // at one repeat per metre each texel covers 8 mm and the floor goes blocky
    const FSCALE = 2, CSCALE = 1;
    const leftRayX = dirX - planeX, leftRayY = dirY - planeY;
    const rightRayX = dirX + planeX, rightRayY = dirY + planeY;
    const fogR = FOG_R * flicker, fogG = FOG_G * flicker, fogB = FOG_B * flicker;

    // soft pools of light under the fluorescent panels
    const lf = level.lightField, lfW = level.lfW | 0, lfH = level.lfH | 0, lfS = level.lfS || 4;
    const hasLF = !!lf && lfW > 0 && lfH > 0;

    for (let y = 0; y < H; y++) {
      const isFloor = y > horizon;
      const dy = isFloor ? (y - horizon) : (horizon - y);
      const rowIdx = y * W;

      if (dy < 1.5) {
        for (let x = 0; x < W; x++) {
          buf[rowIdx + x] = 0xff000000 | (fogB << 16) | (fogG << 8) | fogR;
        }
        continue;
      }

      const rowDist = (CAM_H * S) / dy;
      const fogK = Math.min(1, rowDist / 12);
      const fogMul = fogK * fogK * 0.85;

      if (rowDist > 26) {
        for (let x = 0; x < W; x++) {
          const s = spot[x];
          buf[rowIdx + x] = 0xff000000 |
            (((fogB * s) | 0) << 16) | (((fogG * s) | 0) << 8) | ((fogR * s) | 0);
        }
        continue;
      }

      const stepX = rowDist * (rightRayX - leftRayX) / W;
      const stepY = rowDist * (rightRayY - leftRayY) / W;
      let fx = px + rowDist * leftRayX;
      let fy = py + rowDist * leftRayY;

      // Texture coordinates run in texel space, one texture per repeat. Keeping
      // a separate accumulator avoids a multiply per pixel.
      const tStepX = stepX * TW * (isFloor ? FSCALE : CSCALE);
      const tStepY = stepY * TW * (isFloor ? FSCALE : CSCALE);
      let tx = fx * TW * (isFloor ? FSCALE : CSCALE);
      let ty = fy * TW * (isFloor ? FSCALE : CSCALE);

      // The vertical falloff belongs to the floor: it darkens the carpet right
      // at your feet. Applying it to the ceiling too would darken the panel
      // directly overhead, which is the one thing that must stay bright.
      const vert = 1 - 0.42 * Math.pow(Math.min(1, dy / (H * 0.62)), 1.4);
      const distFall = 1.25 / (1 + rowDist * 0.30);
      const baseB = Math.min(1.12, distFall * vert * flicker);
      const ceilB = Math.min(0.98, distFall * 0.92);
      const addR = fogR * fogMul, addG = fogG * fogMul, addB = fogB * fogMul;

      if (isFloor) {
        let idx = rowIdx;
        for (let x = 0; x < W; x++) {
          const texel = fdata[(((ty | 0) & TMASK) << TSHIFT) + ((tx | 0) & TMASK)];
          let li = 0;
          if (hasLF) {
            const lx = (fx * lfS) | 0, ly = (fy * lfS) | 0;
            if (lx >= 0 && ly >= 0 && lx < lfW && ly < lfH) li = lf[ly * lfW + lx];
          }
          const b = baseB * spot[x] * (0.80 + 0.46 * li);
          let r = ((texel & 255) * b) | 0;
          let g = (((texel >>> 8) & 255) * b) | 0;
          let bl = (((texel >>> 16) & 255) * b) | 0;
          r += addR; g += addG; bl += addB;
          if (r > 255) r = 255; if (g > 255) g = 255; if (bl > 255) bl = 255;
          buf[idx++] = 0xff000000 | (bl << 16) | (g << 8) | r;
          fx += stepX; fy += stepY; tx += tStepX; ty += tStepY;
        }
      } else {
        let idx = rowIdx;
        for (let x = 0; x < W; x++) {
          const cx = fx | 0, cy = fy | 0;
          const lit = cx >= 0 && cy >= 0 && cx < mw && cy < mh && lights[cy * mw + cx] === 1;
          const src = lit ? ldata : cdata;
          const texel = src[(((ty | 0) & TMASK) << TSHIFT) + ((tx | 0) & TMASK)];
          let li = 0;
          if (hasLF) {
            const lx = (fx * lfS) | 0, ly = (fy * lfS) | 0;
            if (lx >= 0 && ly >= 0 && lx < lfW && ly < lfH) li = lf[ly * lfW + lx];
          }
          // subtle pooling between panels; the panels themselves carry the light
          let b = ceilB * spot[x] * (0.80 + 0.28 * li);
          if (lit) {
            // Only the diffuser is a light source. Its luminance (~765) is well
            // above the tile background (~620), so one threshold separates them.
            const lum = (texel & 255) + ((texel >>> 8) & 255) + ((texel >>> 16) & 255);
            if (lum > 700) b = 1.30;
          }
          let r = ((texel & 255) * b) | 0;
          let g = (((texel >>> 8) & 255) * b) | 0;
          let bl = (((texel >>> 16) & 255) * b) | 0;
          r += addR; g += addG; bl += addB;
          if (r > 255) r = 255; if (g > 255) g = 255; if (bl > 255) bl = 255;
          buf[idx++] = 0xff000000 | (bl << 16) | (g << 8) | r;
          fx += stepX; fy += stepY; tx += tStepX; ty += tStepY;
        }
      }
    }

    /* ---------------- walls ---------------- */

    for (let x = 0; x < W; x++) {
      const cameraX = 2 * x / W - 1;
      const rayDirX = dirX + planeX * cameraX;
      const rayDirY = dirY + planeY * cameraX;

      let mapX = px | 0;
      let mapY = py | 0;

      const deltaDistX = Math.abs(1 / (rayDirX || 1e-9));
      const deltaDistY = Math.abs(1 / (rayDirY || 1e-9));

      let stepX, stepY, sideDistX, sideDistY;
      if (rayDirX < 0) { stepX = -1; sideDistX = (px - mapX) * deltaDistX; }
      else { stepX = 1; sideDistX = (mapX + 1 - px) * deltaDistX; }
      if (rayDirY < 0) { stepY = -1; sideDistY = (py - mapY) * deltaDistY; }
      else { stepY = 1; sideDistY = (mapY + 1 - py) * deltaDistY; }

      let side = 0, tile = 0, guard = 0;
      while (guard++ < 400) {
        if (sideDistX < sideDistY) {
          sideDistX += deltaDistX; mapX += stepX; side = 0;
        } else {
          sideDistY += deltaDistY; mapY += stepY; side = 1;
        }
        if (mapX < 0 || mapY < 0 || mapX >= mw || mapY >= mh) { tile = 2; break; }
        const t = map[mapY * mw + mapX];
        if (t !== 0) { tile = t; break; }
      }

      let perp;
      if (side === 0) perp = (mapX - px + (1 - stepX) / 2) / (rayDirX || 1e-9);
      else perp = (mapY - py + (1 - stepY) / 2) / (rayDirY || 1e-9);
      if (!isFinite(perp) || perp < 0.03) perp = 0.03;
      this.z[x] = perp;

      const lineH = S / perp;
      const yTop = horizon + (CAM_H - 1) * S / perp;
      const yBot = horizon + CAM_H * S / perp;

      let drawStart = Math.ceil(yTop);
      let drawEnd = Math.floor(yBot);
      if (drawEnd < 0 || drawStart > H - 1) continue;

      const wallX = side === 0 ? py + perp * rayDirY : px + perp * rayDirX;
      let texXf = wallX - Math.floor(wallX);
      if (side === 0 && rayDirX > 0) texXf = 1 - texXf;
      if (side === 1 && rayDirY < 0) texXf = 1 - texXf;
      const tex = tile === 2 ? Tex.wallB : Tex.wallA;
      const texData = tex.data;
      const WTW = tex.w, WTM = WTW - 1, WTS = Math.log2(WTW) | 0;
      let texX = (texXf * WTW) | 0;
      if (texX < 0) texX = 0; else if (texX > WTM) texX = WTM;

      const fogK = Math.min(1, perp / 12);
      const addR = fogR * fogK * fogK * 0.8;
      const addG = fogG * fogK * fogK * 0.8;
      const addB = fogB * fogK * fogK * 0.8;

      // how much lamp light reaches this piece of wall: sample the field just
      // in front of the hit face, so a wall under a panel lights up and one in
      // a dark stretch stays murky
      let wli = 0;
      if (hasLF) {
        const hx = px + rayDirX * (perp - 0.05);
        const hy = py + rayDirY * (perp - 0.05);
        const lx = (hx * lfS) | 0, ly = (hy * lfS) | 0;
        if (lx >= 0 && ly >= 0 && lx < lfW && ly < lfH) wli = lf[ly * lfW + lx];
      }

      // distant walls must not collapse into black slabs, but near walls must
      // not all clamp to one shade either — that is what makes a corridor look
      // like a flat printed backdrop
      let shade = Math.min(1.0, (1.15 / (1 + perp * 0.30)) * (side === 1 ? 0.86 : 1) * flicker) *
        (0.55 + 0.45 * spot[x]) * (0.74 + 0.30 * wli);

      // Every wall segment repeats the same texture, which reads as one long
      // printed roll. A cheap hash of the segment gives each panel its own
      // tone — the same wall painted at different times.
      const seg = (mapX * 73856093) ^ (mapY * 19349663) ^ (side * 83492791);
      shade *= 0.93 + ((seg >>> 8) & 63) * 0.0022;

      const texStep = WTW / lineH;

      const y0 = drawStart > 0 ? drawStart : 0;
      const y1 = drawEnd < H - 1 ? drawEnd : H - 1;

      // The texture row has to be measured from the first row actually drawn.
      // A near wall is taller than the screen, so y0 sits below the wall's real
      // top; starting from yTop would slide the texture down as you approach.
      let texPos = (y0 - yTop) * texStep;
      let idx = y0 * W + x;

      for (let y = y0; y <= y1; y++) {
        let ty = texPos | 0;
        texPos += texStep;
        ty &= WTM;
        const texel = texData[(ty << WTS) + texX];
        // ceiling lights wash the upper part of the wall; the floor end sits in
        // its own shadow, which gives the panel some form
        const vgrad = 1 + 0.34 * Math.max(0, 0.30 - ty / WTW) -
          0.24 * Math.max(0, (ty - WTW * 0.62) / (WTW * 0.38));
        let b = shade * vgrad;
        let r = ((texel & 255) * b) | 0;
        let g = (((texel >>> 8) & 255) * b) | 0;
        let bl = (((texel >>> 16) & 255) * b) | 0;
        r += addR; g += addG; bl += addB;
        if (r > 255) r = 255; if (g > 255) g = 255; if (bl > 255) bl = 255;
        buf[idx] = 0xff000000 | (bl << 16) | (g << 8) | r;
        idx += W;
      }
    }

    /* ---------------- sprites ---------------- */

    const sprites = scene.sprites || [];
    if (sprites.length) {
      const invDet = 1 / ((planeX * dirY - dirX * planeY) || 1e-9);
      const camX = px, camY = py;
      const list = [];

      for (let i = 0; i < sprites.length; i++) {
        const sp = sprites[i];
        const relX = sp.x - camX, relY = sp.y - camY;
        const tY = invDet * (-planeY * relX + planeX * relY);
        if (tY <= 0.12) continue;
        list.push({ sp: sp, relX: relX, relY: relY, tY: tY });
      }
      list.sort(function (a, b) { return b.tY - a.tY; });

      for (let s = 0; s < list.length; s++) {
        const item = list[s];
        const sp = item.sp;
        if (item.tY > 24) continue;

        const tX = invDet * (dirY * item.relX - dirX * item.relY);
        const screenX = W / 2 + (tX * S) / item.tY;
        const hPx = (sp.h * S) / item.tY;
        const wPx = (sp.w * S) / item.tY;
        const base = sp.base || 0;
        const bottom = horizon + (CAM_H - base) * S / item.tY;
        const top = bottom - hPx;
        const left = screenX - wPx / 2;

        const x0 = Math.max(0, Math.floor(left));
        const x1 = Math.min(W - 1, Math.ceil(left + wPx));
        const y0 = Math.max(0, Math.floor(top));
        const y1 = Math.min(H - 1, Math.ceil(bottom));
        if (x1 < x0 || y1 < y0) continue;

        const tex = sp.tex;
        const tw = tex.w, th = tex.h, data = tex.data;
        const depth = item.tY;
        const fogK = Math.min(0.8, depth / 14);
        const addR = fogR * fogK, addG = fogG * fogK, addB = fogB * fogK;

        for (let x = x0; x <= x1; x++) {
          if (depth >= this.z[x]) continue;
          const u = (((x + 0.5 - left) / wPx) * tw) | 0;
          if (u < 0 || u >= tw) continue;
          const b0 = Math.min(1.1, (1.45 / (1 + depth * 0.34)) * flicker) * (0.62 + 0.38 * spot[x]);

          for (let y = y0; y <= y1; y++) {
            const v = (((y + 0.5 - top) / hPx) * th) | 0;
            if (v < 0 || v >= th) continue;
            const texel = data[v * tw + u];
            const ta = texel >>> 24;
            if (ta < 8) continue;

            let r = texel & 255;
            let g = (texel >>> 8) & 255;
            let bl = (texel >>> 16) & 255;
            let b = b0;

            // emissive pixels: eyes, lamps, door light
            if (r > 185 && g > 175 && bl > 130) b = Math.max(b, 0.95);

            let rr = (r * b + addR) | 0;
            let gg = (g * b + addG) | 0;
            let bb = (bl * b + addB) | 0;
            if (rr > 255) rr = 255; if (gg > 255) gg = 255; if (bb > 255) bb = 255;

            if (ta < 250) {
              // soft edges: the photo cutout dissolves into the corridor
              const a = ta / 255, ia = 1 - a;
              const dst = buf[y * W + x];
              rr = (rr * a + (dst & 255) * ia) | 0;
              gg = (gg * a + ((dst >>> 8) & 255) * ia) | 0;
              bb = (bb * a + ((dst >>> 16) & 255) * ia) | 0;
            }
            buf[y * W + x] = 0xff000000 | (bb << 16) | (gg << 8) | rr;
          }
        }
      }
    }

    /* ---------------- present ---------------- */

    this.bctx.putImageData(this.img, 0, 0);
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.buffer, 0, 0, this.canvas.width, this.canvas.height);
  };

  return Renderer;
})();

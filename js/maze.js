/* ============================================================
   Level generation + pathfinding
   map: 0 = free, 1 = wall A, 2 = wall B
   ============================================================ */
window.Maze = (function () {
  'use strict';

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rnd) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = (rnd() * (i + 1)) | 0;
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  /* ---------- generation ---------- */

  function generate(w, h, seed) {
    w = w | 1; h = h | 1;
    const rnd = mulberry32(seed);
    const map = new Uint8Array(w * h).fill(1);
    const at = (x, y) => y * w + x;

    // --- carve a perfect maze on odd cells ---
    const stack = [[1, 1]];
    map[at(1, 1)] = 0;
    const dirs = [[0, -2], [0, 2], [-2, 0], [2, 0]];

    while (stack.length) {
      const cur = stack[stack.length - 1];
      const x = cur[0], y = cur[1];
      const options = [];
      for (let i = 0; i < 4; i++) {
        const nx = x + dirs[i][0], ny = y + dirs[i][1];
        if (nx > 0 && ny > 0 && nx < w - 1 && ny < h - 1 && map[at(nx, ny)] === 1) {
          options.push(dirs[i]);
        }
      }
      if (!options.length) { stack.pop(); continue; }
      const d = options[(rnd() * options.length) | 0];
      map[at(x + d[0] / 2, y + d[1] / 2)] = 0;
      map[at(x + d[0], y + d[1])] = 0;
      stack.push([x + d[0], y + d[1]]);
    }

    // --- punch extra openings: loops are survival ---
    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        if (map[at(x, y)] !== 1) continue;
        if ((x % 2 === 1) === (y % 2 === 1)) continue; // only walls between two cells
        if (rnd() < 0.32) map[at(x, y)] = 0;
      }
    }

    // --- carve a few "rooms" (wider backrooms areas) ---
    const rooms = 5 + ((rnd() * 4) | 0);
    for (let k = 0; k < rooms; k++) {
      const rw = 3 + 2 * ((rnd() * 2) | 0);
      const rh = 3 + 2 * ((rnd() * 2) | 0);
      const rx = 1 + ((rnd() * ((w - rw - 1) / 2)) | 0) * 2;
      const ry = 1 + ((rnd() * ((h - rh - 1) / 2)) | 0) * 2;
      for (let y = ry; y < ry + rh && y < h - 1; y++) {
        for (let x = rx; x < rx + rw && x < w - 1; x++) {
          map[at(x, y)] = 0;
        }
      }
    }

    // --- random pillars inside rooms for flavour ---
    for (let k = 0; k < 14; k++) {
      const x = 2 + ((rnd() * (w - 4)) | 0);
      const y = 2 + ((rnd() * (h - 4)) | 0);
      if (map[at(x, y)] !== 0) continue;
      let open = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (map[at(x + dx, y + dy)] === 0) open++;
      }
      if (open >= 8) map[at(x, y)] = 1;
    }

    // --- ensure borders are solid ---
    for (let x = 0; x < w; x++) { map[at(x, 0)] = 1; map[at(x, h - 1)] = 1; }
    for (let y = 0; y < h; y++) { map[at(0, y)] = 1; map[at(w - 1, y)] = 1; }

    // --- wall texture variants + ceiling lights ---
    const lights = new Uint8Array(w * h);
    for (let i = 0; i < map.length; i++) {
      if (map[i] === 1) {
        map[i] = rnd() < 0.5 ? 1 : 2;
      }
    }
    // Fluorescent panels on a dropped-ceiling grid: one fixture per 2x2 block,
    // placed in the open cell nearest the block centre. Dense enough that every
    // corridor has visible panels, never two adjacent.
    for (let by = 0; by < h; by += 2) {
      for (let bx = 0; bx < w; bx += 2) {
        const ccx = bx + 0.5, ccy = by + 0.5;
        let bestI = -1, bestD = 1e9;
        for (let y = by; y < Math.min(by + 2, h); y++) {
          for (let x = bx; x < Math.min(bx + 2, w); x++) {
            const i = y * w + x;
            if (map[i] !== 0) continue;
            const d = (x - ccx) * (x - ccx) + (y - ccy) * (y - ccy);
            if (d < bestD) { bestD = d; bestI = i; }
          }
        }
        if (bestI >= 0) lights[bestI] = 1;
      }
    }

    const lf = buildLightField(w, h, lights, 4);
    return {
      w: w, h: h, map: map, lights: lights, seed: seed,
      lightField: lf.field, lfW: lf.w, lfH: lf.h, lfS: 4
    };
  }

  /* ---------- light field ----------
     A soft pool of light under every fluorescent panel, sampled by the
     renderer to brighten the floor and walls near a lamp. Built by splatting
     each lamp into a 4x-per-cell grid and blurring it, so the falloff is
     smooth and costs the renderer a single lookup. */

  function boxBlur(src, w, h, radius, horizontal) {
    const out = new Float32Array(src.length);
    const span = radius * 2 + 1;
    if (horizontal) {
      for (let y = 0; y < h; y++) {
        const row = y * w;
        let sum = 0;
        for (let i = -radius; i <= radius; i++) {
          sum += src[row + Math.min(w - 1, Math.max(0, i))];
        }
        for (let x = 0; x < w; x++) {
          out[row + x] = sum / span;
          sum -= src[row + Math.min(w - 1, Math.max(0, x - radius))];
          sum += src[row + Math.min(w - 1, Math.max(0, x + radius + 1))];
        }
      }
    } else {
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let i = -radius; i <= radius; i++) {
          sum += src[Math.min(h - 1, Math.max(0, i)) * w + x];
        }
        for (let y = 0; y < h; y++) {
          out[y * w + x] = sum / span;
          sum -= src[Math.min(h - 1, Math.max(0, y - radius)) * w + x];
          sum += src[Math.min(h - 1, Math.max(0, y + radius + 1)) * w + x];
        }
      }
    }
    return out;
  }

  function buildLightField(w, h, lights, S) {
    const fw = w * S, fh = h * S;
    let a = new Float32Array(fw * fh);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (lights[y * w + x] !== 1) continue;
        const cx = x * S + (S >> 1), cy = y * S + (S >> 1);
        a[cy * fw + cx] = 1;
        a[cy * fw + cx - 1] = 1;
        a[(cy - 1) * fw + cx] = 1;
        a[(cy - 1) * fw + cx - 1] = 1;
      }
    }
    a = boxBlur(a, fw, fh, 3, true);
    a = boxBlur(a, fw, fh, 3, false);
    a = boxBlur(a, fw, fh, 3, true);
    a = boxBlur(a, fw, fh, 3, false);

    let mx = 0;
    for (let i = 0; i < a.length; i++) if (a[i] > mx) mx = a[i];
    if (mx > 0) for (let i = 0; i < a.length; i++) a[i] /= mx;
    return { field: a, w: fw, h: fh };
  }

  /* ---------- BFS distance field ---------- */

  function bfs(level, sx, sy) {
    const w = level.w, h = level.h, map = level.map;
    const dist = new Int32Array(w * h).fill(-1);
    const queue = new Int32Array(w * h);
    const start = sy * w + sx;
    if (sx < 0 || sy < 0 || sx >= w || sy >= h || map[start] !== 0) return dist;

    let head = 0, tail = 0;
    dist[start] = 0;
    queue[tail++] = start;

    while (head < tail) {
      const c = queue[head++];
      const d = dist[c] + 1;
      const x = c % w;
      if (x > 0 && map[c - 1] === 0 && dist[c - 1] < 0) { dist[c - 1] = d; queue[tail++] = c - 1; }
      if (x < w - 1 && map[c + 1] === 0 && dist[c + 1] < 0) { dist[c + 1] = d; queue[tail++] = c + 1; }
      if (c - w >= 0 && map[c - w] === 0 && dist[c - w] < 0) { dist[c - w] = d; queue[tail++] = c - w; }
      if (c + w < w * h && map[c + w] === 0 && dist[c + w] < 0) { dist[c + w] = d; queue[tail++] = c + w; }
    }
    return dist;
  }

  function openCells(level) {
    const out = [];
    for (let i = 0; i < level.map.length; i++) {
      if (level.map[i] === 0) out.push(i);
    }
    return out;
  }

  /* ---------- line of sight ---------- */

  function lineOfSight(level, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    const steps = Math.ceil(dist / 0.12);
    const w = level.w, h = level.h, map = level.map;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = x0 + dx * t, y = y0 + dy * t;
      const cx = x | 0, cy = y | 0;
      if (cx < 0 || cy < 0 || cx >= w || cy >= h) return false;
      if (map[cy * w + cx] !== 0) return false;
    }
    return true;
  }

  return {
    generate: generate,
    bfs: bfs,
    openCells: openCells,
    lineOfSight: lineOfSight,
    mulberry32: mulberry32
  };
})();

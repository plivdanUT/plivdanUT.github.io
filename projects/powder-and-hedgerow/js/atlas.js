'use strict';
// Shared pixel-art map plate renderer, live Staff Map (K), and After-Battle Atlas (end screen).
// Strictly read-only on Sim and General: never mutates sim state, never calls sim.rand(),
// and never alters General timing or decisions.

const ATLAS_PAL = {
  grass: [224, 210, 177],
  meadow: [220, 207, 173],
  tall: [213, 201, 166],
  wheat: [228, 212, 162],
  wheatHatch: [211, 193, 139],
  plough: [209, 191, 155],
  ploughHatch: [192, 173, 136],
  mud: [195, 181, 155],
  mudDot: [178, 164, 138],
  yard: [215, 203, 175],
  wood: [196, 202, 161],
  woodDot: [152, 162, 118],
  woodShad: [132, 142, 100],
  road: [239, 229, 203],
  roadEdge: [138, 118, 88],
  water: [154, 180, 188],
  waterEdge: [104, 130, 140],
  waterRip: [176, 198, 206],
  contourMin: [164, 142, 108],
  contourMaj: [138, 116, 84],
  hedge: [88, 102, 62],
  wall: [92, 82, 70],
  fence: [136, 114, 86],
  palisade: [78, 56, 38],
  parapet: [104, 96, 84],
  bldgFill: [128, 78, 56],
  bldgEdge: [54, 40, 28],
};

function atlasBlend(data, q, rgb, a) {
  const ia = 1 - a;
  data[q] = (data[q] * ia + rgb[0] * a) | 0;
  data[q + 1] = (data[q + 1] * ia + rgb[1] * a) | 0;
  data[q + 2] = (data[q + 2] * ia + rgb[2] * a) | 0;
}

function atlasSet(data, q, rgb) {
  data[q] = rgb[0];
  data[q + 1] = rgb[1];
  data[q + 2] = rgb[2];
  data[q + 3] = 255;
}

// Bake a quiet, period-like parchment map plate once per battle from GameMap arrays.
// Returns { canvas, data, w, h, ms } (canvas is null in headless Node environments).
function bakeMapPlate(map, w, h) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  w = Math.max(32, Math.round(w));
  h = Math.max(32, Math.round(h));
  const total = w * h;
  const data = new Uint8ClampedArray(total * 4);
  const hbuf = new Float32Array(total);
  const gbuf = new Uint8Array(total);
  const bands = new Int16Array(total);
  const W = map.W, H = map.H, hw = map.hw, mh = map.h, mg = map.g, mob = map.ob;
  const sx = W / w, sz = H / h;
  const maxWX = W - 0.01, maxWZ = H - 0.01;
  const snow = !!(map.cfg && map.cfg.snow);

  // Hoist enum integers and flat RGB LUTs to avoid global/object lookups in the per-pixel loop.
  const G_GRASS = G.GRASS, G_MEADOW = G.MEADOW, G_TALL = G.TALL, G_WHEAT = G.WHEAT;
  const G_PLOUGH = G.PLOUGH, G_MUD = G.MUD, G_ROAD = G.ROAD, G_WATER = G.WATER;
  const G_YARD = G.YARD, G_WOOD = G.WOOD;
  const P = ATLAS_PAL;
  const lutR = new Uint8Array(10), lutG = new Uint8Array(10), lutB = new Uint8Array(10);
  const setLut = (k, c) => { lutR[k] = c[0]; lutG[k] = c[1]; lutB[k] = c[2]; };
  setLut(G_GRASS, P.grass); setLut(G_MEADOW, P.meadow); setLut(G_TALL, P.meadow);
  setLut(G_WHEAT, P.wheat); setLut(G_PLOUGH, P.plough); setLut(G_MUD, P.mud);
  setLut(G_ROAD, P.road); setLut(G_WATER, P.water); setLut(G_YARD, P.yard); setLut(G_WOOD, P.wood);

  // 1. Sample ground type and bilinear elevation from map.h.
  let minH = 1e9, maxH = -1e9;
  for (let py = 0; py < h; py++) {
    let wz = (py + 0.5) * sz;
    if (wz > maxWZ) wz = maxWZ;
    const zi = wz | 0, fz = wz - zi, ifz = 1 - fz;
    const rowOff = py * w, hRow = zi * hw, gRow = zi * W;
    for (let px = 0; px < w; px++) {
      let wx = (px + 0.5) * sx;
      if (wx > maxWX) wx = maxWX;
      const xi = wx | 0, fx = wx - xi;
      const ho = hRow + xi;
      const hTop = mh[ho] + (mh[ho + 1] - mh[ho]) * fx;
      const hBot = mh[ho + hw] + (mh[ho + hw + 1] - mh[ho + hw]) * fx;
      const hv = hTop * ifz + hBot * fz;
      const idx = rowOff + px;
      hbuf[idx] = hv;
      const g = mg[gRow + xi];
      gbuf[idx] = g;
      if (g !== G_WATER) {
        if (hv < minH) minH = hv;
        if (hv > maxH) maxH = hv;
      }
    }
  }
  const span = maxH - minH > 0.5 ? maxH - minH : 0.5;
  const invStep = 1 / (span > 10 ? 2.0 : span > 5 ? 1.5 : 1.0);
  for (let i = 0; i < total; i++) bands[i] = Math.floor(hbuf[i] * invStep);

  // 2. Base parchment fill, quiet terrain textures, subtle hill-shading, contours and graticule.
  const cMajR = P.contourMaj[0], cMajG = P.contourMaj[1], cMajB = P.contourMaj[2];
  const cMinR = P.contourMin[0], cMinG = P.contourMin[1], cMinB = P.contourMin[2];
  const rdER = P.roadEdge[0], rdEG = P.roadEdge[1], rdEB = P.roadEdge[2];
  const wER = P.waterEdge[0], wEG = P.waterEdge[1], wEB = P.waterEdge[2];
  const wRipR = P.waterRip[0], wRipG = P.waterRip[1], wRipB = P.waterRip[2];
  const whHR = P.wheatHatch[0], whHG = P.wheatHatch[1], whHB = P.wheatHatch[2];
  const plHR = P.ploughHatch[0], plHG = P.ploughHatch[1], plHB = P.ploughHatch[2];
  const mdDR = P.mudDot[0], mdDG = P.mudDot[1], mdDB = P.mudDot[2];
  const tlR = P.tall[0], tlG = P.tall[1], tlB = P.tall[2];
  const wdDR = P.woodDot[0], wdDG = P.woodDot[1], wdDB = P.woodDot[2];
  const wdSR = P.woodShad[0], wdSG = P.woodShad[1], wdSB = P.woodShad[2];

  for (let py = 0; py < h; py++) {
    const wz = (py + 0.5) * sz;
    const gratZ = (wz % 64) < sz;
    const rowOff = py * w;
    const hasU = py > 0, hasD = py + 1 < h;
    const by6 = (py / 6) | 0, cy6 = py - by6 * 6;
    for (let px = 0; px < w; px++) {
      const idx = rowOff + px;
      const g = gbuf[idx];
      let r = lutR[g], gr = lutG[g], b = lutB[g];
      if (g === G_WHEAT && (py & 3) === 0) { r = whHR; gr = whHG; b = whHB; }
      else if (g === G_PLOUGH && ((px + py) & 3) === 0) { r = plHR; gr = plHG; b = plHB; }
      else if (g === G_TALL && ((px + py) & 3) === 0) { r = tlR; gr = tlG; b = tlB; }
      else if (g === G_MUD && ((px * 3 + py * 5) & 7) === 0) { r = mdDR; gr = mdDG; b = mdDB; }
      else if (g === G_WATER && (py & 3) === 1 && ((px + py * 3) & 7) < 3) { r = wRipR; gr = wRipG; b = wRipB; }

      if (snow && g !== G_WATER && g !== G_ROAD) {
        r = (r * 0.72 + 64.4) | 0;
        gr = (gr * 0.72 + 63.6) | 0;
        b = (b * 0.72 + 60.5) | 0;
      }

      const hasL = px > 0, hasR = px + 1 < w;
      if (g !== G_WATER) {
        const h0 = hbuf[idx];
        const hL = hasL ? hbuf[idx - 1] : h0;
        const hR = hasR ? hbuf[idx + 1] : h0;
        const hU = hasU ? hbuf[idx - w] : h0;
        const hD = hasD ? hbuf[idx + w] : h0;
        let sh = 1 - ((hR - hL) + (hD - hU)) * 0.045;
        if (sh < 0.91) sh = 0.91; else if (sh > 1.07) sh = 1.07;
        r = (r * sh) | 0; if (r > 255) r = 255;
        gr = (gr * sh) | 0; if (gr > 255) gr = 255;
        b = (b * sh) | 0; if (b > 255) b = 255;
      }

      if (g === G_WOOD) {
        const bx6 = (px / 6) | 0;
        const ddx = (px - bx6 * 6) - ((bx6 * 7 + by6 * 13) & 3);
        const ddy = cy6 - ((bx6 * 11 + by6 * 5) & 3);
        if (ddx === 0 && ddy === 0) { r = wdDR; gr = wdDG; b = wdDB; }
        else if (ddx === 1 && ddy === 1) { r = wdSR; gr = wdSG; b = wdSB; }
      }

      if (g !== G_WATER && g !== G_ROAD && (gratZ || (((px + 0.5) * sx) % 64) < sx)) {
        r = r > 6 ? r - 6 : 0; gr = gr > 6 ? gr - 6 : 0; b = b > 5 ? b - 5 : 0;
      }

      if (g === G_WATER) {
        if ((hasL && gbuf[idx - 1] !== G_WATER) || (hasR && gbuf[idx + 1] !== G_WATER) ||
            (hasU && gbuf[idx - w] !== G_WATER) || (hasD && gbuf[idx + w] !== G_WATER)) {
          r = wER; gr = wEG; b = wEB;
        }
      } else if (g === G_ROAD) {
        if ((hasL && gbuf[idx - 1] !== G_ROAD && gbuf[idx - 1] !== G_WATER) ||
            (hasR && gbuf[idx + 1] !== G_ROAD && gbuf[idx + 1] !== G_WATER) ||
            (hasU && gbuf[idx - w] !== G_ROAD && gbuf[idx - w] !== G_WATER) ||
            (hasD && gbuf[idx + w] !== G_ROAD && gbuf[idx + w] !== G_WATER)) {
          r = (r * 0.28 + rdER * 0.72) | 0;
          gr = (gr * 0.28 + rdEG * 0.72) | 0;
          b = (b * 0.28 + rdEB * 0.72) | 0;
        }
      } else {
        const b0 = bands[idx];
        const bR = hasR ? bands[idx + 1] : b0;
        const bD = hasD ? bands[idx + w] : b0;
        if (b0 !== bR || b0 !== bD) {
          const m = b0 > bR ? (b0 > bD ? b0 : bD) : (bR > bD ? bR : bD);
          if ((m & 1) === 0) {
            r = (r * 0.32 + cMajR * 0.68) | 0;
            gr = (gr * 0.32 + cMajG * 0.68) | 0;
            b = (b * 0.32 + cMajB * 0.68) | 0;
          } else {
            r = (r * 0.56 + cMinR * 0.44) | 0;
            gr = (gr * 0.56 + cMinG * 0.44) | 0;
            b = (b * 0.56 + cMinB * 0.44) | 0;
          }
        }
      }

      const q = idx << 2;
      data[q] = r; data[q + 1] = gr; data[q + 2] = b; data[q + 3] = 255;
    }
  }

  // 3. Downhill crest / ridge ticks (hachures) along major contours.
  for (let py = 2; py < h - 2; py++) {
    const rowOff = py * w;
    for (let px = 2; px < w - 2; px++) {
      const idx = rowOff + px;
      const g = gbuf[idx];
      if (g === G_WATER || g === G_ROAD) continue;
      const b0 = bands[idx], bR = bands[idx + 1], bD = bands[idx + w];
      if (b0 === bR && b0 === bD) continue;
      const m = b0 > bR ? (b0 > bD ? b0 : bD) : (bR > bD ? bR : bD);
      if ((m & 1) !== 0) continue;
      if (((px + py * 3) % 7) !== 0) continue;
      const gx = hbuf[idx + 1] - hbuf[idx - 1];
      const gz = hbuf[idx + w] - hbuf[idx - w];
      const gm2 = gx * gx + gz * gz;
      if (gm2 < 0.0064) continue;
      const gm = Math.sqrt(gm2);
      const ux = -gx / gm, uz = -gz / gm;
      const steps = gm > 0.35 ? 3 : 2;
      for (let k = 1; k <= steps; k++) {
        const tx = Math.round(px + ux * k), ty = Math.round(py + uz * k);
        if (tx < 1 || ty < 1 || tx >= w - 1 || ty >= h - 1) break;
        const ti = ty * w + tx;
        const tg = gbuf[ti];
        if (tg === G_WATER || tg === G_ROAD) break;
        const tq = ti << 2;
        const a = k === 1 ? 0.62 : 0.42, ia = 1 - a;
        data[tq] = (data[tq] * ia + cMajR * a) | 0;
        data[tq + 1] = (data[tq + 1] * ia + cMajG * a) | 0;
        data[tq + 2] = (data[tq + 2] * ia + cMajB * a) | 0;
      }
    }
  }

  // 4. Obstacles directly from map.ob (hedges, stone walls, fences, palisades, parapets).
  const OB_H = OB.HEDGE, OB_W = OB.WALL, OB_F = OB.FENCE, OB_P = OB.PALISADE, OB_PP = OB.PARAPET;
  const kx = w / W, kz = h / H;
  for (let cz = 0; cz < H; cz++) {
    const mRow = cz * W;
    const py = Math.min(h - 1, ((cz + 0.5) * kz) | 0);
    const pRow = py * w;
    for (let cx = 0; cx < W; cx++) {
      const o = mob[mRow + cx];
      if (!o) continue;
      if (o !== OB_H && o !== OB_W && o !== OB_F && o !== OB_P && o !== OB_PP) continue;
      const px = Math.min(w - 1, ((cx + 0.5) * kx) | 0);
      const q = (pRow + px) << 2;
      if (o === OB_H) atlasSet(data, q, P.hedge);
      else if (o === OB_W) atlasSet(data, q, P.wall);
      else if (o === OB_F) { if (((cx + cz) & 1) === 0) atlasBlend(data, q, P.fence, 0.85); }
      else if (o === OB_P) atlasSet(data, q, P.palisade);
      else atlasSet(data, q, P.parapet);
    }
  }

  // 5. Bridges: clear road deck with crisp sepia parapet lines.
  for (const br of (map.bridges || [])) {
    const len = br.half || 6, bw = (br.k && br.k.hw) ? br.k.hw : 2.5;
    const ux = br.ux || Math.sin(br.yaw || 0), uz = br.uz || Math.cos(br.yaw || 0);
    const lx = -uz, lz = ux;
    const x0 = Math.max(0, Math.floor((br.x - len - bw - 2) * kx));
    const x1 = Math.min(w - 1, Math.ceil((br.x + len + bw + 2) * kx));
    const y0 = Math.max(0, Math.floor((br.z - len - bw - 2) * kz));
    const y1 = Math.min(h - 1, Math.ceil((br.z + len + bw + 2) * kz));
    for (let py = y0; py <= y1; py++) {
      const wz = (py + 0.5) * sz;
      for (let px = x0; px <= x1; px++) {
        const wx = (px + 0.5) * sx;
        const dx = wx - br.x, dz = wz - br.z;
        const al = Math.abs(dx * ux + dz * uz), lat = Math.abs(dx * lx + dz * lz);
        if (al <= len + 0.5 && lat <= bw + 0.9) {
          const q = (py * w + px) * 4;
          atlasSet(data, q, lat > bw - 0.5 ? P.bldgEdge : P.road);
        }
      }
    }
  }

  // 6. Buildings: rotated dark-umber footprints with ink outline from map.buildings.
  for (const b of (map.buildings || [])) {
    const cs = Math.cos(b.yaw || 0), sn = Math.sin(b.yaw || 0);
    const bhw = Math.max(1.5, b.hw || 3), bhd = Math.max(1.5, b.hd || 2.5);
    const rad = Math.hypot(bhw, bhd) + 1.8;
    const x0 = Math.max(0, Math.floor((b.x - rad) * kx));
    const x1 = Math.min(w - 1, Math.ceil((b.x + rad) * kx));
    const y0 = Math.max(0, Math.floor((b.z - rad) * kz));
    const y1 = Math.min(h - 1, Math.ceil((b.z + rad) * kz));
    const padX = sx * 0.95, padZ = sz * 0.95;
    for (let py = y0; py <= y1; py++) {
      const wz = (py + 0.5) * sz;
      for (let px = x0; px <= x1; px++) {
        const wx = (px + 0.5) * sx;
        const dx = wx - b.x, dz = wz - b.z;
        const lx = Math.abs(dx * cs - dz * sn), lz = Math.abs(dx * sn + dz * cs);
        if (lx <= bhw + padX && lz <= bhd + padZ) {
          const q = (py * w + px) * 4;
          const inside = lx <= bhw && lz <= bhd;
          atlasSet(data, q, inside ? P.bldgFill : P.bldgEdge);
        }
      }
    }
  }

  let canvas = null;
  if (typeof document !== 'undefined') {
    canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const c = canvas.getContext('2d');
    const im = c.createImageData(w, h);
    im.data.set(data);
    c.putImageData(im, 0, 0);
  }
  const ms = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
  return { canvas, data, w, h, ms };
}

// ---------------------------------------------------------------------------
// 2D Tapered Pixel Staff-Map Arrow (same style as UI.arrow: Chaikin + square stamps + fillTri)
// Variants: 'main' (broad solid), 'turn' (dashed), 'feint' (thin dotted), 'ghost' (expected reply)
// ---------------------------------------------------------------------------
function drawMapArrow(c, pts, col, opt = {}) {
  if (!pts || pts.length < 2) return;
  let ctrl = pts;
  if (ctrl.length === 2 && opt.curve) {
    const a = ctrl[0], b = ctrl[1];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    ctrl = [a, [(a[0] + b[0]) * 0.5 - (dy / l) * opt.curve, (a[1] + b[1]) * 0.5 + (dx / l) * opt.curve], b];
  }
  const sm = chaikin(ctrl, 2);
  const n = sm.length;
  const cum = new Float32Array(n);
  let total = 0;
  for (let i = 1; i < n; i++) {
    total += Math.hypot(sm[i][0] - sm[i - 1][0], sm[i][1] - sm[i - 1][1]);
    cum[i] = total;
  }
  if (total < 6) return;

  const kind = opt.kind || 'main';
  const w0 = opt.w0 !== undefined ? opt.w0 : (kind === 'main' ? 1.8 : kind === 'turn' ? 1.5 : kind === 'feint' ? 1.1 : 1.4);
  const w1 = opt.w1 !== undefined ? opt.w1 : (kind === 'main' ? 4.8 : kind === 'turn' ? 3.2 : kind === 'feint' ? 2.0 : 2.8);
  const head = opt.head !== undefined ? opt.head : (kind === 'main' ? 7.5 : kind === 'turn' ? 5.8 : kind === 'feint' ? 4.6 : 5.2);
  const dash = opt.dash !== undefined ? opt.dash : (kind === 'turn' ? 7 : kind === 'feint' ? 2 : kind === 'ghost' ? 4 : 0);
  const gap = opt.gap !== undefined ? opt.gap : (kind === 'turn' ? 4 : kind === 'feint' ? 4 : kind === 'ghost' ? 4 : 0);
  const alpha = opt.alpha !== undefined ? opt.alpha : (kind === 'ghost' ? 0.55 : 1);
  const outCol = opt.ink || (kind === 'ghost' ? '#5c4b3c' : INK);
  const shaftEnd = Math.max(2, total - head * 0.65);

  // Tangent near the arrowhead.
  const end = sm[n - 1];
  let pi = n - 2;
  while (pi > 0 && total - cum[pi] < Math.min(10, total * 0.35)) pi--;
  const prev = sm[pi];
  const dx = end[0] - prev[0], dy = end[1] - prev[1], l = Math.hypot(dx, dy) || 1;
  const ux = dx / l, uy = dy / l;
  const hw = head * 0.72;
  const bx = end[0] - ux * head, by = end[1] - uy * head;
  const tip = [end[0], end[1]];
  const L = [bx - uy * hw, by + ux * hw];
  const R = [bx + uy * hw, by - ux * hw];

  const stamp = (extra, color) => {
    c.fillStyle = color;
    const period = dash + gap;
    let si = 0;
    for (let s = 0; s <= shaftEnd; s += 1) {
      if (dash > 0 && (s % period) >= dash) continue;
      while (si < n - 2 && cum[si + 1] < s) si++;
      const segL = Math.max(1e-4, cum[si + 1] - cum[si]);
      const t = clamp((s - cum[si]) / segL, 0, 1);
      const px = lerp(sm[si][0], sm[si + 1][0], t);
      const py = lerp(sm[si][1], sm[si + 1][1], t);
      const f = s / Math.max(1, shaftEnd);
      const w = Math.max(1, Math.round(lerp(w0, w1, f) + extra));
      c.fillRect(Math.round(px - w / 2), Math.round(py - w / 2), w, w);
    }
  };

  if (alpha < 1) { c.save(); c.globalAlpha = alpha; }
  if (!opt.noOutline) {
    stamp(2, outCol);
    c.fillStyle = outCol;
    const tipO = [tip[0] + ux * 1.4, tip[1] + uy * 1.4];
    const LO = [L[0] - uy * 1.3 - ux * 1.0, L[1] + ux * 1.3 - uy * 1.0];
    const RO = [R[0] + uy * 1.3 - ux * 1.0, R[1] - ux * 1.3 - uy * 1.0];
    fillTri(c, tipO, LO, RO);
  }
  stamp(0, col);
  c.fillStyle = col;
  fillTri(c, tip, L, R);
  if (alpha < 1) c.restore();
}

// ---------------------------------------------------------------------------
// Pixel-art Napoleonic unit symbols by formation (zero anti-aliased vector strokes)
// ---------------------------------------------------------------------------
function drawUnitSymbol(c, sx, sy, dir, side, cat, form, isGuard, routing) {
  const cx = Math.round(sx), cy = Math.round(sy);
  const col = routing ? '#a89678' : SIDE_COL[side];
  const hi = routing ? PAPER3 : (isGuard ? '#f0c848' : SIDE_LIGHT[side]);
  const fx = Math.sin(dir), fz = Math.cos(dir);
  const lx = Math.cos(dir), lz = -Math.sin(dir);

  // Skirmish screen: spread 2x2 pixel dots along frontage.
  if (cat === 'inf' && form === 'skirmish') {
    for (const off of [-4.5, -1.5, 1.5, 4.5]) {
      const px = Math.round(cx + lx * off), py = Math.round(cy + lz * off);
      c.fillStyle = INK; c.fillRect(px - 1, py - 1, 3, 3);
      c.fillStyle = col; c.fillRect(px, py, 2, 2);
    }
    return;
  }

  // Artillery battery: classic Napoleonic V/chevron facing dir, or compact limbered mark.
  if (cat === 'art') {
    if (form === 'limbered') {
      c.fillStyle = INK; c.fillRect(cx - 3, cy - 2, 6, 4);
      c.fillStyle = col; c.fillRect(cx - 2, cy - 1, 4, 2);
      c.fillStyle = '#f0c848'; c.fillRect(cx, cy - 1, 1, 2);
      return;
    }
    // Two diverging gun trails forming a crisp pixel chevron pointing along dir.
    const pts = [];
    for (let k = 0; k <= 4; k++) {
      const fwd = 2 - k;
      const lat = k * 0.85;
      pts.push([Math.round(cx + fx * fwd + lx * lat), Math.round(cy + fz * fwd + lz * lat)]);
      pts.push([Math.round(cx + fx * fwd - lx * lat), Math.round(cy + fz * fwd - lz * lat)]);
    }
    c.fillStyle = INK;
    for (const [px, py] of pts) c.fillRect(px - 1, py - 1, 3, 3);
    c.fillStyle = col;
    for (const [px, py] of pts) c.fillRect(px, py, 1, 1);
    c.fillStyle = '#f0c848';
    c.fillRect(Math.round(cx + fx * 1.5), Math.round(cy + fz * 1.5), 1, 1);
    return;
  }

  // Formed infantry (line, column, square, wall) & cavalry (line/column with diagonal slash).
  let hw = 4.6, hd = 1.6;
  if (cat === 'cav') {
    if (form === 'column') { hw = 2.0; hd = 3.8; }
    else { hw = 4.2; hd = 2.2; }
  } else if (form === 'column') {
    hw = 2.1; hd = 3.8;
  } else if (form === 'square') {
    hw = 3.1; hd = 3.1;
  } else {
    hw = 4.8; hd = 1.6;
  }
  const rad = Math.ceil(Math.hypot(hw, hd)) + 2;
  const outlineCol = isGuard && !routing ? '#523810' : INK;

  for (let dy = -rad; dy <= rad; dy++) {
    for (let dx = -rad; dx <= rad; dx++) {
      const u = dx * lx + dy * lz;
      const v = dx * fx + dy * fz;
      const au = Math.abs(u), av = Math.abs(v);
      if (au > hw + 1.05 || av > hd + 1.05) continue;
      let fill = null;
      if (au > hw || av > hd) {
        fill = outlineCol;
      } else if (routing && ((dx + dy) & 1) === 0) {
        fill = SIDE_COL[side];
      } else if (form === 'square' && au < hw - 1.35 && av < hd - 1.35) {
        fill = PAPER3;
      } else if (cat === 'cav' && Math.abs((u / hw) - (v / hd)) < 0.36) {
        fill = PAPER3;
      } else if (isGuard && !routing && (au > hw - 0.85 || av > hd - 0.85)) {
        fill = '#f0c848';
      } else if (form === 'column' && cat === 'inf' && Math.abs(v) < 0.55) {
        fill = hi;
      } else {
        fill = col;
      }
      c.fillStyle = fill;
      c.fillRect(cx + dx, cy + dy, 1, 1);
    }
  }
  // Tiny front-facing pip on line/column/cav so orientation reads at a glance.
  if (form !== 'square' && !routing) {
    const px = Math.round(cx + fx * (hd + 1.4)), py = Math.round(cy + fz * (hd + 1.4));
    c.fillStyle = isGuard ? '#f0c848' : INK;
    c.fillRect(px, py, 1, 1);
  }
}

function drawPixelLine(c, x0, y0, x1, y1, col, dash = 0, gap = 0) {
  const st = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  const per = dash + gap;
  c.fillStyle = col;
  for (let i = 0; i <= st; i++) {
    if (dash > 0 && (i % per) >= dash) continue;
    c.fillRect(Math.round(lerp(x0, x1, i / st)), Math.round(lerp(y0, y1, i / st)), 1, 1);
  }
}

function drawPixelRing(c, cx, cy, r, col) {
  c.fillStyle = col;
  const steps = Math.max(12, Math.round(r * 7));
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * TAU;
    c.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1);
  }
}

function atlasWrap(s, maxW, maxLines = 3) {
  const clean = cleanAscii(s).trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (textW(next) <= maxW) { cur = next; continue; }
    if (cur) lines.push(cur);
    if (lines.length >= maxLines) { cur = ''; break; }
    cur = w;
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length) {
    let last = lines[lines.length - 1];
    if (textW(last) > maxW) {
      while (last.length > 3 && textW(last + '..') > maxW) last = last.slice(0, -1);
      lines[lines.length - 1] = last.trimEnd() + '..';
    }
  }
  return lines;
}

function atlasTrunc(s, maxW) {
  let out = cleanAscii(s).trim();
  if (textW(out) <= maxW) return out;
  while (out.length > 3 && textW(out + '..') > maxW) out = out.slice(0, -1);
  return out.trimEnd() + '..';
}

function capFirst(s) {
  const t = cleanAscii(s).trim();
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}

function formatOpponentVerdict(G) {
  if (!G || !G.opp) return 'No staff assessment recorded.';
  const O = G.opp;
  const c = O.c || {}, p = O.prior || { hold: 1.4, reinforce: 1.4, counter: 0.6, assault: 0.6 };
  const obs = Math.abs((c.hold || 0) - p.hold) + Math.abs((c.reinforce || 0) - p.reinforce) +
    Math.abs((c.counter || 0) - p.counter) + Math.abs((c.assault || 0) - p.assault);
  const kinds = ['reinforce', 'hold', 'counter', 'assault'];
  let best = 'hold', bw = -1;
  for (const k of kinds) { const w = O.weight(k); if (w > bw) { bw = w; best = k; } }
  const pct = Math.round(bw * 100);
  if (obs < 0.05) return 'Held steady; too brief to judge.';
  const baitObs = O.bait && O.bait0 && (Math.abs(O.bait[0] - O.bait0[0]) + Math.abs(O.bait[1] - O.bait0[1]) > 0.05);
  const baitTag = baitObs ? (O.baitP() >= 0.55 ? '; took feint' : '; saw feint') : '';
  if (best === 'reinforce') return `Reinforces threats promptly (${pct}%)${baitTag}.`;
  if (best === 'counter') return `Fierce in counter-attack (${pct}%)${baitTag}.`;
  if (best === 'assault') return `Aggressive; strikes back (${pct}%)${baitTag}.`;
  return `Stubborn defence; holds fast (${pct}%)${baitTag}.`;
}

// ---------------------------------------------------------------------------
// Automatic turning-point selector for the After-Battle Atlas (4-6 moments)
// ---------------------------------------------------------------------------
function pickTurningPoints(record, log, sim) {
  if (!record || !record.frames || !record.frames.length) return [];
  const frames = record.frames;
  const objs = record.objs || [];
  const unitsById = new Map();
  for (const u of (record.units || [])) unitsById.set(u.id, u);
  const totalT = frames[frames.length - 1].t || 1;
  const entries = log || [];

  const frameAt = (t) => {
    let best = 0, bd = 1e9;
    for (let i = 0; i < frames.length; i++) {
      const d = Math.abs(frames[i].t - t);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  };
  const logNear = (t, side, re, win = 18) => {
    let best = null, bd = win + 1;
    for (const e of entries) {
      if (side >= 0 && e.side >= 0 && e.side !== side) continue;
      if (re && !re.test(e.title)) continue;
      const d = Math.abs(e.t - t);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  };
  const sidePos = (fi, side) => {
    const f = frames[fi];
    let sx = 0, sz = 0, n = 0;
    for (const u of f.u) {
      const meta = unitsById.get(u[0]);
      if (meta && (side < 0 || meta.side === side)) { sx += u[1]; sz += u[2]; n++; }
    }
    return n ? [Math.round(sx / n), Math.round(sz / n)] : [160, 128];
  };

  const cands = [];
  const pushCand = (c) => {
    c.fi = frameAt(c.t);
    c.caption = cleanAscii(c.caption || c.shortTitle);
    c.shortTitle = cleanAscii(c.shortTitle);
    cands.push(c);
  };

  // 1. First plan adopted (from game.log 'Plan: ...' or first planKind in record).
  const firstPlanLog = entries.find((e) => /^Plan:/i.test(e.title));
  if (firstPlanLog) {
    const second = entries.find((e) => e !== firstPlanLog && Math.abs(e.t - firstPlanLog.t) <= 15 && (/^Plan:|^Guns open|^Turning column/i.test(e.title)));
    const cap = second ? `${firstPlanLog.title}. ${second.title}.` : firstPlanLog.title;
    pushCand({
      t: firstPlanLog.t, side: firstPlanLog.side, x: firstPlanLog.x, z: firstPlanLog.z,
      cat: 'plan', prio: 74,
      shortTitle: `${firstPlanLog.side === 0 ? 'French' : firstPlanLog.side === 1 ? 'British' : 'Opening'} Plan`,
      caption: cap,
    });
  } else {
    for (const f of frames) {
      let found = false;
      for (const s of [0, 1]) {
        if (f.g[s] && f.g[s][4]) {
          const oi = f.g[s][1];
          const p = oi >= 0 && objs[oi] ? [objs[oi].x, objs[oi].z] : sidePos(frameAt(f.t), s);
          pushCand({
            t: f.t, side: s, x: p[0], z: p[1], cat: 'plan', prio: 70,
            shortTitle: `${SIDE_ADJ[s]} Opening Plan`,
            caption: `${SIDE_NAME[s]} adopts ${f.g[s][4]} plan${oi >= 0 && objs[oi] ? ' on ' + objs[oi].name : ''}.`,
          });
          found = true; break;
        }
      }
      if (found) break;
    }
  }

  // 2. Guard committed (from record resC transition or game.log).
  const guardSeen = new Set();
  for (let i = 1; i < frames.length; i++) {
    for (const s of [0, 1]) {
      if (guardSeen.has(s)) continue;
      const cur = frames[i].g[s], prev = frames[i - 1].g[s];
      const cRes = cur && cur[5] ? cur[5][4] : 0;
      const pRes = prev && prev[5] ? prev[5][4] : 0;
      if (cRes && !pRes) {
        guardSeen.add(s);
        const l = logNear(frames[i].t, s, /(Grenadiers|Guards|Foot Guards)/i, 20) || logNear(frames[i].t, s, null, 12);
        const gu = frames[i].u.find((u) => { const m = unitsById.get(u[0]); return m && m.side === s && m.guard; });
        const px = gu ? gu[1] : (l ? l.x : sidePos(i, s)[0]);
        const pz = gu ? gu[2] : (l ? l.z : sidePos(i, s)[1]);
        const gMeta = (record.units || []).find((m) => m.side === s && m.guard);
        pushCand({
          t: l ? l.t : frames[i].t, side: s, x: px, z: pz, cat: 'guard', prio: 96,
          shortTitle: `${gMeta ? gMeta.name.split(' ').slice(0, 2).join(' ') : SIDE_ADJ[s] + ' Guard'} Committed`,
          caption: l ? l.title : `${gMeta ? gMeta.name : SIDE_ADJ[s] + ' Guard'} committed to the fight.`,
        });
      }
    }
  }
  if (!guardSeen.size) {
    const gl = entries.find((e) => /(Grenadiers|Guards|Foot Guards)/i.test(e.title));
    if (gl) {
      pushCand({
        t: gl.t, side: gl.side, x: gl.x, z: gl.z, cat: 'guard', prio: 95,
        shortTitle: 'Guard Committed', caption: gl.title,
      });
    }
  }

  // 3. Turning column launched, struck, or called off.
  const turnLog = entries.find((e) => /Turning column.*(strikes|called off)/i.test(e.title)) ||
    entries.find((e) => /Turning column/i.test(e.title));
  if (turnLog) {
    const isOff = /called off/i.test(turnLog.title);
    const isAtk = /strikes/i.test(turnLog.title);
    pushCand({
      t: turnLog.t, side: turnLog.side, x: turnLog.x, z: turnLog.z, cat: 'turn', prio: isAtk ? 88 : isOff ? 84 : 80,
      shortTitle: isOff ? 'Flank Called Off' : isAtk ? 'Flank Assault' : 'Turning Column',
      caption: turnLog.title,
    });
  } else {
    for (const f of frames) {
      let hit = false;
      for (const s of [0, 1]) {
        const td = f.g[s] && f.g[s][5] ? f.g[s][5][2] : 0;
        if (td) {
          pushCand({
            t: f.t, side: s, x: td[2], z: td[3], cat: 'turn', prio: 80,
            shortTitle: 'Turning Column',
            caption: `${SIDE_ADJ[s]} turning column marches round the flank.`,
          });
          hit = true; break;
        }
      }
      if (hit) break;
    }
  }

  // 4. First rout (from record.frames).
  let firstRout = null;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const routs = f.u.filter((u) => u[6] === 1);
    if (!routs.length) continue;
    // Prefer formed infantry over skirmishers/guns if multiple rout on same frame.
    const pick = routs.find((u) => { const m = unitsById.get(u[0]); return m && m.cat === 'inf'; }) || routs[0];
    const meta = unitsById.get(pick[0]);
    const nearLog = logNear(f.t, -1, /(broke|repulsed|giving way|off course|carried)/i, 16) || logNear(f.t, -1, null, 10);
    const nm = meta ? meta.name : 'Battalion';
    const endDot = (s) => (/[.!?]$/.test(s) ? s : s + '.');
    const cap = nearLog ? `${nm} breaks and routs. ${endDot(nearLog.title)}` : `${nm} breaks under fire and quits the line.`;
    firstRout = {
      t: f.t, side: meta ? meta.side : -1, x: pick[1], z: pick[2], cat: 'rout', prio: 86,
      shortTitle: `${nm.split(' ').slice(0, 2).join(' ')} Routs`,
      caption: cap,
    };
    break;
  }
  if (firstRout) pushCand(firstRout);

  // 5. Objective changes (prefer enemy flips & key captures).
  for (let i = 1; i < frames.length; i++) {
    const prev = frames[i - 1].o, cur = frames[i].o;
    for (let oi = 0; oi < cur.length; oi++) {
      if (cur[oi] === prev[oi] || cur[oi] < 0) continue;
      const o = objs[oi];
      const flip = prev[oi] >= 0;
      const l = o ? logNear(frames[i].t, cur[oi], new RegExp(o.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), 16) : null;
      const nm = o ? o.name : `Point ${oi + 1}`;
      pushCand({
        t: l ? l.t : frames[i].t, side: cur[oi], x: o ? o.x : 160, z: o ? o.z : 128,
        cat: flip ? 'obj-flip' : 'obj',
        prio: flip ? 91 : (frames[i].t > 50 ? 78 : 64),
        shortTitle: flip ? `${nm} Changes Hands` : `${nm} Taken`,
        caption: l ? l.title : `${SIDE_NAME[cur[oi]]} carries ${nm}.`,
      });
    }
  }

  // 6. Counter-stroke.
  const ctrLog = entries.find((e) => /^Counter-stroke/i.test(e.title));
  if (ctrLog) {
    pushCand({
      t: ctrLog.t, side: ctrLog.side, x: ctrLog.x, z: ctrLog.z, cat: 'counter', prio: 93,
      shortTitle: 'Counter-Stroke', caption: ctrLog.title,
    });
  } else {
    for (const f of frames) {
      let hit = false;
      for (const s of [0, 1]) {
        const co = f.g[s] && f.g[s][5] && f.g[s][5][3] !== undefined ? f.g[s][5][3] : -1;
        if (co >= 0 && objs[co]) {
          pushCand({
            t: f.t, side: s, x: objs[co].x, z: objs[co].z, cat: 'counter', prio: 92,
            shortTitle: 'Counter-Stroke',
            caption: `${SIDE_NAME[s]} launches counter-stroke at ${objs[co].name}.`,
          });
          hit = true; break;
        }
      }
      if (hit) break;
    }
  }

  // 7. Extra notable events from game.log (assault launch, off-course, repulsed) as fallbacks.
  for (const e of entries) {
    if (/^Assault on .+ (go in|goes in|defence shaken|repulsed)/i.test(e.title) || /^Plan off course/i.test(e.title)) {
      pushCand({
        t: e.t, side: e.side, x: e.x, z: e.z,
        cat: /off course/i.test(e.title) ? 'offcourse' : /repulsed/i.test(e.title) ? 'repulsed' : 'assault',
        prio: /off course|repulsed/i.test(e.title) ? 76 : 69,
        shortTitle: /off course/i.test(e.title) ? 'Plan Off Course' : /repulsed/i.test(e.title) ? 'Assault Repulsed' : 'Main Assault',
        caption: e.title,
      });
    }
  }

  // Final climax fallback if battle ended decisively.
  if (sim && sim.over) {
    const last = frames[frames.length - 1];
    const p = sidePos(frames.length - 1, sim.over.winner);
    pushCand({
      t: last.t, side: sim.over.winner, x: p[0], z: p[1], cat: 'end', prio: 62,
      shortTitle: `${SIDE_NAME[sim.over.winner]} Prevails`,
      caption: sim.over.why || `${SIDE_NAME[sim.over.winner]} holds the field.`,
    });
  }

  // Greedy selection of 4-6 well-spaced turning points prioritizing diverse categories.
  const minGap = Math.max(12, Math.min(35, totalT / 9));
  const sorted = cands.slice().sort((a, b) => b.prio - a.prio);
  const picked = [];
  const usedCats = new Set();

  // Pass 1: distinct categories spaced by minGap.
  for (const c of sorted) {
    if (picked.length >= 6) break;
    if (usedCats.has(c.cat)) continue;
    if (picked.some((p) => Math.abs(p.t - c.t) < minGap)) continue;
    picked.push(c);
    usedCats.add(c.cat);
  }
  // Pass 2: fill up to 5 (or 4 minimum) allowing repeats or tighter spacing.
  for (const gap of [minGap, minGap * 0.5, 4]) {
    for (const c of sorted) {
      if (picked.length >= 5) break;
      if (picked.includes(c)) continue;
      if (picked.some((p) => Math.abs(p.t - c.t) < gap)) continue;
      picked.push(c);
    }
    if (picked.length >= 4) break;
  }

  picked.sort((a, b) => a.t - b.t);
  picked.forEach((p, idx) => { p.num = idx + 1; });
  return picked;
}

// ---------------------------------------------------------------------------
// AtlasView: owns both the live Staff Map and the After-Battle Atlas
// ---------------------------------------------------------------------------
class AtlasView {
  constructor(game) {
    this.g = game;
    this.plateCache = null; // { map, w, h, plate }
    this.lastBakeMs = 0;
    this.lastStaffMs = 0;
    this.lastAtlasMs = 0;
    this.reset();
  }
  reset() {
    this.staffOpen = false;
    this.staffSide = null;
    this.plateCache = null;
    this.scrubT = 0;
    this.playing = false;
    this.fast = true; // x4 toggle
    this.showTrails = true;
    this.showPlans = true;
    this.showMarks = true;
    this.turningPoints = [];
    this.selectedTP = null;
    this.scrubRect = null;
    this.curveRect = null;
    this.atlasReady = false;
  }
  toggleStaff() {
    this.staffOpen = !this.staffOpen;
    if (this.staffOpen && this.staffSide === null) {
      const g = this.g;
      this.staffSide = g.player === 2 ? 0 : (1 - g.player);
    }
  }
  flipSide() {
    this.staffSide = this.staffSide === 0 ? 1 : 0;
  }
  enterEnd() {
    const g = this.g;
    this.staffOpen = false;
    const rec = g.record;
    this.turningPoints = pickTurningPoints(rec, g.log, g.sim);
    const frames = rec && rec.frames ? rec.frames : [];
    const endT = frames.length ? frames[frames.length - 1].t : (g.sim ? Math.round(g.sim.time) : 0);
    this.scrubT = endT;
    this.playing = false;
    this.selectedTP = this.turningPoints.length ? this.turningPoints[this.turningPoints.length - 1] : null;
    this.atlasReady = true;
  }
  selectTP(tp) {
    if (!tp) return;
    this.selectedTP = tp;
    this.scrubT = tp.t;
    this.playing = false;
  }
  stepTP(dir) {
    const tps = this.turningPoints;
    if (!tps.length) return;
    const i = this.selectedTP ? tps.indexOf(this.selectedTP) : (dir > 0 ? -1 : tps.length);
    const ni = clamp(i + dir, 0, tps.length - 1);
    this.selectTP(tps[ni]);
  }
  togglePlay() {
    const rec = this.g.record;
    const frames = rec && rec.frames ? rec.frames : [];
    const endT = frames.length ? frames[frames.length - 1].t : 0;
    if (!this.playing && this.scrubT >= endT - 0.5) this.scrubT = 0;
    this.playing = !this.playing;
    if (this.playing) this.selectedTP = null;
  }
  scrubFromX(px, rect) {
    const rec = this.g.record;
    const frames = rec && rec.frames ? rec.frames : [];
    if (!frames.length || !rect || rect.w <= 0) return;
    const endT = frames[frames.length - 1].t || 1;
    this.scrubT = clamp((px - rect.x) / rect.w, 0, 1) * endT;
    this.playing = false;
    // Snap selection highlight if very close to a turning point.
    this.selectedTP = this.turningPoints.find((tp) => Math.abs(tp.t - this.scrubT) <= Math.max(3, endT * 0.015)) || null;
  }
  getPlate(map, w, h) {
    const pc = this.plateCache;
    if (pc && pc.map === map && pc.w === w && pc.h === h) return pc.plate;
    const plate = bakeMapPlate(map, w, h);
    this.lastBakeMs = plate.ms;
    this.plateCache = { map, w, h, plate };
    return plate;
  }
  fitRect(box, map) {
    const iw = Math.max(40, box.w - 2), ih = Math.max(40, box.h - 2);
    const ar = map.W / Math.max(1, map.H);
    let mw = iw, mh = Math.round(iw / ar);
    if (mh > ih) { mh = ih; mw = Math.round(ih * ar); }
    const mx = Math.round(box.x + (box.w - mw) / 2);
    const my = Math.round(box.y + (box.h - mh) / 2);
    return { x: mx, y: my, w: mw, h: mh, kx: mw / map.W, kz: mh / map.H };
  }
  drawDecor(c, vp, map, rightCorner = false) {
    // Crisp inner border around the map plate.
    c.fillStyle = INK;
    c.fillRect(vp.x - 1, vp.y - 1, vp.w + 2, 1);
    c.fillRect(vp.x - 1, vp.y + vp.h, vp.w + 2, 1);
    c.fillRect(vp.x - 1, vp.y - 1, 1, vp.h + 2);
    c.fillRect(vp.x + vp.w, vp.y - 1, 1, vp.h + 2);

    // Mini pixel compass rose and scale bar (bottom-left on Staff Map, bottom-right on Atlas).
    const sw = Math.max(24, Math.round(40 * vp.kx));
    const cx = rightCorner ? vp.x + vp.w - 11 : vp.x + 11;
    const cy = vp.y + vp.h - 14;
    drawPixelRing(c, cx, cy, 6, INK);
    c.fillStyle = PAPER3;
    c.fillRect(cx - 4, cy - 4, 9, 9);
    drawPixelRing(c, cx, cy, 6, INK);
    c.fillStyle = INK;
    c.fillRect(cx, cy - 5, 1, 11);
    c.fillRect(cx - 4, cy, 9, 1);
    fillTri(c, [cx, cy - 5], [cx - 2, cy - 1], [cx + 2, cy - 1]);

    // Scale bar next to compass (40 map units = 400 yds, matching ui.js 10 yds/pace).
    const sx = rightCorner ? cx - 11 - sw : cx + 11;
    const sy = vp.y + vp.h - 7;
    const mid = Math.round(sw / 2);
    c.fillStyle = INK;
    c.fillRect(sx, sy, sw, 2);
    c.fillRect(sx, sy - 2, 1, 4);
    c.fillRect(sx + mid, sy - 1, 1, 3);
    c.fillRect(sx + sw - 1, sy - 2, 1, 4);
  }
  drawObjectives(c, vp, objs, owners, mainIdx = -1, feintIdx = -1) {
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i];
      const ox = Math.round(vp.x + o.x * vp.kx), oy = Math.round(vp.y + o.z * vp.kz);
      const own = owners ? owners[i] : o.owner;
      const main = i === mainIdx, feint = i === feintIdx;
      // Objective ring & core.
      if (main) drawPixelRing(c, ox, oy, 7, INK);
      drawPixelRing(c, ox, oy, main ? 6 : 4, own >= 0 ? SIDE_COL[own] : INK);
      c.fillStyle = INK; c.fillRect(ox - 2, oy - 2, 5, 5);
      c.fillStyle = own >= 0 ? SIDE_COL[own] : PAPER2; c.fillRect(ox - 1, oy - 1, 3, 3);
      if (feint) drawPixelRing(c, ox, oy, 6, DIM);
    }
  }

  // -------------------------------------------------------------------------
  // 1. LIVE STAFF MAP (K key / Map button during battle)
  // -------------------------------------------------------------------------
  drawStaffMap(ui, dt) {
    void dt;
    const t0 = performance.now();
    const g = this.g, c = ui.c, sim = g.sim, map = g.map;
    const W = c.canvas.width, H = c.canvas.height;
    if (this.staffSide === null) this.staffSide = g.player === 2 ? 0 : (1 - g.player);
    const side = this.staffSide;
    const G = (g.ai || []).find((q) => q && q.side === side) || null;

    // Full-screen parchment sheet over dark umber matte.
    c.fillStyle = '#2e2118';
    c.fillRect(0, 0, W, H);
    panel(c, 2, 2, W - 4, H - 4, PAPER);

    // Top header bar.
    const headY = 5;
    const btnCloseW = 54, btnSideW = 44;
    const rightStart = W - btnCloseW - btnSideW * 2 - 14;
    const left = Math.max(0, sim.limit - sim.time);
    const clockStr = `${fmtClock(left)} left`;
    const titleStr = atlasTrunc(`STAFF MAP - ${map.cfg ? map.cfg.name : 'Battlefield'}`, Math.max(90, rightStart - textW(clockStr) - 24));
    text(c, titleStr, 8, headY + 3, INK);
    text(c, clockStr, 8 + textW(titleStr) + 10, headY + 3, DIM);

    // France / Britain / Close buttons.
    const bxFr = rightStart;
    this.staffSideBtn(ui, bxFr, headY, btnSideW, 13, 'France', 0, side === 0);
    this.staffSideBtn(ui, bxFr + btnSideW + 2, headY, btnSideW, 13, 'Britain', 1, side === 1);
    ui.button(bxFr + (btnSideW + 2) * 2, headY, btnCloseW, 13, 'Close [K]', () => this.toggleStaff(), { tip: 'Close staff map (K or Esc)' });

    c.fillStyle = PAPER2;
    c.fillRect(6, 21, W - 12, 1);

    // Layout: left map plate + right staff dossier.
    const rw = clamp(Math.round(W * 0.33), 196, 224);
    const mapBox = { x: 6, y: 24, w: W - rw - 16, h: H - 30 };
    const vp = this.fitRect(mapBox, map);
    panel(c, mapBox.x, mapBox.y, mapBox.w, mapBox.h, PAPER2);

    const plate = this.getPlate(map, vp.w, vp.h);
    c.imageSmoothingEnabled = false;
    if (plate.canvas) c.drawImage(plate.canvas, vp.x, vp.y, vp.w, vp.h);
    this.drawDecor(c, vp, map);

    const P = (wx, wz) => [vp.x + wx * vp.kx, vp.y + wz * vp.kz];
    const objs = map.objectives || [];

    // Draw Staff Map operational arrows (read-only on sim and General).
    let mainIdx = -1, feintIdx = -1;
    if (G) {
      const op = G.op, cp = G.cplan, plan = cp ? cp.plan : null;
      if (op && op.o) mainIdx = objs.indexOf(op.o);
      else if (G.ctr && G.ctr.o) mainIdx = objs.indexOf(G.ctr.o);
      else if (plan && plan.o !== undefined && plan.o >= 0) mainIdx = plan.o;

      if (op && op.feint && op.phase === 'prepare' && sim.time < (op.feintT || Infinity)) feintIdx = objs.indexOf(op.feint);
      else if (plan && plan.kind === 'feint' && plan.f !== undefined) feintIdx = plan.f;

      // 1. Expected enemy reply (ghosted, drawn first underneath active arrows).
      this.drawExpectedReply(c, sim, G, objs, P);

      // 2. Reserve position link (thin dotted line from Guard to its task or main effort rear).
      const r = G.resU || sim.units.find((u) => u.side === side && !u.gone && (u.type === 'guard' || /Guard/.test(u.kind || u.name || '')));
      if (r && !r.gone) {
        const rp = P(r.x, r.z);
        const tgt = r.goal || (op && op.o) || (G.ctr && G.ctr.o) || null;
        if (tgt) {
          const tp = P(tgt.x, tgt.z);
          if (Math.hypot(tp[0] - rp[0], tp[1] - rp[1]) > 14) {
            drawPixelLine(c, rp[0], rp[1], tp[0], tp[1], r.ai && r.ai.committed ? '#b8862a' : DIM, 2, 3);
          }
        }
      }

      // 3. Feint (thin dotted arrow).
      if (feintIdx >= 0 && objs[feintIdx]) {
        const fo = objs[feintIdx];
        const fStart = this.nearestGroupPos(sim, side, fo, 2);
        if (fStart && Math.hypot(fo.x - fStart[0], fo.z - fStart[1]) > 14) {
          const a = P(fStart[0], fStart[1]), b = P(fo.x, fo.z);
          const end = this.trimEnd(a, b, 7);
          drawMapArrow(c, [a, end], SIDE_COL[side], { kind: 'feint' });
        }
      }

      // 4. Turning column route (dashed arrow + assembly ring).
      let drewTurn = false;
      for (const B of (G.brigades || [])) {
        if (!B || B.task !== 'turn' || B.state === 'done') continue;
        const live = B.live || [];
        let bx = B.rally ? B.rally[0] : (B.asm ? B.asm[0] : 0);
        let bz = B.rally ? B.rally[1] : (B.asm ? B.asm[1] : 0);
        if (live.length) {
          bx = 0; bz = 0;
          for (const u of live) { bx += u.x; bz += u.z; }
          bx /= live.length; bz /= live.length;
        }
        const bp = P(bx, bz);
        if (B.state === 'withdraw' && B.rally) {
          const rp = P(B.rally[0], B.rally[1]);
          if (Math.hypot(rp[0] - bp[0], rp[1] - bp[1]) > 8) {
            drawMapArrow(c, [bp, rp], SIDE_COL[side], { kind: 'turn' });
          }
          drewTurn = true;
        } else if (B.asm && B.o) {
          const ap = P(B.asm[0], B.asm[1]), opP = P(B.o.x, B.o.z);
          drawPixelRing(c, ap[0], ap[1], 4, SIDE_COL[side]);
          c.fillStyle = PAPER3; c.fillRect(Math.round(ap[0]) - 1, Math.round(ap[1]) - 1, 3, 3);
          const pts = B.state === 'attack' ? [bp, this.trimEnd(bp, opP, 8)] : [bp, ap, this.trimEnd(ap, opP, 8)];
          drawMapArrow(c, pts, SIDE_COL[side], { kind: 'turn' });
          drewTurn = true;
        }
      }
      // If commander's plan is 'turn' and brigade hasn't launched yet, show planned flank route faintly.
      if (!drewTurn && plan && plan.kind === 'turn' && plan.o !== undefined && objs[plan.o]) {
        const to = objs[plan.o];
        const fl = plan.flank || -1;
        const ax = clamp(to.x + fl * 52, 16, map.W - 16);
        const az = clamp(to.z - G.front * 14, 16, map.H - 16);
        const st = this.assaultOrigin(sim, G, to) || this.nearestGroupPos(sim, side, to, 3);
        if (st) {
          const p0 = P(st[0], st[1]), p1 = P(ax, az), p2 = P(to.x, to.z);
          drawMapArrow(c, [p0, p1, this.trimEnd(p1, p2, 8)], SIDE_COL[side], { kind: 'turn', alpha: 0.65 });
          drawPixelRing(c, p1[0], p1[1], 3, SIDE_COL[side]);
        }
      }

      // 5. Main effort arrow (broad solid) or active counter-stroke.
      if (op && op.o) {
        let st = this.assaultOrigin(sim, G, op.o);
        if (st) {
          let sx = st[0], sz = st[1];
          const d = Math.hypot(op.o.x - sx, op.o.z - sz);
          // If assault troops are already close to the objective, pull the tail slightly back along
          // our approach so the main effort arrow still reads clearly on the plate.
          if (d < 22) {
            sx = op.o.x + (d > 2 ? ((sx - op.o.x) / d) * 24 : 0);
            sz = d > 2 ? op.o.z + ((sz - op.o.z) / d) * 24 : op.o.z - G.front * 26;
          }
          const a = P(clamp(sx, 8, map.W - 8), clamp(sz, 8, map.H - 8)), b = P(op.o.x, op.o.z);
          const end = this.trimEnd(a, b, 8);
          drawMapArrow(c, [a, end], SIDE_COL[side], { kind: 'main', alpha: op.phase === 'repulsed' ? 0.55 : 1 });
        }
      } else if (G.ctr && G.ctr.o) {
        const st = this.counterOrigin(sim, G, G.ctr.o);
        if (st && Math.hypot(G.ctr.o.x - st[0], G.ctr.o.z - st[1]) > 8) {
          const a = P(st[0], st[1]), b = P(G.ctr.o.x, G.ctr.o.z);
          const end = this.trimEnd(a, b, 8);
          drawMapArrow(c, [a, end], SIDE_COL[side], { kind: 'main' });
        }
      } else if (plan && plan.kind === 'counter' && plan.o !== undefined && objs[plan.o]) {
        const to = objs[plan.o];
        const st = this.counterOrigin(sim, G, to);
        if (st && Math.hypot(to.x - st[0], to.z - st[1]) > 10) {
          const a = P(st[0], st[1]), b = P(to.x, to.z);
          drawMapArrow(c, [a, this.trimEnd(a, b, 8)], SIDE_COL[side], { kind: 'turn', alpha: 0.78 });
        }
      } else if (plan && ['assault', 'turn', 'feint'].includes(plan.kind) && plan.o !== undefined && objs[plan.o]) {
        // Between operations (consolidation/deployment): still show the commander's planned main effort.
        const to = objs[plan.o];
        const st = this.assaultOrigin(sim, G, to);
        if (st) {
          let sx = st[0], sz = st[1];
          const d = Math.hypot(to.x - sx, to.z - sz);
          if (d < 22) { sx = to.x; sz = to.z - G.front * 28; }
          const a = P(clamp(sx, 8, map.W - 8), clamp(sz, 8, map.H - 8)), b = P(to.x, to.z);
          drawMapArrow(c, [a, this.trimEnd(a, b, 8)], SIDE_COL[side], { kind: 'main', alpha: 0.72 });
        }
      }
    } else {
      // Human-controlled side: show the player's current unit march orders cleanly.
      for (const u of sim.units) {
        if (u.gone || u.routing || u.side !== side || !u.path || !u.path.length) continue;
        const pts = [P(u.x, u.z), ...u.path.slice(u.pi).map((q) => P(q[0], q[1]))];
        if (pts.length >= 2) drawMapArrow(c, pts, SIDE_COL[side], { kind: 'turn', w0: 1.2, w1: 2.4, head: 4.5, dash: 0 });
      }
    }

    // Draw all live units of both armies as pixel-art Napoleonic symbols.
    for (const u of sim.units) {
      if (u.gone) continue;
      const p = P(u.x, u.z);
      const isGuard = u.type === 'guard' || /Guard/.test(u.kind || u.name || '');
      drawUnitSymbol(c, p[0], p[1], u.dir, u.side, u.cat, u.form, isGuard, u.routing);
      if (G && u === G.resU && !u.routing) {
        drawPixelRing(c, p[0], p[1], 7, '#d8a428');
      }
    }

    // Objectives on top of arrows/units (drawings only, no text overlays).
    this.drawObjectives(c, vp, objs, null, mainIdx, feintIdx);

    // Right-hand staff dossier panel.
    this.drawStaffDossier(ui, W - rw - 6, 24, rw, H - 30, side, G);
    this.lastStaffMs = performance.now() - t0;
  }

  staffSideBtn(ui, x, y, w, h, label, sideIdx, active) {
    const c = ui.c;
    const hot = ui.mouse[0] >= x && ui.mouse[1] >= y && ui.mouse[0] < x + w && ui.mouse[1] < y + h;
    panel(c, x, y, w, h, active ? SIDE_COL[sideIdx] : hot ? PAPER3 : PAPER);
    const tw = textW(label);
    text(c, label, x + (w - tw) / 2, y + (h - 7) / 2, active ? '#f6ecd2' : INK);
    ui.buttons.push({ x, y, w, h, fn: () => { this.staffSide = sideIdx; }, tip: `Inspect ${label}'s staff map` });
  }

  trimEnd(a, b, distPx) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    if (l <= distPx + 2) return b;
    const k = (l - distPx) / l;
    return [a[0] + dx * k, a[1] + dy * k];
  }

  assaultOrigin(sim, G, o) {
    let sx = 0, sz = 0, n = 0;
    for (const u of sim.units) {
      if (u.gone || u.routing || u.side !== G.side || u.cat !== 'inf' || u.goal !== o) continue;
      if (u.ai && u.ai.role === 'assault') { sx += u.x; sz += u.z; n++; }
    }
    if (n) return [sx / n, sz / n];
    return this.nearestGroupPos(sim, G.side, o, 3);
  }

  counterOrigin(sim, G, o) {
    let sx = 0, sz = 0, n = 0;
    for (const u of sim.units) {
      if (u.gone || u.routing || u.side !== G.side) continue;
      if (u === G.resU || (u.ai && u.ai.slot && u.ai.slot.ctr)) { sx += u.x; sz += u.z; n++; }
    }
    if (n) return [sx / n, sz / n];
    if (G.resU && !G.resU.gone) return [G.resU.x, G.resU.z];
    return this.nearestGroupPos(sim, G.side, o, 2);
  }

  nearestGroupPos(sim, side, o, count = 2) {
    const list = sim.units
      .filter((u) => !u.gone && !u.routing && u.side === side && u.cat === 'inf')
      .sort((a, b) => dist2(a.x, a.z, o.x, o.z) - dist2(b.x, b.z, o.x, o.z))
      .slice(0, count);
    if (!list.length) return null;
    let sx = 0, sz = 0;
    for (const u of list) { sx += u.x; sz += u.z; }
    return [sx / list.length, sz / list.length];
  }

  drawExpectedReply(c, sim, G, objs, P) {
    const reply = G.cplan && G.cplan.expect ? G.cplan.expect.reply : null;
    if (!reply) return;
    const es = 1 - G.side;
    const foes = sim.units.filter((u) => u.side === es && !u.gone && !u.routing && u.cat === 'inf');
    if (!foes.length) return;
    const plan = G.cplan ? G.cplan.plan : null;
    const tgt = (G.op && G.op.o) || (plan && plan.o !== undefined ? objs[plan.o] : null);

    if ((reply === 'reinforce' || reply === 'counter') && tgt) {
      // Pick enemy reserve or rear/distant infantry that would march in.
      const guard = foes.find((u) => u.type === 'guard' || /Guard/.test(u.kind || u.name || ''));
      let src = null;
      if (guard && Math.hypot(guard.x - tgt.x, guard.z - tgt.z) > 22) {
        src = [guard.x, guard.z];
      } else {
        const far = foes.filter((u) => Math.hypot(u.x - tgt.x, u.z - tgt.z) > 35)
          .sort((a, b) => dist2(a.x, a.z, tgt.x, tgt.z) - dist2(b.x, b.z, tgt.x, tgt.z));
        if (far.length) {
          const take = far.slice(0, 2);
          src = [take.reduce((s, u) => s + u.x, 0) / take.length, take.reduce((s, u) => s + u.z, 0) / take.length];
        }
      }
      if (src) {
        const a = P(src[0], src[1]), b = P(tgt.x, tgt.z);
        const end = this.trimEnd(a, b, 9);
        drawMapArrow(c, [a, end], SIDE_COL[es], { kind: 'ghost' });
      }
    } else if (reply === 'assault') {
      const mine = objs.filter((o) => o.owner === G.side);
      const target = mine[0] || objs[0];
      if (target) {
        const st = this.nearestGroupPos(sim, es, target, 3);
        if (st && Math.hypot(target.x - st[0], target.z - st[1]) > 14) {
          const a = P(st[0], st[1]), b = P(target.x, target.z);
          const end = this.trimEnd(a, b, 9);
          drawMapArrow(c, [a, end], SIDE_COL[es], { kind: 'ghost' });
        }
      }
    } else if (reply === 'hold' && tgt) {
      const p = P(tgt.x, tgt.z);
      c.save(); c.globalAlpha = 0.58;
      drawPixelLine(c, p[0] - 12, p[1] + (G.side === 0 ? 9 : -9), p[0] + 12, p[1] + (G.side === 0 ? 9 : -9), SIDE_COL[es], 3, 2);
      c.restore();
    }
  }

  drawStaffDossier(ui, rx, ry, rw, rh, side, G) {
    const g = this.g, c = ui.c, sim = g.sim, objs = sim.map.objectives || [];
    panel(c, rx, ry, rw, rh, PAPER);

    // Dark header bar.
    c.fillStyle = '#3a2c20';
    c.fillRect(rx + 1, ry + 1, rw - 2, 14);
    const head = side === 0 ? 'FRENCH STAFF' : 'BRITISH STAFF';
    text(c, head, rx + 5, ry + 4, SIDE_LIGHT[side]);
    if (G) {
      const b = G.bold || 0.5;
      const temper = b > 0.62 ? 'Bold' : b < 0.38 ? 'Cautious' : 'Steady';
      const tStr = `${temper} (${b.toFixed(2)})`;
      text(c, tStr, rx + rw - 5 - textW(tStr), ry + 4, PAPER3);
    } else {
      text(c, 'Player', rx + rw - 5 - textW('Player'), ry + 4, PAPER3);
    }

    let y = ry + 18;
    const x0 = rx + 6, innerW = rw - 12;
    const secHead = (label) => {
      text(c, label, x0, y, DIM);
      c.fillStyle = PAPER2; c.fillRect(x0, y + 8, innerW, 1);
      y += 11;
    };

    if (!G) {
      secHead('COMMAND');
      text(c, 'Army under your command.', x0, y, INK); y += 11;
      const s0 = Math.round(sim.strength(side) * 100);
      const s1 = Math.round(sim.strength(1 - side) * 100);
      const held = objs.filter((o) => o.owner === side).length;
      text(c, `Strength: ${s0}% vs ${s1}%`, x0, y, INK); y += 10;
      text(c, `Objectives held: ${held} of ${objs.length}`, x0, y, INK); y += 10;
      const marching = sim.units.filter((u) => !u.gone && !u.routing && u.side === side && u.path).length;
      const fighting = sim.units.filter((u) => !u.gone && !u.routing && u.side === side && (u.tgt || u.melee)).length;
      text(c, `Active: ${marching} marching, ${fighting} engaged`, x0, y, DIM); y += 16;
      const other = SIDE_NAME[1 - side];
      for (const ln of atlasWrap(`Select ${other} above to inspect the opposing General's plan, conditions, forecast and estimate of your play.`, innerW, 4)) {
        text(c, ln, x0, y, DIM); y += 9;
      }
      return;
    }

    // I. PRESENT PLAN (G.describe + operation phase + strength ratio).
    secHead('I. PRESENT PLAN');
    const cp = G.cplan, op = G.op;
    let planTxt = '';
    if (cp && cp.plan) planTxt = capFirst(G.describe(cp.plan)) + '.';
    else if (G.deploying) planTxt = 'Deploying into order of battle.';
    else if (G.posture === 'defensive') planTxt = 'Holding present ground.';
    else if (op && op.o) planTxt = `Attacking ${op.o.name}.`;
    else planTxt = 'Staff weighing the ground.';

    for (const ln of atlasWrap(planTxt, innerW, 3)) {
      text(c, ln, x0, y, INK); y += 9;
    }
    y += 2;

    // Phase pill + army odds + off-course flag.
    const phase = G.deploying ? 'DEPLOY' : G.ctr ? 'COUNTER' : op ? op.phase.toUpperCase() : (G.posture === 'defensive' ? 'HOLD' : 'READY');
    const pCol = phase === 'ASSAULT' || phase === 'COUNTER' ? SIDE_COL[side] : phase === 'EXPLOIT' ? GOOD : phase === 'REPULSED' ? BAD : '#5a4a38';
    const pw = textW(phase) + 8;
    panel(c, x0, y, pw, 11, pCol);
    text(c, phase, x0 + 4, y + 2, '#f6ecd2');
    const rhoStr = `Ratio ${(G.rho || 1).toFixed(2)}:1`;
    text(c, rhoStr, x0 + pw + 5, y + 2, INK);
    if (cp && cp.off) {
      const offStr = 'OFF COURSE';
      text(c, offStr, rx + rw - 5 - textW(offStr), y + 2, BAD);
    }
    y += 15;

    // II. ASSAULT CONDITIONS (op.reqs: staged, guns, turn, odds).
    secHead('II. ASSAULT CONDITIONS');
    const R = (op && op.reqs) || {};
    const B = op ? (G.brigades || []).find((b) => b && b.op === op && b.task === 'turn' && b.state !== 'done') : null;
    const statusBadge = (st, extra) => {
      if (!st) return { txt: '-', col: DIM };
      if (st === 'met') return { txt: extra ? `MET (${extra})` : 'MET', col: GOOD };
      if (st === 'pending') return { txt: extra ? `WAIT (${extra})` : 'WAIT', col: WARN };
      if (st === 'dropped') return { txt: 'DROPPED', col: DIM };
      if (st === 'failed') return { txt: 'FAILED', col: BAD };
      return { txt: String(st).toUpperCase(), col: DIM };
    };
    const turnExtra = B ? (B.state === 'assemble' && Number.isFinite(B.deadline) ? `${Math.max(0, Math.round(B.deadline - 30 - sim.time))}s` : B.state) : '';
    let oddsExtra = '';
    if (op && op.o) {
      if (op.U && op.U.theirs > 1) oddsExtra = (op.U.ours / op.U.theirs).toFixed(1) + ':1';
      else {
        const q = G.obj ? G.obj.find((it) => it.o === op.o) : null;
        if (q && q.theirs > 1) oddsExtra = (q.ours / q.theirs).toFixed(1) + ':1';
      }
    }
    const conds = [
      ['Staged', 'Start line', statusBadge(R.staged)],
      ['Guns', 'Fire telling', statusBadge(R.guns)],
      ['Turn', B ? `Flank (${B.flank < 0 ? 'W' : 'E'})` : 'Flank column', B ? statusBadge(R.turn || 'pending', turnExtra) : statusBadge(R.turn === 'met' ? 'none' : R.turn)],
      ['Odds', 'Local ratio', statusBadge(R.odds, oddsExtra)],
    ];
    for (const [k, desc, st] of conds) {
      // Tiny status square dot.
      c.fillStyle = st.col;
      c.fillRect(x0, y + 2, 3, 4);
      text(c, k, x0 + 6, y, INK);
      const stW = textW(st.txt);
      const descX = x0 + 44;
      const descW = (rx + rw - 6 - stW) - descX - 4;
      if (descW > 20) text(c, atlasTrunc(desc, descW), descX, y, DIM);
      text(c, st.txt, rx + rw - 6 - stW, y, st.col);
      y += 10;
    }
    // Reserve line.
    const r = G.resU;
    let resLine = 'Reserve: none remaining';
    if (r && !r.gone) {
      const st = r.routing ? 'routing' : (r.ai && r.ai.committed) ? (r.goal ? `sent -> ${r.goal.name}` : 'committed') : 'in hand behind centre';
      resLine = `Guard: ${r.name.split(' ')[0]} (${st})`;
    }
    text(c, atlasTrunc(resLine, innerW), x0, y + 1, '#5a3c10');
    y += 13;

    // III. STAFF FORECAST (cplan.expect).
    const hor = typeof Commander !== 'undefined' ? Commander.horizon : 240;
    secHead(`III. FORECAST (${Math.round(hor / 60)} MIN)`);
    if (cp && cp.expect && cp.expect.end && cp.men0) {
      const e = cp.expect.end, m0 = cp.men0;
      const ourL = Math.max(0, Math.round((100 * (m0.men[side] - e.men[side])) / Math.max(1, m0.men[side])));
      const hisL = Math.max(0, Math.round((100 * (m0.men[1 - side] - e.men[1 - side])) / Math.max(1, m0.men[1 - side])));
      const rem = Math.max(0, Math.round(cp.t0 + hor - sim.time));
      const po = cp.plan && cp.plan.o !== undefined ? objs[cp.plan.o] : null;
      const outStr = po ? `${po.name}: ${e.owner === side ? 'taken' : 'not ours'}` : 'Ground held as stands';
      text(c, atlasTrunc(`Outcome: ${outStr}`, innerW), x0, y, e.owner === side ? GOOD : INK); y += 10;
      text(c, `Losses: us ${ourL}%`, x0, y, SIDE_COL[side]);
      text(c, `them ${hisL}%`, x0 + 84, y, SIDE_COL[1 - side]);
      const remStr = `${rem}s`;
      text(c, remStr, rx + rw - 6 - textW(remStr), y, DIM);
      y += 10;
      text(c, atlasTrunc(`Expected reply: ${cp.expect.reply || 'hold'}`, innerW), x0, y, INK); y += 10;
      if (G.plans && G.plans.length > 1) {
        const shortP = (k) => {
          const p = String(k || '').split(':');
          const nm = (i) => (objs[+i] ? objs[+i].name.replace(/^(The|La|Le|Les)\s+/i, '').split(' ')[0] : '');
          if (p[0] === 'hold') return 'Hold';
          if (p[0] === 'counter') return 'Counter ' + nm(p[1]);
          if (p[0] === 'turn') return 'Turn ' + nm(p[1]);
          if (p[0] === 'feint') return 'Feint ' + nm(p[1]);
          if (p[0] === 'assault') return 'Storm ' + nm(p[1]);
          return p[0];
        };
        const alt = `Weighed: ${shortP(G.plans[0][0])} (${G.plans[0][1]}) vs ${shortP(G.plans[1][0])} (${G.plans[1][1]})`;
        text(c, atlasTrunc(alt, innerW), x0, y, DIM); y += 10;
      } else {
        y += 4;
      }
    } else {
      text(c, 'Staff consultation pending...', x0, y, DIM); y += 14;
    }
    y += 3;

    // IV. ESTIMATE OF THE ENEMY (G.opp + G.calib).
    if (y + 52 <= ry + rh) {
      secHead('IV. ESTIMATE OF ENEMY');
      const opp = G.opp;
      const rows = [
        ['Reinforce', opp ? opp.weight('reinforce') : 0.35, SIDE_COL[1 - side]],
        ['Hold fast', opp ? opp.weight('hold') : 0.35, '#7a6a54'],
        ['Counter', opp ? opp.weight('counter') : 0.15, WARN],
        ['Attack', opp ? opp.weight('assault') : 0.15, BAD],
      ];
      const barX = x0 + 52, barW = Math.max(40, innerW - 76);
      for (const [lbl, val, bcol] of rows) {
        if (y + 10 > ry + rh - 18) break;
        text(c, lbl, x0, y, INK);
        bar(c, barX, y + 1, barW, 5, val, bcol);
        const ps = `${Math.round(val * 100)}%`;
        text(c, ps, rx + rw - 6 - textW(ps), y, INK);
        y += 10;
      }
      if (y + 10 <= ry + rh - 4) {
        const bait = opp ? Math.round(opp.baitP() * 100) : 50;
        const cal = G.calib || {};
        let note = `Feint bait: ${bait}%`;
        if (cal.loss > 1.15) note = `Enemy fire deadlier (${cal.loss.toFixed(2)}x)`;
        else if (cal.loss < 0.85) note = `Enemy fire lighter (${cal.loss.toFixed(2)}x)`;
        else if (cal.march < 0.85) note = `Marches slower (${cal.march.toFixed(2)}x)`;
        else if (cal.kill < 0.85) note = `Defence tougher (${cal.kill.toFixed(2)}x)`;
        text(c, atlasTrunc(note, innerW), x0, y + 2, DIM);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 2. AFTER-BATTLE ATLAS (end screen over game.record + game.log)
  // -------------------------------------------------------------------------
  drawAtlas(ui, dt) {
    const t0 = performance.now();
    const g = this.g, c = ui.c, sim = g.sim, map = g.map;
    const W = c.canvas.width, H = c.canvas.height;
    if (!this.atlasReady) this.enterEnd();

    const rec = g.record;
    const frames = rec && rec.frames ? rec.frames : [];
    const endT = frames.length ? frames[frames.length - 1].t : Math.round(sim.time);

    // Advance replay scrubber when playing (base 10 sim-s/s, x4 = 40 sim-s/s).
    if (this.playing && frames.length > 1) {
      const rate = this.fast ? 40 : 10;
      this.scrubT += dt * rate;
      if (this.scrubT >= endT) {
        this.scrubT = endT;
        this.playing = false;
      }
    }

    // Full-screen parchment sheet.
    c.fillStyle = '#2e2118';
    c.fillRect(0, 0, W, H);
    panel(c, 2, 2, W - 4, H - 4, PAPER);

    // Top Header Bar (winner, summary stats, Fight again / Title buttons).
    const watch = g.player === 2;
    const winner = sim.over ? sim.over.winner : 0;
    const win = winner === g.player;
    const headBase = watch ? `${SIDE_NAME[winner].toUpperCase()} WINS` : win ? 'VICTORY' : 'DEFEAT';
    const headCol = watch ? SIDE_COL[winner] : win ? GOOD : BAD;
    const btnAgainW = watch ? 70 : 66, btnTitleW = 40;
    const btnX = W - btnAgainW - btnTitleW - 10;

    text(c, atlasTrunc(`${headBase} - BATTLE ATLAS`, btnX - 12), 8, 6, headCol);
    const lost = [0, 0];
    for (const u of sim.units) lost[u.side] += u.lost;
    const best = [...sim.units].filter((u) => u.side === (watch ? winner : g.player)).sort((a, b) => b.kills - a.kills)[0];
    const mm = Math.max(1, Math.round(sim.time / 60));
    const sub = `${map.cfg ? map.cfg.name : 'Battle'} - ${mm}m - Fr -${lost[0]} Br -${lost[1]}${best ? ` - ${best.name} (${best.kills})` : ''}`;
    text(c, atlasTrunc(sub, btnX - 12), 8, 16, DIM);

    ui.button(btnX, 7, btnAgainW, 15, watch ? 'Watch again' : 'Fight again', () => g.start(), { tip: 'Start a fresh battle on this field' });
    ui.button(btnX + btnAgainW + 3, 7, btnTitleW, 15, 'Title', () => g.toMenu(), { tip: 'Return to the title screen' });
    c.fillStyle = PAPER2; c.fillRect(6, 26, W - 12, 1);

    // Middle layout: Left map plate + Right Chronicle panel.
    const scrubH = 34;
    const midY = 29, midH = H - midY - scrubH - 6;
    const rw = clamp(Math.round(W * 0.405), 220, 266);
    const mapBox = { x: 6, y: midY, w: W - rw - 16, h: midH };
    const vp = this.fitRect(mapBox, map);
    panel(c, mapBox.x, mapBox.y, mapBox.w, mapBox.h, PAPER2);

    const plate = this.getPlate(map, vp.w, vp.h);
    c.imageSmoothingEnabled = false;
    if (plate.canvas) c.drawImage(plate.canvas, vp.x, vp.y, vp.w, vp.h);
    this.drawDecor(c, vp, map, true);

    // Interpolate current frame index [fi0, fi1, frac] from scrubT.
    let fi0 = 0, fi1 = 0, frac = 0;
    if (frames.length) {
      for (let i = 0; i < frames.length; i++) {
        if (frames[i].t <= this.scrubT) fi0 = i;
        else break;
      }
      fi1 = Math.min(frames.length - 1, fi0 + 1);
      const dtF = frames[fi1].t - frames[fi0].t;
      frac = dtF > 0 ? clamp((this.scrubT - frames[fi0].t) / dtF, 0, 1) : 0;
    }

    const P = (wx, wz) => [vp.x + wx * vp.kx, vp.y + wz * vp.kz];
    const objs = (rec && rec.objs) || map.objectives || [];
    const unitsById = new Map();
    if (rec && rec.units) for (const u of rec.units) unitsById.set(u.id, u);

    if (frames.length) {
      const f0 = frames[fi0], f1 = frames[fi1];

      // 1. Intended arrows for BOTH sides at this moment (f0.g).
      if (this.showPlans) this.drawAtlasPlans(c, f0, objs, unitsById, P);

      // 2. Fading movement trails showing where units ACTUALLY went.
      if (this.showTrails) this.drawAtlasTrails(c, frames, fi0, unitsById, P);

      // 3. Interpolated unit symbols at scrubT.
      const nextMap = new Map();
      for (const u of f1.u) nextMap.set(u[0], u);
      const forms = (rec && rec.forms) || RECORD_FORMS;
      for (const u0 of f0.u) {
        const meta = unitsById.get(u0[0]);
        if (!meta) continue;
        const u1 = nextMap.get(u0[0]);
        const wx = u1 ? lerp(u0[1], u1[1], frac) : u0[1];
        const wz = u1 ? lerp(u0[2], u1[2], frac) : u0[2];
        let dir = u0[3];
        if (u1) {
          let da = u1[3] - u0[3];
          while (da > Math.PI) da -= TAU;
          while (da < -Math.PI) da += TAU;
          dir = u0[3] + da * frac;
        }
        const p = P(wx, wz);
        drawUnitSymbol(c, p[0], p[1], dir, meta.side, meta.cat, forms[u0[4]] || 'line', !!meta.guard, u0[6] === 1);
      }

      // 4. Objectives at current frame.
      this.drawObjectives(c, vp, objs, f0.o, -1, -1);
    }

    // 5. Turning point markers on the map plate (drawings only, clickable).
    if (this.showMarks) this.drawAtlasMarkers(ui, vp, P);

    // Right-hand Chronicle panel (strength curve + turning points + opponent estimate).
    this.drawAtlasChronicle(ui, W - rw - 6, midY, rw, midH, frames, fi0, endT);

    // Bottom Scrubber bar (Play/Pause, x4, clock, toggles, timeline track).
    this.drawAtlasScrubber(ui, 6, H - scrubH - 3, W - 12, scrubH, frames, endT);

    this.lastAtlasMs = performance.now() - t0;
  }

  drawAtlasPlans(c, frame, objs, unitsById, P) {
    if (!frame || !frame.g) return;
    for (const side of [0, 1]) {
      const gs = frame.g[side];
      if (!gs || gs[0] === 'player') continue;
      const opObj = gs[1], feintObj = gs[3], ex = gs[5];
      const ax = ex ? ex[0] : 0, az = ex ? ex[1] : 0;
      const turn = ex && ex[2] ? ex[2] : 0;
      const ctrObj = ex && ex[3] !== undefined ? ex[3] : -1;

      // Intended main effort arrow (broad solid, slightly translucent so trails stand out).
      if (opObj >= 0 && objs[opObj]) {
        const to = objs[opObj];
        let sx = ax, sz = az;
        if (!sx && !sz) {
          let n = 0;
          for (const u of frame.u) {
            const m = unitsById.get(u[0]);
            if (m && m.side === side && m.cat === 'inf' && !u[6]) { sx += u[1]; sz += u[2]; n++; }
          }
          if (n) { sx /= n; sz /= n; }
        }
        if (sx || sz) {
          const a = P(sx, sz), b = P(to.x, to.z);
          if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 10) {
            drawMapArrow(c, [a, this.trimEnd(a, b, 7)], SIDE_COL[side], { kind: 'main', alpha: 0.48, w0: 1.5, w1: 4.0, head: 6.5 });
          }
        }
      } else if (ctrObj >= 0 && objs[ctrObj] && (ax || az)) {
        const to = objs[ctrObj];
        const a = P(ax, az), b = P(to.x, to.z);
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 8) {
          drawMapArrow(c, [a, this.trimEnd(a, b, 7)], SIDE_COL[side], { kind: 'main', alpha: 0.55, w0: 1.5, w1: 4.0, head: 6.5 });
        }
      }

      // Intended turning column route (dashed).
      if (turn && turn.length >= 6 && objs[turn[4]]) {
        const bp = P(turn[0], turn[1]), ap = P(turn[2], turn[3]), opP = P(objs[turn[4]].x, objs[turn[4]].z);
        const pts = turn[5] === 'k' ? [bp, this.trimEnd(bp, opP, 7)] : [bp, ap, this.trimEnd(ap, opP, 7)];
        drawMapArrow(c, pts, SIDE_COL[side], { kind: 'turn', alpha: 0.58 });
      }

      // Intended feint (thin dotted).
      if (feintObj >= 0 && objs[feintObj]) {
        const fo = objs[feintObj];
        let best = null, bd = 1e9;
        for (const u of frame.u) {
          const m = unitsById.get(u[0]);
          if (!m || m.side !== side || u[6]) continue;
          const d = dist2(u[1], u[2], fo.x, fo.z);
          if (d < bd) { bd = d; best = u; }
        }
        if (best && bd > 12 * 12) {
          const a = P(best[1], best[2]), b = P(fo.x, fo.z);
          drawMapArrow(c, [a, this.trimEnd(a, b, 6)], SIDE_COL[side], { kind: 'feint', alpha: 0.62 });
        }
      }
    }
  }

  drawAtlasTrails(c, frames, fi0, unitsById, P) {
    const span = 14; // up to 70 sim seconds of fading trails
    const start = Math.max(0, fi0 - span);
    if (fi0 <= start) return;
    // Build per-unit screen tracks across [start..fi0].
    const tracks = new Map();
    for (let i = start; i <= fi0; i++) {
      for (const u of frames[i].u) {
        let tr = tracks.get(u[0]);
        if (!tr) { tr = []; tracks.set(u[0], tr); }
        tr.push([i, P(u[1], u[2])]);
      }
    }
    for (const [id, tr] of tracks) {
      if (tr.length < 2) continue;
      const meta = unitsById.get(id);
      if (!meta) continue;
      const col = SIDE_COL[meta.side];
      for (let k = 1; k < tr.length; k++) {
        const a = tr[k - 1][1], b = tr[k][1];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1.2) continue;
        const ageFrac = (tr[k][0] - start) / Math.max(1, fi0 - start);
        c.save();
        c.globalAlpha = 0.16 + 0.54 * ageFrac;
        drawPixelLine(c, a[0], a[1], b[0], b[1], col, ageFrac > 0.55 ? 0 : 1, ageFrac > 0.55 ? 0 : 1);
        c.restore();
      }
    }
  }

  drawAtlasMarkers(ui, vp, P) {
    const c = ui.c;
    const placed = [];
    for (const tp of this.turningPoints) {
      const p = P(tp.x, tp.z);
      let mx = clamp(Math.round(p[0]), vp.x + 7, vp.x + vp.w - 7);
      let my = clamp(Math.round(p[1]), vp.y + 7, vp.y + vp.h - 7);
      // Gentle dodge if two markers fall right on top of each other.
      for (const prev of placed) {
        if (Math.hypot(mx - prev[0], my - prev[1]) < 8) {
          mx = clamp(mx + 8, vp.x + 7, vp.x + vp.w - 7);
        }
      }
      placed.push([mx, my]);
      const sel = this.selectedTP === tp;
      const col = tp.side >= 0 ? SIDE_COL[tp.side] : '#9a7430';
      const r = sel ? 3 : 2;
      if (sel) drawPixelRing(c, mx, my, 6, '#fff2c0');
      for (let dy = -r - 1; dy <= r + 1; dy++) {
        for (let dx = -r - 1; dx <= r + 1; dx++) {
          const md = Math.abs(dx) + Math.abs(dy);
          if (md > r + 1) continue;
          c.fillStyle = md === r + 1 ? INK : col;
          c.fillRect(mx + dx, my + dy, 1, 1);
        }
      }
      ui.buttons.push({
        x: mx - r - 3, y: my - r - 3, w: (r + 3) * 2 + 1, h: (r + 3) * 2 + 1,
        fn: () => this.selectTP(tp),
        tip: `TP ${tp.num} (${fmtClock(tp.t)}): ${tp.shortTitle}`,
      });
    }
  }

  drawAtlasChronicle(ui, rx, ry, rw, rh, frames, fi0, endT) {
    const g = this.g, c = ui.c;
    panel(c, rx, ry, rw, rh, PAPER);
    c.fillStyle = '#3a2c20';
    c.fillRect(rx + 1, ry + 1, rw - 2, 12);
    text(c, 'CHRONICLE OF THE DAY', rx + 5, ry + 3, PAPER3);

    const x0 = rx + 5, iw = rw - 10;
    let y = ry + 15;

    // 1. Small army-strength curve with 30% break line.
    const curF = frames[fi0] || { s: [1, 1] };
    text(c, 'ARMY STRENGTH', x0, y, DIM);
    const sStr0 = `Fr ${Math.round(curF.s[0] * 100)}%`;
    const sStr1 = `Br ${Math.round(curF.s[1] * 100)}%`;
    text(c, sStr1, rx + rw - 5 - textW(sStr1), y, SIDE_COL[1]);
    text(c, sStr0, rx + rw - 10 - textW(sStr1) - textW(sStr0), y, SIDE_COL[0]);
    y += 9;

    const ch = 36;
    const cx = x0, cy = y, cw = iw;
    this.curveRect = { x: cx, y: cy, w: cw, h: ch };
    c.fillStyle = INK; c.fillRect(cx, cy, cw, ch);
    c.fillStyle = PAPER3; c.fillRect(cx + 1, cy + 1, cw - 2, ch - 2);

    // Break line (default 30%, or scenario breakAt).
    const brk = (g.record && g.record.breakAt) ? Math.max(g.record.breakAt[0], g.record.breakAt[1]) : 0.3;
    const brkY = Math.round(cy + ch - 2 - brk * (ch - 4));
    drawPixelLine(c, cx + 2, brkY, cx + cw - 3, brkY, BAD, 2, 2);
    text(c, `${Math.round(brk * 100)}% break`, cx + 3, brkY + 2, BAD);

    // Strength curves for France (0) & Britain (1).
    if (frames.length > 1) {
      const denom = Math.max(1, endT);
      for (const s of [0, 1]) {
        for (let i = 1; i < frames.length; i++) {
          const xA = cx + 2 + (frames[i - 1].t / denom) * (cw - 4);
          const xB = cx + 2 + (frames[i].t / denom) * (cw - 4);
          const yA = cy + ch - 2 - clamp(frames[i - 1].s[s], 0, 1) * (ch - 4);
          const yB = cy + ch - 2 - clamp(frames[i].s[s], 0, 1) * (ch - 4);
          drawPixelLine(c, xA, yA, xB, yB, SIDE_COL[s]);
        }
      }
      // Playhead line + live dots.
      const px = Math.round(cx + 2 + clamp(this.scrubT / denom, 0, 1) * (cw - 4));
      c.fillStyle = INK; c.fillRect(px, cy + 1, 1, ch - 2);
      for (const s of [0, 1]) {
        const py = Math.round(cy + ch - 2 - clamp(curF.s[s], 0, 1) * (ch - 4));
        c.fillStyle = INK; c.fillRect(px - 2, py - 2, 5, 5);
        c.fillStyle = SIDE_COL[s]; c.fillRect(px - 1, py - 1, 3, 3);
      }
    }
    ui.buttons.push({
      x: cx, y: cy, w: cw, h: ch,
      fn: () => this.scrubFromX(ui.mouse[0], this.curveRect),
      tip: 'Click to jump to this moment',
    });
    y += ch + 5;

    // 2. Turning points list (clickable cards, 2-line captions from game.log).
    const oppBoxH = 24;
    const listBot = ry + rh - oppBoxH - 4;
    text(c, 'TURNING POINTS (CLICK TO JUMP)', x0, y, DIM);
    y += 10;

    const tps = this.turningPoints;
    if (!tps.length) {
      text(c, 'No major turning points logged.', x0, y + 4, DIM);
    } else {
      const avail = Math.max(40, listBot - y);
      const gap = 2;
      const cardH = Math.max(22, Math.floor((avail - gap * (tps.length - 1)) / tps.length));
      const maxCapLines = cardH >= 28 ? 2 : 1;
      for (const tp of tps) {
        const sel = this.selectedTP === tp;
        const hot = ui.mouse[0] >= x0 && ui.mouse[1] >= y && ui.mouse[0] < x0 + iw && ui.mouse[1] < y + cardH;
        panel(c, x0, y, iw, cardH, sel ? PAPER3 : hot ? '#e6d8b4' : PAPER);
        const accent = tp.side >= 0 ? SIDE_COL[tp.side] : '#8a6a30';
        c.fillStyle = accent;
        c.fillRect(x0 + 1, y + 1, sel ? 3 : 2, cardH - 2);
        if (sel) {
          c.fillStyle = accent;
          c.fillRect(x0, y, iw, 1);
          c.fillRect(x0, y + cardH - 1, iw, 1);
        }
        const head = `${tp.num}. ${fmtClock(tp.t)} ${tp.shortTitle}`;
        text(c, atlasTrunc(head, iw - 10), x0 + 6, y + 2, sel ? accent : INK);
        const capLines = atlasWrap(tp.caption, iw - 10, maxCapLines);
        for (let li = 0; li < capLines.length; li++) {
          text(c, capLines[li], x0 + 6, y + 11 + li * 8, sel ? INK : DIM);
        }
        ui.buttons.push({
          x: x0, y, w: iw, h: cardH,
          fn: () => this.selectTP(tp),
          tip: `Jump to ${fmtClock(tp.t)}: ${tp.shortTitle}`,
        });
        y += cardH + gap;
      }
    }

    // 3. Enemy General's final estimate of the player (G.opp) in one line.
    const ey = ry + rh - oppBoxH - 2;
    panel(c, x0, ey, iw, oppBoxH, PAPER2);
    const enemyG = g.player !== 2
      ? (g.ai || []).find((q) => q && q.side !== g.player)
      : ((g.ai || []).find((q) => q && q.side === 1) || (g.ai || [])[0]);
    const estLabel = g.player !== 2
      ? `${enemyG ? SIDE_ADJ[enemyG.side].toUpperCase() : 'ENEMY'} GENERAL'S ESTIMATE`
      : `${enemyG ? SIDE_ADJ[enemyG.side].toUpperCase() : 'STAFF'} VIEW OF ${enemyG ? SIDE_NAME[1 - enemyG.side].toUpperCase() : 'FOE'}`;
    text(c, estLabel, x0 + 4, ey + 3, DIM);
    text(c, atlasTrunc(formatOpponentVerdict(enemyG), iw - 8), x0 + 4, ey + 13, INK);
  }

  drawAtlasScrubber(ui, sx, sy, sw, sh, frames, endT) {
    const c = ui.c;
    panel(c, sx, sy, sw, sh, PAPER);

    // Top control row: Play/Pause, x4, clock, and layer toggles.
    let bx = sx + 5, by = sy + 3;
    ui.button(bx, by, 18, 12, this.playing ? 'II' : '>', () => this.togglePlay(), { on: this.playing, tip: 'Play or pause battle replay (Space)' });
    bx += 20;
    ui.button(bx, by, 22, 12, this.fast ? 'x4' : 'x1', () => { this.fast = !this.fast; }, { on: this.fast, tip: 'Toggle x4 replay speed' });
    bx += 27;
    const clock = `${fmtClock(this.scrubT)} / ${fmtClock(endT)}`;
    text(c, clock, bx, by + 2, INK);

    // Right-side layer toggles.
    const tw3 = 36, tw2 = 34, tw1 = 38;
    let tx = sx + sw - 5 - tw3;
    ui.button(tx, by, tw3, 11, 'Marks', () => { this.showMarks = !this.showMarks; }, { on: this.showMarks, tip: 'Show turning point markers' });
    tx -= tw2 + 2;
    ui.button(tx, by, tw2, 11, 'Plans', () => { this.showPlans = !this.showPlans; }, { on: this.showPlans, tip: 'Show intended staff arrows' });
    tx -= tw1 + 2;
    ui.button(tx, by, tw1, 11, 'Trails', () => { this.showTrails = !this.showTrails; }, { on: this.showTrails, tip: 'Show fading movement trails' });

    // Bottom interactive timeline track.
    const trX = sx + 6, trY = sy + 18, trW = sw - 12, trH = 10;
    this.scrubRect = { x: trX, y: trY - 2, w: trW, h: trH + 4 };
    c.fillStyle = INK; c.fillRect(trX, trY, trW, trH);
    c.fillStyle = PAPER2; c.fillRect(trX + 1, trY + 1, trW - 2, trH - 2);

    const denom = Math.max(1, endT);
    // Subtle side-tinted initiative ribbon across frames.
    if (frames.length > 1) {
      const segs = Math.min(trW - 2, frames.length);
      for (let i = 0; i < segs; i++) {
        const fi = Math.min(frames.length - 1, Math.floor((i / segs) * frames.length));
        const f = frames[fi];
        const frAtk = f.g[0] && f.g[0][1] >= 0;
        const brAtk = f.g[1] && f.g[1][1] >= 0;
        const fill = frAtk && !brAtk ? '#9aa9c8' : brAtk && !frAtk ? '#c89a90' : frAtk && brAtk ? '#baa894' : PAPER2;
        const x0 = trX + 1 + Math.floor((i / segs) * (trW - 2));
        const x1 = trX + 1 + Math.ceil(((i + 1) / segs) * (trW - 2));
        c.fillStyle = fill;
        c.fillRect(x0, trY + 1, Math.max(1, x1 - x0), trH - 2);
      }
    }

    // Playhead cursor.
    const curX = Math.round(trX + 1 + clamp(this.scrubT / denom, 0, 1) * (trW - 3));
    c.fillStyle = INK; c.fillRect(curX - 1, trY - 1, 3, trH + 2);
    c.fillStyle = '#fff2c0'; c.fillRect(curX, trY, 1, trH);

    // Turning point numbered pips on the timeline.
    for (const tp of this.turningPoints) {
      const px = clamp(Math.round(trX + 1 + clamp(tp.t / denom, 0, 1) * (trW - 3)), trX + 5, trX + trW - 6);
      const sel = this.selectedTP === tp;
      const col = tp.side >= 0 ? SIDE_COL[tp.side] : '#9a7430';
      if (sel) { c.fillStyle = '#fff2c0'; c.fillRect(px - 5, trY - 1, 11, trH + 2); }
      c.fillStyle = INK; c.fillRect(px - 4, trY, 9, trH);
      c.fillStyle = col; c.fillRect(px - 3, trY + 1, 7, trH - 2);
      text(c, String(tp.num), px - 2, trY + 1, '#fff6df');
    }
  }
}

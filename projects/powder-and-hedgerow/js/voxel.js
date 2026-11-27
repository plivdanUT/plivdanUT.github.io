'use strict';
// Sparse voxel grids and a greedy mesher. A vertex is 16 bytes: xyz float32, rgb bytes,
// and one byte holding the face direction (low 3 bits) and sway amount (high bits).
class Vox {
  constructor() { this.m = new Map(); }
  static key(x, y, z) { return ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512); }
  set(x, y, z, c) { this.m.set(Vox.key(Math.round(x), Math.round(y), Math.round(z)), c); }
  get(x, y, z) { return this.m.get(Vox.key(x, y, z)); }
  del(x, y, z) { this.m.delete(Vox.key(Math.round(x), Math.round(y), Math.round(z))); }
  box(x0, y0, z0, x1, y1, z1, c) {
    x0 = Math.round(x0); x1 = Math.round(x1); y0 = Math.round(y0);
    y1 = Math.round(y1); z0 = Math.round(z0); z1 = Math.round(z1);
    const fn = typeof c === 'function' ? c : null;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      this.m.set(Vox.key(x, y, z), fn ? fn(x, y, z) : c);
    }
  }
  seg(a, b, c, w = 0) {
    const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2])) * 2) + 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = lerp(a[0], b[0], t), y = lerp(a[1], b[1], t), z = lerp(a[2], b[2], t);
      const col = typeof c === 'function' ? c(t) : c;
      if (w === 0) this.set(x, y, z, col);
      else this.box(x - w / 2, y - w / 2, z - w / 2, x + w / 2, y + w / 2, z + w / 2, col);
    }
  }
  ball(cx, cy, cz, r, c, sy = 1) {
    const R = Math.ceil(r * Math.max(1, sy));
    for (let x = -R; x <= R; x++) for (let y = -R; y <= R; y++) for (let z = -R; z <= R; z++) {
      if (x * x + (y * y) / (sy * sy) + z * z <= r * r) {
        const px = Math.round(cx + x), py = Math.round(cy + y), pz = Math.round(cz + z);
        // (A colour function may leave a voxel empty by giving -1.)
        const col = typeof c === 'function' ? c(px, py, pz) : c;
        if (col !== -1) this.m.set(Vox.key(px, py, pz), col);
      }
    }
  }
  each(fn) {
    for (const [k, c] of this.m) {
      const z = (k % 1024) - 512, r = Math.floor(k / 1024), y = (r % 1024) - 512, x = Math.floor(r / 1024) - 512;
      fn(x, y, z, c);
    }
  }
  merge(o, dx = 0, dy = 0, dz = 0) {
    o.each((x, y, z, c) => this.m.set(Vox.key(x + dx, y + dy, z + dz), c));
    return this;
  }
  // The same model k times coarser, for drawing far off: each k-cube of voxels becomes one,
  // coloured by its commonest colour, or left out when it is mostly empty. Blocks are centred
  // across x and z so the model stays on its mark, and stand on y=0. Colours in prefer count
  // three times over (a soldier's coat over his belts and lace), and a block needs at least
  // need voxels, so that thin things (a musket, a sword) drop out instead of speckling.
  coarse(k, prefer = null, need = 0) {
    const votes = new Map();
    const h = k >> 1;
    this.each((x, y, z, c) => {
      const key = Vox.key(Math.floor((x + h) / k), Math.floor(y / k), Math.floor((z + h) / k));
      let m = votes.get(key);
      if (!m) { m = new Map(); votes.set(key, m); }
      m.set(c, (m.get(c) || 0) + 1);
    });
    const o = new Vox(), min = need || Math.max(2, Math.round(k * k * k * 0.12));
    for (const [key, m] of votes) {
      let n = 0, best = 0, bc = 0;
      for (const [c, v] of m) { n += v; const w = prefer && prefer.has(c) ? v * 3 : v; if (w > best) { best = w; bc = c; } }
      if (n < min) continue;
      o.m.set(key, bc);
    }
    return o;
  }
  // Pitches about X then rolls about Z, and rests the result on y=0.
  tilted(ax, az) {
    const o = new Vox();
    const ca = Math.cos(ax), sa = Math.sin(ax), cb = Math.cos(az), sb = Math.sin(az);
    let miny = 1e9;
    const pts = [];
    this.each((x, y, z, c) => {
      for (let i = -1; i <= 1; i += 2) for (let j = -1; j <= 1; j += 2) for (let k = -1; k <= 1; k += 2) {
        const px = x + i * 0.3, py = y + j * 0.3, pz = z + k * 0.3;
        const y1 = py * ca - pz * sa, z1 = py * sa + pz * ca;
        const x2 = px * cb - y1 * sb, y2 = px * sb + y1 * cb;
        pts.push(x2, y2, z1, c);
        if (y2 < miny) miny = y2;
      }
    });
    for (let i = 0; i < pts.length; i += 4) o.set(pts[i], pts[i + 1] - miny, pts[i + 2], pts[i + 3]);
    return o;
  }
}

// Returns interleaved vertex bytes. s is the voxel edge in world units, sway (0 to 15)
// marks foliage for the wind in the vertex shader, applied above voxel row swayFromY.
// ao (0 to 1) bakes contact shading into the colours: a corner of a face is darkened by the
// voxels that crowd it (the two beside it and the one between them, the usual voxel ambient
// occlusion), so the light fails under an eave, in a window recess and where a wall meets the
// ground (the ground counts as solid under the model). Faces with any shaded corner are not
// merged with their neighbours, so the shading stays where it belongs.
function meshVox(v, s, sway = 0, swayFromY = 0, ao = 0) {
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  v.each((x, y, z) => {
    const p = [x, y, z];
    for (let i = 0; i < 3; i++) {
      if (p[i] < mn[i]) mn[i] = p[i];
      if (p[i] > mx[i]) mx[i] = p[i];
    }
  });
  const quads = [];
  const p = [0, 0, 0];
  for (let dir = 0; dir < 6; dir++) {
    const a = dir >> 1, sign = dir & 1 ? 1 : -1, u = (a + 1) % 3, w = (a + 2) % 3;
    const nu = mx[u] - mn[u] + 1, nw = mx[w] - mn[w] + 1;
    const mask = new Int32Array(nu * nw), occ = ao ? new Uint8Array(nu * nw) : null;
    const solid = () => p[1] < mn[1] || v.get(p[0], p[1], p[2]) !== undefined;
    for (let d = mn[a]; d <= mx[a]; d++) {
      mask.fill(-1);
      for (let i = 0; i < nu; i++) for (let j = 0; j < nw; j++) {
        p[a] = d; p[u] = mn[u] + i; p[w] = mn[w] + j;
        const c = v.get(p[0], p[1], p[2]);
        if (c === undefined) continue;
        p[a] = d + sign;
        if (v.get(p[0], p[1], p[2]) !== undefined) continue;
        mask[i * nw + j] = c;
        if (!occ) continue;
        // The four corners of this face, two bits each: how crowded (0 open to 3 shut in).
        let code = 0;
        for (let q = 0; q < 4; q++) {
          const du = q & 1 ? 1 : -1, dw = q & 2 ? 1 : -1;
          p[u] = mn[u] + i + du; p[w] = mn[w] + j;
          const s1 = solid();
          p[u] = mn[u] + i; p[w] = mn[w] + j + dw;
          const s2 = solid();
          p[u] = mn[u] + i + du;
          const cn = solid();
          code |= (s1 && s2 ? 3 : (s1 ? 1 : 0) + (s2 ? 1 : 0) + (cn ? 1 : 0)) << (q * 2);
        }
        occ[i * nw + j] = code;
      }
      for (let i = 0; i < nu; i++) for (let j = 0; j < nw; j++) {
        const c = mask[i * nw + j];
        if (c < 0) continue;
        const oc = occ ? occ[i * nw + j] : 0;
        let wj = 1, hi = 1;
        if (!oc) {
          while (j + wj < nw && mask[i * nw + j + wj] === c && !(occ && occ[i * nw + j + wj])) wj++;
          grow: while (i + hi < nu) {
            for (let k = 0; k < wj; k++) if (mask[(i + hi) * nw + j + k] !== c || (occ && occ[(i + hi) * nw + j + k])) break grow;
            hi++;
          }
        }
        for (let x = 0; x < hi; x++) for (let y = 0; y < wj; y++) mask[(i + x) * nw + j + y] = -1;
        quads.push([a, sign, u, w, d, mn[u] + i, mn[w] + j, hi, wj, c, dir, oc]);
      }
    }
  }
  const buf = new ArrayBuffer(quads.length * 6 * 16);
  const f = new Float32Array(buf), b = new Uint8Array(buf);
  let o = 0;
  const P = [0, 0, 0];
  for (const [a, sign, u, w, d, i, j, hi, wj, c, dir, oc] of quads) {
    const plane = d + (sign > 0 ? 0.5 : -0.5);
    const lev = (cu, cw) => (oc >> (((cu ? 1 : 0) | (cw ? 2 : 0)) * 2)) & 3;
    // The quad is split along the diagonal that keeps the shading smooth across it.
    const corners = oc && lev(0, 0) + lev(1, 1) > lev(1, 0) + lev(0, 1) ? [[hi, 0], [hi, wj], [0, wj], [hi, 0], [0, wj], [0, 0]] : [[0, 0], [hi, 0], [hi, wj], [0, 0], [hi, wj], [0, wj]];
    const r = (c >> 16) & 255, g = (c >> 8) & 255, bl = c & 255;
    for (const [cu, cw] of corners) {
      P[a] = plane; P[u] = i - 0.5 + cu; P[w] = j - 0.5 + cw;
      f[o * 4] = P[0] * s; f[o * 4 + 1] = (P[1] + 0.5) * s; f[o * 4 + 2] = P[2] * s;
      const bo = o * 16 + 12, k = oc ? 1 - (ao * lev(cu, cw)) / 3 : 1;
      b[bo] = Math.round(r * k); b[bo + 1] = Math.round(g * k); b[bo + 2] = Math.round(bl * k);
      const sw = sway && P[1] > swayFromY ? sway : 0;
      b[bo + 3] = dir | (sw << 3);
      o++;
    }
  }
  return new Uint8Array(buf);
}

'use strict';
// Route finding on a coarse grid. A unit plans its march around houses and woods,
// keeps a little clear of their walls, and prefers roads and gates to hedges and mud.
const RC = 4;

class Router {
  constructor(map) {
    this.map = map;
    this.cw = Math.ceil(map.W / RC);
    this.ch = Math.ceil(map.H / RC);
    const n = this.cw * this.ch;
    this.grids = {};
    this.objectiveFields = new Map();
    this.objFieldRev = -1;
    this.dirty = new Set();
    this.rev = 0;
    this.lastNear = -1;
    this.g = new Float32Array(n);
    this.f = new Float32Array(n);
    this.from = new Int32Array(n);
    this.seen = new Uint16Array(n);
    this.shut = new Uint16Array(n);
    this.stamp = 0;
    this.heap = new Int32Array(n * 8 + 8);
  }
  // The going in one coarse cell for an arm, before its neighbours are taken into account.
  cellBase(cat, id, base, hard) {
    const { map, cw } = this, i = id % cw, j = (id / cw) | 0;
    let sum = 0, top = 0, cnt = 0, sol = 0;
    for (let z = j * RC; z < Math.min(map.H, (j + 1) * RC); z++) {
      for (let x = i * RC; x < Math.min(map.W, (i + 1) * RC); x++) {
        cnt++;
        const o = map.ob[z * map.W + x];
        if (o === OB.BUILDING || o === OB.TREE) { sol++; continue; }
        // A bridge's parapet is no part of the going: the road between the two is what counts.
        if (o === OB.PARAPET) { cnt--; continue; }
        // No horse or gun crosses a stockade: for them it is a wall, and the gate the way in.
        if (o === OB.PALISADE && cat !== 'inf') sol += 99;
        let c = 1 / Math.max(0.08, map.speedAt(x + 0.5, z + 0.5, cat));
        // Strongly prefer bridges and fords over swimming across deep unforded water.
        if (map.g[z * map.W + x] === G.WATER && !map.deck[z * map.W + x] && !(map.ford && map.ford[z * map.W + x])) c *= 4.5;
        sum += c;
        if (c > top) top = c;
      }
    }
    const free = cnt - sol;
    if (!free || sol > cnt * 0.3) { hard[id] = 1; base[id] = 1e6; return; }
    hard[id] = 0;
    const mean = sum / free;
    // A wall line fills one row of a cell, but the whole formation still has to climb it.
    base[id] = mean + (top - mean) * 0.35 + sol * 0.4;
  }
  // The cost of a coarse cell as routes are weighed: its own going, more beside a house or a wood
  // (so a formation keeps its flanks clear), and more in the last few paces before the edge of
  // the field (a march that could save a little by skirting the map's border looked as if it
  // had lost its way).
  cellFinal(id, base, hard, out) {
    const { cw, ch } = this, i = id % cw, j = (id / cw) | 0;
    out[id] = base[id];
    if (hard[id]) return;
    let k = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= cw || b >= ch || hard[b * cw + a]) k++;
    }
    out[id] += k * 0.45;
    const e = Math.min(i, j, cw - 1 - i, ch - 1 - j);
    if (e < 3) out[id] += (3 - e) * 0.5;
  }
  grid(cat) {
    if (this.dirty.size) this.refresh();
    if (this.grids[cat]) return this.grids[cat];
    const n = this.cw * this.ch;
    const base = new Float32Array(n), cost = new Float32Array(n), hard = new Uint8Array(n);
    for (let id = 0; id < n; id++) this.cellBase(cat, id, base, hard);
    for (let id = 0; id < n; id++) this.cellFinal(id, base, hard, cost);
    return (this.grids[cat] = { cost, hard, base });
  }
  // What stands in map cell c has changed (a wall breached, a tree down or fallen across the
  // way): the going there is worked out afresh before the next march is planned. rev counts the
  // changes, for anyone who remembers a route that failed.
  // (quiet: the going is easier there but no way has been opened that was shut, a hedge trodden
  // down. The cost is worked out afresh, and nobody is told to try a blocked march again.)
  touch(c, quiet) {
    const W = this.map.W;
    this.dirty.add((((c / W) | 0) / RC | 0) * this.cw + (((c % W) / RC) | 0));
    if (!quiet) this.rev++;
  }
  refresh() {
    const { cw, ch } = this, ids = [...this.dirty];
    this.dirty.clear();
    if (this.objFieldRev !== this.rev) {
      this.objectiveFields.clear();
      this.objFieldRev = this.rev;
    }
    for (const cat in this.grids) {
      const G = this.grids[cat], around = new Set();
      for (const id of ids) {
        this.cellBase(cat, id, G.base, G.hard);
        const i = id % cw, j = (id / cw) | 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < cw && b < ch) around.add(b * cw + a); }
      }
      for (const id of around) this.cellFinal(id, G.base, G.hard, G.cost);
    }
  }
  // Reverse shortest paths shared by every forecast march to the same objective (binary-heap Dijkstra).
  objectiveField(cat, x, z) {
    const { cost, hard } = this.grid(cat);
    const target = this.open(this.cell(x, z), hard);
    const key = cat + ':' + target;
    if (this.objectiveFields.has(key)) return this.objectiveFields.get(key);
    const { cw, ch } = this, n = cost.length, distance = new Float64Array(n), next = new Int32Array(n);
    distance.fill(Infinity); next.fill(-1);
    if (++this.stamp > 65000) { this.stamp = 1; this.seen.fill(0); this.shut.fill(0); }
    const st = this.stamp, shut = this.shut, heap = this.heap;
    let hn = 0;
    const push = (id) => {
      let i = hn++;
      heap[i] = id;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (distance[heap[p]] <= distance[heap[i]]) break;
        const t = heap[p]; heap[p] = heap[i]; heap[i] = t; i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      heap[0] = heap[--hn];
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < hn && distance[heap[l]] < distance[heap[m]]) m = l;
        if (r < hn && distance[heap[r]] < distance[heap[m]]) m = r;
        if (m === i) break;
        const t = heap[m]; heap[m] = heap[i]; heap[i] = t; i = m;
      }
      return top;
    };
    if (target >= 0) { distance[target] = 0; push(target); }
    while (hn > 0) {
      const id = pop();
      if (shut[id] === st) continue;
      shut[id] = st;
      const cx = id % cw, cz = (id / cw) | 0, d0 = distance[id], c0 = cost[id];
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const i = cx + dx, j = cz + dz;
        if (i < 0 || j < 0 || i >= cw || j >= ch) continue;
        const nb = j * cw + i;
        if (hard[nb] || shut[nb] === st || (dx && dz && (hard[id + dx] || hard[id + dz * cw]))) continue;
        const length = RC * (dx && dz ? Math.SQRT2 : 1);
        const d = d0 + length * (c0 + cost[nb]) * 0.5;
        if (d < distance[nb]) { distance[nb] = d; next[nb] = id; push(nb); }
      }
    }
    const field = { target, next, distance, cw, goalCost: target < 0 ? Infinity : cost[target] };
    this.objectiveFields.set(key, field);
    return field;
  }
  cell(x, z) {
    return clamp((z / RC) | 0, 0, this.ch - 1) * this.cw + clamp((x / RC) | 0, 0, this.cw - 1);
  }
  centre(id) { return [(id % this.cw) * RC + RC / 2, ((id / this.cw) | 0) * RC + RC / 2]; }
  // Nearest open cell to a blocked one, searching outward ring by ring.
  open(id, hard) {
    if (!hard[id]) return id;
    const ci = id % this.cw, cj = (id / this.cw) | 0;
    for (let r = 1; r < 12; r++) {
      let best = -1, bd = 1e9;
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const a = ci + di, b = cj + dj;
        if (a < 0 || b < 0 || a >= this.cw || b >= this.ch) continue;
        const k = b * this.cw + a;
        if (!hard[k] && di * di + dj * dj < bd) { bd = di * di + dj * dj; best = k; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }
  // True when a formation of half-width w can walk straight from a to b without meeting
  // a house or a tree, and, for guns, without having to haul over a wall or hedge.
  clear(cat, ax, az, bx, bz, w = 0) {
    const map = this.map;
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
    if (l < 0.01) return !map.solid(bx, bz);
    const nx = dz / l, nz = -dx / l;
    const lanes = w > 1 ? [0, -w, w] : [0];
    for (const o of lanes) {
      for (let t = 0; t <= l; t += 0.8) {
        const x = ax + (dx / l) * t + nx * o, z = az + (dz / l) * t + nz * o;
        if (x < 0 || z < 0 || x >= map.W || z >= map.H) continue;
        const ob = map.ob[map.idx(x, z)];
        if (ob === OB.BUILDING || ob === OB.TREE || ob === OB.PARAPET) return false;
        if (cat === 'art' && o === 0 && (ob === OB.WALL || ob === OB.HEDGE)) return false;
        if (cat !== 'inf' && ob === OB.PALISADE) return false;
      }
    }
    return true;
  }
  // A* from a to b. Returns world waypoints, not including the start, or null. An extra cost
  // per cell (the enemy's fire, say), weighted by ew, can be laid over the ground's own. It
  // scales with the time the cell takes to cross, since fire takes its toll by the second.
  route(cat, ax, az, bx, bz, extra = null, ew = 0) {
    const { cw, ch } = this, G2 = this.grid(cat), cost = G2.cost, hard = G2.hard;
    this.lastNear = -1;
    const s = this.open(this.cell(ax, az), hard);
    const goalCell = this.cell(bx, bz);
    const e = this.open(goalCell, hard);
    if (s < 0 || e < 0) return null;
    const goalOpen = e === goalCell && !this.map.solid(bx, bz);
    const end = goalOpen ? [bx, bz] : this.centre(e);
    if (s === e) return [end];
    if (++this.stamp > 65000) { this.stamp = 1; this.seen.fill(0); this.shut.fill(0); }
    const st = this.stamp, g = this.g, f = this.f, from = this.from, seen = this.seen, shut = this.shut, heap = this.heap;
    const ex = e % cw, ez = (e / cw) | 0;
    const hfn = (id) => {
      const dx = Math.abs((id % cw) - ex), dz = Math.abs(((id / cw) | 0) - ez);
      return (Math.max(dx, dz) + 0.414 * Math.min(dx, dz)) * 0.86;
    };
    let hn = 0;
    const push = (id) => {
      let i = hn++;
      heap[i] = id;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (f[heap[p]] <= f[heap[i]]) break;
        const t = heap[p]; heap[p] = heap[i]; heap[i] = t; i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      heap[0] = heap[--hn];
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < hn && f[heap[l]] < f[heap[m]]) m = l;
        if (r < hn && f[heap[r]] < f[heap[m]]) m = r;
        if (m === i) break;
        const t = heap[m]; heap[m] = heap[i]; heap[i] = t; i = m;
      }
      return top;
    };
    g[s] = 0; f[s] = hfn(s); from[s] = -1; seen[s] = st;
    push(s);
    let found = false, guard = 0, nb = s, nh = hfn(s);
    while (hn > 0 && guard++ < 20000) {
      const cur = pop();
      if (shut[cur] === st) continue;
      shut[cur] = st;
      const hc = hfn(cur);
      if (hc < nh) { nh = hc; nb = cur; }
      if (cur === e) { found = true; break; }
      const ci = cur % cw, cj = (cur / cw) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const a = ci + di, b = cj + dj;
        if (a < 0 || b < 0 || a >= cw || b >= ch) continue;
        const k = b * cw + a;
        if (hard[k] || shut[k] === st) continue;
        // No cutting a corner between two blocked cells.
        if (di && dj && (hard[cj * cw + a] || hard[b * cw + ci])) continue;
        const step = (di && dj ? 1.414 : 1) * (extra ? cost[cur] * (1 + ew * extra[cur]) + cost[k] * (1 + ew * extra[k]) : cost[cur] + cost[k]) * 0.5;
        const ng = g[cur] + step;
        if (seen[k] === st && ng >= g[k]) continue;
        seen[k] = st; g[k] = ng; f[k] = ng + hfn(k); from[k] = cur;
        push(k);
      }
    }
    if (!found) { this.lastNear = nb; this.lastStart = s; return null; }
    const cells = [];
    for (let c = e; c >= 0; c = from[c]) cells.push(c);
    cells.reverse();
    return this.pull(cat, cells, ax, az, end, extra, ew);
  }
  // After route() has found no way: the way to the place nearest the goal that can be reached,
  // or null when that is where the march would start.
  nearest(cat, ax, az) {
    const nb = this.lastNear;
    if (nb < 0 || nb === this.lastStart) return null;
    const cells = [];
    for (let c = nb; c >= 0; c = this.from[c]) cells.push(c);
    cells.reverse();
    return this.pull(cat, cells, ax, az, this.centre(nb));
  }
  // String-pulls the cell chain: skips corners wherever a straight leg is clear and no costlier.
  pull(cat, cells, ax, az, end, extra = null, ew = 0) {
    const base = this.grid(cat).cost;
    const cost = extra ? cells.reduce((o, c) => { o[c] = base[c] * (1 + ew * extra[c]); return o; }, {}) : base;
    const pts = cells.map((c) => this.centre(c));
    pts[0] = [ax, az];
    pts[pts.length - 1] = end;
    const out = [];
    let i = 0;
    while (i < pts.length - 1) {
      let best = i + 1, worst = cost[cells[i + 1]];
      for (let j = i + 2; j < pts.length; j++) {
        worst = Math.max(worst, cost[cells[j]]);
        // A straight leg may cross ground a little worse than the worst on the stepped route:
        // fire and going vary smoothly, and a route that follows every ripple in them comes out
        // as a staircase that a column weaves along and a line wheels at every step.
        if (!this.legOk(cat, pts[i], pts[j], worst * 1.2 + 0.1, extra, ew)) break;
        best = j;
      }
      out.push(pts[best]);
      i = best;
    }
    return out;
  }
  // A single man's way round a house corner or through a stand of trees, on the one-unit
  // grid inside a window around him and his goal. Returns waypoints, or null.
  fine(ax, az, bx, bz) {
    const map = this.map, P = 6;
    let x0 = Math.floor(Math.min(ax, bx)) - P, z0 = Math.floor(Math.min(az, bz)) - P;
    let x1 = Math.ceil(Math.max(ax, bx)) + P, z1 = Math.ceil(Math.max(az, bz)) + P;
    x0 = Math.max(0, x0); z0 = Math.max(0, z0); x1 = Math.min(map.W - 1, x1); z1 = Math.min(map.H - 1, z1);
    const w = x1 - x0 + 1, h = z1 - z0 + 1, n = w * h;
    if (n > 6400) return null;
    const blocked = (i) => map.solid(x0 + (i % w) + 0.5, z0 + ((i / w) | 0) + 0.5);
    const at = (x, z) => clamp((z | 0) - z0, 0, h - 1) * w + clamp((x | 0) - x0, 0, w - 1);
    const s = at(ax, az);
    let e = at(bx, bz);
    if (blocked(e)) {
      // Goal inside a house: aim for the nearest open cell to it.
      let bd = 1e9, best = -1;
      for (let i = 0; i < n; i++) {
        if (blocked(i)) continue;
        const d = dist2(x0 + (i % w), z0 + ((i / w) | 0), bx, bz);
        if (d < bd) { bd = d; best = i; }
      }
      if (best < 0) return null;
      e = best;
    }
    const g = new Float32Array(n).fill(1e9), f = new Float32Array(n), from = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    const ex = e % w, ez = (e / w) | 0;
    // Binary heap of open cells keyed on f = g + straight-line distance to the goal.
    const heap = new Int32Array(n * 8 + 8);
    let hn = 0;
    const push = (id) => {
      let i = hn++;
      heap[i] = id;
      while (i > 0) {
        const q = (i - 1) >> 1;
        if (f[heap[q]] <= f[heap[i]]) break;
        const t = heap[q]; heap[q] = heap[i]; heap[i] = t; i = q;
      }
    };
    const pop = () => {
      const top = heap[0];
      heap[0] = heap[--hn];
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < hn && f[heap[l]] < f[heap[m]]) m = l;
        if (r < hn && f[heap[r]] < f[heap[m]]) m = r;
        if (m === i) break;
        const t = heap[m]; heap[m] = heap[i]; heap[i] = t; i = m;
      }
      return top;
    };
    g[s] = 0; f[s] = Math.hypot((s % w) - ex, ((s / w) | 0) - ez);
    push(s);
    let found = false;
    for (let guard = 0; hn > 0 && guard < 12000; guard++) {
      const cur = pop();
      if (done[cur]) continue;
      done[cur] = 1;
      if (cur === e) { found = true; break; }
      const ci = cur % w, cj = (cur / w) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const a = ci + di, b = cj + dj;
        if (a < 0 || b < 0 || a >= w || b >= h) continue;
        const k = b * w + a;
        if (done[k] || blocked(k)) continue;
        if (di && dj && (blocked(cj * w + a) || blocked(b * w + ci))) continue;
        const ng = g[cur] + (di && dj ? 1.414 : 1);
        if (ng >= g[k] || hn >= heap.length - 1) continue;
        g[k] = ng; f[k] = ng + Math.hypot(a - ex, b - ez); from[k] = cur; push(k);
      }
    }
    if (!found) return null;
    const cells = [];
    for (let c = e; c >= 0; c = from[c]) cells.push(c);
    cells.reverse();
    const pts = cells.map((c) => [x0 + (c % w) + 0.5, z0 + ((c / w) | 0) + 0.5]);
    pts[0] = [ax, az];
    if (e === at(bx, bz)) pts[pts.length - 1] = [bx, bz];
    // String-pull: keep only the corners a man cannot see past.
    const out = [];
    let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !this.sight(pts[i], pts[j])) j--;
      out.push(pts[j]);
      i = j;
    }
    return out;
  }
  sight(a, b) {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
    if (l < 0.01) return !this.map.solid(b[0], b[1]);
    for (let t = 0; t <= l; t += 0.35) if (this.map.solid(a[0] + (dx / l) * t, a[1] + (dz / l) * t)) return false;
    return true;
  }
  legOk(cat, a, b, limit, extra = null, ew = 0) {
    const { cost, hard } = this.grid(cat);
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
    for (let t = 0; t <= l; t += 1) {
      const id = this.cell(a[0] + (dx / l) * t, a[1] + (dz / l) * t);
      if (hard[id] || cost[id] * (1 + (extra ? ew * extra[id] : 0)) > limit) return false;
    }
    return this.clear(cat, a[0], a[1], b[0], b[1], 0);
  }
}

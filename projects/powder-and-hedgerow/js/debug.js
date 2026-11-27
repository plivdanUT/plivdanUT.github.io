'use strict';
// Debug views. They exist so the picture and the generals' plans can be read as numbers and
// text, not only looked at.
//
// In the game: the ` key cycles the render views (depth, normals, object classes, light,
// shadow, height), and G draws the AI overlay: each general's posture and operation, every
// unit's role and goal, and the strength and threat at each objective.
//
// From a console or a test script, through window.game.debug:
//   capture(mode)       one frame in a debug view, as raw pixels
//   ascii(mode, cols)   that frame as a character grid (class letters, depth or light digits)
//   stats()             coverage, brightness and contrast per object class, figure sizes on screen
//   report()            stats() as readable text
//   field(cols)         the battlefield from above as text, with every unit's role
//   ai()                both generals' state as an object, aiText() as text
// field, aiState and aiText are plain functions too, so headless scripts can use them.
const DEBUG_MODES = ['off', 'depth', 'normals', 'classes', 'light', 'shadow', 'height'];

class DebugTools {
  constructor(game) { this.g = game; }
  // Draws one frame in a debug view and returns its pixels, top row first.
  capture(mode) {
    const g = this.g, R = g.R;
    const prev = R.debug;
    R.debug = typeof mode === 'string' ? Math.max(0, DEBUG_MODES.indexOf(mode)) : mode | 0;
    g.cam.update();
    drawWorld(R, g.sim, g.cam, g.clock, null);
    R.render(g.cam, g.clock, g.P);
    const raw = R.read();
    R.debug = prev;
    const w = R.w, h = R.h, px = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) px.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    return { w, h, px };
  }
  // The class number of each pixel, from the class view.
  classes() {
    const { w, h, px } = this.capture('classes');
    const c = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) c[i] = Math.round(px[i * 4] / 12);
    return { w, h, c };
  }
  ascii(mode = 'classes', cols = 100) {
    const cap = this.capture(mode), { w, h, px } = cap;
    const rows = Math.round((cols * h) / w / 2);
    const out = [];
    const ramp = ' .:-=+*#%@';
    for (let r = 0; r < rows; r++) {
      let line = '';
      for (let q = 0; q < cols; q++) {
        const x0 = Math.floor((q * w) / cols), x1 = Math.floor(((q + 1) * w) / cols);
        const y0 = Math.floor((r * h) / rows), y1 = Math.floor(((r + 1) * h) / rows);
        if (mode === 'classes') {
          // The class covering most of the cell, but figures win any cell they appear in.
          const n = new Array(DBG_CHAR.length).fill(0);
          for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) n[Math.min(DBG_CHAR.length - 1, Math.round(px[(y * w + x) * 4] / 12))]++;
          let best = 0;
          for (let i = 1; i < n.length; i++) if (n[i] > n[best]) best = i;
          for (const f of [DBG.INF, DBG.CAV, DBG.ART]) if (n[f] > (x1 - x0) * (y1 - y0) * 0.15) best = f;
          line += DBG_CHAR[best];
        } else if (mode === 'normals') {
          let nx = 0, ny = 0, nz = 0, k = 0;
          for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4; nx += px[i] / 127.5 - 1; ny += px[i + 1] / 127.5 - 1; nz += px[i + 2] / 127.5 - 1; k++; }
          nx /= k; ny /= k; nz /= k;
          line += ny > 0.93 ? '.' : ny < 0.4 ? '|' : Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? '>' : '<') : (nz > 0 ? 'v' : '^');
        } else {
          let s = 0, k = 0;
          for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { s += px[(y * w + x) * 4]; k++; }
          const v = s / k / 255;
          line += mode === 'depth' || mode === 'height' ? String(Math.min(9, Math.floor(v * 10))) : ramp[Math.min(9, Math.floor(v * 10))];
        }
      }
      out.push(line);
    }
    return out.join('\n');
  }
  // Numbers about the picture at the current camera: how much of the screen each class covers,
  // how bright it is, how far figures stand out from the ground around them, and how big a
  // soldier is in pixels.
  stats() {
    const { w, h, c } = this.classes();
    const L = this.capture('light').px, D = this.capture('depth').px;
    const n = w * h, cover = {}, lum = {}, lum2 = {};
    for (let i = 0; i < n; i++) {
      const k = c[i], l = L[i * 4] / 255;
      cover[k] = (cover[k] || 0) + 1; lum[k] = (lum[k] || 0) + l; lum2[k] = (lum2[k] || 0) + l * l;
    }
    const classes = {};
    for (const k of Object.keys(cover).map(Number).sort((a, b) => cover[b] - cover[a])) {
      const m = lum[k] / cover[k];
      classes[DBG_NAME[k] || k] = { pct: +((100 * cover[k]) / n).toFixed(1), lum: +m.toFixed(3), sd: +Math.sqrt(Math.max(0, lum2[k] / cover[k] - m * m)).toFixed(3) };
    }
    const fig = (k) => k === DBG.INF || k === DBG.CAV || k === DBG.ART;
    const ground = (k) => k < 10 || k === DBG.GRASS || k === DBG.BODY;
    // Edge contrast: across every boundary between a figure pixel and the ground.
    let ec = 0, en = 0, lost = 0;
    const lostBy = {}, edgeBy = {};
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!fig(c[i])) continue;
      for (const j of [i - 1, i + 1, i - w, i + w]) {
        if (!ground(c[j])) continue;
        // A boundary shows if it is visible anywhere across the band from the figure through the
        // outline pixel to the ground beyond: figure against outline, or outline against ground.
        const j2 = j + (j - i);
        let d = Math.abs(L[i * 4] - L[j * 4]) / 255;
        if (j2 >= 0 && j2 < n && ground(c[j2])) d = Math.max(d, Math.abs(L[j * 4] - L[j2 * 4]) / 255);
        ec += d; en++;
        const nm = DBG_NAME[c[j]] || c[j];
        edgeBy[nm] = (edgeBy[nm] || 0) + 1;
        if (d < 0.06) { lost++; lostBy[nm] = (lostBy[nm] || 0) + 1; }
      }
    }
    // Figure blobs: connected infantry pixels, their size on screen.
    const seen = new Uint8Array(n), sizes = [];
    for (let i = 0; i < n; i++) {
      if (seen[i] || c[i] !== DBG.INF) continue;
      let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1, cnt = 0;
      const st = [i];
      seen[i] = 1;
      while (st.length) {
        const j = st.pop(), x = j % w, y = (j / w) | 0;
        cnt++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        for (const q of [j - 1, j + 1, j - w, j + w]) if (q >= 0 && q < n && !seen[q] && c[q] === DBG.INF && Math.abs((q % w) - x) <= 1) { seen[q] = 1; st.push(q); }
      }
      if (cnt >= 4) sizes.push([x1 - x0 + 1, y1 - y0 + 1, cnt]);
    }
    const med = (a) => { if (!a.length) return 0; const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; };
    // Depth: the spread of distance over the terrain, which says how much relief the view shows.
    let dmin = 255, dmax = 0;
    for (let i = 0; i < n; i++) if (c[i] < 10) { dmin = Math.min(dmin, D[i * 4]); dmax = Math.max(dmax, D[i * 4]); }
    const g = this.g;
    return {
      view: { w, h, ppu: g.cam.ppu, yaw: +g.cam.yaw.toFixed(2), at: [Math.round(g.cam.x), Math.round(g.cam.z)] },
      classes,
      figures: {
        edgeContrast: en ? +(ec / en).toFixed(3) : null,
        lostEdgePct: en ? +((100 * lost) / en).toFixed(1) : null,
        // For each kind of ground: the share of figure edges against it that are lost.
        lostAgainst: Object.fromEntries(Object.keys(edgeBy).filter((k) => edgeBy[k] > 20).map((k) => [k, Math.round((100 * (lostBy[k] || 0)) / edgeBy[k]) + '% of ' + edgeBy[k]])),
        blobs: sizes.length, medianW: med(sizes.map((s) => s[0])), medianH: med(sizes.map((s) => s[1])), medianPx: med(sizes.map((s) => s[2])),
      },
      depthSpread: dmax >= dmin ? dmax - dmin : 0,
    };
  }
  report() {
    const s = this.stats(), out = [];
    out.push(`view ${s.view.w}x${s.view.h} ppu ${s.view.ppu} at ${s.view.at} yaw ${s.view.yaw}  terrain depth spread ${s.depthSpread}/255`);
    for (const [k, v] of Object.entries(s.classes)) out.push(`  ${k.padEnd(13)} ${String(v.pct).padStart(5)}%  lum ${v.lum.toFixed(2)} sd ${v.sd.toFixed(2)}`);
    const f = s.figures;
    out.push(`figures: edge contrast ${f.edgeContrast}, lost edges ${f.lostEdgePct}%, ${f.blobs} blobs, median ${f.medianW}x${f.medianH} px (${f.medianPx} px)`);
    out.push('lost against: ' + Object.entries(f.lostAgainst).map(([k, v]) => k + ' ' + v).join(', '));
    return out.join('\n');
  }
  field(cols) { return fieldText(this.g.sim, this.g.ai, cols); }
  ai() { return aiState(this.g.sim, this.g.ai); }
  aiText() { return aiText(this.g.sim, this.g.ai); }
}

// One letter per unit for its role. France upper case, Britain lower case.
function roleChar(u) {
  let c;
  if (u.routing) return '!';
  if (u.cat === 'art') c = 'g';
  else if (u.cat === 'cav') c = u.ai && u.ai.role === 'counter' ? 'c' : 'k';
  else if (u.T.form === 'skirmish') c = 's';
  else if (u.ai && u.ai.rest) c = 'z';
  else if (u.ai && u.ai.role === 'assault') c = 'a';
  else if (u.ai && u.ai.role === 'pin') c = 'p';
  else if (u.ai && u.ai.role === 'hold') c = 'h';
  else if (u.ai && u.ai.role === 'flank') c = 'f';
  else if (u.ai && u.ai.role === 'escort') c = 'e';
  else if (u.ai && u.ai.role === 'turn') c = 't';
  else if (u.type === 'guard' || /Guard/.test(u.kind)) c = 'r';
  else c = 'u';
  return u.side === 0 ? c.toUpperCase() : c;
}
// The battlefield from above as text. Ground: . open, ; crops, + road, ~ water, w wood,
// # building, = hedge or wall, t tree. Objectives are digits 1-3, with a following F, B or ?
// for the holder. Units are role letters (see roleChar), France upper case.
function fieldText(sim, gens, cols = 110) {
  const map = sim.map, k = map.W / cols, rows = Math.round(map.H / k / 2);
  const grid = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let q = 0; q < cols; q++) {
      const x = (q + 0.5) * k, z = (r + 0.5) * k * 2;
      const o = map.ob[map.idx(x, z)], g = map.g[map.idx(x, z)];
      row.push(o === OB.BUILDING ? '#' : o === OB.HEDGE || o === OB.WALL || o === OB.FENCE ? '=' : o === OB.TREE ? 't'
        : g === G.WATER ? '~' : g === G.WOOD ? 'w' : g === G.ROAD ? '+' : g === G.WHEAT || g === G.TALL ? ';' : '.');
    }
    grid.push(row);
  }
  const put = (x, z, ch) => {
    const q = Math.floor(x / k), r = Math.floor(z / k / 2);
    if (q >= 0 && q < cols && r >= 0 && r < rows) grid[r][q] = ch;
  };
  map.objectives.forEach((o, i) => { put(o.x, o.z, String(i + 1)); put(o.x + k, o.z, o.owner === 0 ? 'F' : o.owner === 1 ? 'B' : '?'); });
  for (const u of sim.units) if (!u.gone) put(u.x, u.z, roleChar(u));
  return grid.map((r) => r.join('')).join('\n');
}
function aiState(sim, gens) {
  return gens.map((G) => ({
    side: SIDE_NAME[G.side], bold: +G.bold.toFixed(2), posture: G.posture, rho: +G.rho.toFixed(2), held: G.held, lost: G.lost,
    op: G.op ? { obj: G.op.o.name, phase: G.op.phase, age: Math.round(sim.time - (G.op.phase === 'prepare' ? G.op.t0 : G.op.phase === 'assault' ? G.op.t1 : G.op.t2)) } : null,
    reserve: G.resU ? { name: G.resU.name, committed: !!(G.resU.ai && G.resU.ai.committed), gone: G.resU.gone } : null,
    flank: G.flankThreat ? { by: G.flankThreat.e.name, w: Math.round(G.flankThreat.w) } : null,
    lineDepth: G.lineDepth === null ? null : Math.round(G.lineDepth), attackDepth: G.attackDepth === null ? null : Math.round(G.attackDepth),
    obj: G.obj.map((q) => ({ name: q.o.name, owner: q.o.owner, ours: Math.round(q.ours), theirs: Math.round(q.theirs), threat: Math.round(q.threat), cost: Math.round(G.cost.get(q.o) || 0) })),
    units: G.mine.map((u) => ({
      name: u.name, ch: roleChar(u), role: u.ai ? u.ai.role : null, goal: u.goal ? u.goal.name : null, order: u.order, form: u.form,
      x: Math.round(u.x), z: Math.round(u.z), alive: u.alive, morale: Math.round(u.morale), rest: !!(u.ai && u.ai.rest), path: !!u.path,
    })),
  }));
}
function aiText(sim, gens) {
  const out = [`t=${Math.round(sim.time)}s`];
  for (const s of aiState(sim, gens)) {
    out.push(`${s.side} (bold ${s.bold}): ${s.posture}, strength ratio ${s.rho}, objectives ${s.held} held / ${s.lost} lost` +
      (s.op ? `, effort ${s.op.obj} ${s.op.phase} ${s.op.age}s` : ', no effort') +
      (s.reserve ? `, reserve ${s.reserve.name} ${s.reserve.gone ? 'gone' : s.reserve.committed ? 'committed' : 'waiting'}` : '') +
      (s.flank ? `, flank threat ${s.flank.by}` : ''));
    out.push('  ' + s.obj.map((q) => `${q.name}[${q.owner < 0 ? '-' : SIDE_NAME[q.owner][0]}] ours ${q.ours} theirs ${q.theirs} threat ${q.threat}${q.cost ? ' cost ' + q.cost : ''}`).join(' | '));
    out.push('  ' + s.units.map((u) => `${u.ch} ${u.name.slice(0, 12)} ${u.form}${u.goal ? '>' + u.goal.slice(0, 10) : ''} m${u.morale} n${u.alive}`).join(' | '));
  }
  return out.join('\n');
}

// Trouble: units in difficulties that the eye misses in a battle, found from their orders.
//   noway  a march or a charge that was found to have no way through
//   stuck  a unit with a march to make that has not moved four paces in eight seconds, and is
//          not fighting, changing formation, in range of the enemy or waiting for a friend to pass
//   cross  two units of one army whose ways cross within the next sixty paces, or one whose way
//          lies through the ground a friend stands on: they are about to pass through each other
// scan() is called about once a second and remembers where each unit was. Headless scripts use
// it too (dev/trouble.cjs counts unit-seconds of each kind).
class Trouble {
  constructor() { this.memo = new Map(); this.list = []; this.t = -1e9; }
  // The way a unit means to go from where it stands, bend by bend, for the next `reach` paces.
  way(u, reach = 60) {
    if (!u.path || !u.path.length) return null;
    const pts = [[u.x, u.z]];
    let left = reach;
    for (let i = u.pi || 0; i < u.path.length && left > 0; i++) {
      const a = pts[pts.length - 1], b = u.path[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d < 0.5) continue;
      const k = Math.min(1, left / d);
      pts.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
      left -= d;
    }
    return pts.length > 1 ? pts : null;
  }
  scan(sim) {
    const out = [], live = sim.units.filter((u) => !u.gone && !u.routing);
    this.t = sim.time;
    const busy = (u) => u.melee || u.order === 'charge' || u.formT > 0 || u.limberT > 0 || u.garrison || sim.time < (u.yieldT || 0);
    for (const u of live) {
      if (u.noWay && sim.time - u.noWay.t < 30) out.push({ kind: 'noway', u, x: u.noWay.x, z: u.noWay.z });
      if (u.noCharge && sim.time - u.noCharge.t < 15) { const t = sim.units.find((q) => q.id === u.noCharge.id); if (t) out.push({ kind: 'noway', u, x: t.x, z: t.z }); }
      const end = u.path && u.path.length ? u.path[u.path.length - 1] : null;
      const far = end && Math.hypot(end[0] - u.x, end[1] - u.z) > 6;
      const m = this.memo.get(u);
      const engaged = far && live.some((e) => e.side !== u.side && Math.hypot(e.x - u.x, e.z - u.z) < Math.max(45, (u.T.range || 0) * 1.15));
      if (!m || !far || busy(u) || engaged || Math.hypot(u.x - m.x, u.z - m.z) > 4) this.memo.set(u, { x: u.x, z: u.z, t: sim.time });
      else if (sim.time - m.t > 8) out.push({ kind: 'stuck', u, x: u.x, z: u.z, since: m.t });
    }
    // Ways that cross. Skirmishers pass through anybody, and are left out.
    const formed = live.filter((u) => u.form !== 'skirmish' && !u.garrison && !u.emplaced), ways = new Map(formed.map((u) => [u, this.way(u)]));
    for (let i = 0; i < formed.length; i++) for (let j = i + 1; j < formed.length; j++) {
      const a = formed[i], b = formed[j];
      if (a.side !== b.side) continue;
      const wa = ways.get(a), wb = ways.get(b);
      if (!wa && !wb) continue;
      let hit = null;
      if (wa && wb) {
        for (let p = 0; p + 1 < wa.length && !hit; p++) for (let q = 0; q + 1 < wb.length && !hit; q++) hit = Trouble.meet(wa[p], wa[p + 1], wb[q], wb[q + 1]);
      } else {
        // One marches, the other stands: does the way lie through the middle of his ground?
        const w = wa || wb, o = wa ? b : a, r = Math.max(3, o.halfW * 0.7);
        for (let p = 0; p + 1 < w.length && !hit; p++) {
          const dx = w[p + 1][0] - w[p][0], dz = w[p + 1][1] - w[p][1], l2 = dx * dx + dz * dz || 1;
          const t = clamp(((o.x - w[p][0]) * dx + (o.z - w[p][1]) * dz) / l2, 0, 1), x = w[p][0] + dx * t, z = w[p][1] + dz * t;
          if (Math.hypot(x - o.x, z - o.z) < r) hit = [x, z];
        }
      }
      if (hit) out.push({ kind: 'cross', u: a, v: b, x: hit[0], z: hit[1] });
    }
    this.list = out;
    return out;
  }
  // Where two legs cross, if they do and at a real angle (two columns on one road do not count).
  static meet(a, b, c, d) {
    const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1], den = rx * sz - rz * sx;
    if (Math.abs(den) < 0.4 * Math.hypot(rx, rz) * Math.hypot(sx, sz)) return null;
    const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den, k = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den;
    return t > 0 && t < 1 && k > 0 && k < 1 ? [a[0] + rx * t, a[1] + rz * t] : null;
  }
  count() {
    const n = { noway: 0, stuck: 0, cross: 0 };
    for (const q of this.list) n[q.kind]++;
    return n;
  }
  text() {
    return this.list.map((q) => (q.kind === 'cross' ? `cross  ${q.u.name} and ${q.v.name} at ${Math.round(q.x)},${Math.round(q.z)}` : `${q.kind}  ${q.u.name} at ${Math.round(q.u.x)},${Math.round(q.u.z)}${q.kind === 'noway' ? ' for ' + Math.round(q.x) + ',' + Math.round(q.z) : ''}`)).join('\n');
  }
}
// Maps of what the generals weigh, painted on the ground. The paint is thin enough for the ground
// and the troops to show through it. G cycles the layers, Shift+G switches
// whose point of view they take. Each layer is a grid of two-pace cells, worked out a few rows
// a frame and repainted when a pass is done.
const LAYERS = [
  { id: 'influence', name: 'Influence', lo: 'Britain', hi: 'France', note: 'whose strength holds the ground, dark line = the front' },
  { id: 'fire', name: 'Fire danger', lo: 'safe', hi: 'deadly', note: 'enemy fire as the general reckons it' },
  { id: 'exposure', name: 'Exposure', lo: 'dead ground', hi: 'seen by many', note: 'enemy units with a view of here' },
  { id: 'cover', name: 'Cover', lo: 'open', hi: 'sheltered', note: 'shelter from the nearest enemy' },
  { id: 'height', name: 'Height advantage', lo: 'below enemy', hi: 'above enemy', note: 'ground height against the enemy army' },
  { id: 'going', name: 'Going', lo: 'slow', hi: 'fast', note: 'marching speed for infantry' },
  { id: 'sites', name: 'Battery sites', lo: 'poor', hi: 'best', note: 'the general’s own score for a battery here' },
  { id: 'route', name: 'March cost', lo: 'quick and safe', hi: 'slow or under fire', note: 'ground and enemy fire, for the arm of the unit selected' },
];
class FieldLayers {
  constructor(game) { this.g = game; this.i = -1; this.side = 0; this.cell = 2; this.row = 0; this.val = null; this.scale = { lo: 0, hi: 1 }; }
  get on() { return this.i >= 0; }
  get layer() { return LAYERS[this.i]; }
  next() { this.i = this.i + 1 >= LAYERS.length ? -1 : this.i + 1; this.reset(); }
  flip() { this.side = 1 - this.side; this.reset(); }
  reset() { this.row = 0; this.ready = false; if (!this.on) this.g.R.setOverlay(null); }
  // A general for the side whose view the layers take: the computer's own, or a stand-in for
  // the player's army that only looks and never orders.
  general() {
    const own = (this.g.ai || []).find((q) => q.side === this.side);
    if (own) return own;
    if (!this.shadow || this.shadow.sim !== this.g.sim || this.shadow.side !== this.side) {
      const q = Object.create(General.prototype);
      Object.assign(q, { sim: this.g.sim, side: this.side, front: this.side === 0 ? 1 : -1, bold: 0.5, opening: 0, planT: 0, op: null, posture: 'offensive',
        mine: [], foes: [], obj: [], lineDepth: null, attackDepth: null, minX: 0, maxX: 0, rho: 1, held: 0, lost: 0,
        cost: new Map(), seen: new Map(), vel: new Map(), flankThreat: null, resU: null, sec: new Map(), slots: [], ext: new Map(), mainD: null, brigades: [], journal: [],
        useCommander: false, cplan: null, job: null, opp: new Opponent(), calib: { march: 1, assault: 0, loss: 1, kill: 1, side: this.side } });
      this.shadow = q;
    }
    this.shadow.picture();
    return this.shadow;
  }
  update(budget = 5) {
    if (!this.on) return;
    const sim = this.g.sim, map = sim.map, c = this.cell, gw = map.W / c, gh = map.H / c;
    if (!this.val || this.val.length !== gw * gh) this.val = new Float32Array(gw * gh);
    if (this.row === 0) this.prep = this.prepare();
    const t0 = performance.now();
    while (this.row < gh && performance.now() - t0 < budget) {
      for (let q = 0; q < gw; q++) this.val[this.row * gw + q] = this.sample((q + 0.5) * c, (this.row + 0.5) * c);
      this.row++;
    }
    if (this.row >= gh) { this.paint(gw, gh); this.row = 0; this.ready = true; }
  }
  prepare() {
    const sim = this.g.sim, side = this.side, wt = General.prototype.weight;
    const live = sim.units.filter((u) => !u.gone && !u.routing);
    const foes = live.filter((u) => u.side !== side), mine = live.filter((u) => u.side === side);
    const P = { foes, mine, wt };
    if (this.layer.id === 'height') {
      let s = 0, n = 0;
      for (const e of foes) { s += sim.map.height(e.x, e.z) * e.alive; n += e.alive; }
      P.hE = n ? s / n : 0;
    }
    if (this.layer.id === 'sites') { P.gen = this.general(); P.bat = mine.find((u) => u.cat === 'art'); }
    // Fire and march cost are the general's own numbers (General.dangerMap, Router.grid), not a
    // likeness of them worked out here: what is painted is what he decides by.
    if (this.layer.id === 'route' || this.layer.id === 'fire') {
      P.gen = this.general();
      if (!P.gen.danger || P.gen === this.shadow) P.gen.dangerMap();
      const sel = this.g.ui ? [...this.g.ui.sel].find((u) => !u.gone) : null;
      P.cat = this.arm = sel ? sel.cat : 'inf';
    }
    if (this.layer.id === 'cover') P.formed = foes.filter((e) => e.cat !== 'art' || e.form === 'deployed');
    return P;
  }
  sample(x, z) {
    const sim = this.g.sim, map = sim.map, P = this.prep, id = this.layer.id;
    if (id === 'going') return map.speedAt(x, z, 'inf');
    if (id === 'route') {
      const R = sim.router, c = R.cell(x, z), gr = R.grid(P.cat);
      if (gr.hard[c]) return NaN;
      return gr.cost[c] - 1 + (P.gen.danger ? P.gen.danger[c] * 0.7 : 0);
    }
    if (map.solid(x, z)) return NaN;
    if (id === 'fire') {
      // The general's grid, four paces to a cell, read smoothly between cell centres.
      const R = sim.router, d = P.gen.danger, cw = R.cw, ch = R.ch;
      const fx = clamp(x / RC - 0.5, 0, cw - 1.001), fz = clamp(z / RC - 0.5, 0, ch - 1.001), i = fx | 0, j = fz | 0, a = fx - i, b = fz - j;
      return lerp(lerp(d[j * cw + i], d[j * cw + i + 1], a), lerp(d[(j + 1) * cw + i], d[(j + 1) * cw + i + 1], a), b);
    }
    if (id === 'influence') {
      let v = 0;
      for (const u of sim.units) {
        if (u.gone || u.routing) continue;
        const d = Math.hypot(u.x - x, u.z - z);
        if (d < 110) v += (u.side === 0 ? 1 : -1) * P.wt(u) * Math.exp(-d / 30);
      }
      return v;
    }
    if (id === 'height') return map.height(x, z) - P.hE;
    if (id === 'cover') {
      let best = null, bd = 1e12;
      for (const e of P.formed) { const d = dist2(e.x, e.z, x, z); if (d < bd) { bd = d; best = e; } }
      return best ? 1 - sim.pointCover(x, z, best.x, best.z, false) : 0;
    }
    if (id === 'sites') {
      if (!P.bat) return NaN;
      const v = P.gen.siteScore(P.bat, x, z);
      return v < -1e8 ? NaN : v;
    }
    const p = { x, z };
    let v = 0;
    for (const e of P.foes) {
      const d = Math.hypot(e.x - x, e.z - z);
      if (d < 140 && sim.los(e, p)) v += e.cat === 'art' ? 2 : 1;
    }
    return v;
  }
  paint(gw, gh) {
    const id = this.layer.id, val = this.val, n = gw * gh, rgba = new Uint8Array(n * 4);
    const fin = [];
    for (let i = 0; i < n; i++) if (Number.isFinite(val[i])) fin.push(val[i]);
    fin.sort((a, b) => a - b);
    const pct = (p) => (fin.length ? fin[Math.min(fin.length - 1, Math.floor(p * fin.length))] : 1);
    let lo = 0, hi = 1, div = false;
    if (id === 'influence') { div = true; hi = Math.max(1, Math.abs(pct(0.02)), Math.abs(pct(0.98))); }
    else if (id === 'height') { div = true; hi = 6; }
    else if (id === 'fire' || id === 'route') hi = Math.max(1, pct(0.97));
    else if (id === 'exposure') hi = Math.max(4, pct(0.97));
    else if (id === 'going') { lo = 0.3; hi = 1.14; }
    else if (id === 'sites') { lo = pct(0.1); hi = Math.max(lo + 1, pct(0.99)); }
    this.scale = { lo, hi };
    const set = (i, r, g, b, a) => { rgba[i * 4] = r; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = b; rgba[i * 4 + 3] = a; };
    const mix = (a, b, t) => a.map((v, k) => Math.round(v + (b[k] - v) * t));
    for (let i = 0; i < n; i++) {
      const v = val[i];
      if (!Number.isFinite(v)) { set(i, 40, 36, 34, 80); continue; }
      if (div) {
        const t = clamp(v / hi, -1, 1);
        const pos = id === 'influence' ? [44, 82, 196] : [236, 196, 70], neg = id === 'influence' ? [200, 40, 30] : [60, 96, 170];
        const c = mix([238, 232, 220], t > 0 ? pos : neg, Math.abs(t));
        set(i, c[0], c[1], c[2], 45 + Math.abs(t) * 105);
        if (id === 'influence') {
          // The front: where the balance of strength changes hands.
          const r = (i % gw) + 1 < gw ? val[i + 1] : v, d = i + gw < n ? val[i + gw] : v;
          if ((v > 0) !== (r > 0) || (v > 0) !== (d > 0)) set(i, 30, 22, 18, 230);
        }
        continue;
      }
      const t = clamp((v - lo) / (hi - lo), 0, 1);
      let c, a;
      if (id === 'fire' || id === 'route') { c = t < 0.5 ? mix([250, 236, 160], [240, 160, 40], t * 2) : mix([240, 160, 40], [190, 20, 20], t * 2 - 1); a = v <= 0 ? 0 : 40 + t * 120; }
      else if (id === 'exposure') { c = v <= 0 ? [40, 150, 70] : mix([250, 220, 120], [200, 30, 30], t); a = v <= 0 ? 90 : 50 + t * 115; }
      else if (id === 'cover') { c = mix([220, 220, 210], [20, 150, 60], t); a = 30 + t * 135; }
      else if (id === 'going') { c = mix([110, 60, 120], [240, 240, 220], t); a = 40 + (1 - t) * 115; }
      else { c = t < 0.5 ? mix([50, 70, 160], [40, 170, 110], t * 2) : mix([40, 170, 110], [250, 230, 60], t * 2 - 1); a = 50 + t * 115; }
      set(i, c[0], c[1], c[2], a);
    }
    this.g.R.setOverlay(rgba, gw, gh);
  }
}

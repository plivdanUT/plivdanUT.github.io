'use strict';
// Everything on the overlay canvas: bitmap text, panels, the minimap, and the staff arrows.
// The overlay shares the game's low resolution, so UI pixels match the world's pixels.
const FONT = [0, 0, 0, 0, 0, 0, 0, 95, 0, 0, 0, 7, 0, 7, 0, 20, 127, 20, 127, 20, 36, 42, 127, 42, 18, 35, 19, 8, 100, 98, 54, 73, 86, 32, 80, 0, 8, 7, 3, 0,
  0, 28, 34, 65, 0, 0, 65, 34, 28, 0, 42, 28, 127, 28, 42, 8, 8, 62, 8, 8, 0, 128, 112, 48, 0, 8, 8, 8, 8, 8, 0, 0, 96, 96, 0, 32, 16, 8, 4, 2,
  62, 81, 73, 69, 62, 0, 66, 127, 64, 0, 114, 73, 73, 73, 70, 33, 65, 73, 77, 51, 24, 20, 18, 127, 16, 39, 69, 69, 69, 57, 60, 74, 73, 73, 49, 65, 33, 17, 9, 7,
  54, 73, 73, 73, 54, 70, 73, 73, 41, 30, 0, 0, 20, 0, 0, 0, 64, 52, 0, 0, 0, 8, 20, 34, 65, 20, 20, 20, 20, 20, 0, 65, 34, 20, 8, 2, 1, 89, 9, 6,
  62, 65, 93, 89, 78, 124, 18, 17, 18, 124, 127, 73, 73, 73, 54, 62, 65, 65, 65, 34, 127, 65, 65, 65, 62, 127, 73, 73, 73, 65, 127, 9, 9, 9, 1, 62, 65, 65, 81, 115,
  127, 8, 8, 8, 127, 0, 65, 127, 65, 0, 32, 64, 65, 63, 1, 127, 8, 20, 34, 65, 127, 64, 64, 64, 64, 127, 2, 28, 2, 127, 127, 4, 8, 16, 127, 62, 65, 65, 65, 62,
  127, 9, 9, 9, 6, 62, 65, 81, 33, 94, 127, 9, 25, 41, 70, 38, 73, 73, 73, 50, 3, 1, 127, 1, 3, 63, 64, 64, 64, 63, 31, 32, 64, 32, 31, 63, 64, 56, 64, 63,
  99, 20, 8, 20, 99, 3, 4, 120, 4, 3, 97, 89, 73, 77, 67, 0, 127, 65, 65, 65, 2, 4, 8, 16, 32, 0, 65, 65, 65, 127, 4, 2, 1, 2, 4, 64, 64, 64, 64, 64,
  0, 3, 7, 8, 0, 32, 84, 84, 120, 64, 127, 40, 68, 68, 56, 56, 68, 68, 68, 40, 56, 68, 68, 40, 127, 56, 84, 84, 84, 24, 0, 8, 126, 9, 2, 24, 164, 164, 156, 120,
  127, 8, 4, 4, 120, 0, 68, 125, 64, 0, 32, 64, 64, 61, 0, 127, 16, 40, 68, 0, 0, 65, 127, 64, 0, 124, 4, 120, 4, 120, 124, 8, 4, 4, 120, 56, 68, 68, 68, 56,
  252, 24, 36, 36, 24, 24, 36, 36, 24, 252, 124, 8, 4, 4, 8, 72, 84, 84, 84, 36, 4, 4, 63, 68, 36, 60, 64, 64, 32, 124, 28, 32, 64, 32, 28, 60, 64, 48, 64, 60,
  68, 40, 16, 40, 68, 76, 144, 144, 144, 124, 68, 100, 84, 76, 68];

const INK = '#2e2118', PAPER = '#dccba4', PAPER2 = '#c8b58a', PAPER3 = '#ecdfc0', DIM = '#7a6650', GOOD = '#3e7a3a', WARN = '#b8862a', BAD = '#a8322a';
const SIDE_COL = ['#2c52c4', '#c8281e'], SIDE_LIGHT = ['#7f9cf0', '#f0806e'];

function glyphs(ch) {
  const c = ch.charCodeAt(0) - 32;
  if (c < 0 || c > 90) return null;
  return FONT.slice(c * 5, c * 5 + 5);
}
function textW(s, k = 1) {
  let w = 0;
  for (const ch of s) {
    if (ch === ' ') { w += 3 * k; continue; }
    const g = glyphs(ch);
    if (!g) continue;
    let a = 0, b = 4;
    while (a < 4 && !g[a]) a++;
    while (b > 0 && !g[b]) b--;
    w += (b - a + 2) * k;
  }
  return w;
}
// Words are drawn once, pixel by pixel, onto a little canvas of their own, and after that copied
// whole: a frame shows a few hundred words, and drawing every pixel of every letter each frame
// was a large part of the time a frame took.
const TEXT_CACHE = new Map();
function text(c, s, x, y, col, k = 1) {
  c.fillStyle = col;
  x = Math.round(x); y = Math.round(y);
  s = String(s);
  if (typeof col !== 'string' || !s.length) { textPixels(c, s, x, y, k); return; }
  const key = col + '|' + k + '|' + s;
  let cv = TEXT_CACHE.get(key);
  if (cv === undefined) {
    if (TEXT_CACHE.size > 3000) TEXT_CACHE.clear();
    const w = textW(s, k) + 4 * k;
    cv = null;
    if (w > 0) {
      cv = document.createElement('canvas');
      cv.width = w; cv.height = 8 * k;
      const q = cv.getContext('2d');
      q.fillStyle = col;
      textPixels(q, s, 0, 0, k);
    }
    TEXT_CACHE.set(key, cv);
  }
  if (cv) c.drawImage(cv, x, y);
}
function textPixels(c, s, x, y, k) {
  for (const ch of s) {
    if (ch === ' ') { x += 3 * k; continue; }
    const g = glyphs(ch);
    if (!g) continue;
    let a = 0, b = 4;
    while (a < 4 && !g[a]) a++;
    while (b > 0 && !g[b]) b--;
    for (let i = a; i <= b; i++) {
      for (let j = 0; j < 8; j++) if (g[i] & (1 << j)) c.fillRect(x + (i - a) * k, y + j * k, k, k);
    }
    x += (b - a + 2) * k;
  }
}
function shadowText(c, s, x, y, col, k = 1, back = '#1a120c') {
  text(c, s, x + k, y + k, back, k);
  text(c, s, x, y, col, k);
}
function panel(c, x, y, w, h, fill = PAPER) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  c.fillStyle = INK; c.fillRect(x + 1, y, w - 2, h); c.fillRect(x, y + 1, w, h - 2);
  c.fillStyle = fill; c.fillRect(x + 1, y + 1, w - 2, h - 2);
  c.fillStyle = PAPER3; c.fillRect(x + 1, y + 1, w - 2, 1);
  c.fillStyle = PAPER2; c.fillRect(x + 1, y + h - 2, w - 2, 1);
}
function bar(c, x, y, w, h, v, col) {
  c.fillStyle = INK; c.fillRect(x, y, w, h);
  c.fillStyle = '#6a5a44'; c.fillRect(x + 1, y + 1, w - 2, h - 2);
  c.fillStyle = col; c.fillRect(x + 1, y + 1, Math.round((w - 2) * clamp(v, 0, 1)), h - 2);
}
function fillTri(c, a, b, d) {
  const pts = [a, b, d].sort((p, q) => p[1] - q[1]);
  const y0 = Math.ceil(pts[0][1]), y1 = Math.floor(pts[2][1]);
  const edge = (p, q, y) => (q[1] === p[1] ? p[0] : p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]));
  for (let y = y0; y <= y1; y++) {
    const xa = edge(pts[0], pts[2], y);
    const xb = y < pts[1][1] ? edge(pts[0], pts[1], y) : edge(pts[1], pts[2], y);
    const l = Math.round(Math.min(xa, xb)), r = Math.round(Math.max(xa, xb));
    c.fillRect(l, y, r - l + 1, 1);
  }
}
function chaikin(p, it = 2) {
  let a = p;
  for (let k = 0; k < it; k++) {
    if (a.length < 3) return a;
    const o = [a[0]];
    for (let i = 0; i < a.length - 1; i++) {
      const u = a[i], v = a[i + 1];
      o.push([u[0] * 0.75 + v[0] * 0.25, u[1] * 0.75 + v[1] * 0.25], [u[0] * 0.25 + v[0] * 0.75, u[1] * 0.25 + v[1] * 0.75]);
    }
    o.push(a[a.length - 1]);
    a = o;
  }
  return a;
}

// The debug overlay's colour for each role (see roleChar in debug.js), and the letters the
// battalions carry, as the layer key names them.
const ROLE_COL = { t: '#ff8a20', a: '#ff5a3a', p: '#f0c040', h: '#4ab0ff', f: '#c070ff', e: '#70e0e0', r: '#ffffff', s: '#a0e070', k: '#ff9ad0', c: '#c0a0ff', g: '#e0e0e0', z: '#909090', u: '#b0b0b0', '!': '#ff2020' };
const ROLE_KEY = [['a', 'A attack'], ['p', 'P pin'], ['h', 'H hold'], ['r', 'R reserve'], ['t', 'T turn'], ['f', 'F flank'], ['e', 'E guns'], ['z', 'Z rest']];
class UI {
  constructor(canvas, game) {
    this.cv = canvas;
    this.c = canvas.getContext('2d');
    this.g = game;
    this.sel = new Set();
    this.drag = null;
    this.mouse = [0, 0];
    this.buttons = [];
    this.keys = {};
    this.notes = [];
    this.moveFeedback = new Map();
    this.moveFeedbackUntil = 0;
    this.logOpen = false;
    this.logScroll = 0;
    this.logScrollMax = 0;
    this.logRect = null;
    this.wrapCache = new WeakMap();
    this.hover = null;
    this.mini = null;
    this.tip = '';
    this.showUnits = true;
    try { this.showUnits = localStorage.getItem('ph.units') !== '0'; } catch (e) { /* storage blocked */ }
    this.bind();
  }
  // In watch mode (player 2) any unit can be selected for a look, but none takes orders.
  own(u) { return this.g.player === 2 || u.side === this.g.player; }
  canOrder(u) { return this.g.player !== 2 && u.side === this.g.player && !u.gone && !u.routing; }
  scr(e) {
    const r = this.cv.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * this.cv.width, ((e.clientY - r.top) / r.height) * this.cv.height];
  }
  bind() {
    const cv = this.cv;
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); this.down(e); });
    cv.addEventListener('pointermove', (e) => this.move(e));
    cv.addEventListener('pointerup', (e) => this.up(e));
    // A drag the browser takes away (a touch turned into a scroll, a lost capture) is dropped.
    cv.addEventListener('pointercancel', () => { this.drag = null; });
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.g.mode !== 'battle' || (this.g.atlas && this.g.atlas.staffOpen)) return;
      const p = this.scr(e), lr = this.logOpen ? this.logRect : null;
      if (lr && p[0] >= lr.x && p[1] >= lr.y && p[0] < lr.x + lr.w && p[1] < lr.y + lr.h) {
        this.logScroll = clamp(this.logScroll + (e.deltaY > 0 ? 18 : -18), 0, this.logScrollMax || 0);
        return;
      }
      this.g.zoom(e.deltaY > 0 ? -1 : 1);
    }, { passive: false });
    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
    window.addEventListener('blur', () => { this.keys = {}; });
  }
  buttonAt(p) {
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (p[0] >= b.x && p[1] >= b.y && p[0] < b.x + b.w && p[1] < b.y + b.h) return b;
    }
    return null;
  }
  down(e) {
    const g = this.g;
    g.sound.init();
    const p = this.scr(e);
    this.mouse = p;
    const b = this.buttonAt(p);
    if (b) { if (b.fn && !b.off) { g.sound.play('click'); b.fn(); } this.drag = { type: 'ui' }; return; }
    if (g.mode === 'end' && g.atlas) {
      const sr = g.atlas.scrubRect;
      if (sr && p[0] >= sr.x && p[1] >= sr.y && p[0] < sr.x + sr.w && p[1] < sr.y + sr.h) {
        g.atlas.scrubFromX(p[0], sr);
        this.drag = { type: 'scrub', rect: sr };
        return;
      }
      return;
    }
    if (g.mode !== 'battle') return;
    if (g.atlas && g.atlas.staffOpen) { this.drag = { type: 'ui' }; return; }
    if (this.logRect && p[0] >= this.logRect.x && p[1] >= this.logRect.y && p[0] < this.logRect.x + this.logRect.w && p[1] < this.logRect.y + this.logRect.h) {
      this.drag = { type: 'ui' };
      return;
    }
    if (this.mini && p[0] >= this.mini.x && p[1] >= this.mini.y && p[0] < this.mini.x + this.mini.w && p[1] < this.mini.y + this.mini.h) {
      this.drag = { type: 'mini' };
      g.follow = false;
      if (g.director) g.director.stopMotion();
      this.miniJump(p);
      return;
    }
    if (e.button === 1) { g.follow = false; if (g.director) g.director.stopMotion(); this.drag = { type: 'pan', p, cx: g.cam.x, cz: g.cam.z }; return; }
    const w = g.cam.unproject(p[0], p[1], g.map);
    if (e.button === 2) {
      if ([...this.sel].some((u) => this.canOrder(u))) this.drag = { type: 'arrow', pts: [w], start: p, front: e.ctrlKey || e.altKey };
      return;
    }
    const under = this.unitAt(p, w);
    if (under && this.sel.has(under) && this.canOrder(under)) {
      // Dragging out of a selected unit draws its arrow, for trackpads and touch.
      this.drag = { type: 'arrow', pts: [[under.x, under.z], w], start: p, left: true, unit: under };
      return;
    }
    this.drag = { type: 'box', a: p, b: p };
  }
  move(e) {
    const g = this.g, p = this.scr(e);
    this.mouse = p;
    const d = this.drag;
    if (!d) return;
    if (d.type === 'scrub' && g.mode === 'end' && g.atlas) { g.atlas.scrubFromX(p[0], d.rect); return; }
    if (g.mode !== 'battle') return;
    if (d.type === 'box') d.b = p;
    else if (d.type === 'mini') this.miniJump(p);
    else if (d.type === 'pan') {
      const c = g.cam, dx = (p[0] - d.p[0]) / c.ppu, dy = (p[1] - d.p[1]) / c.ppu / Math.sin(c.pitch);
      c.x = d.cx - dx * c.right[0] - dy * Math.sin(c.yaw);
      c.z = d.cz - dx * c.right[2] - dy * Math.cos(c.yaw);
    } else if (d.type === 'arrow') {
      const w = g.cam.unproject(p[0], p[1], g.map), l = d.pts[d.pts.length - 1];
      if (d.front) d.pts = [d.pts[0], w];
      else if (Math.hypot(w[0] - l[0], w[1] - l[1]) > 2.4) d.pts.push(w);
    }
  }
  up(e) {
    const g = this.g, p = this.scr(e), d = this.drag;
    this.drag = null;
    if (!d || g.mode !== 'battle') return;
    if (d.type === 'box') {
      const moved = Math.hypot(d.a[0] - d.b[0], d.a[1] - d.b[1]) > 4;
      if (!e.shiftKey) this.sel.clear();
      if (moved) {
        const x0 = Math.min(d.a[0], d.b[0]), x1 = Math.max(d.a[0], d.b[0]), y0 = Math.min(d.a[1], d.b[1]), y1 = Math.max(d.a[1], d.b[1]);
        for (const u of g.sim.units) {
          if (!this.own(u) || u.gone) continue;
          const s = g.cam.project(u.x, g.map.height(u.x, u.z), u.z);
          if (s[0] >= x0 && s[0] <= x1 && s[1] >= y0 && s[1] <= y1) this.sel.add(u);
        }
      } else {
        const w = g.cam.unproject(p[0], p[1], g.map), u = this.unitAt(p, w);
        if (u && this.own(u)) this.sel.add(u);
      }
    } else if (d.type === 'arrow') {
      const w = g.cam.unproject(p[0], p[1], g.map);
      if (d.left && Math.hypot(p[0] - d.start[0], p[1] - d.start[1]) < 5) {
        if (e.shiftKey) this.sel.delete(d.unit);
        else { this.sel.clear(); this.sel.add(d.unit); }
        return;
      }
      const long = d.pts.length > 1 && Math.hypot(d.pts[0][0] - w[0], d.pts[0][1] - w[1]) > 4;
      this.issue(d.pts, w, p, d.front && long);
    }
  }
  unitAt(p, w) {
    const g = this.g;
    let best = null, bd = 1e9;
    for (const u of g.sim.units) {
      if (u.gone) continue;
      let d = 1e9;
      for (let i = 0; i < u.men.length; i += 2) {
        const m = u.men[i];
        if (!m.alive) continue;
        const dd = dist2(m.x, m.z, w[0], w[1]);
        if (dd < d) d = dd;
      }
      if (u.garrison) d = dist2(u.x, u.z, w[0], w[1]) * 0.3;
      if (d < bd) { bd = d; best = u; }
    }
    return bd < 12 ? best : null;
  }
  issue(pts, w, p, front) {
    const g = this.g, sim = g.sim;
    const units = [...this.sel].filter((u) => this.canOrder(u));
    this.moveFeedback.clear();
    if (!units.length) return;
    const moved = front || pts.length > 3 || Math.hypot(pts[0][0] - w[0], pts[0][1] - w[1]) > 8;
    const under = this.unitAt(p, w);
    if (!moved || (under && under.side !== g.player && pts.length < 6 && !front)) {
      if (under && under.side !== g.player) {
        for (const u of units) sim.orderAttack(u, under);
        if (g.audio) g.audio.uiOrder(units[0].cat);
        return;
      }
      const b = sim.map.ob[sim.map.idx(w[0], w[1])] === OB.BUILDING ? sim.map.nearestBuilding(w[0], w[1], 12) : null;
      if (b && !b.garrison) {
        const inf = units.find((u) => u.cat === 'inf');
        if (inf) { sim.orderGarrison(inf, b); if (g.audio) g.audio.uiOrder('inf'); return; }
      }
    }
    const sketch = pts.length < 2 ? [[units.reduce((s, u) => s + u.x, 0) / units.length, units.reduce((s, u) => s + u.z, 0) / units.length], w] : pts;
    this.moveFeedbackUntil = g.clock + 5;
    for (const u of this.sel) {
      if (u.routing && !u.gone) this.moveFeedback.set(u, { status: 'Routing' });
    }
    for (const o of this.plan(units, sketch, front)) {
      const u = o.u;
      if (u.emplaced) {
        this.moveFeedback.set(u, { status: 'Emplaced' });
        continue;
      }
      u.drawn = o.path;
      sim.orderMove(u, o.path, { face: o.face, run: this.keys.Shift || g.runMode });
      const target = o.path[o.path.length - 1];
      const end = u.path && u.path[u.path.length - 1];
      if (!target || !end) continue;
      const adjusted = Math.hypot(end[0] - target[0], end[1] - target[1]) > 1;
      if (u.noWay) {
        this.moveFeedback.set(u, { status: 'Blocked', mark: [u.noWay.x, u.noWay.z] });
      } else {
        this.moveFeedback.set(u, { status: adjusted ? 'Adjusted' : 'Accepted', mark: adjusted ? target : null });
      }
    }
    if (g.audio) g.audio.uiOrder(units[0].cat);
  }
  // Turns a sketch into one order per unit. Several units go abreast with a small interval
  // between them, ordered as they stand now, so nobody crosses another's front. A frontage
  // line (Ctrl or Alt with right-drag) sets where the line stands and which way it faces.
  plan(units, pts, front) {
    if (!units.length || pts.length < 2) return [];
    const half = (u) => u.halfW + 2.5;
    const cx = units.reduce((s, u) => s + u.x, 0) / units.length, cz = units.reduce((s, u) => s + u.z, 0) / units.length;
    const out = [];
    if (front) {
      const A = pts[0], B = pts[pts.length - 1];
      let dx = B[0] - A[0], dz = B[1] - A[1];
      const L = Math.hypot(dx, dz) || 1;
      dx /= L; dz /= L;
      // Face away from where the troops stand now: they march up to the line and look past it.
      let fx = dz, fz = -dx;
      if ((cx - A[0]) * fx + (cz - A[1]) * fz > 0) { fx = -fx; fz = -fz; }
      const face = Math.atan2(fx, fz);
      const list = [...units].sort((a, b) => ((a.x - A[0]) * dx + (a.z - A[1]) * dz) - ((b.x - A[0]) * dx + (b.z - A[1]) * dz));
      const need = list.reduce((s, u) => s + 2 * half(u), 0);
      const gap = list.length > 1 && need < L ? (L - need) / (list.length - 1) : 0;
      let t = need < L && list.length > 1 ? 0 : L / 2 - need / 2;
      for (const u of list) {
        t += half(u);
        out.push({ u, path: [[A[0] + dx * t, A[1] + dz * t]], face, w: u.halfW });
        t += half(u) + gap;
      }
      return out;
    }
    const path = resample(chaikin(pts, 2), 3);
    const n = path.length;
    const a = path[Math.max(0, n - 3)], b = path[n - 1];
    const face = Math.atan2(b[0] - a[0], b[1] - a[1]);
    const k0 = Math.min(3, n - 1);
    const dx0 = path[k0][0] - path[0][0], dz0 = path[k0][1] - path[0][1], l0 = Math.hypot(dx0, dz0) || 1;
    const list = [...units].sort((p, q) => ((p.x - cx) * dz0 - (p.z - cz) * dx0) - ((q.x - cx) * dz0 - (q.z - cz) * dx0));
    const need = list.reduce((s, u) => s + 2 * half(u), 0);
    let t = -need / 2;
    for (const u of list) {
      t += half(u);
      const off = list.length > 1 ? t : 0;
      t += half(u);
      const own = path.map((q, i) => {
        const r = path[Math.min(n - 1, i + 1)], s = path[Math.max(0, i - 1)];
        const tx = r[0] - s[0], tz = r[1] - s[1], l = Math.hypot(tx, tz) || 1;
        return [q[0] + (tz / l) * off, q[1] - (tx / l) * off];
      });
      own.shift();
      const o = { u, path: own, face, w: u.halfW };
      // Ending a march a few paces short of a hedge or wall, the battalion lines up along it.
      const e = own[own.length - 1];
      const a = e && u.cat !== 'cav' ? this.g.sim.alignToBarrier(u, e[0], e[1], face, 5) : null;
      if (a) { own[own.length - 1] = [a.x, a.z]; o.face = a.dir; }
      out.push(o);
    }
    return out;
  }
  // Pale bars where each unit will stand, with a tick on the side it will face.
  ghost(o, col) {
    const g = this.g, c = this.c, cam = g.cam, map = g.map;
    const e = o.path[o.path.length - 1];
    if (!e) return;
    const cs = Math.cos(o.face), sn = Math.sin(o.face);
    const P = (lx, lz) => {
      const x = e[0] + lx * cs + lz * sn, z = e[1] - lx * sn + lz * cs;
      return cam.project(x, map.height(x, z) + 0.2, z);
    };
    const seg = (a, b) => {
      const st = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
      for (let i = 0; i <= st; i++) c.fillRect(Math.round(lerp(a[0], b[0], i / st)), Math.round(lerp(a[1], b[1], i / st)), 1, 2);
    };
    let front = 0;
    c.fillStyle = col;
    // Project the assigned rank positions onto the destination terrain during the drag.
    const u = o.u;
    if (u.cat === 'inf' && !u.garrison && u.form !== 'wall') {
      for (const m of u.men) {
        if (!m.alive || m.role || m.left) continue;
        const pt = P(m.lx, m.lz);
        c.fillRect(Math.round(pt[0]), Math.round(pt[1]), 2, 2);
        front = Math.max(front, m.lz);
      }
    }
    c.fillStyle = INK;
    seg(P(-o.w, front - 0.6), P(o.w, front - 0.6));
    c.fillStyle = col;
    seg(P(-o.w, front), P(o.w, front));
    seg(P(0, front), P(0, front + 2.4));
  }
  miniJump(p) {
    const m = this.mini, g = this.g;
    g.cam.x = ((p[0] - m.x) / m.w) * g.map.W;
    g.cam.z = ((p[1] - m.y) / m.h) * g.map.H;
  }
  key(e, on) {
    const g = this.g;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    this.keys[k] = on;
    // Enter starts the battle from the title screen and leaves the end screen.
    if (on && e.key === 'Enter' && g.mode === 'menu') { g.sound.init(); g.start(); return; }
    if (on && g.mode === 'end') {
      if (e.key === ' ' && g.atlas) { e.preventDefault(); g.atlas.togglePlay(); return; }
      if (e.key === 'ArrowLeft' && g.atlas) { e.preventDefault(); g.atlas.stepTP(-1); return; }
      if (e.key === 'ArrowRight' && g.atlas) { e.preventDefault(); g.atlas.stepTP(1); return; }
      if (e.key === 'Enter' || e.key === 'Escape') { g.toMenu(); return; }
      return;
    }
    if (!on || g.mode !== 'battle') return;
    if (e.key === ' ' || e.key === 'Tab') e.preventDefault();
    if (k === 'k' && g.atlas) { g.atlas.toggleStaff(); return; }
    if (g.atlas && g.atlas.staffOpen) {
      if (k === 'Escape') { g.atlas.toggleStaff(); return; }
      if (k === 'Tab') { g.atlas.flipSide(); return; }
      if (k === ' ') { g.togglePause(); return; }
      return;
    }
    const forSel = (fn) => { for (const u of this.sel) if (this.canOrder(u)) fn(u); };
    const sim = g.sim;
    if (k === 'v') { g.follow = !g.follow; if (!g.follow && g.director) g.director.stopMotion(); return; }
    if (k === 'u') { this.toggleUnits(); return; }
    if (k === 'j') { this.toggleLog(); return; }
    if (k === 'z' && g.player === 2) { g.autoZoom = !g.autoZoom; g.note(null, g.autoZoom ? 'Director auto-zoom on' : 'Director auto-zoom off'); return; }
    if (k === 'g') { if (e.shiftKey) g.layers.flip(); else g.layers.next(); return; }
    if (k === '`') { g.R.debug = (g.R.debug + 1) % DEBUG_MODES.length; return; }
    const map = { 1: 'line', 2: 'column', 3: 'square', 4: 'skirmish' };
    // 5: man the stockade (a unit inside a fort).
    if (k === '5') { forSel((u) => sim.orderWall(u)); return; }
    if (map[k]) { forSel((u) => sim.orderForm(u, map[k])); return; }
    switch (k) {
      case ' ': g.togglePause(); break;
      case 'h': forSel((u) => sim.orderHalt(u)); break;
      case 'c': this.chargeSelected(); break;
      case 'f': forSel((u) => sim.orderHold(u, !u.hold)); break;
      case 'r': if (g.player !== 2) g.runMode = !g.runMode; break;
      case 'l': forSel((u) => sim.orderLimber(u)); break;
      case 'm':
        if (e.shiftKey) {
          const off = g.sound.toggleMusic();
          g.note(null, off ? 'Drums, fifes and bugles muted (Shift+M)' : 'Drums, fifes and bugles on');
        } else g.sound.toggle();
        break;
      case '+': case '=': g.speedUp(1); break;
      case '-': g.speedUp(-1); break;
      case 'Tab': this.cycle(); break;
      case 'Escape': this.sel.clear(); break;
      default:
    }
  }
  chargeSelected() {
    const g = this.g, sim = g.sim;
    const units = [...this.sel].filter((u) => this.canOrder(u) && u.cat !== 'art');
    if (!units.length) return;
    let charged = 0, why = null, who = units[0];
    for (const u of units) {
      let best = null, bd = 90 * 90, rout = null, rd = 90 * 90;
      for (const e of sim.units) {
        if (e.side === u.side || e.gone) continue;
        const d = dist2(e.x, e.z, u.x, u.z);
        if (e.routing) { if (d < rd) { rd = d; rout = e; } }
        else if (d < bd) { bd = d; best = e; }
      }
      const tgt = best || rout;
      if (!tgt) { if (!why) { why = 'No enemy in reach to charge'; who = u; } continue; }
      const nw = u.noCharge;
      if (u.winded > 0) { if (!why) { why = `${u.name} is winded`; who = u; } continue; }
      if (nw && nw.id === tgt.id && sim.time - nw.t < 15 && nw.rev === sim.router.rev) { if (!why) { why = `${u.name}: no way through`; who = u; } continue; }
      sim.orderCharge(u, tgt);
      if (u.order === 'charge' && u.tgt === tgt) charged++;
      else if (!why) { why = `${u.name} cannot charge`; who = u; }
    }
    if (!charged && why) g.note(who, why);
  }
  cycle() {
    const g = this.g;
    const list = g.sim.units.filter((u) => this.own(u) && !u.gone);
    if (!list.length) return;
    const cur = [...this.sel][0], i = list.indexOf(cur);
    const n = list[(i + 1) % list.length];
    this.sel.clear();
    this.sel.add(n);
    g.lookAt(n.x, n.z);
  }
  button(x, y, w, h, label, fn, o = {}) {
    const c = this.c;
    const hot = !o.off && this.mouse[0] >= x && this.mouse[1] >= y && this.mouse[0] < x + w && this.mouse[1] < y + h;
    panel(c, x, y, w, h, o.on ? '#b8d090' : hot ? PAPER3 : o.off ? PAPER2 : PAPER);
    const tw = textW(label, o.k || 1);
    text(c, label, x + (w - tw) / 2, y + (h - 7 * (o.k || 1)) / 2, o.off ? DIM : INK, o.k || 1);
    this.buttons.push({ x, y, w, h, fn, off: o.off, tip: o.tip });
    if (hot && o.tip) this.tip = o.tip;
  }
  // Tapered staff-map arrow: thin at the tail, broad at the head, drawn on the ground plane.
  arrow(pts, col, o = {}) {
    const g = this.g, c = this.c, cam = g.cam, map = g.map;
    if (pts.length < 2) return;
    const sm = chaikin(pts, 2);
    const scr = sm.map((p) => cam.project(p[0], map.height(p[0], p[1]) + 0.3, p[1]));
    const n = scr.length;
    const w0 = o.w0 || 1.5, w1 = o.w1 || 4;
    const stamp = (extra, color) => {
      c.fillStyle = color;
      for (let i = 0; i < n - 1; i++) {
        const a = scr[i], b = scr[i + 1], steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
        for (let k = 0; k <= steps; k++) {
          const t = k / Math.max(1, steps);
          const f = (i + t) / (n - 1);
          const w = Math.round(lerp(w0, w1, f) + extra);
          c.fillRect(Math.round(lerp(a[0], b[0], t) - w / 2), Math.round(lerp(a[1], b[1], t) - w / 2), w, w);
        }
      }
    };
    const last = sm[sm.length - 1], prev = sm[Math.max(0, sm.length - 5)];
    const dx = last[0] - prev[0], dz = last[1] - prev[1], l = Math.hypot(dx, dz) || 1;
    const ux = dx / l, uz = dz / l, head = o.head || 6, hw = head * 0.72;
    const P = (x, z) => cam.project(x, map.height(last[0], last[1]) + 0.3, z);
    const tip = P(last[0] + ux * head, last[1] + uz * head);
    const L = P(last[0] - uz * hw, last[1] + ux * hw), R2 = P(last[0] + uz * hw, last[1] - ux * hw);
    const out = o.ink || INK;
    if (!o.noOutline) {
      stamp(2, out);
      c.fillStyle = out;
      fillTri(c, [tip[0], tip[1] - 1], [L[0] - 1, L[1]], [R2[0] + 1, R2[1]]);
      fillTri(c, [tip[0], tip[1] + 1], [L[0], L[1] + 1], [R2[0], R2[1] + 1]);
    }
    stamp(0, col);
    c.fillStyle = col;
    fillTri(c, tip, L, R2);
  }
  note(u, s) {
    const side = u && u.side !== undefined ? u.side : -1;
    if (this.g.despatch) this.g.despatch.add(side, s, u ? u.x : undefined, u ? u.z : undefined);
  }
  buildMinimap() {
    const { map } = this.g;
    const k = 2, w = map.W / k | 0, h = map.H / k | 0;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const c = cv.getContext('2d');
    const im = c.createImageData(w, h);
    const S = map.season;
    const col = { [G.GRASS]: S.grass[1], [G.MEADOW]: S.meadow[1], [G.TALL]: S.tall[1], [G.WHEAT]: S.wheat[2], [G.PLOUGH]: S.plough[2], [G.MUD]: S.mud[1], [G.ROAD]: S.road[2], [G.WATER]: S.water, [G.YARD]: S.yard[1], [G.WOOD]: S.wood[0] };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * k * map.W + x * k;
      let cc = col[map.g[i]];
      const o = map.ob[i];
      if (o === OB.BUILDING) cc = 0x8a4a34;
      else if (o === OB.HEDGE) cc = S.hedge;
      else if (o === OB.WALL) cc = 0x8a867c;
      else if (o === OB.PALISADE) cc = 0x5e4228;
      else if (o === OB.PARAPET) cc = 0xb0aa9c;
      const h0 = map.height(x * k, y * k), h1 = map.height(x * k + 3, y * k + 3);
      const sh = clamp(1 + (h0 - h1) * 0.16, 0.8, 1.2);
      const r = rgb(cc), q = (y * w + x) * 4;
      im.data[q] = r[0] * sh; im.data[q + 1] = r[1] * sh; im.data[q + 2] = r[2] * sh; im.data[q + 3] = 255;
    }
    c.putImageData(im, 0, 0);
    this.miniImg = cv;
  }
  drawField() {
    const g = this.g, c = this.c, cam = g.cam, sim = g.sim, map = g.map;
    // Arrows on the ground: the current sketch, then standing orders.
    for (const u of sim.units) {
      if (u.gone || !this.own(u) || !u.path || u.routing) continue;
      // Watching, only the selected units' marches are drawn: two armies' arrows bury the field.
      if (g.player === 2 && !this.sel.has(u)) continue;
      const pts = [[u.x, u.z], ...u.path.slice(u.pi)];
      if (Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 3) continue;
      const hot = this.sel.has(u);
      this.arrow(pts, hot ? SIDE_LIGHT[u.side] : SIDE_COL[u.side], { w0: hot ? 1.4 : 1, w1: hot ? 3.4 : 2, head: hot ? 5 : 3.6, ink: hot ? INK : '#3a2c20' });
    }
    if (this.drag && this.drag.type === 'arrow' && this.drag.pts.length > 1) {
      const d = this.drag;
      const base = [...this.sel][0];
      const units = [...this.sel].filter((u) => this.canOrder(u));
      const long = Math.hypot(d.pts[0][0] - d.pts[d.pts.length - 1][0], d.pts[0][1] - d.pts[d.pts.length - 1][1]) > 4;
      if (d.front) {
        const a = d.pts[0], b = d.pts[d.pts.length - 1];
        const pa = cam.project(a[0], map.height(a[0], a[1]) + 0.3, a[1]), pb = cam.project(b[0], map.height(b[0], b[1]) + 0.3, b[1]);
        const st = Math.max(1, Math.ceil(Math.hypot(pb[0] - pa[0], pb[1] - pa[1])));
        c.fillStyle = '#f4e4a0';
        for (let i = 0; i <= st; i += 2) c.fillRect(Math.round(lerp(pa[0], pb[0], i / st)), Math.round(lerp(pa[1], pb[1], i / st)), 1, 1);
      } else this.arrow(d.pts, '#f4e4a0', { w0: 1.6, w1: 4.4, head: 6 });
      if ((d.front ? long : d.pts.length > 3) && units.length) {
        for (const o of this.plan(units, d.pts, d.front && long)) this.ghost(o, SIDE_LIGHT[o.u.side]);
      }
      if (base && d.pts.length > 3) {
        const l = d.pts[d.pts.length - 1];
        const dist = Math.round(d.pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - d.pts[i - 1][0], p[1] - d.pts[i - 1][1]) : 0), 0));
        const s = cam.project(l[0], map.height(l[0], l[1]), l[1]);
        const ter = map.ob[map.idx(l[0], l[1])] ? OB_NAME[map.ob[map.idx(l[0], l[1])]] : GROUND_NAME[map.g[map.idx(l[0], l[1])]];
        shadowText(c, `${ter}  ${dist}0 yds`, s[0] + 7, s[1] - 10, PAPER3);
      }
    }
    if (g.clock < this.moveFeedbackUntil) {
      for (const u of this.sel) {
        const feedback = this.moveFeedback.get(u);
        if (!feedback || !feedback.mark) continue;
        const [x, z] = feedback.mark;
        const [px, py] = cam.project(x, map.height(x, z) + 0.3, z).map(Math.round);
        c.fillStyle = feedback.status === 'Blocked' ? BAD : WARN;
        for (let i = -3; i <= 3; i++) {
          c.fillRect(px + i, py + i, 1, 1);
          c.fillRect(px + i, py - i, 1, 1);
        }
      }
    }
    // Selection brackets and unit pennants.
    for (const u of sim.units) {
      if (u.gone) continue;
      const hot = this.sel.has(u);
      const gy = map.height(u.x, u.z);
      const s = cam.project(u.x, gy + 5.4, u.z);
      if (s[0] < -30 || s[1] < -30 || s[0] > cam.w + 30 || s[1] > cam.h + 30) continue;
      if (hot && this.own(u)) this.bracket(u);
      const own = this.own(u);
      // Pennants where the figures are too small to read (the widest zooms), or for a unit
      // selected or breaking.
      const show = hot || cam.ppu <= 4;
      if (show || u.routing) {
        const x = Math.round(s[0]), y = Math.round(s[1]);
        const w = 11;
        c.fillStyle = INK; c.fillRect(x - 1, y - 1, w + 2, 8); c.fillRect(x - 1, y, 1, 11);
        c.fillStyle = SIDE_COL[u.side]; c.fillRect(x, y, w, 6);
        this.icon(u, x + 1, y + 1);
        if (own) bar(c, x - 1, y + 7, w + 2, 3, u.morale / 100, u.morale > 55 ? GOOD : u.morale > 30 ? WARN : BAD);
      }
      if (u.routing) {
        let rx = s[0] - 8, ry = s[1] - 10;
        const lr = this.logRect;
        if (lr && rx + 26 > lr.x && rx < lr.x + lr.w && ry + 8 > lr.y && ry < lr.y + lr.h) {
          ry = Math.max(lr.y + lr.h + 2, s[1] + 12);
        }
        shadowText(c, 'ROUT', rx, ry, '#ffd0a0');
      }
    }
  }
  icon(u, x, y) {
    const c = this.c;
    c.fillStyle = '#fff';
    if (u.cat === 'inf') {
      c.fillRect(x, y, 9, 4);
      c.fillStyle = SIDE_COL[u.side];
      for (let i = 0; i < 4; i++) { c.fillRect(x + 1 + i * 2, y + i, 1, 1); c.fillRect(x + 7 - i * 2, y + i, 1, 1); }
    } else if (u.cat === 'cav') {
      c.fillRect(x, y, 9, 4);
      c.fillStyle = SIDE_COL[u.side];
      for (let i = 0; i < 8; i++) c.fillRect(x + 1 + i, y + (i >> 1), 1, 1);
    } else {
      c.fillRect(x + 1, y + 1, 7, 2);
      c.fillStyle = '#ffd040';
      c.fillRect(x + 4, y + 1, 1, 2);
    }
  }
  bracket(u) {
    const g = this.g, c = this.c, cam = g.cam, map = g.map;
    const hw = u.halfW + 1.8;
    const hd = u.form === 'column' ? u.alive / 24 * 2 + 3 : u.form === 'square' ? hw : u.cat === 'cav' ? 6 : u.form === 'skirmish' ? 6 : 4;
    const cs = Math.cos(u.dir), sn = Math.sin(u.dir);
    const P = (lx, lz) => {
      const x = u.x + lx * cs + lz * sn, z = u.z - lx * sn + lz * cs;
      return cam.project(x, map.height(x, z) + 0.2, z);
    };
    const corners = [[-hw, hd, 1, -1], [hw, hd, -1, -1], [hw, -hd, -1, 1], [-hw, -hd, 1, 1]];
    c.fillStyle = '#fff2c0';
    for (const [x, z, sx, sz] of corners) {
      const a = P(x, z), b = P(x + sx * 2.6, z), d = P(x, z + sz * 2.6);
      for (const e of [b, d]) {
        const st = Math.ceil(Math.hypot(e[0] - a[0], e[1] - a[1]));
        for (let i = 0; i <= st; i++) c.fillRect(Math.round(lerp(a[0], e[0], i / st)), Math.round(lerp(a[1], e[1], i / st)), 1, 1);
      }
    }
    const f = P(0, hd + 1.5), f2 = P(0, hd + 3.6);
    const st = Math.ceil(Math.hypot(f2[0] - f[0], f2[1] - f[1]));
    for (let i = 0; i <= st; i++) c.fillRect(Math.round(lerp(f[0], f2[0], i / st)), Math.round(lerp(f[1], f2[1], i / st)), 1, 1);
  }
  drawTop() {
    const g = this.g, c = this.c, W = c.canvas.width, sim = g.sim;
    const tw = 212, x = Math.round((W - tw) / 2);
    panel(c, x, 2, tw, 20);
    const s = [sim.strength(0), sim.strength(1)];
    text(c, 'France', x + 5, 4, SIDE_COL[0]);
    const bw = 58;
    bar(c, x + 5, 13, bw, 5, s[0], SIDE_COL[0]);
    const lbl = 'Britain';
    text(c, lbl, x + tw - 5 - textW(lbl), 4, SIDE_COL[1]);
    bar(c, x + tw - 5 - bw, 13, bw, 5, s[1], SIDE_COL[1]);
    const left = Math.max(0, sim.limit - sim.time), mm = Math.floor(left / 60), ss = Math.floor(left % 60);
    const clock = `${mm}:${String(ss).padStart(2, '0')}`;
    text(c, clock, x + tw / 2 - textW(clock) / 2, 4, INK);
    map3(sim, (o, i) => {
      const px = x + tw / 2 - (sim.map.objectives.length * 12 - 3) / 2 + i * 12;
      c.fillStyle = INK; c.fillRect(px, 13, 9, 6);
      c.fillStyle = o.owner < 0 ? PAPER2 : SIDE_COL[o.owner];
      c.fillRect(px + 1, 14, 7, 4);
    });
    let bx = 4;
    this.button(bx, 2, 16, 12, g.paused ? '>' : 'II', () => g.togglePause(), { tip: 'Pause or resume (Space). Orders can be drawn while paused.', on: g.paused });
    bx += 18;
    this.button(bx, 2, 20, 12, `x${g.speed}`, () => g.speedUp(0), { tip: 'Game speed' });
    bx += 22;
    this.button(bx, 2, 24, 12, 'Mute', () => g.sound.toggle(), { tip: 'Sound on or off (M)', on: g.sound.muted });
    bx += 26;
    this.button(bx, 2, 24, 12, 'Quit', () => g.toMenu(), { tip: 'Return to the title screen' });
    bx += 26;
    this.button(bx, 2, 30, 12, 'Follow', () => { g.follow = !g.follow; if (!g.follow && g.director) g.director.stopMotion(); }, { on: g.follow, tip: 'Director camera follows the action or selected unit (V)' });
    bx += 32;
    this.button(bx, 2, 26, 12, 'Units', () => this.toggleUnits(), { on: this.showUnits, tip: 'Show or hide the unit cards (U)' });
    bx += 28;
    this.button(bx, 2, 21, 12, 'Log', () => this.toggleLog(), { on: this.logOpen, tip: 'Show or hide the despatch log (J)' });
    bx += 23;
    if (g.atlas) {
      this.button(bx, 2, 23, 12, 'Map', () => g.atlas.toggleStaff(), { on: g.atlas.staffOpen, tip: 'Open live staff map (K)' });
    }
    if (g.player === 2) {
      this.button(W - 32, 2, 28, 12, 'Zoom', () => { g.autoZoom = !g.autoZoom; }, { on: g.autoZoom, tip: 'Auto-zoom with the director camera (Z)' });
    }
    if (g.paused) {
      const msg = g.player === 2 ? 'Paused: press Space to watch' : 'Paused: draw your orders, then press Space';
      const mw = textW(msg) + 10;
      panel(c, W / 2 - mw / 2, 24, mw, 12, '#3a2c20');
      text(c, msg, W / 2 - mw / 2 + 5, 26, PAPER3);
    }
  }
  // Unit cards along the top, as small badges: France at the left under the buttons, Britain at
  // the right, mirroring the score bar. Each card shows the unit's mark, a bar for the men left
  // and one for morale. Hovering names it, a click selects, a double click looks at it. U hides them.
  drawRoster() {
    const g = this.g, c = this.c, W = c.canvas.width, sim = g.sim;
    this.rosterBottom = 0;
    if (!this.showUnits) return;
    const cw = 13, ch = 17, sep = 3;
    const sides = g.player === 2 ? [0, 1] : [g.player];
    const width = (list) => list.reduce((s, u, i) => s + cw + 1 + (i && list[i - 1].cat !== u.cat ? sep : 0), 0);
    // The score panel drawn by drawTop: the right-hand cards must clear it, or go on a second row.
    const right = Math.round((W - 212) / 2) + 212 + 4;
    let y = 17;
    sides.forEach((side, k) => {
      const list = sim.units.filter((u) => u.side === side);
      const gw = width(list);
      let x = 4;
      if (k > 0) {
        if (W - 4 - gw >= right) x = W - 4 - gw;
        else y += ch + 2;
      }
      list.forEach((u, i) => {
        if (i && list[i - 1].cat !== u.cat) x += sep;
        this.unitCard(u, x, y, cw, ch);
        x += cw + 1;
      });
    });
    this.rosterBottom = y + ch;
  }
  unitCard(u, x, y, w, h) {
    const c = this.c, sim = this.g.sim;
    const dead = u.gone, hot = this.sel.has(u);
    const over = this.mouse[0] >= x && this.mouse[1] >= y && this.mouse[0] < x + w && this.mouse[1] < y + h;
    panel(c, x, y, w, h, dead ? '#9a8c74' : hot ? '#fff2c0' : over ? PAPER3 : PAPER);
    // A routing unit's badge flashes red.
    const flash = u.routing && Math.floor(sim.time * 3) % 2 === 0;
    c.fillStyle = dead ? DIM : flash ? BAD : SIDE_COL[u.side];
    c.fillRect(x + 1, y + 1, w - 2, 7);
    if (!dead) this.icon(u, x + ((w - 9) >> 1), y + 2);
    if (hot) { c.fillStyle = '#fff2c0'; c.fillRect(x, y + h, w, 2); }
    if (dead) {
      if (over) this.tip = `${u.name}: gone`;
      return;
    }
    const tot = u.cat === 'art' ? u.n0 * (u.T.rocket ? 3 : 5) : u.n0;
    bar(c, x + 1, y + 9, w - 2, 3, u.alive / tot, '#6a7a4a');
    bar(c, x + 1, y + 12, w - 2, 3, u.morale / 100, u.morale > 55 ? GOOD : u.morale > 30 ? WARN : BAD);
    if (over) {
      const st = u.routing ? 'routing' : u.garrison ? 'in the house' : u.melee ? 'in melee' : u.order === 'charge' ? 'charging' : u.path ? 'marching' : u.tgt ? 'firing' : 'ready';
      this.tip = `${u.name}: ${u.alive} men, ${st}${u.dis > 0.25 && !u.routing ? ', in disorder' : ''}`;
    }
    this.buttons.push({
      x, y, w, h, fn: () => {
        if (!this.keys.Shift) this.sel.clear();
        this.sel.add(u);
        const now = performance.now();
        if (this.lastClick === u && now - this.lastT < 400) this.g.lookAt(u.x, u.z);
        this.lastClick = u; this.lastT = now;
      },
    });
  }
  // The key to the map layer or render view on show, under the score bar.
  drawLayerKey() {
    const g = this.g, c = this.c, W = c.canvas.width;
    let lines = null, bar = null;
    if (g.R.debug) lines = [`View: ${DEBUG_MODES[g.R.debug]}  (\` next)`];
    else if (g.layers.on) {
      const L = g.layers.layer;
      const arm = L.id === 'route' ? ` for ${{ inf: 'foot', cav: 'horse', art: 'guns' }[g.layers.arm || 'inf']}` : '';
      const n = { noway: 0, stuck: 0, cross: 0 };
      for (const q of g.trouble.list) if (q.u.side === g.layers.side) n[q.kind]++;
      lines = [`${L.name}${arm}, ${SIDE_NAME[g.layers.side]}'s view${g.layers.ready ? '' : ' ...'}`, L.note, 'G layer, Shift+G side, click a unit for more'];
      if (n.noway + n.stuck + n.cross) lines.push(`Trouble: ${n.cross} crossing, ${n.stuck} stuck, ${n.noway} with no way`);
      bar = L;
    }
    if (!lines) return;
    // At the left under the unit flags, clear of the messages on the right.
    const legW = bar ? ROLE_KEY.reduce((a, [, s]) => a + textW(s) + 6, -6) : 0;
    const w = Math.max(legW, ...lines.map((s) => textW(s))) + 10, x = 3, y = 36;
    const hh = lines.length * 9 + 4 + (bar ? 19 : 0);
    panel(c, x, y, w, hh, '#3a2c20');
    lines.forEach((s, i) => text(c, s, x + (w - textW(s)) / 2, y + 2 + i * 9, i ? '#cdbb98' : PAPER3));
    if (!bar) return;
    const yb = y + lines.length * 9 + 1;
    // The letters the battalions carry, each in its role's colour.
    let lx = x + Math.round((w - legW) / 2);
    for (const [k, s] of ROLE_KEY) { text(c, s, lx, yb + 9, ROLE_COL[k]); lx += textW(s) + 6; }
    // A strip sampled from the layer's own colours, low to high.
    const sw = 90, sx = Math.round(x + w / 2 - sw / 2);
    text(c, bar.lo, sx - 4 - textW(bar.lo), yb, PAPER3);
    text(c, bar.hi, sx + sw + 4, yb, PAPER3);
    const cols = { influence: [[200, 40, 30], [238, 232, 220], [44, 82, 196]], height: [[60, 96, 170], [238, 232, 220], [236, 196, 70]],
      fire: [[250, 236, 160], [240, 160, 40], [190, 20, 20]], exposure: [[40, 150, 70], [250, 220, 120], [200, 30, 30]],
      cover: [[220, 220, 210], [120, 185, 135], [20, 150, 60]], going: [[110, 60, 120], [175, 150, 170], [240, 240, 220]],
      sites: [[50, 70, 160], [40, 170, 110], [250, 230, 60]], route: [[250, 236, 160], [240, 160, 40], [190, 20, 20]] }[bar.id];
    for (let i = 0; i < sw; i++) {
      const t = i / (sw - 1), a = t < 0.5 ? cols[0] : cols[1], b = t < 0.5 ? cols[1] : cols[2], k = t < 0.5 ? t * 2 : t * 2 - 1;
      c.fillStyle = `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * k)).join(',')})`;
      c.fillRect(sx + i, yb + 1, 1, 6);
    }
  }
  // The plan of the general whose view is on (Shift+G for the other), over the map, kept spare
  // so that the field can still be read under it. Each of his units carries its role's letter.
  // Each battalion's place in the order of battle is outlined (front edge solid, the second and
  // third lines dashed), with a line to it from a battalion that is not there yet. Horse, guns
  // and skirmishers on the move get one line to where they are bound. Each objective shows the
  // strength each side has there and the threat he sees. Trouble is always marked. Everything
  // else is drawn for the units selected only, of either army: the way a unit means to march,
  // bend by bend, the place its role sends it to, and what it fires at.
  drawPlans() {
    const g = this.g, c = this.c, sim = g.sim, cam = g.cam, map = g.map;
    const P = (x, z) => cam.project(x, map.height(x, z) + 0.5, z);
    const line = (a, b, col, dash) => {
      const st = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
      c.fillStyle = col;
      for (let i = 0; i <= st; i++) if (!dash || (i >> 1) % 2 === 0) c.fillRect(Math.round(lerp(a[0], b[0], i / st)), Math.round(lerp(a[1], b[1], i / st)), 1, 1);
    };
    const ROLE = ROLE_COL;
    const gens = g.ai || [], side = g.layers.side, G = gens.find((q) => q.side === side) || null, sel = this.sel;
    // The order of battle, under everything else. Brigades on tasks of their own (a turning
    // column) draw their places with the rest.
    const placed = new Set();
    if (G) for (const s of (G.slots || []).concat(...(G.brigades || []).map((B) => B.live.map((u) => u.ai.slot).filter(Boolean)))) {
      if (s.u.gone || s.u.routing) continue;
      placed.add(s.u);
      const fx = Math.sin(s.dir), fz = Math.cos(s.dir), lx = Math.cos(s.dir), lz = -Math.sin(s.dir);
      const hw = s.w / 2, dp = s.form === 'column' ? 5 : 2.5;
      const cn = [[-hw, dp], [hw, dp], [hw, -dp], [-hw, -dp]].map(([a, b]) => P(s.x + lx * a + fx * b, s.z + lz * a + fz * b));
      const col = s.line === 1 ? SIDE_LIGHT[G.side] : s.line === 2 ? SIDE_COL[G.side] : '#ffffff';
      for (let k = 0; k < 4; k++) line(cn[k], cn[(k + 1) % 4], col, k > 0 && s.line !== 1);
      if (Math.hypot(s.x - s.u.x, s.z - s.u.z) > 10) line(P(s.u.x, s.u.z), P(s.x, s.z), col, true);
    }
    for (const u of sim.units) {
      if (u.gone) continue;
      const full = sel.has(u);
      if (u.side !== side && !full) continue;
      const ch = roleChar(u), col = ROLE[ch.toLowerCase()] || '#ffffff';
      const a = P(u.x, u.z);
      if (full) {
        if (u.goal && u.cat === 'inf' && u.T.form !== 'skirmish' && !u.routing) line(a, P(u.goal.x, u.goal.z), col, u.ai && u.ai.role === 'pin');
        if (u.path && u.path.length) {
          let q = a;
          for (let i = u.pi; i < u.path.length; i++) { const b = P(u.path[i][0], u.path[i][1]); line(q, b, '#ffffff', true); q = b; }
        }
        if (u.focus && !u.focus.gone) line(a, P(u.focus.x, u.focus.z), u.order === 'charge' ? '#ff2020' : '#d8d8d8', true);
      } else {
        // Where a unit with no place in the line is bound, as one line.
        if (!placed.has(u) && u.path && u.path.length && !u.routing) { const e = u.path[u.path.length - 1]; if (Math.hypot(e[0] - u.x, e[1] - u.z) > 10) line(a, P(e[0], e[1]), col, true); }
        if (u.order === 'charge' && u.focus && !u.focus.gone) line(a, P(u.focus.x, u.focus.z), '#ff2020', true);
      }
      // A detachment's post, and the enemy a battalion has gone to take in the flank.
      if (u.ai && u.ai.post) line(a, P(u.ai.post.x, u.ai.post.z), col);
      if (u.ai && u.ai.support && !u.ai.support.gone) line(a, P(u.ai.support.x, u.ai.support.z), '#ffa040', true);
      // The role's letter on the battalions (the key names them). Guns, horse and skirmishers
      // are told by their flags and carry none unless selected.
      if (!full && !(u.cat === 'inf' && u.T.form !== 'skirmish')) continue;
      panel(c, a[0] - 4, a[1] - 18, 9, 9, SIDE_COL[u.side]);
      text(c, ch.toUpperCase(), a[0] - 2, a[1] - 17, col);
    }
    // Trouble (debug.js): a red cross where a march or charge found no way, a red ring on a unit
    // that is stuck, an orange lozenge where two friends are about to pass through each other.
    const T = g.trouble;
    if (sim.time - T.t > 1 || sim.time < T.t) T.scan(sim);
    for (const q of T.list) {
      if (q.u.side !== side) continue;
      const a = P(q.x, q.z);
      if (q.kind === 'noway') {
        line(P(q.u.x, q.u.z), a, '#ff2020', true);
        c.fillStyle = '#ff2020';
        for (let k = -4; k <= 4; k++) { c.fillRect(Math.round(a[0] + k), Math.round(a[1] + k), 2, 1); c.fillRect(Math.round(a[0] + k), Math.round(a[1] - k), 2, 1); }
      } else if (q.kind === 'stuck') {
        c.fillStyle = '#ff2020';
        for (let k = 0; k < 28; k++) { const t = (k / 28) * TAU; c.fillRect(Math.round(a[0] + Math.cos(t) * 10), Math.round(a[1] - 8 + Math.sin(t) * 6), 1, 1); }
        text(c, `STUCK ${Math.round(sim.time - q.since)}s`, a[0] + 8, a[1] - 26, '#ff6a5a');
      } else {
        c.fillStyle = '#ffa020';
        for (let k = 0; k <= 5; k++) for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) c.fillRect(Math.round(a[0] + sx * k), Math.round(a[1] + sy * (5 - k)), 1, 1);
      }
    }
    // The objectives: the name (with the phase of his attack on it, if it is his main effort)
    // and one line of figures.
    for (const o of map.objectives) {
      const a = P(o.x, o.z), q = G && G.obj.find((x) => x.o === o), main = G && G.op && G.op.o === o;
      const lines = [main ? `${o.name}: ${G.op.phase}` : o.name, q ? `us ${Math.round(q.ours)}  them ${Math.round(q.theirs)}  coming ${Math.round(Math.max(0, q.threat - q.theirs))}` : ''].filter(Boolean);
      const w = Math.max(...lines.map((s) => textW(s))) + 8;
      panel(c, a[0] - w / 2, a[1] + 6, w, lines.length * 9 + 3, '#3a2c20');
      lines.forEach((s, i) => text(c, s, a[0] - w / 2 + 4, a[1] + 8 + i * 9, i === 0 && main ? '#ff9a6a' : i ? '#cdbb98' : PAPER3));
    }
    if (G) {
      // His named target at the point of attack: a cross on it. The enemy on his flank: a ring.
      const f = G.op && G.op.focus;
      if (f && !f.gone) {
        const a = P(f.x, f.z);
        c.fillStyle = SIDE_LIGHT[G.side];
        for (let k = -6; k <= 6; k++) { c.fillRect(Math.round(a[0] + k), Math.round(a[1] + k * 0.6), 1, 1); c.fillRect(Math.round(a[0] + k), Math.round(a[1] - k * 0.6), 1, 1); }
      }
      if (G.flankThreat) {
        const e = G.flankThreat.e, a = P(e.x, e.z);
        c.fillStyle = '#ff2020';
        for (let k = 0; k < 24; k++) { const t = (k / 24) * TAU; c.fillRect(Math.round(a[0] + Math.cos(t) * 12), Math.round(a[1] + Math.sin(t) * 7), 1, 1); }
      }
    }
    // The generals at the bottom left, off the field: for the one whose view is on, the operation
    // in hand, the commander's plan and what it expects at its horizon. For the other, one line.
    // (What he has learnt of his opponent is in game.debug.aiText().)
    const H = c.canvas.height, O = map.objectives, rows = [];
    const head = (Gn) => `${SIDE_NAME[Gn.side]} ${Gn.posture === 'offensive' ? 'attacks' : 'holds'}: ${Gn.op ? `${Gn.op.o.name} ${Gn.op.phase}` : 'no effort'}, odds ${Gn.rho.toFixed(2)}`;
    if (G) {
      rows.push([head(G), SIDE_LIGHT[G.side]]);
      const cp = G.cplan;
      if (cp) {
        const e = cp.expect && cp.expect.end, m0 = cp.men0;
        const pct = (k) => (e && m0 ? Math.round((100 * (m0.men[k] - e.men[k])) / Math.max(1, m0.men[k])) : 0);
        const place = e && cp.plan.o !== undefined && O[cp.plan.o] ? `, ${O[cp.plan.o].name} ${e.owner === G.side ? 'ours' : 'not ours'}` : '';
        rows.push([`  ${G.describe(cp.plan)}${cp.off ? ' (off course)' : ''}`, PAPER3]);
        if (e) rows.push([`  expects in ${Math.max(0, Math.round(cp.t0 + Commander.horizon - sim.time))}s: our losses ${pct(G.side)}%, his ${pct(1 - G.side)}%${place}`, PAPER3]);
      }
    }
    for (const Gn of gens) if (Gn !== G) rows.push([head(Gn), '#a89878']);
    if (rows.length) {
      const w = Math.max(...rows.map((r) => textW(r[0]))) + 8, hgt = rows.length * 9 + 3;
      // Above the selected unit's card (44 pixels tall).
      const y = H - 52 - hgt;
      panel(c, 3, y, w, hgt, '#3a2c20');
      rows.forEach((r, k) => text(c, r[0], 7, y + 2 + k * 9, r[1]));
    }
  }
  toggleUnits() {
    this.showUnits = !this.showUnits;
    try { localStorage.setItem('ph.units', this.showUnits ? '1' : '0'); } catch (e) { /* storage blocked */ }
  }
  toggleLog() {
    this.logOpen = !this.logOpen;
    if (this.logOpen) this.logScroll = 0;
  }
  drawCard() {
    const g = this.g, c = this.c, H = c.canvas.height, sim = g.sim;
    const sel = [...this.sel].filter((u) => !u.gone);
    if (sel.length !== this.sel.size) this.sel = new Set(sel);
    if (!sel.length) return;
    const u = sel[0];
    const x = 3, w = 172, h = 44, y = H - h - 3;
    if (g.clock < this.moveFeedbackUntil) {
      const counts = new Map();
      for (const unit of sel) {
        const result = this.moveFeedback.get(unit);
        if (result) counts.set(result.status, (counts.get(result.status) || 0) + 1);
      }
      const rows = [...counts].map(([status, count]) => sel.length === 1 ? status : count + ' ' + status.toLowerCase());
      if (rows.length) {
        const msg = 'Move: ' + rows.join(', ');
        panel(c, x, y - 13, Math.max(w, textW(msg) + 10), 13, PAPER);
        text(c, msg, x + 5, y - 10, INK);
      }
    }
    panel(c, x, y, w, h);
    if (sel.length > 1) {
      text(c, `${sel.length} units selected`, x + 5, y + 3, INK);
    } else {
      text(c, u.name, x + 5, y + 3, SIDE_COL[u.side]);
      const st = u.routing ? 'Routing' : u.garrison ? (u.garrison.burn > 0 ? 'House on fire' : 'In the house') : u.melee ? 'In melee' : u.order === 'charge' ? 'Charging' : u.limberT > 0 ? (u.form === 'limbered' ? 'Limbering up' : 'Unlimbering') : u.formT > 0 ? 'Changing formation' : u.path ? 'Marching' : u.tgt ? 'Firing' : u.down ? 'Kneeling under fire' : 'Ready';
      text(c, `${u.T.label}: ${st}`, x + 5, y + 12, INK);
      text(c, 'Men', x + 5, y + 21, DIM);
      const bx = x + 32;
      const tot = u.cat === 'art' ? u.n0 * (u.T.rocket ? 3 : 5) : u.n0;
      bar(c, bx, y + 22, 50, 5, u.alive / tot, '#6a7a4a');
      text(c, String(u.alive), bx + 53, y + 21, INK);
      text(c, 'Heart', x + 5, y + 30, DIM);
      bar(c, bx, y + 31, 50, 5, u.morale / 100, u.morale > 55 ? GOOD : u.morale > 30 ? WARN : BAD);
      // Ranks broken up (a hedge crossed, another unit passed through): slower, and its fire poorer.
      if (u.dis > 0.25 && !u.routing) text(c, 'Disorder', bx + 53, y + 30, BAD);
      const ground = sim.map.ob[sim.map.idx(u.x, u.z)] ? OB_NAME[sim.map.ob[sim.map.idx(u.x, u.z)]] : GROUND_NAME[sim.map.g[sim.map.idx(u.x, u.z)]];
      text(c, ground, x + w - 5 - textW(ground), y + 21, DIM);
      const fl = u.form === 'limbered' ? 'Limbered' : u.garrison ? 'Garrison' : u.form[0].toUpperCase() + u.form.slice(1);
      text(c, fl, x + w - 5 - textW(fl), y + 30, DIM);
    }
    if (g.player === 2) return;
    const bx0 = x + w + 3, bw = 44, bh = 12;
    const fset = new Set();
    for (const s of sel) for (const f of s.T.forms) fset.add(f);
    const forSel = (fn) => () => { for (const s of sel) if (this.canOrder(s)) fn(s); };
    const items = [];
    const F = [['line', 'Line', '1'], ['column', 'Column', '2'], ['square', 'Square', '3'], ['skirmish', 'Skirmish', '4']];
    for (const [f, label, key] of F) {
      if (fset.has(f)) items.push([label, forSel((s) => sim.orderForm(s, f)), { on: u.form === f, tip: `Form ${label.toLowerCase()} (${key})` }]);
    }
    if (sim.map.fortIn && sel.some((s) => s.cat === 'inf' && sim.map.fortIn[sim.map.idx(s.x, s.z)])) items.push(['Wall', forSel((s) => sim.orderWall(s)), { on: u.form === 'wall', tip: 'Man the stockade: spread along it and fire from behind the logs (5)' }]);
    const anyArt = sel.some((s) => s.cat === 'art'), anyMove = sel.some((s) => s.cat !== 'art');
    if (anyMove) items.push(['Charge', () => this.chargeSelected(), { tip: 'Charge the nearest enemy (C)' }]);
    items.push(['Halt', forSel((s) => sim.orderHalt(s)), { tip: 'Stop and hold here (H)' }]);
    items.push([u.hold ? 'Hold fire' : 'Fire', forSel((s) => sim.orderHold(s, !s.hold)), { on: u.hold, tip: 'Toggle hold fire (F)' }]);
    if (anyMove) items.push([g.runMode ? 'Double' : 'Quick', () => { g.runMode = !g.runMode; }, { on: g.runMode, tip: 'Double time for new orders (R)' }]);
    if (anyArt) items.push([u.form === 'limbered' ? 'Unlimber' : 'Limber', forSel((s) => sim.orderLimber(s)), { tip: 'Limber or unlimber the guns (L)' }]);
    items.forEach(([label, fn, o], i) => {
      const col = i % 3, row = Math.floor(i / 3);
      this.button(bx0 + col * (bw + 1), y + row * (bh + 1) + (items.length > 6 ? 0 : 4), bw, bh, label, fn, o);
    });
  }
  drawMini() {
    const g = this.g, c = this.c, W = c.canvas.width, H = c.canvas.height, sim = g.sim, map = g.map;
    const w = 100, h = Math.round((w * map.H) / map.W), x = W - w - 3, y = H - h - 3;
    this.mini = { x, y, w, h };
    panel(c, x - 2, y - 2, w + 4, h + 4);
    c.imageSmoothingEnabled = false;
    if (this.miniImg) c.drawImage(this.miniImg, x, y, w, h);
    const k = w / map.W;
    for (const o of map.objectives) {
      c.fillStyle = INK; c.fillRect(x + o.x * k - 2, y + o.z * k - 2, 5, 5);
      c.fillStyle = o.owner < 0 ? PAPER3 : SIDE_LIGHT[o.owner];
      c.fillRect(x + o.x * k - 1, y + o.z * k - 1, 3, 3);
    }
    for (const u of sim.units) {
      if (u.gone) continue;
      c.fillStyle = u.routing ? '#e8e0c8' : SIDE_COL[u.side];
      const px = Math.round(x + u.x * k), py = Math.round(y + u.z * k);
      c.fillRect(px - 2, py - 1, 4, 3);
      if (this.sel.has(u)) { c.fillStyle = '#fff2c0'; c.fillRect(px - 1, py, 2, 1); }
    }
    const cam = g.cam;
    const P = (dx, dy) => {
      const ex = cam.right[0] * dx + -Math.sin(cam.yaw) * dy, ez = cam.right[2] * dx + -Math.cos(cam.yaw) * dy;
      return [clamp(x + (cam.x + ex) * k, x, x + w), clamp(y + (cam.z + ez) * k, y, y + h)];
    };
    const hh = cam.hh / Math.sin(cam.pitch);
    const q = [P(-cam.hw, -hh), P(cam.hw, -hh), P(cam.hw, hh), P(-cam.hw, hh)];
    c.fillStyle = '#fff';
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4], st = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
      for (let j = 0; j <= st; j++) c.fillRect(Math.round(lerp(a[0], b[0], j / Math.max(1, st))), Math.round(lerp(a[1], b[1], j / Math.max(1, st))), 1, 1);
    }
  }
  wrapLines(entry, maxW, maxLines = 2) {
    const cached = this.wrapCache.get(entry);
    if (cached && cached.w === maxW && cached.m === maxLines) return cached.lines;
    const words = String(entry.title || '').split(' ');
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
    // Truncate final line if it still overflows maxW.
    if (lines.length) {
      let last = lines[lines.length - 1];
      if (textW(last) > maxW) {
        while (last.length > 3 && textW(last + '..') > maxW) last = last.slice(0, -1);
        lines[lines.length - 1] = last.trimEnd() + '..';
      }
    }
    this.wrapCache.set(entry, { w: maxW, m: maxLines, lines });
    return lines;
  }
  drawBanner() {
    const g = this.g, c = this.c, W = c.canvas.width;
    const b = g.despatch && g.despatch.banner;
    if (!b) return;
    const alpha = Math.min(clamp(b.t / 0.35, 0, 1), clamp((b.dur - b.t) / 1.2, 0, 1));
    if (alpha <= 0.02) return;
    let txt = b.text;
    const maxW = Math.min(W - 16, 360);
    if (textW(txt) > maxW - 16) {
      while (txt.length > 6 && textW(txt + '..') > maxW - 16) txt = txt.slice(0, -1);
      txt = txt.trimEnd() + '..';
    }
    const bw = textW(txt) + 16, bh = 13;
    // Fit under the score bar between the unit cards when narrow and unpaused, else clear both.
    const fitsGap = !g.paused && (!this.rosterBottom || bw <= Math.max(0, W - 420));
    const y = fitsGap ? 24 : Math.max(g.paused ? 38 : 24, (this.rosterBottom || 0) + 3);
    let x = Math.round((W - bw) / 2);
    if (!fitsGap && this.logRect && y + bh > this.logRect.y && y < this.logRect.y + this.logRect.h && x + bw > this.logRect.x - 4) {
      x = Math.max(4, this.logRect.x - bw - 4);
    }
    c.save();
    c.globalAlpha = alpha;
    panel(c, x, y, bw, bh, '#3a2c20');
    c.fillStyle = b.side >= 0 ? SIDE_COL[b.side] : PAPER2;
    c.fillRect(x + 2, y + 2, 2, bh - 4);
    const sep = txt.indexOf(' - ');
    if (sep > 0) {
      const head = txt.slice(0, sep), tail = txt.slice(sep);
      text(c, head, x + 8, y + 3, b.side >= 0 ? SIDE_LIGHT[b.side] : PAPER3);
      text(c, tail, x + 8 + textW(head), y + 3, PAPER3);
    } else {
      text(c, txt, x + 8, y + 3, PAPER3);
    }
    c.restore();
  }
  drawDespatch() {
    const g = this.g, c = this.c, W = c.canvas.width, H = c.canvas.height;
    const watch = g.player === 2;
    const entries = g.log || [];
    const log = watch && this.logSide >= 0 ? entries.filter(e => e.side === this.logSide) : entries;
    const topY = Math.max(16, (this.rosterBottom || 0) + 3);
    if (!this.logOpen) {
      const last = log.length ? log[log.length - 1] : null;
      if (!last) { this.logRect = null; return; }
      const ts = fmtClock(last.t), tag = '[J]';
      const tsW = textW(ts), tagW = textW(tag);
      const maxBarW = Math.min(204, W - 220);
      const maxTitleW = Math.max(40, maxBarW - tsW - tagW - 22);
      let shown = last.title;
      if (textW(shown) > maxTitleW) {
        while (shown.length > 4 && textW(shown + '..') > maxTitleW) shown = shown.slice(0, -1);
        const sp = shown.lastIndexOf(' ');
        if (sp > shown.length * 0.55) shown = shown.slice(0, sp);
        shown = shown.replace(/[\s:;,.-]+$/, '') + '..';
      }
      const bw = Math.min(maxBarW, 6 + tsW + 4 + textW(shown) + 6 + tagW + 4);
      const bx = W - bw - 3, by = topY, bh = 13;
      this.logRect = { x: bx, y: by, w: bw, h: bh };
      const hotAll = this.mouse[0] >= bx && this.mouse[1] >= by && this.mouse[0] < bx + bw && this.mouse[1] < by + bh;
      const tagX = bx + bw - tagW - 5;
      const hotTag = hotAll && this.mouse[0] >= tagX - 2;
      panel(c, bx, by, bw, bh, hotAll ? PAPER3 : PAPER);
      c.fillStyle = last.side >= 0 ? SIDE_COL[last.side] : DIM;
      c.fillRect(bx + 2, by + 2, 2, bh - 4);
      text(c, ts, bx + 6, by + 3, DIM);
      text(c, shown, bx + 6 + tsW + 4, by + 3, INK);
      text(c, tag, tagX, by + 3, hotTag ? INK : DIM);
      this.buttons.push({ x: bx, y: by, w: tagX - bx - 2, h: bh, fn: () => g.panTo(last.x, last.z), tip: 'Click to pan to this despatch' });
      this.buttons.push({ x: tagX - 2, y: by, w: bx + bw - (tagX - 2), h: bh, fn: () => this.toggleLog(), tip: 'Open full despatch ledger (J)' });
      if (hotAll) this.tip = hotTag ? 'Open full despatch ledger (J)' : 'Click to pan to this despatch';
      return;
    }
    // Expanded scrollable parchment ledger along the right edge, stopping cleanly above minimap.
    const lw = Math.min(192, Math.max(150, W - 260));
    const lx = W - lw - 3, ly = topY;
    const miniTop = this.mini ? this.mini.y - 5 : H - 84;
    const lh = Math.max(74, miniTop - ly);
    this.logRect = { x: lx, y: ly, w: lw, h: lh };
    panel(c, lx, ly, lw, lh, PAPER);
    // Header bar.
    c.fillStyle = '#3a2c20';
    c.fillRect(lx + 1, ly + 1, lw - 2, 12);
    text(c, 'DESPATCHES', lx + 5, ly + 3, PAPER3);
    const closeTag = '[J]';
    const closeW = textW(closeTag);
    const closeX = lx + lw - closeW - 4;
    const cntStr = String(log.length);
    text(c, cntStr, closeX - textW(cntStr) - 6, ly + 3, PAPER2);
    const hotClose = this.mouse[0] >= closeX - 2 && this.mouse[1] >= ly + 1 && this.mouse[0] < lx + lw - 1 && this.mouse[1] < ly + 13;
    text(c, closeTag, closeX, ly + 3, hotClose ? '#fff2c0' : PAPER3);
    this.buttons.push({ x: closeX - 2, y: ly + 1, w: lx + lw - closeX + 1, h: 12, fn: () => this.toggleLog(), tip: 'Fold despatch log (J)' });
    if (hotClose) this.tip = 'Fold despatch log (J)';

    let by0 = ly + 14;
    if (watch) {
      let x = lx + 4;
      for (const [side, label] of [[-1, 'All'], [0, 'France'], [1, 'Britain']]) {
        const w = textW(label) + 12;
        this.button(x, by0, w, 12, label, () => {
          this.logSide = side;
          this.logScroll = 0;
        }, { on: this.logSide === side, tip: side < 0 ? 'Show all despatches' : 'Show despatches from ' + label });
        x += w + 2;
      }
      by0 += 15;
    }
    const bh = ly + lh - 2 - by0;
    if (!log.length) {
      text(c, 'No despatches yet.', lx + 7, by0 + 5, DIM);
      this.logScrollMax = 0;
      this.logScroll = 0;
      return;
    }
    const textMaxW = lw - 16;
    // Pre-measure entries newest-first so we know total height and clip cheaply.
    const rows = [];
    let totalH = 0;
    for (let i = log.length - 1; i >= 0; i--) {
      const e = log[i];
      const lines = this.wrapLines(e, textMaxW, 2);
      const rh = 11 + lines.length * 9 + 4;
      rows.push({ e, lines, y: totalH, h: rh });
      totalH += rh;
    }
    this.logScrollMax = Math.max(0, totalH - bh);
    this.logScroll = clamp(this.logScroll, 0, this.logScrollMax);
    const hasBar = this.logScrollMax > 0;
    const rowW = hasBar ? lw - 8 : lw - 2;

    c.save();
    c.beginPath();
    c.rect(lx + 1, by0, rowW, bh);
    c.clip();
    for (const r of rows) {
      const ry = by0 + r.y - this.logScroll;
      if (ry + r.h < by0) continue;
      if (ry > by0 + bh) break;
      const hitTop = Math.max(by0, ry), hitBot = Math.min(by0 + bh, ry + r.h);
      const hot = hitBot > hitTop && this.mouse[0] >= lx + 1 && this.mouse[0] < lx + 1 + rowW && this.mouse[1] >= hitTop && this.mouse[1] < hitBot;
      c.fillStyle = hot ? PAPER3 : PAPER;
      c.fillRect(lx + 1, ry, rowW, r.h);
      c.fillStyle = r.e.side >= 0 ? SIDE_COL[r.e.side] : DIM;
      c.fillRect(lx + 2, ry + 2, 2, r.h - 4);
      const ts = fmtClock(r.e.t);
      const sideLabel = r.e.side === 0 ? 'FRANCE' : r.e.side === 1 ? 'BRITAIN' : 'FIELD';
      text(c, ts, lx + 6, ry + 2, DIM);
      text(c, sideLabel, lx + 6 + textW(ts) + 5, ry + 2, r.e.side >= 0 ? SIDE_COL[r.e.side] : DIM);
      for (let li = 0; li < r.lines.length; li++) {
        text(c, r.lines[li], lx + 6, ry + 11 + li * 9, INK);
      }
      c.fillStyle = PAPER2;
      c.fillRect(lx + 4, ry + r.h - 1, rowW - 6, 1);
      if (hitBot > hitTop) {
        const ex = r.e.x, ez = r.e.z;
        this.buttons.push({ x: lx + 1, y: hitTop, w: rowW, h: hitBot - hitTop, fn: () => g.panTo(ex, ez), tip: 'Click to pan camera to event' });
        if (hot) this.tip = 'Click to pan camera to event';
      }
    }
    c.restore();

    if (hasBar) {
      const sx = lx + lw - 6, sy = by0 + 1, sw = 4, sh = bh - 2;
      c.fillStyle = PAPER2;
      c.fillRect(sx, sy, sw, sh);
      const thumbH = Math.max(14, Math.round((bh / totalH) * sh));
      const thumbY = sy + Math.round((this.logScroll / this.logScrollMax) * (sh - thumbH));
      c.fillStyle = DIM;
      c.fillRect(sx, thumbY, sw, thumbH);
      this.buttons.push({
        x: sx - 1, y: sy, w: sw + 2, h: sh,
        fn: () => {
          const frac = clamp((this.mouse[1] - sy) / Math.max(1, sh), 0, 1);
          this.logScroll = Math.round(frac * this.logScrollMax);
        },
        tip: 'Scroll despatches (mouse wheel)',
      });
    }
  }
  rain(time) {
    const c = this.c, W = c.canvas.width, H = c.canvas.height;
    c.fillStyle = 'rgba(190,205,215,0.34)';
    for (let i = 0; i < 90; i++) {
      const x = (hash2(i, 1, 2) * W + time * 95) % W, y = (hash2(i, 2, 2) * H + time * 340 + i * 13) % H;
      c.fillRect(Math.floor(W - x), Math.floor(y), 1, 4);
    }
  }
  snow(time) {
    const c = this.c, W = c.canvas.width, H = c.canvas.height;
    c.fillStyle = 'rgba(236,240,244,0.7)';
    for (let i = 0; i < 140; i++) {
      const sp = 14 + hash2(i, 3, 2) * 22, y = (hash2(i, 2, 2) * H + time * sp) % H;
      const x = (hash2(i, 1, 2) * W + Math.sin(time * 0.7 + i) * 6 + time * 9) % W;
      const s = hash2(i, 4, 2) < 0.3 ? 2 : 1;
      c.fillRect(Math.floor(x), Math.floor(y), s, s);
    }
  }
  hoverTip() {
    if (!this.tip) return;
    const c = this.c, W = c.canvas.width, H = c.canvas.height;
    const w = textW(this.tip) + 8, x = clamp(this.mouse[0] - w / 2, 2, W - w - 2);
    panel(c, x, H - 62, w, 12, PAPER3);
    text(c, this.tip, x + 4, H - 60, INK);
  }
  render(dt) {
    const g = this.g, c = this.c, W = c.canvas.width, H = c.canvas.height;
    c.clearRect(0, 0, W, H);
    this.buttons.length = 0;
    this.tip = '';
    if (g.mode === 'battle') {
      if (g.atlas && g.atlas.staffOpen) {
        g.atlas.drawStaffMap(this, dt);
        this.hoverTip();
      } else {
        if (g.map.cfg.rain) this.rain(g.clock);
        if (g.map.cfg.snow) this.snow(g.clock);
        this.drawField();
        const d = this.drag;
        if (d && d.type === 'box' && Math.hypot(d.a[0] - d.b[0], d.a[1] - d.b[1]) > 3) {
          c.strokeStyle = '#fff2c0';
          c.lineWidth = 1;
          const x = Math.min(d.a[0], d.b[0]), y = Math.min(d.a[1], d.b[1]);
          c.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(Math.abs(d.a[0] - d.b[0])), Math.round(Math.abs(d.a[1] - d.b[1])));
        }
        if (g.layers.on) this.drawPlans();
        this.drawTop();
        this.drawRoster();
        this.drawLayerKey();
        this.drawCard();
        this.drawMini();
        this.drawDespatch();
        this.drawBanner();
        this.hoverTip();
      }
    }
    if (g.mode === 'menu') this.drawMenu();
    if (g.mode === 'end') {
      if (g.atlas) { g.atlas.drawAtlas(this, dt); this.hoverTip(); }
      else this.drawEnd();
    }
  }
  drawMenu() {
    const g = this.g, c = this.c, W = c.canvas.width, H = c.canvas.height;
    const title = 'Powder & Hedgerow';
    const k = W > 560 ? 3 : 2;
    const tw = textW(title, k), cx = W / 2;
    const bw = Math.max(tw, 200) + 24;
    panel(c, cx - bw / 2, 8, bw, 11 * k + 15, '#3a2c20');
    text(c, title, cx - tw / 2, 13, '#f4e8c8', k);
    const sub = 'Napoleonic battles in miniature';
    text(c, sub, cx - textW(sub) / 2, 14 + 9 * k, PAPER2);
    const pw = Math.min(300, W - 20), px = cx - pw / 2;
    // Room for every field in the list: the rest of the panel moves down to suit.
    // Fields marked hidden are left off the list (unless the address ends in ?dev).
    const dev = typeof location !== 'undefined' && /[?&]dev\b/.test(location.search);
    const shown = SCENARIOS.map((s, i) => [s, i]).filter(([s]) => !s.hidden || dev);
    const o = Math.max(0, shown.length - 3) * 15, py = 62;
    panel(c, px, py, pw, 172 + o);
    text(c, 'Choose your field', px + 8, py + 6, INK);
    shown.forEach(([s, i], k) => {
      this.button(px + 8, py + 17 + k * 15, pw - 16, 14, s.name, () => g.pick(i), { on: g.pickS === i });
    });
    const blurb = SCENARIOS[g.pickS].blurb;
    const words = blurb.split(' ');
    let line = '', y = py + 64 + o;
    for (const w of words) {
      if (textW(line + ' ' + w) > pw - 18) { text(c, line, px + 8, y, DIM); y += 9; line = w; }
      else line = line ? line + ' ' + w : w;
    }
    text(c, line, px + 8, y, DIM);
    text(c, 'Command', px + 8, py + 94 + o, INK);
    const hw3 = (pw - 22) / 3;
    this.button(px + 8, py + 105 + o, hw3, 16, 'France', () => { g.pickSide = 0; }, { on: g.pickSide === 0 });
    this.button(px + 11 + hw3, py + 105 + o, hw3, 16, 'Britain', () => { g.pickSide = 1; }, { on: g.pickSide === 1 });
    this.button(px + 14 + hw3 * 2, py + 105 + o, hw3, 16, 'Watch', () => { g.pickSide = 2; g.loadGenerals(); }, { on: g.pickSide === 2, tip: 'The computer commands both armies' });
    const flavour = g.pickSide === 0
      ? 'Cuirassiers, the Guard and the heavy twelve-pounders.'
      : g.pickSide === 1 ? 'Two-deep lines, riflemen in green and Congreve rockets.'
        : 'Both generals are the computer. You keep the camera.';
    if (g.pickSide === 2 && typeof GENERALS !== 'undefined' && GENERALS.length > 1) {
      // Watching: which General commands each army. A click goes on to the next.
      const hw2 = (pw - 19) / 2;
      for (const s of [0, 1]) {
        const G = GENERALS[g.genPick[s]];
        this.button(px + 8 + s * (hw2 + 3), py + 123 + o, hw2, 13, `${SIDE_NAME[s]}: ${G.name}`, () => {
          g.genPick[s] = (g.genPick[s] + 1) % GENERALS.length;
          try { localStorage.setItem('ph.generals', JSON.stringify(g.genPick.map((i) => GENERALS[i].id))); } catch (e) { /* storage blocked */ }
        }, { tip: `${G.about}. Click for another General` });
      }
    } else text(c, flavour, px + 8, py + 125 + o, DIM);
    this.button(px + 8, py + 139 + o, pw - 16, 26, g.pickSide === 2 ? 'Watch the battle' : 'To the field', () => g.start(), { k: 2 });
    const help = ['Left click selects. Drag a box for several.', 'Right-drag (or drag from a selected unit) draws an arrow.', 'Ctrl+right-drag draws a line for the units to stand on.', 'WASD pans, wheel zooms, Q E rotates, Space pauses.'];
    // With the browser drawing without the graphics card, a warning takes the help's place.
    const warn = g.R.soft ? ['The browser is drawing without the graphics card,', 'so the game will be slow. Turn on graphics', '(hardware) acceleration in its settings and', 'restart it.'] : null;
    const lines = warn || help, hwid = Math.max(...lines.map((s) => textW(s))) + 14;
    panel(c, cx - hwid / 2, py + 176 + o, hwid, 46, warn ? '#5a2418' : '#3a2c20');
    lines.forEach((s, i) => text(c, s, cx - textW(s) / 2, py + 181 + o + i * 10, warn ? '#f4e8c8' : PAPER3));
  }
  drawEnd() {
    const g = this.g, c = this.c, W = c.canvas.width, H = c.canvas.height, sim = g.sim;
    const pw = 270, ph = 150, px = (W - pw) / 2, py = (H - ph) / 2;
    panel(c, px, py, pw, ph);
    const watch = g.player === 2;
    const win = sim.over.winner === g.player;
    const head = watch ? `${SIDE_NAME[sim.over.winner]} wins` : win ? 'Victory' : 'Defeat';
    text(c, head, px + (pw - textW(head, 3)) / 2, py + 8, watch ? SIDE_COL[sim.over.winner] : win ? GOOD : BAD, 3);
    text(c, sim.over.why, px + (pw - textW(sim.over.why)) / 2, py + 36, INK);
    const lost = [0, 0], kills = [0, 0];
    for (const u of sim.units) { lost[u.side] += u.lost; kills[u.side] += u.kills; }
    text(c, `French losses   ${lost[0]}`, px + 12, py + 52, SIDE_COL[0]);
    text(c, `British losses  ${lost[1]}`, px + 12, py + 62, SIDE_COL[1]);
    const mm = Math.floor(sim.time / 60);
    text(c, `Battle lasted ${mm} minutes`, px + 12, py + 74, DIM);
    const best = [...sim.units].filter((u) => u.side === (watch ? sim.over.winner : g.player)).sort((a, b) => b.kills - a.kills)[0];
    if (best) text(c, `Mentioned in dispatches: ${best.name}, ${best.kills} enemy`, px + 12, py + 84, DIM);
    this.button(px + 12, py + ph - 34, pw / 2 - 16, 24, watch ? 'Watch again' : 'Fight again', () => g.start(), {});
    this.button(px + pw / 2 + 4, py + ph - 34, pw / 2 - 16, 24, 'Title', () => g.toMenu(), {});
  }
}
function map3(sim, fn) { sim.map.objectives.forEach(fn); }

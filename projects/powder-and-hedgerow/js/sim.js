'use strict';
// Deterministic battle simulation. No drawing here: the sim pushes small events onto
// this.fx and the front end turns them into smoke, flashes and sound.
const DT = 1 / 30;
const UT = {
  line: { cat: 'inf', speed: 2.15, range: 37, acc: 0.12, reload: 12, morale: 66, melee: 1, forms: ['line', 'column', 'square'], form: 'line', label: 'Line infantry' },
  guard: { cat: 'inf', speed: 2.2, range: 37, acc: 0.15, reload: 11, morale: 94, melee: 1.5, forms: ['line', 'column', 'square'], form: 'column', label: 'Guard infantry' },
  light: { cat: 'inf', speed: 2.75, range: 42, acc: 0.14, reload: 10, morale: 62, melee: 0.8, forms: ['skirmish', 'line', 'column', 'square'], form: 'skirmish', label: 'Light infantry' },
  rifles: { cat: 'inf', speed: 2.75, range: 58, acc: 0.15, reload: 17, morale: 72, melee: 0.75, forms: ['skirmish', 'line', 'column', 'square'], form: 'skirmish', label: 'Riflemen' },
  cuir: { cat: 'cav', speed: 5, gallop: 10.4, morale: 82, melee: 1.7, armour: 0.72, control: 0.85, forms: ['line', 'column'], form: 'line', label: 'Cuirassiers' },
  ld: { cat: 'cav', speed: 6.2, gallop: 12, morale: 68, melee: 1, armour: 1, control: 0.55, forms: ['line', 'column'], form: 'line', label: 'Light dragoons' },
  hd: { cat: 'cav', speed: 5.2, gallop: 10.8, morale: 76, melee: 1.4, armour: 0.92, control: 0.6, forms: ['line', 'column'], form: 'line', label: 'Heavy dragoons' },
  foot: { cat: 'art', speed: 2.8, range: 150, canister: 54, reload: 13, morale: 72, melee: 0.4, power: 1, forms: ['deployed'], form: 'deployed', label: 'Foot artillery' },
  heavy: { cat: 'art', speed: 2.4, range: 168, canister: 58, reload: 15, morale: 76, melee: 0.4, power: 1.35, forms: ['deployed'], form: 'deployed', label: 'Heavy battery' },
  rocket: { cat: 'art', speed: 3.4, range: 190, reload: 9, morale: 60, melee: 0.3, rocket: true, forms: ['deployed'], form: 'deployed', label: 'Rocket troop' },
};
// How deadly fire is, against what the formulas below would give. In battle, men firing at a
// hundred paces hit with something like one ball in twenty, and a firefight went on for many
// minutes. At full deadliness a battalion was shot to pieces within a minute of contact and
// whole armies broke in two or three, so fire is scaled down to leave time for units to bend,
// fall back, re-form and be relieved, and for the day to matter.
const LETHAL = 0.55;
// Skirmishers take cover across a band (coverBand): a switch for comparing with the older way.
let SKIRM_BAND = true;
// Places handed out by the shortest total march (see assign), against the old way by rows.
let FORM_MATCH = true;
// The assignment of n men to n places that makes the sum of cost(i, j) least (the Hungarian
// method, O(n^3)). Returns the place of each man.
function matchMin(n, cost) {
  const C = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) C[i * n + j] = cost(i, j);
  const U = new Float64Array(n + 1), V = new Float64Array(n + 1), P = new Int32Array(n + 1), W = new Int32Array(n + 1);
  const mins = new Float64Array(n + 1), used = new Uint8Array(n + 1);
  for (let i = 1; i <= n; i++) {
    P[0] = i;
    let j0 = 0;
    mins.fill(Infinity); used.fill(0);
    do {
      used[j0] = 1;
      const i0 = P[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = C[(i0 - 1) * n + j - 1] - U[i0] - V[j];
        if (cur < mins[j]) { mins[j] = cur; W[j] = j0; }
        if (mins[j] < delta) { delta = mins[j]; j1 = j; }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) { U[P[j]] += delta; V[j] -= delta; } else mins[j] -= delta;
      }
      j0 = j1;
    } while (P[j0] !== 0);
    do { const j1 = W[j0]; P[j0] = P[j1]; j0 = j1; } while (j0);
  }
  const out = new Int32Array(n);
  for (let j = 1; j <= n; j++) out[P[j] - 1] = j - 1;
  return out;
}
// How far a man of a halted battalion changing formation steps to his place with his face
// already to its new front, rather than turning to walk there and about again at the end.
let FORM_FACE = 20;
const FORM_SPEED = { line: 0.8, column: 1.14, square: 0.3, skirmish: 1.05, deployed: 0.3, limbered: 1 };
const FORM_TURN = { line: 0.42, column: 1.5, square: 0.8, skirmish: 2.4, deployed: 0.4, limbered: 1.2 };
const SIDE_NAME = ['France', 'Britain'];
// Recoil travels back over the first tenth of a second, then the crew runs the piece up.
function gunRecoil(rec) {
  return 1.5 * rec * rec * smooth(0, 0.12, 1 - rec);
}
// Formed rankers on the march keep the battalion's step, unless hurrying to their place.
function inBattalionStep(m, u) {
  return u.cat === 'inf' && !m.role && m.act === 1 &&
    (u.form === 'line' || u.form === 'column') && !u.routing && !u.run &&
    u.curSpeed > 0.3 && Math.abs(m.sp - u.curSpeed) < 0.6;
}

const ROSTER = [
  [
    ['guard', 'frGuard', '1er Grenadiers', 44], ['line', 'frLine', '21e de Ligne', 54], ['line', 'frLine', '45e de Ligne', 54], ['line', 'frLine', '57e de Ligne', 54],
    ['line', 'frLine', '84e de Ligne', 54], ['line', 'frLine', '105e de Ligne', 54], ['line', 'frLine', '18e de Ligne', 54], ['line', 'frLine', '40e de Ligne', 54],
    ['light', 'frVolt', '13e Leger', 30], ['light', 'frVolt', '17e Leger', 30],
    ['cuir', 'frCuir', '4e Cuirassiers', 20], ['cuir', 'frCuir', '9e Cuirassiers', 20], ['heavy', 'frArty', 'Batterie de 12', 3], ['foot', 'frArty', 'Batterie de 6', 3],
  ],
  [
    ['line', 'gbGuard', 'Coldstream Guards', 44], ['line', 'gbLine', '28th Foot', 46], ['line', 'gbLine', '32nd Foot', 46], ['line', 'gbLine', '42nd Foot', 46],
    ['line', 'gbLine', '79th Foot', 46], ['line', 'gbLine', '52nd Foot', 46], ['line', 'gbLine', '71st Foot', 46], ['rifles', 'gbRifle', '95th Rifles', 26], ['rifles', 'gbRifle', '5/60th Rifles', 24],
    ['ld', 'gbLD', '12th Light Dragoons', 20], ['hd', 'gbHD', '2nd Dragoons', 20], ['foot', 'gbArty', 'Sandham\'s Brigade', 3], ['foot', 'gbArty', 'Rogers\' Brigade', 3], ['rocket', 'gbRHA', 'Rocket Troop', 3],
  ],
];

class Unit {
  constructor(id, side, type, kind, name, n) {
    // (kind is the unit's dress, for the models only: a regiment with a dress of its own has it by name.)
    this.id = id; this.side = side; this.type = type; this.kind = (typeof REGIMENT_KIT !== 'undefined' && REGIMENT_KIT[name]) || kind; this.name = name;
    this.T = UT[type]; this.cat = this.T.cat;
    this.form = this.T.form;
    this.men = []; this.guns = [];
    this.x = 0; this.z = 0; this.dir = 0;
    this.path = null; this.pi = 0; this.endDir = null;
    this.morale = this.T.morale; this.maxMorale = this.T.morale;
    this.routing = false; this.routT = 0; this.rallies = 0;
    this.order = 'idle'; this.tgt = null; this.focus = null;
    this.hold = false; this.formT = 0; this.melee = false; this.heat = 0; this.lag = 0;
    this.curSpeed = 0; this.dis = 0; this.nextVolley = 0; this.nextRank = 0; this.gone = false;
    this.garrison = null; this.winded = 0; this.chargeT = 0; this.impacted = false;
    this.kills = 0; this.lost = 0; this.n0 = n; this.alive = 0; this.limberT = 0; this.tick = id % 15;
    this.run = false; this.halfW = 10; this.slotDirty = true;
  }
}

class Sim {
  constructor(map, seed = 1) {
    this.map = map;
    this.rand = mulberry(seed);
    this.units = [];
    this.men = [];
    this.shots = [];
    this.rockets = [];
    this.bodies = [];
    this.wrecks = [];
    this.felling = [];
    this.fx = [];
    this.time = 0;
    this.over = null;
    this.limit = (map.cfg && map.cfg.limit) || 20 * 60;
    this.score = [0, 0];
    this.router = new Router(map);
    this.wear = new Uint8Array(map.W * map.H * 2);
    this.wearDirty = false;
    const cs = 4;
    this.cs = cs; this.hc = Math.ceil(map.W / cs); this.hr = Math.ceil(map.H / cs);
    this.head = new Int32Array(this.hc * this.hr);
    this.next = new Int32Array(4096);
    this.deploy();
  }
  // A battalion standing under cannon fire with nothing in musket range to shoot at kneels or
  // lies down in its ranks, as Wellington's did behind the crest: the balls pass over or bound
  // across it. It stands again, and takes a moment about it, when infantry come within reach,
  // horse come near, or it is ordered on.
  takeDown(u) {
    const was = !!u.down;
    let down = !u.routing && !u.garrison && !u.melee && !u.path && u.order !== 'charge' && (u.form === 'line' || u.form === 'column') &&
      this.time - (u.shellT || -99) < 12;
    if (down) {
      for (const e of this.units) {
        if (e.side === u.side || e.gone || e.routing) continue;
        const d = Math.hypot(e.x - u.x, e.z - u.z);
        if ((e.cat === 'cav' && d < 90) || (e.cat === 'inf' && e.form !== 'skirmish' && d < u.T.range * 1.35) || (e.cat === 'inf' && d < u.T.range * 0.6)) { down = false; break; }
      }
    }
    if (down === was) return;
    u.down = down;
    if (!down) u.formT = Math.max(u.formT, 1.0);
  }
  // Ground and buildings knocked about ------------------------------------------
  // A roundshot that strikes something standing in the open. A tree may come down, more easily
  // a young apple tree than a great oak, a cart is knocked over, a haystack scattered. Returns
  // whether the shot was stopped.
  knock(p, s, ci) {
    const map = this.map, sp = Math.hypot(s.vx, s.vz), dir = Math.atan2(s.vx, s.vz);
    const leaves = () => { this.fx.push({ t: 'leaves', x: s.x, y: s.y + 1, z: s.z }); s.vx *= 0.5; s.vz *= 0.5; return false; };
    if (!p) return leaves();
    if (p.kind === 'cart') {
      if (!p.tip) p.tip = { t0: this.time, dir: dir + (this.rand() - 0.5) * 0.8, to: 1.45 };
      this.fx.push({ t: 'splinter', x: s.x, y: s.y, z: s.z });
      return true;
    }
    if (p.kind === 'hay') {
      if (p.mesh !== STATIC.hayFlat) { p.mesh = STATIC.hayFlat; map.ob[ci] = OB.NONE; map.propAt.delete(ci); this.router.touch(ci); }
      this.fx.push({ t: 'hay', x: p.x, y: p.y + 1, z: p.z });
      s.vx *= 0.7; s.vz *= 0.7;
      return false;
    }
    if (p.kind === 'well') { this.fx.push({ t: 'masonry', x: s.x, y: s.y, z: s.z }); return true; }
    const easy = { apple: 0.5, pop: 0.3, beech: 0.2, oak: 0.24 }[p.kind];
    if (easy === undefined || p.fall || sp < 40) return leaves();
    const tall = Meshes.list[p.mesh].h || 6;
    if (this.rand() >= easy * clamp(9 / tall, 0.5, 1.4)) return leaves();
    this.fell(p, dir + (this.rand() - 0.5) * 1.3);
    s.vx *= 0.25; s.vz *= 0.25;
    return sp * 0.25 < 18;
  }
  // The tree goes over, slowly at first, the way the ball struck it, give or take: see
  // fallAngle in scene.js for how it is drawn. It leaves its stump.
  fell(p, dir) {
    const map = this.map;
    p.fall = { t0: this.time, dir, len: (Meshes.list[p.mesh].h || 6) * 0.82 };
    map.ob[p.cell] = OB.NONE;
    map.propAt.delete(p.cell);
    this.router.touch(p.cell);
    this.felling.push(p);
    const sm = STATIC.stump[p.kind];
    if (sm !== undefined) map.objs.push({ mesh: sm, x: p.x, y: p.y, z: p.z, yaw: p.yaw, r: 2 });
    this.fx.push({ t: 'splinter', x: p.x, y: p.y + 1.2, z: p.z });
  }
  // Trees that have hit the ground: trunk and crown lie across it as an obstacle that gives some
  // cover, like a hedge, and anyone underneath is hurt.
  updateFelling() {
    const map = this.map;
    for (let i = this.felling.length - 1; i >= 0; i--) {
      const p = this.felling[i], f = p.fall;
      if (this.time - f.t0 < 1.6) continue;
      this.felling.splice(i, 1);
      const fx = Math.sin(f.dir), fz = Math.cos(f.dir);
      for (let k = 1.5; k <= f.len; k += 0.8) {
        const x = p.x + fx * k, z = p.z + fz * k, wide = k > f.len * 0.55 ? 1.6 : 0.4;
        for (let a = -wide; a <= wide; a += 0.8) {
          const cx = x + fz * a, cz = z - fx * a;
          if (cx < 1 || cz < 1 || cx > map.W - 1 || cz > map.H - 1) continue;
          const c = map.idx(cx, cz);
          if (!map.ob[c] && map.g[c] !== G.WATER) { map.ob[c] = OB.HEDGE; this.router.touch(c); }
        }
        this.near(x, z, 1.2, (m) => { if (m.alive && this.rand() < 0.25) { this.kill(m, null); this.morale(m.u, 2); } return false; });
      }
      this.fx.push({ t: 'treefall', x: p.x + fx * f.len * 0.7, y: p.y + 0.8, z: p.z + fz * f.len * 0.7 });
    }
  }
  // A length of wall takes a couple of shots before it is breached: the stones are thrown down
  // and what is left is a low heap that troops step over and that hides little. A fence goes
  // at the first.
  breach(w) {
    if (!w || w.broke) return;
    w.hp = (w.hp === undefined ? (w.kind === OB.PALISADE ? 5 : w.kind === OB.WALL ? 2 : 1) : w.hp) - 1;
    if (w.hp > 0) return;
    w.broke = true;
    const map = this.map;
    // A length of stockade battered down is a breach: stumps and fallen logs, stepped over.
    for (const c of w.cells) this.router.touch(c);
    if (w.kind === OB.PALISADE) { w.mesh = STATIC.palisadeBroken; for (const c of w.cells) map.ob[c] = OB.FENCE; return; }
    if (w.kind === OB.WALL) { w.mesh = STATIC.wallBroken[w.v % STATIC.wallBroken.length]; for (const c of w.cells) map.ob[c] = OB.FENCE; }
    else { w.mesh = STATIC.fenceBroken; for (const c of w.cells) map.ob[c] = OB.NONE; }
  }
  // Men pushing through a hedge tread it down. Each length of hedge (a little over two paces)
  // counts the paces walked in it, a horse for three men, and past twelve it is a gap: easy
  // going, next to no cover, and the nearest way through for the files that come after. A
  // battalion in line, two or three deep, does not open a hedge by passing once, and a column
  // or a second line does. A fence goes down sooner. Walls stand until guns breach them.
  trample(ci, k) {
    const map = this.map, w = map.segAt.get(ci);
    if (!w || w.broke || (w.kind !== OB.HEDGE && w.kind !== OB.FENCE)) return;
    w.tramp = (w.tramp || 0) + k;
    if (w.tramp < (w.kind === OB.HEDGE ? 12 : 4)) return;
    w.broke = true;
    const hedge = w.kind === OB.HEDGE;
    const gaps = w.bank && STATIC.hedge_bankGap ? STATIC.hedge_bankGap : STATIC.hedgeGap;
    w.mesh = hedge ? gaps[w.v % gaps.length] : STATIC.fenceBroken;
    for (const c of w.cells) { map.ob[c] = hedge ? OB.GAP : OB.NONE; this.router.touch(c, true); }
    this.trampled = (this.trampled || 0) + 1;
  }
  // Roundshot battering a house: holes in the roof first, then a burnt-out shell. Each step
  // shakes the men inside, and a ruin shelters them less (coverFor).
  batter(b, k) {
    if (b.mill) return;
    b.dmg += k;
    const hp = Math.max(4, (b.hw * b.hd) / 2.5);
    const st = b.dmg > hp * 2.8 ? 2 : b.dmg > hp ? 1 : 0;
    if (st <= b.stage) return;
    b.stage = st;
    const S = STATIC[b.name];
    if (S && S.dmg) b.obj.mesh = S.dmg[st - 1];
    this.fx.push({ t: 'collapse', x: b.x, y: this.map.height(b.x, b.z) + 1.5, z: b.z, big: st === 2, hw: b.hw, hd: b.hd });
    const g = b.garrison;
    if (g && !g.gone) {
      this.morale(g, st === 2 ? 14 : 6);
      for (let i = 0; i < (st === 2 ? 4 : 1); i++) { const m = g.men.find((x) => x.alive && !x.role && this.rand() < 0.3); if (m) this.kill(m, null); }
    }
  }
  // Rockets set roofs alight, thatch and barns most readily. A house burns for the best part of
  // a minute, eating away at itself and at the nerve of anyone holding it, then smoulders.
  ignite(b) {
    if (b.mill || b.burn > 0 || b.stage >= 2) return;
    b.burn = 40 + this.rand() * 30;
    this.fx.push({ t: 'fireStart', x: b.x, y: this.map.height(b.x, b.z) + 3, z: b.z });
  }
  burnTick() {
    for (const b of this.map.buildings) {
      if (!(b.burn > 0)) continue;
      b.burn -= 1;
      this.batter(b, 0.18);
      if (b.burn <= 0) b.smoulder = this.time + 120;
      const g = b.garrison;
      if (g && !g.gone) {
        g.heat = 1;
        this.morale(g, 2.6);
        if (this.rand() < 0.35) { const m = g.men.find((x) => x.alive && !x.role); if (m) this.kill(m, null); }
        // Smoke and heat drive them out long before the roof comes in.
        if (!g.gone && !g.routing && (g.morale < 50 || b.stage >= 2)) this.leaveHouse(g);
      }
    }
  }
  deploy() {
    const { map } = this;
    let id = 1;
    for (let side = 0; side < 2; side++) {
      // A field may give an army its own roster, each unit at a post (a garrison, say).
      const custom = map.cfg.armies && map.cfg.armies[side];
      const list = custom || ROSTER[side];
      const baseZ = side === 0 ? 30 : map.H - 30;
      const dir = side === 0 ? 0 : Math.PI;
      const inf = list.filter((r) => UT[r[0]].cat === 'inf');
      const cav = list.filter((r) => UT[r[0]].cat === 'cav');
      const art = list.filter((r) => UT[r[0]].cat === 'art');
      // Units are made in roster order whatever their place, so ids (and all that is drawn from
      // them) do not depend on where they stand.
      const spot = new Map();
      const put = (r, x, z, form) => spot.set(r, [x, z, form]);
      const f = side === 0 ? 1 : -1, mid = map.W / 2;
      const skirm = inf.filter((r) => UT[r[0]].form === 'skirmish'), foot = inf.filter((r) => UT[r[0]].form !== 'skirmish');
      // The army stands in its order of battle from the start: a first line with intervals, a
      // second line in column behind the middle intervals, the guard in reserve behind the centre,
      // the batteries before the outer intervals, the light troops out in front and the horse on
      // the wings. Nobody has to march through anybody else to take his place.
      const guard = foot.find((r) => r[0] === 'guard' || /Guard/.test(r[1])) || null;
      const main = foot.filter((r) => r !== guard);
      const n1 = Math.max(1, Math.ceil(main.length * 0.6)), pick = new Set();
      for (let i = 0; i < n1; i++) pick.add(n1 > 1 ? Math.round((i * (main.length - 1)) / (n1 - 1)) : main.length >> 1);
      const L1 = main.filter((r, i) => pick.has(i)), L2 = main.filter((r, i) => !pick.has(i));
      const z1 = baseZ + 22 * f, x1 = (i) => mid + (i - (L1.length - 1) / 2) * 38;
      L1.forEach((r, i) => put(r, x1(i), z1));
      const gaps = [];
      for (let i = 0; i + 1 < L1.length; i++) gaps.push((x1(i) + x1(i + 1)) / 2);
      if (!gaps.length) gaps.push(mid - 30, mid + 30);
      const inner = gaps.slice().sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid)), outer = inner.slice().reverse();
      L2.forEach((r, i) => put(r, inner[i % inner.length], z1 - 30 * f, 'column'));
      if (guard) put(guard, mid, baseZ - 17 * f, 'column');
      art.forEach((r, i) => put(r, outer[i % outer.length], z1 + 13 * f));
      skirm.forEach((r, i) => put(r, mid + (i - (skirm.length - 1) / 2) * 92, baseZ + 48 * f));
      cav.forEach((r, i) => put(r, mid + (i ? 1 : -1) * 118, baseZ + 2 * f));
      if (custom) for (const r of list) if (r[4]) spot.set(r, [r[4].x, r[4].z, r[4].form, r[4]]);
      for (const r of list) {
        const [type, kind, name, n] = r, q = spot.get(r);
        const u = new Unit(id++, side, type, kind, name, n);
        u.x = q[0]; u.z = q[1]; u.dir = q[3] && q[3].dir !== undefined ? q[3].dir : dir;
        // Guns in an emplacement stay in it: they are never limbered up.
        if (q[3] && q[3].emplaced) u.emplaced = true;
        // A unit of a garrison has its post on the walls, or is the reserve, or holds the blockhouse.
        if (q[3] && u.cat === 'inf') u.post = { x: q[3].x, z: q[3].z, dir: u.dir, reserve: !!q[3].reserve, house: !!q[3].house };
        if (q[2] && u.T.forms.includes(q[2])) u.form = q[2];
        this.build(u, n);
        this.units.push(u);
      }
    }
    for (const u of this.units) { this.reslot(u); this.clearDeploy(u); this.snap(u); }
    for (const m of this.men) { const q = this.openNear(m.x, m.z); if (q) { m.x = q[0]; m.z = q[1]; } }
    // Whoever is posted to the blockhouse starts in it.
    for (const u of this.units) {
      if (!u.post || !u.post.house) continue;
      const b = map.buildings.find((q) => q.name === 'blockhouse' && !q.garrison);
      if (b) { u.house = b; this.enterHouse(u); this.fx.length = 0; }
    }
  }
  // Shuffles a unit's starting place sideways or back until its ranks stand clear of houses,
  // trees and woods.
  clearDeploy(u) {
    const map = this.map, x0 = u.x, z0 = u.z, back = u.side === 0 ? -1 : 1;
    const bad = (x, z) => {
      let n = 0;
      const c = Math.cos(u.dir), s = Math.sin(u.dir);
      for (const m of u.men) {
        if (m.gun >= 0) continue;
        const px = x + m.lx * c + m.lz * s, pz = z - m.lx * s + m.lz * c;
        const gi = map.g[map.idx(px, pz)];
        if (map.solid(px, pz)) n += 3;
        else if (gi === G.WOOD || gi === G.WATER) n += 1;
      }
      for (const g of u.guns) {
        const px = x + g.lx * c + g.lz * s, pz = z - g.lx * s + g.lz * c;
        if (map.solid(px, pz) || map.g[map.idx(px, pz)] === G.WOOD) n += 6;
      }
      return n;
    };
    let best = bad(x0, z0), bx = x0, bz = z0;
    if (!best) return;
    for (const dz of [0, 6, 12, 18]) for (const dx of [0, 5, -5, 10, -10, 15, -15, 20, -20, 26, -26]) {
      const x = clamp(x0 + dx, 10, map.W - 10), z = clamp(z0 + dz * back, 8, map.H - 8);
      const v = bad(x, z) + (Math.abs(dx) + dz) * 0.05;
      if (v < best) { best = v; bx = x; bz = z; }
    }
    u.x = bx; u.z = bz;
  }
  build(u, n) {
    const count = u.cat === 'art' ? n * (u.T.rocket ? 3 : 5) : n;
    for (let i = 0; i < count; i++) {
      const m = {
        u, i, gid: this.men.length, x: u.x, z: u.z, y: 0, dir: u.dir, alive: true, act: 0, ph: this.rand() * 4, role: 0,
        lx: 0, lz: 0, ldir: 0, rank: 0, aimT: 0, flT: 0, reloadT: this.rand() * 0.5, fallT: 0, foe: null, strikeT: 0, slashT: 0,
        tint: 0.92 + this.rand() * 0.16, gun: -1, job: 0, coat: this.rand() < 0.5 ? 0 : 1, inside: false, kneel: false, sp: 0, stuck: 0,
      };
      u.men.push(m);
      this.men.push(m);
    }
    if (u.cat === 'inf') {
      u.men[0].role = 1;
      u.men[1].role = 2;
      u.men[2].role = 3;
    }
    if (u.cat === 'art') {
      const crew = u.T.rocket ? 3 : 5;
      for (let g = 0; g < n; g++) {
        u.guns.push({ i: g, x: u.x, z: u.z, dir: u.dir, t: this.rand() * 2, rec: 0, limberX: 0, limberZ: 0, ready: true, crew, lx: (g - (n - 1) / 2) * 11, lz: 0, ph: 0 });
        for (let c = 0; c < crew; c++) { const m = u.men[g * crew + c]; m.gun = g; m.job = c; }
      }
    }
    u.alive = count;
  }
  snap(u) {
    u.trail = null;
    u.bdir = u.dir;
    for (const g of u.guns) {
      const c = Math.cos(u.dir), s = Math.sin(u.dir);
      g.x = u.x + g.lx * c + g.lz * s; g.z = u.z - g.lx * s + g.lz * c; g.dir = u.dir;
      g.hitched = false;
    }
    for (const m of u.men) {
      const p = this.slotWorld(m, u);
      m.x = p[0]; m.z = p[1]; m.dir = u.dir + m.ldir;
      m.y = this.map.height(m.x, m.z);
    }
  }
  slotWorld(m, u) {
    // A man on the wall has his own station on it.
    if (u.form === 'wall' && m.wx !== undefined) return [m.wx, m.wz];
    // Men in the ranks stand a hand's breadth off the drill-book mark, each his own way, so a
    // line is straight without being ruled.
    const inf = u.cat === 'inf' && !m.role && (u.form === 'line' || u.form === 'column');
    // (Each man's small stand out of the dressing is his own and fixed: worked out once.)
    if (m.jx === undefined) { m.jx = (hash2(m.i, 7, u.id) - 0.5) * 0.22; m.jz = (hash2(m.i, 9, u.id) - 0.5) * 0.32; }
    const ox = inf ? m.jx : 0, oz = inf ? m.jz : 0;
    if (u.trail && u.form === 'column' && m.gun < 0) {
      const q = this.trailAt(u.trail, (u.colFront || 0) - m.lz - oz), c = Math.cos(q[2]), sn = Math.sin(q[2]);
      return [q[0] + (m.lx + ox) * c, q[1] - (m.lx + ox) * sn];
    }
    if (m.gun >= 0) {
      const g = u.guns[m.gun], c = Math.cos(g.dir), s = Math.sin(g.dir);
      return [g.x + m.lx * c + m.lz * s, g.z - m.lx * s + m.lz * c];
    }
    // A line at the halt behind a hedge or wall lines it (see conform): each file steps up to it.
    const c = Math.cos(u.dir), s = Math.sin(u.dir), lx = m.lx + ox, lz = m.lz + oz + (m.fo && !u.path && u.form === 'line' ? m.fo : 0);
    return [u.x + lx * c + lz * s, u.z - lx * s + lz * c];
  }
  // Close up: when a man in the ranks falls, the man behind him steps into his place, and the
  // man behind him in turn, so the gap ends up in the rear rank and nobody else moves. Only
  // once the gaps add up are the ranks dressed afresh (reslot), which shortens the frontage.
  closeUp(u, m) {
    let lx = m.lx, lz = m.lz, rank = m.rank;
    for (let k = 0; k < 12; k++) {
      let b = null, bd = 0.45;
      for (const o of u.men) {
        if (!o.alive || o.role || o.rank !== rank + 1) continue;
        const d = Math.abs(o.lx - lx);
        if (d < bd) { bd = d; b = o; }
      }
      if (!b) break;
      const nx = b.lx, nz = b.lz;
      b.lx = lx; b.lz = lz; b.rank = rank;
      lx = nx; lz = nz; rank++;
    }
    u.gaps = (u.gaps || 0) + 1;
    // The ranks are dressed afresh once out of fire (see slowTick), or under fire only when a
    // quarter of the places stand empty.
    if (u.gaps > Math.max(4, u.alive * 0.25)) u.slotDirty = true;
  }
  // Lining a hedge. A line halted with a hedge, wall or fence close to its front does not stand in
  // a ruled row some paces off it, half its files with nothing before them: each file steps up
  // (or back) until its front-rank man stands a pace behind the obstacle, so the battalion lines
  // it as it runs, bends and all. Files with nothing before them ease back to the dressing over
  // a few files, and neighbours never stand more than a pace out of line with each other, so the
  // ranks bend without tearing. On the march the files are dressed straight again.
  conform(u) {
    const map = this.map, men = u.men.filter((m) => m.alive && !m.role), staff = u.men.filter((m) => m.alive && m.role);
    const front = men.filter((m) => m.rank === 0).sort((a, b) => a.lx - b.lx), n = front.length;
    for (const m of staff) m.fo = 0;
    if (n < 3 || u.wheeling || u.endDir !== null || u.melee || u.formT > 0) { for (const m of men) m.fo = 0; return; }
    const c = Math.cos(u.dir), s = Math.sin(u.dir);
    const bar = (x, z) => { if (x < 1 || z < 1 || x >= map.W - 1 || z >= map.H - 1) return false; const o = map.ob[map.idx(x, z)]; return o === OB.HEDGE || o === OB.WALL || o === OB.FENCE || o === OB.PALISADE; };
    let any = false;
    const off = front.map((m) => {
      const bx = u.x + m.lx * c + m.lz * s, bz = u.z - m.lx * s + m.lz * c;
      let best = null;
      // The obstacle nearest to a pace ahead of where the file's leader would stand anyway.
      for (let t = -3; t <= 4.5; t += 0.5) if (bar(bx + s * t, bz + c * t) && (best === null || Math.abs(t - 1) < Math.abs(best - 1))) best = t;
      if (best === null) return null;
      any = true;
      return best - 1;
    });
    if (!any) { for (const m of men) m.fo = 0; return; }
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      if (off[i] !== null) { out[i] = off[i]; continue; }
      let d = 1;
      while (d < 6 && !((i - d >= 0 && off[i - d] !== null) || (i + d < n && off[i + d] !== null))) d++;
      const near = i - d >= 0 && off[i - d] !== null ? off[i - d] : i + d < n && off[i + d] !== null ? off[i + d] : 0;
      out[i] = d < 6 ? near * (1 - d / 6) : 0;
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < n; i++) out[i] = clamp(out[i], out[i - 1] - 1, out[i - 1] + 1);
      for (let i = n - 2; i >= 0; i--) out[i] = clamp(out[i], out[i + 1] - 1, out[i + 1] + 1);
    }
    for (const m of men) {
      let k = 0, bd = 1e9;
      for (let i = 0; i < n; i++) { const d = Math.abs(front[i].lx - m.lx); if (d < bd) { bd = d; k = i; } }
      let fo = out[k];
      const lz = m.lz + fo, x = u.x + m.lx * c + lz * s, z = u.z - m.lx * s + lz * c;
      if (map.solid(x, z)) fo = 0;
      // A file moves only when its place has changed by more than a shuffle.
      if (Math.abs((m.fo || 0) - fo) > 0.3 || fo === 0) m.fo = fo;
    }
    // The colonel on his flank and the colours behind the centre go with the files nearest them.
    for (const m of staff) {
      let k = 0, bd = 1e9;
      for (let i = 0; i < n; i++) { const d = Math.abs(front[i].lx - m.lx); if (d < bd) { bd = d; k = i; } }
      m.fo = out[k];
    }
  }
  // Where the colonel's post lies, in the battalion's own frame.
  postOf(u, m) {
    const col = u.form === 'column', hw = u.halfW;
    if (m.post === 'flank') return [(m.flank || 1) * (hw + 2.4), col ? (u.colFront || 4) - 1 : 0];
    return [0, col ? (u.colFront || 4) + 2.7 : (u.side === 0 ? 1.9 : 0.95) + 2.6];
  }
  // The colonel's ride. He leads from in front of the centre while the battalion marches or
  // stands with no enemy near, and goes to a flank when it opens fire, lines a hedge or has the
  // enemy close (not to stand before his own muskets). He changes post only when the reason has
  // held a few seconds, and he rides there round the end of the battalion: if the straight way
  // to his post lies through the ranks he makes first for the corner of the formation on his
  // side, then on. A battalion in square or in open order keeps him in its middle as before.
  staff(u) {
    let m = u.staffC;
    if (!m || !m.alive || m.role !== 1) m = u.staffC = u.men.find((x) => x.alive && x.role === 1) || null;
    if (!m || !m.post) return;
    const want = u.melee ? m.post : u.order === 'charge' ? 'front' : (u.tgt || m.fo || (!u.path && this.enemyWithin(u, 70))) ? 'flank' : 'front';
    if (want === m.post) m.wantP = null;
    else if (m.wantP !== want) { m.wantP = want; m.wantT = this.time; }
    else if (this.time - m.wantT > 2.5) { m.post = want; m.wantP = null; m.ride = null; }
    const col = u.form === 'column', hw = u.halfW, dep = col ? (u.colFront || 4) + 0.9 : u.side === 0 ? 1.9 : 0.95;
    const c = Math.cos(u.dir), s = Math.sin(u.dir), dx = m.x - u.x, dz = m.z - u.z;
    const P = [dx * c - dz * s, dx * s + dz * c], T = this.postOf(u, m), bx = hw + 0.5, bz = dep + 0.5;
    const inBox = (x, z) => Math.abs(x) < bx && Math.abs(z) < bz;
    const cross = (A, Q) => { for (let t = 0.1; t < 0.95; t += 0.1) if (inBox(A[0] + (Q[0] - A[0]) * t, A[1] + (Q[1] - A[1]) * t)) return true; return false; };
    let goal = T;
    if (!inBox(P[0], P[1]) && cross(P, T)) {
      if (!m.ride || Math.hypot(P[0] - m.ride[0], P[1] - m.ride[1]) < 1.4) {
        const side = Math.abs(P[0]) > bx ? Math.sign(P[0]) : (m.flank || 1), cx = side * (hw + 2.4), cz = bz + 2;
        const tC = [cx, T[1] >= 0 ? cz : -cz], pC = [cx, P[1] >= 0 ? cz : -cz];
        m.ride = !cross(P, tC) ? tC : pC;
      }
      goal = m.ride;
    } else m.ride = null;
    m.lx = goal[0]; m.lz = goal[1];
  }
  // Whether a halted line stands among trees: in a wood, or with trunks about its ranks.
  // Skirmishers at the halt take cover across a band, not each man only within a few paces of
  // his place on the grid. The band is the screen's own width and runs from six paces behind
  // its line to three in front. Every two seconds, or at once when the enemy's bearing swings,
  // each open spot in it is scored by the share of fire it would let through from the two or
  // three most dangerous enemy units in reach (weighted by their men over their distance), a
  // little in favour of spots further forward, and kept only if it gives real cover and the
  // enemy can be seen from it. The best spots go in turn to the nearest man whose place is
  // within nine paces, no two within two paces of each other. A man given none looks about
  // him as before.
  coverBand(u, foeU, dt) {
    const map = this.map, ang = Math.atan2(foeU.x - u.x, foeU.z - u.z);
    u.cbT = (u.cbT || 0) - dt;
    if (u.cbT > 0 && Math.abs(angDiff(ang, u.cbA || 0)) < 0.35) return;
    u.cbT = 2 + (u.id % 5) * 0.1; u.cbA = ang;
    // The threats: up to three enemy units in reach, the one he fires at among them.
    const reach = u.T.range * 1.8, th = [];
    for (const e of this.units) {
      if (e.side === u.side || e.gone || e.routing || !e.alive) continue;
      const d = Math.hypot(e.x - u.x, e.z - u.z);
      if (d > reach && e !== foeU) continue;
      th.push({ x: e.x, z: e.z, w: (e.alive * (e.cat === 'art' ? 6 : 1)) / Math.max(10, d) });
    }
    if (!th.length) th.push({ x: foeU.x, z: foeU.z, w: 1 });
    th.sort((a, b) => b.w - a.w);
    th.length = Math.min(th.length, 3);
    const W = th.reduce((a, t) => a + t.w, 0);
    const c = Math.cos(u.dir), sn = Math.sin(u.dir), hw = u.halfW + 3, pts = [];
    for (let a = -hw; a <= hw; a += 1) for (let k = -6; k <= 3; k += 1) {
      const x = u.x + a * c + k * sn, z = u.z - a * sn + k * c;
      if (x < 2 || z < 2 || x > map.W - 2 || z > map.H - 2 || map.solid(x, z)) continue;
      const o = map.ob[map.idx(x, z)];
      if (o === OB.HEDGE || o === OB.WALL || o === OB.FENCE || o === OB.PALISADE) continue;
      let cv = 0;
      for (const t of th) cv += this.pointCover(x, z, t.x, t.z, true) * t.w;
      cv /= W;
      if (cv < 0.88) pts.push({ x, z, v: cv - k * 0.012 });
    }
    pts.sort((p, q) => p.v - q.v);
    const men = u.men.filter((m) => m.alive && !m.inside && !m.role);
    for (const m of men) m.cvBand = false;
    const slot = new Map(men.map((m) => [m, this.slotWorld(m, u)])), taken = [];
    for (const p of pts) {
      if (taken.length >= men.length) break;
      if (taken.some((q) => dist2(q.x, q.z, p.x, p.z) < 4)) continue;
      if (!this.los({ x: p.x, z: p.z }, th[0])) continue;
      let best = null, bd = 81;
      for (const m of men) {
        if (m.cvBand) continue;
        const sp = slot.get(m), d = dist2(sp[0], sp[1], p.x, p.z);
        if (d < bd) { bd = d; best = m; }
      }
      if (!best) continue;
      const sp = slot.get(best);
      best.cvBand = true; best.cvx = p.x - sp[0]; best.cvz = p.z - sp[1]; best.kneel = true;
      taken.push(p);
    }
  }
  amongTrees(u) {
    if (this.time < (u.treeT || 0)) return u.trees;
    u.treeT = this.time + 2;
    const map = this.map, c = Math.cos(u.dir), s = Math.sin(u.dir);
    let n = 0;
    for (let a = -u.halfW; a <= u.halfW; a += 1) for (let k = -3; k <= 5; k += 1) {
      const x = u.x + a * c + k * s, z = u.z - a * s + k * c;
      if (x < 1 || z < 1 || x >= map.W - 1 || z >= map.H - 1) continue;
      if (map.ob[map.idx(x, z)] === OB.TREE) n++;
    }
    return (u.trees = n >= 2);
  }
  // Manning the wall. The battalion leaves its ranks and spreads along the stockade, each man
  // at a station on the firing step with the logs before him, to fire at will at whatever comes
  // within reach of his own musket. It is not a field formation: it cannot march, wheel or
  // charge until it has fallen in again (any order to move does that). s and len say which
  // stretch of the stockade: by default the stretch nearest the battalion, as long as its men can
  // hold at a little over a pace apiece.
  orderWall(u, s, len) {
    const map = this.map, f = map.cfg.fort;
    if (!f || u.cat !== 'inf' || u.routing || u.gone || u.garrison) return;
    if (s === undefined && !map.fortIn[map.idx(u.x, u.z)]) return;
    const n = u.men.filter((m) => m.alive && !m.role).length;
    if (s === undefined) s = map.wallNear(u.x, u.z);
    len = clamp(len === undefined ? n * 1.4 : len, n * 1.15, n * 2.6);
    u.wall = { s0: s - len / 2, s1: s + len / 2 };
    u.path = null; u.order = 'idle'; u.endDir = null; u.trail = null; u.focus = null;
    if (u.form !== 'wall') { u.form = 'wall'; u.formT = 2.5; this.fx.push({ t: 'form', u }); }
    u.slotDirty = true;
  }
  wallSlots(u, alive) {
    const map = this.map, f = map.cfg.fort, W = u.wall;
    const rank = alive.filter((m) => !m.role), staff = alive.filter((m) => m.role), n = rank.length;
    const sp = clamp((W.s1 - W.s0) / Math.max(1, n), 1.15, 2.6);
    // Stations along the stretch, leaving out the gateway, the gun platforms and the very angles.
    const st = [];
    for (let s = W.s0 + sp / 2; s < W.s1; s += sp) {
      const q = map.wallAt(s);
      if (!q || q.edge < 1.5) continue;
      if (f.guns.some((g) => Math.hypot(g[0] - q.x, g[1] - q.z) < 3.6)) continue;
      st.push({ x: q.x, z: q.z, dir: q.dir, s, ix: q.ix, iz: q.iz });
    }
    if (!st.length) { u.form = 'line'; u.wall = null; u.slotDirty = true; return; }
    // More men than stations: the rest stand a pace behind, between the men at the wall, ready
    // to step up to a gap.
    const all = st.slice(), extra = n - st.length;
    for (let k = 0; k < extra; k++) {
      const q = st[Math.floor(((k % st.length) + 0.5) * st.length / Math.min(st.length, extra)) % st.length];
      const back = 1.7 + Math.floor(k / st.length) * 1.5;
      all.push({ x: q.x + q.ix * back + (hash2(k, 3, u.id) - 0.5) * 0.5, z: q.z + q.iz * back + (hash2(k, 4, u.id) - 0.5) * 0.5, dir: q.dir, s: q.s + 0.01 });
    }
    all.length = Math.min(all.length, Math.max(n, 0));
    // Each man to the station nearest his own place along the wall, so nobody crosses anybody.
    const P = f.perLen, rel = (s) => { let d = (((s - W.s0) % P) + P) % P; if (d > (W.s1 - W.s0 + P) / 2) d -= P; return d; };
    const men = rank.map((m) => ({ m, k: rel(map.wallNear(m.x, m.z)) })).sort((a, b) => a.k - b.k);
    all.sort((a, b) => a.s - b.s);
    men.forEach((e, i) => {
      const q = all[Math.min(i, all.length - 1)], m = e.m;
      m.wx = q.x; m.wz = q.z; m.wdir = q.dir; m.rank = 0; m.fo = 0;
      // If the straight way to his station crosses the stockade (round a bastion, say), he goes
      // by the inside of the wall instead.
      m.walk = null;
      if (Math.hypot(q.x - m.x, q.z - m.z) > 4 && this.barred(m.x, m.z, q.x, q.z, 12)) { const w = map.wallWalk(map.wallNear(m.x, m.z), q.s); if (w.length) m.walk = w; }
    });
    // Where the battalion "is": the middle of its stretch, looking out from it.
    const mid = st[st.length >> 1];
    let cx = 0, cz = 0;
    for (const q of st) { cx += q.x; cz += q.z; }
    u.x = cx / st.length; u.z = cz / st.length; u.dir = mid.dir;
    u.halfW = clamp(Math.hypot(st[0].x - st[st.length - 1].x, st[0].z - st[st.length - 1].z) / 2, 6, 14);
    for (const m of rank) m.ldir = angDiff(u.dir, m.wdir);
    // The colonel, the drum and the colours stand behind the middle of the stretch.
    staff.forEach((m, i) => { m.wx = mid.x + mid.ix * (4.5 + (m.role === 1 ? 1.5 : 0)) + mid.iz * (i - 1) * 1.6; m.wz = mid.z + mid.iz * (4.5 + (m.role === 1 ? 1.5 : 0)) - mid.ix * (i - 1) * 1.6; m.wdir = mid.dir; m.ldir = 0; m.fo = 0; });
  }
  // Assigns every living man a slot in the unit's current formation, in local coordinates.
  reslot(u) {
    u.slotDirty = false;
    u.gaps = 0;
    const alive = u.men.filter((m) => m.alive);
    u.alive = alive.length;
    if (!alive.length) return;
    if (u.form === 'wall') { if (u.wall && this.map.cfg.fort) { this.wallSlots(u, alive); return; } u.form = 'line'; }
    if (u.cat === 'art') {
      const limbered = u.form === 'limbered';
      const dep = [[-2.2, 1.6], [2.2, 1.6], [-1.8, -2], [1.8, -2.4], [0, -4.2]];
      for (const m of alive) {
        const d = limbered ? [(m.job % 2 ? 1.4 : -1.4), -5.4 - (m.job >> 1) * 1.6] : dep[m.job];
        m.lx = d[0]; m.lz = d[1]; m.ldir = 0; m.rank = 0;
      }
      u.halfW = u.guns.length ? (u.guns.length - 1) * 5.5 + 3 : 4;
      return;
    }
    const specials = alive.filter((m) => m.role);
    const rank = alive.filter((m) => !m.role);
    const n = rank.length;
    if (u.cat === 'cav') {
      const cols = u.form === 'line' ? Math.ceil(n / 2) : 4;
      const sp = u.form === 'line' ? 2.5 : 2.3, dp = 4.6;
      const rows = Math.ceil(n / cols);
      const na = alive.length;
      this.assign(u, alive, alive.map((m, i) => {
        const r = Math.floor(i / cols), c = i % cols, w = Math.min(cols, na - r * cols);
        return [(c - (w - 1) / 2) * sp, ((rows - 1) / 2 - r) * dp, 0, r, r];
      }));
      u.halfW = (cols * sp) / 2;
      u.colFront = ((rows - 1) / 2) * dp;
      return;
    }
    const R = u.side === 0 ? 3 : 2;
    if (u.form === 'line') {
      const cols = Math.ceil(n / R), sp = 1.1, dp = 1.9;
      this.assign(u, rank, rank.map((m, i) => {
        const r = Math.floor(i / cols), c = i % cols, w = Math.min(cols, n - r * cols);
        return [(c - (w - 1) / 2) * sp, ((R - 1) / 2 - r) * dp, 0, r, r];
      }));
      u.halfW = (cols * sp) / 2;
      this.placeSpecials(specials, u, 2.6 + dp * (R - 1) / 2, -(dp * (R - 1)) / 2 - 2.2);
    } else if (u.form === 'column') {
      // A column of divisions: the frontage of two companies out of six, a little under half
      // the line's, and correspondingly deep.
      const cols = Math.max(4, Math.round(Math.ceil(n / R) * 0.45)), sp = 1.1, dp = 1.75;
      const rows = Math.ceil(n / cols);
      this.assign(u, rank, rank.map((m, i) => {
        const r = Math.floor(i / cols), c = i % cols, w = Math.min(cols, n - r * cols);
        return [(c - (w - 1) / 2) * sp, ((rows - 1) / 2 - r) * dp, 0, r, r];
      }));
      u.halfW = (cols * sp) / 2;
      u.colFront = ((rows - 1) / 2) * dp;
      this.placeSpecials(specials, u, (rows * dp) / 2 + 1.8, 0, true);
    } else if (u.form === 'square') {
      const inner = Math.max(3, Math.ceil(n / 8));
      const sp = 1.12, half = (inner * sp) / 2 + 0.8;
      this.assign(u, rank, rank.map((m, i) => {
        const r = i % 2, k = Math.floor(i / 2), side = k % 4, pos = Math.floor(k / 4);
        const t = (pos - (inner - 1) / 2) * sp, d = half + r * -1.7;
        const v = [[t, d, 0], [d, -t, Math.PI / 2], [-t, -d, Math.PI], [-d, t, -Math.PI / 2]][side];
        return [v[0], v[1], v[2], r, 0];
      }), true);
      u.halfW = half;
      specials.forEach((m, i) => { m.lx = (i - 1) * 1.6; m.lz = 0; m.ldir = 0; });
    } else {
      const cols = Math.ceil(n / 2), sp = 4.3;
      this.assign(u, rank, rank.map((m, i) => {
        const r = i % 2, c = Math.floor(i / 2);
        return [(c - (cols - 1) / 2) * sp + (hash2(i, 1, u.id) - 0.5) * 2, r * -3.4 + (hash2(i, 2, u.id) - 0.5) * 2.6, 0, 0, r];
      }));
      u.halfW = (cols * sp) / 2;
      specials.forEach((m, i) => { m.lx = (i - 1) * 3; m.lz = -6; m.ldir = 0; });
    }
  }
  // Hands out slots by where the men stand, not by roll call, so that a change of formation
  // or a gap in the ranks does not send men walking through one another. Slots are
  // [lx, lz, ldir, rank, row]. Rows fill from the front, each from left to right.
  assign(u, men, slots, ring) {
    const c = Math.cos(u.dir), s = Math.sin(u.dir);
    const loc = men.map((m) => { const dx = m.x - u.x, dz = m.z - u.z; return { m, lx: dx * c - dz * s, lz: dx * s + dz * c }; });
    const put = (m, q) => { m.lx = q[0]; m.lz = q[1]; m.ldir = q[2]; m.rank = q[3]; };
    // Each man to the place that makes the whole march shortest, counted in paces walked. With
    // that, no two men's ways to their places cross, so a change of formation folds the
    // battalion into its new shape instead of stirring it (the wings of a line swing back to be
    // the faces of a square, the files of a column open out to either hand to be the line).
    if (FORM_MATCH && men.length === slots.length && men.length <= 140) {
      const pick = matchMin(loc.length, (i, j) => Math.hypot(loc[i].lx - slots[j][0], loc[i].lz - slots[j][1]));
      for (let i = 0; i < loc.length; i++) put(loc[i].m, slots[pick[i]]);
      return;
    }
    if (ring) {
      // A square: match by bearing from the centre, at the rotation that moves men least.
      const ang = (x, z) => Math.atan2(x, z);
      loc.sort((a, b) => ang(a.lx, a.lz) - ang(b.lx, b.lz));
      const sl = slots.slice().sort((a, b) => ang(a[0], a[1]) - ang(b[0], b[1]));
      const n = sl.length;
      let best = 0, bd = 1e18;
      for (let k = 0; k < n; k += Math.max(1, n >> 4)) {
        let d = 0;
        for (let i = 0; i < n; i++) { const q = sl[(i + k) % n]; d += dist2(loc[i].lx, loc[i].lz, q[0], q[1]); }
        if (d < bd) { bd = d; best = k; }
      }
      for (let i = 0; i < n; i++) put(loc[i].m, sl[(i + best) % n]);
      return;
    }
    const rows = new Map();
    for (const q of slots) { if (!rows.has(q[4])) rows.set(q[4], []); rows.get(q[4]).push(q); }
    const order = [...rows.keys()].sort((a, b) => a - b);
    loc.sort((a, b) => b.lz - a.lz);
    let k = 0;
    for (const r of order) {
      const row = rows.get(r).sort((a, b) => a[0] - b[0]);
      const grp = loc.slice(k, k + row.length).sort((a, b) => a.lx - b.lx);
      k += row.length;
      grp.forEach((g, i) => put(g.m, row[i]));
    }
  }
  // The colonel has two posts (see staff): in front of the centre, leading, while his battalion
  // marches or stands at ease, and on a flank, level with the ranks, while it fires. Here he is
  // only given his first post and the flank he will use, the one he is nearer. Getting from one
  // post to the other is staff's business: he rides round the end of the battalion, never
  // through it. The colours and the drum stay with the centre.
  placeSpecials(sp, u, front, back, col) {
    const c = Math.cos(u.dir), s = Math.sin(u.dir);
    for (const m of sp) {
      m.ldir = 0;
      if (m.role === 1) {
        const lxNow = (m.x - u.x) * c - (m.z - u.z) * s;
        m.flank = Math.abs(lxNow) < 1.5 ? (m.flank || 1) : lxNow >= 0 ? 1 : -1;
        if (!m.post) { m.post = 'front'; const q = this.postOf(u, m); m.lx = q[0]; m.lz = q[1]; }
      }
      else if (m.role === 2) { m.lx = col ? -2.4 : -2.2; m.lz = col ? front - 1.2 : back; }
      else { m.lx = col ? 2.4 : 1.6; m.lz = col ? front - 1.2 : back; }
    }
  }
  // Orders -----------------------------------------------------------------
  orderMove(u, pts, opt = {}) {
    if (u.routing || u.gone || u.emplaced) return;
    this.leaveWall(u);
    this.leaveHouse(u);
    u.path = this.plan(u, pts.map((p) => [clamp(p[0], 2, this.map.W - 2), clamp(p[1], 2, this.map.H - 2)]));
    u.pi = 0;
    u.endDir = opt.face !== undefined ? opt.face : null;
    u.run = !!opt.run;
    u.order = 'move';
    u.focus = opt.focus || null;
    if (u.cat === 'art' && u.form === 'deployed') this.limber(u);
  }
  // A battalion on the wall falls in again, in line, where its middle stood.
  leaveWall(u) {
    if (u.form !== 'wall') return;
    u.form = 'line'; u.wall = null; u.slotDirty = true; u.formT = Math.max(u.formT, 3);
    for (const m of u.men) { m.wx = undefined; m.tgtU = null; m.walk = null; }
  }
  // Keeps the drawn line where it is open ground, and routes round houses and woods where it is not.
  plan(u, pts) {
    const map = this.map, R = this.router, cat = u.cat;
    const w = Math.min(u.halfW, 8) * 0.6;
    const out = [];
    u.noWay = null;
    let px = u.x, pz = u.z;
    for (let i = 0; i < pts.length; i++) {
      const q = pts[i], last = i === pts.length - 1;
      if (!last && map.solid(q[0], q[1])) continue;
      // A straight leg is kept unless it hits a house or wood, or wades a long way when a bridge
      // or a ford might be had for little more walking: then the router weighs the two.
      if (R.clear(cat, px, pz, q[0], q[1], w) && this.wading(px, pz, q[0], q[1]) < 5) { out.push(q); px = q[0]; pz = q[1]; continue; }
      const r = R.route(cat, px, pz, q[0], q[1]);
      if (!r) {
        // No way through for this arm (a stockade unbroken, a place shut in). It is not sent
        // straight at the obstacle: it goes as near as it can get, and the failure is noted for
        // whoever gave the order to try something else (u.noWay, with the state of the ground
        // then, so that a breach made since is known to be news).
        const near = R.nearest(cat, px, pz);
        u.noWay = { x: q[0], z: q[1], t: this.time, rev: R.rev };
        if (near) for (const p of near) out.push(p);
        break;
      }
      for (const p of r) out.push(p);
      const e = out[out.length - 1];
      px = e[0]; pz = e[1];
    }
    if (!out.length) out.push([u.x, u.z]);
    // A column of foot or horse goes through a hedge by the gate, where there is one near (the
    // guns are routed round hedges already). Its men follow the track of its head, so leading
    // the head through brings the whole column after it.
    u.gates = null;
    if (u.form === 'column' && cat !== 'art' && !u.noWay) {
      const T = u.trail, r = map.overGates(T && T.length ? T[T.length - 1] : [u.x, u.z], out);
      if (r.gates.length) { u.gates = r.gates; return map.overBridges([u.x, u.z], r.pts); }
    }
    return map.overBridges([u.x, u.z], out);
  }
  // Paces of water on the straight line from a to b.
  wading(ax, az, bx, bz) {
    const map = this.map, l = Math.hypot(bx - ax, bz - az);
    let n = 0;
    for (let t = 0; t <= l; t += 1) if (map.g[map.idx(ax + ((bx - ax) * t) / (l || 1), az + ((bz - az) * t) / (l || 1))] === G.WATER) n++;
    return n;
  }
  limber(u) {
    if (u.form === 'limbered' || u.limberT > 0 || u.emplaced) return;
    u.limberT = 3.2;
    u.form = 'limbered';
    u.slotDirty = true;
    this.fx.push({ t: 'order', u });
  }
  // How long a battalion takes to form square from the order it is in. A column closes up into
  // square quickly. A line has to fold its wings back, and light troops in open order have to
  // run in and rally first. Until it is formed the square is no square: horse that reaches it
  // meets men changing formation (see updateCharge, impact, melee).
  squareTime(form) { return form === 'column' ? 4.5 : form === 'skirmish' ? 9 : 7; }
  squareFormed(u) { return u.form === 'square' && u.formT <= 0; }
  orderForm(u, form) {
    if (u.routing || u.gone || u.form === form || !u.T.forms.includes(form) || u.garrison) return;
    const was = u.form;
    if (u.form === 'wall') { u.wall = null; for (const m of u.men) { m.wx = undefined; m.tgtU = null; } }
    // A line is formed on the head of the column, and a column behind the front of the line: the
    // front stays where it stands. Formed about the middle, the leading ranks of a column fell
    // back four paces to make the line, their colonel backing before them.
    const lined = (f) => f === 'line' || f === 'column';
    const frontOf = () => (u.form === 'column' ? (u.colFront || 0) : u.cat === 'cav' ? 2.3 : ((u.side === 0 ? 3 : 2) - 1) * 0.95);
    const keepFront = u.cat !== 'art' && lined(u.form) && lined(form), f0 = keepFront ? frontOf() : 0;
    u.form = form;
    u.slotDirty = true;
    u.trail = null;
    if (keepFront) {
      this.reslot(u);
      const d = f0 - frontOf(), x = u.x + Math.sin(u.dir) * d, z = u.z + Math.cos(u.dir) * d;
      if (x > 3 && z > 3 && x < this.map.W - 3 && z < this.map.H - 3 && !this.map.solid(x, z)) { u.x = x; u.z = z; }
    }
    u.formT = form === 'square' ? this.squareTime(was) : 3.6;
    u.dis = Math.min(1, u.dis + 0.12);
    this.fx.push({ t: 'form', u });
  }
  orderHalt(u) {
    if (u.routing) return;
    u.path = null; u.order = 'idle'; u.focus = null; u.endDir = null;
  }
  orderHold(u, on) {
    if (u.routing || u.gone) return;
    u.hold = on === undefined ? !u.hold : !!on;
  }
  orderLimber(u) {
    if (u.routing || u.gone || u.cat !== 'art' || u.emplaced) return;
    if (u.form === 'deployed') this.limber(u);
    else if (!u.path && u.limberT <= 0) this.pathDone(u);
  }
  orderCharge(u, t) {
    if (u.routing || u.gone || !t || t.gone || u.cat === 'art' || u.winded > 0) return;
    // A charge at this enemy was just found to have no way through (updateCharge).
    const nw = u.noCharge;
    if (nw && nw.id === t.id && this.time - nw.t < 15 && nw.rev === this.router.rev) return;
    this.leaveWall(u);
    this.leaveHouse(u);
    if (u.cat === 'inf' && u.form === 'square') this.orderForm(u, 'column');
    u.order = 'charge'; u.tgt = t; u.focus = t; u.chargeT = 0; u.impacted = false;
    // The way is looked for at the first step, before a pace is ridden.
    u.chargeRT = 0;
    u.path = [[t.x, t.z]]; u.pi = 0; u.endDir = null;
    this.fx.push({ t: 'charge', u });
  }
  orderAttack(u, t) {
    if (u.routing || u.gone || !t) return;
    if (u.cat === 'cav') { this.orderCharge(u, t); return; }
    u.focus = t;
    const reach = u.T.range || 30, face = Math.atan2(t.x - u.x, t.z - u.z);
    const free = !u.garrison && u.form !== 'wall' && !u.emplaced;
    if (this.gap(u, t) < reach && this.los(u, t)) {
      if (free) u.endDir = face;
      return;
    }
    const range = reach * 0.72, d = Math.hypot(t.x - u.x, t.z - u.z);
    if (d > range) {
      const k = (d - range) / d;
      this.orderMove(u, [[u.x + (t.x - u.x) * k, u.z + (t.z - u.z) * k]], { face, focus: t });
    } else if (free) {
      u.endDir = face;
    }
  }
  orderGarrison(u, b) {
    if (u.cat !== 'inf' || u.routing || b.garrison) return;
    this.orderMove(u, [this.houseDoor(b, u)], {});
    u.order = 'garrison';
    u.house = b;
  }
  // The open ground just outside a house on the side facing (u.x, u.z), or, for a unit already
  // inside, on the side away from the enemy.
  houseDoor(b, u) {
    let dx = u.x - b.x, dz = u.z - b.z;
    if (Math.hypot(dx, dz) < 1) {
      const e = this.nearestEnemy(u);
      if (e) { dx = b.x - e.x; dz = b.z - e.z; } else { dx = 0; dz = u.side === 0 ? -1 : 1; }
    }
    const a0 = Math.atan2(dx, dz), r = Math.max(b.hw, b.hd) + 3;
    for (const da of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
      const x = b.x + Math.sin(a0 + da) * r, z = b.z + Math.cos(a0 + da) * r;
      if (!this.map.solid(x, z) && !this.map.solid(x + Math.sin(a0 + da) * 2, z + Math.cos(a0 + da) * 2)) return [x, z];
    }
    return [b.x + Math.sin(a0) * r, b.z + Math.cos(a0) * r];
  }
  nearestEnemy(u) {
    let best = null, bd = 1e12;
    for (const e of this.units) {
      if (e.side === u.side || e.gone || e.routing) continue;
      const d = dist2(e.x, e.z, u.x, u.z);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  leaveHouse(u) {
    if (!u.garrison) return;
    const b = u.garrison;
    b.garrison = null;
    u.garrison = null;
    u.form = u.T.form === 'skirmish' ? 'skirmish' : (u.T.forms.includes('line') ? 'line' : u.form);
    const d = this.houseDoor(b, u);
    u.x = d[0]; u.z = d[1];
    u.slotDirty = true;
    for (const m of u.men) {
      if (!m.alive) continue;
      m.inside = false;
      const q = this.openNear(d[0] + (this.rand() - 0.5) * 6, d[1] + (this.rand() - 0.5) * 6) || d;
      m.x = q[0]; m.z = q[1];
    }
  }
  enterHouse(u) {
    const b = u.house;
    u.house = null; u.order = 'idle'; u.path = null;
    if (!b || b.garrison) return;
    b.garrison = u;
    u.garrison = b;
    u.x = b.x; u.z = b.z;
    let n = 0;
    for (const m of u.men) if (m.alive) { m.inside = true; m.x = b.x; m.z = b.z; n++; }
    this.fx.push({ t: 'order', u });
  }
  // Main step --------------------------------------------------------------
  step() {
    const dt = DT;
    this.time += dt;
    this.detours = 0;
    this.rebuildHash();
    for (const u of this.units) if (!u.gone) this.updateUnit(u, dt);
    this.separate(dt);
    for (const u of this.units) if (!u.gone) this.updateMen(u, dt);
    this.updateShots(dt);
    this.updateRockets(dt);
    if (this.felling.length) this.updateFelling();
    this.tickN = (this.tickN || 0) + 1;
    if (this.tickN % 8 === 0) this.updateContacts();
    if (this.tickN % 8 === 4) this.crowding(dt * 8);
    if (this.tickN % 30 === 0) this.slowTick();
  }
  // Friendly battalions shoulder each other apart instead of marching through one another.
  separate(dt) {
    const U = this.units, map = this.map;
    for (let i = 0; i < U.length; i++) {
      const a = U[i];
      if (a.gone || a.routing || a.garrison || a.melee || a.order === 'charge' || a.form === 'skirmish' || a.form === 'wall') continue;
      for (let j = i + 1; j < U.length; j++) {
        const b = U[j];
        if (b.side !== a.side || b.gone || b.routing || b.garrison || b.melee || b.order === 'charge' || b.form === 'skirmish' || b.form === 'wall') continue;
        const r = (a.halfW + b.halfW) * 0.62 + 2.5;
        const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        const d = Math.sqrt(d2) || 0.01, push = Math.min(2.2, (r - d) * 0.8) * dt;
        const ux = d2 ? dx / d : 1, uz = d2 ? dz / d : 0;
        // The unit on the move gives way, mostly, and does it by stepping round the one that
        // stands: pushed straight back, it would march on the spot for ever. Two standing
        // units both edge apart.
        // A battery in action is not shouldered anywhere: whoever crowds it gives way.
        const fa = a.cat === 'art' && a.form === 'deployed' && !a.path, fb = b.cat === 'art' && b.form === 'deployed' && !b.path;
        if (fa && fb) continue;
        const wa = fa ? 0 : fb ? 1 : a.path && !b.path ? 0.8 : !a.path && b.path ? 0.2 : 0.5;
        const pa = this.sidestep(a, -ux, -uz), pb = this.sidestep(b, ux, uz);
        const ax = a.x + pa[0] * push * wa, az = a.z + pa[1] * push * wa;
        const bx = b.x + pb[0] * push * (1 - wa), bz = b.z + pb[1] * push * (1 - wa);
        if (!map.solid(ax, az)) { a.x = clamp(ax, 2, map.W - 2); a.z = clamp(az, 2, map.H - 2); }
        if (!map.solid(bx, bz)) { b.x = clamp(bx, 2, map.W - 2); b.z = clamp(bz, 2, map.H - 2); }
      }
    }
  }
  // Passage of lines. Friendly troops can pass through one another, but not for nothing: while
  // the men of one formed unit stand on the ground another covers, both fall into disorder (as
  // crossing a hedge does, and with the same consequences for their fire and their steadiness),
  // and the one on the move is slowed to a shuffle. A screen of skirmishers passes freely: that is
  // what it is for. Horse and foot make the worst of it, and a battery with friends among its
  // guns holds its fire. Men running from a rout disorder the battalion they run through.
  // Measured by the ground the formation covers, not by a circle about its middle, so a column
  // going through the interval between two lines pays nothing.
  crowding(dt) {
    const B = [];
    for (const u of this.units) {
      u.crowd = 0;
      if (u.gone || u.garrison) continue;
      let f, b;
      if (u.cat === 'art') { f = u.form === 'deployed' ? 3 : 4; b = u.form === 'deployed' ? 7 : 14; }
      else if (u.form === 'square') f = b = u.halfW;
      else if (u.form === 'column') f = b = (u.colFront || 5) + (u.cat === 'cav' ? 2.3 : 1);
      else f = b = u.cat === 'cav' ? 3.8 : u.side === 0 ? 2.9 : 2;
      B.push({ u, mob: u.routing, hw: u.halfW + 0.3, f, b, c: Math.cos(u.dir), s: Math.sin(u.dir), r: Math.hypot(u.halfW, Math.max(f, b)) + 3 });
    }
    // How many of A's men stand on B's ground.
    const inside = (A, Q) => {
      let n = 0;
      for (const m of A.u.men) {
        if (!m.alive || m.inside) continue;
        const dx = m.x - Q.u.x, dz = m.z - Q.u.z, a = dx * Q.c - dz * Q.s, k = dx * Q.s + dz * Q.c;
        if (a > -Q.hw && a < Q.hw && k > -Q.b && k < Q.f) n++;
      }
      return n;
    };
    const battery = (X) => X.u.cat === 'art' && X.u.form === 'deployed' && !X.u.path;
    // Giving way. A unit on the march whose next few paces lie across another friendly unit that
    // is itself on the move checks its step and lets it pass, when the other has the right of
    // way: a limbered team before horse, horse before foot, and otherwise the senior (lower
    // number). One always goes first, so nobody waits on anybody who is waiting on him.
    const rank = (u) => (u.cat === 'art' ? 3 : u.cat === 'cav' ? 2 : 1) * 1000 - u.id;
    for (const A of B) {
      const a = A.u;
      if (!a.path || A.mob || a.order === 'charge' || a.melee || a.form === 'skirmish') continue;
      const p = a.path[Math.min(a.pi, a.path.length - 1)];
      let tx = p[0] - a.x, tz = p[1] - a.z;
      const l = Math.hypot(tx, tz);
      if (l < 1) continue;
      tx /= l; tz /= l;
      const reach = Math.min(l, A.f + 7), px = a.x + tx * reach, pz = a.z + tz * reach;
      for (const Q of B) {
        const q = Q.u;
        if (q === a || q.side !== a.side || !q.path || Q.mob || q.form === 'skirmish' || q.melee || rank(q) <= rank(a)) continue;
        const dx = px - q.x, dz = pz - q.z, lat = dx * Q.c - dz * Q.s, dep = dx * Q.s + dz * Q.c;
        if (Math.abs(lat) < Q.hw + A.hw * 0.7 && dep > -Q.b - 2 && dep < Q.f + 2) { a.yieldT = this.time + 0.5; break; }
      }
    }
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const A = B[i], Q = B[j], a = A.u, q = Q.u;
      if (a.side !== q.side || (A.mob && Q.mob) || a.melee || q.melee) continue;
      if ((a.form === 'skirmish' && !A.mob) || (q.form === 'skirmish' && !Q.mob) || a.form === 'wall' || q.form === 'wall') continue;
      if (Math.hypot(a.x - q.x, a.z - q.z) > A.r + Q.r) continue;
      if (A.mob || Q.mob) {
        const R = A.mob ? A : Q, F = A.mob ? Q : A, n = inside(R, F);
        if (n > 2) {
          const f = Math.min(1, n / Math.max(4, F.u.alive * 0.25));
          F.u.dis = Math.max(F.u.dis, Math.min(0.36, F.u.dis + 0.16 * f * dt));
          this.morale(F.u, 0.85 * f * dt);
        }
        continue;
      }
      const frac = Math.max(inside(A, Q) / Math.max(1, a.alive), inside(Q, A) / Math.max(1, q.alive));
      // A corner clipped in passing is nothing.
      if (frac < 0.06) continue;
      const eff = Math.min(1, frac * 2.5);
      const rate = a.cat === 'cav' || q.cat === 'cav' ? (a.cat === q.cat ? 0.1 : 0.14) : a.cat === 'art' || q.cat === 'art' ? 0.13 : 0.085;
      for (const X of [A, Q]) {
        if (battery(X)) { X.u.maskT = this.time + 0.6; X.u.dis = Math.max(X.u.dis, Math.min(0.5, X.u.dis + 0.04 * eff * dt)); continue; }
        // (A unit at the halt dresses its ranks as fast as a little crowding breaks them, so what
        // it gains is reckoned over and above that.)
        X.u.dis = Math.max(X.u.dis, Math.min(0.7, X.u.dis + (rate + (X.u.path ? 0 : 0.05)) * eff * dt));
        if (X.u.path) { X.u.crowd = Math.max(X.u.crowd, eff); X.u.crowdBy = X === A ? q : a; }
      }
    }
  }
  // Turns a shove on a marching unit into a step to the side of its line of march.
  sidestep(u, px, pz) {
    if (!u.path) return [px, pz];
    const fx = Math.sin(u.dir), fz = Math.cos(u.dir), along = px * fx + pz * fz;
    if (along >= 0) return [px, pz];
    let lx = px - along * fx, lz = pz - along * fz;
    const l = Math.hypot(lx, lz);
    if (l < 0.3) { lx = fz * ((u.id & 1) ? 1 : -1); lz = -fx * ((u.id & 1) ? 1 : -1); }
    else { lx /= l; lz /= l; }
    return [lx, lz];
  }
  rebuildHash() {
    const { head, next, men, cs, hc, hr } = this;
    head.fill(-1);
    if (next.length < men.length) this.next = new Int32Array(men.length * 2);
    const nx = this.next;
    for (let i = 0; i < men.length; i++) {
      const m = men[i];
      if (!m.alive || m.inside) continue;
      const c = clamp((m.z / cs) | 0, 0, hr - 1) * hc + clamp((m.x / cs) | 0, 0, hc - 1);
      nx[i] = head[c];
      head[c] = i;
    }
  }
  near(x, z, r, fn) {
    const { head, cs, hc, hr, men } = this, nx = this.next;
    const x0 = clamp(((x - r) / cs) | 0, 0, hc - 1), x1 = clamp(((x + r) / cs) | 0, 0, hc - 1);
    const z0 = clamp(((z - r) / cs) | 0, 0, hr - 1), z1 = clamp(((z + r) / cs) | 0, 0, hr - 1);
    const r2 = r * r;
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      for (let k = head[j * hc + i]; k >= 0; k = nx[k]) {
        const m = men[k], d = dist2(m.x, m.z, x, z);
        if (d <= r2 && fn(m, d)) return;
      }
    }
  }
  updateUnit(u, dt) {
    if (u.trail) this.syncTrail(u);
    if (u.slotDirty) this.reslot(u);
    u.heat = Math.max(0, u.heat - dt * 0.08);
    u.formT = Math.max(0, u.formT - dt);
    u.winded = Math.max(0, u.winded - dt);
    if (u.routing) { this.updateRout(u, dt); return; }
    if (u.garrison) { this.fireLogic(u, dt); return; }
    if (u.limberT > 0) {
      u.limberT -= dt;
      if (u.limberT <= 0 && u.form === 'deployed') { u.slotDirty = true; }
      u.curSpeed = 0;
      this.updateGuns(u, dt);
      return;
    }
    if (u.order === 'charge') this.updateCharge(u, dt);
    this.moveAnchor(u, dt);
    u.braced = (u.braceT || 0) > this.time;
    // Infantry can keep up the double for a short way only: after a quarter of a minute the files
    // begin to straggle, and after half a minute the men are blown and fall to a walk.
    if (u.cat === 'inf') {
      if (u.run && u.path) {
        u.runT = (u.runT || 0) + dt;
        if (u.runT > 15) u.dis = Math.min(0.6, u.dis + dt * 0.07);
        if (u.runT > 25) { u.run = false; u.winded = Math.max(u.winded, 10); u.runT = 0; }
      } else u.runT = Math.max(0, (u.runT || 0) - dt * 0.5);
    }
    u.stepPh = (u.stepPh || 0) + u.curSpeed * dt;
    if (u.cat === 'inf' && u.form === 'line' && !u.path && this.time >= (u.conT || 0)) { u.conT = this.time + 1.2; this.conform(u); }
    if (u.cat === 'inf' && (u.form === 'line' || u.form === 'column') && this.time >= (u.staffT || 0)) { u.staffT = this.time + 0.4; this.staff(u); }
    if (u.cat === 'art') this.updateGuns(u, dt);
    else this.fireLogic(u, dt);
  }
  baseSpeed(u) {
    // pace: the general's dressing of an advance (ai.js dress), 1 when not set.
    let s = u.T.speed * (FORM_SPEED[u.form] || 1) * (u.pace || 1);
    if (u.run && u.cat === 'inf') s *= 1.42;
    if (u.cat === 'cav' && u.run) s *= 1.5;
    if (u.winded > 0) s *= 0.55;
    if (u.order === 'charge') {
      if (u.cat === 'cav') s = u.chargeV || u.T.speed;
      else s = 4.3;
    }
    // Threading through friends (see crowding): down to half pace.
    return s * (1 - u.dis * 0.25) * (1 - 0.5 * (u.crowd || 0)) * ((u.yieldT || 0) > this.time ? 0.15 : 1);
  }
  // How fast a unit can turn. A line wheels, so its outer flank has to march right round:
  // the longer the line, the slower the wheel. Anything else turns about its middle.
  turnRate(u) {
    const base = FORM_TURN[u.form] || 1;
    if (u.form !== 'line' || u.cat === 'art') return base;
    return clamp((u.T.speed * 1.6) / (2 * Math.max(3, u.halfW)), 0.14, base);
  }
  // Turns a unit by dth. A line wheels on the flank it turns toward: that flank marks time while
  // the other marches round it, as a battalion does on the drill field.
  wheel(u, dth) {
    if (!dth) return;
    if (u.form === 'line' && u.cat !== 'art') {
      const sg = Math.sign(dth), hw = u.halfW * 0.92, nd = u.dir + dth;
      const px = u.x + sg * hw * Math.cos(u.dir), pz = u.z - sg * hw * Math.sin(u.dir);
      const nx = px - sg * hw * Math.cos(nd), nz = pz + sg * hw * Math.sin(nd);
      if (!this.map.solid(nx, nz)) { u.x = clamp(nx, 2, this.map.W - 2); u.z = clamp(nz, 2, this.map.H - 2); }
    }
    u.dir += dth;
    if (!u.path) u.trail = null;
  }
  // The point s paces back along a column's trail from its head, with the trail's heading
  // there. Past either end the trail runs on straight.
  trailAt(T, s) {
    let i = T.length - 1;
    if (s <= 0 || i < 1) {
      const a = T[Math.max(0, i - 1)], b = T[i], d = Math.atan2(b[0] - a[0], b[1] - a[1]) || 0;
      return [b[0] - Math.sin(d) * s, b[1] - Math.cos(d) * s, d];
    }
    for (; i > 0; i--) {
      const b = T[i], a = T[i - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l >= s || i === 1) {
        const d = Math.atan2(b[0] - a[0], b[1] - a[1]), k = l > 0.001 ? s / l : 0;
        if (l >= s) return [b[0] + (a[0] - b[0]) * k, b[1] + (a[1] - b[1]) * k, d];
        return [b[0] - Math.sin(d) * s, b[1] - Math.cos(d) * s, d];
      }
      s -= l;
    }
    return [T[0][0], T[0][1], 0];
  }
  // A big turn for a line: the line breaks, each man makes for the nearest place on the new
  // front by the shortest way (the slots are handed out again by where the men stand), and the
  // ranks re-form there. Much quicker than a wheel, at the price of a moment's disorder.
  bigTurn(u, d, th) { return u.form === 'line' && u.cat !== 'art' && Math.abs(d) > th; }
  changeFront(u, dir) {
    const d = Math.abs(angDiff(u.dir, dir));
    u.dir = dir;
    if (!u.path) u.endDir = null;
    u.slotDirty = true; u.trail = null;
    u.dis = Math.min(0.7, u.dis + d * 0.09);
    u.formT = Math.max(u.formT, 0.5 + d * 0.6);
  }
  // A shove or a jump moves the whole trail with the column's middle.
  syncTrail(u) {
    if (u.cx === undefined) { u.cx = u.x; u.cz = u.z; return; }
    const dx = u.x - u.cx, dz = u.z - u.cz;
    if (dx || dz) for (const p of u.trail) { p[0] += dx; p[1] += dz; }
    u.cx = u.x; u.cz = u.z;
  }
  // A column on the march. Its head steers and every rank behind walks where the head walked,
  // so the column bends round a corner instead of swinging about its middle. The unit's
  // position (the middle of the column) is a point on that trail.
  moveColumn(u, dt) {
    const front = u.colFront || 3;
    let fx = Math.sin(u.dir), fz = Math.cos(u.dir);
    if (!u.trail) { u.trail = [[u.x - fx * (front + 4), u.z - fz * (front + 4)], [u.x + fx * front, u.z + fz * front]]; u.cx = u.x; u.cz = u.z; }
    let T = u.trail, head = T[T.length - 1];
    const path = u.path, last = path.length - 1;
    // The head must stand on open ground. A column formed, or faced about, with a house close
    // behind it could have its head inside the house, where it can step in no direction, and
    // the battalion marked time against the wall for the rest of the battle. Then the column is
    // laid afresh from its middle toward its next mark, or failing that with its head on the
    // nearest open ground.
    const shut = (p) => { const o = this.map.ob[this.map.idx(p[0], p[1])]; return p[0] < 1 || p[1] < 1 || p[0] >= this.map.W - 1 || p[1] >= this.map.H - 1 || o === OB.BUILDING || o === OB.PARAPET; };
    if (shut(head)) {
      const q = path[Math.min(u.pi, last)], l = Math.hypot(q[0] - u.x, q[1] - u.z) || 1;
      let wx = (q[0] - u.x) / l, wz = (q[1] - u.z) / l, nh = [u.x + wx * front, u.z + wz * front];
      if (shut(nh)) { const p = this.openNear(u.x, u.z); if (p) { const pl = Math.hypot(p[0] - u.x, p[1] - u.z) || 1; wx = (p[0] - u.x) / pl; wz = (p[1] - u.z) / pl; nh = [p[0], p[1]]; } }
      if (!shut(nh)) { T = u.trail = [[nh[0] - wx * (front * 2 + 4), nh[1] - wz * (front * 2 + 4)], nh]; head = nh; u.dir = Math.atan2(wx, wz); fx = wx; fz = wz; }
    }
    // The route was planned from the middle: skip points the head has already passed.
    while (u.pi < last) {
      const q = path[u.pi];
      if ((q[0] - head[0]) * fx + (q[1] - head[1]) * fz < 0 && Math.hypot(q[0] - u.x, q[1] - u.z) < front + 3) u.pi++;
      else if (Math.hypot(q[0] - head[0], q[1] - head[1]) < 3 && this.router.clear(u.cat, head[0], head[1], path[u.pi + 1][0], path[u.pi + 1][1], 0)) u.pi++;
      else break;
    }
    let tx = path[u.pi][0], tz = path[u.pi][1];
    if (u.pi === last && u.order !== 'charge') {
      // The march ends with the middle of the column on the mark, so the head goes on past it.
      const pr = u.pi > 0 ? path[u.pi - 1] : [u.x, u.z];
      let lx = tx - pr[0], lz = tz - pr[1], l = Math.hypot(lx, lz);
      if (l < 0.5) { lx = fx; lz = fz; l = 1; }
      tx += (lx / l) * front; tz += (lz / l) * front;
    }
    const dx = tx - head[0], dz = tz - head[1], d = Math.hypot(dx, dz);
    // Done when the head reaches its mark, or when the middle of the column stands on the
    // final mark even if the ground past it, where the head was bound, is blocked.
    const home = u.pi === last && u.order !== 'charge' && Math.hypot(path[last][0] - u.x, path[last][1] - u.z) < 1.5;
    if (d < 1.2 || home) {
      u.pi = home ? last + 1 : u.pi + 1;
      if (u.pi > last) this.pathDone(u);
      return;
    }
    const want = Math.atan2(dx, dz);
    let diff = angDiff(u.dir, want);
    if (Math.abs(diff) > 2.4 && u.cat === 'inf') {
      // The last mark lies within the column's own length: it is there. Halting, its middle
      // stands near enough on the mark, and facing about would only put the mark behind the
      // new head as well.
      const q = path[u.pi];
      if (u.pi === last && u.order !== 'charge' && Math.hypot(q[0] - u.x, q[1] - u.z) < front + 3) { u.pi = last + 1; this.pathDone(u); return; }
    }
    if (Math.abs(diff) > 2.4 && u.cat === 'inf' && !(u.flipT > 0)) {
      // About turn: the tail becomes the head. Not twice in quick succession: a column that has
      // just faced about wheels round by its head instead.
      T.reverse();
      this.aboutFace(u, want);
      u.trail = T;
      head = T[T.length - 1];
      diff = 0;
    }
    const turn = FORM_TURN.column * dt;
    u.dir += clamp(diff, -turn, turn);
    fx = Math.sin(u.dir); fz = Math.cos(u.dir);
    let sp = this.baseSpeed(u) * this.map.speedAt(head[0], head[1], u.cat);
    if (u.order === 'charge' && u.cat === 'inf') {
      const gr = Math.max(0, this.slopeAhead(head[0], head[1], fx, fz));
      sp *= clamp(1 - gr * 1.3, 0.58, 1);
    }
    if (u.order === 'charge' && u.tgt && !u.tgt.gone && !u.tgt.routing) sp = Math.min(sp, this.closeIn(u, u.tgt));
    sp *= lerp(1, 0.6, smooth(0.25, 0.8, Math.abs(diff)));
    sp *= clamp(1.4 - u.lag * 0.07, 0.4, 1);
    if (u.pi === last && u.order !== 'charge') sp *= clamp(0.35 + d / 6, 0.35, 1);
    u.curSpeed = sp;
    const step = Math.min(d, sp * dt);
    const h = { x: head[0], z: head[1] };
    const mv = this.slide(h, fx, fz, step, true);
    const prev = T[T.length - 2];
    if (Math.hypot(h.x - prev[0], h.z - prev[1]) > 0.5) T.push([h.x, h.z]);
    else { T[T.length - 1] = [h.x, h.z]; }
    // Keep only as much trail as the column is long, and a little more.
    let len = 0;
    for (let i = T.length - 1; i > 0; i--) {
      len += Math.hypot(T[i][0] - T[i - 1][0], T[i][1] - T[i - 1][1]);
      if (len > front * 2 + 8) { T.splice(0, i - 1); break; }
    }
    const c = this.trailAt(T, front);
    u.x = c[0]; u.z = c[1]; u.cx = u.x; u.cz = u.z;
    u.stallT = mv < step * 0.3 && step > 0.01 ? (u.stallT || 0) + dt : Math.max(0, (u.stallT || 0) - dt);
    if (u.stallT > 1.2 && u.order !== 'charge') {
      u.stallT = 0;
      const end = path[last];
      u.path = this.replan(u, end, h.x, h.z); u.pi = 0;
    } else { this.progress(u, d); if (!u.stallT) u.stallN = 0; }
    this.barDis(u, dt);
  }
  // Crossing a hedge, a wall, a fence or a stockade disorders a unit by the share of its men who
  // are climbing it at the moment (u.onBar, counted as the men move). It used to go by whether
  // the unit's middle stood on the obstacle, which made filing through a gate, where nobody
  // climbs anything, as disordering as going over the hedge on the whole front. For a line going
  // straight over, the two come to the same.
  barDis(u, dt) {
    const sh = u.alive ? (u.onBar || 0) / u.alive : 0;
    if (sh > 0.03) u.dis = Math.min(0.7, u.dis + dt * 0.12 * Math.min(1, sh * 1.5));
    else u.dis = Math.max(0, u.dis - dt * 0.02);
  }
  // The march planned afresh for a unit pressed against something, to the same end. The plan is
  // made from the unit's middle, and its first turning point can be one the head of a column
  // cannot reach: hard behind a trunk, or round a corner the files are jammed against. Planned
  // again it is the same point, and the unit marked time against the obstacle for minutes. So
  // from the second stall on the same march, a first turning point within nine paces of the
  // head (hx, hz) is dropped and the next is made for; and from the fourth, the unit first steps
  // back seven paces clear of whatever it is against.
  replan(u, end, hx, hz) {
    u.stallN = (u.stallN || 0) + 1;
    let p = this.plan(u, [end]);
    if (u.stallN >= 2 && p && p.length > 1 && Math.hypot(p[0][0] - hx, p[0][1] - hz) < 9) p = p.slice(1);
    if (u.stallN >= 4 && p) {
      const bx = u.x - Math.sin(u.dir) * 7, bz = u.z - Math.cos(u.dir) * 7;
      if (!this.map.solid(bx, bz)) p = [[bx, bz]].concat(p);
      u.stallN = 0;
    }
    return p;
  }
  moveAnchor(u, dt) {
    if (!u.path) {
      u.curSpeed = 0; u.backStep = false;
      if (u.endDir !== null) {
        const d = angDiff(u.dir, u.endDir), t = this.turnRate(u) * dt;
        // A halted battalion does not begin a wheel for a few degrees: the men aim to either
        // side well enough, and wheeling sets every man walking. A wheel once begun is finished.
        if (!u.wheeling && Math.abs(d) < 0.25 && u.cat === 'inf') { u.endDir = null; return; }
        u.wheeling = true;
        if (Math.abs(d) > 2.4 && u.cat === 'inf') this.aboutFace(u, u.endDir);
        else if (this.bigTurn(u, d, 0.6)) this.changeFront(u, u.endDir);
        else if (Math.abs(d) < t) { this.wheel(u, d); u.endDir = null; } else this.wheel(u, Math.sign(d) * t);
        if (u.endDir === null) u.wheeling = false;
      } else u.wheeling = false;
      u.dis = Math.max(0, u.dis - dt * 0.05);
      return;
    }
    if (u.form === 'column' && u.cat !== 'art') { this.moveColumn(u, dt); return; }
    u.trail = null;
    // Steer for a point a little way ahead, so a hand-drawn wobble does not swing the line.
    const look = u.order === 'charge' ? 0 : u.cat === 'art' ? 3 : Math.min(7, 2.5 + u.halfW * 0.3);
    // Only cut a corner of the route when the short cut is itself clear of houses and trees.
    while (u.pi < u.path.length - 1 && Math.hypot(u.path[u.pi][0] - u.x, u.path[u.pi][1] - u.z) < look && this.router.clear(u.cat, u.x, u.z, u.path[u.pi + 1][0], u.path[u.pi + 1][1], 0)) u.pi++;
    const p = u.path[u.pi];
    const dx = p[0] - u.x, dz = p[1] - u.z, d = Math.hypot(dx, dz);
    if (d < 1.4) {
      u.pi++;
      if (u.pi >= u.path.length) this.pathDone(u);
      return;
    }
    const want = Math.atan2(dx, dz);
    let diff = angDiff(u.dir, want);
    // A line of foot keeps its front. Marching to a place that lies within a quarter turn of the
    // way it faces (or is to face when it gets there), it inclines: the battalion moves obliquely
    // with its front unchanged, as on the drill field, a little slower than straight ahead. A
    // short way to the rear it steps back with its face to the enemy. Only for a march well off
    // to a flank, or a long way back, does it turn its front to the road.
    const keep = u.endDir !== null ? u.endDir : u.dir, slant = Math.abs(angDiff(keep, want));
    const foot = u.form === 'line' && u.cat === 'inf' && u.order === 'move' && Math.abs(angDiff(u.dir, keep)) < 1.0;
    let left = d;
    if (foot) for (let i = u.pi + 1; i < u.path.length; i++) left += Math.hypot(u.path[i][0] - u.path[i - 1][0], u.path[i][1] - u.path[i - 1][1]);
    // A few paces to a flank are taken by the flank, the front still unchanged.
    const incline = foot && slant < 1.25, side = foot && !incline && slant <= 2.2 && left < 18, back = foot && slant > 2.2 && left < 26;
    u.backStep = back;
    let s = this.baseSpeed(u) * this.map.speedAt(u.x, u.z, u.cat);
    if (u.order === 'charge' && u.cat === 'inf') {
      const gr = Math.max(0, this.slopeAhead(u.x, u.z, dx / d, dz / d));
      s *= clamp(1 - gr * 1.3, 0.58, 1);
    }
    // A charge checks where the fronts meet, unless the enemy is running (see closeIn).
    if (u.order === 'charge' && u.tgt && !u.tgt.gone && !u.tgt.routing) s = Math.min(s, this.closeIn(u, u.tgt));
    if (incline || side || back) {
      const turn = this.turnRate(u) * dt;
      this.wheel(u, clamp(angDiff(u.dir, keep), -turn, turn));
      s *= back ? 0.5 : side ? 0.58 : lerp(1, 0.62, clamp(slant / 1.25, 0, 1));
      diff = 0;
    } else {
      if (Math.abs(diff) > 2.4 && u.cat === 'inf') { this.aboutFace(u, want); diff = 0; }
      else if (this.bigTurn(u, diff, 1.0)) { this.changeFront(u, want); diff = 0; }
      const turn = this.turnRate(u) * dt;
      this.wheel(u, clamp(diff, -turn, turn));
    }
    const ad = Math.abs(diff);
    s *= lerp(1, u.form === 'line' ? 0.3 : 0.6, smooth(0.25, 0.8, ad));
    s *= clamp(1.4 - u.lag * 0.07, 0.4, 1);
    // Ease into the last waypoint rather than stopping dead on it.
    if (u.pi === u.path.length - 1 && u.order !== 'charge') s *= clamp(0.35 + d / 6, 0.35, 1);
    u.curSpeed = s;
    const step = Math.min(d, s * dt);
    let mv = step;
    if (this.map.ob[this.map.idx(u.x, u.z)] === OB.BUILDING) { u.x += (dx / d) * step; u.z += (dz / d) * step; }
    else mv = this.slide(u, dx / d, dz / d, step, true);
    // Pressed against a house the plan did not foresee (shouldered aside by a neighbour, say):
    // after a moment, plan afresh from here to the end of the march.
    u.stallT = mv < step * 0.3 && step > 0.01 ? (u.stallT || 0) + dt : Math.max(0, (u.stallT || 0) - dt);
    if (u.stallT > 1.2 && u.order !== 'charge') {
      u.stallT = 0;
      const end = u.path[u.path.length - 1];
      u.path = this.replan(u, end, u.x, u.z); u.pi = 0;
    } else { this.progress(u, d); if (!u.stallT) u.stallN = 0; }
    this.barDis(u, dt);
  }
  // A march that is getting no nearer its next mark, however busily it moves (sliding back and
  // forth along a hedge, say), is stalled: it plans afresh from where it stands, and if that
  // stalls too, gives the mark up and makes for the next one, or ends the march near the last.
  progress(u, d) {
    if (u.order === 'charge') return;
    let p = u.prog;
    if (!p || p.pi !== u.pi || p.path !== u.path) p = u.prog = { pi: u.pi, path: u.path, best: d, t: this.time, n: p && p.path === u.path ? p.n : 0 };
    if (d < p.best - 0.5) { p.best = d; p.t = this.time; return; }
    if (this.time - p.t < 2.5) return;
    p.t = this.time; p.best = d;
    const last = u.path.length - 1;
    if (p.n++ < 1) { const end = u.path[last]; u.path = this.plan(u, [end]); u.pi = 0; u.prog = { pi: 0, path: u.path, best: 1e9, t: this.time, n: 1 }; return; }
    if (u.pi < last) { u.pi++; return; }
    if (d < 10) { u.pi = last + 1; this.pathDone(u); }
  }
  aboutFace(u, want) {
    const c = Math.cos(want - u.dir), s = Math.sin(want - u.dir);
    // Keeping world slots fixed means each man just turns round where he stands.
    for (const m of u.men) { const lx = m.lx, lz = m.lz; m.lx = lx * c - lz * s; m.lz = lx * s + lz * c; }
    u.dir = want;
    u.slotDirty = false;
    u.flipT = 6;
  }
  pathDone(u) {
    u.path = null; u.run = false;
    if (u.order === 'garrison') { this.enterHouse(u); return; }
    if (u.order === 'charge') return;
    u.order = 'idle';
    if (u.cat === 'art' && u.form === 'limbered') {
      u.form = 'deployed'; u.limberT = 3.6; u.slotDirty = true;
      if (u.endDir !== null) u.dir = u.endDir;
      u.bdir = u.dir;
      // Where limber and team stood, so they can be seen pulling away to the rear.
      for (const g of u.guns) if (g.hitched) { g.ukx = g.kx; g.ukz = g.kz; g.uhx = g.hx; g.uhz = g.hz; g.uhd = g.hdir; }
      u.endDir = null;
      this.fx.push({ t: 'order', u });
    }
    if (u.flipT) { u.flipT = 0; u.slotDirty = true; }
  }
  updateCharge(u, dt) {
    let t = u.tgt;
    u.chargeT += dt;
    if (u.cat === 'cav' && (!t || t.gone) && u.chargeT < 24) {
      // The enemy in front is gone. A regiment that will not answer the recall gallops on
      // after the nearest fugitives.
      const e = this.units.find((o) => o.side !== u.side && !o.gone && o.routing && o.cat !== 'art' && dist2(o.x, o.z, u.x, u.z) < 40 * 40);
      if (e && this.rand() > (u.T.control || 0.7)) { u.tgt = t = e; u.focus = e; u.scared = false; this.fx.push({ t: 'pursue', u }); }
    }
    if (!t || t.gone || (t.routing && u.cat === 'inf' && u.chargeT > 8)) { this.endCharge(u); return; }
    const d = Math.hypot(t.x - u.x, t.z - u.z);
    if (u.cat === 'cav' && t.cat === 'inf' && d < 40) t.braceT = this.time + 1.2;
    if (u.cat === 'cav') {
      // Walk, trot, canter, and the gallop only for the last stretch, as the trumpets sounded
      // it. A long gallop loosens the ranks and blows the horses. Charging uphill loses speed.
      const gr = Math.max(0, this.slopeAhead(u.x, u.z, Math.sin(u.dir), Math.cos(u.dir)));
      const upSpd = clamp(1 - gr * 1.4, 0.55, 1);
      const want = (d > 70 ? u.T.speed * 1.3 : d > 28 ? u.T.gallop * 0.72 : u.T.gallop) * upSpd;
      const v = u.chargeV || u.T.speed;
      u.chargeV = v + clamp(want - v, -6 * dt, 3.2 * dt);
      if (u.chargeV > u.T.gallop * 0.8) { u.galloped = (u.galloped || 0) + u.chargeV * dt; u.dis = Math.min(0.5, u.dis + dt * 0.02); }
    }
    // Charge round a house or a copse rather than into it; re-plan twice a second as the target moves.
    u.chargeRT = (u.chargeRT || 0) - dt;
    if (u.chargeRT <= 0) {
      u.chargeRT = 0.5;
      const direct = this.router.clear(u.cat, u.x, u.z, t.x, t.z, Math.min(u.halfW, 6) * 0.5);
      const r = direct ? null : this.router.route(u.cat, u.x, u.z, t.x, t.z);
      // No way to him for this arm (horse before an unbroken stockade, say): the charge is
      // called off where it stands, not ridden at the obstacle, and is not ordered again at
      // the same enemy until the ground changes or a quarter of a minute has passed.
      if (!direct && !(r && r.length)) {
        u.noCharge = { t: this.time, rev: this.router.rev, id: t.id };
        u.scared = false; u.order = 'idle'; u.tgt = null; u.focus = null; u.path = null; u.chargeV = 0;
        return;
      }
      u.path = direct ? [[t.x, t.z]] : r; u.pi = 0;
    }
    if (!u.path) { u.path = [[t.x, t.z]]; u.pi = 0; }
    u.path[u.path.length - 1] = [t.x, t.z];
    if (t.garrison && u.cat === 'inf' && d < Math.max(t.garrison.hw, t.garrison.hd) + 6) { this.storm(u, t); return; }
    if (t.garrison && u.cat === 'cav' && d < 30) { this.endCharge(u); return; }
    // Defenders behind their stockade are not shaken by a charge that has still to get over it:
    // the closing moment comes when the stormers are inside. Garrisons are settled by storm().
    const fi = this.map.fortIn, walled = fi && fi[this.map.idx(t.x, t.z)] && !fi[this.map.idx(u.x, u.z)];
    if (!t.garrison && this.gap(u, t) < 14 && !t.routing && !u.scared && !walled) {
      u.scared = true;
      const frontal = Math.abs(angDiff(t.dir, Math.atan2(u.x - t.x, u.z - t.z))) < 1.3;
      const up = this.uphillGrade(u, t), bar = this.barrierCover(t, u);
      if (t.cat === 'inf' && !this.squareFormed(t)) {
        // Horse coming on at a full gallop in good order is what breaks a line, not horse at a
        // trot. A steady line facing the charge, loaded and in order, takes it far better than
        // one caught in the flank, changing formation or already wavering.
        const steadyLine = frontal && t.form !== 'skirmish' && t.morale > 50 && t.formT <= 0 && t.dis < 0.3;
        const shock = (u.cat === 'cav' ? 34 * (0.4 + 0.6 * this.momentum(u)) * (steadyLine ? 0.55 : 1) : 14 * (steadyLine ? 0.7 : 1)) * (1 - up) * (1 - bar * 0.35);
        this.morale(t, shock * (frontal ? 1 : 1.6));
      }
      // Horse meets the same closing moment as a column (M7, M11): a steady line's volley at a few
      // paces, then nerve against nerve. Skirmishers never bounce a charge; a square is left to
      // impact(), where its facing side delivers a volley and the horses sheer off.
      if (t.cat === 'inf' && t.form !== 'skirmish' && !this.squareFormed(t) && !t.routing && this.closing(u, t, frontal, up, bar)) return;
    }
    if (u.chargeT > 28) this.endCharge(u);
  }
  // The last moments of a bayonet charge, which were decided by nerve far more often than by
  // the bayonet (du Picq). A steady line facing the charge, in order and loaded, gives it a
  // volley at a few paces from every loaded musket that bears. Then the column either comes on or
  // comes apart, as its nerve stands against the defenders' and the share of the front that fired.
  // Caught in the flank, unloaded, or by a line already shaken or in disorder, there is no volley
  // worth the name and the charge keeps its momentum. Returns whether the charge failed.
  closing(u, t, frontal, up = 0, bar = 0) {
    if (t.garrison || t.form === 'skirmish') return false;
    const steady = frontal && t.formT <= 0 && t.dis < 0.35 && t.morale > 35 && !t.melee;
    let share = 0;
    if (steady) {
      let eligible = 0, n = 0;
      const lost0 = u.lost;
      for (const m of t.men) {
        if (!m.alive || m.role || m.inside || m.noGun || (t.form !== 'line' && m.rank > 1)) continue;
        eligible++;
        if (m.reloadT > 1.5) continue;
        const a = this.pickTargetMan(u, m);
        if (!a) continue;
        this.musketFlash(m, t, m.dir);
        this.fireAt(t, u, a, Math.hypot(a.x - m.x, a.z - m.z), m);
        m.flT = 0.34; m.aimT = 0;
        m.reloadT = t.T.reload * (0.85 + this.rand() * 0.34) * (1 + t.dis * 0.4);
        n++;
      }
      share = eligible ? n / eligible : 0;
      if (n > 2) this.fx.push({ t: 'volley', u: t, n });
      if (n > 0) this.morale(u, ((u.cat === 'cav' ? 12 : 6) + 4 * bar) * share + (40 * (u.lost - lost0)) / Math.max(1, u.alive));
    }
    if (u.routing || u.gone) return true;
    // Horses will not close on a steady hedge of bayonets as readily as men will: they swerve or
    // check at the last stride, so against a steady line horse comes on a little less often.
    const volleyPen = steady ? (u.cat === 'cav' ? 0.38 : 0.15) * share : 0;
    const emptyBonus = steady && share < 0.25 ? 0.15 * (1 - share / 0.25) : 0;
    const barPen = bar * (u.cat === 'cav' ? 0.3 : 0.22);
    const p = clamp(0.5 + (u.morale - t.morale) / 40 - volleyPen + emptyBonus - up * 0.6 - barPen + (frontal ? 0 : 0.3), 0.1, 0.92);
    if (this.rand() < p) return false;
    // The charge falters: the column halts short, in disorder, and falls back to re-form.
    this.endCharge(u);
    u.dis = Math.max(u.dis, 0.6);
    this.morale(u, 6);
    this.fx.push({ t: 'recoil', u });
    const dx = u.x - t.x, dz = u.z - t.z, l = Math.hypot(dx, dz) || 1;
    this.orderMove(u, [[u.x + (dx / l) * 18, u.z + (dz / l) * 18]], { face: Math.atan2(t.x - u.x, t.z - u.z) });
    return true;
  }
  // Infantry rushing a house the enemy holds: a short, bloody fight at the doors and windows.
  // The defenders have every advantage, so it takes numbers and nerve to carry the place.
  storm(u, t) {
    const b = t.garrison;
    const att = u.alive * u.T.melee * (0.5 + u.morale / 100) * (0.75 + this.rand() * 0.5);
    const def = t.alive * t.T.melee * (0.5 + t.morale / 100) * 1.9;
    const lossA = Math.round(Math.min(u.alive - 1, t.alive * (0.2 + this.rand() * 0.15)));
    const lossD = Math.round(Math.min(t.alive, u.alive * (0.08 + this.rand() * 0.08)));
    const cull = (v, k, by) => {
      const live = v.men.filter((m) => m.alive);
      for (let i = 0; i < k && live.length; i++) this.kill(live.splice((this.rand() * live.length) | 0, 1)[0], by);
    };
    for (let i = 0; i < 4; i++) {
      const a = this.rand() * TAU, r = Math.max(b.hw, b.hd) + 1;
      this.fx.push({ t: 'clash', x: b.x + Math.sin(a) * r, y: this.map.height(b.x, b.z) + 1.6, z: b.z + Math.cos(a) * r });
      this.fx.push({ t: 'musket', x: b.x + Math.sin(a) * r, y: this.map.height(b.x, b.z) + 1.6, z: b.z + Math.cos(a) * r, dir: a + Math.PI, side: t.side });
    }
    cull(u, lossA, t);
    cull(t, lossD, u);
    u.scared = false; u.tgt = null; u.focus = null; u.path = null;
    if (u.gone || u.routing) return;
    if (att > def && !t.gone && !t.routing) this.startRout(t);
    if (!b.garrison) {
      u.order = 'garrison'; u.house = b;
      this.enterHouse(u);
    } else {
      this.morale(u, 18);
      u.order = 'idle';
      if (!u.routing) this.orderMove(u, [[u.x + (u.x - b.x) * 0.6, u.z + (u.z - b.z) * 0.6]], { face: Math.atan2(b.x - u.x, b.z - u.z) });
    }
  }
  // A charging regiment's weight at the moment it hits: speed squared, and order.
  momentum(u) {
    const v = (u.chargeV || u.curSpeed) / (u.T.gallop || 10);
    return clamp(v * v, 0, 1) * (1 - u.dis * 0.6);
  }
  // How fast a charging body may still come on without running into the body it charges. The
  // fronts meet and the charge checks there, the last strides taken at a pace that can be pulled
  // up in the room left. The room is measured between the two bodies' outlines (as boxes) along
  // the line between their middles, so a charge at the end of a line stops at its end.
  closeIn(u, t) {
    const ex = t.x - u.x, ez = t.z - u.z, d = Math.hypot(ex, ez) || 1, nx = ex / d, nz = ez / d;
    // A charge rides or presses on into foot that is not a steady front to it (see room): caught
    // in the flank, forming or shaken, the line is rolled up, not stopped at.
    if (t.cat === 'inf' && !this.squareFormed(t) && !(t.formT <= 0 && t.dis < 0.35 && t.morale > 35 && nx * Math.sin(t.dir) + nz * Math.cos(t.dir) < -0.4)) return 1e9;
    const room = d - this.extent(u, nx, nz) - this.extent(t, nx, nz) - (u.cat === 'cav' ? 1.2 : 0.4);
    return Math.sqrt(2 * (u.cat === 'cav' ? 9 : 6) * Math.max(0, room));
  }
  // Half the depth of a body, from its middle to the front of its front rank.
  depthOf(q) {
    if (q.garrison) return Math.max(q.garrison.hw, q.garrison.hd);
    if (q.form === 'square') return q.halfW;
    if (q.cat === 'cav') return (q.colFront || 0) + 1.4;
    if (q.cat === 'art') return 3;
    if (q.form === 'skirmish') return 2;
    if (q.form === 'column') return (q.colFront || 0) + 0.5;
    return ((q.side === 0 ? 3 : 2) - 1) * 0.95 + 0.5;
  }
  // Half the extent of a unit's oriented footprint along unit vector (nx, nz).
  extent(q, nx, nz) {
    if (q.garrison) {
      const b = q.garrison, fx = Math.sin(b.yaw || 0), fz = Math.cos(b.yaw || 0);
      return Math.abs(nx * fx + nz * fz) * b.hd + Math.abs(nx * fz - nz * fx) * b.hw;
    }
    const fx = Math.sin(q.dir), fz = Math.cos(q.dir);
    return Math.abs(nx * fx + nz * fz) * this.depthOf(q) + Math.abs(nx * fz - nz * fx) * q.halfW;
  }
  // Upward slope from a toward b (positive when attacking uphill, 0 on flat or downhill).
  uphillGrade(a, b) {
    const d = Math.max(6, Math.hypot(b.x - a.x, b.z - a.z));
    return clamp((this.map.height(b.x, b.z) - this.map.height(a.x, a.z)) / d, 0, 0.4);
  }
  // Upward slope four paces ahead along (fx, fz).
  slopeAhead(x, z, fx, fz) {
    return (this.map.height(x + fx * 4, z + fz * 4) - this.map.height(x, z)) / 4;
  }
  // Barrier strength (0..1) standing just in front of defender t toward attacker u:
  // wall/palisade 1.0, hedge 0.65, fence 0.25, averaged across t's front.
  barrierCover(t, u) {
    if (t.garrison || t.form === 'skirmish') return 0;
    const map = this.map, dx = u.x - t.x, dz = u.z - t.z, l = Math.hypot(dx, dz);
    if (l < 0.5) return 0;
    const ux = dx / l, uz = dz / l, c = Math.cos(t.dir), s = Math.sin(t.dir);
    const hw = Math.min(t.halfW * 0.8, 12), dep = this.depthOf(t);
    const fx = Math.sin(t.dir), fz = Math.cos(t.dir);
    const fwd = Math.max(0, ux * fx + uz * fz) * dep * 0.5;
    const reach = Math.min(l, dep + 5.5);
    let tot = 0;
    for (let i = -2; i <= 2; i++) {
      const lx = (i / 2) * hw;
      const bx = t.x + lx * c + fwd * fx, bz = t.z - lx * s + fwd * fz;
      let best = 0;
      for (let k = 0.5; k <= reach; k += 0.6) {
        const px = bx + ux * k, pz = bz + uz * k;
        if (px < 1 || pz < 1 || px >= map.W - 1 || pz >= map.H - 1) break;
        const o = map.ob[map.idx(px, pz)];
        const v = o === OB.WALL || o === OB.PALISADE ? 1 : o === OB.HEDGE ? 0.65 : o === OB.FENCE ? 0.25 : 0;
        if (v > best) best = v;
      }
      tot += best;
    }
    return tot / 5;
  }
  // The pace a man (or a horse) keeps toward (tx, tz) with enemies in his way. He checks in the
  // last strides before a steady front: a formed square, or foot facing him in order. Horse
  // that comes on foot in disorder, still forming, shaken, or from a flank or the rear, keeps
  // its pace and rides in, shouldering the men aside, a little slower for each it meets. Men
  // running away are not in the way, and are ridden among.
  room(m, u, tx, tz, spd) {
    const dx = tx - m.x, dz = tz - m.z, l = Math.hypot(dx, dz);
    if (l < 0.01) return spd;
    const ux = dx / l, uz = dz / l, cav = u.cat === 'cav', map = this.map;
    const firm = (q) => q.cat === 'cav' || this.squareFormed(q) || (q.formT <= 0 && q.dis < 0.35 && q.morale > 35 && ux * Math.sin(q.dir) + uz * Math.cos(q.dir) < -0.4);
    let gap = 1e9, shoved = 0;
    this.near(m.x, m.z, cav ? 6 : 3, (o) => {
      if (o.u.side === u.side || o.u.routing || o.inside) return false;
      const ax = o.x - m.x, az = o.z - m.z, al = ax * ux + az * uz, sx = ax * uz - az * ux, lat = Math.abs(sx);
      if (al <= 0 || lat > (cav ? 1.0 : 0.55)) return false;
      if (cav && !firm(o.u)) {
        if (al < 2.2) {
          // Knocked aside, to whichever hand he stands.
          const sg = sx >= 0 ? 1 : -1, k = Math.min(0.2, 1.05 - lat), x = o.x + uz * sg * k, z = o.z - ux * sg * k;
          if (!map.solid(x, z)) { o.x = x; o.z = z; }
          shoved++;
        }
        return false;
      }
      const ocav = o.u.cat === 'cav', need = cav ? (ocav ? 2.8 : 1.7) : ocav ? 1.7 : 0.75;
      gap = Math.min(gap, al - need);
      return false;
    });
    if (shoved) spd *= Math.max(0.55, 1 - 0.06 * shoved);
    return gap > 1e8 ? spd : Math.min(spd, Math.sqrt(2 * (cav ? 9 : 6) * Math.max(0, gap)));
  }
  // A man fighting gives his own neighbours room: two men of one unit never stand in one place,
  // however many go for the same enemy.
  elbow(m, u) {
    const r = u.cat === 'cav' ? 1.1 : 0.5;
    let px = 0, pz = 0;
    this.near(m.x, m.z, r, (o, d2) => {
      if (o !== m && o.u === u && d2 > 1e-6) { const d = Math.sqrt(d2), k = ((r - d) / d) * 0.5; px += (m.x - o.x) * k; pz += (m.z - o.z) * k; }
      return false;
    });
    if (px || pz) { const x = m.x + px, z = m.z + pz; if (!this.map.solid(x, z)) { m.x = x; m.z = z; } }
  }
  // Horses refuse a square: the charge splits and flows past its faces, under fire all the way,
  // and rides back to rally.
  sheer(a, t) {
    a.scared = false; a.order = 'idle'; a.tgt = null; a.focus = null; a.path = null; a.chargeV = 0;
    a.winded = 24 + (a.galloped || 0) * 0.12; a.galloped = 0;
    a.sheerT = this.time + 7;
    for (const m of a.men) m.foe = null;
    const cd = Math.atan2(t.x - a.x, t.z - a.z), rx = Math.cos(cd), rz = -Math.sin(cd);
    const sg = (a.x - t.x) * rx + (a.z - t.z) * rz >= 0 ? 1 : -1, r = t.halfW + 9;
    const p1 = [t.x + rx * sg * r, t.z + rz * sg * r];
    const back = a.side === 0 ? -1 : 1;
    const p2 = [p1[0] + rx * sg * 6, clamp(p1[1] + back * 40, 6, this.map.H - 6)];
    this.orderMove(a, [p1, p2], { face: a.side === 0 ? 0 : Math.PI, run: true });
  }
  endCharge(u) {
    u.scared = false;
    u.order = 'idle'; u.tgt = null; u.focus = null;
    u.path = null;
    if (u.cat === 'cav') {
      u.winded = 14 + (u.galloped || 0) * 0.12;
      u.galloped = 0; u.chargeV = 0;
      const back = u.side === 0 ? -1 : 1;
      this.orderMove(u, [[u.x + (this.rand() - 0.5) * 16, clamp(u.z + back * 46, 6, this.map.H - 6)]], { face: u.side === 0 ? 0 : Math.PI });
    }
  }
  // A routing unit. The men run from the enemy and for their own rear, each his own way. Once
  // the panic has run its course, with nobody on their heels, they rally on the colours, and
  // sooner if a formed battalion of their own stands near to shelter behind.
  updateRout(u, dt) {
    u.routT += dt;
    let sx = 0, sz = 0, n = 0;
    for (const m of u.men) if (m.alive) { sx += m.x; sz += m.z; n++; }
    if (!n) { this.removeUnit(u); return; }
    u.x = sx / n; u.z = sz / n;
    const chased = this.enemyWithin(u, 30);
    // The threat they run from, and a friendly battalion behind them to run to.
    if ((u.lookT = (u.lookT || 0) - dt) <= 0) {
      u.lookT = 1;
      const e = this.nearestEnemy(u);
      u.threat = e && dist2(e.x, e.z, u.x, u.z) < 70 * 70 ? [e.x, e.z] : null;
      const back = u.side === 0 ? -1 : 1;
      let best = null, bd = 1e9;
      for (const o of this.units) {
        if (o.side !== u.side || o.gone || o.routing || o === u || o.cat !== 'inf' || o.form === 'skirmish') continue;
        const ahead = (o.z - u.z) * back, d = Math.hypot(o.x - u.x, o.z - u.z);
        if (ahead > 4 && d < 70 && d < bd) { bd = d; best = o; }
      }
      u.shelter = best ? [best.x, best.z + back * 14] : null;
    }
    const nearShelter = (u.shelter && dist2(u.shelter[0], u.shelter[1], u.x, u.z) < 24 * 24) ||
      this.units.some((o) => o !== u && o.side === u.side && !o.gone && !o.routing && o.cat === 'inf' && o.form !== 'skirmish' && o.morale >= 45 && dist2(o.x, o.z, u.x, u.z) < 35 * 35);
    const regain = chased ? 0 : nearShelter ? 1.45 : 0.85;
    u.morale = Math.min(u.maxMorale, u.morale + dt * regain);
    if (u.routT > (nearShelter ? 18 : 26) && u.morale > 30 && u.rallies < 1 && u.cat !== 'art' && n >= u.n0 * 0.3 && !this.enemyWithin(u, 42)) {
      // Rally on the colours: the ranks re-form where the colour-bearer stands.
      const flag = u.men.find((m) => m.alive && m.role === 3) || u.men.find((m) => m.alive && m.role === 1);
      if (flag) { u.x = flag.x; u.z = flag.z; }
      u.routing = false; u.routT = 0; u.rallies++;
      u.maxMorale *= 0.85;
      u.form = u.cat === 'inf' ? (u.T.form === 'skirmish' ? 'skirmish' : u.T.forms.includes('column') ? 'column' : u.form) : u.form;
      u.dis = 0.4; u.order = 'idle'; u.path = null; u.slotDirty = true; u.trail = null;
      u.dir = u.side === 0 ? 0 : Math.PI;
      // Most men who threw away their muskets stay unarmed; only a few pick up spare arms.
      for (const m of u.men) { m.flee = null; if (m.noGun && this.rand() < 0.25) m.noGun = false; }
      this.fx.push({ t: 'rally', u });
    }
  }
  enemyWithin(u, r) {
    for (const e of this.units) if (e.side !== u.side && !e.gone && !e.routing && dist2(e.x, e.z, u.x, u.z) < r * r) return e;
    return null;
  }
  removeUnit(u) {
    u.gone = true;
    u.path = null;
    if (u.garrison) { u.garrison.garrison = null; u.garrison = null; }
    for (const g of u.guns) this.wrecks.push({ side: u.side, x: g.x, z: g.z, dir: g.dir, frame: !!u.T.rocket });
    u.guns.length = 0;
  }
  // Men ---------------------------------------------------------------------
  updateMen(u, dt) {
    const map = this.map;
    const cat = u.cat, stride = cat === 'cav' ? 2.7 : 1.0;
    const run = u.routing;
    const fleeZ = u.side === 0 ? -8 : map.H + 8;
    let lag = 0, n = 0, barN = 0;
    if (u.cat === 'art') this.moveGuns(u, dt);
    const baseMan = Math.max(u.curSpeed, cat === 'cav' ? 4 : 2.2);
    // Skirmishers at a halt each look for something to shelter behind, facing the enemy.
    const loose = u.form === 'skirmish' && !u.path && !run && !u.melee;
    // A formed line halted among trees: each man may step a pace to put a trunk before him.
    const wooded = !loose && cat === 'inf' && u.form === 'line' && !u.path && !run && !u.melee && u.formT <= 0 && !u.wheeling && this.amongTrees(u);
    // (With no enemy in the field, the trunk is put toward the front the line faces.)
    const foeU = loose || wooded ? (u.tgt && !u.tgt.gone ? u.tgt : this.nearestEnemy(u)) || (wooded ? { x: u.x + Math.sin(u.dir) * 80, z: u.z + Math.cos(u.dir) * 80 } : null) : null;
    if (loose && foeU && SKIRM_BAND) this.coverBand(u, foeU, dt);
    else if (u.cbT !== undefined) { u.cbT = undefined; for (const m of u.men) m.cvBand = false; }
    for (const m of u.men) {
      if (m.alive && !m.inside) {
        if (!foeU || m.role) { m.cvx = 0; m.cvz = 0; m.kneel = false; }
        // (A skirmisher given a place in cover by coverBand keeps it.)
        else if (!(loose && m.cvBand) && (m.cvT = (m.cvT || 0) - dt) <= 0) {
          m.cvT = (wooded ? 3 : 1.6) + (m.i % 7) * 0.1;
          const p = this.slotWorld(m, u);
          let bv = this.pointCover(p[0], p[1], foeU.x, foeU.z, true), bx = 0, bz = 0;
          // Skirmishers range a few paces for cover. Men in the ranks only step to a trunk that
          // is right beside them, and keep it once they have it.
          for (const r of (wooded ? [1.2] : [1.4, 2.8])) for (let a = 0; a < 8; a++) {
            const ox = Math.sin((a / 8) * TAU) * r, oz = Math.cos((a / 8) * TAU) * r;
            if (map.solid(p[0] + ox, p[1] + oz)) continue;
            const v = this.pointCover(p[0] + ox, p[1] + oz, foeU.x, foeU.z, true) + r * 0.02;
            if (v < bv - (wooded ? 0.15 : 0.04)) { bv = v; bx = ox; bz = oz; }
          }
          if (!wooded || !(m.cvx || m.cvz) || bx || bz) { m.cvx = bx; m.cvz = bz; }
          m.kneel = !wooded && (bv < 0.9 || hash2(m.i, u.id, 5) < 0.45);
        }
      }
    }
    for (const m of u.men) {
      if (!m.alive) {
        if (m.fallT < 1) {
          m.fallT += dt * 1.8;
          if (m.fallT >= 1) this.bodies.push({ kind: u.kind, cat, x: m.x, y: m.y, z: m.z, dir: m.dir, v: m.i % 3, coat: m.coat, co: companyOf(m, u), t: this.time });
        }
        continue;
      }
      if (m.inside) {
        if (m.reloadT > 0) m.reloadT -= dt;
        if (m.aimT > 0) { m.aimT -= dt; if (m.aimT <= 0) this.discharge(m, u); }
        continue;
      }
      m.flT = Math.max(0, m.flT - dt);
      m.slashT = Math.max(0, m.slashT - dt);
      if (m.reloadT > 0) m.reloadT -= dt;
      let tx, tz, spd;
      const foe = m.foe;
      if (run) {
        if (m.surT > 0) {
          // Caught: he stands with his hands up and is led away.
          m.surT -= dt; m.act = 7;
          if (m.surT <= 0) { m.alive = false; m.left = true; m.fallT = 1; u.slotDirty = true; u.lost++; }
          continue;
        }
        if (!m.flee || (m.fleeT -= dt) <= 0) {
          m.fleeT = 0.9 + (m.i % 5) * 0.15;
          // Away from the enemy and toward home or a friendly battalion, each man bearing off
          // his own way, so the rout spreads out as it goes.
          let vx = 0, vz = u.side === 0 ? -1 : 1;
          if (u.shelter) { const l = Math.hypot(u.shelter[0] - m.x, u.shelter[1] - m.z) || 1; vx = (u.shelter[0] - m.x) / l; vz = (u.shelter[1] - m.z) / l; }
          if (u.threat) {
            const ax = m.x - u.threat[0], az = m.z - u.threat[1], l = Math.hypot(ax, az) || 1, k = clamp(1.6 - l / 40, 0.2, 1.4);
            vx += (ax / l) * k; vz += (az / l) * k;
          }
          const j = (hash2(m.i, u.id, 31) - 0.5) * 1.1;
          vx += -vz * j; vz += vx * j;
          const l = Math.hypot(vx, vz) || 1;
          m.flee = [vx / l, vz / l];
        }
        tx = m.x + m.flee[0] * 5; tz = m.z + m.flee[1] * 5;
        // A sprint at first, then legs and wind give out. Men without muskets run faster.
        spd = (cat === 'cav' ? 9 : 4.2) * (0.78 + hash2(m.i, 3, u.id) * 0.32) * (u.routT < 8 ? 1 : 0.72) * (m.noGun ? 1.1 : 1);
        if (m.z < 1 || m.z > map.H - 1 || m.x < 1 || m.x > map.W - 1) { m.alive = false; m.left = true; m.fallT = 1; u.slotDirty = true; continue; }
        // Ridden down or overtaken by the enemy: some throw up their hands.
        if (cat === 'inf' && !m.role && (m.chk2 = (m.chk2 || 0) - dt) <= 0) {
          m.chk2 = 0.5;
          let caught = false;
          this.near(m.x, m.z, 3.2, (o) => { if (o.u.side !== u.side && !o.u.routing) caught = true; return caught; });
          if (caught && this.rand() < 0.35) { m.surT = 3.5; m.act = 7; continue; }
        }
      } else if (foe && foe.alive && !(cat === 'inf' && u.form === 'square')) {
        // (A square fights from its faces: its men keep their places and strike from there.)
        const d = Math.hypot(foe.x - m.x, foe.z - m.z), fc = foe.u.cat === 'cav';
        const k = d > 0.01 ? Math.max(0, d - (cat === 'cav' ? (fc ? 2.8 : 2.1) : fc ? 1.7 : 1.1)) / d : 0;
        tx = m.x + (foe.x - m.x) * k; tz = m.z + (foe.z - m.z) * k;
        spd = cat === 'cav' ? Math.max(u.curSpeed, 3) : 3;
      } else {
        const p = this.slotWorld(m, u);
        tx = p[0]; tz = p[1];
        // Troops that come to a bridge on the march close in to pass it, and open out beyond.
        if (u.path && map.bridges.length) { const q = map.defile(tx, tz); if (q) { tx = q[0]; tz = q[1]; } }
        // And at a gate its column is led through.
        if (u.path && u.gates) { const q = map.defileGate(u.gates, tx, tz); if (q) { tx = q[0]; tz = q[1]; } }
        if (map.solid(tx, tz)) {
          // His place in the ranks falls inside a house or a trunk: close in toward the colours.
          const q = this.openToward(tx, tz, u.x, u.z);
          tx = q[0]; tz = q[1];
        } else if ((m.cvx || m.cvz) && (u.form === 'skirmish' || wooded) && !u.path) {
          // A skirmisher shifts a pace or two to put a hedge, wall or tree between him and the
          // enemy, and so does a man of a line halted among trees.
          if (!map.solid(tx + m.cvx, tz + m.cvz)) { tx += m.cvx; tz += m.cvz; }
        }
        // A man bound for a station on the wall goes round by the inside of it.
        if (m.walk && u.form === 'wall') {
          while (m.walk.length && Math.hypot(m.walk[0][0] - m.x, m.walk[0][1] - m.z) < 1.2) m.walk.shift();
          if (m.walk.length) { tx = m.walk[0][0]; tz = m.walk[0][1]; } else m.walk = null;
        }
        const d = Math.hypot(tx - m.x, tz - m.z);
        lag += d; n++;
        const cap = baseMan * 1.3 + (d > 2 ? 1.8 : 0) + (d > 5 ? (cat === 'cav' ? 4 : 1.6) : 0);
        spd = Math.min(cap, u.curSpeed + 0.5 + d * 1.8);
        // A horse catching up its place goes no faster than a little over the gallop.
        if (cat === 'cav') spd = Math.min(spd, (u.T.gallop || 10) * 1.1);
        // A battalion at the halt changes its formation at the quick step, not at a run.
        if (cat === 'inf' && u.formT > 0 && !u.path && u.form !== 'skirmish') spd = Math.min(spd, 3.2);
        // The last hand's breadth to his mark a man shuffles, he does not march it.
        if (u.curSpeed < 0.05 && d < 0.4) spd = Math.min(spd, 0.26);
      }
      if (map.solid(m.x, m.z)) {
        // Never left standing inside a wall of a house.
        const q = this.openNear(m.x, m.z);
        if (q) { m.x = q[0]; m.z = q[1]; }
      }
      // A man whose way to his place is blocked by a house or a stand of trees works out a way round.
      const goalX = tx, goalZ = tz;
      if (!foe) {
        m.chk = (m.chk || (m.i % 10) * 0.08) - dt;
        if (m.chk <= 0) {
          m.chk = 0.8;
          const dNow = Math.hypot(goalX - m.x, goalZ - m.z);
          if (m.wp && !m.wpX && this.router.sight([m.x, m.z], [goalX, goalZ])) m.wp = null;
          else if (!m.wp && dNow > 2 && m.lastD !== undefined && dNow > m.lastD - 0.3 && this.detours < 4 && !this.router.sight([m.x, m.z], [goalX, goalZ])) {
            this.detours++;
            this.detour(m, goalX, goalZ, cat);
          }
          // A man about to climb a hedge looks a few paces along it for an easier place. (A man
          // marching in his place in the ranks is never far from it, since it moves as he does:
          // he looks along the line of march, to where his place will be five paces on.)
          if (!m.wp && cat !== 'art' && (dNow > 3 || (u.path && u.curSpeed > 0.5))) {
            let gx = goalX, gz = goalZ, gl = dNow;
            if (dNow <= 3) { gx += Math.sin(u.dir) * 5; gz += Math.cos(u.dir) * 5; gl = Math.hypot(gx - m.x, gz - m.z); }
            const c = gl > 2 ? this.crossing(m, gx, gz, cat, gl) : null;
            if (c) {
              m.wp = c; m.wpi = 0; m.wpT = 8; m.wpX = true;
              const cl = Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) || 1;
              m.xd = { x: (c[0][0] + c[1][0]) / 2, z: (c[0][1] + c[1][1]) / 2, ux: (c[1][0] - c[0][0]) / cl, uz: (c[1][1] - c[0][1]) / cl, t: this.time };
            }
          }
          m.lastD = dNow;
        }
        if (m.wp) {
          let w = m.wp[m.wpi];
          if (w && Math.hypot(w[0] - m.x, w[1] - m.z) < 0.8) { m.wpi++; w = m.wp[m.wpi]; }
          m.wpT -= dt;
          if (!w || m.wpT <= 0) m.wp = null;
          else { tx = w[0]; tz = w[1]; spd = Math.max(spd, run ? spd : cat === 'cav' ? 4 : 2.4); }
        }
        // A man through by a gap ahead of his place waits just beyond the hedge, level with his
        // place, until the ranks come up to it, and does not climb back over to rejoin them.
        if (!m.wp && m.xd) {
          const X = m.xd, sl = (tx - X.x) * X.ux + (tz - X.z) * X.uz;
          if (this.time > X.t + 15 || sl > 1.2 || !u.path) m.xd = null;
          else { tx += X.ux * (1.6 - sl); tz += X.uz * (1.6 - sl); }
        }
      } else m.wp = null;
      // Nobody walks or rides into the enemy's ranks (see room).
      if (!run && (cat === 'cav' || foe || u.order === 'charge')) spd = this.room(m, u, tx, tz, spd);
      let dx = tx - m.x, dz = tz - m.z;
      const dd = Math.hypot(dx, dz);
      let moved = 0;
      const startX = m.x, startZ = m.z;
      m.dressStep = 0;
      if (m.aimT > 0) {
        m.aimT -= dt;
        if (m.aimT <= 0) this.discharge(m, u);
      } else if (dd > (u.curSpeed > 0.05 || run ? 0.015 : 0.14)) {
        dx /= dd; dz /= dd;
        const step = Math.min(dd, spd * map.speedAt(m.x, m.z, cat) * dt);
        // A stockade is climbed only by a man whose business is on the other side of it. To one
        // going from a place inside to another place inside (or outside to outside) it is a wall.
        const here = map.fortIn ? map.idx(m.x, m.z) : 0;
        const pal = !!map.fortIn && !run && map.ob[here] !== OB.PALISADE && map.fortIn[here] === map.fortIn[map.idx(goalX, goalZ)];
        moved = this.slide(m, dx, dz, step, false, pal);
        if (moved === 0 && dd > 0.6) m.stuck += dt; else m.stuck = Math.max(0, m.stuck - dt);
        if (m.stuck > 3 && !run && !foe) {
          // Wedged against a house corner: step clear rather than push at it all battle.
          const p = this.slotWorld(m, u);
          const jx = lerp(m.x, p[0], 0.08), jz = lerp(m.z, p[1], 0.08);
          if (!map.solid(jx, jz) && map.ob[map.idx(jx, jz)] !== OB.PALISADE) { m.x = jx; m.z = jz; }
          m.stuck = 2.6;
        }
        if (moved > 0) {
          m.ph += moved / stride;
          // Dressing the ranks at the halt, a man side-steps or steps back into his place with his
          // face to the front, as drilled, rather than turning about to walk there.
          // So does a man stepping to his place in a new formation, his face already to its front.
          const dress = !run && !foe && cat === 'inf' && !m.wp && u.form !== 'skirmish' && ((dd < 2.6 && u.curSpeed < 0.3) || (u.backStep && u.path && dd < 4) || (u.formT > 0 && !u.path && dd < FORM_FACE));
          const want = dress ? u.dir + m.ldir : Math.atan2(dx, dz);
          m.dir += clamp(angDiff(m.dir, want), -7 * dt, 7 * dt);
          if (dress && !m.role) {
            const mx = m.x - startX, mz = m.z - startZ;
            const right = mx * Math.cos(m.dir) - mz * Math.sin(m.dir);
            const forward = mx * Math.sin(m.dir) + mz * Math.cos(m.dir);
            if (Math.abs(right) > Math.abs(forward)) m.dressStep = Math.sign(right);
            else if (forward < 0) m.dressStep = 2;
          }
          this.wearAt(m, moved, cat);
          const ci = map.idx(m.x, m.z), ob = map.ob[ci];
          if (ob === OB.HEDGE || ob === OB.FENCE) this.trample(ci, moved * (cat === 'cav' ? 3 : 1));
          if (ob && (ob <= OB.FENCE || ob === OB.PALISADE)) barN++;
        }
      }
      if (foe && !run) this.elbow(m, u);
      const face = moved === 0 || dd < 0.5;
      if (face && m.aimT <= 0 && !foe) {
        const want = u.form === 'wall' && m.wdir !== undefined ? m.wdir : u.routing ? m.dir : (u.tgt && !u.path && u.cat !== 'art' && u.form !== 'square' ? this.facingTo(m, u) : (m.gun >= 0 ? u.guns[m.gun].dir + (u.form === 'deployed' && m.act === 0 ? m.turn || 0 : 0) : u.dir) + m.ldir);
        m.dir += clamp(angDiff(m.dir, want), -5 * dt, 5 * dt);
      }
      const h = map.height(m.x, m.z);
      m.y = (map.g[map.idx(m.x, m.z)] === G.WATER ? Math.max(h, WATER_LEVEL - 0.1) - 0.1 : h);
      // On the firing step behind a stockade a man stands two feet up, to fire over the logs.
      if (map.fortD) { const fd = map.fortD[map.idx(m.x, m.z)]; const gt = map.cfg.fort.gate; if (fd < 0 && fd > -1.7 && Math.hypot(m.x - gt[0], m.z - gt[1]) > 4.5) m.y += 0.62 * smooth(1.45, 1.05, this.wallGap(m.x, m.z)); }
      m.sp += (moved / dt - m.sp) * 0.3;
      const speedNow = m.sp;
      // Walking starts above one speed and stops below a lower one, so a man easing into his
      // place does not flicker between a step and a halt.
      const walk = m.act === 1 || m.act === 2 ? 0.16 : 0.32;
      m.act = m.aimT > 0 ? 3 : m.flT > 0 ? 4 : m.slashT > 0 ? 6 : speedNow > (cat === 'cav' ? 6.8 : 3.3) ? 2 : speedNow > walk ? 1 : (m.reloadT > 0 && cat === 'inf') ? 5 : 0;
      // Horse at a trot, between the walk and the gallop.
      if (cat === 'cav' && m.act === 1 && speedNow > 4.4) m.act = 8;
      // Keep an in-step ranker's own phase on the battalion's beat so leaving shared step
      // preserves his planted foot before individual distance-driven cadence takes over.
      if (inBattalionStep(m, u)) m.ph = u.stepPh || 0;
      if (speedNow > 0.25 && map.g[map.idx(m.x, m.z)] === G.MUD && this.rand() < 0.012) this.fx.push({ t: 'splash', x: m.x, y: m.y, z: m.z, mud: true });
      else if (speedNow > 0.25 && map.g[map.idx(m.x, m.z)] === G.WATER && this.rand() < 0.03) this.fx.push({ t: 'splash', x: m.x, y: m.y, z: m.z });
    }
    u.lag = n ? lag / n : 0;
    u.onBar = barN;
    if (u.flipT > 0) { u.flipT -= dt; if (u.flipT <= 0 && !u.path) u.slotDirty = true; }
  }
  // Moves a man or a gun by step along (dx, dz), sliding along anything solid it meets.
  // soft: only buildings and the map's edge block (a battalion's centre, or a column's head,
  // passes a lone tree that its men step round one by one).
  slide(o, dx, dz, step, soft = false, pal = false) {
    const map = this.map;
    // pal: a stockade is a wall to this man (he is not trying to get to the other side of it).
    const solid = soft ? (x, z) => x < 0 || z < 0 || x >= map.W || z >= map.H || map.ob[(z | 0) * map.W + (x | 0)] === OB.BUILDING || map.ob[(z | 0) * map.W + (x | 0)] === OB.PARAPET
      : pal ? (x, z) => map.solid(x, z) || map.ob[(z | 0) * map.W + (x | 0)] === OB.PALISADE : (x, z) => map.solid(x, z);
    const ci = map.idx(o.x, o.z), rx = map.repX[ci], rz = map.repZ[ci];
    // Only steer round a house or trunk that is actually in the way: in an open wood, the
    // pull of trees off to either side used to turn a man back and forth on the spot.
    const ahead = (rx || rz) && (solid(o.x + dx * 0.9, o.z + dz * 0.9) || solid(o.x + dx * 0.45, o.z + dz * 0.45));
    if (ahead) {
      // Heading into a house or a trunk: drop the part of the heading that points at it and
      // walk round it. Heading away from it, carry on, so that nobody bounces between trees.
      const nx = rx / 100, nz = rz / 100, dp = dx * nx + dz * nz;
      if (dp < 0) {
        let tx = dx - dp * nx, tz = dz - dp * nz;
        if (Math.hypot(tx, tz) < 0.25) {
          const side = (o.i !== undefined ? o.i : 0) & 1 ? 1 : -1;
          tx = -nz * side; tz = nx * side;
        }
        dx = tx + nx * 0.15; dz = tz + nz * 0.15;
        const l = Math.hypot(dx, dz) || 1;
        dx /= l; dz /= l;
      }
    }
    const try1 = (ax, az, k) => {
      const x = o.x + ax * step, z = o.z + az * step;
      if (solid(x, z)) return 0;
      o.x = x; o.z = z;
      return step * k;
    };
    let m = try1(dx, dz, 1);
    if (m) return m;
    m = try1(dx, 0, 0.7) || try1(0, dz, 0.7);
    if (m) return m;
    for (const a of [0.8, -0.8, 1.6, -1.6]) {
      const c = Math.cos(a), s = Math.sin(a);
      m = try1(dx * c - dz * s, dx * s + dz * c, 0.6);
      if (m) return m;
    }
    return 0;
  }
  // Nearest open ground to (x, z), searching outward. Null if none within a few paces.
  openNear(x, z, r = 7) {
    const map = this.map;
    if (!map.solid(x, z)) return [x, z];
    for (let k = 0.6; k <= r; k += 0.6) {
      for (let a = 0; a < 12; a++) {
        const px = x + Math.sin((a / 12) * TAU) * k, pz = z + Math.cos((a / 12) * TAU) * k;
        if (!map.solid(px, pz)) return [px, pz];
      }
    }
    return null;
  }
  // The first open point on the way from (x, z) back toward (ax, az).
  openToward(x, z, ax, az) {
    const map = this.map, dx = ax - x, dz = az - z, l = Math.hypot(dx, dz);
    for (let t = 0.6; t < l; t += 0.6) {
      const px = x + (dx / l) * t, pz = z + (dz / l) * t;
      if (!map.solid(px, pz)) return [px, pz];
    }
    return this.openNear(x, z) || [ax, az];
  }
  // Plans one man's way round whatever stands between him and (tx, tz).
  detour(m, tx, tz, cat) {
    let gx = tx, gz = tz;
    const d = Math.hypot(tx - m.x, tz - m.z);
    if (d > 36) {
      // Far off: follow the coarse route, and work out the first stretch of it in detail.
      const r = this.router.route(cat === 'art' ? 'inf' : cat, m.x, m.z, tx, tz);
      if (r && r.length) { gx = r[0][0]; gz = r[0][1]; }
      const l = Math.hypot(gx - m.x, gz - m.z);
      if (l > 36) { gx = m.x + ((gx - m.x) * 36) / l; gz = m.z + ((gz - m.z) * 36) / l; }
    }
    const wp = this.router.fine(m.x, m.z, gx, gz);
    if (wp && wp.length) { m.wp = wp; m.wpi = 0; m.wpT = 10; m.wpX = false; m.xd = null; }
  }
  // Where a man crosses the hedge, wall or fence that lies within four paces on his straight
  // way to (tx, tz), l paces off: where he meets it, or at a gate, a gap or a trodden stretch up
  // to six paces along it to either hand, whichever is quickest (the walk to it and from it,
  // and the climb, which is long through a standing hedge and short through a gap). Returned as
  // two marks, one short of the crossing and one beyond, or null when the straight way is as
  // good as any. So the first men through a hedge tread a gap, the files beside them turn to
  // it, and the files further along climb where they are.
  crossing(m, tx, tz, cat, l) {
    const map = this.map, ux = (tx - m.x) / l, uz = (tz - m.z) / l;
    const here = map.ob[map.idx(m.x, m.z)];
    if (here === OB.HEDGE || here === OB.WALL || here === OB.FENCE) return null;
    const hit = map.barAt(m.x, m.z, ux, uz, 1, Math.min(l, 4.5));
    if (hit < 0) return null;
    let best = null;
    for (let k = -6; k <= 6; k++) {
      const ox = m.x - uz * k, oz = m.z + ux * k;
      if (ox < 3 || oz < 3 || ox > map.W - 3 || oz > map.H - 3) continue;
      // (Measured over a pace's breadth, so that a man going by a gate keeps clear of its post.)
      let slow = 1;
      for (const e of [-0.8, 0, 0.8]) for (let t = hit - 2; t <= hit + 2; t += 0.5) slow = Math.min(slow, map.speedAt(ox - uz * e + ux * t, oz + ux * e + uz * t, cat));
      const px = ox + ux * hit, pz = oz + uz * hit;
      if (map.solid(px, pz) || map.solid(px - ux * 1.5, pz - uz * 1.5) || map.solid(px + ux * 1.5, pz + uz * 1.5)) continue;
      const c = Math.hypot(px - m.x, pz - m.z) + 2 / Math.max(0.05, slow) + Math.hypot(tx - px, tz - pz);
      if (!best || c < best.c - 0.01) best = { c, x: px, z: pz, k };
    }
    if (!best || best.k === 0) return null;
    return [[best.x - ux * 1.5, best.z - uz * 1.5], [best.x + ux * 1.5, best.z + uz * 1.5]];
  }
  facingTo(m, u) {
    const t = u.tgt;
    if (!t || t.gone) return u.dir + m.ldir;
    const a = Math.atan2(t.x - m.x, t.z - m.z);
    return u.dir + clamp(angDiff(u.dir, a), -0.5, 0.5);
  }
  wearAt(m, moved, cat) {
    const i = this.map.idx(m.x, m.z) * 2;
    const k = cat === 'cav' ? 2.6 : cat === 'art' ? 1.6 : 1.3;
    const g = this.map.g[i >> 1];
    if (g === G.ROAD || g === G.YARD || g === G.WATER) return;
    this.wear[i] = Math.min(235, this.wear[i] + moved * k * (g === G.MUD ? 4 : 1.8));
    this.wearDirty = true;
  }
  // Fire --------------------------------------------------------------------
  acquire(u) {
    const range = u.T.range;
    const arc = u.form !== 'square' && !u.garrison && u.form !== 'skirmish' && u.form !== 'wall' ? (u.cat === 'art' ? 0.95 : 1.35) : 0;
    if (u.focus && !u.focus.gone && !u.focus.routing) {
      const f = u.focus, d = this.gap(u, f);
      if (d < range && (!arc || Math.abs(angDiff(u.dir, Math.atan2(f.x - u.x, f.z - u.z))) <= arc) && this.los(u, f)) return f;
    }
    let best = null, bd = 1e9;
    for (const e of this.units) {
      if (e.side === u.side || e.gone) continue;
      const d = this.gap(u, e);
      if (d > range) continue;
      if (arc && Math.abs(angDiff(u.dir, Math.atan2(e.x - u.x, e.z - u.z))) > arc) continue;
      // A battalion caught re-forming or in disorder is the mark to fire at: every ball tells.
      const w = d + (e.routing ? 60 : 0) + (e.garrison ? 18 : 0) - (e.formT > 0 ? 14 : 0) - e.dis * 12 - (u.cat === 'art' && e.form === 'column' ? 12 : 0);
      if (w < bd && this.los(u, e)) { bd = w; best = e; }
    }
    return best;
  }
  gap(a, b) {
    const ex = b.x - a.x, ez = b.z - a.z, d = Math.hypot(ex, ez);
    if (d < 1e-6) return 0;
    const nx = ex / d, nz = ez / d;
    return Math.max(0, d - this.extent(a, nx, nz) - this.extent(b, nx, nz));
  }
  los(a, b) {
    const map = this.map;
    const ay = map.height(a.x, a.z) + 2.2, by = map.height(b.x, b.z) + 2;
    const d = Math.hypot(a.x - b.x, a.z - b.z), n = Math.ceil(d / 3);
    for (let i = 2; i < n - 1; i++) {
      const t = i / n, x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t), y = lerp(ay, by, t);
      if (map.height(x, z) > y) return false;
      const o = map.ob[map.idx(x, z)];
      if (o === OB.BUILDING && !(a.garrison && dist2(x, z, a.x, a.z) < 100) && !(b.garrison && dist2(x, z, b.x, b.z) < 100)) return false;
    }
    return true;
  }
  fireLogic(u, dt) {
    u.tick++;
    if (u.tick % 15 === 0) {
      const had = u.tgt;
      if (u.order !== 'charge') u.tgt = this.acquire(u);
      if (u.tgt) u.quietT = 0;
      else if (!u.quietT) u.quietT = this.time;
      else if (this.time - u.quietT > 12) u.firstFire = false;
      if (u.tgt && !had) this.fx.push({ t: 'contact', u });
    }
    if (u.cat === 'cav' || u.hold || u.melee || u.routing || u.formT > 0 || u.order === 'charge') return;
    if (u.form === 'wall') {
      // Each man for himself: when he is loaded and at his station he picks the nearest enemy
      // his own musket bears on (within its reach, and not round behind him), aims and fires.
      let cands = null;
      for (const m of u.men) {
        if (!m.alive || m.role || m.noGun || m.aimT > 0 || m.reloadT > 0 || m.wx === undefined) continue;
        if (this.rand() > 0.05 || Math.hypot(m.x - m.wx, m.z - m.wz) > 1.6) continue;
        if (!cands) cands = this.units.filter((e) => e.side !== u.side && !e.gone && !e.garrison && Math.hypot(e.x - u.x, e.z - u.z) < u.T.range + 60);
        let best = null, bd = 1e9;
        for (const e of cands) {
          const ex = e.x - m.x, ez = e.z - m.z, l = Math.hypot(ex, ez);
          const ext = l > 1e-6 ? this.extent(e, ex / l, ez / l) : 0;
          const d = Math.max(0, l - ext) + (e.routing ? 30 : 0);
          if (d > u.T.range || d >= bd) continue;
          if (Math.abs(angDiff(m.wdir, Math.atan2(ex, ez))) > 1.45) continue;
          bd = d; best = e;
        }
        if (!best) continue;
        const a = this.pickTargetMan(best, m);
        if (a && Math.hypot(a.x - m.x, a.z - m.z) < u.T.range) { m.tgtU = best; m.aimT = 0.5 + this.rand() * 0.6; m.act = 3; }
      }
      return;
    }
    const t = u.tgt;
    if (!t || t.gone) return;
    const moving = u.path !== null;
    if (u.form === 'skirmish') {
      for (const m of u.men) {
        if (!m.alive || m.role === 1 || m.noGun || m.aimT > 0 || m.reloadT > 0) continue;
        if (this.rand() < 0.03) {
          const a = this.pickTargetMan(t, m);
          if (a && Math.hypot(a.x - m.x, a.z - m.z) < u.T.range) { m.aimT = 0.55 + this.rand() * 0.6; m.act = 3; }
        }
      }
      return;
    }
    if (moving) return;
    // Steady formed foot facing an active charge holds its loaded muskets for the closing volley
    // (or the square's face volley on impact) rather than blowing them early at long range.
    if (!u.garrison && t.order === 'charge' && t.tgt === u && u.dis < 0.35 && u.morale > 35) {
      const g = this.gap(u, t);
      const sqHold = this.squareFormed(u) && t.cat === 'cav' && g < 38;
      const lineHold = !this.squareFormed(u) && !t.scared && g >= 14 && g < 38 && Math.abs(angDiff(u.dir, Math.atan2(t.x - u.x, t.z - u.z))) < 1.3;
      if (sqHold || lineHold) {
        for (const m of u.men) if (m.aimT > 0) m.aimT = 0;
        return;
      }
    }
    if (this.time < u.nextVolley) return;
    const ranks = u.form === 'column' ? 2 : u.form === 'square' ? 2 : u.side === 0 ? 3 : 2;
    // The first fire, from muskets loaded with care before the action, goes off from every rank
    // at once. In a line three deep the front rank kneels so the rear rank can fire over it.
    // After that the ranks fire in turn, each loading while the others give fire.
    const first = u.form === 'line' && !u.firstFire;
    const r = u.nextRank % ranks;
    u.nextRank++;
    u.nextVolley = this.time + (u.garrison ? 0.9 : 1.5 + this.rand() * 0.5);
    let fired = 0;
    const maxR = u.T.range + (u.garrison ? Math.max(u.garrison.hw, u.garrison.hd) + 2 : 2);
    // A house has only so many windows: the men not at one wait inside.
    let windows = 0;
    if (u.garrison) {
      const b = u.garrison;
      windows = clamp(Math.round((b.hw + b.hd) * 1.1), 8, 15);
      for (const m of u.men) if (m.alive && (m.aimT > 0 || m.reloadT > 0)) windows--;
    }
    for (const m of u.men) {
      if (!m.alive || m.role || m.noGun || m.aimT > 0 || m.reloadT > 0) continue;
      if (u.garrison) {
        if (windows > 0 && this.rand() < 0.3) {
          const a = this.pickTargetMan(t, m);
          if (a && Math.hypot(a.x - m.x, a.z - m.z) <= maxR) { m.tgtM = a; m.aimT = 0.2 + this.rand() * 0.4; fired++; windows--; }
        }
        continue;
      }
      // Ranks fire in turn, in a column as in a line: only the two leading ranks of a column
      // can fire at all, so it brings a fraction of a line's muskets to bear.
      if (!first && m.rank !== r) continue;
      if (u.form === 'column' && m.rank > 1) continue;
      // The third rank of a line three deep fires over two ranks of its own men: it often held its
      // fire, and hit little when it did not (see fireAt). The British two-deep line had no such
      // rank, which is much of why it won fire fights against larger French battalions.
      if (!first && r === 2 && this.rand() < 0.6) continue;
      m.kneelFire = first && ranks === 3 && m.rank === 0;
      if (u.form === 'square') {
        const a = Math.abs(angDiff(u.dir + m.ldir, Math.atan2(t.x - m.x, t.z - m.z)));
        if (a > 1.1) continue;
      }
      const a = this.pickTargetMan(t, m);
      if (!a || Math.hypot(a.x - m.x, a.z - m.z) > maxR) continue;
      m.tgtM = a;
      m.aimT = 0.62 + this.rand() * 0.42;
      m.act = 3;
      fired++;
    }
    if (first && fired > 0) u.firstFire = true;
    if (fired > 2) this.fx.push({ t: 'volley', u, n: fired });
  }
  pickTargetMan(t, from) {
    let best = null, bd = 1e12;
    const n = t.men.length;
    for (let k = 0; k < 4; k++) {
      const m = t.men[(this.rand() * n) | 0];
      if (!m || !m.alive) continue;
      const d = dist2(m.x, m.z, from.x, from.z);
      if (d < bd) { bd = d; best = m; }
    }
    return best;
  }
  discharge(m, u) {
    // A man on the wall fires at the enemy he chose himself.
    const t = m.tgtU && !m.tgtU.gone ? m.tgtU : u.tgt;
    m.tgtU = null;
    m.aimT = 0;
    const prevM = m.tgtM;
    m.tgtM = null;
    if (!t || t.gone || u.melee) return;
    const a = (prevM && prevM.alive && prevM.u === t ? prevM : null) || this.pickTargetMan(t, m);
    if (!a) return;
    const d = Math.hypot(a.x - m.x, a.z - m.z);
    const maxR = u.T.range + (u.garrison ? Math.max(u.garrison.hw, u.garrison.hd) + 3 : 3);
    if (d > maxR) return;
    m.flT = 0.34;
    m.reloadT = u.T.reload * (0.85 + this.rand() * 0.34) * (1 + u.dis * 0.4);
    let sx = m.x, sz = m.z;
    const dir = Math.atan2(a.x - m.x, a.z - m.z);
    if (u.garrison) {
      const r = Math.max(u.garrison.hw, u.garrison.hd) + 0.4;
      sx = u.x + Math.sin(dir) * r + (this.rand() - 0.5) * 5; sz = u.z + Math.cos(dir) * r + (this.rand() - 0.5) * 5;
      m.y = this.map.height(sx, sz) + 1;
    } else m.dir = dir;
    if (u.garrison) {
      this.fx.push({ t: 'musket', x: sx + Math.sin(dir) * 1.7, y: m.y + 1.6, z: sz + Math.cos(dir) * 1.7, dir, side: u.side });
    } else this.musketFlash(m, u, dir);
    this.fireAt(u, t, a, d, m);
  }
  musketFlash(m, u, dir) {
    // The last steel voxel of the firing pose, before the bayonet (models.js).
    const low = (m.kneel && u.form === 'skirmish') || (m.rank === 0 && (u.form === 'square' || (u.form === 'line' && (u.braced || m.kneelFire))));
    const height = m.role ? 1 : 0.95 + hash2(m.i, 13, u.id) * 0.1;
    const scale = VS * (1 + height) * 0.5;
    const forward = (low ? 12.5 : 13.5) * scale;
    const x = m.x + Math.sin(dir) * forward + Math.cos(dir) * scale;
    const z = m.z + Math.cos(dir) * forward - Math.sin(dir) * scale;
    this.fx.push({ t: 'musket', x, y: m.y + (low ? 10.5 : 12.5) * VS * height, z, dir, side: u.side });
  }
  fireAt(u, t, a, d, m = null, mult = 1) {
    const R = u.T.range;
    const fall = clamp(1 - (d / (R * 1.3)) ** 1.6, 0.1, 1);
    let p = u.T.acc * (0.25 + 1.9 * fall * fall) * mult;
    if (m && m.rank === 2 && u.form === 'line') p *= 0.7;
    p *= 1 - u.dis * 0.55;
    if (u.morale < 40) p *= 0.72;
    p *= this.coverFor(a, t, u);
    if (t.form === 'skirmish') p *= 0.42;
    else if (t.form === 'column' || t.form === 'square') p *= 1.22;
    // Caught changing formation, the files bunch and cross and present a deep, crowded mark.
    if (t.formT > 0 && t.cat === 'inf') p *= 1.3;
    p *= 1 + t.dis * 0.25;
    if (t.down) p *= 0.75;
    if (t.cat === 'cav') p *= 1.2 * (t.T.armour || 1);
    if (this.map.cfg.rain) p *= 0.72;
    t.heat = Math.min(1, t.heat + 0.14);
    if (this.rand() < p * LETHAL) { this.kill(a, u); return; }
    // Enfilade: fire that meets a line's ranks end-on, from its flank, finds a man in the file
    // behind the one it missed. The more nearly the shot runs along the ranks, the likelier.
    if (t.cat === 'inf' && t.form === 'line' && !t.garrison) {
      const along = Math.sin(angDiff(t.dir, Math.atan2(u.x - t.x, u.z - t.z)));
      const e = along * along;
      if (e > 0.2 && this.rand() < e * 0.7) {
        let b = null, bd = 2.4 * 2.4;
        for (const o of t.men) { if (o === a || !o.alive || o.inside) continue; const dd = dist2(o.x, o.z, a.x, a.z); if (dd < bd && dist2(o.x, o.z, u.x, u.z) > dist2(a.x, a.z, u.x, u.z)) { bd = dd; b = o; } }
        if (b && this.rand() < p * LETHAL) { this.kill(b, u); return; }
      }
    }
    if (this.rand() < 0.25) this.fx.push({ t: 'dirt', x: a.x + (this.rand() - 0.5) * 4, y: a.y, z: a.z + (this.rand() - 0.5) * 4 });
  }
  coverFor(m, t, from) {
    if (t.garrison) return 0.3 + (t.garrison.stage || 0) * 0.1;
    return this.pointCover(m.x, m.z, from.x, from.z, t.form === 'skirmish') * (m.kneel ? 0.8 : 1);
  }
  // Share of fire from (fx, fz) that still reaches a man at (x, z): a hedge, wall or fence a
  // pace or three in front of him, a wood or standing crop around him.
  pointCover(x, z, fx, fz, loose) {
    const map = this.map;
    let c = 1;
    const dx = fx - x, dz = fz - z, l = Math.hypot(dx, dz) || 1;
    // A stockade shelters the men behind it, not the men at its foot outside trying to get in.
    const out = map.fortIn && !map.fortIn[map.idx(x, z)];
    for (let k = 0.35; k <= 5.2; k += 0.6) {
      const px = x + (dx / l) * k, pz = z + (dz / l) * k;
      if (out && map.ob[map.idx(px, pz)] === OB.PALISADE) continue;
      const f = map.coverAt(px, pz);
      if (f < c) c = f;
    }
    const g = map.g[map.idx(x, z)];
    if (g === G.WOOD) c *= 0.66;
    else if (g === G.TALL || g === G.WHEAT) c *= loose ? 0.6 : 0.92;
    // A tree trunk just in front stops a ball as well as any wall, for a skirmisher who has
    // chosen it and (a little less, he cannot crouch to it) for a man of the line behind it.
    if (map.ob[map.idx(x + (dx / l) * 1.2, z + (dz / l) * 1.2)] === OB.TREE) c *= loose ? 0.5 : 0.65;
    // A rock a pace in front shelters a man in open order who kneels to it, as a trunk does. A
    // bush or a stook he stands in or behind only hides him, which spoils the aim at him a
    // little. Neither does anything for a formed line.
    if (loose) {
      const ahead = map.ob[map.idx(x + dx / l, z + dz / l)], here = map.ob[map.idx(x, z)];
      if (ahead === OB.ROCK) c *= 0.5;
      else if (ahead === OB.BUSH || here === OB.BUSH) c *= 0.8;
    }
    return c;
  }
  // How much of a formed unit's front would be screened at (x, z) facing dir, against fire from
  // (fx, fz): 0 in the open, about 0.6 with a stone wall along the whole front.
  coverScore(u, x, z, dir, fx, fz) {
    const map = this.map, c = Math.cos(dir), s = Math.sin(dir);
    const hw = Math.max(2, u.halfW * 0.92), ranks = u.side === 0 ? 3 : 2, loose = u.form === 'skirmish';
    const front = u.form === 'line' ? (ranks - 1) * 0.95 : u.form === 'column' ? 4 : 0;
    let tot = 0;
    for (let i = 0; i < 7; i++) {
      const lx = -hw + (2 * hw * i) / 6;
      const px = x + lx * c + front * s, pz = z - lx * s + front * c;
      if (map.solid(px, pz)) { tot -= 0.3; continue; }
      // The rear rank counts too: a hedge that screens only the front rank is half a hedge.
      const bx = px - s * front * 2, bz = pz - c * front * 2;
      tot += 1 - (this.pointCover(px, pz, fx, fz, loose) + this.pointCover(bx, bz, fx, fz, loose)) / 2;
    }
    return tot / 7;
  }
  // Squares a formation up behind a hedge or wall close in front of (x, z): the line turns to run
  // along it and steps up until the front rank stands a pace behind, to fire over the top.
  // Returns { x, z, dir }, or null when there is no hedge or wall within reach ahead.
  alignToBarrier(u, x, z, dir, reach = 6) {
    if (u.form === 'skirmish' || u.form === 'square' || u.cat === 'cav') return null;
    const map = this.map;
    const isBar = (px, pz) => { const o = map.ob[map.idx(px, pz)]; return o === OB.HEDGE || o === OB.WALL || o === OB.PALISADE; };
    const front = u.cat === 'art' ? 2.6 : u.form === 'line' ? (u.side === 0 ? 1.9 : 0.95) : 3;
    const fx = Math.sin(dir), fz = Math.cos(dir), hw = Math.max(2, u.halfW);
    let hit = null;
    for (let t = -1; t <= reach && !hit; t += 0.5) {
      for (const o of [0, -hw * 0.5, hw * 0.5]) {
        const px = x + fx * (front + t) + fz * o, pz = z + fz * (front + t) - fx * o;
        if (isBar(px, pz)) { hit = [Math.floor(px) + 0.5, Math.floor(pz) + 0.5]; break; }
      }
    }
    if (!hit) return null;
    // Which way the wall runs: the principal axis of the wall cells around the point found.
    let n = 0, mx = 0, mz = 0;
    const cells = [];
    for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) {
      const px = hit[0] + i, pz = hit[1] + j;
      if (i * i + j * j > 25 || !isBar(px, pz)) continue;
      cells.push([px, pz]); mx += px; mz += pz; n++;
    }
    if (n < 3) return null;
    mx /= n; mz /= n;
    let sxx = 0, sxz = 0, szz = 0;
    for (const [px, pz] of cells) { sxx += (px - mx) ** 2; sxz += (px - mx) * (pz - mz); szz += (pz - mz) ** 2; }
    const th = 0.5 * Math.atan2(2 * sxz, sxx - szz);
    let nx = -Math.sin(th), nz = Math.cos(th);
    if (nx * fx + nz * fz < 0) { nx = -nx; nz = -nz; }
    let ndir = Math.atan2(nx, nz);
    // A wall meeting the line at a sharp slant (a field corner, say) is no use as a parapet.
    if (Math.abs(angDiff(dir, ndir)) > 0.75) return null;
    const along = (mx - x) * nx + (mz - z) * nz;
    const ax = x + nx * (along - front - 1.1), az = z + nz * (along - front - 1.1);
    const c = Math.cos(ndir), s = Math.sin(ndir);
    for (const o of [0, -hw * 0.8, hw * 0.8]) if (map.solid(ax + o * c, az - o * s)) return null;
    return { x: ax, z: az, dir: ndir };
  }
  // Best covered place for a unit to stand within r of (ax, az), facing the enemy at (ex, ez).
  // Ignores places more than `fwd` closer to the enemy than (ax, az) is.
  findCover(u, ax, az, ex, ez, r, fwd = 4) {
    const map = this.map, d0 = Math.hypot(ex - ax, ez - az);
    let best = null;
    for (let dz = -r; dz <= r; dz += 1.5) for (let dx = -r; dx <= r; dx += 1.5) {
      if (dx * dx + dz * dz > r * r) continue;
      const x = ax + dx, z = az + dz;
      if (x < 6 || z < 6 || x > map.W - 6 || z > map.H - 6 || map.solid(x, z) || map.g[map.idx(x, z)] === G.WATER) continue;
      const de = Math.hypot(ex - x, ez - z);
      if (de < d0 - fwd) continue;
      const dir = Math.atan2(ex - x, ez - z);
      const v = this.coverScore(u, x, z, dir, ex, ez) - Math.hypot(dx, dz) * 0.004;
      if (!best || v > best.v) best = { x, z, dir, v };
    }
    return best;
  }
  kill(m, by) {
    if (!m.alive) return;
    m.alive = false;
    m.fallT = 0;
    m.foe = null;
    const u = m.u;
    u.lossT = this.time;
    const drilled = u.cat === 'inf' && !u.routing && !u.garrison && (u.form === 'line' || u.form === 'column') && !u.slotDirty;
    let heir = null;
    if (drilled && !m.role) this.closeUp(u, m);
    else if (drilled) {
      // An officer, drummer or colour-bearer down: a man from the rear rank near the centre takes
      // his place and his duty, and the file he leaves closes up behind him. Nobody else moves.
      // (The colonel's successor is the officer nearest his post, at that end of the line. He
      // commands on foot: nobody finds a second charger in the middle of a firefight.)
      if (m.role === 1) { for (const x of u.men) if (x.alive && !x.role && (!heir || dist2(x.lx, x.lz, m.lx, m.lz) < dist2(heir.lx, heir.lz, m.lx, m.lz))) heir = x; }
      else for (const x of u.men) if (x.alive && !x.role && (!heir || x.rank > heir.rank || (x.rank === heir.rank && Math.abs(x.lx) < Math.abs(heir.lx)))) heir = x;
      if (heir) {
        this.closeUp(u, { lx: heir.lx, lz: heir.lz, rank: heir.rank });
        heir.role = m.role; heir.lx = m.lx; heir.lz = m.lz; heir.ldir = m.ldir; heir.rank = m.rank;
        if (m.role === 1) { heir.onFoot = true; heir.flank = m.flank; heir.post = m.post; }
      } else u.slotDirty = true;
    } else if (u.form === 'wall') { u.gaps = (u.gaps || 0) + 1; if (u.gaps > Math.max(3, u.alive * 0.2)) u.slotDirty = true; }
    else u.slotDirty = true;
    u.lost++;
    u.alive--;
    if (by) by.kills++;
    // Each man lost costs the unit nerve in proportion to its strength. A battery's strength is
    // its gunners, not its guns.
    this.morale(u, (u.cat === 'cav' ? 105 : 108) / this.full(u));
    if (m.role === 1) { this.morale(u, 5); u.officersLost = (u.officersLost || 0) + 1; this.fx.push({ t: 'officer', u }); }
    if (m.role === 3) u.coloursLost = (u.coloursLost || 0) + 1;
    if (m.role && !heir) {
      const h = u.men.find((x) => x.alive && !x.role);
      if (h) { h.role = m.role; if (m.role === 1) { h.onFoot = true; h.flank = m.flank; h.post = m.post || 'front'; } }
    }
    if (m.gun >= 0) u.guns[m.gun].crew--;
    if (u.alive <= 0) this.removeUnit(u);
    else if (u.alive <= this.full(u) * 0.14 && !u.routing) this.startRout(u);
    this.fx.push({ t: 'die', x: m.x, y: m.y, z: m.z, cat: u.cat });
  }
  // Takes nerve from a unit, scaled by how steady it stands (see steadiness). Whether it breaks
  // is decided by a test once a second in slowTick, not by every ball that strikes: a battalion
  // bends under fire, falls back and re-forms, long before it runs.
  morale(u, amt) {
    // Men behind their own works stand what would break them in the open.
    const f = this.map.cfg.fort;
    if (f && u.side === f.side && this.map.fortIn[this.map.idx(u.x, u.z)]) amt *= 0.6;
    u.morale = Math.max(0, u.morale - amt * (u.steady || 1));
    if (u.morale < 4 && !u.routing && !u.gone) this.startRout(u);
  }
  // How a unit's nerve holds, as a multiplier on what it loses: below 1 is steadier. Friends
  // close by, the walls of a house and the hedge of a square steady men. Losses, a fallen
  // colonel and lost colours unsettle them.
  // Friends are weighed by their own nerve: a steady battalion alongside is worth a great deal,
  // a shaken one little, and men running past on their way to the rear unsettle everyone they
  // pass. The Guard close by steadies the line. It also notes the friends' average nerve, which
  // slowTick lets spread between neighbours.
  steadiness(u) {
    let s = 1, sup = 0, sum = 0, n = 0, guard = false;
    for (const o of this.units) {
      if (o === u || o.side !== u.side || o.gone || o.cat === 'art' || o.form === 'skirmish') continue;
      const d2 = dist2(o.x, o.z, u.x, u.z);
      if (d2 > 55 * 55) continue;
      if (o.routing) { sup -= 0.5; continue; }
      const w = d2 < 45 * 45 ? 1 : 0.5;
      sup += w * clamp((o.morale - 20) / 40, 0, 1);
      sum += o.morale * w; n += w;
      if (o.type === 'guard') guard = true;
    }
    u.friendMor = n ? sum / n : null;
    s *= clamp(1 - 0.2 * sup, 0.6, 1.25);
    if (guard && u.type !== 'guard') s *= 0.92;
    if (u.garrison) s *= 0.65;
    if (u.form === 'square') s *= 0.85;
    s *= 1 + Math.min(0.3, 0.1 * (u.officersLost || 0)) + (u.coloursLost ? 0.1 : 0);
    s *= 1 + 0.7 * Math.max(0, 1 - u.alive / this.full(u));
    return s;
  }
  // Nerve given back by good news, never above what the unit can now hold.
  cheer(u, amt) { u.morale = Math.min(u.maxMorale, u.morale + amt); }
  // Nerve coming back, once a second. Out of the fire it returns steadily, faster with the
  // colonel and the colours still standing. Under fire, a battalion that has lost nobody for a
  // few seconds settles a little, though not above middling: the first shock passes. And
  // nerve spreads between neighbours: a shaken battalion beside steady ones is steadied by
  // them, and steady men beside a shaken one lose a little of their own, never below the
  // point where they would think of running. What a unit can recover to shrinks with its
  // losses and with each time it has run.
  recover(u) {
    u.maxMorale = Math.min(u.maxMorale, u.T.morale * (0.35 + 0.65 * u.alive / this.full(u)));
    if (u.melee) return;
    const lead = (u.officersLost ? 0.8 : 1.15) * (u.coloursLost ? 0.85 : 1);
    const quiet = this.time - (u.lossT === undefined ? -99 : u.lossT);
    let r = 0;
    if (u.heat < 0.1 && quiet > 8) r = 0.75 * lead;
    else if (quiet > 12 && u.morale < 46) r = 0.12 * lead;
    if (u.friendMor !== null && u.friendMor !== undefined) {
      let k = clamp((u.friendMor - u.morale) * (u.heat < 0.1 ? 0.02 : 0.01), -0.4, 0.6);
      if (k < 0 && u.morale < 35) k = 0;
      r += k;
    }
    u.morale = clamp(u.morale + r, 0, u.maxMorale);
  }
  // A unit's men at full strength: a battery counts its gunners.
  full(u) { return u.cat === 'art' ? u.n0 * (u.T.rocket ? 3 : 5) : u.n0; }
  startRout(u) {
    if (u.routing || u.gone) return;
    if (u.garrison) this.leaveHouse(u);
    u.routing = true; u.routT = 0; u.path = null; u.order = 'rout'; u.tgt = null; u.focus = null;
    this.fx.push({ t: 'rout', u });
    // Friends who see it lose heart, and the enemy who see it take heart. When the Guard
    // itself breaks, the whole army feels it.
    const isGuard = u.type === 'guard' || /Guard/.test(u.kind || '');
    for (const o of this.units) {
      if (o === u || o.gone || o.routing) continue;
      const d2 = dist2(o.x, o.z, u.x, u.z);
      if (o.side === u.side) {
        if (d2 < 48 * 48) {
          const k = clamp(1.2 - Math.sqrt(d2) / 50, 0.35, 1);
          this.morale(o, (isGuard ? 17 : 12) * k);
        } else if (isGuard) this.morale(o, 7);
      } else if (d2 < 60 * 60) this.cheer(o, 4);
    }
    if (u.cat === 'art') for (const g of u.guns) this.wrecks.push({ side: u.side, x: g.x, z: g.z, dir: g.dir, frame: !!u.T.rocket });
    if (u.cat === 'art') u.guns.length = 0;
    u.trail = null;
    for (const m of u.men) {
      m.gun = -1; m.foe = null; m.aimT = 0; m.flee = null;
      // Many a man throws his musket away to run the faster.
      if (u.cat === 'inf' && m.alive && !m.role && !m.inside && this.rand() < 0.4) {
        m.noGun = true;
        this.bodies.push({ kind: 'musket', cat: 'litter', x: m.x + (this.rand() - 0.5), y: m.y, z: m.z + (this.rand() - 0.5), dir: this.rand() * TAU, v: 0, t: this.time });
      }
    }
  }
  // Artillery ---------------------------------------------------------------
  // Deployed guns keep their places in the battery while it re-lays on a new target: each gun
  // traverses where it stands. Only a big change of front lays the battery out afresh, and then
  // the crews run each gun to its new place, swinging it round to the way they are going first
  // (muzzle or trail first, whichever is nearer) rather than shoving it sideways.
  moveGuns(u, dt) {
    if (u.form === 'limbered' || u.bdir === undefined || Math.abs(angDiff(u.bdir, u.dir)) > 1.0) u.bdir = u.dir;
    const fd = u.form === 'limbered' ? u.dir : u.bdir;
    const c = Math.cos(fd), s = Math.sin(fd);
    for (const g of u.guns) {
      const tx = u.x + g.lx * c + g.lz * s, tz = u.z - g.lx * s + g.lz * c;
      g.rec = Math.max(0, g.rec - dt * 1.1);
      if (u.form === 'limbered') { this.drive(u, g, tx, tz, dt); continue; }
      g.hitched = false;
      const dx = tx - g.x, dz = tz - g.z, d = Math.hypot(dx, dz);
      if (d > 1.2) {
        const head = Math.atan2(dx, dz), a = angDiff(g.dir, head), b = angDiff(g.dir, head + Math.PI);
        const turn = Math.abs(a) < Math.abs(b) ? a : b;
        g.dir += clamp(turn, -1.4 * dt, 1.4 * dt);
        if (Math.abs(turn) < 0.35) {
          const sp = Math.min(d, Math.max(u.curSpeed * 1.2, 2.6) * this.map.speedAt(g.x, g.z, 'art') * dt);
          g.ph += this.slide(g, dx / d, dz / d, sp) / 1.6;
        }
        continue;
      }
      if (d > 0.1) g.ph += this.slide(g, dx / d, dz / d, Math.min(d, 1.2 * dt)) / 1.6;
      // Action front: when the battery has just unlimbered, the crews swing the trail round fast.
      if (!u.tgt) { const r = u.limberT > 0 ? 1.2 : 0.6; g.dir += clamp(angDiff(g.dir, u.dir), -r * dt, r * dt); }
    }
  }
  // Which way a limbered gun's team should head: for the next mark on the route.
  heading(u, g) {
    if (u.path && u.path.length) {
      const p = u.path[Math.min(u.pi, u.path.length - 1)];
      if (Math.hypot(p[0] - g.x, p[1] - g.z) > 2) return Math.atan2(p[0] - g.x, p[1] - g.z);
    }
    return u.dir;
  }
  // A limbered gun travels as a train. The team leads and does all the steering, the limber
  // follows the team on its pole, and the gun follows the limber on its hook, so on a bend
  // each piece swings in behind the one in front instead of the whole rig pivoting at once.
  hitch(u, g, h = this.heading(u, g)) {
    const sx = Math.sin(h), cz = Math.cos(h);
    g.kx = g.x + sx * 3.4; g.kz = g.z + cz * 3.4;
    g.hx = g.kx + sx * 4.4; g.hz = g.kz + cz * 4.4;
    g.hdir = h; g.dir = h;
    g.hitched = true;
  }
  drive(u, g, tx, tz, dt) {
    if (u.limberT > 0) {
      // Limbering up: the crew swing the trail round toward the way the battery will go while
      // the team backs the limber up to it. Hooked on only when that is done.
      g.dir += clamp(angDiff(g.dir, this.heading(u, g)), -1.3 * dt, 1.3 * dt);
      g.hitched = false;
      return;
    }
    if (!g.hitched) this.hitch(u, g, g.dir);
    const map = this.map;
    // The team makes for the spot one rig-length ahead of the gun's place in the column.
    const ax = tx + Math.sin(u.dir) * 7.8, az = tz + Math.cos(u.dir) * 7.8;
    const dx = ax - g.hx, dz = az - g.hz, d = Math.hypot(dx, dz);
    let mv = 0;
    // The team stands while the gun is hooked up, then walks on.
    if (d > 1.2 && u.limberT <= 0) {
      const want = Math.atan2(dx, dz), off = Math.abs(angDiff(g.hdir, want));
      // Horses cannot turn on the spot or back a gun: coming to a halt, a mark just behind is not worth a circle.
      if (!(off > 1.6 && d < 6 && !u.path)) {
        g.hdir += clamp(angDiff(g.hdir, want), -1.3 * dt, 1.3 * dt);
        const sp = Math.min(d, u.curSpeed + 0.4 + d * 0.8, u.T.speed * 1.7) * clamp(1.2 - off * 0.45, 0.3, 1);
        const team = { x: g.hx, z: g.hz, i: g.i };
        mv = this.slide(team, Math.sin(g.hdir), Math.cos(g.hdir), sp * map.speedAt(g.hx, g.hz, 'art') * dt);
        g.hx = team.x; g.hz = team.z;
      }
    }
    // Pole and hook: each piece is drawn after the one in front at a fixed length.
    let lx = g.kx - g.hx, lz = g.kz - g.hz, l = Math.hypot(lx, lz) || 1;
    g.kx = g.hx + (lx / l) * 4.4; g.kz = g.hz + (lz / l) * 4.4;
    lx = g.x - g.kx; lz = g.z - g.kz; l = Math.hypot(lx, lz) || 1;
    g.x = g.kx + (lx / l) * 3.4; g.z = g.kz + (lz / l) * 3.4;
    g.dir = Math.atan2(g.kx - g.x, g.kz - g.z);
    if (mv > 0) {
      g.ph += mv / 1.6;
      for (const [x, z] of [[g.x, g.z], [g.hx, g.hz]]) {
        const i = map.idx(x, z) * 2;
        this.wear[i] = Math.min(235, this.wear[i] + 8);
      }
      this.wearDirty = true;
    }
  }
  updateGuns(u, dt) {
    u.tick++;
    if (u.form !== 'deployed' || u.limberT > 0) return;
    if (u.tick % 15 === 0) u.tgt = this.acquire(u);
    const t = u.tgt;
    for (const g of u.guns) {
      if (g.crew <= 0) continue;
      const full = u.T.rocket ? 3 : 5;
      g.t -= dt * (0.3 + (0.7 * g.crew) / full);
      if (t) {
        const want = Math.atan2(t.x - g.x, t.z - g.z);
        const lim = clamp(angDiff(u.dir, want), -0.95, 0.95);
        const turn = clamp(angDiff(g.dir, u.dir + lim), -0.5 * dt, 0.5 * dt);
        g.dir += turn;
        if (Math.abs(turn) > 0.002) g.turnT = this.time;
      }
      this.crewPose(u, g);
      this.crewDrill(u, g);
      // Friends among the guns: the battery holds its fire until they are clear.
      if (g.t > 0 || !t || t.gone || u.hold || (u.maskT || 0) > this.time) continue;
      if (Math.abs(angDiff(g.dir, Math.atan2(t.x - g.x, t.z - g.z))) > 0.3) continue;
      this.fireGun(u, g, t);
    }
  }
  crewPose(u, g) {
    const ph = 1 - clamp(g.t / u.T.reload, 0, 1);
    g.phase = ph;
  }
  // The drill at a gun, through one round. After the shot the crew run the gun back up to its
  // mark; the sponge goes down the bore with the ventsman's thumb on the vent; the ammunition
  // man fetches a cartridge from the limber and hands it to the loader at the muzzle; it is
  // rammed home; the gunner kneels to sight while the trail is heaved round on a handspike;
  // and everyone stands clear of the wheels for the shot. Each man walks to where his job is,
  // and m.pose says what he does when he gets there.
  crewDrill(u, g) {
    if (u.T.rocket) return;
    const ph = g.phase, up = g.rec > 0.3, laying = this.time - (g.turnT || -9) < 0.4;
    for (const m of u.men) {
      if (!m.alive || m.gun !== g.i) continue;
      // Each man's place is where his work is on the piece (the muzzle 2.2 paces before the axle,
      // the wheels 0.85 out, the breech 0.6 behind, the trail's end 2.8 behind), and turn says
      // which way he faces there, from the gun's own facing: the rammer and the loader face the
      // muzzle from in front of it, the firer turns in from beside the wheel.
      let lx, lz, pose = null, turn = 0;
      switch (m.job) {
        case 0:
          lx = -1.6; lz = 1.9;
          if (up) { lx = -0.95; lz = -1.5; pose = 'push'; }
          else if (ph < 0.36 || (ph > 0.52 && ph < 0.72)) { lx = 0.45; lz = 3.5; turn = Math.PI; pose = 'ram'; }
          else if (ph > 0.86) { lx = -3.1; lz = 0.6; }
          break;
        case 1:
          lx = 1.6; lz = 1.9;
          if (up) { lx = 0.95; lz = -1.5; pose = 'push'; }
          else if (ph > 0.4 && ph < 0.54) { lx = -0.5; lz = 3.3; turn = Math.PI; pose = 'charge'; }
          else if (ph > 0.86) { lx = 3.1; lz = 0.6; }
          break;
        case 2:
          lx = -0.5; lz = -1.25; pose = 'vent';
          if (ph > 0.72 && ph < 0.9) { lx = -0.4; lz = -1.3; pose = 'sight'; }
          else if (ph >= 0.9) { lx = -1.5; lz = -1.25; turn = Math.PI / 2; pose = 'crouch'; }
          break;
        case 3:
          lx = 1.8; lz = -2.4;
          if (up) { lx = 0.7; lz = -3.1; pose = 'push'; }
          else if ((ph > 0.72 && ph < 0.9) || laying) { lx = -0.25; lz = -3.6; pose = 'heave'; }
          break;
        default:
          lx = 0.4; lz = -4.6;
          if (ph > 0.14 && ph < 0.3) { lx = 0.6; lz = -8.6; }
          else if (ph >= 0.3 && ph < 0.42) { lx = 2.6; lz = 0.6; pose = 'carry'; }
      }
      m.lx = lx; m.lz = lz; m.pose = pose; m.turn = turn;
    }
  }
  fireGun(u, g, t) {
    const a = this.pickTargetMan(t, g);
    if (!a) return;
    g.t = u.T.reload * (0.92 + this.rand() * 0.18);
    const d = Math.hypot(a.x - g.x, a.z - g.z);
    const dir = Math.atan2(a.x - g.x, a.z - g.z);
    const mx = g.x + Math.sin(g.dir) * 2.6, mz = g.z + Math.cos(g.dir) * 2.6, my = this.map.height(g.x, g.z) + 1.4;
    if (u.T.rocket) {
      const err = (this.rand() - 0.5) * 0.5;
      this.rockets.push({ x: mx, y: my + 0.8, z: mz, dir: dir + err, wob: 0, v: 62, t: 0, life: d / 62 + 1.6, side: u.side, u, ph: this.rand() * TAU, y0: 3 + this.rand() * 4 });
      this.fx.push({ t: 'rocketLaunch', x: g.x + Math.sin(g.dir) * 10 * VS, y: this.map.height(g.x, g.z) + 16 * VS, z: g.z + Math.cos(g.dir) * 10 * VS, dir: g.dir });
      return;
    }
    g.rec = 1;
    const bore = 17.5 * VS;
    this.fx.push({ t: 'cannon', x: g.x + Math.sin(g.dir) * bore, y: this.map.height(g.x, g.z) + 10.5 * VS, z: g.z + Math.cos(g.dir) * bore, dir: g.dir, big: u.type === 'heavy' });
    if (u.T.canister && d < u.T.canister) { this.canister(u, g, dir, t); return; }
    // Laying is good close in and falls off with range, and a battery in disorder lays worse.
    const fr = d / u.T.range;
    const spread = (this.rand() - 0.5) * (0.03 + 0.18 * fr * fr) + (u.dis * 0.1);
    const v = 118;
    // Gunners aim to graze the ball a little short of the target, but the range is judged by eye
    // and the error grows with distance. A ball that comes down long passes over the heads of
    // the men it was laid on.
    // The game's ranges are compressed (a battery's reach stands for some 800 to 1000 m), and
    // over that span the gunners' errors grew faster than the distance.
    const err = (this.rand() + this.rand() + this.rand() - 1.5) * (0.06 + 0.28 * fr * fr);
    const aimD = Math.max(12, d * (0.86 + err));
    const tt = aimD / v;
    const gr = 22;
    const hy = this.map.height(g.x + Math.sin(dir) * aimD, g.z + Math.cos(dir) * aimD);
    const vy = (hy + 0.6 - my + 0.5 * gr * tt * tt) / tt;
    this.shots.push({ x: mx, y: my, z: mz, vx: Math.sin(dir + spread) * v, vy, vz: Math.cos(dir + spread) * v, side: u.side, u, power: (u.T.power || 1) * 2.6, bounces: 0, life: 4, trail: 0 });
  }
  canister(u, g, dir, t) {
    const range = u.T.canister, cone = 0.22;
    let kills = 0;
    this.near(g.x + Math.sin(dir) * range * 0.5, g.z + Math.cos(dir) * range * 0.5, range * 0.56, (m, dd) => {
      if (m.u.side === u.side) return false;
      const dx = m.x - g.x, dz = m.z - g.z, d = Math.hypot(dx, dz);
      if (Math.abs(angDiff(dir, Math.atan2(dx, dz))) > cone) return false;
      const p = (0.34 * (1 - d / range) + 0.03) * LETHAL;
      if (this.rand() < p * this.coverFor(m, m.u, g) * (m.u.form === 'skirmish' ? 0.5 : 1)) {
        this.kill(m, u);
        kills++;
        this.morale(m.u, 0.5);
      }
      return kills >= 11;
    });
    t.heat = 1;
    for (let i = 0; i < 12; i++) {
      const a = dir + (this.rand() - 0.5) * cone * 2, r = range * (0.4 + this.rand() * 0.6);
      const x = g.x + Math.sin(a) * r, z = g.z + Math.cos(a) * r;
      this.fx.push({ t: 'dirt', x, y: this.map.height(x, z), z });
    }
  }
  updateShots(dt) {
    const map = this.map;
    const sub = 3, h = dt / sub, gr = 22;
    const from = this.shotFrom || (this.shotFrom = { x: 0, z: 0 });
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      for (let k = 0; k < sub && !s.done; k++) {
        s.vy -= gr * h;
        s.x += s.vx * h; s.y += s.vy * h; s.z += s.vz * h;
        s.life -= h;
        if (s.x < 0 || s.z < 0 || s.x > map.W || s.z > map.H || s.life <= 0) { s.done = true; break; }
        const gy = map.height(s.x, s.z);
        const ci = map.idx(s.x, s.z);
        const o = map.ob[ci];
        if (o === OB.BUILDING && s.y < gy + 5) {
          const b = map.nearestBuilding(s.x, s.z, 16);
          if (b && b.garrison) { const gu = b.garrison, m = this.pickTargetMan(gu, s); if (m) this.kill(m, s.u); if (!gu.gone) { gu.heat = 1; this.morale(gu, 2); } }
          if (b) this.batter(b, s.u && s.u.type === 'heavy' ? 1.6 : 1);
          this.fx.push({ t: 'masonry', x: s.x, y: s.y, z: s.z });
          s.done = true; break;
        }
        if (o === OB.TREE && s.y < gy + 3) { if (this.knock(map.propAt.get(ci), s, ci)) { s.done = true; break; } }
        if (o === OB.WALL && s.y < gy + 1 && this.rand() < 0.4) { this.fx.push({ t: 'masonry', x: s.x, y: gy + 0.7, z: s.z }); this.breach(map.segAt.get(ci)); s.done = true; break; }
        // A stockade stops a ball that strikes it low, and five such bring a length of it down.
        // The garrison's own guns fire over it from their platforms.
        if (o === OB.PALISADE && s.y < gy + 2.2 && !(map.cfg.fort && s.side === map.cfg.fort.side) && this.rand() < 0.5) { this.fx.push({ t: 'splinter', x: s.x, y: gy + 1, z: s.z }); this.breach(map.segAt.get(ci)); s.done = true; break; }
        if (o === OB.FENCE && s.y < gy + 1.2 && this.rand() < 0.5) {
          const w = map.segAt.get(ci);
          if (w && !w.broke && w.kind === OB.FENCE) { this.breach(w); this.fx.push({ t: 'splinter', x: s.x, y: gy + 0.6, z: s.z }); s.vx *= 0.85; s.vz *= 0.85; }
        }
        if (s.y <= gy) {
          const g = map.g[ci];
          const sp = Math.hypot(s.vx, s.vz);
          if (g === G.MUD || g === G.WATER || (map.cfg.rain && g === G.PLOUGH)) {
            this.fx.push({ t: g === G.WATER ? 'waterspout' : 'mudspout', x: s.x, y: gy, z: s.z });
            s.done = true; break;
          }
          s.y = gy + 0.01;
          s.vy = Math.abs(s.vy) * 0.42 + 2.2;
          const f = g === G.PLOUGH ? 0.56 : g === G.TALL || g === G.WHEAT ? 0.72 : 0.78;
          s.vx *= f; s.vz *= f;
          s.bounces++;
          this.fx.push({ t: 'graze', x: s.x, y: gy, z: s.z });
          this.scorch(s.x, s.z, 1, 60);
          if (sp * f < 18) { s.done = true; break; }
        }
        // Dangerous below head height: the ball's beaten zone.
        if (s.y < gy + 2.4 && Math.hypot(s.vx, s.vz) > 14) {
          // The ball cuts a lane one file wide: each man in its way is struck or missed once.
          // A line two or three deep has few men in that lane, a column many, so one ball
          // costs a column several men and a line one at most.
          if (!s.met) s.met = new Set();
          this.near(s.x, s.z, 0.6, (m) => {
            if (m.u.side === s.side || s.met.has(m.gid)) return false;
            // A man kneeling or lying down is struck only by a ball skimming low.
            if (m.u.down && s.y > gy + 1.2) return false;
            s.met.add(m.gid);
            m.u.shellT = this.time;
            m.u.heat = Math.min(1, m.u.heat + 0.35);
            // Men kneeling or lying down let most balls pass over or bound across them.
            // A ball kills by its momentum: one that has grazed and bounded a long way is half
            // spent and maims more than it kills. Men down on the ground are struck about a third
            // as often as men standing, since most balls bound over them.
            const sp = Math.hypot(s.vx, s.vz);
            // Look back along the ball's flight for cover, not to where the ball sits beside or past him.
            from.x = m.x - s.vx; from.z = m.z - s.vz;
            const p = (0.5 * this.coverFor(m, m.u, from) + 0.05) * LETHAL * (m.u.down ? 0.35 : 1) * clamp(sp / 95, 0.3, 1);
            if (m.alive && this.rand() < p) {
              this.kill(m, s.u);
              m.u.heat = 1;
              this.morale(m.u, 0.3);
              s.power -= 1;
              s.vx *= 0.95; s.vz *= 0.95;
              this.fx.push({ t: 'dirt', x: m.x, y: m.y + 0.6, z: m.z });
            }
            return s.power <= 0;
          });
          if (s.power <= 0) { s.done = true; break; }
        }
      }
      if (s.done) this.shots.splice(i, 1);
    }
  }
  scorch(x, z, r, amt) {
    const { W, H } = this.map;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      const cx = (x | 0) + i, cz = (z | 0) + j;
      if (cx < 0 || cz < 0 || cx >= W || cz >= H) continue;
      if (i * i + j * j > r * r + 1) continue;
      const k = (cz * W + cx) * 2 + 1;
      this.wear[k] = Math.min(240, this.wear[k] + amt);
    }
    this.wearDirty = true;
  }
  updateRockets(dt) {
    const map = this.map;
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.t += dt;
      r.wob += (this.rand() - 0.5) * 4 * dt;
      r.wob *= 0.992;
      r.dir += r.wob * dt * 2.4;
      const gy = map.height(r.x, r.z);
      const want = gy + r.y0 + Math.sin(r.t * 3.1 + r.ph) * 2.2;
      r.vy = (want - r.y) * 3 + Math.sin(r.t * 7 + r.ph) * 3.4;
      r.x += Math.sin(r.dir) * r.v * dt;
      r.z += Math.cos(r.dir) * r.v * dt;
      r.y += r.vy * dt;
      let boom = r.t > r.life || r.x < 1 || r.z < 1 || r.x > map.W - 1 || r.z > map.H - 1 || r.y <= gy + 0.2;
      const ci = map.idx(r.x, r.z);
      if (map.ob[ci] === OB.BUILDING) boom = true;
      if (!boom) {
        this.near(r.x, r.z, 2, (m) => {
          if (m.u.side === r.side) return false;
          boom = true;
          return true;
        });
      }
      if (boom) {
        this.rockets.splice(i, 1);
        this.explode(r);
      }
    }
  }
  explode(r) {
    const y = this.map.height(r.x, r.z);
    this.fx.push({ t: 'explosion', x: r.x, y: Math.max(r.y, y), z: r.z });
    this.scorch(r.x, r.z, 2, 130);
    const b = this.map.nearestBuilding(r.x, r.z, 10);
    if (b && Math.hypot(b.x - r.x, b.z - r.z) < Math.max(b.hw, b.hd) + 2.5 && this.rand() < (b.name === 'cottage' || b.name === 'barn' ? 0.22 : 0.08)) this.ignite(b);
    this.near(r.x, r.z, 3.4, (m, d2) => {
      if (m.u.side === r.side) return false;
      m.u.shellT = this.time;
      if (this.rand() < 0.3 * (1 - Math.sqrt(d2) / 4) * LETHAL * (m.u.down ? 0.6 : 1)) this.kill(m, r.u);
      return false;
    });
    for (const u of this.units) {
      if (u.side === r.side || u.gone) continue;
      const d = Math.hypot(u.x - r.x, u.z - r.z);
      if (d < 24) {
        u.heat = 1;
        this.morale(u, (u.cat === 'cav' ? 9 : 4) * (1 - d / 24));
      }
    }
  }
  // Contact and melee ---------------------------------------------------------
  // How far a point inside the fort lies from the line of the stockade (exactly, not by cells).
  wallGap(x, z) {
    let b = 1e9;
    for (const e of this.map.cfg.fort.per) {
      const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], t = clamp(((x - e.a[0]) * dx + (z - e.a[1]) * dz) / (e.len * e.len), 0, 1);
      b = Math.min(b, Math.hypot(x - e.a[0] - dx * t, z - e.a[1] - dz * t));
    }
    return b;
  }
  // Whether a standing stockade lies between two points: nobody is bayoneted through it.
  barred(ax, az, bx, bz, n = 4) {
    const map = this.map;
    if (!map.fortIn) return false;
    for (let k = 1; k <= n; k++) { const t = k / (n + 1); if (map.ob[map.idx(ax + (bx - ax) * t, az + (bz - az) * t)] === OB.PALISADE) return true; }
    return false;
  }
  updateContacts() {
    const dt = 8 * DT;
    const units = this.units;
    for (const u of units) { u.wasMelee = u.melee; u.melee = false; }
    for (const a of units) {
      if (a.gone || a.garrison) continue;
      let close = false;
      for (const b of units) {
        if (b.side === a.side || b.gone) continue;
        const r = a.halfW + b.halfW + 7;
        if (dist2(a.x, a.z, b.x, b.z) < r * r) { close = true; break; }
      }
      if (!close) { for (const m of a.men) m.foe = null; continue; }
      const reach = a.cat === 'cav' ? 3.6 : 2.2;
      const sheering = a.cat === 'cav' && (a.sheerT || 0) > this.time;
      let fighting = 0, firstFoeU = null;
      for (const m of a.men) {
        if (!m.alive || m.inside) continue;
        if (m.foe && (!m.foe.alive || dist2(m.x, m.z, m.foe.x, m.foe.z) > 30 || (sheering && this.squareFormed(m.foe.u)))) m.foe = null;
        if (!m.foe) {
          let best = null, bd = 1e9;
          this.near(m.x, m.z, a.order === 'charge' || a.wasMelee ? 6.5 : reach, (o, d) => {
            if (o.u.side !== a.side && !(sheering && this.squareFormed(o.u)) && d < bd && !this.barred(m.x, m.z, o.x, o.z)) { bd = d; best = o; }
            return false;
          });
          m.foe = best;
        }
        if (!m.foe) continue;
        const d = Math.hypot(m.foe.x - m.x, m.foe.z - m.z);
        if (d > reach) continue;
        if (this.barred(m.x, m.z, m.foe.x, m.foe.z)) { m.foe = null; continue; }
        if (!firstFoeU) firstFoeU = m.foe.u;
        // Cavalry hitting a formed square rebounds before slashing it.
        if (a.cat === 'cav' && a.order === 'charge' && !a.impacted && this.squareFormed(m.foe.u)) {
          this.impact(a, m.foe.u);
          fighting = 0;
          break;
        }
        fighting++;
        m.strikeT -= dt;
        if (m.strikeT <= 0) this.strike(m, a, m.foe);
      }
      if (fighting) {
        a.melee = true;
        if (!a.wasMelee) this.fx.push({ t: 'melee', u: a });
        if (a.order === 'charge' && !a.impacted) this.impact(a, firstFoeU);
      }
    }
    for (const u of units) {
      if (u.gone || !u.wasMelee || u.melee) continue;
      if (u.order === 'charge') this.endCharge(u);
      else u.slotDirty = true;
    }
    for (const u of units) {
      if (u.cat === 'cav' && u.order === 'charge' && u.impacted && u.melee) {
        u.meleeT = (u.meleeT || 0) + dt;
        if (u.meleeT > 11) { u.meleeT = 0; this.endCharge(u); }
      }
    }
  }
  impact(a, t) {
    a.impacted = true;
    if (!t) return;
    if (a.cat === 'cav') {
      if (t.cat === 'inf' && this.squareFormed(t)) {
        // Horses will not ride onto a hedge of bayonets: the facing side of the square delivers a
        // point-blank volley from its loaded muskets, and the charge breaks up round the square.
        const lost0 = a.lost;
        let eligible = 0, n = 0;
        for (const m of t.men) {
          if (!m.alive || m.role || m.inside || m.noGun) continue;
          if (Math.abs(angDiff(t.dir + m.ldir, Math.atan2(a.x - m.x, a.z - m.z))) > 1.15) continue;
          eligible++;
          if (m.reloadT > 1.5) continue;
          const tgtM = this.pickTargetMan(a, m);
          if (!tgtM) continue;
          this.musketFlash(m, t, m.dir);
          this.fireAt(t, a, tgtM, Math.min(8, Math.hypot(tgtM.x - m.x, tgtM.z - m.z)), m, 2.6);
          m.flT = 0.34; m.aimT = 0;
          m.reloadT = t.T.reload * (0.85 + this.rand() * 0.34) * (1 + t.dis * 0.4);
          n++;
        }
        const share = eligible ? n / eligible : 0;
        if (n > 1) this.fx.push({ t: 'volley', u: t, n });
        a.dis = Math.max(a.dis, 0.7);
        this.morale(a, 20 + 10 * share + (40 * (a.lost - lost0)) / Math.max(1, a.alive));
        this.fx.push({ t: 'recoil', u: a });
        if (!a.routing && !a.gone) this.sheer(a, t);
      } else {
        // Weight of the shock: a charge that arrives slowed by a hedge, uphill or blown hits softer,
        // and horse standing to receive a charge, winded or taken in the flank is ridden over.
        const up = this.uphillGrade(a, t), bar = this.barrierCover(t, a);
        let k = (0.35 + 0.65 * this.momentum(a)) * (1 - up * 0.7) * (1 - bar * 0.45);
        if (a.winded > 0) k *= 0.65;
        let cavFlank = false;
        if (t.cat === 'cav') {
          cavFlank = Math.abs(angDiff(t.dir, Math.atan2(a.x - t.x, a.z - t.z))) > 1.3;
          if (t.order !== 'charge') k *= 1.35;
          if (t.winded > 0) k *= 1.25;
          if (cavFlank) k *= 1.35;
        }
        const hits = Math.round(a.alive * 0.35 * a.T.melee * k * (t.formT > 0 ? 1.5 : 1));
        const list = t.men.filter((m) => m.alive);
        for (let i = 0; i < hits && list.length; i++) {
          const idx = (this.rand() * list.length) | 0;
          if (this.rand() < 0.55) this.kill(list[idx], a);
          list.splice(idx, 1);
        }
        const morBase = t.cat === 'cav' ? 12 * (t.winded > 0 ? 1.35 : 1) * (cavFlank ? 1.4 : 1) : 22;
        this.morale(t, morBase * k);
      }
    } else {
      const up = this.uphillGrade(a, t), bar = this.barrierCover(t, a);
      this.morale(t, 10 * a.T.melee * (1 - up) * (1 - bar * 0.45));
    }
  }
  strike(m, a, f) {
    m.strikeT = 0.8 + this.rand() * 0.7;
    m.slashT = 0.42;
    m.dir = Math.atan2(f.x - m.x, f.z - m.z);
    const b = f.u;
    if (a.cat === 'cav' && this.squareFormed(b) && (a.sheerT || 0) > this.time) return;
    let p = 0.2 * (a.T.melee || 1);
    if (a.cat === 'cav' && b.cat === 'inf') p = this.squareFormed(b) ? 0.02 : 0.22 * a.T.melee;
    if (a.cat === 'inf' && b.cat === 'cav') p = (this.squareFormed(a) ? 0.14 : 0.09) * (a.T.melee || 1);
    if (b.cat === 'cav' && b.T.armour) p *= b.T.armour;
    if (b.routing) p *= 1.8;
    // Winded or disordered troops fight poorly and are easier to cut down, especially blown horse.
    if (a.winded > 0) p *= a.cat === 'cav' ? 0.6 : 0.8;
    if (b.winded > 0) p *= b.cat === 'cav' ? 1.45 : 1.15;
    p *= (1 - a.dis * 0.3) * (1 + b.dis * 0.35);
    // Terrain in melee: fighting uphill costs punch, fighting downhill or behind a wall/hedge helps.
    const map = this.map;
    const slope = clamp((map.height(b.x, b.z) - map.height(a.x, a.z)) / Math.max(6, Math.hypot(b.x - a.x, b.z - a.z)), -0.35, 0.35);
    p *= slope > 0 ? 1 - slope * 0.6 : 1 - slope * 0.5;
    const obM = map.ob[map.idx(m.x, m.z)], obF = map.ob[map.idx(f.x, f.z)];
    if (obM === OB.WALL || obM === OB.PALISADE) p *= 0.65;
    else if (obM === OB.HEDGE) p *= 0.75;
    if (obF === OB.WALL || obF === OB.PALISADE) p *= 1.35;
    else if (obF === OB.HEDGE) p *= 1.25;
    if (a.order === 'charge' && b.order !== 'charge') {
      const bar = this.barrierCover(b, a);
      if (bar > 0) p *= 1 - 0.35 * bar;
    } else if (b.order === 'charge' && a.order !== 'charge') {
      const bar = this.barrierCover(a, b);
      if (bar > 0) p *= 1 + 0.3 * bar;
    }
    p *= LETHAL;
    if (this.rand() < p) {
      this.kill(f, a);
      this.morale(b, 0.5);
    }
    this.fx.push({ t: 'clash', x: m.x, y: m.y + 1.6, z: m.z });
  }
  slowTick() {
    this.tickWear = (this.tickWear || 0) + 1;
    this.burnTick();
    for (const u of this.units) if (!u.gone && u.cat === 'inf') {
      this.takeDown(u);
      if (u.gaps > 3 && u.heat < 0.1 && !u.path && !u.melee && !u.routing) u.slotDirty = true;
    }
    for (const u of this.units) {
      if (u.gone) continue;
      if (u.routing) continue;
      u.steady = this.steadiness(u);
      // A battalion getting the worst of a melee gives ground before it breaks: it falls back a
      // few dozen paces in disorder and faces about, and the enemy must follow it up.
      if (u.melee && u.cat === 'inf' && u.order !== 'charge' && u.morale < 32 && !u.garrison && u.form !== 'square') {
        const e = this.nearestEnemy(u);
        if (e && e.alive * Math.max(10, e.morale) > u.alive * Math.max(10, u.morale) * 1.1) {
          const dx = u.x - e.x, dz = u.z - e.z, l = Math.hypot(dx, dz) || 1;
          for (const m of u.men) m.foe = null;
          this.orderMove(u, [[u.x + (dx / l) * 22, u.z + (dz / l) * 22]], { face: Math.atan2(e.x - u.x, e.z - u.z), run: true });
          u.dis = Math.max(u.dis, 0.6);
          if (this.time > (u.giveT || 0)) { this.fx.push({ t: 'giveground', u }); u.giveT = this.time + 12; }
          continue;
        }
      }
      if (u.morale < 26 && (u.heat > 0.1 || u.melee || u.order === 'charge')) {
        // A test of nerve each second while morale is low and the unit is under fire or in the
        // fight: the lower it is and the less steady the unit, the likelier it breaks. Out of the
        // fight, it is recovering, not deciding whether to run.
        const p = Math.pow((26 - u.morale) / 26, 1.6) * 0.45 * u.steady;
        if (this.rand() < p) { this.startRout(u); continue; }
      }
      this.recover(u);
      if (u.melee) this.morale(u, 0.6);
      if (u.cat === 'inf') {
        // A flanked line feels it, wherever the enemy is shooting from.
        for (const e of this.units) {
          if (e.side === u.side || e.gone || e.routing || e.cat === 'art') continue;
          const r = dist2(e.x, e.z, u.x, u.z);
          if (r < 900 && u.form === 'line') {
            const a = Math.abs(angDiff(u.dir, Math.atan2(e.x - u.x, e.z - u.z)));
            if (a > 1.8) this.morale(u, e.form === 'skirmish' ? 0.35 : 1);
          }
        }
      }
    }
    this.objectives();
    this.checkEnd();
  }
  objectives() {
    for (const o of this.map.objectives) {
      const c = [0, 0];
      for (const u of this.units) {
        if (u.gone || u.routing) continue;
        const r = o.r + u.halfW * 0.5;
        if (dist2(u.x, u.z, o.x, o.z) < r * r) c[u.side] += u.alive;
      }
      if (c[0] && !c[1]) o.prog = clamp(o.prog - 0.05, -1, 1);
      else if (c[1] && !c[0]) o.prog = clamp(o.prog + 0.05, -1, 1);
      const was = o.owner;
      if (o.prog <= -1) o.owner = 0;
      else if (o.prog >= 1) o.owner = 1;
      // A place taken heartens the men who took it and those who watched, and its loss tells on
      // the other side's troops about it.
      if (o.owner !== was && o.owner >= 0) {
        for (const u of this.units) {
          if (u.gone || u.routing || dist2(u.x, u.z, o.x, o.z) > 100 * 100) continue;
          if (u.side === o.owner) this.cheer(u, 6); else this.morale(u, 4);
        }
      }
      if (o.owner >= 0) this.score[o.owner] += 1;
    }
  }
  strength(side) {
    let a = 0, b = 0;
    for (const u of this.units) {
      if (u.side !== side) continue;
      b += u.n0 * (u.cat === 'art' ? (u.T.rocket ? 3 : 5) : 1) / (u.cat === 'art' ? 1 : 1);
      // A rout that can still rally is half lost: most of those men will be back in the line.
      if (!u.gone) a += u.men.reduce((s, m) => s + (m.alive ? 1 : 0), 0) * (!u.routing ? 1 : u.rallies < 1 && u.cat !== 'art' && u.alive >= u.n0 * 0.3 ? 0.5 : 0);
    }
    return b ? a / b : 0;
  }
  checkEnd() {
    if (this.over) return;
    const s = [this.strength(0), this.strength(1)];
    // A garrison behind its walls holds out longer than an army in the open would.
    const f = this.map.cfg.fort, at = [f && f.side === 0 ? 0.15 : 0.3, f && f.side === 1 ? 0.15 : 0.3];
    if (s[0] < at[0] || s[1] < at[1]) {
      const w = (at[0] === at[1] ? s[0] < s[1] : s[0] / at[0] < s[1] / at[1]) ? 1 : 0;
      this.over = { winner: w, why: `${SIDE_NAME[1 - w]}'s army has broken`, t: this.time };
    } else if (this.time >= this.limit) {
      const owned = [0, 0];
      for (const o of this.map.objectives) if (o.owner >= 0) owned[o.owner]++;
      const w = owned[0] === owned[1] ? (s[0] > s[1] ? 0 : 1) : owned[0] > owned[1] ? 0 : 1;
      this.over = { winner: w, why: `${SIDE_NAME[w]} holds the field at nightfall`, t: this.time };
    }
    if (this.over) this.fx.push({ t: 'end' });
  }
}

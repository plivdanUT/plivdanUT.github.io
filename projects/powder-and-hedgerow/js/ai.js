'use strict';
// The opposing general. Every decision goes through the same order calls as the player.
//
// He works at three levels.
//
// The army. Every few seconds he takes stock: how strong each side is, who holds each objective,
// which way the enemy is moving and how much of the day is left. The side behind on objectives
// has to attack. The side ahead holds what it has once nightfall nears or the balance of strength
// turns against it. His temper, drawn afresh each battle, sets how soon and how hard he presses.
//
// The operation. On the attack he picks a main effort, the objective the enemy holds most weakly
// and is reinforcing least, and takes it in phases. The guns gather on it and the skirmishers go
// forward while the assault battalions wait short of musket range. Then the columns go in. If
// the defence gives way he sends in everything, cavalry and reserve. If the attack is beaten
// off, the battalions fall back to re-form, and he remembers the price and looks for another point.
//
// The battalions. Each has a role: assault, pin (hold the enemy in place with fire), hold an
// objective of ours, guard a flank, or stand in reserve. Holders are sized to the threat, which
// counts troops on their way as well as troops already there. A battalion that tires falls back
// and another takes its place. Enemy troops working round the end of the line find a battalion
// turned to meet them. The Guard waits for a crisis, a break in the enemy line, or the decisive
// moment of an attack that hangs in the balance. Infantry bound from hedge to wall and keep in
// line with their neighbours.
//
// The arms work together. The columns go in together, once most of the assault group stands at
// its start line, not one by one as each arrives. The general names one enemy unit at the point
// of attack and every battalion and battery in reach fires on it. A battalion with nobody in
// front of it goes to fire into the flank of the enemy fighting its neighbour. A battery with no
// infantry by it gets a battalion as escort when enemy horse is about, and skirmishers clear the
// front to the flanks when the assault goes in.
//
// Batteries site themselves together with a view of the main effort, or of the objective most
// under threat, and fire at the densest target there. One cavalry regiment waits off the flank of
// the attack to exploit it, the other shadows the enemy horse. Skirmishers screen the main effort
// and hunt unprotected gun crews.
//
// The order of battle. The battalions fighting for one objective stand in two lines: the first,
// and some forty paces behind it a second covering the intervals, ready to move up through them
// and relieve a battalion that is worn out. Across the army the places are spread so that no two
// battalions stand on one another, and the reserve stands behind the main effort as a third
// line. The army first deploys: it marches up in column and forms its lines on its own side of
// the field before anyone goes forward. The attack goes forward as one: the line's mark moves a few paces ahead of its
// battalions, not ahead of the slowest by a mile and not behind the quickest. Battalions that
// overlap the end of the defence wheel in on its flank. Each army keeps its own drill (see
// DOCTRINE).
//
// How each army fights. France: three deep, attacking with columns of battalions at deploying
// intervals, with the line battalions between them (the ordre mixte), and holding forward on the
// heights. Britain: two deep, attacking in line, and holding back from the crest on the reverse
// slope where there is one, out of sight of the enemy guns. Both keep the second line in column,
// ready to move.
const DOCTRINE = [
  { attack: 'column', mixed: true, second: 'column', gap: 5, colGap: 14, back: 44, slope: 0.3, height: 1.2 },
  { attack: 'line', mixed: false, second: 'column', gap: 4, colGap: 10, back: 40, slope: 1.6, height: 0.5 },
];
// Switches for the tactics under trial, so that each can be compared on against off (MODELS.md,
// iteration 18). counter: the commander's counter-attack plan is carried out, not only held in
// mind. horse: cavalry rides at a square it can reach before it is formed, and stands off a
// formed one to hold it in square for the guns. tidyOrders: keep the reserve out of hopeless
// preparations, keep battery escorts on while horse stays near, and leave flank detachments out
// of the line's span so flanks() does not recall them.
const AI = { counter: true, horse: true, tidyOrders: true };
// Brigades -------------------------------------------------------------------------
// A brigade is a few battalions the general has given a task of their own, carried out on the
// brigade's own axis instead of in the army's line: a march round a flank, say. It knows where it
// assembles and which way it faces there, how wide it stands, where it rallies if the task is
// given up, its deadline, and how far it has got, and it reports each stage. While it exists the
// army's line (frame) and the staff's roles (plan) leave its battalions alone.
class Brigade {
  constructor(gen, task, units, o) {
    this.gen = gen; this.task = task; this.units = units.slice(); this.o = o;
    this.state = 'assemble'; this.t0 = gen.sim.time; this.since = this.t0;
    this.n0 = this.units.reduce((a, u) => a + u.alive, 0);
    this.asm = null; this.dir = 0; this.flank = 0; this.deadline = Infinity;
    // Where it falls back to if the task is given up: where it stood when it was formed.
    this.rally = [this.units.reduce((a, u) => a + u.x, 0) / this.units.length, this.units.reduce((a, u) => a + u.z, 0) / this.units.length];
    this.journal = [];
    for (const u of this.units) { u.ai.brig = this; u.ai.role = task; u.goal = o; u.ai.slotC = null; }
  }
  get live() { return this.units.filter((u) => !u.gone && !u.routing && u.ai && u.ai.brig === this); }
  strength() { return this.live.reduce((a, u) => a + this.gen.weight(u), 0); }
  men() { return this.live.reduce((a, u) => a + u.alive, 0); }
  nerve() { const l = this.live; return l.length ? l.reduce((a, u) => a + u.morale, 0) / l.length : 0; }
  // A new stage, written in the brigade's journal and, with text, in the dispatches.
  stage(state, text) {
    this.state = state; this.since = this.gen.sim.time;
    this.journal.push([Math.round(this.gen.sim.time), state, text || '']);
    if (text) this.gen.say(text);
  }
  // Places for its battalions side by side across its own axis, centred on (x, z), facing dir.
  places(x, z, dir, form, line, kind, gap = 16) {
    const lx = Math.cos(dir), lz = -Math.sin(dir);
    // Left to right as they stand when the places are first given, so that no two battalions
    // cross each other on the way to them. The order is kept while the places stay where they are.
    const key = Math.round(x / 10) + ':' + Math.round(z / 10) + ':' + Math.round(dir * 3);
    if (key !== this.placeKey) { this.placeKey = key; this.rank = this.live.sort((a, b) => (a.x * lx + a.z * lz) - (b.x * lx + b.z * lz)); }
    const live = new Set(this.live), l = this.rank.filter((u) => live.has(u));
    l.forEach((u, i) => {
      const off = (i - (l.length - 1) / 2) * gap;
      const p = this.gen.dry(x + lx * off, z + lz * off, dir);
      u.ai.slot = { u, x: p[0], z: p[1], dir, form, line, w: 12, o: this.o, kind };
    });
  }
  // The share of its battalions standing at their places.
  arrived(r = 10) {
    const l = this.live;
    return l.length ? l.filter((u) => !u.path && u.ai.slot && Math.hypot(u.ai.slot.x - u.x, u.ai.slot.z - u.z) < r).length / l.length : 0;
  }
  // Hands the battalions back to the army's line.
  dissolve(text) {
    // A turning march that came back without attacking is not tried again at once.
    if (this.task === 'turn' && this.state !== 'attack') this.gen.turnCoolT = this.gen.sim.time + 90;
    for (const u of this.units) if (u.ai && u.ai.brig === this) { u.ai.brig = null; u.ai.role = null; u.ai.slotC = null; }
    this.journal.push([Math.round(this.gen.sim.time), 'done', text || '']);
    this.state = 'done';
    if (text) this.gen.say(text);
  }
}

class General {
  // cfg: a decision policy (command.js, POLICY_SPEC) over the defaults; none for the General the
  // game ships (the defaults, or js/learned.js when it is present).
  constructor(sim, side, cfg) {
    this.sim = sim; this.side = side; this.t = 0;
    this.front = side === 0 ? 1 : -1;
    const P = this.pol = Policy.make(cfg);
    // What the staff has computed, for the league's diagnostics.
    this.stats = { playouts: 0 };
    // Temper: near 0 a cautious general, near 1 a bold one.
    this.bold = P.boldLo + P.boldSpan * sim.rand();
    this.opening = 55 + (1 - this.bold) * 55;
    this.planT = 0; this.op = null; this.posture = 'offensive';
    // Brigades with tasks of their own, and the operations journal: why each attack went in,
    // waited or was given up (read by the dev tools).
    this.brigades = []; this.journal = [];
    this.mine = []; this.foes = []; this.obj = []; this.lineDepth = null; this.attackDepth = null;
    this.minX = 0; this.maxX = 0; this.rho = 1; this.held = 0; this.lost = 0;
    this.cost = new Map(); this.seen = new Map(); this.vel = new Map();
    this.flankThreat = null; this.resU = undefined;
    this.sec = new Map(); this.slots = []; this.ext = new Map(); this.mainD = null; this.mem = new Map();
    // Deployment: at least this long, longer for a cautious general, and until the lines stand.
    this.deploying = true; this.deployT = 35 + 25 * (1 - this.bold); this.base = null;
    if (!sim.news) sim.news = [];
    // The commander's head (command.js, MODELS.md M9 and M10): the opponent as he has shown
    // himself, corrections to the forecast's own estimates, the plan in hand with what it
    // expects, the staff's consultation in progress, and the episode being watched.
    this.useCommander = true;
    this.opp = new Opponent(); this.calib = { march: 1, assault: 0, loss: 1, kill: 1, side };
    this.caution = P.cautionBase - P.cautionBold * this.bold;
    this.cplan = null; this.job = null; this.consultT = 0; this.episode = null; this.plans = [];
    // Attacks that failed at each place (put off, beaten off, stalled, or not taken when the plan
    // said it would be), fading over some minutes.
    this.fails = new Map();
    // The coordination of the guns, the horse and the reserve (command.js Coord), when the policy
    // asks for it: the assignment in force for the plan in hand, and the search in progress.
    this.coordA = null; this.cjob = null;
    if (sim && sim.router && sim.router.grid) { sim.router.grid('inf'); sim.router.grid('cav'); sim.router.grid('art'); }
  }
  update(dt) {
    this.t -= dt;
    // The staff works between orders: one forecast every four steps of the battle (about an
    // eighth of a second), so a consultation costs a few ms in a frame now and then rather than a
    // stall every turn. Counted in steps, so a battle replays the same.
    this.stepN = (this.stepN || 0) + 1;
    if (this.job && this.stepN % 4 === 0) Commander.work(this.job, 1);
    // The coordination's search is worked in the steps between, an assignment at a time.
    if (this.cjob && this.stepN % 4 === 2) {
      const u0 = this.cjob.used, fin = Coord.work(this.cjob);
      this.stats.playouts += this.cjob.used - u0;
      if (fin) this.finishCoord();
    }
    if (this.pol.v5Survival && this.stepN % 10 === 0 && !this.sim.over) { this.squareReflex(); this.cavReflex(); }
    if (this.t > 0) return;
    this.t = 2.2;
    const sim = this.sim;
    if (sim.over) return;
    this.picture();
    this.think();
    const changed = this.operation();
    this.planT -= 2.2;
    if (this.planT <= 0 || changed) { this.planT = 18; this.plan(); }
    this.frame();
    this.dress();
    this.brigadeUpdate();
    for (const u of this.mine) {
      if (u.routing) continue;
      if (u.cat === 'inf') this.infantry(u);
      else if (u.cat === 'cav') this.cavalry(u);
      else this.artillery(u);
    }
  }
  // A line for the dispatches shown in watch mode.
  say(text) {
    const n = this.sim.news;
    n.push({ t: this.sim.time, side: this.side, text });
    if (n.length > 24) n.shift();
  }
  // How far forward a point is, along this army's line of advance.
  depth(x, z) { return z * this.front; }
  formed(u) { return u.cat === 'inf' && u.form !== 'skirmish' && !u.routing && !u.garrison; }
  isGuard(u) { return !!u && (u.type === 'guard' || /Guard/.test(u.kind || '')); }
  armedShare(u) {
    if (!u || u.cat !== 'inf' || !u.rallies) return 1;
    let tot = 0, armed = 0;
    for (const m of u.men) if (m.alive && !m.role) { tot++; if (!m.noGun) armed++; }
    return tot ? armed / tot : 1;
  }
  loadedShare(u) {
    if (!u || u.cat !== 'inf') return 0;
    let armed = 0, ready = 0;
    for (const m of u.men) if (m.alive && !m.role && !m.noGun) { armed++; if (m.reloadT <= 1.5) ready++; }
    return armed ? ready / armed : 0;
  }
  // Fighting weight of a unit: men, scaled by nerve. A battery counts for its guns, not its crews.
  weight(u) {
    if (u.routing || u.gone) return 0;
    let w = u.alive * (0.3 + (0.7 * u.morale) / u.T.morale) * (u.cat === 'cav' ? 1.3 : u.cat === 'art' ? 2 : 1);
    if (this.pol && this.pol.v5Survival && u.cat === 'inf' && u.rallies > 0) w *= 0.35 + 0.65 * this.armedShare(u);
    return w;
  }
  q(o) { return this.obj.find((x) => x.o === o); }
  // Sends the reserve on a task: to go in with the attack on o, or to hold o. From then on the
  // order of battle gives it a place for that task (frame), and it is no longer in reserve.
  commit(r, role, o, text) {
    r.ai.committed = true; r.ai.role = role; r.goal = o;
    r.ai.sent = { role, o, t0: this.sim.time, until: this.sim.time + 75 };
    // An order to the reserve is a decision: its new place is taken at once, not after the
    // pause that keeps a place from changing on a passing estimate.
    r.ai.slotC = null; r.ai.slotP = null;
    if (text) this.say(text);
  }
  // The task the reserve was sent on, while it stands: an attack on a place that is still the
  // main effort, or the holding of a place of ours while a real threat remains. Once the task is
  // finished and the Guard is clear of close combat, it re-forms in reserve for the next decisive blow.
  sentOn(u) {
    const s = u.ai && u.ai.sent;
    if (!s) return null;
    let ok;
    if (s.role === 'assault') ok = this.posture !== 'defensive' && !!this.op && this.op.o === s.o;
    else {
      const q = this.q(s.o);
      if (q && (q.theirs > 15 || q.threat > 35)) s.until = Math.max(s.until, this.sim.time + 35);
      const quiet = q && q.theirs < 8 && q.threat < 20 && this.sim.time > (s.t0 || 0) + 25;
      ok = s.o.owner === this.side && this.sim.time < s.until && !quiet;
    }
    if (!ok) {
      u.ai.sent = null;
      if (u === this.resU && u.ai.committed && !u.routing && !u.gone && !u.melee && u.morale > 50 && u.alive > u.n0 * 0.45) {
        const closeFoe = this.foes.some((e) => !e.routing && e.cat !== 'art' && e.form !== 'skirmish' && dist2(e.x, e.z, u.x, u.z) < 45 * 45);
        if (!closeFoe) {
          u.ai.committed = false;
          u.ai.role = null;
          u.goal = null;
        }
      }
    }
    return ok ? s : null;
  }
  // The battalion kept back as the army's reserve, while it is still uncommitted.
  reserveUnit() {
    if (this.resU === undefined) this.resU = this.mine.find((u) => this.formed(u) && this.isGuard(u)) || null;
    const r = this.resU;
    return r && !r.gone && !r.routing && !r.ai.committed ? r : null;
  }
  isReserve(u) { return u === this.resU && !u.ai.committed; }
  // Where the fighting that matters is: the main effort, or else the objective of ours most threatened.
  focusPoint() {
    const op = this.op;
    if (op && op.feint && op.phase === 'prepare' && this.sim.time < op.feintT) return op.feint;
    if (op && op.phase !== 'repulsed') return op.o;
    // The place the commander means to counter-attack at: the second line, the reserve, the
    // guns and the horse gather for it there.
    const cp = AI.counter && !op ? this.commanding() : null;
    if (cp && cp.kind === 'counter') { const o = this.sim.map.objectives[cp.o]; if (o && o.owner === this.side) return o; }
    return this.hot || null;
  }

  // The army -----------------------------------------------------------------
  picture() {
    const sim = this.sim;
    this.mine = sim.units.filter((u) => u.side === this.side && !u.gone);
    this.foes = sim.units.filter((u) => u.side !== this.side && !u.gone);
    for (const u of this.mine) if (!u.ai) u.ai = { cover: null, since: 0, look: 0, crossed: null, role: null };
    this.reserveUnit();
    // How each enemy unit is moving, from where it stood at the last look.
    for (const e of this.foes) {
      const p = this.seen.get(e.id);
      if (p && sim.time - p.t > 0.5) this.vel.set(e.id, [(e.x - p.x) / (sim.time - p.t), (e.z - p.z) / (sim.time - p.t)]);
      this.seen.set(e.id, { x: e.x, z: e.z, t: sim.time });
    }
    const med = (a) => { if (!a.length) return null; const q = [...a].sort((x, y) => x - y); return q[q.length >> 1]; };
    const line = this.mine.filter((u) => this.formed(u) && !this.isReserve(u) && !u.ai.rest);
    this.lineDepth = med(line.map((u) => this.depth(u.x, u.z)));
    // The assault alone sets the pace for dressing: battalions holding ground do not.
    this.attackDepth = med(line.filter((u) => u.ai.role === 'assault').map((u) => this.depth(u.x, u.z)));
    // Flank detachments stand out past the line to meet a flanker and must not widen its ends.
    const span = AI.tidyOrders ? line.filter((u) => u.ai.role !== 'flank') : line;
    const xs = span.length ? span : line;
    if (xs.length) { this.minX = Math.min(...xs.map((u) => u.x)); this.maxX = Math.max(...xs.map((u) => u.x)); }
    this.obj = sim.map.objectives.map((o) => {
      let ours = 0, theirs = 0, threat = 0;
      for (const u of this.mine) if (dist2(u.x, u.z, o.x, o.z) < 55 * 55) ours += this.weight(u);
      for (const e of this.foes) {
        const w = this.weight(e);
        if (!w) continue;
        const d = Math.hypot(e.x - o.x, e.z - o.z);
        if (d < 55) { theirs += w; threat += w; continue; }
        if (d > 115 || e.cat === 'art') continue;
        // Troops further off count too if they are coming this way.
        const v = this.vel.get(e.id);
        if (v && (v[0] * (o.x - e.x) + v[1] * (o.z - e.z)) / d > 0.5) threat += w * 0.7;
      }
      return { o, ours, theirs, threat };
    });
    // The place of ours most threatened. It is kept until another is clearly more so (by a third
    // and a battalion's weight): the second line, the reserve and the horse all stand by it, and
    // went from one place to another and back while two threats were about equal.
    let hot = null;
    for (const q of this.obj) if (q.o.owner === this.side && q.threat > 0 && (!hot || q.threat > hot.threat)) hot = q;
    const cur = this.hot ? this.obj.find((q) => q.o === this.hot && q.o.owner === this.side) : null;
    if (cur && cur.threat > 0) this.hotT = sim.time;
    // It stays the place to watch for half a minute after the threat to it was last seen.
    if (cur && sim.time - (this.hotT || 0) < 30 && (!hot || (hot !== cur && hot.threat < cur.threat * 1.3 + 15))) hot = cur;
    if (hot && hot !== cur) this.hotT = sim.time;
    this.hot = hot ? hot.o : null;
    this.flankThreat = this.flanks();
    // Where the enemy army stands, as one point: the direction a battery's field of fire faces.
    const live = this.foes.filter((e) => !e.routing && e.cat !== 'art');
    this.foeC = live.length ? [live.reduce((s, e) => s + e.x, 0) / live.length, live.reduce((s, e) => s + e.z, 0) / live.length] : null;
    // The two generals redraw their danger maps two seconds apart, so the work never lands on one frame.
    if (this.dangerT === undefined) this.dangerT = sim.time - 4 + this.side * 2;
    if (sim.time - this.dangerT > 4) { this.dangerMap(); this.dangerT = sim.time; }
  }
  // What each cell of the route grid would cost a unit crossing it in enemy fire: the fire of
  // every battalion and battery that can see it and reach it, more from guns at canister range
  // and from a battalion facing it, less in a wood. Enemy horse counts as the threat of a charge.
  dangerMap() {
    const sim = this.sim, R = sim.router, map = sim.map, cw = R.cw, ch = R.ch;
    const d = this.danger || (this.danger = new Float32Array(cw * ch));
    d.fill(0);
    // What each enemy can see is kept until it moves to another cell: a battery that stands
    // still is not traced again every few seconds.
    const cache = this.losCache || (this.losCache = new Map());
    const pt = this._losPt || (this._losPt = { x: 0, z: 0 });
    const cos12 = Math.cos(1.2), W = map.W, H = map.H, mg = map.g;
    const mh = map.h, hw = map.hw, mdeck = map.deck, mob = map.ob, maxX = W - 0.01, maxZ = H - 0.01;
    for (let fi = 0; fi < this.foes.length; fi++) {
      const e = this.foes[fi];
      if (e.routing || e.gone) continue;
      const isArt = e.cat === 'art', isInf = e.cat === 'inf', isCav = !isArt && !isInf;
      let range, f;
      if (isArt) { if (e.form !== 'deployed') continue; range = e.T.range; f = e.guns.length * (e.T.power || 1) * 2; }
      else if (isInf) { range = e.T.range; f = e.alive * (e.T.acc || 0.12) * (e.form === 'skirmish' ? 0.6 : 1) * 0.35; }
      else { if (e.winded > 0) continue; range = 55; f = this.weight(e) * 0.05; }
      const i0 = clamp(((e.x - range) / RC) | 0, 0, cw - 1), i1 = clamp(((e.x + range) / RC) | 0, 0, cw - 1);
      const j0 = clamp(((e.z - range) / RC) | 0, 0, ch - 1), j1 = clamp(((e.z + range) / RC) | 0, 0, ch - 1);
      const key = R.cell(e.x, e.z) * 4 + (e.garrison ? 1 : 0);
      let vis = cache.get(e.id);
      if (!vis) { vis = { key, v: new Int8Array(cw * ch) }; cache.set(e.id, vis); }
      else if (vis.key !== key) { vis.key = key; vis.v.fill(0); }
      const visV = vis.v, ex = e.x, ez = e.z, range2 = range * range, fallK = isArt ? 0.2 : 0.6;
      const ay = isCav ? 0 : map.height(ex, ez) + 2.2;
      const eIn = !isCav && ex >= 0 && ex <= maxX && ez >= 0 && ez <= maxZ;
      const eGar = !!e.garrison;
      const checkArc = isInf && e.form !== 'square', efx = checkArc ? Math.sin(e.dir) : 0, efz = checkArc ? Math.cos(e.dir) : 0;
      const canDist = isArt && e.T.canister ? e.T.canister : 0;
      for (let j = j0; j <= j1; j++) {
        const z = j * RC + RC / 2, dz = z - ez, dz2 = dz * dz;
        const zi = (z < 0 ? 0 : z >= H ? H - 1 : z | 0) * W, rowOff = j * cw;
        for (let i = i0; i <= i1; i++) {
          const x = i * RC + RC / 2, dx = x - ex, d2 = dx * dx + dz2;
          if (d2 > range2) continue;
          const dd = Math.sqrt(d2);
          if (dd > range) continue;
          const id = rowOff + i, xi = x < 0 ? 0 : x >= W ? W - 1 : x | 0;
          if (!isCav && dd > 8) {
            if (!visV[id]) {
              if (eIn && x <= maxX && z <= maxZ) {
                const by = (mdeck[zi + xi] ? map.height(x, z) : mh[(z | 0) * hw + (x | 0)]) + 2;
                const dy = by - ay, n = Math.ceil(dd / 3);
                let ok = true;
                for (let k = 2; k < n - 1; k++) {
                  const t = k / n, px = ex + dx * t, pz = ez + dz * t, py = ay + dy * t;
                  const pxi = px | 0, pzi = pz | 0, fx = px - pxi, fz = pz - pzi;
                  const ci = pzi * W + pxi, o = pzi * hw + pxi;
                  let hy;
                  if (mdeck[ci]) {
                    const dy2 = map.deckY(px, pz);
                    if (dy2 > -1e8) hy = dy2;
                    else {
                      const h0 = mh[o], h1 = mh[o + hw], a0 = h0 + (mh[o + 1] - h0) * fx;
                      hy = a0 + ((h1 + (mh[o + hw + 1] - h1) * fx) - a0) * fz;
                    }
                  } else {
                    const h0 = mh[o], h1 = mh[o + hw], a0 = h0 + (mh[o + 1] - h0) * fx;
                    hy = a0 + ((h1 + (mh[o + hw + 1] - h1) * fx) - a0) * fz;
                  }
                  if (hy > py) { ok = false; break; }
                  if (mob[ci] === OB.BUILDING && !(eGar && (px - ex) * (px - ex) + (pz - ez) * (pz - ez) < 100)) { ok = false; break; }
                }
                visV[id] = ok ? 1 : -1;
              } else {
                pt.x = x; pt.z = z; visV[id] = sim.los(e, pt) ? 1 : -1;
              }
            }
            if (visV[id] < 0) continue;
          }
          // Musketry falls away fast with range. A battery fires at its own rate wherever its
          // target stands in range, so against guns only time in their view, dead ground and
          // canister range count, not passing a little further off.
          let v = f * (1 - fallK * (dd / range));
          if (checkArc && (dd > 1e-9 ? (dx * efx + dz * efz < dd * cos12) : Math.abs(angDiff(e.dir, 0)) > 1.2)) v *= 0.35;
          if (canDist && dd < canDist) v *= 2.5;
          if (mg[zi + xi] === G.WOOD) v *= 0.6;
          d[id] += v;
        }
      }
    }
    // Our own guns' ground: a march goes round a battery in action, not through it, and nobody
    // is posted among the guns.
    const own = this._ownGunCells || (this._ownGunCells = new Set());
    own.clear();
    for (let bi = 0; bi < this.mine.length; bi++) {
      const b = this.mine[bi];
      if (b.cat !== 'art' || b.form !== 'deployed' || b.routing || b.gone) continue;
      const c = Math.cos(b.dir), s = Math.sin(b.dir), hw = b.halfW + 3;
      for (let a = -hw; a <= hw; a += 2) for (let k = -9; k <= 6; k += 2) {
        const x = b.x + a * c + k * s, z = b.z - a * s + k * c;
        if (x >= 0 && z >= 0 && x < W && z < H) own.add(R.cell(x, z));
      }
    }
    for (const id of own) d[id] += 8;
  }
  // Marches a unit to (tx, tz) by the way that costs least: the time the ground takes to cross
  // (roads quick, ploughland, mud and hedges slow) and the enemy fire on the way, weighed by how
  // much this unit should mind it. A line close to the enemy keeps to a straight advance: a line
  // that wheels at every bend gets nowhere.
  march(u, tx, tz, opt = {}, care = 0.6) {
    const sim = this.sim, d = Math.hypot(tx - u.x, tz - u.z);
    if (u.emplaced) return;
    // A march just found to have no way through (Sim.plan) is not ordered again: the unit stays
    // at the nearest place it could reach until the ground changes (a breach) or half a minute
    // has passed.
    const nw = u.noWay;
    if (nw && sim.time - nw.t < 30 && nw.rev === sim.router.rev && Math.hypot(nw.x - tx, nw.z - tz) < 12) return;
    // A place a few paces off is reached by dressing the ranks, not by a march.
    if (!u.path && !this.worth(u, tx, tz)) { if (opt.face !== undefined) u.endDir = opt.face; return; }
    let pts = null;
    if (this.danger && d > 8 && (!(u.form === 'line' && u.cat === 'inf' && d < 30) || this.gunsOnWay(u, tx, tz) || this.waterOnWay(u, tx, tz))) {
      // Guns and horse go through the intervals of the line, not through the battalions: for
      // their road, the ground our formed foot stands on (and is marching to) is marked costly.
      const un = u.cat === 'inf' ? null : this.stampFoot(u);
      const r = sim.router.route(u.cat, u.x, u.z, tx, tz, this.danger, care);
      if (un) for (const id of un) this.danger[id] -= 10;
      if (r && r.length) { pts = r; pts[pts.length - 1] = [tx, tz]; }
    }
    if (!pts) pts = [[tx, tz]];
    // Horse on a long, winding way rides in column and forms line again when it gets there,
    // EXCEPT never start a 3.6s formation change into column while enemy horse is within 95p!
    if (u.cat === 'cav' && u.form === 'line' && pts.length > 2 && d > 40 &&
        !this.foes.some((e) => e.cat === 'cav' && !e.routing && dist2(e.x, e.z, u.x, u.z) < 95 * 95)) sim.orderForm(u, 'column');
    sim.orderMove(u, pts, opt);
    u.ai.route = pts;
  }
  // Whether the straight way to (tx, tz) crosses deep water (so short line moves still route over a bridge/ford).
  waterOnWay(u, tx, tz) {
    const map = this.sim.map;
    for (let k = 1; k <= 5; k++) {
      const x = u.x + ((tx - u.x) * k) / 6, z = u.z + ((tz - u.z) * k) / 6;
      const i = map.idx(x, z);
      if (map.g[i] === G.WATER && !map.deck[i]) return true;
    }
    return false;
  }
  // Whether the straight way to (tx, tz) lies across a battery of ours in action.
  gunsOnWay(u, tx, tz) {
    const dx = tx - u.x, dz = tz - u.z, l2 = dx * dx + dz * dz || 1;
    for (const b of this.mine) {
      if (b === u || b.cat !== 'art' || b.form !== 'deployed' || b.routing) continue;
      const t = clamp(((b.x - u.x) * dx + (b.z - u.z) * dz) / l2, 0, 1);
      if (Math.hypot(u.x + dx * t - b.x, u.z + dz * t - b.z) < b.halfW * 0.8 + u.halfW * 0.8) return true;
    }
    return false;
  }
  // Marks the cells our formed battalions cover, and those of their places, on the danger map.
  // Returns the cells marked, for the caller to clear again.
  stampFoot(u) {
    const R = this.sim.router, map = this.sim.map, cells = new Set();
    const box = (x, z, dir, hw, dep) => {
      const c = Math.cos(dir), s = Math.sin(dir);
      for (let a = -hw; a <= hw; a += 2) for (let k = -dep; k <= dep; k += 2) {
        const px = x + a * c + k * s, pz = z - a * s + k * c;
        if (px >= 0 && pz >= 0 && px < map.W && pz < map.H) cells.add(R.cell(px, pz));
      }
    };
    for (const o of this.mine) {
      if (o === u || !this.formed(o) || o.T.form === 'skirmish') continue;
      const dep = o.form === 'column' ? (o.colFront || 5) + 2 : 4;
      box(o.x, o.z, o.dir, o.halfW + 2, dep);
      const sl = o.ai && o.ai.slot;
      if (sl && Math.hypot(sl.x - o.x, sl.z - o.z) > 8) box(sl.x, sl.z, sl.dir, sl.w / 2 + 2, 4);
    }
    // Not where the unit itself stands or is bound: it must be able to leave and to arrive.
    for (const id of cells) this.danger[id] += 10;
    return cells;
  }
  // Whether a march to (x, z) would get the unit anywhere. A halted column cannot march to a mark
  // inside its own length: the order ends as it is given, and was being given again every turn.
  worth(u, x, z) {
    const d = Math.hypot(x - u.x, z - u.z);
    return d > (u.form === 'column' && u.cat !== 'art' ? (u.colFront || 3) + 3.5 : u.cat === 'inf' ? 4.2 : 2.5);
  }
  // A figure the order of battle is drawn from (how far forward his front stands, which way a
  // place is threatened) is taken as read until it has stood clearly different for three looks
  // running. The line is not redrawn because a picket stepped in and out of a circle on the map.
  steady(key, v, tol, ang = false) {
    const m = this.mem.get(key);
    if (!m) { this.mem.set(key, { v, n: 0 }); return v; }
    if (Math.abs(ang ? angDiff(m.v, v) : v - m.v) <= tol) { m.n = 0; return m.v; }
    if (++m.n >= 3) { m.v = v; m.n = 0; }
    return m.v;
  }
  // The first len paces of a route from where the unit stands, as waypoints.
  cut(u, pts, len) {
    const out = [];
    let px = u.x, pz = u.z, left = len;
    for (const p of pts) {
      const l = Math.hypot(p[0] - px, p[1] - pz);
      if (l >= left) { const k = left / (l || 1); out.push([px + (p[0] - px) * k, pz + (p[1] - pz) * k]); return out; }
      out.push(p); left -= l; px = p[0]; pz = p[1];
    }
    return out;
  }
  // The strongest enemy force past either end of our line, level with it or behind it.
  flanks() {
    if (this.lineDepth === null) return null;
    let best = null;
    for (const e of this.foes) {
      if (e.routing || e.cat === 'art' || e.form === 'skirmish') continue;
      const side = e.x < this.minX - 18 ? -1 : e.x > this.maxX + 18 ? 1 : 0;
      if (!side || this.depth(e.x, e.z) > this.lineDepth + 30) continue;
      let close = false;
      for (const u of this.mine) if (this.formed(u) && dist2(u.x, u.z, e.x, e.z) < 60 * 60) { close = true; break; }
      if (!close) continue;
      const w = this.weight(e);
      if (w > 12 && (!best || w > best.w)) best = { e, w, side };
    }
    return best;
  }
  // Attack or hold. The side behind on objectives must attack. The side ahead holds once
  // nightfall nears or the balance of strength turns against it, and a badly beaten army holds
  // what it can. Once on the defensive he needs a clear change before going back to the attack.
  choosePosture() {
    const sim = this.sim;
    let ours = 0, theirs = 0;
    for (const u of this.mine) ours += this.weight(u);
    for (const e of this.foes) theirs += this.weight(e);
    this.rho = ours / Math.max(1, theirs);
    let held = 0, lost = 0;
    for (const o of sim.map.objectives) { if (o.owner === this.side) held++; else if (o.owner >= 0) lost++; }
    this.held = held; this.lost = lost;
    const left = sim.limit - sim.time, was = this.posture === 'defensive' ? 0.08 : 0;
    if (held === sim.map.objectives.length) return 'defensive';
    // The commander's plan decides, once he has one: attacking plans attack, the rest hold.
    const cp = this.commanding();
    if (cp) return ['assault', 'turn', 'feint'].includes(cp.kind) ? 'offensive' : 'defensive';
    if (held > lost && (left < 180 + 220 * (1 - this.bold) || this.rho < 0.85 + was)) return 'defensive';
    if (held >= lost && this.rho < 0.55 - 0.12 * this.bold + was) return 'defensive';
    // An army close to breaking keeps what it has rather than spend its last battalions,
    // unless it is behind and must gamble.
    if (held >= lost && sim.strength(this.side) < 0.45 + was * 0.5) return 'defensive';
    return 'offensive';
  }

  // The operation ------------------------------------------------------------
  // How good an objective is as the main effort: the enemy thin there and not reinforcing,
  // not far from our line, and not where we were just beaten.
  effortScore(o) {
    const q = this.q(o), inf = this.mine.filter((u) => this.formed(u));
    let cx = o.x, cz = o.z;
    if (inf.length) { cx = inf.reduce((s, u) => s + u.x, 0) / inf.length; cz = inf.reduce((s, u) => s + u.z, 0) / inf.length; }
    const foe = q.theirs + (q.threat - q.theirs) * 0.5;
    return -(foe / (q.ours + 20)) * 40 - Math.hypot(o.x - cx, o.z - cz) * 0.15 - (this.cost.get(o) || 0) + (this.op && this.op.o === o ? 10 : 0);
  }
  pickEffort() {
    const cp = this.commanding();
    if (cp && cp.o !== undefined) {
      const o = this.sim.map.objectives[cp.o];
      if (o && o.owner !== this.side) return o;
    }
    let best = null, bs = -1e9;
    for (const q of this.obj) {
      if (q.o.owner === this.side) continue;
      const v = this.effortScore(q.o);
      if (v > bs) { bs = v; best = q.o; }
    }
    return best;
  }
  // Opens an operation against o: first the guns.
  start(o) {
    const sim = this.sim;
    const guns = this.mine.some((u) => u.cat === 'art' && !u.routing);
    let prep = guns ? this.pol.prepBase + this.pol.prepCaution * (1 - this.bold) : 10;
    if (o.owner < 0) prep = Math.min(prep, 18);
    if (sim.time < this.opening) prep = Math.max(prep, this.opening - sim.time);
    this.op = { o, phase: 'prepare', t0: sim.time, prepT: prep, t1: 0, t2: 0, w0: 0, e0: 1 };
    const cp = this.commanding(), objs = sim.map.objectives;
    if (cp && objs[cp.o] === o) {
      this.op.plan = cp;
      // Concentration as the plan asks, on top of what earlier put-offs have added.
      if (cp.mass) this.mass = { o, n: Math.max(cp.mass, this.mass && this.mass.o === o ? this.mass.n : 0), from: cp.from || 0 };
      // The reserve goes with the attack from the start.
      if (cp.reserve) {
        const r = this.reserveUnit();
        if (r) { this.commit(r, 'assault', o, `${r.name} to go in with the attack on ${o.name}`); this.op.reserveCalled = true; }
      }
      // A feint: the guns and the first show are at the other place, to draw his eyes and his
      // reserves there, for most of the preparation.
      if (cp.kind === 'feint' && objs[cp.f]) { this.op.feint = objs[cp.f]; this.op.feintT = sim.time + prep * 0.75; }
    }
    for (const u of this.mine) if (u.cat === 'art' && u.ai) {
      if (Math.hypot(u.x - o.x, u.z - o.z) > u.T.range * 0.85 || !sim.los(u, o) || this.siteScore(u, u.x, u.z) < -10) u.ai.resite = true;
    }
    this.say(guns ? `the guns open on ${o.name}` : `skirmishers forward against ${o.name}`);
  }
  // The enemy holding an objective: how many units, their mean nerve, and whether any are running.
  defenders(o) {
    let n = 0, m = 0, routing = 0;
    for (const e of this.foes) {
      if (e.cat === 'cav' || dist2(e.x, e.z, o.x, o.z) > 55 * 55) continue;
      if (e.routing) { routing++; continue; }
      n++; m += e.morale;
    }
    return { n, morale: n ? m / n : 100, routing };
  }
  // The share of the assault group standing at its start line: halted within striking distance
  // of the defence, or already at the objective.
  staged() {
    let n = 0, k = 0;
    for (const u of this.mine) {
      if (u.cat !== 'inf' || !this.isAssault(u) || u.routing || u.garrison) continue;
      n++;
      const e = this.nearest(u, (f) => !f.routing), s = u.ai.slot;
      if ((s && !u.path && Math.hypot(s.x - u.x, s.z - u.z) < 9) || (!u.path && e && e.d < u.T.range * 2.1) || dist2(u.x, u.z, this.op.o.x, this.op.o.z) < 45 * 45) k++;
    }
    return n ? k / n : 1;
  }
  // The one enemy unit at the point of attack that everyone in reach should fire on: the
  // shakiest of the defenders, and the nearest to our assault.
  pickFocus(o) {
    const sim = this.sim;
    let best = null, bv = 1e9;
    for (const e of this.foes) {
      if (e.routing || e.cat === 'cav' || dist2(e.x, e.z, o.x, o.z) > 60 * 60) continue;
      let v = e.morale + (e.form === 'skirmish' ? 40 : 0) + Math.hypot(e.x - o.x, e.z - o.z) * 0.3;
      if (this.pol.v5Tactics && (e.form === 'square' || sim.pointCover(e.x, e.z, o.x, o.z, false) < 0.72)) v -= 12;
      if (v < bv) { bv = v; best = e; }
    }
    return best;
  }
  // The assault battalions: their weight and their mean nerve.
  group() {
    let w = 0, m = 0, n = 0;
    for (const u of this.mine) {
      if (u.cat !== 'inf' || !this.isAssault(u)) continue;
      w += this.weight(u); m += u.morale * u.alive; n += u.alive;
    }
    return { w, morale: n ? m / n : 100 };
  }
  // Runs the main effort through its phases: prepare, assault, then exploit or fall back.
  // Returns true when the battalions' roles need redoing.
  operation() {
    const sim = this.sim;
    for (const [k, v] of this.cost) this.cost.set(k, v * 0.97);
    if (this.pol.v5OpTempo && this.deploying) {
      const L1 = (this.line1 || []).filter((u) => !u.gone && !u.routing);
      if (L1.length) {
        let closeE = 0;
        for (const e of this.foes) {
          if (e.routing || e.cat !== 'inf' || e.form === 'skirmish') continue;
          if (L1.some((u) => dist2(e.x, e.z, u.x, u.z) < 55 * 55)) closeE++;
        }
        if (closeE >= 3) {
          this.deploying = false; this.planT = 0;
          this.consultT = Math.min(this.consultT, sim.time + 4);
          this.say('meets the enemy advance');
        }
      }
    }
    const was = this.posture, key = this.held + ':' + this.lost;
    // The posture is settled before the army deploys and not re-chosen while it is deploying.
    let want = this.choosePosture();
    if (this.deploying && this.postureT !== undefined && !this.commanding()) want = was;
    if (this.postureT === undefined) this.postureT = sim.time;
    // A change of posture stands for half a minute unless an objective changes hands.
    if (want !== was && (sim.time - (this.postureT || -99) > 30 || key !== this.held + ':' + this.lost)) { this.posture = want; this.postureT = sim.time; }
    let changed = was !== this.posture;
    if (changed) this.say(this.posture === 'defensive' ? 'goes over to the defensive' : 'goes over to the attack');
    if (this.commitReserve()) changed = true;
    if (this.posture === 'defensive') {
      if (this.op) { this.op = null; changed = true; }
      if (this.counterStroke()) changed = true;
      return changed;
    }
    this.ctr = null;
    let op = this.op;
    if (op && op.o.owner === this.side) {
      // A place taken is made good before the next is tried: the assault battalions stand on it
      // and face the enemy's counter-attack, the guns come up, the second line closes up. The
      // next main effort waits until it has been held a while.
      this.say(`${op.o.name} is taken`);
      this.consolT = sim.time + 25 + 20 * (1 - this.bold);
      this.op = op = null;
      changed = true;
    }
    if (!op && sim.time < (this.consolT || 0)) return changed;
    // Until the commander has his first plan there is no main effort: the army draws up its line
    // and waits for it (but not for ever, should the staff be slow).
    if (!op && this.useCommander && !this.cplan && sim.time < this.deployT + 45) return changed;
    if (!op) {
      const o = this.pickEffort();
      if (!o) return changed;
      this.start(o);
      return true;
    }
    const q = this.q(op.o), def = this.defenders(op.o), grp = this.group(), now = sim.time, P = this.pol;
    op.focus = this.pickFocus(op.o);
    if (op.phase === 'prepare' && !this.deploying) {
      // Before the columns go in, he may still switch to a point that has become clearly better.
      const alt = this.pickEffort();
      // Under the commander the objective is his: a change of plan takes effect at once (he changes
      // his mind only on two consultations running), and the General does not switch on his own.
      const cpo = this.commanding() && this.commanding().o !== undefined ? sim.map.objectives[this.commanding().o] : null;
      if (alt && alt !== op.o && cpo === alt) { this.start(alt); return true; }
      if (alt && alt !== op.o && !cpo && now - op.t0 > 30 && now > (this.switchT || 0) && this.effortScore(alt) > this.effortScore(op.o) + 35) { this.switchT = now + 60; this.start(alt); return true; }
      // What the columns wait for. Each requirement is met, dropped when its deadline passes
      // (the attack goes without it), or failed (the attack is put off):
      //   staged  most of the frontal force at its start line
      //   guns    the preparation is telling: the defenders' nerve has fallen, not merely time passed
      //   turn    the turning column, if one was sent, in position on the flank
      //   odds    usable strength at least 1.4 to 1 at the point of attack, or a shaken defence
      const age = now - op.t0, U = this.usable(op), ready = this.staged();
      op.U = U;
      const shaken = def.n && def.morale < 48;
      if (op.def0 === undefined) op.def0 = def.n ? def.morale : 0;
      if (!op.reqs) op.reqs = {};
      const R = op.reqs;
      const mark = (k, ok, until, late) => {
        if (R[k] && R[k] !== 'pending') return;
        if (ok) { R[k] = 'met'; this.note(op, k, 'met at ' + Math.round(age) + ' s'); }
        else if (age > until) { R[k] = late; this.note(op, k, late + ' at ' + Math.round(age) + ' s'); }
        else R[k] = 'pending';
      };
      // Once per main effort, look for an open flank to turn while the guns do their work.
      if (!op.turnTried && age > 6 && now > (this.turnCoolT || 0)) {
        op.turnTried = true;
        // Under the commander, a turning movement is sent only when the plan is one, round the
        // flank it names.
        const cp = op.plan, want = cp ? (cp.kind === 'turn' ? cp.flank : 0) : null;
        const p = this.brigadeFor(op, 'turn') || want === 0 ? null : this.planTurn(op, want);
        if (p) this.startTurn(op, p);
        else this.note(op, 'turn', 'no open flank to turn');
      } else if (P.v5OpTempo && op.turnTried && !op.turnRetry && age > 25 && !this.brigadeFor(op, 'turn') && now > (this.turnCoolT || 0)) {
        op.turnRetry = true;
        const cp = op.plan, want = cp ? (cp.kind === 'turn' ? cp.flank : 0) : null;
        const p = want === 0 ? null : this.planTurn(op, want);
        if (p) this.startTurn(op, p);
      }
      const B = this.brigadeFor(op, 'turn');
      // Tempo: waiting has a price (the defender reinforces and recovers, the day runs out), so
      // the odds demanded ease from 1.4 to 1.1 over the minute after the preparation, and the
      // attack is put off only if even then it would go in outnumbered.
      // Under the commander's plan the forecast has weighed the attack, but the General still wants
      // superiority at the point (1.25 to 1, easing to 1.1): attacks at about even odds on open
      // ground were costly failures the forecast did not foresee (MODELS.md, iteration 10). A
      // put-off sends the commander back to his plans, and is remembered.
      // (The odds asked, their easing and the staging are the policy's: POLICY oddsNew, oddsDrop,
      // oddsEase, stageFrac, stageWait, stallAfter. The forecast reads the same odds.)
      const urgency = clamp((age - op.prepT) / P.oddsEase, 0, 1), need = op.plan ? P.oddsNew - P.oddsDrop * urgency : 1.4 - 0.3 * urgency;
      mark('staged', ready >= P.stageFrac, op.prepT + P.stageWait, 'dropped');
      mark('guns', !def.n || def.morale <= op.def0 - 8 || shaken, op.prepT + 10, 'dropped');
      mark('turn', !B || B.state === 'ready' || B.state === 'withdraw', B ? B.deadline - op.t0 : 0, 'dropped');
      // Live odds check: never latches 'met' early while the enemy is still marching up (which
      // previously dead-locked massEscalated, reserveCalled, and put-off). Only deadline failure latches.
      // Exception: if the objective is undefended (def.n === 0 and overwhelming usable ratio), don't
      // waste 40s bombarding empty ground while enemy reinforcements march in.
      const enemyNear = U.theirs > 0 || def.n > 0;
      const undefended = def.n === 0 && U.ours > 0 && U.theirs < U.ours * 0.45;
      const oddsNow = !enemyNear ? U.ours > 0 : (U.ours >= U.theirs * (shaken ? Math.min(need, 0.85) : need));
      if (R.odds !== 'failed') {
        if (age < op.prepT && !undefended && R.guns !== 'met' && op.o.owner >= 0) R.odds = 'pending';
        else if (oddsNow) {
          if (R.odds !== 'met') this.note(op, 'odds', 'met at ' + Math.round(age) + ' s');
          R.odds = 'met';
        } else if (age > op.prepT + P.oddsEase) {
          R.odds = 'failed';
          this.note(op, 'odds', 'failed at ' + Math.round(age) + ' s');
        } else {
          R.odds = 'pending';
        }
      }
      // Escalate mass in-place once before resorting to the reserve or putting off the attack.
      if (P.v5OpTempo && R.odds === 'pending' && age > op.prepT + 15 && !op.massEscalated && U.ours < U.theirs * need) {
        op.massEscalated = true;
        const curM = this.mass && this.mass.o === op.o ? this.mass : null;
        this.mass = { o: op.o, n: Math.min(3, (curM ? curM.n : 0) + 1), from: curM ? curM.from || 0 : 0 };
        R.staged = 'pending';
        this.planT = 0; changed = true;
        this.note(op, 'odds', `escalating mass to ${this.mass.n}: usable ${U.ours.toFixed(0)} against ${U.theirs.toFixed(0)}`);
      }
      // Short of the odds, the reserve is brought up once if it can reach the eased odds floor,
      // and otherwise left in hand for the attack to be put off.
      if (R.odds === 'pending' && age > op.prepT + 30 && !op.reserveCalled) {
        const r = this.reserveUnit();
        const floor = op.plan ? P.oddsNew - P.oddsDrop : 1.1;
        if (r && U.ours + this.weight(r) >= U.theirs * floor) {
          op.reserveCalled = true;
          this.commit(r, 'assault', op.o, `${r.name} brought up for the attack on ${op.o.name}`);
          this.note(op, 'odds', `reserve brought up, usable ${U.ours.toFixed(0)} against ${U.theirs.toFixed(0)}`);
          return true;
        }
      }
      if (R.odds === 'failed') {
        this.cost.set(op.o, (this.cost.get(op.o) || 0) + 25);
        this.failed(op.o, false, P.v5OpTempo ? 0.35 : 1);
        this.say(`the attack on ${op.o.name} is put off`);
        this.planFailed();
        this.mass = { o: op.o, n: Math.min(3, (this.mass && this.mass.o === op.o ? this.mass.n : 0) + 1) };
        this.note(op, 'put off', `usable ${U.ours.toFixed(0)} against ${U.theirs.toFixed(0)}`);
        if (B) this.holdBrigade(B);
        this.op = null;
        // The next main effort is opened in the same breath: a turn with none at all sent the
        // whole line forward to pin and back again to its start line.
        const nx = this.pickEffort();
        if (nx) this.start(nx);
        return true;
      }
      // Go when everything is met or dropped and the odds still hold. A defence that is already
      // shaken invites an earlier blow, but only from a force near its strength that is mostly
      // at its start line, and not while a turning column is about to arrive.
      // The conditions are checked as they stand now, not as they once stood: a column that was
      // ready may have been driven off, odds that were good may have turned. Only the guns'
      // effect is an event, done once done.
      const turnOk = !B || B.state === 'ready' || B.state === 'withdraw' || R.turn === 'dropped';
      const stagedOk = ready >= P.stageFrac || R.staged === 'dropped';
      const settled = U.ours > 0 && stagedOk && R.guns !== 'pending' && turnOk && R.odds === 'met' && U.ours >= U.theirs * need;
      const turnWait = !!(B && B.state === 'assemble' && now < B.deadline);
      const early = shaken && U.ours >= U.theirs * 0.85 && ready >= 0.5 && !turnWait;
      const oppLaunch = P.v5OpTempo
        ? (U.theirs < U.ours * 0.45 && ready >= 0.45) ||
          (!turnWait && ((def.n === 0 && U.theirs < U.ours * 0.5) || U.theirs < U.ours * 0.55 || (def.routing > 0 && U.theirs < U.ours * 0.85)) && ready >= 0.45)
        : (U.theirs < U.ours * 0.45 && ready >= 0.5);
      const turnSync = P.v5OpTempo && !!B && B.state === 'ready' && ready >= 0.5 && U.ours >= U.theirs * (need * 0.9);
      const defInCover = this.foes.some((e) => !e.routing && e.cat === 'inf' && dist2(e.x, e.z, op.o.x, op.o.z) < 55 * 55 && (e.garrison || sim.pointCover(e.x, e.z, op.o.x, op.o.z - this.front * 40, false) < 0.78));
      const floorOk = U.ours > 0 && U.ours >= U.theirs * Math.max(defInCover ? 0.9 : 1.0, need * 0.85) && ready >= P.stageFrac * 0.75;
      const staffNo = !!(op.plan && this.cplan && this.cplan.expect && this.cplan.expect.end && this.cplan.expect.end.owner !== this.side && this.cplan.score < 0);
      const emptyTake = !turnWait && def.n === 0 && U.ours > 0 && (
        (U.theirs < U.ours * 0.45 && ready >= 0.45) ||
        (op.o.owner < 0 && U.ours >= U.theirs * 1.15 && ready >= 0.6)
      );
      const bypass = emptyTake || (!staffNo && floorOk && (early || oppLaunch || turnSync));
      // A preparation that has run on long past its time without the attack going in is stalled.
      if (!settled && !bypass && age > op.prepT + P.stallAfter && !(B && B.state === 'assemble')) {
        this.cost.set(op.o, (this.cost.get(op.o) || 0) + 20);
        this.failed(op.o, false, P.v5OpTempo ? 0.35 : 1);
        this.say(`the attack on ${op.o.name} is put off`);
        this.planFailed();
        this.mass = { o: op.o, n: Math.min(3, (this.mass && this.mass.o === op.o ? this.mass.n : 0) + 1) };
        this.note(op, 'put off', `preparation stalled: usable ${U.ours.toFixed(0)} against ${U.theirs.toFixed(0)}`);
        if (B) this.holdBrigade(B);
        this.op = null;
        // The next main effort is opened in the same breath: a turn with none at all sent the
        // whole line forward to pin and back again to its start line.
        const nx = this.pickEffort();
        if (nx) this.start(nx);
        return true;
      }
      if (settled || bypass) {
        if (R.odds === 'pending' && U.ours >= U.theirs * Math.max(0.9, need * 0.85)) R.odds = 'met';
        op.phase = 'assault'; op.t1 = now; op.w0 = grp.w; op.e0 = Math.max(q.theirs, 1);
        this.say(op.e0 < 25 ? `advances on ${op.o.name}` : `columns forward against ${op.o.name}`);
        this.note(op, 'assault', `${settled ? 'requirements met' : turnSync ? 'turning column ready' : early ? 'defence shaken' : 'place nearly empty'}: usable ${U.ours.toFixed(0)} against ${U.theirs.toFixed(0)}, arrival spread ${Math.round(U.spread)} s`);
        if (B && B.state === 'ready') B.stage('attack', 'the turning column goes in on the flank');
        return true;
      }
    } else if (op.phase === 'assault') {
      const t = now - op.t1;
      // A place with next to nobody in it is simply occupied: there is no defence to break.
      // (When the defence is giving way and when the attack is beaten off are the policy's, and the
      // forecast's follow-up reads the same: exploitGive, breakW, breakMor, breakHeld.)
      if (op.e0 >= 25 && t > 8 && (q.theirs < op.e0 * P.exploitGive || (def.routing && q.theirs < q.ours * 0.6))) {
        op.phase = 'exploit'; op.t2 = now;
        this.say(`the enemy at ${op.o.name} is giving way`);
        return true;
      }
      if (t > 15 && (grp.w < op.w0 * P.breakW || grp.morale < P.breakMor) && q.theirs > op.e0 * P.breakHeld) {
        op.phase = 'repulsed'; op.t2 = now;
        this.cost.set(op.o, (this.cost.get(op.o) || 0) + 35);
        this.failed(op.o);
        this.say(`the attack on ${op.o.name} is beaten off`);
        return true;
      }
      if (t > 200) {
        this.cost.set(op.o, (this.cost.get(op.o) || 0) + 20);
        this.failed(op.o);
        this.say(`the attack on ${op.o.name} has stalled`);
        this.op = null;
        return true;
      }
    } else if (op.phase === 'exploit') {
      // A counter-attack has come in: back to a straight fight for the place.
      if (q.theirs > q.ours * 1.1 && now - op.t2 > 10) {
        op.phase = 'assault'; op.t1 = now; op.w0 = grp.w; op.e0 = Math.max(q.theirs, 1);
        return true;
      }
    } else if (op.phase === 'repulsed' && now - op.t2 > 30) {
      this.op = null;
      return true;
    }
    return changed;
  }
  // The counter-attack. The commander's plan 'counter' at a place of ours is to let him come on
  // to it and strike while he is disordered by his own attack. The forecast has always played it
  // so (the nearest battalion and the reserve go in after half a minute), and the army only
  // stood on the defensive. Now: when he is on the place in some strength and either wavering
  // or outweighing its holders, the reserve is sent to it and the second line behind it comes
  // up through the intervals and goes in with the bayonet as an attack does (see countering).
  // It lasts until he is driven off, or seventy-five seconds.
  counterStroke() {
    const sim = this.sim, now = sim.time, cp = AI.counter ? this.commanding() : null;
    const o = cp && cp.kind === 'counter' ? sim.map.objectives[cp.o] : null;
    if (this.ctr) {
      const q = this.q(this.ctr.o);
      if (this.ctr.o !== o || o.owner !== this.side || now - this.ctr.t0 > 75 || (q && q.theirs < 10 && now - this.ctr.t0 > 10)) {
        this.note(null, 'counter', `over after ${Math.round(now - this.ctr.t0)} s at ${this.ctr.o.name}`);
        this.ctr = null;
        return true;
      }
      return false;
    }
    if (!o || o.owner !== this.side || this.deploying) return false;
    // (He must have come on to the place itself, within thirty paces or so of it: at musket
    // range he is still in good order, and a counter-attack then is only a sortie into his fire.)
    const q = this.q(o);
    let on = 0, nerve = 0, n = 0;
    for (const e of this.foes) { if (e.routing || e.cat === 'cav' || dist2(e.x, e.z, o.x, o.z) > 32 * 32) continue; on += this.weight(e); nerve += e.morale; n++; }
    const his = { morale: n ? nerve / n : 100 };
    if (!q || on <= 20 || !(his.morale < 58 || on > q.ours * 0.8)) return false;
    this.ctr = { o, t0: now };
    const r = this.reserveUnit();
    if (r) this.commit(r, 'hold', o);
    this.say(`counter-attacks at ${o.name}${r ? ' with ' + r.name : ''}`);
    this.note(null, 'counter', `at ${o.name}: his ${Math.round(on)} on the place against our ${Math.round(q.ours)}, his nerve ${Math.round(his.morale)}`);
    return true;
  }
  // Whether this battalion is part of a counter-attack going in: the reserve sent to the place,
  // and the battalions of the second line that have come up for it.
  countering(u) {
    const c = this.ctr;
    return !!c && !!u.ai && u.goal === c.o && (u === this.resU || !!(u.ai.slot && u.ai.slot.ctr));
  }
  // Sends in the reserve: to an objective of ours about to be lost, to finish a break in the
  // enemy line, at the decisive moment of an attack that hangs in the balance, or late in a day
  // that is going badly.
  commitReserve() {
    const r = this.reserveUnit();
    if (!r) return false;
    const sim = this.sim, op = this.op;
    let goal = null, role = 'assault', text = '';
    // Kept back while the army deploys, and then for a real crisis: the enemy actually at one of
    // our places in more strength than its holders, not merely marching toward it.
    if (this.deploying || sim.time < 60) return false;
    const cp = this.commanding(), ctr = cp && cp.kind === 'counter' ? sim.map.objectives[cp.o] : null;
    const crises = this.obj.filter((q) => q.o.owner === this.side && q.theirs > 25 && (q.theirs > q.ours * 1.1 + 10 || (q.o === ctr && q.theirs > q.ours * 0.6)));
    let crisis = crises[0] || null;
    if (crises.length > 1) {
      if (this.pol && this.pol.v5OpTempo) {
        // Weight each simultaneous crisis by its deficit minus a moderate column-march time
        // penalty (0.6 fighting weight per second, ~0.24/pace for Guard) so nearby contested
        // points outrank similarly serious distant ones while severe distant crises still win.
        const colSpd = ((r.T && r.T.speed) || 2.2) * 1.14;
        const score = (q) => (q.theirs - q.ours) - (Math.hypot(q.o.x - r.x, q.o.z - r.z) / colSpd) * 0.6;
        crises.sort((a, b) => (score(b) - score(a)) || ((b.theirs - b.ours) - (a.theirs - a.ours)));
      } else {
        crises.sort((a, b) => (b.theirs - b.ours) - (a.theirs - a.ours));
      }
      crisis = crises[0];
    }
    // The coordination's release rule for the reserve: kept for a crisis only, or sent at the
    // first sign of the defence wavering.
    const cn = this.coordNow(), rm = cn ? cn.A.reserve : 'auto';
    if (rm === 'hold' && !crisis) return false;
    if (rm === 'early' && !crisis && op && op.phase === 'assault' && sim.time - op.t1 > 20 && this.defenders(op.o).morale < this.pol.resMor + 10) { this.commit(r, 'assault', op.o, `${r.name} thrown in at ${op.o.name}`); return true; }
    if (crisis) { goal = crisis.o; role = 'hold'; text = `${r.name} sent to hold ${goal.name}`; }
    else if (op && op.phase === 'exploit') { goal = op.o; text = `${r.name} go in at ${op.o.name}`; }
    else if (op && op.phase === 'assault') {
      const t = sim.time - op.t1;
      if ((t > 50 - 25 * this.bold && this.defenders(op.o).morale < this.pol.resMor) || t > 120) { goal = op.o; text = `${r.name} thrown in at ${op.o.name}`; }
    }
    if (!goal && op && sim.limit - sim.time < 200 && this.held <= this.lost) { goal = op.o; text = `${r.name} thrown in at ${op.o.name}`; }
    if (!goal) return false;
    this.commit(r, role, goal, text);
    return true;
  }
  // The detachments and the horse. A battalion of the line gets its work from the order of battle
  // (duties, frame) and from nowhere else: one owner for each battalion's task. Here a battalion
  // is taken out of the line for a task of its own (to face a force working round the flank, to
  // stand by a battery that enemy horse threatens) or returned to it, and each cavalry regiment
  // is given its job.
  plan() {
    const sim = this.sim, defensive = this.posture === 'defensive';
    // The detachments of the last look return to the line unless they are detached again.
    const was = new Map();
    for (const u of this.mine) if (u.ai && (u.ai.role === 'flank' || u.ai.role === 'escort')) { was.set(u, u.ai.role); u.ai.role = null; u.ai.post = null; }
    const free = new Set(this.mine.filter((u) => this.formed(u) && u.T.form !== 'skirmish' && !u.ai.rest && !u.ai.brig && !u.post && !this.isReserve(u) && !this.sentOn(u)));
    const detach = (u, role, post) => {
      if (was.get(u) !== role) this.say(role === 'flank' ? `${u.name} wheel to meet ${post.e.name} on the flank` : `${u.name} sent to guard the guns`);
      u.ai.role = role; u.ai.post = post; free.delete(u);
    };
    // A battalion turned to face anyone working round the end of the line, while the line can
    // spare one: it keeps two battalions at the least (one on the defensive).
    const ft = this.flankThreat;
    if (ft && free.size > (defensive ? 1 : 2)) {
      const e = ft.e;
      let f = null, fd = 1e12;
      for (const u of free) { const d = dist2(u.x, u.z, e.x, e.z) + (u === this.resU ? 3600 : 0); if (d < fd) { fd = d; f = u; } }
      fd = dist2(f.x, f.z, e.x, e.z);
      const d = Math.sqrt(fd) || 1, k = Math.min(16, d * 0.4);
      const p = sim.openNear(f.x + ((e.x - f.x) / d) * k, f.z + ((e.z - f.z) / d) * k) || [f.x, f.z];
      detach(f, 'flank', { x: p[0], z: p[1], dir: Math.atan2(e.x - p[0], e.z - p[1]), e });
    }
    // Escorts: a battery with no infantry of ours beside it, while enemy horse is about, gets a
    // battalion to stand by it. Not one of the attack: the nearest of the second line, or else of
    // the first (which is worth forty paces more of march to leave where it is).
    const ehorse = this.foes.filter((e) => e.cat === 'cav' && !e.routing);
    if (ehorse.length) {
      const first = new Set(this.line1 || []);
      let escorts = 0;
      for (const b of this.mine) {
        if (b.cat !== 'art' || b.routing || !free.size) continue;
        // Economy of force: never strip a second line battalion into escort duty when the fighting line is thin.
        if (escorts >= 1 && free.size <= 4) break;
        // A battalion just cleared from escort duty does not count as already covering the guns
        // until it has been kept on as an escort again. Adjacent batteries within 42p share cover.
        if (this.mine.some((o) => this.formed(o) && !(AI.tidyOrders && was.get(o) === 'escort' && o.ai.role !== 'escort') &&
            (dist2(o.x, o.z, b.x, b.z) < 42 * 42 || (o.ai && o.ai.role === 'escort' && o.ai.post && dist2(o.ai.post.x, o.ai.post.z, b.x, b.z) < 42 * 42)))) continue;
        const c = ehorse.reduce((a, e) => (dist2(e.x, e.z, b.x, b.z) < dist2(a.x, a.z, b.x, b.z) ? e : a));
        if (dist2(c.x, c.z, b.x, b.z) > 130 * 130) continue;
        let u = null, bv = 1e9;
        for (const q of free) {
          if (q.ai.role === 'assault') continue;
          const v = Math.hypot(q.x - b.x, q.z - b.z) + (first.has(q) ? 40 : 0) + (this.isGuard(q) ? 80 : 0) - (was.get(q) === 'escort' ? 25 : 0);
          if (v < bv) { bv = v; u = q; }
        }
        if (!u || dist2(u.x, u.z, b.x, b.z) > 80 * 80) continue;
        // Post the escort off to the threatened flank/rear-flank of the battery, never on top of its guns!
        const lx = Math.cos(b.dir), lz = -Math.sin(b.dir);
        const side = (c.x - b.x) * lx + (c.z - b.z) * lz >= 0 ? 1 : -1;
        const standOff = (b.halfW || 12) + (u.halfW || 8) + 6;
        const rawX = clamp(b.x + lx * side * standOff - Math.sin(b.dir) * 6, 8, sim.map.W - 8);
        const rawZ = clamp(b.z + lz * side * standOff - Math.cos(b.dir) * 6, 8, sim.map.H - 8);
        const ep = this.dry(rawX, rawZ, Math.atan2(c.x - rawX, c.z - rawZ));
        detach(u, 'escort', { x: ep[0], z: ep[1], dir: Math.atan2(c.x - ep[0], c.z - ep[1]), e: c });
        escorts++;
      }
    }
    // Cavalry: the regiment nearest the fighting that matters strikes beside it, the other
    // watches the enemy horse.
    const fo = this.focusPoint();
    const cav = this.mine.filter((u) => u.cat === 'cav' && !u.routing);
    const ecavFresh = this.foes.filter((e) => e.cat === 'cav' && !e.routing && e.winded <= 0);
    if (fo) cav.sort((a, b) => (dist2(a.x, a.z, fo.x, fo.z) - (a.ai.role === 'strike' ? 900 : 0)) - (dist2(b.x, b.z, fo.x, fo.z) - (b.ai.role === 'strike' ? 900 : 0)));
    // Greedily assign shadowers only until they cover enemy fresh horse; free surplus regiments to strike!
    let needShadow = ecavFresh.reduce((a, e) => a + this.cavPower(e), 0) * 0.9;
    cav.forEach((u, i) => {
      if (i > 0 && needShadow > 0 && !this.pol.cavStrike) { u.ai.role = 'counter'; needShadow -= this.cavPower(u); }
      else u.ai.role = 'strike';
    });
    // The coordination's scripts for the horse, where it has given one.
    const c = this.coordNow();
    if (c) for (const u of cav) { const sc = c.A.horse[u.id]; if (sc === 'strike' || sc === 'hold') u.ai.role = sc; else if (sc === 'shadow') u.ai.role = 'counter'; }
  }
  // The coordination ---------------------------------------------------------------
  // The assignment in force, if it was made for the plan in hand.
  coordNow() {
    const c = this.coordA, cp = this.commanding();
    return c && cp && c.key === Plans.key(cp) ? c : null;
  }
  // Where the guns prepare: the place the coordination gives them, or the fighting that matters.
  gunFocus() {
    const c = this.coordNow();
    if (c && c.A.guns >= 0) { const o = this.sim.map.objectives[c.A.guns]; if (o) return o; }
    return this.focusPoint();
  }
  // Begins the search for an assignment for the plan in hand, from the one in force if it was
  // made for this plan (a change must then beat it by Coord.margin), or else from the plain one.
  startCoord(caution) {
    if (this.pol.coord !== 'greedy' || !this.cplan) return;
    const sim = this.sim, S = Forecast.fromSim(sim), plan = this.cplan.plan;
    S.prep = [0, 0]; S.prep[this.side] = this.prepLeft(); S.prep[1 - this.side] = 30;
    S.pol = [this.pol, this.pol];
    this.dutyTable(S);
    const A = Coord.base(S, this.side), was = this.coordA && this.coordA.key === Plans.key(plan) ? this.coordA.A : null;
    if (was) { A.guns = was.guns; A.reserve = was.reserve; for (const id in A.horse) if (was.horse[id]) A.horse[id] = was.horse[id]; }
    const A0 = Coord.legal(S, this.side, plan, A) ? A : Coord.base(S, this.side);
    this.cjob = Coord.job(S, this.side, plan, this.opp, this.calib, caution, A0, this.pol.coordBudget * 6);
    this.cjob.key = Plans.key(plan);
  }
  finishCoord() {
    const J = this.cjob, sim = this.sim;
    this.cjob = null;
    if (!this.cplan || Plans.key(this.cplan.plan) !== J.key) return;
    const was = this.coordA && this.coordA.key === J.key ? Coord.key(this.coordA.A) : null;
    this.coordA = { key: J.key, A: J.best, v: J.bestV, v0: J.v0, t: sim.time };
    const k = Coord.key(J.best);
    if (k !== was) {
      this.note(null, 'coord', `${k} for ${J.key}: ${Math.round(J.bestV)} against ${Math.round(J.v0)} as it was (${J.used} playouts)`);
      const fo = this.gunFocus();
      for (const u of this.mine) if (u.cat === 'art' && u.ai) {
        if (!fo || Math.hypot(u.x - fo.x, u.z - fo.z) > u.T.range * 0.85 || !sim.los(u, fo) || this.siteScore(u, u.x, u.z) < -10) u.ai.resite = true;
      }
    }
  }

  // Whether enemy unit e is coming at our unit u: charging it, or moving and closing on it.
  coming(e, u) {
    if (e.order === 'charge' && e.tgt === u) return true;
    const v = this.vel.get(e.id);
    if (!v) return false;
    const dx = u.x - e.x, dz = u.z - e.z, d = Math.hypot(dx, dz) || 1;
    return (v[0] * dx + v[1] * dz) / d > 0.6;
  }
  // The commander ---------------------------------------------------------------
  // An attack the plan called for could not be mounted (put off): the plan has failed its own
  // premise, so it is off course and reconsidered at once.
  planFailed() {
    if (!this.cplan) return;
    this.cplan.off = true;
    if (!this.job) this.consultT = 0;
  }
  // How long before an attack ordered now would go in: the preparation still to run on the
  // attack in hand, or a whole one (guns, then staging) for a new one.
  prepLeft() {
    const op = this.op, now = this.sim.time;
    if (op && op.phase !== 'prepare') return 0;
    if (op) return Math.max(5, op.t0 + op.prepT + 15 - now);
    const guns = this.mine.some((u) => u.cat === 'art' && !u.routing);
    return (guns ? this.pol.prepBase + this.pol.prepCaution * (1 - this.bold) : 10) + 15;
  }
  // An attack on o has failed: remembered for some minutes (see think).
  // (One failure is counted once. The General's own verdict on an attack, beaten off or put
  // off, always counts. The commander's finding at his horizon that the place was not taken as
  // forecast does not count again when the General has already marked a failure there within
  // that horizon: it is the same event seen a second time.)
  failed(o, finding = false, weight = 1) {
    if (!o) return;
    const now = this.sim.time, at = this.failAt || (this.failAt = new Map());
    if (finding && at.has(o) && now - at.get(o) < Commander.horizon) return;
    at.set(o, now);
    this.fails.set(o, (this.fails.get(o) || 0) + weight);
  }
  // The plan in force, if the commander has one.
  commanding() { return this.useCommander && this.cplan ? this.cplan.plan : null; }
  // The staff's work (MODELS.md M10): a consultation is put every 24 s or at once when the plan is
  // off course, worked through a forecast at a time between orders (see update), and its best plan
  // adopted if it beats the plan in hand by the switching cost.
  think() {
    const sim = this.sim;
    // The staff begins its first consultation a little before the army has deployed, so the plan
    // is ready when the lines are: the General does not open an attack of his own first and then
    // change it for the commander's.
    if (!this.useCommander || (this.deploying && sim.time < this.deployT - 14)) return;
    this.watch();
    // An opening is looked at when it appears, not at the next sitting: one of his units has
    // broken, or a place has changed hands. Not more often than every twenty seconds.
    const sig = { n: this.menNow().broken[1 - this.side], own: sim.map.objectives.map((o) => o.owner).join(',') };
    // What happens while the staff is sitting, or just after it has sat, is kept in mind and
    // looked at as soon as it can be.
    if (this.openSig && (sig.n > this.openSig.n || sig.own !== this.openSig.own)) this.eventPend = sig.own !== this.openSig.own ? 'a place has changed hands' : 'one of his units has broken';
    this.openSig = sig;
    if (this.eventPend && this.cplan && !this.job && sim.time > (this.sitT || 0) + (this.eventPend === 'a place has changed hands' ? 10 : 20)) {
      if (sim.time < this.consultT) { this.consultT = 0; this.note(null, 'plan', 'looked at again: ' + this.eventPend); }
      this.eventPend = null;
    }
    // A plan the General has been made to commit to (dev/learn: the counterfactual battles) is
    // not reconsidered until its commitment runs out.
    if (!this.job && this.lock && sim.time < this.lock.until) return;
    if (!this.job) {
      if (sim.time < this.consultT) return;
      const S = Forecast.fromSim(sim), O0 = sim.map.objectives;
      S.prep = [0, 0];
      S.prep[this.side] = this.prepLeft();
      // His preparation is not known; a typical one is assumed.
      S.prep[1 - this.side] = 30;
      // An army ahead on places plays safe, the more so late in the day: it weighs the worst case
      // more, since a broken army loses what it holds.
      const held = O0.filter((o) => o.owner === this.side).length, lost = O0.filter((o) => o.owner === 1 - this.side).length;
      const late = clamp(sim.time / Math.max(1, sim.limit), 0, 1);
      const P = this.pol, caution = clamp(this.caution + (held > lost ? P.cautionAhead + P.cautionLate * late : 0), 0, 0.9);
      this.lastCaution = caution;
      // The staff reckons both sides by this General's policy (Policy.of).
      S.pol = [P, P];
      // The staff weighs each plan with the army's own order of battle under it.
      this.dutyTable(S);
      this.job = Commander.job(S, this.side, this.opp, this.calib, caution, this.cplan ? Plans.key(this.cplan.plan) : null, 5, this.cplan ? this.cplan.plan : null);
      this.job.t0 = sim.time; this.job.stats = this.stats;
    }
    if (!Commander.work(this.job, 0)) return;
    // What was weighed must still be open when the staff rises: a place taken or lost while it
    // sat closes the plans against it.
    const ranked = Commander.result(this.job).filter((r) => this.stillOpen(r.plan)), was = this.cplan;
    // The learned evaluator, if this policy uses one (js/learned.js): it re-scores the plans the
    // staff has weighed, before the memory of failures and the cost of a change are applied, or
    // leaves the forecast's scores as they are where it has too little support (Evaluator.rescore).
    if (this.pol.evaluator !== 'off') Evaluator.rescore(this, ranked, this.pol);
    // Recent failures: an attack at a place that was put off, beaten off or stalled lately is
    // marked down by what that cost (this.cost, fading a little each turn), as the General marks
    // it down when he picks a target himself. The forecast alone would send him straight back.
    const O = sim.map.objectives;
    // Failed attacks are remembered longer: a place where attacks have failed is not tried again
    // without new means, each failure marking it down by 40 (fading by half in some four minutes).
    const P = this.pol;
    for (const [o, n] of this.fails) this.fails.set(o, n * Math.pow(0.5, (sim.time - (this.failT || sim.time)) / P.failHalf));
    this.failT = sim.time;
    // (Each failure remembered at a place halves what the forecast's promise there is trusted
    // for, over and above what holding would bring: the forecast said it would work, and it did
    // not. A fixed forty points a failure, as it was, weighed nothing against a forecast of
    // outright victory once a won battle was valued at a thousand, and the commander went
    // straight back to the place. A plan no better than holding keeps the fixed mark.)
    const holdS = (ranked.find((r) => r.plan.kind === 'hold') || { score: 0 }).score;
    for (const r of ranked) {
      if (!['assault', 'turn', 'feint'].includes(r.plan.kind)) continue;
      const f = this.fails.get(O[r.plan.o]) || 0;
      r.score -= this.cost.get(O[r.plan.o]) || 0;
      if (f > 0) r.score = r.score > holdS ? Math.max(holdS + (r.score - holdS) * Math.pow(P.failTrust, f), r.score - 400 * f) : r.score - 40 * f;
    }
    // A specialist's leanings (the league's opponents; none for the General the game ships).
    if (P.bias || P.weakBias) for (const r of ranked) {
      if (P.bias && P.bias[r.plan.kind]) r.score += P.bias[r.plan.kind];
      if (P.weakBias && ['assault', 'turn', 'feint'].includes(r.plan.kind)) r.score += P.weakBias * Plans.weakness(this.job.S, this.side, r.plan.o);
    }
    // An army behind on objectives cannot win by sitting on the defensive (hold or counter) until
    // nightfall: while it still has strength above its breaking margin, penalize passive defensive
    // plans (rising with deficit and hour) so the commander chooses his best attacking course.
    const brk = sim.map.cfg.fort && sim.map.cfg.fort.side === this.side ? 0.15 : 0.30;
    const oppNearBreak = sim.strength(1 - this.side) < 0.38;
    const behindFit = this.held < this.lost && sim.strength(this.side) > brk + 0.10 && !oppNearBreak;
    if (behindFit) {
      const late = clamp(sim.time / Math.max(1, sim.limit), 0, 1);
      const pen = ((this.held === 0 ? 110 : 65) + (this.lost - this.held) * 35) * (0.4 + 0.6 * late) + late * 140;
      let bestAttRow = null;
      for (const r of ranked) if (['assault', 'turn', 'feint'].includes(r.plan.kind) && (!bestAttRow || r.score > bestAttRow.score)) bestAttRow = r;
      const bestAttWins = !!(bestAttRow && bestAttRow.expect && bestAttRow.expect.end && bestAttRow.expect.end.owner === this.side);
      for (const r of ranked) {
        if (r.plan.kind === 'hold' || r.plan.kind === 'counter') {
          r.score -= pen;
          // Holding ZERO objectives while we have a forecast-winning attack OR are at least on
          // even strength (rho >= 0.92): never surrender the initiative into passive HOLD.
          if (this.held === 0 && bestAttRow && (bestAttWins || this.rho >= 0.92) && r.score >= bestAttRow.score - 10) r.score = bestAttRow.score - 15;
        }
      }
    }
    // Strategic battlefield awareness:
    // 1. When weighing counter-attacks on our own objectives, use live threat (which tracks enemy
    //    marching vectors the forecast cannot see) so we counter where the enemy is ACTUALLY striking.
    // 2. When forecast scores tie on attacking plans, prefer concentrating mass on the weakest point.
    let maxOwnThreat = 0;
    for (const q of this.obj) if (q.o.owner === this.side && q.threat > maxOwnThreat) maxOwnThreat = q.threat;
    for (const r of ranked) {
      if (['assault', 'turn', 'feint'].includes(r.plan.kind) && O[r.plan.o]) {
        r.score += clamp(this.effortScore(O[r.plan.o]) * 0.05, -8, 8) + ((r.plan.mass || 0) >= 2 ? 2 : 0);
      } else if (r.plan.kind === 'counter' && O[r.plan.o]) {
        const q = this.q(O[r.plan.o]);
        if (q && maxOwnThreat > 25) {
          r.score += clamp((q.threat - (maxOwnThreat - q.threat)) * 0.6, -90, 45);
        }
      }
    }
    ranked.sort((a, b) => b.score - a.score);
    // The next consultation in 45 s (at once if the plan goes off course): a commander who
    // reviews his plan every half minute changes it too often.
    // (The staff's picture of the field is kept for the dev tools' look at the decision.)
    this.lastS = this.job.S; this.job = null; this.consultT = sim.time + P.consultEvery; this.sitT = sim.time;
    this.plans = ranked.slice(0, 5).map((r) => [Plans.key(r.plan), Math.round(r.score)]);
    // While an attack is going in, the only changes open are to feed it (the same place, more
    // weight or the reserve) or to break it off (hold): a new objective in mid-assault leaves the
    // attack in hand without its follow-up, and is how attacks are lost.
    const going = this.op && (this.op.phase === 'assault' || this.op.phase === 'exploit');
    if (going && was) {
      const at = O.indexOf(this.op.o);
      const open = ranked.filter((r) => r.plan.o === at || r.plan.kind === 'hold' || r.plan.kind === 'counter');
      if (open.length) ranked.splice(0, ranked.length, ...open);
    }
    // Off course, closed (target already taken or counter-attack ground lost!), or stuck in passive
    // defensive posture while behind on objectives: adopt the new plan immediately with zero inertia.
    // Never scale switching cost by the magnitude of a negative score.
    const wasClosed = !!(was && !this.stillOpen(was.plan));
    const wasPassiveLosing = !!(was && (was.plan.kind === 'hold' || was.plan.kind === 'counter') && behindFit);
    const swCost = (wasClosed || wasPassiveLosing) ? 0 : was && was.off ? P.switchOff : P.switchCost + P.switchScale * Math.max(0, was ? was.score : 0);
    let pick = Commander.adopt(was, ranked, swCost);
    // The dev tools' look at the decision (features of every plan open, and which was picked),
    // and a plan the General is made to adopt instead (the counterfactual battles), which is
    // then kept for the commitment asked.
    if (this.hooks && this.hooks.decision) this.hooks.decision(this, ranked, was, pick);
    let forced = false;
    if (this.force) {
      const f = ranked.find((r) => Plans.key(r.plan) === this.force.key);
      if (f) { pick = f; forced = true; this.lock = { key: this.force.key, until: sim.time + this.force.commit }; }
      this.force = null;
    }
    if (!pick) return;
    let same = was && Plans.key(pick.plan) === Plans.key(was.plan);
    if (was && !same && !was.off && !forced && !wasPassiveLosing && !wasClosed) {
      // Commitment: an attack going in is not called off for a better idea, only when it goes
      // wrong. And no change on one reading: the forecast is chaotic near the breaking points of
      // units, so a challenger must come out on top at two consultations running.
      const key = Plans.key(pick.plan), confirmed = this.challenger === key;
      this.challenger = key;
      // Feeding the attack that is going in is not calling it off: the same place stormed with
      // no fewer battalions drawn in and the reserve not taken back. That change is open (the
      // comment above says so, and the code had shut it out with every other).
      const wp = was.plan, pp = pick.plan;
      const feeds = going && pp.kind === 'assault' && ['assault', 'turn', 'feint'].includes(wp.kind) && pp.o === wp.o && pp.o === O.indexOf(this.op.o) && (pp.mass || 0) >= (wp.mass || 0) && (!!pp.reserve || !wp.reserve);
      // Do not wait 45 seconds for a second confirmation when we are NOT mid-assault and either
      // the challenger wins by a landslide (+120 pts) or we must urgently counter a live enemy thrust.
      const nowRow = ranked.find((r) => Plans.key(r.plan) === Plans.key(was.plan));
      const baseScore = nowRow ? nowRow.score : was.score;
      const qCtr = pp.kind === 'counter' && O[pp.o] ? this.q(O[pp.o]) : null;
      const urgentSwitch = !going && (pick.score >= baseScore + 120 || (qCtr && qCtr.threat > 45 && qCtr.threat > qCtr.ours * 1.15));
      if ((going && !feeds) || (!confirmed && !urgentSwitch)) {
        if (nowRow) was.score = nowRow.score;
        this.note(null, 'plan', `kept ${Plans.key(was.plan)} (${going && !feeds ? 'attack going in' : 'challenger ' + key + ' not yet confirmed'})`);
        return;
      }
    }
    this.challenger = null;
    // The coordination looks again at the guns, the horse and the reserve at each sitting.
    const cau = this.lastCaution;
    // Kept: its expectations stand until its horizon has passed, then are renewed.
    if (same && sim.time - was.t0 < Commander.horizon) { was.score = pick.score; this.startCoord(cau); return; }
    this.cplan = { plan: pick.plan, score: pick.score, expect: pick.expect, t0: sim.time, men0: this.lastS ? Commander.mark(this.lastS, this.side, null) : this.menNow(), seen: {} };
    this.applyPlanChange();
    this.startCoord(cau);
    this.note(null, 'plan', `${Plans.key(pick.plan)} score ${Math.round(pick.score)} (E ${Math.round(pick.E)}, worst ${Math.round(pick.worst)}) against ${pick.expect.reply}; next ${ranked.slice(1, 3).map((r) => Plans.key(r.plan) + ' ' + Math.round(r.score)).join(', ')}`);
    if (!same) { this.say(this.describe(pick.plan)); this.beginEpisode(pick.plan); }
  }
  // Whether a plan can still be carried out: its place still his (an attack) or still ours (a
  // counter-attack).
  stillOpen(p) {
    const o = p.o === undefined ? null : this.sim.map.objectives[p.o];
    return !o || (p.kind === 'counter' ? o.owner === this.side : o.owner !== this.side);
  }
  // The commander has changed his plan while an operation against the same place is in hand.
  // What the new plan asks of that attack is applied to it at once, and what has been prepared
  // is kept: the concentration is raised (never thinned in the middle of a preparation), the
  // reserve is sent if it now goes with the attack, a show at another place is begun or dropped,
  // and a turning movement newly asked for is looked for again.
  applyPlanChange() {
    const op = this.op, cp = this.commanding(), sim = this.sim, objs = sim.map.objectives;
    if (!op || !cp || cp.o === undefined || objs[cp.o] !== op.o || op.plan === cp) return;
    const was = op.plan, o = op.o;
    op.plan = cp;
    if (cp.mass > (this.mass && this.mass.o === o ? this.mass.n : 0)) this.mass = { o, n: cp.mass, from: cp.from || 0 };
    if (cp.reserve && !op.reserveCalled) {
      const r = this.reserveUnit();
      if (r) { this.commit(r, 'assault', o, `${r.name} to go in with the attack on ${o.name}`); op.reserveCalled = true; }
    }
    if (op.phase === 'prepare') {
      const left = op.t0 + op.prepT - sim.time;
      if (cp.kind === 'feint' && objs[cp.f]) { if (left > 8 && op.feint !== objs[cp.f]) { op.feint = objs[cp.f]; op.feintT = sim.time + left * 0.75; } }
      else if (op.feint) op.feint = null;
      if (cp.kind === 'turn' && !this.brigadeFor(op, 'turn')) op.turnTried = false;
    }
    this.note(op, 'plan', `changed in hand: ${Plans.key(cp)}${was ? ' for ' + Plans.key(was) : ''}`);
  }
  describe(p) {
    const O = this.sim.map.objectives, n = (i) => (O[i] ? O[i].name : '?');
    if (p.kind === 'hold') return 'resolves to hold what he has';
    if (p.kind === 'counter') return `resolves to hold, ready to counter-attack at ${n(p.o)}`;
    if (p.kind === 'turn') return `resolves to fix ${n(p.o)} and turn its ${p.flank < 0 ? 'western' : 'eastern'} flank`;
    if (p.kind === 'feint') return `resolves to make a show at ${n(p.f)} and strike at ${n(p.o)}`;
    return `resolves to storm ${n(p.o)}${p.reserve ? ' with the reserve' : p.mass ? ' in strength' : ''}${p.mass && p.from ? (p.from < 0 ? ', drawing in his line from the west' : ', drawing in his line from the east') : ''}`;
  }
  // Men standing on each side, and units broken.
  menNow() {
    const men = [0, 0], broken = [0, 0];
    for (const u of this.sim.units) { if (u.gone) { broken[u.side]++; continue; } if (u.routing) broken[u.side]++; else men[u.side] += u.alive; }
    return { men, broken };
  }
  // Is the battle going as the plan expected? At the forecast's halfway point and its horizon,
  // the losses on each side and the place are compared with the field. A plan well off its
  // forecast is reconsidered at once at a lower switching cost; at the horizon, an attack that
  // did better or worse than forecast corrects the forecast's assault estimate; a turning column
  // that took longer than forecast corrects its march estimate.
  watch() {
    const c = this.cplan, sim = this.sim;
    if (!c) return;
    this.watchEpisode();
    const me = this.side, him = 1 - me;
    // The march round the flank.
    const B = this.op && this.brigadeFor(this.op, 'turn');
    if (c.plan.kind === 'turn' && B && !c.seen.march && (B.state === 'ready' || B.state === 'attack') && c.expect.mid && c.expect.end) {
      const pT = (c.expect.end.turnedT || c.expect.mid.turnedT);
      c.seen.march = true;
      if (pT) {
        const pred = pT - c.t0, obs = sim.time - c.t0;
        Commander.calibrate(this.calib, 'march', pred, obs);
        this.note(this.op, 'expect', `turning column in place after ${Math.round(obs)} s, forecast ${Math.round(pred)} s; march estimate now ${this.calib.march.toFixed(2)}`);
      }
    }
    for (const k of ['mid', 'end']) {
      const e = c.expect[k];
      if (!e || c.seen[k] || sim.time < e.t) continue;
      c.seen[k] = true;
      const now = this.menNow(), m0 = c.men0;
      // Losses as shares of the force each side had when the plan was made.
      const lossO = (m0.men[me] - now.men[me]) / Math.max(1, m0.men[me]), lossP = (m0.men[me] - e.men[me]) / Math.max(1, m0.men[me]);
      const killO = (m0.men[him] - now.men[him]) / Math.max(1, m0.men[him]), killP = (m0.men[him] - e.men[him]) / Math.max(1, m0.men[him]);
      const o = c.plan.o !== undefined ? sim.map.objectives[c.plan.o] : null;
      const placeOff = o && k === 'end' && e.owner !== o.owner && (e.owner === me || o.owner === me);
      // Off course means going worse for us than expected: our losses well above the forecast,
      // the place lost or not taken, or his losses well short while ours are not.
      const off = lossO - lossP > 0.12 || placeOff || (killP - killO > 0.2 && lossO >= lossP);
      this.note(this.op, 'expect', `${k}: our losses ${Math.round(lossO * 100)}% (forecast ${Math.round(lossP * 100)}%), his ${Math.round(killO * 100)}% (forecast ${Math.round(killP * 100)}%)${o ? `, ${o.name} ${o.owner === me ? 'ours' : 'not ours'} (forecast ${e.owner === me ? 'ours' : 'not ours'})` : ''}${off ? ': off course' : ''}`);
      if (k === 'end' && o && ['assault', 'turn', 'feint'].includes(c.plan.kind)) {
        Commander.calibrate(this.calib, 'assault', e.owner === me ? 1 : 0, o.owner === me ? 1 : 0);
        if (e.owner === me && o.owner !== me) this.failed(o, true);
      }
      // Losses that the forecast expected to be real (not a few men) teach the loss estimate.
      if (lossP >= 0.05 || lossO >= 0.08) Commander.calibrate(this.calib, 'loss', Math.max(0.03, lossP), lossO);
      if (killP >= 0.05 || killO >= 0.08) Commander.calibrate(this.calib, 'kill', Math.max(0.03, killP), killO);
      if (off) {
        c.off = true;
        if (!this.job) this.consultT = 0;
        this.say('finds the battle is not going as he expected');
      }
    }
  }
  // Episodes: an attacking plan opens one. After a minute, what did the enemy do about it? The
  // enemy's weight about the place threatened (and for a feint, the place shown), about each
  // place of ours, and how far the troops he had at the place at the start have come forward
  // (the same battalions, so that others arriving do not count as an advance).
  epState(p, at0 = null) {
    const O = this.sim.map.objectives, near = (o) => (o ? this.foes.reduce((a, e) => a + (dist2(e.x, e.z, o.x, o.z) < 70 * 70 ? this.weight(e) : 0), 0) : 0);
    const at = O[p.o], fp = p.f !== undefined ? O[p.f] : null;
    const there = at0 || (at ? this.foes.filter((e) => !e.routing && dist2(e.x, e.z, at.x, at.z) < 90 * 90) : []);
    const fwd = there.filter((e) => !e.gone && !e.routing).map((e) => -this.depth(e.x, e.z));
    return { o: near(at), f: near(fp), mine: O.map((q) => (q.owner === this.side ? near(q) : 0)), there, fwd: fwd.length ? fwd.reduce((a, v) => a + v, 0) / fwd.length : 0 };
  }
  beginEpisode(p) {
    if (!['assault', 'turn', 'feint'].includes(p.kind)) { this.episode = null; return; }
    this.episode = { p, t: this.sim.time, s0: this.epState(p) };
  }
  watchEpisode() {
    const ep = this.episode;
    if (!ep || this.sim.time - ep.t < 60) return;
    this.episode = null;
    const a = ep.s0, s = this.epState(ep.p, a.there);
    const dO = s.o - a.o, dF = s.f - a.f, dMine = Math.max(0, ...s.mine.map((v, i) => v - a.mine[i]));
    // How far his troops about the place have come at us. Depth is measured along our line of
    // advance, so a man of his who comes toward us loses depth, and fwd (minus his depth) rises.
    const came = s.fwd - a.fwd;
    let kind = 'hold';
    // Fresh troops at the place: a battalion's worth, or a third more than were there.
    if (Math.max(dO, dF) > Math.min(35, 10 + 0.3 * Math.max(a.o, a.f))) kind = 'reinforce';
    else if (came > 12) kind = 'counter';
    else if (dMine > 40) kind = 'assault';
    this.opp.observe(kind);
    let txt = `episode: ${kind} (at the place ${Math.round(dO)}, forward ${Math.round(came)}, at ours ${Math.round(dMine)})`;
    if (ep.p.kind === 'feint' && Math.max(dO, dF) > 20) {
      const taken = dF > dO;
      this.opp.observeBait(taken);
      txt += `; feint: ${taken ? 'he took the bait' : 'he was not deceived'} (shown ${Math.round(dF)}, struck ${Math.round(dO)})`;
    }
    this.note(null, 'episode', txt + `; belief reinforce ${this.opp.weight('reinforce').toFixed(2)}, bait ${this.opp.baitP().toFixed(2)}`);
  }

  // Infantry -----------------------------------------------------------------
  nearest(u, filter) {
    let best = null, bd = 1e12;
    for (const e of this.foes) {
      if (filter && !filter(e)) continue;
      const d = dist2(e.x, e.z, u.x, u.z);
      if (d < bd) { bd = d; best = e; }
    }
    return best ? { e: best, d: Math.sqrt(bd) } : null;
  }
  // Turns a battalion to face an enemy, but only when he stands well off its front: its muskets
  // reach well to either side, and a line that wheels every time the nearest enemy changes
  // never stands still to fire.
  face(u, e, tol = 0.35) {
    const want = Math.atan2(e.x - u.x, e.z - u.z), s = u.ai && u.ai.slot;
    // A screen of skirmishers is fired on from the front the battalion was given, so long as
    // they stand within the sweep of its muskets from there: the line is not swung out of its
    // alignment to look a picket in the face.
    if (e.form === 'skirmish' && s && u.form !== 'skirmish' && Math.abs(angDiff(s.dir, want)) < 1.1) {
      if (Math.abs(angDiff(u.dir, s.dir)) > 0.25) u.endDir = s.dir;
      return;
    }
    if (Math.abs(angDiff(u.dir, want)) > tol) u.endDir = want;
  }
  // Realistic arrival time (seconds) for charging cavalry e at distance d, matching Sim.updateCharge
  // (trot > 70p, canter 28..70p, full gallop < 28p, scaled by terrain speed).
  cavEta(e, d) {
    const spd = Math.max(0.55, this.sim.map.speedAt(e.x, e.z, 'cav'));
    const gal = Math.max(4, (e.T.gallop || 10) * spd);
    const can = gal * 0.72;
    const trot = Math.max(3, (e.T.speed || 5) * 1.3 * spd);
    return Math.min(d, 28) / gal + Math.max(0, Math.min(d, 70) - 28) / can + Math.max(0, d - 70) / trot + 0.5;
  }
  squareReflex() {
    const sim = this.sim;
    for (const e of sim.units) {
      if (e.side === this.side || e.cat !== 'cav' || e.gone || e.routing || e.order !== 'charge' || !e.tgt) continue;
      const u = e.tgt;
      if (u.side !== this.side || u.cat !== 'inf' || u.gone || u.routing || u.garrison || u.melee || u.form === 'square') continue;
      if (u.T.form === 'skirmish' || !u.T.forms.includes('square')) continue;
      const d = Math.hypot(e.x - u.x, e.z - u.z), sqT = sim.squareTime(u.form);
      const eta = this.cavEta(e, d);
      const ang = Math.abs(angDiff(u.dir, Math.atan2(e.x - u.x, e.z - u.z)));
      const frontal = ang < 1.1;
      // Do not form square at 80+ paces when enemy foot is shooting us point-blank; wait until
      // the cavalry actually enters realistic square-forming window. Conversely, on a flank/rear
      // charge (zero closing volley!), always form square if there is any chance to close it.
      const closeFoot = sim.units.some((f) => f.side !== this.side && !f.gone && !f.routing && f.cat === 'inf' && f.form !== 'skirmish' && dist2(f.x, f.z, u.x, u.z) < 28 * 28);
      const maxEta = sqT + (closeFoot ? 0.7 : 1.4);
      const canFinish = eta >= sqT * (frontal ? 0.68 : 0.45);
      if (d < 66 && eta <= maxEta && (canFinish || !frontal || u.form !== 'line' || u.morale < 50 || this.loadedShare(u) < 0.5)) {
        sim.orderHalt(u); sim.orderForm(u, 'square');
      }
    }
  }
  // High-frequency cavalry micro reflex (0.33s): immediately aborts charges into squares/canister
  // between 2.2s command ticks, and snaps onto fleeting targets of opportunity (routers, limbered
  // or flanked guns, battalions caught mid-formation change).
  cavReflex() {
    const sim = this.sim;
    for (const u of sim.units) {
      if (u.side !== this.side || u.cat !== 'cav' || u.gone || u.routing || u.melee) continue;
      if (u.order === 'charge' && u.tgt && !u.tgt.gone) {
        const t = u.tgt, d = Math.hypot(t.x - u.x, t.z - u.z);
        if (t.form === 'square') {
          const inTime = !AI.horse || sim.squareFormed(t) || t.formT < this.cavEta(u, Math.max(0, d - 6));
          if (d > 10 && inTime) { sim.endCharge(u); continue; }
        }
        // Abort frontal charge straight into a deployed canister battery's muzzle arc.
        if (t.cat === 'art' && t.form === 'deployed' && t.T.canister && d > 20 && d < 58) {
          const ang = Math.abs(angDiff(t.dir, Math.atan2(u.x - t.x, u.z - t.z)));
          if (ang < 0.65) { sim.endCharge(u); continue; }
        }
        // Abort if a formed square lies directly across the gallop lane.
        if (d > 10) {
          const dx = t.x - u.x, dz = t.z - u.z, len2 = dx * dx + dz * dz || 1;
          let blocked = false;
          for (const o of sim.units) {
            if (o.side === this.side || o === t || o.gone || o.routing || o.cat !== 'inf' || !sim.squareFormed(o)) continue;
            const proj = ((o.x - u.x) * dx + (o.z - u.z) * dz) / len2;
            if (proj <= 0 || proj >= 1) continue;
            if (dist2(o.x, o.z, u.x + dx * proj, u.z + dz * proj) < 10 * 10) { blocked = true; break; }
          }
          if (blocked) { sim.endCharge(u); continue; }
        }
        continue;
      }
      // Immediate anti-cavalry reflex (0.33s): if enemy horse is actively charging THIS regiment,
      // never sit stationary to be slaughtered 11-to-0! Counter-charge if we can contest them,
      // otherwise evade at full speed toward friendly infantry/canister guns to lure them into fire.
      let cavCh = null, cavChD = 82;
      for (const e of sim.units) {
        if (e.side === this.side || e.cat !== 'cav' || e.gone || e.routing || e.order !== 'charge' || e.tgt !== u) continue;
        const d = Math.hypot(e.x - u.x, e.z - u.z);
        if (d < cavChD) { cavChD = d; cavCh = e; }
      }
      if (cavCh) {
        const ratio = this.cavPower(u) / Math.max(1, this.cavPower(cavCh));
        // Only counter-charge if within 54p (not blowing horses at 80p) and not charging straight
        // into enemy canister or multiple formed enemy battalions; if <= 24p, counter-charge to
        // avoid a stationary 0-momentum slaughter.
        let trap = false;
        if (cavChD > 24) {
          let supInf = 0;
          for (const o of sim.units) {
            if (o.side === this.side || o === cavCh || o.gone || o.routing || o.garrison) continue;
            const od2 = dist2(o.x, o.z, cavCh.x, cavCh.z);
            if (o.cat === 'art' && o.form === 'deployed' && o.T.canister && od2 < 52 * 52) { trap = true; break; }
            if (o.cat === 'inf' && o.form !== 'skirmish' && od2 < 32 * 32 && ++supInf >= 2) { trap = true; break; }
          }
        }
        const canWin = !trap && ratio >= 0.72 && u.winded <= 0 && u.morale > 40;
        if ((canWin && cavChD <= 58) || (u.winded <= 0 && u.morale > 40 && cavChD <= 24)) {
          if (this.charge(u, cavCh)) { if (u.ai) u.ai.stage = null; }
          continue;
        }
        // If we are stronger (canWin) and they are still > 58p out, hold ground facing them — NEVER flee!
        if (canWin) {
          if (!u.path) u.endDir = Math.atan2(cavCh.x - u.x, cavCh.z - u.z);
          continue;
        }
        // Evade away from stronger charging horse, curving toward our nearest formed infantry/canister battery!
        const end = u.path ? u.path[u.path.length - 1] : null;
        const alreadyFleeing = end && dist2(end[0], end[1], cavCh.x, cavCh.z) > dist2(u.x, u.z, cavCh.x, cavCh.z) + 22 * 22 && u.run;
        if (!alreadyFleeing) {
          let ax = (u.x - cavCh.x) / Math.max(1, cavChD), az = (u.z - cavCh.z) / Math.max(1, cavChD);
          let bait = null, bd = 120 * 120;
          for (const f of sim.units) {
            if (f.side !== this.side || f === u || f.gone || f.routing) continue;
            if (!((f.cat === 'inf' && f.form !== 'skirmish') || (f.cat === 'art' && f.form === 'deployed' && f.T.canister))) continue;
            const d2 = dist2(f.x, f.z, u.x, u.z);
            if (d2 < bd && dist2(f.x, f.z, cavCh.x, cavCh.z) > cavChD * cavChD * 0.6) { bd = d2; bait = f; }
          }
          if (bait) {
            const bx = bait.x - u.x, bz = bait.z - u.z, bl = Math.hypot(bx, bz) || 1;
            ax = ax * 0.7 + (bx / bl) * 0.55; az = az * 0.7 + (bz / bl) * 0.55;
          } else {
            az -= this.front * 0.5;
          }
          const al = Math.hypot(ax, az) || 1;
          const tx = clamp(u.x + (ax / al) * 52, 10, sim.map.W - 10);
          const tz = clamp(u.z + (az / al) * 52, 10, sim.map.H - 10);
          const p = this.dry(tx, tz, this.front > 0 ? 0 : Math.PI);
          sim.orderMove(u, [p], { run: u.winded <= 0, face: Math.atan2(cavCh.x - p[0], cavCh.z - p[1]) });
          if (u.ai) u.ai.stage = null;
        }
        continue;
      }
      // Fresh cavalry (after opening phase or during exploit): seize truly isolated high-value prey
      // (routers or limbered/flanked guns) without throwing horse early into intact enemy lines.
      const openSeason = sim.time > 95 || (this.op && this.op.phase === 'exploit');
      if (!openSeason || u.winded > 0 || u.morale < 48 || u.alive < u.n0 * 0.4 || (u.ai && u.ai.stage)) continue;
      let snap = null, sd = 58;
      for (const e of sim.units) {
        if (e.side === this.side || e.gone || e.garrison) continue;
        const d = Math.hypot(e.x - u.x, e.z - u.z);
        if (d >= sd) continue;
        const g = sim.map.g[sim.map.idx(e.x, e.z)];
        if (g === G.WOOD || g === G.YARD) continue;
        const ang = Math.abs(angDiff(e.dir, Math.atan2(u.x - e.x, u.z - e.z)));
        const emptyLine = e.cat === 'inf' && e.form === 'line' && !e.routing && d < 48 && this.loadedShare(e) < 0.25 && (ang > 1.0 || e.morale < 55);
        const isPrey = (e.routing && e.cat !== 'art' && e.alive > 6) ||
          (e.cat === 'art' && (e.form === 'limbered' || e.limberT > 0 || ang > 1.05)) ||
          emptyLine;
        if (!isPrey) continue;
        if (emptyLine && this.cavGuarded(u, e)) continue;
        // Never snap-charge into supporting enemy infantry, canister, or fresh enemy cavalry (near target OR near us!).
        const infR2 = emptyLine ? 26 * 26 : 42 * 42;
        let unsafe = false;
        for (const o of sim.units) {
          if (o.side === this.side || o === e || o.gone || o.routing || o.garrison) continue;
          const od2 = dist2(o.x, o.z, e.x, e.z);
          if ((o.cat === 'inf' && o.form !== 'skirmish' && od2 < infR2) ||
              (o.cat === 'art' && o.form === 'deployed' && o.T.canister && od2 < 52 * 52) ||
              (o.cat === 'cav' && o.winded <= 0 && (od2 < 62 * 62 || dist2(o.x, o.z, u.x, u.z) < 54 * 54))) { unsafe = true; break; }
        }
        if (unsafe) continue;
        sd = d; snap = e;
      }
      if (snap && this.charge(u, snap)) { if (u.ai) u.ai.stage = null; }
    }
  }
  infantry(u) {
    const sim = this.sim;
    const cav = this.nearest(u, (e) => e.cat === 'cav' && !e.routing);
    // Skirmishers with horse riding at them run in to the nearest formed battalion close by
    // rather than try to form a square of two dozen men, which horse rides down while it forms.
    if (cav && cav.d < (this.pol.v5Survival ? 65 : 60) && u.T.form === 'skirmish' && u.form !== 'square' && !u.melee && !u.garrison &&
        (!this.pol.v5Survival || cav.e.winded <= 0 || cav.e.order === 'charge')) {
      let best = null, bd = (this.pol.v5Survival ? 75 : 45) * (this.pol.v5Survival ? 75 : 45);
      for (const o of this.mine) if (o !== u && this.formed(o) && o.T.form !== 'skirmish') { const d = dist2(o.x, o.z, u.x, u.z); if (d < bd) { bd = d; best = o; } }
      if (best) {
        const bx = best.x - Math.sin(best.dir) * 10, bz = best.z - Math.cos(best.dir) * 10;
        if (u.form !== 'skirmish' && u.form !== 'square' && u.formT <= 0 && cav.d > 40) sim.orderForm(u, 'skirmish');
        if (u.path ? Math.hypot(u.path[u.path.length - 1][0] - bx, u.path[u.path.length - 1][1] - bz) > 6 : this.worth(u, bx, bz)) sim.orderMove(u, [[bx, bz]], { run: true });
        return;
      }
      if (this.pol.v5Survival) {
        const dx = u.x - cav.e.x, dz = u.z - cav.e.z, dn = Math.hypot(dx, dz) || 1;
        let bx = clamp(u.x + (dx / dn) * 20, 8, sim.map.W - 8), bz = clamp(u.z + (dz / dn) * 20, 8, sim.map.H - 8);
        if (sim.map.solid(bx, bz)) { const p = sim.openNear(bx, bz); if (p) { bx = p[0]; bz = p[1]; } }
        if (u.form !== 'skirmish' && u.form !== 'square' && u.formT <= 0 && cav.d > 40) sim.orderForm(u, 'skirmish');
        if (u.path ? Math.hypot(u.path[u.path.length - 1][0] - bx, u.path[u.path.length - 1][1] - bz) > 6 : this.worth(u, bx, bz)) sim.orderMove(u, [[bx, bz]], { run: true });
        return;
      }
    }
    // A square takes time to form (Sim.squareTime: longest from line), so it is ordered while the
    // horse is still as far off as it can ride in that time and a little more. Left until the
    // horse is close, it is not formed when they arrive.
    if (this.pol.v5Survival) {
      const activeCav = this.nearest(u, (e) => e.cat === 'cav' && !e.routing && (e.winded <= 0 || e.order === 'charge'));
      const atUs = !!activeCav && activeCav.e.order === 'charge' && activeCav.e.tgt === u;
      const sqT = sim.squareTime(u.form);
      const eta = activeCav ? this.cavEta(activeCav.e, activeCav.d) : 99;
      const ang = activeCav ? Math.abs(angDiff(u.dir, Math.atan2(activeCav.e.x - u.x, activeCav.e.z - u.z))) : 0;
      const frontal = ang < 1.1;
      const headingAtUs = activeCav ? Math.abs(angDiff(activeCav.e.dir, Math.atan2(u.x - activeCav.e.x, u.z - activeCav.e.z))) < 0.65 : false;
      const closing = headingAtUs && (activeCav.e.order === 'charge' || !!activeCav.e.path);
      if (activeCav && !u.garrison && u.T.form !== 'skirmish' && u.T.forms.includes('square') && u.form !== 'square' && !u.melee) {
        const screened = this.mine.some((o) => o !== u && this.formed(o) && o.T.form !== 'skirmish' && dist2(o.x, o.z, (u.x + activeCav.e.x) * 0.5, (u.z + activeCav.e.z) * 0.5) < 18 * 18);
        const inBarCover = sim.pointCover(u.x, u.z, activeCav.e.x, activeCav.e.z, false) < 0.72;
        const foot = this.nearest(u, (e) => e.cat === 'inf' && !e.routing && e.form !== 'skirmish');
        const closeFoot = !!(foot && foot.d < 28);
        const canFinish = eta >= sqT * (frontal ? 0.68 : 0.45);
        if ((atUs && activeCav.d < 66 && eta <= sqT + (closeFoot ? 0.7 : 1.4) && (canFinish || !frontal || u.form !== 'line' || u.morale < 50 || this.loadedShare(u) < 0.5)) ||
            (!atUs && activeCav.e.winded <= 0 && !screened && !inBarCover && !(foot && foot.d < 36) && ((closing && activeCav.d < 40) || activeCav.d < 26))) {
          sim.orderHalt(u); sim.orderForm(u, 'square'); return;
        }
      }
      if (u.form === 'square') {
        if (!activeCav || activeCav.d > 64 || (!atUs && !closing && activeCav.d > 56) || (!atUs && activeCav.e.winded > 0 && activeCav.d > 24)) sim.orderForm(u, u.T.form === 'skirmish' ? 'skirmish' : 'line');
        else return;
      }
    } else {
      const sqReach = cav ? sim.squareTime(u.form) * (cav.e.T.gallop || 10) + 10 : 0;
      if (cav && cav.d < Math.max(40, sqReach) && !u.garrison && u.T.forms.includes('square') && u.form !== 'square' && !u.melee) {
        // Square against horse, but a square is a dense, slow target for musketry and guns: with
        // formed enemy foot close by it is formed only when the horse is actually riding at this
        // battalion. Otherwise the line stands and trusts its volley and its neighbours.
        const foot = this.nearest(u, (e) => e.cat === 'inf' && !e.routing && e.form !== 'skirmish');
        const atUs = cav.e.order === 'charge' && cav.e.tgt === u;
        if (atUs || ((cav.e.order === 'charge' || cav.d < Math.max(26, sqReach * 0.6)) && !(foot && foot.d < 35))) { sim.orderHalt(u); sim.orderForm(u, 'square'); return; }
      }
      if (u.form === 'square') {
        // Out of square when the horse has gone, or is blown and not close (a square is a ruinous
        // place to stand under fire with no horse fit to charge it).
        if (!cav || cav.d > 56 || (AI.horse && cav.e.winded > 0 && cav.d > 34 && cav.e.order !== 'charge')) sim.orderForm(u, u.T.form === 'skirmish' ? 'skirmish' : 'line');
        else return;
      }
    }
    if (u.garrison && !u.melee) {
      // Evacuate a building that is burning hard or crumbling instead of cooking inside.
      if ((u.garrison.burn || 0) > 32 || (u.garrison.stage || 0) >= 2) {
        const b = u.garrison, d = sim.houseDoor(b, u);
        const rx = clamp(d[0] + (d[0] - b.x) * 1.5, 8, sim.map.W - 8), rz = clamp(d[1] + (d[1] - b.z) * 1.5, 8, sim.map.H - 8);
        const ep = this.dry(rx, rz, this.front > 0 ? 0 : Math.PI);
        sim.orderMove(u, [ep], { face: this.front > 0 ? 0 : Math.PI });
        this.say(`${u.name} quit the burning ${b.place || 'house'}`);
      }
      return;
    }
    if (u.melee || u.order === 'garrison') return;
    const near = this.nearest(u, (e) => !e.routing);
    if (u.T.form === 'skirmish') { this.skirmish(u, near); return; }
    // Nobody left in the field to fight: the battalion still takes its place.
    if (!near) { const s = u.ai.slot; if (s && !u.path && this.worth(u, s.x, s.z)) this.sim.orderMove(u, [[s.x, s.z]], { face: s.dir }); return; }
    const ai = u.ai, op = this.op, role = ai.role || 'assault';
    if (u.post && this.wallDuty(u, near)) return;
    if (this.rest(u, near)) return;
    if (this.reserve(u, near)) return;
    // Forget a covered spot the battalion has since been driven or drawn away from.
    if (ai.cover && !u.path && Math.hypot(ai.cover.x - u.x, ai.cover.z - u.z) > 10) { ai.cover = null; ai.since = 0; }
    const inCover = ai.cover && !u.path && Math.hypot(ai.cover.x - u.x, ai.cover.z - u.z) < 3.5;
    const slot = ai.slot;
    // An assault pressing home goes in with the bayonet sooner than a battalion that is only
    // holding: against a shaken enemy, or a much weaker one, at close range.
    const press = ((role === 'assault' || role === 'turn') && op && u.goal === op.o && (op.phase === 'assault' || op.phase === 'exploit')) || this.countering(u);
    if (slot) this.slotForm(u, near, slot, press);
    else if (near.d > 78 && !inCover) {
      if (u.form !== 'column') sim.orderForm(u, 'column');
    } else if ((near.d < 66 || inCover) && u.form === 'column' && u.morale < 80) {
      sim.orderForm(u, 'line');
    }
    let eLoad = 1, hardTerrain = false;
    if (this.pol.v5Tactics && near.e.cat === 'inf' && !near.e.garrison) {
      eLoad = this.loadedShare(near.e);
      const ang = Math.abs(angDiff(near.e.dir, Math.atan2(u.x - near.e.x, u.z - near.e.z)));
      const frontal = ang < 1.2;
      const up = sim.uphillGrade(u, near.e);
      const bar = sim.barrierCover(near.e, u);
      hardTerrain = frontal && (bar >= 0.85 || up >= 0.18);
      if (press && !inCover && (u.form === 'column' || (u.morale > near.e.morale + 6 && u.alive >= near.e.alive * 0.9)) &&
          near.e.form !== 'square' && eLoad < 0.25 && near.d < 26 && u.morale > 50 && u.order !== 'charge' && (!hardTerrain || near.e.morale < 46) && !this.waterOnWay(u, near.e.x, near.e.z)) {
        sim.orderCharge(u, near.e);
        return;
      }
    }
    const noHard = !this.pol.v5Tactics || !hardTerrain || near.e.morale < 36 || (eLoad < 0.25 && near.e.morale < 46);
    // Columns use shock early; a firing line trusts its volleys against larger, still-steady foes
    // and only goes in with the bayonet once the enemy is genuinely wavering or outnumbered.
    const isLine = u.form === 'line';
    const shakenAt = isLine
      ? (u.alive >= near.e.alive ? (press ? 44 : 40) : 36)
      : (press ? 46 + 10 * this.bold : 42);
    const shaken = near.e.morale < shakenAt || (near.e.alive < u.alive * 0.5 && near.e.morale < u.morale - 15);
    // (While the army is still drawing up, a screen of skirmishers is not chased with the bayonet
    // out of the line. Forbidding it altogether was tried and cost battles: shaken skirmishers
    // close under a battalion's muskets are driven in at the point of the bayonet. MODELS.md.)
    if (noHard && u.morale > (press ? 50 : 56) && near.d < (press ? 30 : 26) && shaken && near.e.cat !== 'cav' && !near.e.garrison && u.order !== 'charge' && (press || near.e.form !== 'skirmish' || !this.deploying) && !this.waterOnWay(u, near.e.x, near.e.z)) {
      sim.orderCharge(u, near.e);
      return;
    }
    // A column pressing an attack is meant for the bayonet: it goes in at close range if it is
    // the steadier of the two.
    if (noHard && press && u.form === 'column' && near.d < 24 && u.morale > 55 && u.morale > near.e.morale + 4 && near.e.cat === 'inf' && !near.e.garrison && u.order !== 'charge' && !this.waterOnWay(u, near.e.x, near.e.z)) {
      sim.orderCharge(u, near.e);
      return;
    }
    // Guns with no battalion by them are taken with the bayonet: from a flank or the rear while
    // they are in action, from anywhere while they are limbered. Not straight into canister.
    const gun = this.nearest(u, (e) => e.cat === 'art' && !e.routing && !e.gone);
    if (gun && gun.d < 38 && gun.d < near.d + 8 && u.morale > 50 && u.order !== 'charge' && !this.deploying && this.enemySupport(gun.e) === 0) {
      const off = Math.abs(angDiff(gun.e.dir, Math.atan2(u.x - gun.e.x, u.z - gun.e.z)));
      if (gun.e.form === 'limbered' || gun.e.limberT > 0 || off > 0.7) { sim.orderCharge(u, gun.e); return; }
    }
    // Storm a held house only as part of an attack, once softened or with clear local assault power
    // (garrisons fight with 1.9x melee bonus behind walls).
    const house = this.nearest(u, (e) => e.garrison && !e.routing);
    const housePowerOk = house && (house.e.morale < 42 || u.alive * (0.5 + u.morale / 100) > house.e.alive * (0.5 + house.e.morale / 100) * 1.55);
    if (house && house.d < 40 && u.morale > 56 && housePowerOk && u.order !== 'charge' && this.posture === 'offensive' && (press || sim.time > this.opening)) {
      sim.orderCharge(u, house.e);
      return;
    }
    if (u.order === 'charge') return;
    // Stand to receive: formed foot coming on at this battalion (charging it, or marching at it
    // and closing) within reach of its muskets is met at the halt, facing it, with fire. A
    // battalion on the march toward its place, or re-forming, is caught without a shot otherwise.
    // While the army is still deploying, an enemy coming on is met where the battalion stands,
    // further out: marching on to a place on the map while his columns run at it is pointless.
    // Receive an incoming bayonet charge: even while pressing an assault, a line battalion MUST
    // halt and square its front to deliver a steady closing volley instead of walking disordered
    // into enemy bayonets!
    const charger = this.pol.v5Tactics ? this.foes.find((e) => e.cat === 'inf' && !e.routing && e.order === 'charge' && e.tgt === u && dist2(e.x, e.z, u.x, u.z) < 44 * 44) : null;
    if (charger && (u.form === 'line' || !press)) {
      const cd = Math.hypot(charger.x - u.x, charger.z - u.z);
      if (sim.los(u, charger) || cd < 22) {
        if (u.path) sim.orderHalt(u);
        if (u.form === 'column' && u.formT <= 0 && cd > u.T.range * 0.9) sim.orderForm(u, 'line');
        this.face(u, charger, 0.15);
        u.focus = charger;
        return;
      }
    }
    const standRange = this.pol.v5Tactics ? Math.max(42, u.T.range * (this.deploying ? 2.5 : 1.4)) : u.T.range * (this.deploying ? 2.5 : 1.4);
    if (!press && near.e.cat === 'inf' && near.e.form !== 'skirmish' && near.d < standRange && this.coming(near.e, u) && sim.los(u, near.e)) {
      if (u.path) sim.orderHalt(u);
      if (u.form === 'column' && u.formT <= 0 && near.d > u.T.range * 0.9) sim.orderForm(u, 'line');
      this.face(u, near.e, near.d < 36 ? 0.22 : 0.35);
      return;
    }
    if (this.garrison(u, near)) return;
    // A beaten assault falls back out of musket range to re-form.
    if ((role === 'assault' || role === 'turn') && op && op.phase === 'repulsed' && this.standoff(u, near, 1.6)) return;
    // A column pressing the attack does not stop to fire until it is close; a line halts at crisp
    // musket range (~0.80) so it delivers full volleys before enemy columns reach bayonet distance.
    // Never halt to fire if a building or crest blocks line of sight (step round it instead).
    const fireStop = u.form === 'line' ? 0.80 : 0.72;
    if (near.d < u.T.range * fireStop && (!!u.tgt || sim.los(u, near.e)) && !(press && u.form === 'column' && near.d > u.T.range * 0.4)) {
      // Finish the last few paces into cover, otherwise halt and give fire.
      // Never halt to give fire standing in a river: push on to the bank first.
      const wet = sim.map.g[sim.map.idx(u.x, u.z)] === G.WATER;
      if (u.path && !wet && !(ai.cover && Math.hypot(ai.cover.x - u.x, ai.cover.z - u.z) < 8)) sim.orderHalt(u);
      if (!u.path) {
        if (slot && near.e.form === 'skirmish' && Math.abs(angDiff(slot.dir, Math.atan2(near.e.x - u.x, near.e.z - u.z))) > 0.9) u.endDir = slot.dir;
        else this.face(u, near.e);
        this.concentrate(u);
        if (!inCover) this.seekCover(u, near, 7, 0.2, 2);
      }
      return;
    }
    // A neighbour in trouble comes before the next bound.
    if (this.supportAlly(u, near)) return;
    if (slot && this.toSlot(u, near, slot, inCover)) return;
    if (u.path) {
      // Halt to dress ranks when the files have strung out on the march.
      if (u.lag > 6.5 && near.d > u.T.range * 1.3) sim.orderHalt(u);
      return;
    }
    if (u.lag > 3.2) return;
    if (inCover && role !== 'hold' && role !== 'flank' && role !== 'escort') {
      if (!ai.since) ai.since = sim.time;
      this.face(u, near.e);
      // Behind the hedge: dress the ranks, and stay to fire while the enemy stands within reach,
      // unless he is the shakier of the two after a long exchange.
      const firing = near.d < u.T.range * 1.15 && (sim.time - ai.since < (press ? 30 : 45) || near.e.morale >= u.morale - 10);
      const waiting = op && op.phase === 'prepare' && (role === 'assault' || role === 'pin');
      if (sim.time - ai.since < 9 || u.lag > 2 || firing || waiting || u.formT > 0) return;
      ai.crossed = { x: u.x, z: u.z };
      ai.cover = null; ai.since = 0;
    }
    const g = u.goal;
    if (role === 'hold') { this.holdGround(u, near, g); return; }
    if ((role === 'flank' || role === 'escort') && ai.post) {
      const p = ai.post;
      if (Math.hypot(p.x - u.x, p.z - u.z) > 8 && !(ai.cover && Math.hypot(ai.cover.x - p.x, ai.cover.z - p.z) < 10)) {
        this.march(u, p.x, p.z, { face: p.dir }, 0.8);
        return;
      }
      this.seekCover(u, near, 8, 0.12, 2);
      return;
    }
    // While the guns prepare the attack, the assault and the pinning battalions wait short of
    // musket range, behind a hedge if one is to hand. Then the pins close to fire from cover.
    let stopAt = 0;
    if ((role === 'assault' || role === 'pin') && op && op.phase === 'prepare') {
      if (near.d < u.T.range * 1.7) { this.seekCover(u, near, 10, 0.12, 3); return; }
      stopAt = u.T.range * 1.6;
    } else if (role === 'pin') {
      if (near.d < u.T.range * 1.05) { this.seekCover(u, near, 8, 0.12, 2); return; }
      stopAt = u.T.range;
    }
    // Keep in line with the neighbours: a battalion well ahead of the rest of the assault waits
    // for them, except once the enemy is breaking.
    if (role === 'assault' && !(op && op.phase === 'exploit') && this.attackDepth !== null && this.depth(u.x, u.z) - this.attackDepth > 16 && near.d > u.T.range * 1.1) {
      this.seekCover(u, near, 8, 0.1, 2);
      return;
    }
    let tx, tz;
    if (g) { tx = g.x + (hash2(u.id, 1, 3) - 0.5) * 24; tz = g.z + (hash2(u.id, 2, 3) - 0.5) * 14; }
    else { tx = near.e.x; tz = near.e.z; }
    const d = Math.hypot(tx - u.x, tz - u.z);
    if (d < 6) { if (!inCover) this.seekCover(u, near, 10, 0.12, 3); return; }
    let hop = Math.min(d, 42);
    if (stopAt && near.d > stopAt) hop = Math.min(hop, Math.max(5, near.d - stopAt));
    // Do not end a bound in the river: carry on to the far bank, or stop short of the near one.
    const wetAt = (k) => sim.map.g[sim.map.idx(u.x + ((tx - u.x) * k) / d, u.z + ((tz - u.z) * k) / d)] === G.WATER;
    if (wetAt(hop)) {
      let k = hop;
      while (k < hop + 16 && k < d && wetAt(k)) k += 1;
      if (!wetAt(k)) hop = k + 2;
      else { while (hop > 4 && wetAt(hop)) hop -= 1; }
    }
    hop = Math.min(hop, d);
    const hx = u.x + ((tx - u.x) * hop) / d, hz = u.z + ((tz - u.z) * hop) / d;
    // A column takes the planned way to its goal, cut at this bound: through dead ground and
    // along roads where they serve, round mud and the guns' field of fire. An assault that has
    // gone in minds the fire less than a battalion only closing up.
    let legs = [[hx, hz]];
    if (this.danger && u.form !== 'line' && d > 12) {
      const care = role === 'assault' && op && op.phase !== 'prepare' ? 0.35 : 0.7;
      const r = sim.router.route(u.cat, u.x, u.z, tx, tz, this.danger, care);
      if (r && r.length) {
        r[r.length - 1] = [tx, tz];
        const wetP = (q) => sim.map.g[sim.map.idx(q[0], q[1])] === G.WATER;
        let c = this.cut(u, r, hop);
        if (wetP(c[c.length - 1])) { c = this.cut(u, r, hop + 14); if (wetP(c[c.length - 1])) c = this.cut(u, r, Math.max(4, hop - 12)); }
        legs = c;
      }
    }
    const first = legs[0];
    // Within reach of the enemy, stop behind the next hedge or wall on the way before crossing it.
    if (near.d < u.T.range * 3.2) {
      const b = this.barrierAhead(u, first[0], first[1], ai.crossed);
      if (b) {
        const front = u.form === 'line' ? (u.side === 0 ? 1.9 : 0.95) : 4;
        const cx = b.x - b.ux * (front + 1.6), cz = b.z - b.uz * (front + 1.6);
        const spot = this.square(u, sim.findCover(u, cx, cz, near.e.x, near.e.z, 7, 6));
        if (spot && spot.v > 0.16) {
          ai.cover = spot; ai.since = 0;
          if (Math.hypot(spot.x - u.x, spot.z - u.z) > 3) sim.orderMove(u, [[spot.x, spot.z]], { face: spot.dir });
          else u.endDir = spot.dir;
          return;
        }
      }
    }
    const end = legs[legs.length - 1];
    sim.orderMove(u, legs, { face: Math.atan2(tx - end[0], tz - end[1]) || Math.atan2(tx - u.x, tz - u.z) });
    ai.route = legs;
  }
  // A garrison's battalion keeps its post on the wall: it lines the palisade there and fires on
  // whoever comes within reach, and it does not march out. The enemy who gets inside the fort
  // is another matter: the reserve goes at him with the bayonet, and so does any battalion he
  // comes close to.
  wallDuty(u, near) {
    const sim = this.sim, map = sim.map, p = u.post;
    if (u.order === 'charge') return true;
    let foe = null, fd = 1e9;
    if (map.fortIn) for (const e of this.foes) {
      if (e.routing || e.gone || !map.fortIn[map.idx(e.x, e.z)]) continue;
      const d = Math.hypot(e.x - u.x, e.z - u.z);
      if (d < fd) { fd = d; foe = e; }
    }
    if (foe && u.morale > 38 && (p.reserve ? fd < 60 : fd < 22) && foe.cat !== 'cav') { sim.orderCharge(u, foe); return true; }
    // The battalions with a post on the wall man it: the whole stockade is shared out among
    // them, each taking the stretch about its post up to halfway to its neighbours', so that if
    // one is driven off the others spread to cover its ground.
    if (!p.reserve && map.cfg.fort) {
      const arc = this.wallShare(u);
      if (arc && (u.form !== 'wall' || !u.wall || Math.abs(u.wall.s0 - arc[0]) > 6 || Math.abs(u.wall.s1 - arc[1]) > 6)) {
        if (u.form === 'wall' || Math.hypot(p.x - u.x, p.z - u.z) < 12) sim.orderWall(u, (arc[0] + arc[1]) / 2, arc[1] - arc[0]);
        else if (!u.path) sim.orderMove(u, [[p.x, p.z]], { face: p.dir });
      }
      return true;
    }
    if (!u.path && Math.hypot(p.x - u.x, p.z - u.z) > 5) {
      if (u.form !== (p.reserve ? 'column' : 'line') && u.formT <= 0) sim.orderForm(u, p.reserve ? 'column' : 'line');
      sim.orderMove(u, [[p.x, p.z]], { face: p.dir });
      return true;
    }
    if (!u.path) {
      if (!p.reserve && u.form !== 'line' && u.formT <= 0) sim.orderForm(u, 'line');
      // It turns from its wall only for formed enemy close on another side.
      const e = near.e, off = Math.abs(angDiff(p.dir, Math.atan2(e.x - u.x, e.z - u.z)));
      if (e.form !== 'skirmish' && near.d < u.T.range * 0.8 && off > 1.3) this.face(u, e, 0.5);
      else if (Math.abs(angDiff(u.dir, p.dir)) > 0.25 && (near.d > u.T.range || off < 1.3)) u.endDir = p.dir;
      this.concentrate(u);
    }
    return true;
  }
  // This battalion's share of the stockade: from halfway to the next battalion's post on one
  // side to halfway to the next on the other, measured along the wall.
  wallShare(u) {
    const map = this.sim.map, f = map.cfg.fort;
    const on = this.mine.filter((o) => o.post && !o.post.reserve && !o.post.house && o.cat === 'inf' && !o.routing && !o.gone && !o.garrison && o.order !== 'charge' && !o.melee);
    if (!on.includes(u)) return null;
    const S = on.map((o) => ({ o, s: map.wallNear(o.post.x, o.post.z) })).sort((a, b) => a.s - b.s), n = S.length, i = S.findIndex((q) => q.o === u);
    if (n === 1) return [S[0].s - f.perLen / 2, S[0].s + f.perLen / 2];
    const prev = S[(i + n - 1) % n].s - (i === 0 ? f.perLen : 0), next = S[(i + 1) % n].s + (i === n - 1 ? f.perLen : 0);
    return [(prev + S[i].s) / 2, (S[i].s + next) / 2];
  }
  // Mutual support: a battalion with nobody in front of it, whose neighbour is in a melee or
  // being charged, goes to fire into the flank of the enemy doing it.
  supportAlly(u, near) {
    const sim = this.sim, ai = u.ai;
    if ((u.tgt && !u.tgt.gone && !u.tgt.routing) || near.d < u.T.range * 0.6 || u.ai.role === 'escort' || this.deploying) return false;
    // Mutual support & overlapping enfilade micro: a battalion with nobody in front of it helps a
    // neighbour in melee/being charged, OR wheels onto the flank of an enemy locked in a firefight
    // with its neighbour to pour in enfilade volleys.
    let ally = null, bd = 60 * 60, fireAlly = null, fbd = 55 * 55;
    for (const o of this.mine) {
      if (o === u || o.cat !== 'inf' || o.routing || o.gone || o.T.form === 'skirmish') continue;
      const d = dist2(o.x, o.z, u.x, u.z);
      const hard = o.melee || this.foes.some((e) => e.order === 'charge' && e.tgt === o);
      if (hard && d < bd) { bd = d; ally = o; }
      else if (!ally && near.d > u.T.range * 1.15 && o.tgt && !o.tgt.gone && !o.tgt.routing && o.tgt.cat === 'inf' && o.tgt.form !== 'skirmish' && d < fbd) { fbd = d; fireAlly = o; }
    }
    if (!ally) ally = fireAlly;
    if (!ally) { ai.support = null; return false; }
    let e = null, ed = 1e12;
    if (ally === fireAlly && ally.tgt && !ally.tgt.gone && !ally.tgt.routing) e = ally.tgt;
    else for (const f of this.foes) { if (f.routing) continue; const d = dist2(f.x, f.z, ally.x, ally.z); if (d < ed) { ed = d; e = f; } }
    if (!e) return false;
    if (u.path && ai.support === e) return true;
    // A point off the enemy's flank, on our side of him, at crisp musket range.
    const ax = e.x - ally.x, az = e.z - ally.z, l = Math.hypot(ax, az) || 1;
    const px = -az / l, pz = ax / l, sg = (u.x - e.x) * px + (u.z - e.z) * pz >= 0 ? 1 : -1;
    const r = u.T.range * (ally === fireAlly ? 0.72 : 0.6), x = clamp(e.x + px * sg * r - (ax / l) * 6, 8, sim.map.W - 8), z = clamp(e.z + pz * sg * r - (az / l) * 6, 8, sim.map.H - 8);
    if (sim.map.solid(x, z) || sim.map.g[sim.map.idx(x, z)] === G.WATER) return false;
    if (ally === fireAlly && !sim.los({ x, z }, e)) return false;
    // And not far from its own place in the line: widen the leash when a neighbour is actively
    // locked in melee or being charged so 2nd-line and wing battalions pour flank volleys in!
    const hardHelp = ally !== fireAlly;
    if (ai.slot && Math.hypot(x - ai.slot.x, z - ai.slot.z) > (hardHelp ? 52 : 34)) return false;
    ai.support = e;
    if (hardHelp && u.form === 'column' && u.formT <= 0 && Math.hypot(e.x - u.x, e.z - u.z) < u.T.range * 1.15) sim.orderForm(u, 'line');
    if (Math.hypot(x - u.x, z - u.z) > 5) this.march(u, x, z, { face: Math.atan2(e.x - x, e.z - z) }, 0.4);
    else u.endDir = Math.atan2(e.x - u.x, e.z - u.z);
    return true;
  }
  // Stands on an objective of ours, a little in front of it toward the enemy, in cover, and lets
  // him come. Several holders spread out along the front.
  holdGround(u, near, g) {
    const sim = this.sim, ai = u.ai;
    let px, pz;
    if (g) {
      // Toward the enemy around the place, which shifts more slowly than the nearest one.
      let ex = 0, ez = 0, n = 0;
      for (const e of this.foes) if (!e.routing && dist2(e.x, e.z, g.x, g.z) < 130 * 130) { ex += e.x; ez += e.z; n++; }
      if (n) { ex /= n; ez /= n; } else { ex = g.x; ez = g.z + this.front * 50; }
      const d0 = Math.hypot(ex - g.x, ez - g.z) || 1;
      const ux = (ex - g.x) / d0, uz = (ez - g.z) / d0, k = Math.min(10, d0 * 0.3), s = (hash2(u.id, 4, 3) - 0.5) * 26;
      px = g.x + ux * k + uz * s; pz = g.z + uz * k - ux * s;
    } else if (ai.post) { px = ai.post.x; pz = ai.post.z; }
    else { px = u.x; pz = u.z; }
    if (Math.hypot(px - u.x, pz - u.z) > 12 && !(ai.cover && Math.hypot(ai.cover.x - px, ai.cover.z - pz) < 12)) {
      const p = sim.openNear(px, pz) || [px, pz];
      ai.cover = null; ai.since = 0;
      this.march(u, p[0], p[1], { face: Math.atan2(near.e.x - p[0], near.e.z - p[1]) }, 0.8);
      return;
    }
    this.seekCover(u, near, 12, 0.1, 3);
  }
  // Holds the battalion at k times musket range from the enemy, in cover where there is any.
  // Returns false once it is well clear and can go about its business.
  standoff(u, near, k) {
    const sim = this.sim, R = u.T.range * k;
    if (u.path) return true;
    if (near.d < R - 6) {
      const back = R - near.d + 2;
      const x = u.x + ((u.x - near.e.x) / near.d) * back, z = u.z + ((u.z - near.e.z) / near.d) * back;
      const spot = this.square(u, sim.findCover(u, x, z, near.e.x, near.e.z, 8, 0));
      const good = spot && spot.v > 0.15;
      const p = good ? spot : { x, z, dir: Math.atan2(near.e.x - x, near.e.z - z) };
      u.ai.cover = good ? spot : null; u.ai.since = 0;
      this.march(u, p.x, p.z, { face: p.dir }, 1.5);
      return true;
    }
    if (near.d < R + 8) { this.seekCover(u, near, 8, 0.12, 0); return true; }
    return false;
  }
  // A worn battalion falls back out of musket range to rally, instead of fighting on until it
  // breaks and takes its neighbours' nerve with it. Another is sent to take its place. It
  // returns once its morale has recovered.
  rest(u, near) {
    const sim = this.sim, ai = u.ai;
    if (this.pol && this.pol.v5Survival) {
      const cap = Math.max(25, u.maxMorale || u.T.morale);
      const isGd = this.isGuard(u);
      const baseEnter = isGd ? 38 : 30;
      const enterLim = Math.min(baseEnter, cap * 0.72);
      const preRout = u.morale < Math.min(isGd ? 42 : 33, cap * 0.78) && (u.heat || 0) > 0.35;
      const exitLim = Math.min(isGd ? 56 : 54, cap * 0.84);
      const tooClose = this.pol.v5OpTempo && near && near.e.cat === 'inf' && !near.e.routing &&
        (near.d < 24 || (near.e.order === 'charge' && near.e.tgt === u && near.d < 36));
      if (!ai.rest && (u.morale < enterLim || preRout) && !u.melee && !tooClose && near.d < u.T.range * 1.4) {
        ai.rest = true; this.planT = 0;
        this.say(`${u.name} fall back to re-form`);
      }
      if (!ai.rest) return false;
      if ((u.morale >= exitLim && (u.heat || 0) < 0.25) || (this.pol.v5OpTempo && near && near.e.order === 'charge' && near.e.tgt === u && near.d < 34)) { ai.rest = false; this.planT = 0; return false; }
      if (!u.path && near.d < u.T.range * 1.5) {
        const back = this.front * -1, d = u.T.range * 1.7 - near.d + 6;
        let x = clamp(u.x + ((u.x - near.e.x) / Math.max(1, near.d)) * d * 0.5, 10, sim.map.W - 10);
        const z = clamp(u.z + back * d, 10, sim.map.H - 10);
        const face = Math.atan2(near.e.x - x, near.e.z - z);
        let bestP = this.dry(x, z, face), bestClear = -1e9;
        for (const ox of [0, 18, -18, 36, -36, 54, -54]) {
          const cx = clamp(x + ox, 10, sim.map.W - 10);
          const p = this.dry(cx, z, face);
          const clear = this.mine.reduce((mn, o) => (o !== u && !o.routing && !o.gone && !o.garrison && o.form !== 'skirmish' ? Math.min(mn, Math.hypot(o.x - p[0], o.z - p[1])) : mn), 999);
          const sc = Math.min(clear, 26) - Math.abs(ox) * 0.12;
          if (sc > bestClear) { bestClear = sc; bestP = p; }
          if (clear >= 22) break;
        }
        this.march(u, bestP[0], bestP[1], { face: Math.atan2(near.e.x - bestP[0], near.e.z - bestP[1]) }, 1.6);
      } else if (!u.path) this.face(u, near.e);
      return true;
    }
    const worn = u.morale < 34 || (u.alive < u.n0 * 0.4 && u.morale < 55);
    if (!ai.rest && worn && !u.melee && near.d < u.T.range * 1.4) {
      ai.rest = true; this.planT = 0;
      this.say(`${u.name} fall back to re-form`);
    }
    if (!ai.rest) return false;
    if (u.morale > Math.min(60, u.maxMorale * 0.85) && !worn) { ai.rest = false; this.planT = 0; return false; }
    if (!u.path && near.d < u.T.range * 1.5) {
      const back = this.front * -1, d = u.T.range * 1.7 - near.d + 6;
      const x = clamp(u.x + ((u.x - near.e.x) / Math.max(1, near.d)) * d * 0.5, 10, sim.map.W - 10);
      const z = clamp(u.z + back * d, 10, sim.map.H - 10);
      const face = Math.atan2(near.e.x - x, near.e.z - z);
      let bestP = this.dry(x, z, face), bestClear = -1e9;
      for (const ox of [0, 18, -18, 36, -36, 54, -54]) {
        const cx = clamp(x + ox, 10, sim.map.W - 10);
        const p = this.dry(cx, z, face);
        const clear = this.mine.reduce((mn, o) => (o !== u && !o.routing && !o.gone && !o.garrison && o.form !== 'skirmish' ? Math.min(mn, Math.hypot(o.x - p[0], o.z - p[1])) : mn), 999);
        const sc = Math.min(clear, 26) - Math.abs(ox) * 0.12;
        if (sc > bestClear) { bestClear = sc; bestP = p; }
        if (clear >= 22) break;
      }
      this.march(u, bestP[0], bestP[1], { face: Math.atan2(near.e.x - bestP[0], near.e.z - bestP[1]) }, 1.6);
    } else if (!u.path) this.face(u, near.e);
    return true;
  }
  // The reserve waits out of musket range: behind the main effort on the attack, behind the
  // objective most threatened on the defence. If the enemy comes to it, it fights where it stands.
  reserve(u, near) {
    const sim = this.sim, ai = u.ai;
    if (!this.isReserve(u)) return false;
    if (near.d < u.T.range * 1.1) {
      ai.committed = true;
      if (this.posture === 'offensive' && this.op) { ai.role = 'assault'; u.goal = this.op.o; }
      else { ai.role = 'hold'; u.goal = this.obj.filter((q) => q.o.owner === this.side).map((q) => q.o).sort((a, b) => dist2(a.x, a.z, u.x, u.z) - dist2(b.x, b.z, u.x, u.z))[0] || null; ai.post = { x: u.x, z: u.z, dir: u.dir }; }
      this.say(`${u.name} drawn into the fight`);
      this.planT = 0;
      return false;
    }
    if (this.lineDepth === null) return true;
    let x, dd;
    if (this.posture === 'offensive' && this.op) {
      x = this.op.o.x; dd = (this.attackDepth !== null ? this.attackDepth : this.lineDepth) - 30;
    } else {
      const q = this.hot ? this.q(this.hot) : this.obj.filter((q) => q.o.owner === this.side).sort((a, b) => b.threat - a.threat)[0];
      if (q) { x = q.o.x; dd = this.depth(q.o.x, q.o.z) - 26; }
      else { x = (this.minX + this.maxX) / 2; dd = this.lineDepth - 30; }
    }
    x = clamp(x, 20, sim.map.W - 20);
    let z = clamp(dd * this.front, 10, sim.map.H - 10);
    // Its place as the third line, behind the second, when the order of battle gives it one.
    if (ai.slot) { x = ai.slot.x; z = ai.slot.z; }
    if (!u.path && Math.hypot(x - u.x, z - u.z) > 10) {
      if (u.form !== 'column') sim.orderForm(u, 'column');
      const p = sim.openNear(x, z) || [x, z];
      this.march(u, p[0], p[1], { face: this.front > 0 ? 0 : Math.PI }, 1.2);
    }
    return true;
  }
  // A battalion's frontage in paces, in line or in column, as the order of battle reckons it.
  frontOf(u, form) {
    const files = Math.ceil(Math.max(6, u.alive - 3) / (this.side === 0 ? 3 : 2));
    return (form === 'column' ? Math.max(4, Math.round(files * 0.45)) : files) * 1.1;
  }
  // Who does what. Given a posture (spec.defensive), a main effort (spec.o, or none) and a
  // concentration (spec.mass more battalions drawn in to it), each battalion of the two lines
  // gets the place its ground faces and its work there: assault, pin, hold or stand. The first
  // line is spread from flank to flank across the objectives, at intervals no wider than a
  // battalion's front, and each battalion works at the objective nearest its place. The second
  // line stands behind the intervals nearest the main effort (or the place most threatened).
  //
  // This is the one allocation of the foot. frame() gives the places from it, and the staff's
  // forecast is told it (dutyTable), so that the plan the commander weighs is the plan the army
  // would carry out. With `live` the General's standing choices are settled and kept (where the
  // line is centred, who has been drawn into the attack). Without it nothing is changed: a plan
  // is only being weighed.
  duties(spec, live) {
    const sim = this.sim, map = sim.map, objs = map.objectives, doc = DOCTRINE[this.side];
    const L1 = this.line1 || [], L2 = this.line2 || [];
    const main = spec.o && !spec.defensive ? spec.o : null;
    const kindOf = (o) => (o.owner === this.side ? 'hold' : main === o ? 'assault' : spec.defensive ? 'stand' : 'pin');
    const nearO = (x) => objs.reduce((a, o) => (Math.abs(o.x - x) < Math.abs(a.x - x) ? o : a));
    const out = { row: [], second: [], kindOf, main, cx: map.W / 2 };
    if (!L1.length || !objs.length) return out;
    const ws = L1.map((u) => this.frontOf(u, 'line')), sumW = ws.reduce((a, w) => a + w, 0), meanW = sumW / ws.length;
    const xl = Math.min(...objs.map((o) => o.x)) - 25, xr = Math.max(...objs.map((o) => o.x)) + 25;
    const gap = L1.length > 1 ? clamp((xr - xl - sumW) / (L1.length - 1), doc.gap, meanW) : 0;
    const tot = sumW + gap * (L1.length - 1);
    // Where the line is centred is settled once, when it is first drawn up, a little toward the
    // first main effort. A later main effort is weighted by the second line and the reserve, not
    // by sliding the whole first line sideways across the field.
    let lcx = this.lineCx;
    if (lcx === undefined) { lcx = main ? lerp((xl + xr) / 2, main.x, 0.35) : (xl + xr) / 2; if (live) this.lineCx = lcx; }
    const cx = out.cx = clamp(lcx, tot / 2 + 8, map.W - tot / 2 - 8);
    let c = cx - tot / 2;
    const row = out.row = L1.map((u, i) => { const x = c + ws[i] / 2; c += ws[i] + gap; return { u, x, w: ws[i], o: nearO(x) }; });
    // The battalion nearest the main effort attacks it, whichever objective it stands nearest.
    if (main && !row.some((r) => r.o === main)) row.reduce((a, r) => (Math.abs(r.x - main.x) < Math.abs(a.x - main.x) ? r : a)).o = main;
    if (this.pol.v5OpTempo && main && L1.length >= 2) {
      let nMain = row.filter((r) => r.o === main).length;
      while (nMain < 2) {
        const elig = row.filter((r) => {
          if (r.o === main) return false;
          const k = kindOf(r.o);
          return k === 'pin' || k === 'stand' || (k === 'hold' && ((this.q(r.o) || {}).threat || 0) < 10);
        });
        if (!elig.length) break;
        elig.reduce((a, r) => (Math.abs(r.x - main.x) < Math.abs(a.x - main.x) ? r : a)).o = main;
        nMain++;
      }
    }
    // Concentration: an attack on this place has been put off for want of strength, or the plan
    // asks for weight, so the quiet sectors are stripped. The battalions of the first line
    // nearest the main effort that are only pinning elsewhere, or holding ground nobody
    // threatens, are drawn into it.
    if (main && spec.mass) {
      // A battalion once drawn in stays with the attack: it is sent back to hold only when its own
      // ground comes under real threat, not each time a threat estimate crosses a line.
      const thr = (r) => (this.q(r.o) || {}).threat || 0;
      const quiet = (r, lim) => { const k = kindOf(r.o); return r.o !== main && (k === 'pin' || k === 'stand' || (k === 'hold' && thr(r) < lim)); };
      let drawn;
      if (live) { if (!this.massU || this.massU.o !== main) this.massU = { o: main, set: new Set() }; drawn = this.massU.set; }
      else drawn = new Set(this.massU && this.massU.o === main ? this.massU.set : []);
      let k = 0;
      for (const r of row) {
        if (!drawn.has(r.u) || k >= spec.mass) continue;
        if (r.o === main) continue;
        if (quiet(r, 25)) { r.o = main; k++; } else drawn.delete(r.u);
      }
      for (const u of [...drawn]) if (!row.some((r) => r.u === u)) drawn.delete(u);
      for (; k < spec.mass; k++) {
        // (spec.from: only the battalions to the west of the place, or only those to the east.)
        const q = row.filter((r) => quiet(r, 10) && (!spec.from || (r.x - main.x) * spec.from > 0));
        if (!q.length) break;
        const r = q.reduce((a, r) => (Math.abs(r.x - main.x) < Math.abs(a.x - main.x) ? r : a));
        r.o = main; drawn.add(r.u);
      }
    }
    // The second line: behind the intervals of the first (a and b are the battalions of the
    // first line on either hand), most of it behind the main effort or the place most threatened.
    if (L2.length) {
      // The last main effort is kept in mind for a while when there is none (between an attack put
      // off and the next), so the second line does not march away and back again.
      let fx;
      if (live) {
        if (main) this.lastFx = { x: main.x, t: sim.time };
        fx = this.steady('l2fx', main ? main.x : this.lastFx && sim.time - this.lastFx.t < 40 ? this.lastFx.x : (this.focusPoint() || { x: cx }).x, 20);
      } else fx = main ? main.x : (this.hot || { x: cx }).x;
      const cand = [], n = row.length;
      for (let i = 0; i + 1 < n; i++) cand.push({ x: (row[i].x + row[i + 1].x) / 2, a: i, b: i + 1 });
      for (let k = 1; cand.length < L2.length; k++) {
        cand.push({ x: row[0].x - k * meanW, a: 0, b: 0 });
        cand.push({ x: row[n - 1].x + k * meanW, a: n - 1, b: n - 1 });
      }
      const pick = cand.sort((a, b) => Math.abs(a.x - fx) - Math.abs(b.x - fx)).slice(0, L2.length).sort((a, b) => a.x - b.x);
      L2.forEach((u, i) => {
        const q = pick[i], zo = nearO(q.x);
        out.second.push({ u, x: q.x, a: q.a, b: q.b, o: kindOf(zo) === 'assault' || (main && Math.abs(q.x - main.x) < 60) ? main : zo });
      });
    }
    return out;
  }
  // Tells the staff's forecast the army's own order of battle: for an attacking plan, what each
  // battalion of the two lines would be given to do (duties), where a pinning battalion would
  // stand, who would march round the flank, and what the reserve once sent is doing. Plans.assign
  // uses it for this army in place of its own reckoning of who is nearest.
  // The table is worked out here and now for every attacking plan the staff may weigh, from the
  // army as it stands at the moment the forecast's picture of the field was taken. A consultation
  // runs over many seconds, and a plan weighed late must not be given an order of battle newer
  // than the field it is weighed on, nor newer than the plans weighed before it. A plan that was
  // not open at that moment has no entry, and the forecast then reckons it by its own rule.
  dutyTable(S) {
    if (!(this.line1 && this.line1.length)) return;
    const table = new Map();
    // (Every form an assault on each of his places can take, so that any refinement the staff
    // tries, of a standing course or of a plan adopted earlier, has its entry. And the
    // concentration already made, which the refinements must respect.)
    const plans = Plans.candidates(S, this.side).filter((p) => ['assault', 'turn', 'feint'].includes(p.kind));
    for (const o of new Set(plans.filter((p) => p.kind === 'assault').map((p) => p.o))) for (const q of Plans.forms(o)) plans.push(q);
    if (this.cplan && ['assault', 'turn', 'feint'].includes(this.cplan.plan.kind)) plans.push(this.cplan.plan);
    if (!S.held) S.held = [null, null];
    S.held[this.side] = this.mass && this.mass.n ? { o: this.sim.map.objectives.indexOf(this.mass.o), n: this.mass.n, from: this.mass.from || 0 } : null;
    for (const p of plans) { const k = Plans.key(p); if (!table.has(k)) table.set(k, this.dutyFor(p)); }
    if (!S.duty) S.duty = [null, null];
    S.duty[this.side] = { of: (plan) => table.get(Plans.key(plan)) || null };
  }
  dutyFor(plan) {
    const map = this.sim.map, objs = map.objectives, o = objs[plan.o], m = new Map(), back = DOCTRINE[this.side].back;
    if (!o) return m;
    const held = this.mass && this.mass.o === o ? this.mass : null;
    const Du = this.duties({ defensive: false, o, mass: Math.max(plan.mass || 0, held ? held.n : 0), from: plan.from || (held ? held.from : 0) || 0 }, false);
    // A pin's mark, as frame() sets it: musket range short of the defence, or the place itself
    // if nobody holds it.
    const pinZ = (ob, behind) => {
      let dE = 1e9, n = 0;
      for (const e of this.foes) { if (e.routing || e.cat === 'cav' || dist2(e.x, e.z, ob.x, ob.z) > 65 * 65) continue; n++; dE = Math.min(dE, this.depth(e.x, e.z)); }
      const dO = this.depth(ob.x, ob.z);
      return clamp(((n ? Math.min(dE, dO) - 37 * 1.05 : dO) - behind) * this.front, 10, map.H - 10);
    };
    const put = (u, ob, line, x) => {
      // Not a battalion re-forming out of the line, nor one detached to a flank or the guns.
      if (!u.ai || u.ai.rest || u.ai.role === 'flank' || u.ai.role === 'escort' || !this.formed(u)) return;
      const kind = Du.kindOf(ob);
      m.set(u.id, { kind, o: objs.indexOf(ob), line, x, z: kind === 'pin' ? pinZ(ob, line === 2 ? back : 0) : 0 });
    };
    for (const r of Du.row) put(r.u, r.o, 1, r.x);
    for (const q of Du.second) put(q.u, q.o, 2, q.x);
    // The two battalions of the second line that would go round the flank (planTurn).
    if (plan.kind === 'turn') {
      const cand = this.turnPool();
      if (cand.length >= 2) for (const u of cand.slice().sort((a, b) => (b.x - a.x) * plan.flank).slice(0, 2)) m.set(u.id, { kind: 'turn', o: plan.o, line: 2, x: u.x, z: 0 });
    }
    const r = this.resU, sent = r && !r.gone && !r.routing && this.sentOn(r);
    if (sent) m.set(r.id, { kind: sent.role === 'assault' ? (sent.o === o ? 'assault' : 'stand') : 'hold', o: objs.indexOf(sent.o), line: 1, x: sent.o.x, z: 0 });
    return m;
  }
  // The order of battle -----------------------------------------------------------
  // Gives every battalion of the line its place: first line or second, where it stands, which
  // way it faces and in what formation. The army keeps one line from flank to flank, and the
  // same battalions keep their places in it. What each does comes from the ground in front of
  // it: the battalions facing the main effort attack, those facing another enemy objective pin
  // it, those on our own ground hold it. Run at every look, so the places move as the attack
  // goes forward and the enemy shifts.
  frame() {
    const sim = this.sim, map = sim.map, op = this.op, doc = DOCTRINE[this.side];
    const ahead = this.front > 0 ? 0 : Math.PI, defensive = this.posture === 'defensive';
    const width = (u, form) => this.frontOf(u, form);
    const objs = map.objectives;
    if (this.base === null && this.lineDepth !== null) this.base = this.lineDepth;
    // While deploying, no battalion's place lies more than a short march beyond where the army
    // stood at first.
    const lim = this.deploying && this.base !== null ? this.base + 42 : 1e9;
    const A = [];
    for (const u of this.mine) {
      if (!u.ai) continue;
      u.ai.slot = null;
      if (!this.formed(u) || u.T.form === 'skirmish' || u.ai.rest || this.isReserve(u) || u.post || this.sentOn(u)) continue;
      if (u.ai.role === 'flank' || u.ai.role === 'escort' || u.ai.brig) continue;
      A.push(u);
    }
    const slots = [];
    this.mainD = null;
    this.ext = new Map();
    if (!A.length || this.lineDepth === null || !objs.length) { this.slots = slots; return; }
    // Who stands in which line. At the start, every other battalion along the front steps back
    // to form the second line. Later a battalion that drops out is replaced from the second line,
    // and a worn one in the first line changes places with a fresh one behind it.
    const inA = new Set(A);
    // The order of battle is kept, not drawn up afresh: a battalion keeps its line and its place
    // in the line, left to right, through a halt to rest, a turn in a house or a ride round a
    // flank, and leaves it only when it is destroyed, breaks, or becomes the reserve. Only then,
    // or for a relief, does anyone change places, so battalions never cross each other's front.
    const member = (u) => !u.gone && !u.routing && u.ai && u.T.form !== 'skirmish' && !this.isReserve(u) && !u.ai.brig && !this.sentOn(u);
    let L1 = (this.line1 || []).filter(member), L2 = (this.line2 || []).filter(member);
    const byX = (L, u) => { const i = L.findIndex((o) => o.x > u.x); if (i < 0) L.push(u); else L.splice(i, 0, u); };
    if (!L1.length && !L2.length) {
      const s = [...A].sort((a, b) => a.x - b.x), n1 = Math.max(1, Math.ceil(s.length * 0.6));
      // An army already drawn up in two lines keeps them as they stand.
      const fwd = Math.max(...s.map((u) => this.depth(u.x, u.z))), rear = s.filter((u) => this.depth(u.x, u.z) < fwd - 16);
      if (rear.length && rear.length < s.length) { L1 = s.filter((u) => !rear.includes(u)); L2 = rear; }
      else {
        const pick = new Set();
        for (let i = 0; i < n1; i++) pick.add(s[n1 > 1 ? Math.round((i * (s.length - 1)) / (n1 - 1)) : s.length >> 1]);
        L1 = s.filter((u) => pick.has(u)); L2 = s.filter((u) => !pick.has(u));
      }
    } else for (const u of A) if (!L1.includes(u) && !L2.includes(u)) byX(L2, u);
    // Battalions away in a brigade still count: sending two from the second line round a flank
    // does not call two from the first line back to fill their places.
    let away = 0;
    for (const u of this.mine) if (u.ai && u.ai.brig && !u.routing && u.T.form !== 'skirmish' && u.cat === 'inf') away++;
    const n1 = Math.max(1, Math.min(L1.length + L2.length, Math.ceil((L1.length + L2.length + away) * 0.6)));
    const fresh = this.pol && this.pol.v5Survival
      ? (u) => this.weight(u) * (u.rallies > 0 && this.armedShare(u) < 0.5 ? 0.55 : 1)
      : (u) => this.weight(u);
    while (L1.length < n1 && L2.length) { const b = L2.reduce((a, u) => (fresh(u) > fresh(a) ? u : a)); L2 = L2.filter((u) => u !== b); byX(L1, b); }
    while (L1.length > n1) { const w = L1.reduce((a, u) => (fresh(u) < fresh(a) ? u : a)); L1 = L1.filter((u) => u !== w); byX(L2, w); }
    // Immediate relief for any first-line battalion that fell back to rest: plug the gap in the
    // front line at once from the second line without waiting on reliefT.
    for (let i = 0; i < L1.length && L2.length; i++) {
      const w = L1[i];
      if (!w.ai || !w.ai.rest) continue;
      const b = L2.filter((u) => inA.has(u) && !this.isGuard(u) && u.morale > 50).reduce((a, u) => (!a || u.morale > a.morale ? u : a), null);
      if (!b) break;
      L1[i] = b; L2 = L2.filter((u) => u !== b); byX(L2, w);
      this.say(`${b.name} step up to fill ${w.name}'s place`);
    }
    if (L2.length && sim.time > (this.reliefT || 0)) {
      // The Guard is not spent relieving a tired line battalion.
      const w = L1.reduce((a, u) => (u.morale < a.morale ? u : a)), b = L2.filter((u) => inA.has(u) && !this.isGuard(u)).reduce((a, u) => (!a || u.morale > a.morale ? u : a), null);
      if (b && w.morale < 46 && b.morale > w.morale + 20 && !w.melee) {
        L1 = L1.map((u) => (u === w ? b : u)); L2 = L2.filter((u) => u !== b); byX(L2, w);
        this.reliefT = sim.time + 22;
        this.say(`${b.name} move up to relieve ${w.name}`);
      }
    }
    this.line1 = L1; this.line2 = L2;
    // Who does what: the one allocation of the foot (duties), which the staff's forecast shares.
    const massed = op && this.mass && this.mass.o === op.o ? this.mass : null;
    const Du = this.duties({ defensive, o: op ? op.o : null, mass: massed ? massed.n : 0, from: massed ? massed.from || 0 : 0 }, true);
    // What lies in front of each objective, and what the battalions facing it are to do.
    const Z = new Map();
    let holdD = 0, holdN = 0;
    for (const o of objs) {
      let ex = 0, ez = 0, dE = 1e9;
      const def = [];
      for (const e of this.foes) {
        if (e.routing || e.cat === 'cav' || dist2(e.x, e.z, o.x, o.z) > 65 * 65) continue;
        ex += e.x; ez += e.z; def.push(e);
        dE = Math.min(dE, this.depth(e.x, e.z));
      }
      const n = def.length, dO = this.depth(o.x, o.z), range = 37;
      const kind = Du.kindOf(o);
      let D, dir = ahead, zf = null;
      if (kind === 'hold') {
        // On our own ground: facing the enemy about the place, on the slope the drill prefers.
        let hx = 0, hz = 0, k = 0;
        for (const e of this.foes) if (!e.routing && dist2(e.x, e.z, o.x, o.z) < 130 * 130) { hx += e.x; hz += e.z; k++; }
        if (k) dir = ahead + clamp(angDiff(ahead, Math.atan2(hx / k - o.x, hz / k - o.z)), -0.6, 0.6);
        dir = this.steady('hd' + o.name, dir, 0.2, true);
        D = this.steady('hD' + o.name, dO + this.holdOffset(o, dir, 24) * Math.cos(angDiff(ahead, dir)), 7);
        holdD += D; holdN++;
      } else {
        // Against the enemy's ground: pins stand at musket range from the defence, or on the
        // place if nobody holds it. The attack waits at its start line out of musket range while
        // the guns work, then goes forward in bounds, its mark a few paces ahead of its
        // battalions.
        const front = n ? Math.min(dE, dO) : dO;
        zf = n ? front : null;
        if (kind === 'assault') {
          const start = this.steady('as' + o.name, front - range * 1.7, 8), ph = op.phase;
          let st = this.aState;
          if (!st || st.o !== o) st = this.aState = { o, D: null };
          // Once the attack goes in it is given its mark on the objective at once: one order to
          // advance, not a new one at every bound. The battalions keep together by pace (see
          // dress), and halt to fire only when the enemy is close (infantry).
          // (Gathering further back until the odds were met was tried and lost more than it saved:
          // the longer approach under fire weakened the assault. MODELS.md, iteration 9.)
          if (ph === 'prepare') D = start;
          else if (ph === 'repulsed') D = start - 12;
          // Exploiting, the attack stands just past the centre, inside the place (radius 18), so
          // the place is taken: 22 paces on, a column's narrow frontage left it outside.
          else D = dO + (ph === 'exploit' ? 12 : 6);
          D = Math.min(D, lim);
          st.D = D;
          this.mainD = D;
        // Pins stand at musket range throughout: holding them back while the attack prepared was
        // tried and let the defence shift its fire and reserves (MODELS.md, iteration 9).
        } else if (this.pol.v5OpTempo && kind === 'pin' && n > 0) {
          const qO = this.q(o), outnumbered = qO && qO.theirs > 25 && qO.ours < qO.theirs * 0.7;
          D = this.steady('pD' + o.name, front - range * (outnumbered ? 1.08 : 0.92), 8);
        } else D = this.steady('pD' + o.name, n ? front - range * 1.05 : dO, 8);
        if (n) dir = ahead + clamp(angDiff(ahead, Math.atan2(ex / n - o.x, ez / n - (D * this.front))), -0.5, 0.5);
        dir = this.steady('zd' + o.name, dir, 0.15, true);
      }
      Z.set(o, { o, kind, D, dir, def, front: zf });
    }
    // On the defensive, the battalions facing ground we do not hold stand level with our holders.
    // (Keeping this line 2.1 musket ranges from his front was tried and lost more than it saved:
    // the holders were left without the battalions beside them. MODELS.md, iteration 10.)
    for (const z of Z.values()) if (z.kind === 'stand') z.D = holdN ? holdD / holdN : this.lineDepth;
    for (const z of Z.values()) if (z.kind !== 'hold') z.D = Math.min(z.D, lim);
    // The first line, where the duties place it, each battalion with the ground it works at.
    const cx = Du.cx;
    const row = Du.row.map((r) => ({ u: r.u, x: r.x, w: r.w, z: Z.get(r.o) }));
    const Ds = row.map((r) => r.z.D);
    // The line keeps together: no battalion more than a short way ahead of or behind its
    // neighbours, except that the attack may lead and holders stay on their ground.
    for (let pass = 0; pass < 4; pass++) for (let i = 0; i < row.length; i++) for (const j of [i - 1, i + 1]) {
      if (j < 0 || j >= row.length) continue;
      if (row[i].z.kind !== 'hold' && Ds[i] < Ds[j] - 34) Ds[i] = Ds[j] - 34;
      if (row[i].z.kind !== 'assault' && row[i].z.kind !== 'hold' && Ds[i] > Ds[j] + 34) Ds[i] = Ds[j] + 34;
    }
    const pressing = op && (op.phase === 'assault' || op.phase === 'exploit');
    const nAs = row.filter((r) => r.z.kind === 'assault').length;
    let ai = 0;
    // Each battalion faces square to the line through its neighbours, turned a little toward
    // the enemy in front of it. Holders face the threat to their ground.
    const facing = (i) => {
      const r = row[i], a = Math.max(0, i - 1), b = Math.min(row.length - 1, i + 1);
      if (r.z.kind === 'hold' || a === b) return r.z.dir;
      const tx = row[b].x - row[a].x, tz = (Ds[b] - Ds[a]) * this.front * 0.5;
      let n = Math.atan2(tx, tz) + Math.PI / 2;
      if (Math.abs(angDiff(ahead, n)) > Math.PI / 2) n += Math.PI;
      n += clamp(angDiff(n, r.z.dir), -0.2, 0.2);
      return ahead + clamp(angDiff(ahead, n), -0.4, 0.4);
    };
    // The battalion of the attack nearest the place carries it: its mark is on the place itself,
    // not beside it. A place is taken by standing on it, and an attack whose battalions all passed
    // to either side of it beat the defence and still did not hold the ground.
    let iC = -1;
    if (pressing) {
      let bd = 1e9;
      row.forEach((r, i) => { const d = Math.abs(r.x - op.o.x); if (r.z.kind === 'assault' && r.z.o === op.o && inA.has(r.u) && d < bd) { bd = d; iC = i; } });
    }
    row.forEach((r, i) => {
      const k = r.z.kind, D = Math.min(Ds[i], k === 'hold' ? 1e9 : lim);
      let x = r.x, z = D * this.front, dir = facing(i), form = 'line';
      if (i === iC) { x = op.o.x; if (op.phase === 'exploit') z = Math.min(this.depth(op.o.x, op.o.z) + 3, lim) * this.front; }
      if (k === 'assault' && doc.attack === 'column') {
        const underFire = !pressing && this.danger && this.danger[sim.router.cell(x, z)] > 1.2;
        form = underFire ? 'line' : (doc.mixed && nAs >= 3 && ai > 0 && ai < nAs - 1 ? 'line' : 'column');
      }
      if (k === 'assault') ai++;
      // Overlap: a battalion of the attack beyond the end of the defence wheels in on its flank.
      if (k === 'assault' && pressing && r.z.def.length) {
        const lx = Math.cos(dir), lz = -Math.sin(dir), lat = r.z.def.map((e) => (e.x - x) * lx + (e.z - z) * lz);
        if (Math.max(...lat) < -(r.w / 2 + 3)) { dir -= 0.5; x += Math.sin(dir) * 8; z += Math.cos(dir) * 8; }
        else if (Math.min(...lat) > r.w / 2 + 3) { dir += 0.5; x += Math.sin(dir) * 8; z += Math.cos(dir) * 8; }
      }
      if (inA.has(r.u)) slots.push({ u: r.u, x, z, dir, form, line: 1, w: r.w, o: r.z.o, kind: k, D });
    });
    // The second line: behind the intervals of the first, most of it behind the main effort or
    // the place most threatened, in column ready to move.
    for (const q of Du.second) {
      if (!inA.has(q.u)) continue;
      // (In a counter-attack the supports behind its place come up into the intervals of the first line.)
      const zk = Z.get(q.o), up = !!this.ctr && zk.o === this.ctr.o, D = (Ds[q.a] + Ds[q.b]) / 2 - (up ? 0 : doc.back);
      slots.push({ u: q.u, x: q.x, z: D * this.front, dir: (row[q.a].z.dir + row[q.b].z.dir) / 2, form: doc.second, line: 2, w: width(q.u, 'column'), o: zk.o, kind: zk.kind, D, ctr: up });
    }
    // The reserve: a third line behind the main effort, or behind the place most threatened.
    const res = this.reserveUnit();
    if (res && res.ai) {
      let bx, bD;
      if (!defensive && op && this.mainD !== null) { bx = op.o.x; bD = this.mainD - doc.back - 22; }
      else {
        const fo = this.focusPoint();
        const q = fo && fo.owner === this.side ? this.q(fo) : this.hot ? this.q(this.hot) : this.obj.filter((q) => q.o.owner === this.side).sort((a, b) => b.threat - a.threat)[0];
        if (q) { bx = q.o.x; bD = this.depth(q.o.x, q.o.z) - doc.back - 18; }
        else { bx = cx; bD = this.lineDepth - doc.back - 18; }
      }
      slots.push({ u: res, x: bx, z: bD * this.front, dir: ahead, form: 'column', line: 3, w: width(res, 'column'), o: null, kind: 'reserve' });
    }
    // The reserve once sent keeps a place of its own, given by what it was sent to do. Sent in
    // with an attack, it waits behind the centre of the attack's first line while the guns
    // prepare, and goes in on the place itself when the columns go. Sent to hold a place of
    // ours, it stands on it with the holders.
    const gd = this.resU && !this.resU.gone && !this.resU.routing && this.resU.ai && this.formed(this.resU) && !this.resU.ai.rest ? this.resU : null, sent = gd && this.sentOn(gd);
    if (sent) {
      const zo = Z.get(sent.o), dO = this.depth(sent.o.x, sent.o.z);
      if (sent.role === 'assault') {
        const form = pressing && doc.attack !== 'column' ? 'line' : 'column';
        const D = pressing ? Math.min(dO + (op.phase === 'exploit' ? 12 : 6), lim) : (this.mainD !== null ? this.mainD : zo.D) - doc.back;
        slots.push({ u: gd, x: sent.o.x, z: D * this.front, dir: zo.dir, form, line: pressing ? 1 : 2, w: width(gd, form), o: sent.o, kind: 'assault', D });
      } else slots.push({ u: gd, x: sent.o.x, z: zo.D * this.front, dir: zo.dir, form: 'line', line: 1, w: width(gd, 'line'), o: sent.o, kind: 'hold', D: zo.D });
    }
    // No two battalions on one spot: places that overlap are pushed apart sideways.
    for (const s of slots) s.z = clamp(s.z, 10, map.H - 10);
    // Nor a battalion among the guns: where a battery stands (or is driving to) is its ground, and
    // the battalions close up to either side of it, as a line leaves intervals for its batteries.
    const all = slots.slice();
    for (const b of this.mine) {
      if (b.cat !== 'art' || b.routing) continue;
      const e = b.path ? b.path[b.path.length - 1] : [b.x, b.z];
      all.push({ x: e[0], z: e[1], w: b.halfW * 2, guns: true });
    }
    for (let pass = 0; pass < 16; pass++) {
      let moved = false;
      all.sort((a, b) => a.x - b.x);
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
        const a = all[i], b = all[j];
        if (b.x - a.x > 50) break;
        if (a.guns && b.guns) continue;
        if (a.guns || b.guns) {
          // The guns' own ground, and the ground close behind them: a battalion posted there is
          // masked by the battery and must march through it to go forward.
          const g = a.guns ? a : b, o = a.guns ? b : a, behind = (g.z - o.z) * this.front;
          if (behind < -11 || behind > 30) continue;
        } else if (Math.abs(b.z - a.z) > 16) continue;
        const need = (a.w + b.w) / 2 + 4 - (b.x - a.x);
        if (need <= 0) continue;
        if (a.guns) b.x += need; else if (b.guns) a.x -= need; else { a.x -= need / 2; b.x += need / 2; }
        moved = true;
      }
      for (const s of slots) s.x = clamp(s.x, s.w / 2 + 6, map.W - s.w / 2 - 6);
      if (!moved) break;
    }
    // Each battalion's work follows from its place.
    // Orders go out when the general decides something (a new posture, a new main effort, the
    // next phase of the attack): then every place is given afresh. Between decisions a place
    // changes only when the new one has stood for some seconds, so a battalion is not marched off
    // and called back because an estimate crossed a line and crossed it again.
    const epoch = this.posture + '|' + (op ? op.o.name + op.phase + op.t0 : '') + '|' + this.deploying + '|' + (this.mass ? this.mass.n + ':' + (this.mass.from || 0) : 0);
    const anew = epoch !== this.epoch;
    this.epoch = epoch;
    for (const s of slots) {
      const p = this.dry(s.x, s.z, s.dir);
      s.x = p[0]; s.z = p[1];
      const u = s.u;
      // A battalion's place is held until the plan has really moved it: same line, same
      // objective, and the new mark more than a bound away or turned well off. Small shifts of
      // the ideal line (a neighbour lost, the spacing recomputed) leave it where it stands.
      const c = u.ai.slotC, urgent = s.line === 1 && s.kind === 'assault' && pressing, tol = urgent ? 9 : 14;
      const commit = () => { u.ai.slotC = { line: s.line, o: s.o, kind: s.kind, form: s.form, w: s.w, D: s.D, x: s.x, z: s.z, dir: s.dir }; u.ai.slotP = null; };
      if (c && c.line === s.line && c.o === s.o && Math.hypot(c.x - s.x, c.z - s.z) < tol && Math.abs(angDiff(c.dir, s.dir)) < 0.3) {
        s.x = c.x; s.z = c.z; s.dir = c.dir;
        c.kind = s.kind; c.form = s.form; c.w = s.w; c.D = s.D;
        u.ai.slotP = null;
      } else if (!c || c.kind === undefined || anew || urgent) commit();
      else {
        let q = u.ai.slotP;
        if (!q || q.line !== s.line || q.o !== s.o || Math.hypot(q.x - s.x, q.z - s.z) > tol) q = u.ai.slotP = { line: s.line, o: s.o, x: s.x, z: s.z, t: sim.time };
        if (sim.time - q.t >= 8.5) commit();
        else { s.x = c.x; s.z = c.z; s.dir = c.dir; s.line = c.line; s.o = c.o; s.kind = c.kind; s.form = c.form; s.w = c.w; s.D = c.D; }
      }
      u.ai.slot = s;
      if (s.line < 3) {
        const role = s.kind === 'assault' ? 'assault' : s.kind === 'pin' ? 'pin' : 'hold';
        u.ai.role = role; u.goal = s.o; u.ai.post = null;
      }
      if (!s.o || s.line !== 1) continue;
      const e = this.ext.get(s.o) || { lo: 1e9, hi: -1e9 };
      e.lo = Math.min(e.lo, s.x - s.w / 2); e.hi = Math.max(e.hi, s.x + s.w / 2);
      this.ext.set(s.o, e);
    }
    this.slots = slots;
    // The army has deployed once most battalions stand at their places.
    if (this.deploying) {
      let n = 0, k = 0;
      for (const s of slots) { n++; if (!s.u.path && Math.hypot(s.x - s.u.x, s.z - s.u.z) < 10) k++; }
      if (sim.time > this.deployT && (k >= n * 0.7 || sim.time > this.deployT + 35)) {
        this.deploying = false; this.planT = 0;
        this.say('the army has deployed');
      }
    }
  }
  // Dressing an advance: the battalions of an attack guide on the line through their centre. One
  // that has got ahead of it shortens its step, one that has fallen behind keeps the full pace,
  // so the attack arrives together instead of one battalion at a time.
  dress() {
    const op = this.op;
    for (const u of this.mine) u.pace = 1;
    if (!op || (op.phase !== 'assault' && op.phase !== 'exploit')) return;
    const grp = this.mine.filter((u) => u.cat === 'inf' && u.ai && u.ai.role === 'assault' && u.goal === op.o && u.path && !u.routing);
    if (grp.length < 2) return;
    const ds = grp.map((u) => this.depth(u.x, u.z)).sort((a, b) => a - b), mid = ds[grp.length >> 1];
    for (const u of grp) {
      const ahead = this.depth(u.x, u.z) - mid;
      // (Not a battalion that is in a hedge, a stream or deep mud: it is slow enough there, and
      // told to shorten its step as well it all but stands in the obstacle. It gets clear first.)
      u.pace = ahead > 6 && this.sim.map.speedAt(u.x, u.z, 'inf') > 0.7 ? clamp(1 - (ahead - 6) / 20, 0.45, 1) : 1;
    }
  }
  // The turning movement (MODELS.md, M8) ------------------------------------------
  // The fixing attack and the flank march: while the guns prepare the main effort, a brigade of
  // two battalions from the second line marches round an open flank of the enemy, out of his
  // musket range, to an assembly point off the end of his line. The frontal assault waits for
  // it, and both go in together. The march is given up if the brigade is hurt, if the enemy
  // turns to meet it, or if it is too slow, and the brigade then rejoins the second line.
  isAssault(u) { return !!u.ai && (u.ai.role === 'assault' || (u.ai.role === 'turn' && !(u.ai.brig && u.ai.brig.state === 'withdraw'))); }
  turnPool() {
    const ok = (u) => !u.gone && !u.routing && !u.melee && u.cat === 'inf' && u.morale > 50 && !this.isGuard(u) &&
      (!this.pol.v5OpTempo || !(u.rallies > 0 && this.armedShare(u) < 0.5));
    const cand = (this.line2 || []).filter(ok);
    if (this.pol.v5OpTempo && cand.length < 2) {
      for (const u of (this.line1 || [])) {
        if (cand.length >= 2) break;
        if (ok(u) && u.ai && u.ai.role === 'pin' && !u.ai.brig && !cand.includes(u)) cand.push(u);
      }
    }
    return cand;
  }
  planTurn(op, only = null) {
    const sim = this.sim, map = sim.map;
    const dO = this.depth(op.o.x, op.o.z);
    // The enemy's front about the main effort: his formed foot and his guns.
    const front = this.foes.filter((e) => !e.routing && e.cat !== 'cav' && e.form !== 'skirmish' && Math.abs(this.depth(e.x, e.z) - dO) < 70);
    if (front.length < 2) return null;
    // Two steady battalions of the second line (or quiet-wing pins under v5OpTempo), and never the Guard.
    const cand = this.turnPool();
    if (cand.length < 2) return null;
    const ahead = this.front > 0 ? 0 : Math.PI;
    let best = null;
    for (const s of only ? [only] : [-1, 1]) {
      const end = front.reduce((a, e) => ((e.x - a.x) * s > 0 ? e : a));
      // Match Plans.flankPoint so the line end clears the assembly radius.
      const ax = end.x + s * 46;
      if (ax < 15 || ax > map.W - 15) continue;
      const p = this.dry(ax, end.z - this.front * 6, ahead);
      // Open: nobody formed of his stands near the assembly point.
      if (this.foes.some((e) => !e.routing && e.form !== 'skirmish' && e.cat !== 'art' && dist2(e.x, e.z, p[0], p[1]) < 42 * 42)) continue;
      const units = cand.slice().sort((a, b) => (b.x - a.x) * s).slice(0, 2);
      const cx = (units[0].x + units[1].x) / 2, cz = (units[0].z + units[1].z) / 2;
      const r = sim.router.route('inf', cx, cz, p[0], p[1], this.danger, 1.2);
      if (!r || !r.length) continue;
      // Reachable in time, and mostly out of reach of his muskets on the way.
      let len = 0, px = cx, pz = cz, exposed = 0;
      for (const q of r) {
        const l = Math.hypot(q[0] - px, q[1] - pz);
        len += l; px = q[0]; pz = q[1];
        if (this.foes.some((e) => !e.routing && ((e.cat === 'inf' && (e.garrison ? dist2(e.x, e.z, q[0], q[1]) < 46 * 46 : e.form !== 'skirmish' && dist2(e.x, e.z, q[0], q[1]) < 40 * 40)) || (e.cat === 'art' && e.form === 'deployed' && e.T.canister && dist2(e.x, e.z, q[0], q[1]) < 48 * 48)))) exposed += l;
      }
      const eta = len / 2.1 + 15;
      if (eta > (this.pol.v5OpTempo ? 135 : 110) || exposed > len * 0.2) continue;
      const v = eta + Math.abs(p[0] - op.o.x) * 0.5;
      if (!best || v < best.v) best = { v, s, x: p[0], z: p[1], units, eta };
    }
    return best;
  }
  // Forms the turning brigade from a plan found by planTurn.
  startTurn(op, b) {
    const B = new Brigade(this, 'turn', b.units, op.o);
    B.asm = [b.x, b.z]; B.dir = Math.atan2(op.o.x - b.x, op.o.z - b.z); B.flank = b.s;
    B.deadline = this.sim.time + b.eta + 30; B.op = op;
    this.brigades.push(B);
    this.line1 = (this.line1 || []).filter((u) => !b.units.includes(u));
    this.line2 = (this.line2 || []).filter((u) => !b.units.includes(u));
    B.stage('assemble', `${b.units.map((u) => u.name).join(' and ')} march round the enemy's ${b.s < 0 ? 'western' : 'eastern'} flank`);
    this.note(op, 'turn', `brigade of ${b.units.length} to the ${b.s < 0 ? 'west' : 'east'} flank, eta ${Math.round(b.eta)} s`);
    return B;
  }
  // The brigade's task, each look. Stages: assemble (on the march to the assembly point), ready
  // (there, waiting for the word), attack (going in on the flank of the place), withdraw (task
  // given up, falling back to its rally point), done.
  turnStep(B) {
    const sim = this.sim, op = this.op, now = sim.time, l = B.live;
    if (!l.length) { B.dissolve(); return; }
    // Held after a put-off: taken up by a renewed attack on the same place, or returned to the line.
    if (B.op === null && B.waitT) {
      if (op && op.o === B.o && op.phase === 'prepare') { B.op = op; op.turnTried = true; B.waitT = 0; this.note(op, 'turn', 'held brigade taken up by the renewed attack'); }
      else if (now > B.waitT || (op && op.o !== B.o)) { B.dissolve('the turning column rejoins the line'); return; }
      else { B.places(B.asm[0], B.asm[1], B.dir, 'column', 2, 'turn'); return; }
    }
    // The operation it served is over: the battalions return to the line.
    if (!op || op !== B.op) { B.dissolve(B.state === 'attack' ? null : 'the turning column rejoins the line'); return; }
    if (B.state === 'assemble' || B.state === 'ready') {
      let block = 0;
      for (const e of this.foes) if (!e.routing && e.form !== 'skirmish' && dist2(e.x, e.z, B.asm[0], B.asm[1]) < 45 * 45) block += this.weight(e);
      const why = B.men() < B.n0 * 0.65 || B.nerve() < 45 ? 'is too badly hurt' : block > B.strength() * 0.8 ? 'has been met by the enemy' : B.state === 'assemble' && now > B.deadline ? 'is too slow' : null;
      if (why) {
        B.stage('withdraw', `the turning column ${why}: the flank attack is called off`);
        this.note(op, 'turn', `called off: ${why}`);
      }
    }
    if (B.state === 'withdraw') {
      B.places(B.rally[0], B.rally[1], this.front > 0 ? 0 : Math.PI, 'column', 2, 'turn');
      if (B.arrived(12) > 0.5 || now - B.since > 45) B.dissolve('the turning column rejoins the line');
      return;
    }
    // The assault has gone in: a brigade at its place, or most of the way there, goes in at once.
    if ((op.phase === 'assault' || op.phase === 'exploit') && (B.state === 'ready' || (B.state === 'assemble' && B.arrived(16) >= 0.5))) {
      B.stage('attack', 'the turning column goes in on the flank');
      this.note(op, 'turn', 'joined the assault already under way');
    }
    if (B.state === 'attack') {
      // In on the place from the flank, in the army's own attack formation.
      B.places(op.o.x, op.o.z, B.dir, DOCTRINE[this.side].attack === 'column' ? 'column' : 'line', 1, 'assault', 10);
      return;
    }
    B.places(B.asm[0], B.asm[1], B.dir, 'column', 2, 'turn');
    if (B.state === 'assemble' && B.arrived() >= 1) {
      B.stage('ready', `the turning column is in position on the enemy's ${B.flank < 0 ? 'western' : 'eastern'} flank`);
      this.note(op, 'turn', `ready after ${Math.round(now - B.t0)} s`);
    }
  }
  // An attack put off leaves its turning column where it is for half a minute, in case the
  // renewed attack on the same place can use it, rather than marching it back and out again.
  holdBrigade(B) {
    B.op = null; B.waitT = this.sim.time + 30;
    B.journal.push([Math.round(this.sim.time), 'hold', 'attack put off']);
  }
  brigadeUpdate() {
    for (const B of this.brigades) if (B.state !== 'done' && B.task === 'turn') this.turnStep(B);
    this.brigades = this.brigades.filter((B) => B.state !== 'done');
  }
  brigadeFor(op, task) { return this.brigades.find((B) => B.op === op && B.task === task && B.state !== 'done') || null; }
  // The operations journal.
  note(op, what, detail) {
    this.journal.push([Math.round(this.sim.time), op ? op.o.name : '-', what, detail]);
    if (this.journal.length > 300) this.journal.shift();
  }
  // Usable strength at the point of attack: the force that can be in the fight at about the same
  // time, against the enemy who is there or can get there first. Arrival is reckoned from the
  // distance to musket range of the place at a column's marching pace, with a few seconds more
  // where the battalion must first change formation. Battalions arriving well after the bulk do
  // not count: an attack that arrives one battalion at a time is beaten one at a time.
  usable(op) {
    const o = op.o;
    const eta = (u) => Travel.attack(Math.hypot(o.x - u.x, o.z - u.z), u.T.speed, u.form === 'column');
    const mine = this.mine.filter((u) => u.cat === 'inf' && this.isAssault(u) && u.goal === o && !u.routing && !(u.ai.brig && u.ai.brig.state === 'withdraw'));
    if (!mine.length) return { ours: 0, theirs: 0, t: 0, spread: 0, n: 0 };
    const ts = mine.map(eta).sort((a, b) => a - b), tc = ts[ts.length >> 1];
    let ours = 0, n = 0;
    for (const u of mine) if (eta(u) <= tc + 20) { ours += this.weight(u); n++; }
    // The enemy at the place, and his troops free to come to it in time. A battalion in contact
    // with ours is pinned where it stands, and one holding another place of his has its own
    // ground to keep: neither can simply walk over. That is the point of pinning attacks.
    // Reinforcements arrive piecemeal, so they count for less.
    let theirs = 0, cavThreat = 0, cavScreen = 0;
    const objs = this.sim.map.objectives;
    for (const u of this.mine) {
      if (u.cat === 'cav' && !u.routing && u.winded <= 0 && dist2(u.x, u.z, o.x, o.z) < 95 * 95) cavScreen += this.weight(u) * 0.5;
    }
    for (const e of this.foes) {
      if (e.routing) continue;
      if (e.cat === 'cav') {
        if (e.winded <= 0 && dist2(e.x, e.z, o.x, o.z) < 110 * 110) cavThreat += this.weight(e) * 0.5;
        continue;
      }
      const d = Math.hypot(o.x - e.x, o.z - e.z);
      if (d < 55) { theirs += this.weight(e); continue; }
      const k = d > 160 ? 0 : Travel.weigh(Travel.support(d, e.T.speed), tc);
      if (!k) continue;
      const pinned = this.mine.some((u) => this.formed(u) && dist2(u.x, u.z, e.x, e.z) < 50 * 50);
      const holding = objs.some((q) => q !== o && dist2(q.x, q.z, e.x, e.z) < 50 * 50);
      if (!pinned && !holding) theirs += this.weight(e) * k;
    }
    theirs += Math.max(0, cavThreat - cavScreen);
    return { ours, theirs, t: tc, spread: ts[ts.length - 1] - ts[0], n };
  }
  // How far in front of (or behind) one of our objectives its holders should stand, along dir.
  // The French drill takes the height; the British keeps back from the crest, out of sight of
  // the guns, close enough to step up and fire.
  holdOffset(o, dir, w) {
    const sim = this.sim, map = sim.map, doc = DOCTRINE[this.side], R = sim.router;
    const fx = Math.sin(dir), fz = Math.cos(dir), lx = Math.cos(dir), lz = -Math.sin(dir);
    let best = 0, bv = -1e9;
    for (const k of [-18, -12, -6, 0, 6, 10]) {
      let dg = 0, h = 0;
      for (const s of [-0.4, 0, 0.4]) {
        const x = o.x + fx * k + lx * s * w, z = o.z + fz * k + lz * s * w;
        if (x < 6 || z < 6 || x > map.W - 6 || z > map.H - 6) { dg += 99; continue; }
        if (this.danger) dg += this.danger[R.cell(x, z)];
        h += map.height(x, z);
        if (map.solid(x, z) || map.g[map.idx(x, z)] === G.WATER) dg += 8;
      }
      const v = (-doc.slope * dg + doc.height * h) / 3 - Math.abs(k) * 0.12;
      if (v > bv) { bv = v; best = k; }
    }
    return best;
  }
  // A place on dry, open ground near (x, z): moved forward or back along the facing first, so
  // the line keeps its alignment, then anywhere close.
  dry(x, z, dir) {
    const map = this.sim.map;
    // A garrison's places are inside its fort: nobody is posted on the glacis in front of his own palisade.
    const fort = map.cfg.fort && map.cfg.fort.side === this.side && !this.sortie ? map.fortIn : null;
    const ok = (px, pz) => {
      if (px <= 4 || pz <= 4 || px >= map.W - 4 || pz >= map.H - 4) return false;
      const ci = map.idx(px, pz);
      if (map.solid(px, pz) || map.g[ci] === G.WATER || map.deck[ci] || (fort && !fort[ci])) return false;
      const lx = Math.cos(dir) * 5, lz = -Math.sin(dir) * 5;
      const cL = map.idx(clamp(px - lx, 1, map.W - 2), clamp(pz - lz, 1, map.H - 2));
      const cR = map.idx(clamp(px + lx, 1, map.W - 2), clamp(pz + lz, 1, map.H - 2));
      return !map.deck[cL] && !map.deck[cR] && map.g[cL] !== G.WATER && map.g[cR] !== G.WATER;
    };
    if (ok(x, z)) return [x, z];
    const fx = Math.sin(dir), fz = Math.cos(dir);
    for (let k = 4; k <= 24; k += 4) for (const sg of [-1, 1]) if (ok(x + fx * k * sg, z + fz * k * sg)) return [x + fx * k * sg, z + fz * k * sg];
    return this.sim.openNear(x, z, 10) || [x, z];
  }
  // The formation a battalion wants on its way to its place and once there: column for a long
  // march while the enemy is far, otherwise what the place calls for. Once the enemy is in
  // musket range a column deploys into line to fire, unless it is pressing an attack on an enemy
  // the guns and skirmishers have already shaken: then it goes on with the bayonet. A line in a
  // firefight does not form column again under fire.
  slotForm(u, near, s, press) {
    const d = Math.hypot(s.x - u.x, s.z - u.z), e = near.e;
    let want = s.form;
    // Column for a long march: taken up only with the enemy well off and far to go, and kept
    // until close to the place or the enemy, so the two rules below never meet.
    if (u.form === 'column' ? near.d > 55 && d > 14 : near.d > 80 && d > 42) want = 'column';
    const shaken = e.morale < 55 || e.dis > 0.3 || e.formT > 0 || e.routing;
    // Deploy into line before coming into musket range of formed troops, not on the edge of it:
    // three or four seconds of a battalion crossing its files under fire is the most expensive
    // time it can spend. A screen of skirmishers alone is no reason to deploy.
    const formed = this.nearest(u, (o) => !o.routing && o.cat !== 'art' && o.form !== 'skirmish');
    const reach = formed ? Math.min(near.d * (e.form === 'skirmish' ? 1.6 : 1), formed.d) : near.d;
    const deployAt = u.T.range * (press && s.line === 1 ? 1.05 : 1.6);
    if (want === 'column' && reach < deployAt && !(press && s.line === 1 && shaken)) want = 'line';
    if (u.form === 'line' && near.d < u.T.range * 1.05 && !(press && s.line === 1 && shaken && near.d > 14)) want = 'line';
    // Never change formation inside close musket range unless forced (square is decided elsewhere).
    if (u.form !== want && want === 'column' && near.d < u.T.range * 1.2 && e.form !== 'skirmish') want = u.form;
    // A battalion that has just changed formation keeps it a while: every change costs seconds
    // of disorder. Deploying to fire with formed enemy close is the exception.
    const urgent = want === 'line' && reach < u.T.range * 1.15;
    if (u.form !== want && u.formT <= 0 && (urgent || this.sim.time - (u.ai.formAt || -99) > 15)) { this.sim.orderForm(u, want); u.ai.formAt = this.sim.time; }
  }
  // Takes a battalion to its place in the order of battle and keeps it there. Returns whether
  // it gave the battalion its orders.
  toSlot(u, near, s, inCover) {
    const sim = this.sim, ai = u.ai, op = this.op, d = Math.hypot(s.x - u.x, s.z - u.z);
    const press = (this.isAssault(u) && op && u.goal === op.o && (op.phase === 'assault' || op.phase === 'exploit')) || this.countering(u);
    if (u.path) {
      // Halt to dress ranks when the files have strung out on the march.
      if (u.lag > 6.5 && near.d > u.T.range * 1.3) { sim.orderHalt(u); return true; }
      const end = u.path[u.path.length - 1];
      if (Math.hypot(end[0] - s.x, end[1] - s.z) < 7) return true;
      if (ai.cover && Math.hypot(end[0] - ai.cover.x, end[1] - ai.cover.z) < 2) return true;
    } else if (u.lag > 3.2) return true;
    // At its place, or in cover close to it: dress, face the front, and fire at whoever is in reach.
    const coverOk = ai.cover && Math.hypot(ai.cover.x - s.x, ai.cover.z - s.z) < 10;
    if (d < 6 || (inCover && coverOk)) {
      // Faces the nearest formed enemy in reach, or else the front: skirmishers off the flank
      // are not worth breaking the line for.
      const main = this.nearest(u, (e) => !e.routing && e.form !== 'skirmish');
      if (main && main.d < u.T.range * 1.05 && !u.tgt && !u.path && !sim.los(u, main.e) && ai.role !== 'escort') {
        // Blocked by a house/wall corner while standing right opposite the enemy: sidestep to clear LOS.
        const a = Math.atan2(main.e.x - u.x, main.e.z - u.z), lx = Math.cos(a), lz = -Math.sin(a);
        let clearPt = null;
        for (const r of [10, 15]) for (const sg of [-1, 1]) {
          const px = clamp(u.x + lx * sg * r, 8, sim.map.W - 8), pz = clamp(u.z + lz * sg * r, 8, sim.map.H - 8);
          if (!sim.map.solid(px, pz) && sim.map.g[sim.map.idx(px, pz)] !== G.WATER && sim.los({ x: px, z: pz }, main.e)) {
            clearPt = [px, pz]; break;
          }
        }
        if (clearPt) { sim.orderMove(u, [clearPt], { face: Math.atan2(main.e.x - clearPt[0], main.e.z - clearPt[1]) }); return true; }
      }
      if (main && main.d < u.T.range * 1.3) { this.concentrate(u); this.seekCover(u, main, 6, 0.12, 1); }
      else if (near.d < u.T.range * 1.3 && Math.abs(angDiff(s.dir, Math.atan2(near.e.x - u.x, near.e.z - u.z))) < 0.9) { this.concentrate(u); this.face(u, near.e); }
      else if (!u.path) {
        // Not tried again from the very spot the last try ended on: the mark itself cannot be
        // stood on (a tree, a wall's end), and this is as near as the battalion gets.
        const t = ai.tried, stuck = t && Math.hypot(t.x - s.x, t.z - s.z) < 3 && Math.hypot(t.ux - u.x, t.uz - u.z) < 1.5;
        if (!inCover && !stuck && this.worth(u, s.x, s.z)) { ai.tried = { x: s.x, z: s.z, ux: u.x, uz: u.z }; sim.orderMove(u, [[s.x, s.z]], { face: s.dir }); }
        else if (Math.abs(angDiff(u.dir, s.dir)) > 0.2) u.endDir = s.dir;
      }
      return true;
    }
    // Behind a hedge on the way: stay while the firefight there is worth it, then climb it.
    if (inCover && ai.role !== 'hold') {
      if (!ai.since) ai.since = sim.time;
      const firing = near.d < u.T.range * 1.15 && (sim.time - ai.since < (press ? 30 : 45) || near.e.morale >= u.morale - 10);
      if (sim.time - ai.since < 9 || u.lag > 2 || firing || u.formT > 0) { this.face(u, near.e); return true; }
      ai.crossed = { x: u.x, z: u.z };
      ai.cover = null; ai.since = 0;
    }
    // Within reach of the enemy, stop behind the next hedge or wall on the way before crossing it.
    if (near.d < u.T.range * 3.2) {
      const b = this.barrierAhead(u, s.x, s.z, ai.crossed);
      if (b && b.t < d - 4) {
        const front = u.form === 'line' ? (u.side === 0 ? 1.9 : 0.95) : 4;
        const cx = b.x - b.ux * (front + 1.6), cz = b.z - b.uz * (front + 1.6);
        const spot = this.square(u, sim.findCover(u, cx, cz, near.e.x, near.e.z, 7, 6));
        if (spot && spot.v > 0.16) {
          ai.cover = spot; ai.since = 0;
          if (Math.hypot(spot.x - u.x, spot.z - u.z) > 3) sim.orderMove(u, [[spot.x, spot.z]], { face: spot.dir });
          else u.endDir = spot.dir;
          return true;
        }
      }
    }
    this.march(u, s.x, s.z, { face: s.dir }, press ? 0.35 : ai.role === 'hold' ? 0.8 : 0.7);
    return true;
  }
  // Concentrate fire: a battalion in a firefight shoots at the shakiest enemy in reach, and
  // above all at whoever stands on the ground that matters.
  concentrate(u) {
    const fo = this.focusPoint();
    // The general's named target comes first, when it is in reach and in front.
    const nf = this.op && this.op.focus;
    if (nf && !nf.gone && !nf.routing && Math.hypot(nf.x - u.x, nf.z - u.z) < u.T.range && Math.abs(angDiff(u.dir, Math.atan2(nf.x - u.x, nf.z - u.z))) < 1.2) { u.focus = nf; return; }
    let best = null, bv = 1e9;
    for (const e of this.foes) {
      if (e.routing || e.garrison) continue;
      const d = Math.hypot(e.x - u.x, e.z - u.z);
      if (d > u.T.range) continue;
      if (Math.abs(angDiff(u.dir, Math.atan2(e.x - u.x, e.z - u.z))) > 1.2) continue;
      let v = e.morale + d * 0.5 + (e.form === 'skirmish' ? 30 : 0);
      if (e.form === 'square' || e.cat === 'cav') v -= 15;
      if (fo && dist2(e.x, e.z, fo.x, fo.z) < 55 * 55) v -= 12;
      if (v < bv) { bv = v; best = e; }
    }
    if (best) u.focus = best;
  }
  // The first hedge or wall the unit would climb on its way to (hx, hz), skipping the one it
  // has just left. Returns the crossing point and the direction of march.
  barrierAhead(u, hx, hz, crossed) {
    const map = this.sim.map;
    const dx = hx - u.x, dz = hz - u.z, l = Math.hypot(dx, dz);
    if (l < 4) return null;
    const ux = dx / l, uz = dz / l;
    for (let t = 3; t <= l + 3; t += 1) {
      const x = u.x + ux * t, z = u.z + uz * t;
      const o = map.ob[map.idx(x, z)];
      if (o !== OB.HEDGE && o !== OB.WALL) continue;
      if (crossed && Math.hypot(x - crossed.x, z - crossed.z) < 9) continue;
      return { x, z, ux, uz, t };
    }
    return null;
  }
  // Lines the battalion up along the wall or hedge at a covered spot, front rank at the parapet.
  square(u, spot) {
    if (!spot) return spot;
    const a = this.sim.alignToBarrier(u, spot.x, spot.z, spot.dir, 4);
    if (a) { spot.x = a.x; spot.z = a.z; spot.dir = a.dir; }
    return spot;
  }
  // Moves into better cover nearby if there is enough to gain, otherwise turns to face the enemy.
  seekCover(u, near, r, gain, fwd) {
    const sim = this.sim, ai = u.ai;
    if (u.path) return;
    if (sim.time < ai.look) { this.face(u, near.e); return; }
    ai.look = sim.time + 10 + hash2(u.id, sim.time | 0, 9) * 6;
    const here = sim.coverScore(u, u.x, u.z, u.dir, near.e.x, near.e.z);
    const spot = this.square(u, sim.findCover(u, u.x, u.z, near.e.x, near.e.z, r, fwd));
    if (spot && spot.v > 0.15 && spot.v > here + gain && Math.hypot(spot.x - u.x, spot.z - u.z) > 2.5) {
      ai.cover = spot; ai.since = 0;
      sim.orderMove(u, [[spot.x, spot.z]], { face: spot.dir });
    } else {
      if (here > 0.15 && !ai.cover) { ai.cover = { x: u.x, z: u.z, dir: u.dir, v: here }; ai.since = 0; }
      this.face(u, near.e);
    }
  }
  // Puts one battalion into a house on its objective, if the house is free and the enemy is coming.
  garrison(u, near) {
    const sim = this.sim, g = u.goal;
    // Not while the army is still drawing up its line: a battalion that runs on ahead to a house
    // leaves a hole in it.
    if (!g || g.owner === 1 - this.side || u.ai.role === 'flank' || u.ai.role === 'turn' || this.deploying) return false;
    if (this.isGuard(u) || u.alive < u.n0 * 0.5 || u.morale < 50 || near.d > 120 || near.d < 30) return false;
    let held = 0;
    for (const o of sim.units) if (o.side === this.side && !o.gone && (o.garrison || o.order === 'garrison')) held++;
    if (held >= 1) return false;
    const b = sim.map.nearestBuilding(g.x, g.z, 26);
    if (!b || b.garrison || b.burn > 0 || b.stage >= 2 || Math.hypot(b.x - u.x, b.z - u.z) > 48) return false;
    if (sim.units.some((o) => o !== u && !o.gone && o.house === b)) return false;
    // The house should face the enemy, not stand behind our own line.
    if (Math.hypot(near.e.x - b.x, near.e.z - b.z) > near.d + 14) return false;
    sim.orderGarrison(u, b);
    return true;
  }
  skirmish(u, near) {
    const sim = this.sim;
    // Light troops that rallied or left square into column/line immediately shake out into skirmish order.
    if (u.T.form === 'skirmish' && u.form !== 'skirmish' && u.form !== 'square' && u.formT <= 0) sim.orderForm(u, 'skirmish');
    if (!near) return;
    // Riflemen of a garrison stay on the walls they were posted to and shoot from there.
    const fm = sim.map;
    if (fm.cfg.fort && fm.cfg.fort.side === this.side && fm.fortIn[fm.idx(u.x, u.z)]) { if (!u.path && near.d < u.T.range * 1.2) this.face(u, near.e, 0.6); return; }
    // Horse about and nowhere to hide: close up on the nearest friendly battalion.
    const cav = this.nearest(u, (e) => e.cat === 'cav' && !e.routing && e.winded <= 0);
    if (cav && cav.d < 60 && u.form === 'skirmish') {
      const f = this.mine.filter((o) => this.formed(o) && o !== u).sort((a, b) => dist2(a.x, a.z, u.x, u.z) - dist2(b.x, b.z, u.x, u.z))[0];
      if (f && !u.path && Math.hypot(f.x - u.x, f.z - u.z) > 14) {
        const back = this.front * -8;
        sim.orderMove(u, [[f.x, f.z + back]], { face: Math.atan2(cav.e.x - f.x, cav.e.z - f.z), run: true });
      } else if (!u.path) this.face(u, cav.e, 0.5);
      return;
    }
    let closestInf = null, minInfGap = 1e9, pullBack = u.T.range * 0.72;
    if (this.pol && this.pol.v5Survival) {
      let charger = null, chD = 1e9;
      for (const e of this.foes) {
        if (e.cat !== 'inf' || e.routing) continue;
        const d2 = dist2(e.x, e.z, u.x, u.z);
        if (e.order === 'charge' && e.tgt === u && d2 < 42 * 42) {
          const d = Math.sqrt(d2);
          if (d < chD) { chD = d; charger = e; }
        }
        if (e.form === 'skirmish' || d2 > 65 * 65) continue;
        const g = sim.gap(u, e);
        if (g < minInfGap) { minInfGap = g; closestInf = e; }
      }
      pullBack = u.T.range >= 50 ? 44
        : u.T.range >= 40 ? (closestInf && closestInf.T.range <= 38 ? 35 : 29)
        : u.T.range * 0.72;
      const evade = charger || (closestInf && minInfGap < pullBack ? closestInf : null);
      if (evade) {
        // Override any forward march path that would walk skirmishers straight into enemy muskets/melee!
        const end = u.path ? u.path[u.path.length - 1] : null;
        const retreating = end && dist2(end[0], end[1], evade.x, evade.z) > dist2(u.x, u.z, evade.x, evade.z) + 12 * 12;
        if (retreating) return;
        const dx = u.x - evade.x, dz = u.z - evade.z, dn = Math.hypot(dx, dz) || 1;
        const step = charger ? 22 : clamp(pullBack - minInfGap + 12, 12, 18);
        let px = clamp(u.x + (dx / dn) * step, 8, sim.map.W - 8);
        let pz = clamp(u.z + (dz / dn) * step, 8, sim.map.H - 8);
        if (!charger) {
          const spot = sim.findCover(u, px, pz, evade.x, evade.z, 9, 3);
          if (spot && spot.v > 0.2) { px = spot.x; pz = spot.z; }
        }
        this.march(u, px, pz, { face: Math.atan2(evade.x - px, evade.z - pz), run: !!charger || minInfGap < 26 }, 0.4);
        return;
      }
    }
    // Pick off the crews of a battery that has no infantry near it.
    const gun = this.nearest(u, (e) => e.cat === 'art' && e.form === 'deployed' && !e.routing &&
      !this.foes.some((o) => this.formed(o) && dist2(o.x, o.z, e.x, e.z) < 30 * 30));
    if (gun && gun.d < 90) {
      u.focus = gun.e;
      if (!u.path && gun.d > u.T.range * 0.85) {
        const k = (gun.d - u.T.range * 0.75) / gun.d;
        let x = u.x + (gun.e.x - u.x) * k, z = u.z + (gun.e.z - u.z) * k;
        const spot = sim.findCover(u, x, z, gun.e.x, gun.e.z, 8, 3);
        if (spot && spot.v > 0.2) { x = spot.x; z = spot.z; }
        this.march(u, x, z, { face: Math.atan2(gun.e.x - x, gun.e.z - z) }, 0.5);
        return;
      }
      if (gun.d < near.d + 10) return;
    }
    // Guard the guns: his skirmishers within reach of one of our batteries are our light
    // infantry's first business. Roundshot does little to a screen, and gunners picked off one
    // at a time is how a battery is silenced.
    if (u.form === 'skirmish') {
      let pest = null, pd = 120;
      for (const e of this.foes) {
        if (e.routing || e.cat !== 'inf' || e.form !== 'skirmish') continue;
        const d = Math.hypot(e.x - u.x, e.z - u.z);
        if (d >= pd) continue;
        if (this.mine.some((b) => b.cat === 'art' && !b.routing && b.form === 'deployed' && Math.hypot(b.x - e.x, b.z - e.z) < e.T.range * 1.1)) { pd = d; pest = e; }
      }
      if (pest) {
        u.focus = pest;
        if (!u.path && pd > u.T.range * 0.85) {
          const k = (pd - u.T.range * 0.75) / pd;
          let x = u.x + (pest.x - u.x) * k, z = u.z + (pest.z - u.z) * k;
          const spot = sim.findCover(u, x, z, pest.x, pest.z, 8, 3);
          if (spot && spot.v > 0.2) { x = spot.x; z = spot.z; }
          this.march(u, x, z, { face: Math.atan2(pest.x - x, pest.z - z) }, 0.5);
          return;
        }
        if (pd < near.d + 12) return;
      }
    }
    // When the columns go in, the screen clears their front and works from the flanks.
    const op = this.op;
    if (op && op.phase === 'assault' && !u.path && Math.hypot(op.o.x - u.x, op.o.z - u.z) < 90) {
      const sx = op.o.x + (u.x >= op.o.x ? 1 : -1) * 48;
      if (Math.abs(u.x - sx) > 12) { this.march(u, sx, u.z, { face: Math.atan2(op.o.x - sx, op.o.z - u.z) }, 0.4); return; }
    }
    // The screen works in front of the main effort, or of the objective we hold that is most
    // threatened, rather than wherever it happens to stand.
    const fo = this.focusPoint();
    // While the army deploys, the screen covers it a short way out, not across the field.
    const cap = (z) => (!this.deploying || this.base === null ? z : this.front > 0 ? Math.min(z, this.base + 30 + 42) : Math.max(z, -(this.base + 30 + 42)));
    if (fo && !u.path && near.d > u.T.range * 1.3) {
      const d = Math.hypot(fo.x - u.x, fo.z - u.z);
      if (d > 75) {
        const k = Math.min(40, d - 50) / d, x = u.x + (fo.x - u.x) * k, z = cap(u.z + (fo.z - u.z) * k);
        this.march(u, x, z, { face: Math.atan2(near.e.x - x, near.e.z - z) }, 0.5);
        return;
      }
    }
    const face = Math.atan2(near.e.x - u.x, near.e.z - u.z);
    let x = null, z = null;
    if (this.pol && this.pol.v5Survival) {
      const nearGap = sim.gap(u, near.e);
      if (!u.path && (!closestInf || minInfGap >= pullBack) && nearGap <= u.T.range * 0.98 && sim.los(u, near.e) && sim.pointCover(u.x, u.z, near.e.x, near.e.z, true) < 0.78) {
        this.face(u, near.e, 0.5);
        return;
      }
      if (nearGap < u.T.range * 0.55) {
        // Skirmishers give ground rather than stand in a firefight with formed troops.
        if (u.path) return;
        const k = -12 / Math.max(1, near.d);
        x = clamp(u.x + (near.e.x - u.x) * k, 8, sim.map.W - 8); z = clamp(u.z + (near.e.z - u.z) * k, 8, sim.map.H - 8);
      } else if (!u.path && nearGap > u.T.range * 0.92) {
        // A screen works ahead of its own line, not off on its own across the field.
        if (this.lineDepth !== null && this.depth(u.x, u.z) - this.lineDepth > (this.deploying ? 35 : 70)) return;
        const stand = Math.max(pullBack + 3, u.T.range * 0.88);
        const move = nearGap - stand;
        if (move > 0.5) {
          const k = move / Math.max(1, near.d);
          x = u.x + (near.e.x - u.x) * k; z = cap(u.z + (near.e.z - u.z) * k);
        }
      }
    } else if (near.d < u.T.range * 0.55) {
      // Skirmishers give ground rather than stand in a firefight with formed troops.
      if (u.path) return;
      const k = -12 / near.d;
      x = u.x + (near.e.x - u.x) * k; z = u.z + (near.e.z - u.z) * k;
    } else if (!u.path && near.d > u.T.range * 0.85) {
      // A screen works ahead of its own line, not off on its own across the field.
      if (this.lineDepth !== null && this.depth(u.x, u.z) - this.lineDepth > (this.deploying ? 35 : 70)) return;
      const k = (near.d - u.T.range * 0.8) / near.d;
      x = u.x + (near.e.x - u.x) * k; z = cap(u.z + (near.e.z - u.z) * k);
    }
    if (x === null) return;
    // Settle the screen along a hedge, a wall or the edge of a wood if one lies close to the spot.
    const spot = sim.findCover(u, x, z, near.e.x, near.e.z, 9, 3);
    if (spot && spot.v > 0.2) { x = spot.x; z = spot.z; }
    this.march(u, x, z, { face }, 0.4);
  }

  // Cavalry ------------------------------------------------------------------
  // Orders a charge if the way in is short, open, and not ambushed by fresh stronger enemy horse.
  charge(u, e) {
    const d0 = Math.hypot(e.x - u.x, e.z - u.z);
    // Never sound a full-gallop charge from > 78 paces (88 for routers): horses arrive blown and
    // give enemy batteries time to unlimber or enemy horse time to intercept. Approach at a trot first!
    const maxChg = e.routing ? 88 : (e.form === 'skirmish' ? 54 : 78);
    if (d0 > maxChg) {
      const k = Math.max(0, d0 - 52) / d0;
      const tx = clamp(u.x + (e.x - u.x) * k, 10, this.sim.map.W - 10);
      const tz = clamp(u.z + (e.z - u.z) * k, 10, this.sim.map.H - 10);
      const p = this.dry(tx, tz, Math.atan2(e.x - tx, e.z - tz));
      this.march(u, p[0], p[1], { face: Math.atan2(e.x - p[0], e.z - p[1]) }, 1.4);
      return true;
    }
    const r = this.sim.router.route('cav', u.x, u.z, e.x, e.z);
    if (!r) return false;
    let len = 0, px = u.x, pz = u.z;
    for (const p of r) { len += Math.hypot(p[0] - px, p[1] - pz); px = p[0]; pz = p[1]; }
    if (len > d0 * 1.3 + 6) return false;
    this.sim.orderCharge(u, e);
    return true;
  }
  cavPower(c) {
    return c.alive * (c.T.melee || 1) / (c.T.armour || 1) * (0.5 + Math.max(0, c.morale) / 100) * (c.winded > 0 ? 0.45 : 1);
  }
  // Whether fresh, comparable-or-stronger enemy horse guards target e, sits near us, or crosses our gallop lane.
  cavGuarded(u, e) {
    const myP = this.cavPower(u);
    const dx = e.x - u.x, dz = e.z - u.z, len2 = dx * dx + dz * dz || 1;
    for (const o of this.foes) {
      if (o === e || o.cat !== 'cav' || o.routing || o.winded > 0) continue;
      const oP = this.cavPower(o);
      if (oP < myP * 0.85) continue;
      const guardR = oP >= myP * 1.1 && e.cat === 'inf' && !e.routing ? 74 : 62;
      if (dist2(o.x, o.z, e.x, e.z) < guardR * guardR || dist2(o.x, o.z, u.x, u.z) < 46 * 46) return true;
      const proj = ((o.x - u.x) * dx + (o.z - u.z) * dz) / len2;
      if (proj > 0.1 && proj < 0.95 && dist2(o.x, o.z, u.x + dx * proj, u.z + dz * proj) < 28 * 28) return true;
    }
    return false;
  }
  // Infantry formed and steady within reach of an enemy unit, who would fire into a charge at it.
  // Formed enemy battalions close about e: what a charge at it would ride into. (Named apart
  // from supportAlly, which an earlier name clash had silently replaced.)
  enemySupport(e) {
    let n = 0;
    for (const o of this.foes) if (o !== e && this.formed(o) && o.form !== 'skirmish' && dist2(o.x, o.z, e.x, e.z) < 28 * 28) n++;
    return n;
  }
  // How much a charge at e is worth, and whether to ride round to its flank first.
  prey(u, e, d) {
    const map = this.sim.map;
    if (e.garrison) return null;
    const g = map.g[map.idx(e.x, e.z)];
    if (g === G.WOOD || g === G.YARD) return null;
    const sup = this.enemySupport(e);
    // 0 when we are square in front of it, pi when we are behind it.
    const ang = Math.abs(angDiff(e.dir, Math.atan2(u.x - e.x, u.z - e.z)));
    // Worth more where the fighting matters: beside our main effort, the more so once the enemy
    // there is breaking, and on the defence against attackers at our objectives in disorder.
    let bonus = 0;
    const fo = this.focusPoint();
    if (fo && dist2(e.x, e.z, fo.x, fo.z) < 60 * 60) bonus += this.op && this.op.phase === 'exploit' ? 18 : 10;
    if (this.posture === 'defensive' && e.cat === 'inf' && (e.dis > 0.3 || e.formT > 0 || e.morale < 50) &&
      this.obj.some((q) => q.o.owner === this.side && dist2(e.x, e.z, q.o.x, q.o.z) < 50 * 50)) bonus += 15;
    // Counter-pursuit during a repulse: punish disordered, shaken, or charging enemy foot pressing our retiring columns!
    if (this.op && this.op.phase === 'repulsed' && e.cat === 'inf' && (e.dis > 0.25 || e.morale < 50 || e.order === 'charge') &&
      this.mine.some((m) => m.cat === 'inf' && !m.routing && m.ai && (m.ai.role === 'assault' || m.ai.role === 'turn') && dist2(e.x, e.z, m.x, m.z) < 60 * 60)) bonus += 15;
    let v = -d * 0.3 + (u.morale - 60) * 0.3 + bonus;
    const cavGuard = e.cat !== 'cav' && this.cavGuarded(u, e);
    if (cavGuard) v -= 35;
    if (e.routing) {
      if (e.cat === 'art' || e.alive <= 6) return null;
      const deny = this.pol.v5Tactics && (e.rallies || 0) === 0 && e.alive >= e.n0 * 0.28 && sup === 0;
      v += (deny ? (this.op && this.op.phase === 'exploit' ? 65 : 55) : 40) - sup * 30;
    } else if (e.cat === 'art') {
      // Limbered guns (helpless) or guns taken in flank/rear are prime prey; riding straight into
      // deployed canister muzzles empties saddles, so ride round to their flank instead.
      const helpless = e.form === 'limbered' || e.limberT > 0;
      if (!helpless && e.T.canister && ang < 0.7 && d > 18) {
        return { v: 34 - d * 0.18 - sup * 25 - (cavGuard ? 35 : 0) + bonus, flank: true };
      }
      v += (helpless ? 60 : 52) - sup * 25;
    } else if (e.cat === 'inf') {
      // A square formed is no prey. One still forming is, if the horse can be on it first.
      if (e.form === 'square') {
        const tooLate = !AI.horse || this.sim.squareFormed(e) ||
          e.formT < (d - 6) / ((u.T.gallop || 10) * (this.pol.v5Tactics ? 0.95 : 0.9)) + (this.pol.v5Tactics ? 0.5 : 0);
        if (tooLate) return null;
        if (this.pol.v5Tactics) return { v: v + 45 - sup * 12, flank: false };
      }
      // Skirmishers are worth riding down only when caught out on their own (and not chased
      // across the field during opening deployment).
      if (e.form === 'skirmish') v += sup ? -15 : (this.sim.time < 95 && d > 42 ? 8 : 30);
      else {
        let weak = 0;
        if (e.morale < 50) weak += 30;
        if (e.dis > 0.3) weak += 20;
        if (e.formT > 0) weak += 25;
        if (ang > 1.3) weak += 30;
        // Combined-arms volley window: punish an enemy line caught right after discharging its muskets!
        if (this.pol.v5Tactics && d < 62 && this.loadedShare(e) < 0.30) weak += 22;
        v += weak - 25 - sup * 12;
        // A steady line seen from the front: worth riding round to its open flank when unguarded!
        if (!weak && e.morale >= 50) return { v: (sup === 0 && !cavGuard ? 28 : 22) - d * 0.16 - sup * 12 - (cavGuard ? 35 : 0) + bonus, flank: true };
      }
    } else if (e.cat === 'cav') {
      // Weigh true cavalry combat power (men * melee / armour * morale * freshness) so light horse
      // does not throw itself head-on into fresh heavy cuirassiers, instead flanking or hitting them winded.
      const ratio = this.cavPower(u) / Math.max(1, this.cavPower(e));
      if (this.pol.v5Tactics) {
        let cv = 0;
        if (e.winded > 0) cv += 32;
        if (ang > 1.1 && sup === 0) cv += 26;
        if (e.order === 'charge' && ratio >= 0.72) cv = Math.max(cv, 35);
        if (ratio < 0.72 && ang <= 1.1 && e.winded <= 0) cv -= 40;
        else if (ratio > 1.25) cv += 14;
        v += (cv || (e.morale < u.morale - 10 ? 15 : -20)) - sup * 22;
      } else {
        v += e.winded > 0 ? 30 : ratio < 0.72 && ang <= 1.1 ? -35 : e.morale < u.morale - 10 ? 15 : -20;
      }
    }
    return { v, flank: false };
  }
  cavalry(u) {
    const sim = this.sim, ai = u.ai;
    if (u.order === 'charge' && u.tgt) {
      const d = Math.hypot(u.tgt.x - u.x, u.tgt.z - u.z);
      if (u.tgt.form === 'square') {
        // The target is forming square. Use realistic cavEta (trot/canter/gallop + terrain speed)
        // so horse aborts cleanly if the square will close before impact.
        const inTime = !AI.horse || sim.squareFormed(u.tgt) || u.tgt.formT < this.cavEta(u, Math.max(0, d - 6));
        if (d > (this.pol.v5Tactics ? 10 : 14) && inTime) { sim.endCharge(u); return; }
      }
      if (this.pol.v5Tactics && d > 10) {
        const dx = u.tgt.x - u.x, dz = u.tgt.z - u.z, len2 = dx * dx + dz * dz;
        for (const o of this.foes) {
          if (o === u.tgt || o.cat !== 'inf' || o.routing || !sim.squareFormed(o)) continue;
          const proj = ((o.x - u.x) * dx + (o.z - u.z) * dz) / len2;
          if (proj <= 0 || proj >= 1) continue;
          const px = u.x + dx * proj, pz = u.z + dz * proj;
          if (dist2(o.x, o.z, px, pz) < 10 * 10) { sim.endCharge(u); return; }
        }
      }
    }
    if (u.order === 'charge' || u.melee) return;
    if (u.winded > 0) {
      // A winded regiment exposed to muskets, canister, or fresh enemy horse withdraws at a trot
      // to reform and catch its breath instead of standing still under fire until destroyed.
      if (this.cavExtract(u)) return;
      if (this.pol.v5Tactics && AI.horse && this.menace(u)) return;
      return;
    }
    if (u.form === 'column' && !u.path) sim.orderForm(u, 'line');
    // Enemy horse riding at one of ours (or closing on our unguarded batteries): counter-charge if
    // we can contest them, take them in flank, or defend the guns.
    const cavPow = (c) => this.cavPower(c);
    const threat = this.foes.find((e) => {
      if (e.cat !== 'cav' || e.routing) return false;
      const d2 = dist2(e.x, e.z, u.x, u.z);
      const ratio = cavPow(u) / Math.max(1, cavPow(e));
      const ang = Math.abs(angDiff(e.dir, Math.atan2(u.x - e.x, u.z - e.z)));
      if (e.order === 'charge' && e.tgt && e.tgt.side === this.side && d2 < 85 * 85) {
        return ratio >= 0.72 || (ang > 1.0 && (ratio >= 0.55 || e.winded > 0)) || e.tgt.cat === 'art';
      }
      if (d2 < 95 * 95 && (ratio >= 0.65 || ang > 1.0) &&
          this.mine.some((b) => b.cat === 'art' && !b.routing && dist2(b.x, b.z, e.x, e.z) < 75 * 75)) {
        return true;
      }
      return false;
    });
    if (threat && u.morale > 40 && this.charge(u, threat)) { ai.stage = null; return; }
    // On the way round a flank: when there, go in if the flank is still open. Cancel early if target turns square onto us.
    if (ai.stage) {
      const e = ai.stage.e;
      const curAng = e && !e.gone ? Math.abs(angDiff(e.dir, Math.atan2(u.x - e.x, u.z - e.z))) : 0;
      if (!e || e.gone || e.routing || (AI.horse ? sim.squareFormed(e) : e.form === 'square') || sim.time > ai.stage.until) ai.stage = null;
      else if (!u.path) {
        ai.stage = null;
        if (curAng > 1.05 && this.charge(u, e)) return;
      } else {
        // Still riding round: keep going unless we've already reached a clean flank angle close enough to strike!
        const dNow = Math.hypot(e.x - u.x, e.z - u.z);
        if (dNow < 58 && curAng > 1.35 && this.charge(u, e)) { ai.stage = null; return; }
        return;
      }
    }
    const worn = u.alive < u.n0 * 0.4;
    let best = null;
    for (const e of this.foes) {
      const d = Math.hypot(e.x - u.x, e.z - u.z);
      if (d > 135) continue;
      const p = this.prey(u, e, d);
      if (!p) continue;
      if (worn && !e.routing) {
        const helplessGun = e.cat === 'art' && (e.form === 'limbered' || e.limberT > 0);
        const rearFlank = e.cat === 'inf' && !p.flank && Math.abs(angDiff(e.dir, Math.atan2(u.x - e.x, u.z - e.z))) > 1.3;
        if (!helplessGun && !rearFlank) continue;
      }
      if (!best || p.v > best.v) best = { ...p, e, d };
    }
    // A bold general risks his horse sooner, and everyone goes in when the enemy is breaking.
    // Keep horse in hand during the opening minutes (no early Ney-at-Waterloo charges into fresh lines!).
    const early = sim.time < 110 && !(this.op && this.op.phase === 'exploit') ? 14 : 0;
    const bar = 20 + early - 6 * this.bold - (this.op && this.op.phase === 'exploit' ? 8 : 0) + (ai.role === 'counter' ? 6 : 0) + (ai.role === 'hold' ? 38 : 0) + (u.path ? 6 : 0);
    if (best && best.v > bar && u.morale > 44) {
      if (!best.flank) { if (this.charge(u, best.e)) return; }
      else if (this.flank(u, best.e)) return;
    }
    if (u.path) return;
    if (AI.horse && this.menace(u)) return;
    this.cavReserve(u);
  }
  // Extracts a winded cavalry regiment out of musket, canister, or fresh enemy horse range so it
  // recovers and lives to deliver multiple charges instead of dying under fire after charge #1.
  cavExtract(u) {
    const sim = this.sim, map = sim.map;
    let dangerX = 0, dangerZ = 0, n = 0;
    for (const e of this.foes) {
      if (e.routing || e.gone) continue;
      const d = Math.hypot(e.x - u.x, e.z - u.z);
      const lim = e.cat === 'art' && e.form === 'deployed' && e.T.canister ? 62 : e.cat === 'cav' && e.winded <= 0 ? 65 : e.cat === 'inf' ? 52 : 0;
      if (lim && d < lim) {
        const w = (lim - d) / lim;
        dangerX += (u.x - e.x) / Math.max(1, d) * w;
        dangerZ += (u.z - e.z) / Math.max(1, d) * w;
        n++;
      }
    }
    if (!n) return false;
    if (u.path) return true;
    // Pull back toward our own rear & reserve wing + away from threats at a walk/trot (never run while winded).
    dangerZ -= this.front * 0.85;
    if (u.ai && u.ai.resPt) {
      const rx = u.ai.resPt[0] - u.x, rz = u.ai.resPt[1] - u.z, rl = Math.hypot(rx, rz);
      if (rl > 12) { dangerX += (rx / rl) * 0.65; dangerZ += (rz / rl) * 0.65; }
    }
    const l = Math.hypot(dangerX, dangerZ) || 1;
    const tx = clamp(u.x + (dangerX / l) * 40, 12, map.W - 12);
    const tz = clamp(u.z + (dangerZ / l) * 40, 10, map.H - 10);
    const p = this.dry(tx, tz, this.front > 0 ? 0 : Math.PI);
    this.march(u, p[0], p[1], { face: this.front > 0 ? 0 : Math.PI }, 1.8);
    return true;
  }
  // Horse that cannot break a square can still keep it one. A battalion stays in square while
  // horse stands within sixty paces, and a square is the best mark there is for guns and
  // muskets. So when an enemy battalion is in square and a battery of ours has it in range and
  // view, or formed foot of ours is within musket shot of it, the regiment stands off it just
  // beyond its muskets, so long as the place is not under his other fire.
  menace(u) {
    const sim = this.sim;
    if (u.alive < u.n0 * 0.4 || u.morale < (this.pol.v5Tactics ? 44 : 50)) return false;
    let e = null, bd = 110;
    for (const f of this.foes) {
      if (f.cat !== 'inf' || f.routing || f.garrison || !sim.squareFormed(f)) continue;
      const d = Math.hypot(f.x - u.x, f.z - u.z);
      if (d >= bd) continue;
      const hurt = this.mine.some((o) => !o.routing && ((o.cat === 'art' && o.form === 'deployed' && Math.hypot(o.x - f.x, o.z - f.z) < o.T.range && sim.los(o, f)) || (this.formed(o) && o.form !== 'square' && Math.hypot(o.x - f.x, o.z - f.z) < o.T.range * 1.1)));
      if (hurt) { e = f; bd = d; }
    }
    if (!e) { u.ai.menace = null; return false; }
    const k = 48 / Math.max(1, bd);
    let x = clamp(e.x + (u.x - e.x) * k, 8, sim.map.W - 8), z = clamp(e.z + (u.z - e.z) * k, 8, sim.map.H - 8);
    if (sim.map.solid(x, z)) { const p = sim.openNear(x, z); if (!p) return false; x = p[0]; z = p[1]; }
    if (this.danger && this.danger[sim.router.cell(x, z)] > (this.pol.v5Tactics ? 1.5 : 2.5)) { u.ai.menace = null; return false; }
    if (this.pol.v5Tactics && this.foes.some((o) => o !== e && o.cat === 'inf' && !o.routing && o.form !== 'skirmish' && dist2(o.x, o.z, x, z) < 40 * 40)) { u.ai.menace = null; return false; }
    const face = Math.atan2(e.x - x, e.z - z);
    if (Math.hypot(x - u.x, z - u.z) > 8) { if (!u.path) this.march(u, x, z, { face }, 1); }
    else if (!u.path) u.endDir = face;
    if (u.ai.menace !== e) { u.ai.menace = e; this.say(`${u.name} hold ${e.name} in square for the guns`); }
    return true;
  }
  // Rides to a point off the rear-flank of a steady line or canister battery, from where a charge
  // takes it in the flank/rear without riding through its front arc.
  flank(u, e) {
    const sim = this.sim, map = sim.map;
    const lx = Math.cos(e.dir), lz = -Math.sin(e.dir);
    const pref = (u.x - e.x) * lx + (u.z - e.z) * lz >= 0 ? 1 : -1;
    let best = null, bv = -1e9;
    for (const side of [pref, -pref]) {
      for (const extra of [24, 34]) {
        const r = (e.halfW || 10) + extra;
        const x = e.x + lx * side * r - Math.sin(e.dir) * 12;
        const z = e.z + lz * side * r - Math.cos(e.dir) * 12;
        if (x < 8 || z < 8 || x > map.W - 8 || z > map.H - 8) continue;
        const gi = map.idx(x, z);
        if (map.solid(x, z) || map.g[gi] === G.WOOD || map.g[gi] === G.WATER) continue;
        const d = Math.hypot(x - u.x, z - u.z);
        if (d > 100) continue;
        if (this.foes.some((o) => o !== e && this.formed(o) && dist2(o.x, o.z, x, z) < 32 * 32)) continue;
        const dg = this.danger ? this.danger[sim.router.cell(x, z)] : 0;
        const v = -d * 0.4 - dg * 8 + (side === pref ? 10 : 0);
        if (v > bv) { bv = v; best = [x, z]; }
      }
    }
    if (!best) return false;
    this.march(u, best[0], best[1], { face: Math.atan2(e.x - best[0], e.z - best[1]), run: true }, 1.8);
    u.ai.stage = { e, until: sim.time + 32 };
    return true;
  }
  // Between charges: maneuvers actively on the wings — screening against enemy horse, or enveloping
  // the enemy's open flank when we hold local cavalry superiority so horse threatens flanks & guns.
  cavReserve(u) {
    const sim = this.sim, map = sim.map, op = this.op;
    if (this.lineDepth === null) return;
    // Wait behind the wings while deploying so horse never rides out ahead of deploying infantry.
    if (this.deploying && sim.time < 45) return;
    const foot = this.mine.filter((q) => this.formed(q));
    const cx = foot.length ? foot.reduce((a, q) => a + q.x, 0) / foot.length : map.W / 2;
    const horse = this.mine.filter((o) => o !== u && o.cat === 'cav' && !o.routing);
    if (u.ai.wing === undefined) u.ai.wing = u.x < cx ? -1 : 1;
    else if (horse.length && horse.every((o) => u.x < o.x - 30)) u.ai.wing = -1;
    else if (horse.length && horse.every((o) => u.x > o.x + 30)) u.ai.wing = 1;
    const wing = horse.length ? u.ai.wing : 0;
    const ecav = this.foes.filter((e) => e.cat === 'cav' && !e.routing);
    const inf = this.foes.filter((e) => this.formed(e));
    const fo = this.focusPoint();
    // Push forward to envelop an open flank whenever we hold local wing cavalry superiority
    // (or during exploit), staying disciplined only if fresh enemy horse threatens close by.
    const wingP = (arr) => arr.filter((c) => !wing || (c.x - cx) * wing > -20).reduce((a, c) => a + this.cavPower(c), 0);
    const wingThreat = ecav.some((e) => e.winded <= 0 && (!wing || (e.x - cx) * wing > -20) && dist2(e.x, e.z, u.x, u.z) < 65 * 65);
    const superior = !this.deploying && !wingThreat && u.ai.role === 'strike' &&
      (wingP(horse.concat([u])) > 1.35 * wingP(ecav.filter((e) => e.winded <= 0)) || (op && op.phase === 'exploit'));
    let ox, dd = this.lineDepth - (u.ai.role === 'strike' ? (superior ? 2 : 12) : 18);
    if (ecav.length && (u.ai.role === 'counter' || !fo)) {
      const pool = wing && ecav.some((e) => (e.x - cx) * wing > 0) ? ecav.filter((e) => (e.x - cx) * wing > 0) : ecav;
      ox = pool.reduce((a, e) => (Math.abs(e.x - u.x) < Math.abs(a.x - u.x) ? e : a)).x;
    } else if (fo) {
      const efoot = (x) => inf.filter((e) => dist2(e.x, e.z, x, fo.z) < 45 * 45).length;
      const s = wing || (efoot(fo.x - 34) < efoot(fo.x + 34) ? -1 : efoot(fo.x - 34) > efoot(fo.x + 34) ? 1 : (u.id & 1 ? 1 : -1));
      const ex = this.ext.get(fo);
      ox = ex ? (s < 0 ? ex.lo - 24 : ex.hi + 24) : fo.x + s * 36;
      if (op && (op.phase === 'assault' || op.phase === 'exploit')) dd = (this.attackDepth !== null ? this.attackDepth : this.lineDepth) + (op.phase === 'exploit' && superior ? 8 : -4);
    } else ox = u.x;
    if (wing) ox = wing < 0 ? Math.min(ox, cx - 24) : Math.max(ox, cx + 24);
    const baseZ = dd * this.front;
    const guns = this.foes.filter((e) => e.cat === 'art' && e.form === 'deployed' && !e.routing);
    let best = null, bv = -1e9;
    for (const dx of [-36, -18, 0, 18, 36]) for (const dz of [-10, 0, 10]) {
      const x = clamp(ox + dx, 12, map.W - 12), z = clamp(baseZ + dz, 10, map.H - 10);
      const gi = map.idx(x, z);
      if (map.solid(x, z) || map.g[gi] === G.WOOD || map.g[gi] === G.WATER || map.deck[gi]) continue;
      let v = -Math.hypot(x - u.x, z - u.z) * 0.05;
      if (wing && (x - cx) * wing < 8) v -= 30;
      for (const sl of this.slots) {
        if (dist2(sl.x, sl.z, x, z) < 22 * 22) v -= 25;
        else if (Math.abs(sl.x - x) < sl.w / 2 + u.halfW + 3 && Math.abs(sl.z - z) < 50) v -= 10;
      }
      for (const o of this.mine) {
        if (o === u || o.cat !== 'cav' || o.routing) continue;
        const q = o.ai && o.ai.resPt ? o.ai.resPt : [o.x, o.z];
        if (dist2(q[0], q[1], x, z) < 34 * 34 || dist2(o.x, o.z, x, z) < 30 * 30) v -= 25;
      }
      for (const b of this.mine) if (b.cat === 'art' && !b.routing && dist2(b.x, b.z, x, z) < 26 * 26) v -= 25;
      for (const g of guns) {
        const gd = Math.hypot(g.x - x, g.z - z);
        if (sim.los({ x, z }, g)) v -= gd < 70 ? 14 : 6;
        // Reward flanking position near an unguarded enemy battery!
        if (superior && gd > 55 && gd < 115 && this.enemySupport(g) === 0) v += 10;
      }
      for (const e of inf) { const d = Math.hypot(e.x - x, e.z - z); if (d < 55) v -= (55 - d) * 1.4; }
      if (v > bv) { bv = v; best = [x, z]; }
    }
    if (!best) return;
    const ai = u.ai, keep = ai.resPt && Math.hypot(best[0] - ai.resPt[0], best[1] - ai.resPt[1]) < 20;
    if (keep || sim.time < (ai.resT || 0)) {
      if (ai.resPt && !u.path && Math.hypot(ai.resPt[0] - u.x, ai.resPt[1] - u.z) > 12) this.march(u, ai.resPt[0], ai.resPt[1], { face: this.front > 0 ? 0 : Math.PI }, 1.2);
      return;
    }
    ai.resPt = best; ai.resT = sim.time + 18;
    if (Math.hypot(best[0] - u.x, best[1] - u.z) > 10) this.march(u, best[0], best[1], { face: this.front > 0 ? 0 : Math.PI }, 1.2);
  }

  // Artillery ----------------------------------------------------------------
  // How good a place (x, z) is for a battery to stand.
  siteScore(u, x, z) {
    const sim = this.sim, map = sim.map, fo = this.gunFocus();
    const c = Math.cos(u.dir), s = Math.sin(u.dir);
    for (const o of [-1, -0.5, 0, 0.5, 1]) {
      const px = x + o * u.halfW * c, pz = z - o * u.halfW * s, gi = map.idx(px, pz);
      if (px < 6 || pz < 6 || px > map.W - 6 || pz > map.H - 6) return -1e9;
      if (map.solid(px, pz) || map.g[gi] === G.WOOD || map.g[gi] === G.YARD || map.g[gi] === G.WATER) return -1e9;
    }
    let v = map.height(x, z) * 2.5 - (map.g[map.idx(x, z)] === G.MUD ? 18 : 0), seen = 0, nearInf = 1e9;
    for (const e of this.foes) {
      if (e.routing) continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (this.formed(e)) nearInf = Math.min(nearInf, d);
      if (e.form !== 'skirmish' && d > 30 && d < u.T.range * 0.9 && seen < 4 && sim.los({ x, z }, e)) {
        // Roundshot tells best at a middling range: far off the balls fall short or wide and the
        // gunners waste their fire. Guns are taken forward to effective range, not left where
        // they first unlimbered.
        seen++; v += d < u.T.range * 0.6 ? 20 : d < u.T.range * 0.75 ? 14 : 7;
        // A view of the ground that matters counts for more.
        if (fo && dist2(e.x, e.z, fo.x, fo.z) < 55 * 55) v += 10;
      }
    }
    if (nearInf < 65) v -= (65 - nearInf) * 2.4;
    // Nor inside the reach of his skirmishers: gunners picked off one by one from a hedge are
    // how most batteries were silenced. A battery there wants its own screen out in front first.
    for (const e of this.foes) {
      if (e.routing || e.cat !== 'inf' || e.form !== 'skirmish') continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d < e.T.range * 1.1) v -= 16 * (1.1 - d / (e.T.range * 1.1) + 0.3);
    }
    // Field of fire: open ground the guns command toward the enemy, where he must come, and not
    // only the troops in view this moment.
    if (this.foeC) {
      const dx = this.foeC[0] - x, dz = this.foeC[1] - z, l = Math.hypot(dx, dz) || 1;
      for (let k = 0; k < 5; k++) {
        const r = 40 + k * 22;
        if (r > u.T.range) break;
        if (sim.los({ x, z }, { x: x + (dx / l) * r, z: z + (dz / l) * r })) v += 2.5;
      }
    }
    // Not behind our own battalions: the guns fire from the intervals of the line or in front of it.
    for (const sl of this.slots) {
      const ahead = this.depth(sl.x, sl.z) - this.depth(x, z);
      if (ahead > 2 && ahead < 80 && Math.abs(sl.x - x) < sl.w / 2 + 3) v -= 30;
      // Nor on the ground a battalion is to stand on.
      if (Math.abs(ahead) < 11 && Math.abs(sl.x - x) < sl.w / 2 + u.halfW + 3) v -= 35;
    }
    // Also never unlimber directly on top of or immediately behind any currently standing friendly unit
    // (escorts, resting battalions, cavalry, reserve) — overlapping guns triggers Sim.maskT!
    for (const o of this.mine) {
      if (o === u || o.routing || o.gone || o.form === 'skirmish' || o.garrison || o.cat === 'art') continue;
      const d = Math.hypot(o.x - x, o.z - z);
      if (d < u.halfW + (o.halfW || 8) + 4) v -= 55;
      else {
        const ahead = this.depth(o.x, o.z) - this.depth(x, z);
        if (ahead > 2 && ahead < 48 && Math.abs(o.x - x) < (o.halfW || 8) + 3) v -= 24;
      }
    }
    const friends = this.mine.some((o) => o !== u && this.formed(o) && dist2(o.x, o.z, x, z) < 35 * 35);
    if (friends) v += 8;
    const nearSupport = friends || this.mine.some((o) => o !== u && !o.routing && (this.formed(o) || o.cat === 'art') && dist2(o.x, o.z, x, z) < 55 * 55);
    if (!u.T.canister && !nearSupport) v -= 32;
    if (this.foes.some((e) => e.cat === 'cav' && !e.routing && dist2(e.x, e.z, x, z) < 90 * 90) && !friends) v -= 32;
    // Batteries gather into a grand battery, but not on top of one another.
    // (Measured to where the other battery is going, and by the ground its guns cover: two
    // batteries of three guns need thirty paces between their centres to stand side by side.)
    for (const o of this.mine) {
      if (o === u || o.cat !== 'art' || o.routing) continue;
      const e = o.path ? o.path[o.path.length - 1] : [o.x, o.z];
      const d = Math.hypot(e[0] - x, e[1] - z);
      if (d < u.halfW + o.halfW + 3) v -= 40;
      else if (d < 60) v += 5;
    }
    if (this.lineDepth !== null) {
      const dd = this.depth(x, z) - this.lineDepth;
      if (!u.T.canister && dd > -6) v -= (dd + 6) * 2.8;
      else if (dd > 6) v -= (dd - 6) * 2.2;
      if (dd < -45) v -= -45 - dd;
    }
    return v;
  }
  artillery(u) {
    const sim = this.sim, map = sim.map, ai = u.ai;
    if (u.path || u.limberT > 0) return;
    const near = this.nearest(u, (e) => !e.routing);
    if (!near) return;
    const fo = this.gunFocus();
    if (u.form === 'deployed') {
      // Canister batteries stand and fire to the last unless a fresh advancing enemy column is
      // closing unopposed (retire early at < 46p before becoming helpless inside 26p). Canister-less
      // rocket batteries pull back early from both infantry (< 26p) and cavalry (< 70p).
      const inf = this.nearest(u, (e) => this.formed(e) && e.morale > 40);
      const colThreat = u.T.canister ? this.nearest(u, (e) => this.formed(e) && e.form === 'column' && e.morale > 60 && this.coming(e, u)) : null;
      const cavThreat = !u.T.canister ? this.nearest(u, (e) => e.cat === 'cav' && !e.routing && e.winded <= 0) : null;
      const covered = this.mine.some((o) => o !== u && this.formed(o) && dist2(o.x, o.z, u.x, u.z) < 28 * 28);
      const flee = u.T.canister
        ? (colThreat && colThreat.d < 46 && colThreat.d > 24 ? colThreat : null)
        : ((inf && inf.d < 26) ? inf : (cavThreat && cavThreat.d < 70) ? cavThreat : null);
      if (flee && !covered && !u.emplaced) {
        const ally = this.mine.filter((o) => this.formed(o)).sort((a, b) => dist2(a.x, a.z, u.x, u.z) - dist2(b.x, b.z, u.x, u.z))[0];
        const x = ally && cavThreat ? clamp(ally.x, 10, map.W - 10) : clamp(u.x + ((u.x - flee.e.x) / Math.max(1, flee.d)) * 20, 8, map.W - 8);
        const z = ally && cavThreat ? clamp(ally.z - this.front * 18, 8, map.H - 8) : clamp(u.z - this.front * 36, 8, map.H - 8);
        this.march(u, x, z, { face: Math.atan2(flee.e.x - x, flee.e.z - z) }, 1.6);
        ai.moveT = sim.time + 30;
        return;
      }
      // Fire at the target that pays best: dense formations, whatever is closing on our line,
      // fresh enemy cavalry menacing our flanks/guns, and the enemy on the ground that matters.
      let best = null, bv = 1e9;
      for (const e of this.foes) {
        if (e.routing) continue;
        const d = Math.hypot(e.x - u.x, e.z - u.z);
        if (d > u.T.range || d < 8 || !sim.los(u, e)) continue;
        let v = d * 0.4;
        if (e.form === 'square') v -= 44;
        else if (e.form === 'column') v -= 25;
        // A skirmish screen is a poor mark for roundshot, but skirmishers who have crept within
        // canister range of the guns are swept off before anything else.
        if (e.form === 'skirmish') v += u.T.canister && d < u.T.canister ? -24 : 45;
        if (e.garrison) v += fo && dist2(e.x, e.z, fo.x, fo.z) < 65 * 65 ? -18 : 15;
        if (e.cat === 'art') v += 15;
        if (e.cat === 'cav') {
          if (e.order === 'charge') v -= 30;
          else if (e.winded <= 0 && (d < 90 || (fo && dist2(e.x, e.z, fo.x, fo.z) < 90 * 90))) v -= 18;
        }
        if (this.mine.some((o) => this.formed(o) && dist2(o.x, o.z, e.x, e.z) < 45 * 45)) v -= 20;
        if (fo && dist2(e.x, e.z, fo.x, fo.z) < 55 * 55) v -= 22;
        if (this.op && this.op.focus === e) v -= 30;
        if (v < bv) { bv = v; best = e; }
      }
      u.focus = best;
      if (best) {
        const a = Math.atan2(best.x - u.x, best.z - u.z);
        if (Math.abs(angDiff(u.dir, a)) > 0.8) u.endDir = a;
      }
    }
    // Re-site the battery when a much better place is to hand, but not every few seconds. A new
    // main effort calls the guns to it, but a battery that has just moved stays a minute, and one
    // in action moves only for a clearly better place: limbering up, moving and unlimbering
    // costs it minutes of fire.
    // Guns that are blind (enemies in range yet no LOS/target), masked by friendly troops, or left
    // behind the advancing line seek clear commanding ground — never shuffling needlessly while deployed
    // during opening deployment or before enemies walk into range.
    const isMasked = u.form === 'deployed' && (u.maskT || 0) > sim.time;
    if (isMasked) { if (!ai.maskSince) ai.maskSince = sim.time; } else ai.maskSince = 0;
    const stuckMasked = ai.maskSince && sim.time - ai.maskSince > 7;
    const inRange = this.foes.some((e) => !e.routing && e.form !== 'skirmish' && dist2(e.x, e.z, u.x, u.z) < (u.T.range * 0.9) ** 2);
    const blind = u.form === 'deployed' && inRange && !u.tgt;
    const leftBehind = this.lineDepth !== null && this.lineDepth - this.depth(u.x, u.z) > u.T.range * (u.tgt ? 0.72 : 0.55);
    if (blind) { if (!ai.idle) ai.idle = sim.time; } else ai.idle = 0;
    const idle = ai.idle && sim.time - ai.idle > 25;
    const haltedLimbered = u.form === 'limbered';
    // During opening deployment, deployed batteries that are neither blind nor masked stay in action
    // and let the enemy walk into their field of fire instead of wasting the first minute limbered.
    if (u.form === 'deployed' && (this.deploying || sim.time < this.opening) && !blind && !stuckMasked) return;
    const resite = (ai.resite && sim.time >= (ai.lockT || 0)) || idle || stuckMasked || haltedLimbered || leftBehind;
    ai.resite = false;
    if (!resite && sim.time < (ai.moveT || 0)) return;
    const hereScore = this.siteScore(u, u.x, u.z);
    const here = u.form === 'deployed' ? hereScore - (stuckMasked ? 35 : 0) : (hereScore > -80 ? hereScore - 15 : -1e9);
    // A battery in action looks for better ground only now and then, and moves only for much better.
    if (!resite && u.tgt && here > -10 && sim.time < (ai.lookT || 0)) { ai.moveT = sim.time + 8; return; }
    ai.lookT = sim.time + 30;
    let best = null;
    const trySite = (x, z) => {
      const cx = clamp(x, 8, map.W - 8), cz = clamp(z, 8, map.H - 8);
      const r = Math.hypot(cx - u.x, cz - u.z);
      const v = this.siteScore(u, cx, cz) - r * 0.24;
      if (!best || v > best.v) best = { x: cx, z: cz, v };
    };
    for (let i = 0; i < 24; i++) {
      const a = hash2(i, u.id, (sim.time | 0)) * TAU, r = 16 + hash2(i, u.id + 3, (sim.time | 0)) * 46;
      trySite(u.x + Math.sin(a) * r, u.z + Math.cos(a) * r);
    }
    // When genuinely blind, masked, idle, left behind, or halted limbered, probe commanding firing
    // lanes facing the gun focus so trapped batteries can relocate without driving into musket range.
    if (fo && (blind || stuckMasked || idle || haltedLimbered || leftBehind)) {
      for (const back of [85, 115]) for (const ox of [-48, -16, 16, 48]) {
        trySite(fo.x + ox, fo.z - this.front * back);
      }
    }
    const wantMove = best && best.v > here + (u.tgt && !stuckMasked ? 34 : resite ? 18 : 25);
    if (wantMove) {
      // Limbered and on the move a battery is helpless: not with enemy horse about, unless
      // infantry of ours will stand beside it at the new place.
      const horse = this.foes.some((e) => e.cat === 'cav' && !e.routing && e.winded <= 0 && (dist2(e.x, e.z, u.x, u.z) < 80 * 80 || dist2(e.x, e.z, best.x, best.z) < 80 * 80));
      if (horse && !this.mine.some((o) => this.formed(o) && dist2(o.x, o.z, best.x, best.z) < 30 * 30)) {
        if (haltedLimbered && hereScore > -1e8) { u.endDir = Math.atan2(near.e.x - u.x, near.e.z - u.z); sim.orderLimber(u); }
        ai.moveT = sim.time + 8; return;
      }
      // Not worth limbering up for a place that can only be reached by a long way round: the
      // guns would be out of action for minutes.
      const straight = Math.hypot(best.x - u.x, best.z - u.z);
      const r = this.danger ? sim.router.route(u.cat, u.x, u.z, best.x, best.z, this.danger, 1.4) : null;
      let len = 0, px = u.x, pz = u.z;
      if (r) for (const q of r) { len += Math.hypot(q[0] - px, q[1] - pz); px = q[0]; pz = q[1]; }
      if (r && len > straight * 1.5 + 15) {
        if (haltedLimbered && hereScore > -1e8) { u.endDir = Math.atan2(near.e.x - u.x, near.e.z - u.z); sim.orderLimber(u); }
        ai.moveT = sim.time + 15; return;
      }
      ai.idle = 0;
      const e = near.e;
      this.march(u, best.x, best.z, { face: Math.atan2(e.x - best.x, e.z - best.z) }, 1.4);
      ai.moveT = sim.time + 45; ai.lockT = sim.time + 80; ai.lookT = sim.time + 80;
    } else {
      if (haltedLimbered && hereScore > -1e8) { u.endDir = Math.atan2(near.e.x - u.x, near.e.z - u.z); sim.orderLimber(u); }
      ai.moveT = sim.time + 8;
    }
  }
}

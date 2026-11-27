'use strict';
// Earlier versions of the General, kept whole, each in a function of its own, for the menu's
// Watch (GENERALS is declared in main.js with the game's own General, and this file is fetched
// when Watch is chosen). Made by dev/mkgenerals.py from commits of the game: do not edit by hand.
GENERALS[0].name = 'v5';

// v4: commit 3a1fbd5.
(() => {
const Old = (function () {
const LEARNED = null;
'use strict';
// The commander's head (MODELS.md, M9). A commander does not compute volleys: he reasons in
// battalions and minutes, about who can be where by when, who wins the fire fight there, who
// breaks, who holds the place afterwards, and what the enemy will do about it. This file is that
// reasoning: an abstract battle (Forecast) fast enough to play forward many times, the courses of
// action open to each side (plans and replies), a search that weighs our plans against the
// enemy's likely replies and our own follow-up, an opponent model learnt from what he has done,
// and corrections of the forecast's own estimates from its errors. General (ai.js) carries the
// chosen plan out with its existing machinery.

// Rates of the abstract battle, calibrated against the detailed model's tests (dev/theory.cjs),
// not set by hand: equal lines at 28 paces lose about ten men a minute each (P1.5), a column
// fires a third of a line's muskets (P1.4) and is a half again deeper mark (P1.2), skirmishers a
// poor one (P1.3); a battery of three guns takes some 0.13 men a second from a line at 80 paces,
// a fifth less at 130 (P2.2), twice that from a column (P2.1), about 0.3 with canister at 40 (P2.3).
const FC = {
  dt: 5,
  musket: 0.0037, colFire: 0.33, skirFire: 0.5,
  colMark: 1.45, skirMark: 0.4, squareMark: 1.3,
  gunShot: 0.048, gunFall: 0.35, gunCol: 2.2, canBase: 0.035, canRise: 0.25,
  nerveMan: 108, cavNerveMan: 105, recover: 0.75, heatDecay: 0.08, maxMorBase: 0.35, maxMorSpan: 0.65,
  // The pace a battalion keeps over average ground, as a share of its drill pace.
  ground: 0.85,
  // Halting to fire, and the range at which an attack goes in with the bayonet.
  halt: 27, closeIn: 24, contact: 45,
  // Shared by every unit that has charged nobody yet, so copies need not copy it.
  none: Object.freeze({}),
  // Horse (M11), from the detailed tests P7.4 to P7.8 (a regiment of 20 charging from 80 paces):
  // the chance the target breaks, and the men each side loses per 20 troopers, against a steady
  // line met frontally, a shaken line, a line taken in the flank, a square, and a battery alone.
  cav: {
    steady: { p: 0.4, t: 3.6, c: 3.0 }, shaken: { p: 0.9, t: 7.2, c: 3.0 }, flank: { p: 1, t: 7.0, c: 0 },
    skirmish: { p: 1, t: 7, c: 0.4 }, square: { p: 0, t: 0, c: 3.5 }, battery: { p: 1, t: 7.2, c: 0 },
    // How far horse looks for prey, and the ride of a charge in one step of the forecast.
    reach: 90, gallop: 1.7, contact: 15, rest: 30,
  },
  squareFire: 0.25,
  // Two things the General does that the forecast can be made to do too. Both are off: tried in
  // iteration 16, they did not bring the forecast closer to the detailed battle on the scenes
  // held back (MODELS.md). release: an attack whose wait is over goes in only if the odds at
  // the place still hold. assemble: a column sent round a flank marches out to the flank before
  // it goes forward, and goes in only when all of it has come up.
  release: false, assemble: false,
  // overrun: attacking foot takes a battery that has no battalion by it, from a flank or the
  // rear or while it is limbered, as the General's battalions do (infantry). Without it the
  // forecast's foot halts 27 paces from the guns for good, and a place whose last defender is a
  // battery is never taken. An experiment until checked against the detailed battle (fcagree).
  overrun: false,
  // follow: what the forecast does at its halfway point. 'best': the best for us of carrying on,
  // breaking the attack off and sending in the reserve (as it has been: an attack is credited
  // with a timely retreat or reinforcement whether or not the General would make it). 'rule':
  // what the General would do there by his own rules (Commander.followRule). An experiment
  // until its paired comparison is in.
  follow: 'rule',
  // capReinforce: his reply 'reinforce' sends the rear half of his free battalions (three at most)
  // and his reserve to the place, as a General moves his second line and reserve, where it sent
  // every battalion not holding a threatened place. An experiment (MODELS.md, iteration 18).
  capReinforce: false,
};

// The General's decision policy: every choice of his that is a matter of judgement rather than of
// the rules of the battle, with one named owner here. The forecast and the General read the same
// entry wherever they describe the same behaviour (the odds an attack needs, when it is broken
// off, when the reserve goes in), so that a change to one cannot leave the staff forecasting a
// General who no longer exists. The rates of fire, march and nerve are not here: they are the
// forecast's picture of the battle (FC), calibrated against the detailed model, and a trainer
// must not be allowed to improve the General's imagined victories by changing them.
// The defaults are the General as he was hand-tuned; a trained configuration (dev/learn,
// js/learned.js) overrides some of them. Each entry: [default, low, high, who reads it].
const POLICY_SPEC = {
  // The odds an attack needs at the point (our usable weight over his): a new attack asks
  // oddsNew, easing by oddsDrop over oddsEase seconds after its preparation; short of the eased
  // odds it is put off. Forecast: Plans.late, Plans.feasible. General: operation.
  oddsNew: [1.25, 1.0, 1.6, 'both'], oddsDrop: [0.15, 0.0, 0.35, 'both'], oddsEase: [60, 20, 120, 'both'],
  // The preparation before the columns go: prepBase seconds and prepCaution more for a cautious
  // general (times 1 - boldness). General: start; the forecast through prepLeft (S.prep).
  prepBase: [25, 5, 60, 'both'], prepCaution: [35, 0, 70, 'both'],
  // Staging: the share of the assault group at its start line before the attack goes, and how
  // long after the preparation that is waited for. A preparation stalled this long after its
  // time is put off. General only (the forecast keeps the timetable, not the staging).
  stageFrac: [0.7, 0.4, 0.95, 'general'], stageWait: [30, 10, 60, 'general'], stallAfter: [100, 50, 180, 'general'],
  // An attack is beaten off when its group is down to breakW of its weight or its nerve under
  // breakMor while the enemy keeps breakHeld of his weight at the place. Forecast:
  // Commander.followRule. General: operation.
  breakW: [0.55, 0.3, 0.8, 'both'], breakMor: [40, 25, 55, 'both'], breakHeld: [0.6, 0.3, 0.9, 'both'],
  // The defence is giving way when his weight at the place is down to exploitGive of what it was;
  // the reserve goes in then, or when his men there are under resMor nerve. Forecast:
  // Commander.followRule. General: operation, commitReserve.
  exploitGive: [0.35, 0.15, 0.6, 'both'], resMor: [55, 40, 70, 'both'],
  // Changing plan: a challenger must beat the plan in hand by switchCost plus switchScale of its
  // score (switchOff once the plan is off course). A refinement of the best plan must beat it by
  // refinePen. General: think; Commander.result.
  switchCost: [25, 5, 60, 'general'], switchScale: [0.1, 0, 0.3, 'general'], switchOff: [8, 0, 25, 'general'], refinePen: [12, 0, 40, 'search'],
  // Caution: the weight given to the worst reply against the expected one: cautionBase less
  // cautionBold times boldness, and cautionAhead (plus cautionLate times the share of the day
  // gone) more when ahead on places. Search: Commander.score.
  cautionBase: [0.5, 0.1, 0.8, 'search'], cautionBold: [0.4, 0, 0.6, 'search'], cautionAhead: [0.25, 0, 0.5, 'search'], cautionLate: [0.25, 0, 0.5, 'search'],
  // A failed attack at a place: the forecast's promise there trusted for failTrust of itself per
  // failure, the memory halving in failHalf seconds. General: think.
  failTrust: [0.5, 0.15, 0.9, 'general'], failHalf: [240, 60, 480, 'general'],
  // Seconds between consultations of the staff. General: think.
  consultEvery: [45, 20, 90, 'general'],
  // Temper, drawn each battle: boldness = boldLo + boldSpan times a draw from the battle's
  // generator (one draw, whatever the values, so the battle replays the same).
  boldLo: [0.15, 0, 0.8, 'general'], boldSpan: [0.7, 0, 0.85, 'general'],
};
// Options that are not numbers: restrictions and leanings used to build the league's specialist
// opponents (dev/league/policies.json), and the switches of the learned and coordinated layers.
// allow: the plan kinds the staff may weigh (null: all). massMin: the least concentration an
// assault may ask. bias: points added to a kind's score. weakBias: points per man by which the
// enemy is weaker than us at the place, for attacking plans. cavStrike: both regiments of horse
// strike beside the main effort, none shadows his horse. evaluator: how the learned evaluator
// (js/learned.js) is used: 'off', 'learned', 'blend'. coord: the coordinated search over the
// guns, the horse and the reserve ('off' or 'greedy').
// coordGroups: which groups the coordination may change ('guns', 'horse', 'reserve'), for its
// ablations.
const POLICY_OPTS = { allow: null, massMin: 0, bias: null, weakBias: 0, cavStrike: false, evaluator: 'off', evalBlend: 0.5, coord: 'off', coordBudget: 24, coordGroups: null };
const POLICY = Object.freeze(Object.assign(Object.fromEntries(Object.entries(POLICY_SPEC).map(([k, v]) => [k, v[0]])), POLICY_OPTS));
const Policy = {
  // A complete policy: the defaults, then a trained configuration if the game ships one
  // (js/learned.js), then what is given. Numbers are held within their bounds, and the two that
  // depend on each other are kept consistent (the eased odds no lower than 0.8; boldness at most 1).
  make(cfg) {
    const base = typeof LEARNED !== 'undefined' && LEARNED && LEARNED.policy && cfg === undefined ? LEARNED.policy : null;
    const P = Object.assign({}, POLICY, base || {}, cfg || {});
    for (const [k, [, lo, hi]] of Object.entries(POLICY_SPEC)) if (typeof P[k] === 'number') P[k] = clamp(P[k], lo, hi);
    if (P.oddsNew - P.oddsDrop < 0.8) P.oddsDrop = P.oddsNew - 0.8;
    if (P.boldLo + P.boldSpan > 1) P.boldSpan = 1 - P.boldLo;
    return Object.freeze(P);
  },
  // The policy a forecast reckons a side by: the asking General's own, for both sides (he
  // believes the enemy fights by the same rules), or the defaults for a forecast made outside a
  // General (the dev tools).
  of(S, side) { return (S && S.pol && S.pol[side]) || POLICY; },
};

// Math.hypot is several times slower than this, and the forecast measures distances millions of
// times a search.
const fcHyp = (x, z) => Math.sqrt(x * x + z * z);

// Fall-off of musketry with range, the same shape as Sim.fireAt.
function fcFall(d, R) {
  const f = clamp(1 - (d / (R * 1.3)) ** 1.6, 0.1, 1);
  return 0.25 + 1.9 * f * f;
}

class Forecast {
  // The field as the commander sees it: every unit reduced to what matters at this scale.
  static fromSim(sim) {
    const map = sim.map, units = [];
    for (const u of sim.units) {
      if (u.gone) continue;
      const guns = u.cat === 'art' ? u.guns.filter((g) => g.crew > 0).length : 0;
      let armed = 1, loaded = 1;
      if (u.cat === 'inf') {
        let tot = 0, withGun = 0, ready = 0;
        for (const m of u.men) if (m.alive && !m.role) {
          tot++;
          if (!m.noGun) { withGun++; if (m.reloadT <= 1.5) ready++; }
        }
        if (u.rallies > 0 && tot) armed = withGun / tot;
        loaded = withGun ? ready / withGun : 0;
      }
      const gar = u.garrison;
      units.push({
        id: u.id, side: u.side, cat: u.cat, type: u.type, guard: u.type === 'guard' || /Guard/.test(u.kind || ''),
        x: u.x, z: u.z, dir: u.dir, n: u.alive, n0: u.n0 * (u.cat === 'art' ? (u.T.rocket ? 3 : 5) : 1), mor: u.morale, maxMor: u.maxMorale, maxMor0: u.T.morale,
        sp: u.T.speed, range: u.T.range || 0, can: u.T.canister || 0, guns, form: u.form, skirm: u.T.form === 'skirmish', melee: u.T.melee || 1, armour: u.T.armour || 1, fixedForm: !!gar, garrison: !!gar, bHw: gar ? gar.hw : 0, bHd: gar ? gar.hd : 0, bYaw: gar ? (gar.yaw || 0) : 0,
        // A turning brigade already under way: its stage and assembly point, so a plan in hand
        // is forecast from where it stands, not begun again.
        brig: u.ai && u.ai.brig && u.ai.brig.task === 'turn' && ['assemble', 'ready', 'attack'].includes(u.ai.brig.state) ? { state: u.ai.brig.state, asm: u.ai.brig.asm, o: sim.map.objectives.indexOf(u.ai.brig.o) } : null,
        cdT: u.winded || 0, cover: gar ? 0.3 + (gar.stage || 0) * 0.1 : Forecast.coverAhead(map, u), rout: !!u.routing, rallies: u.rallies || 0, heat: u.heat || 0, armed, loaded, hz: 0, task: null, done: FC.none,
      });
    }
    // What each battery can see now (Sim.los: crests and buildings), so the forecast's guns fire
    // only at what they could. Taken once; the forecast has no map to look again.
    const live = sim.units.filter((u) => !u.gone);
    for (const f of units) {
      if (f.cat !== 'art') continue;
      const g = sim.units.find((u) => u.id === f.id);
      f.sees = new Set(live.filter((e) => e.side !== g.side && sim.los(g, e)).map((e) => e.id));
    }
    const objs = map.objectives.map((o) => ({ x: o.x, z: o.z, r: o.r, owner: o.owner, prog: o.prog, name: o.name }));
    // The going: each unit's mean pace factor along the straight line to each place (Map.speedAt:
    // mud, plough, hedges, woods), and its mean over them for marches elsewhere.
    const OBS = [OB.HEDGE, OB.WALL, OB.FENCE];
    for (const f of units) {
      f.gnd = objs.map((o) => {
        const d = Math.hypot(o.x - f.x, o.z - f.z), n = Math.max(2, Math.ceil(d));
        let s = 0, cross = 0, was = false;
        for (let i = 1; i <= n; i++) {
          const x = f.x + ((o.x - f.x) * i) / n, z = f.z + ((o.z - f.z) * i) / n;
          s += map.speedAt(x, z, f.cat);
          const ob = OBS.includes(map.ob[map.idx(x, z)]);
          if (ob && !was) cross++;
          was = ob;
        }
        // (Charging each crossing twelve paces of march was tried and made the commander worse in
        // the head to head, 0.65 to 0.56; the crossings are counted but not charged. MODELS.md,
        // iteration 10.)
        void cross;
        return s / n;
      });
      f.gndAvg = f.gnd.length ? f.gnd.reduce((a, v) => a + v, 0) / f.gnd.length : 1;
    }
    // What ends the battle: each army's strength at the start (units already gone included, but not
    // one never brought on to the field, as in the test arenas), and
    // the strength at which it breaks (a garrison behind its walls holds out longer).
    const sbase = [0, 0], ft = map.cfg.fort;
    for (const u of sim.units) if (!u.bench) sbase[u.side] += u.n0 * (u.cat === 'art' ? (u.T.rocket ? 3 : 5) : 1);
    return { t: sim.time, limit: sim.limit, units, objs, W: map.W, H: map.H, base: sbase, breakAt: [ft && ft.side === 0 ? 0.15 : 0.3, ft && ft.side === 1 ? 0.15 : 0.3], height: (x, z) => map.height(x, z) };
  }
  // The cover a battalion has against fire from its front, as the detailed model gives it
  // (Sim.pointCover): a hedge, wall or fence a pace to five in front of its line, sampled along
  // its frontage, or the ground it stands on.
  static coverAhead(map, u) {
    const fx = Math.sin(u.dir), fz = Math.cos(u.dir), lx = Math.cos(u.dir), lz = -Math.sin(u.dir);
    const half = u.halfW || 8;
    let sum = 0, n = 0;
    for (let s = -1; s <= 1; s += 0.5) {
      let c = map.coverAt(u.x + lx * s * half, u.z + lz * s * half);
      for (let k = 0.6; k <= 5.2; k += 0.75) c = Math.min(c, map.coverAt(u.x + lx * s * half + fx * k, u.z + lz * s * half + fz * k));
      sum += c; n++;
    }
    return sum / n;
  }
  // Half a unit's frontage, as the detailed model lays its men out (Sim.reslot): foot three deep
  // (French) or two (British) in line, a column at least four files wide, skirmishers four paces
  // apart in pairs, horse two deep, a battery five and a half paces a gun.
  // The going for a unit marching to tk: toward a place, the line it was measured along; elsewhere
  // its mean. 1 where nothing was measured (the test fields).
  static going(S, u, tk) {
    if (!u.gnd) return 1;
    for (let i = 0; i < S.objs.length; i++) if (Math.abs(S.objs[i].x - tk.x) < 1 && Math.abs(S.objs[i].z - tk.z) < 1) return u.gnd[i];
    return u.gndAvg;
  }
  static halfW(u) {
    if (u.garrison) return u.bHw || 5;
    if (u.cat === 'art') return u.guns ? (u.guns - 1) * 5.5 + 3 : 4;
    const n = Math.max(1, u.n);
    if (u.cat === 'cav') return u.form === 'line' ? Math.ceil(n / 2) * 1.25 : 2.3;
    if (u.skirm || u.form === 'skirmish') return Math.ceil(n / 2) * 2.15;
    if (u.form === 'square') return 4;
    const R = u.side === 0 ? 3 : 2;
    return u.form === 'column' ? Math.max(4, Math.round(Math.ceil(n / R) * 0.45)) * 0.55 : Math.ceil(n / R) * 0.55;
  }
  static depthOf(u) {
    if (u.garrison) return u.bHd || 5;
    if (u.form === 'square') return u.hw || Forecast.halfW(u);
    if (u.cat === 'art') return 3;
    const n = Math.max(1, u.n);
    if (u.cat === 'cav') {
      const cols = u.form === 'line' ? Math.ceil(n / 2) : 4, rows = Math.ceil(n / cols);
      return ((rows - 1) / 2) * 4.6 + 1.4;
    }
    if (u.skirm || u.form === 'skirmish') return 2;
    if (u.form === 'column') {
      const R = u.side === 0 ? 3 : 2;
      const cols = Math.max(4, Math.round(Math.ceil(n / R) * 0.45)), rows = Math.ceil(n / cols);
      return ((rows - 1) / 2) * 1.75 + 0.5;
    }
    return ((u.side === 0 ? 3 : 2) - 1) * 0.95 + 0.5;
  }
  // Front-to-front gap between two units using their oriented footprints (mirrors Sim.gap).
  static gap(a, b, d = fcHyp(b.x - a.x, b.z - a.z)) {
    if (d < 1e-6) return 0;
    const nx = (b.x - a.x) / d, nz = (b.z - a.z) / d;
    const extA = Math.abs(nx * a.fx + nz * a.fz) * a.hd + Math.abs(nx * a.fz - nz * a.fx) * a.hw;
    const extB = Math.abs(nx * b.fx + nz * b.fz) * b.hd + Math.abs(nx * b.fz - nz * b.fx) * b.hw;
    return Math.max(0, d - extA - extB);
  }
  static clone(S) {
    // Field by field: an object spread of every unit is most of a search's cost otherwise.
    const units = S.units.map((u) => ({
      id: u.id, side: u.side, cat: u.cat, type: u.type, guard: u.guard, x: u.x, z: u.z, dir: u.dir, n: u.n, n0: u.n0,
      mor: u.mor, maxMor: u.maxMor, maxMor0: u.maxMor0, sp: u.sp, range: u.range, can: u.can, guns: u.guns, form: u.form,
      skirm: u.skirm, melee: u.melee, armour: u.armour, fixedForm: u.fixedForm, garrison: u.garrison || false, bHw: u.bHw || 0, bHd: u.bHd || 0, bYaw: u.bYaw || 0, brig: u.brig, sees: u.sees, gnd: u.gnd, gndAvg: u.gndAvg, cdT: u.cdT || 0, cover: u.cover, rout: u.rout, rallies: u.rallies || 0, heat: u.heat || 0, armed: u.armed === undefined ? 1 : u.armed, loaded: u.loaded === undefined ? 1 : u.loaded, hz: u.hz, task: u.task ? { ...u.task } : null, done: u.done === FC.none ? FC.none : { ...u.done },
      turnT: u.turnT || 0, formT: u.formT || 0, limbering: u.limbering || 0, stepped: u.stepped || 0, moved: false, nr: null, ft: null, hit: 0, hitBy: false, keep: u.keep || false,
    }));
    return { t: S.t, limit: S.limit, W: S.W, H: S.H, prep: S.prep, duty: S.duty, held: S.held, base: S.base, breakAt: S.breakAt, over: S.over, pol: S.pol, cRes: S.cRes, height: S.height, flags: { ...(S.flags || {}) }, objs: S.objs.map((o) => ({ ...o })), units };
  }
  // Moves the abstract battle on by `secs`, each side's units following their tasks.
  static run(S, secs, calib = { march: 1, assault: 0 }) {
    const U = S.units;
    for (let t = 0; t < secs; t += FC.dt) {
      // Nothing counts after the battle is over: an army broken, or nightfall. The last step
      // before nightfall is cut short to end on it.
      if (Forecast.ended(S)) break;
      const dt = Math.min(FC.dt, S.limit - S.t);
      S.t += dt;
      const live = U.filter((u) => !u.rout && u.n > 0);
      const bySide = [[], []], allBySide = [[], []];
      for (const u of U) if (u.n > 0) allBySide[u.side].push(u);
      for (const u of live) {
        u.hw = Forecast.halfW(u); u.hd = Forecast.depthOf(u);
        const dir = u.garrison ? (u.bYaw || 0) : u.dir;
        u.fx = Math.sin(dir); u.fz = Math.cos(dir); u.rad = u.hw + u.hd;
        bySide[u.side].push(u);
      }
      const okGo = new Map();
      // Nearest enemy of each unit (nr), and what it fires at (ft), as the detailed model picks a
      // target (Sim.acquire): the nearest enemy within range measured by the gap between the two
      // oriented footprints (Sim.gap), and within the firer's front arc, about 77 degrees
      // either side for foot and 54 for guns, unless it is in square, skirmishing or in a house.
      for (const a of live) {
        let best = null, bd = 1e18, fr = null, fd = 1e9, fdc = 0;
        const fx = Math.sin(a.dir), fz = Math.cos(a.dir);
        const arc = a.form === 'square' || a.skirm || a.form === 'skirmish' || a.fixedForm ? -2 : a.cat === 'art' ? 0.58 : 0.22;
        const reach = a.range + a.rad;
        for (const b of bySide[1 - a.side]) {
          const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
          if (d2 < bd) { bd = d2; best = b; }
          if (!a.range) continue;
          // Plainly out of reach, or behind its front: no square root needed.
          const lim = reach + b.rad;
          if (d2 > lim * lim) continue;
          const dot = dx * fx + dz * fz;
          if (arc > 0 && (dot <= 0 || dot * dot < arc * arc * d2)) continue;
          if (arc <= 0 && arc > -1 && dot < arc * Math.sqrt(d2)) continue;
          if (a.sees && !a.sees.has(b.id)) continue;
          const d = Math.sqrt(d2), gap = Forecast.gap(a, b, d);
          if (gap > a.range || gap >= fd) continue;
          fd = gap; fr = b; fdc = d;
        }
        a.nr = { e: best, d: Math.sqrt(bd) };
        // Range is judged by the oriented footprint gap; accuracy falls with centre distance (Sim.fireAt).
        a.ft = fr ? { e: fr, d: fdc, gap: fd } : null;
        a.hit = 0; a.hitBy = false;
      }
      // A battalion threatened from well off its front turns to face, taking some seconds to
      // wheel, unless an enemy in musket range in front holds it where it is: that is what a
      // fixing attack is for. Its flank is then no longer a flank.
      for (const u of live) {
        if (u.cat !== 'inf' || u.skirm) continue;
        const nr = u.nr;
        if (!nr.e || nr.d > 60) { u.turnT = 0; continue; }
        // Already facing it (within 0.8 rad, cos 0.697): nothing to do.
        const ex = nr.e.x - u.x, ez = nr.e.z - u.z;
        if (ex * Math.sin(u.dir) + ez * Math.cos(u.dir) > 0.697 * nr.d) { u.turnT = 0; continue; }
        const b = Math.atan2(ex, ez);
        // Held: another enemy in musket range within 0.8 rad of its front (cos 0.8 = 0.697).
        const fx = Math.sin(u.dir), fz = Math.cos(u.dir), R = u.range || 37;
        const held = live.some((e) => {
          if (e.side === u.side || e === nr.e) return false;
          const dx = e.x - u.x, dz = e.z - u.z, d = fcHyp(dx, dz);
          return d < R && dx * fx + dz * fz > 0.697 * d;
        });
        if (held) continue;
        u.turnT = (u.turnT || 0) + dt;
        if (u.turnT >= 10) { u.dir = b; u.turnT = 0; }
      }
      // Deploying: a column nearing formed enemy forms line, as the detailed general orders it
      // (slotForm): a battalion not attacking at about 1.6 times musket range, an attacking one at
      // musket range unless the enemy before it is already shaken. Changing formation costs some
      // seconds in which it does not move.
      for (const u of live) {
        if (u.cat !== 'inf' || u.skirm || u.form !== 'column') continue;
        const nr = u.nr;
        if (!nr.e || nr.e.cat === 'art' || nr.e.skirm) continue;
        const attack = u.task && u.task.attack;
        const at = (u.range || 37) * (attack ? 1.05 : 1.6);
        if (nr.d < at && !(attack && nr.e.mor < 55)) { u.form = 'line'; u.formT = 4; }
      }
      Forecast.horse(S, live, dt);
      // Movement, by task.
      for (const u of live) {
        if (u.form === 'square' || u.charged) { u.charged = false; continue; }
        const k = u.task, nr = u.nr;
        if (u.formT > 0) { u.formT -= dt; continue; }
        // A battalion holding its ground steps up to meet formed foot coming on in front of it,
        // to musket range, as the General's holders do, but not far from where it stood.
        if ((!k || k.k === 'hold') && u.cat === 'inf' && !u.skirm && !u.fixedForm && nr.e && nr.e.cat === 'inf' && !nr.e.skirm && (u.stepped || 0) < 25) {
          const R = u.range || 37, dx = nr.e.x - u.x, dz = nr.e.z - u.z;
          if (nr.d > R * 0.95 && nr.d < R * 1.6 && dx * Math.sin(u.dir) + dz * Math.cos(u.dir) > 0.6 * nr.d) {
            const step = Math.min(nr.d - R * 0.9, u.sp * 0.8 * FC.ground * dt, 25 - (u.stepped || 0));
            u.x += (dx / nr.d) * step; u.z += (dz / nr.d) * step; u.stepped = (u.stepped || 0) + step;
          }
        }
        if (!k || k.k === 'hold') continue;
        // Waiting for the word, a battalion of the attack stands at its start line, about two
        // musket ranges from the place and no nearer than that to the enemy, as the General stages
        // it during the preparation (Sim staged: within 2.1 ranges of the defence).
        if (k.k === 'wait') {
          // The wait is over when its time has come or the word it waits for is given. An attack
          // is then released only if the odds at the place still hold, as the General looks at
          // them when the columns are to go (operation, usable): if he has been reinforced
          // meanwhile the attack is put off, and looked at again every fifteen seconds.
          const due = S.t >= k.until || (k.flag && S.flags && S.flags[k.flag]);
          if (due && k.odds && FC.release && S.t >= (k.again || 0) && !Forecast.odds(S, u, k, bySide[u.side], okGo)) k.again = S.t + 15;
          if (!due || S.t < (k.again || 0)) {
            const dx = k.x - u.x, dz = k.z - u.z, d = fcHyp(dx, dz), stop = 2 * (u.range || 37);
            if (u.cat === 'inf' && d > stop + 3 && !(nr.e && nr.d < (u.range || 37) * 2.1)) {
              const step = Math.min(d - stop, u.sp * (d > 60 ? 1.14 : 0.8) * FC.ground * (calib.march || 1) * Forecast.going(S, u, k) * dt);
              u.x += (dx / d) * step; u.z += (dz / d) * step; u.dir = Math.atan2(dx, dz);
            }
            continue;
          }
          u.task = { k: 'go', x: k.x, z: k.z, attack: true };
        }
        const tk = u.task;
        // A formed enemy close in front: halt and fire, or close with the bayonet.
        // A formed enemy in musket range in front: halt and fire. The attack goes in with the
        // bayonet, as the detailed general sends it (ai.js infantry), when the enemy is shaken,
        // or when a column pressing the attack is the steadier of the two.
        // Within 27 paces of formed foot an attack closes with the bayonet if the enemy wavers or a
        // column is the steadier, or else halts and fires. An attack keeps its pace up to there,
        // as the General's columns do (they halt to fire only when the enemy is close); a
        // battalion merely marching halts at musket range (gap within 85% of range) to fire.
        if (nr.e && u.cat === 'inf' && !u.skirm) {
          const e = nr.e, gap = Forecast.gap(u, e, nr.d);
          const press = tk.attack && (e.mor < 46 || (u.form === 'column' && u.mor > e.mor + 4));
          if (FC.overrun && tk.attack && e.cat === 'art' && nr.d < 38 && u.mor > 50 && !bySide[e.side].some((f) => f.cat === 'inf' && !f.skirm && dist2(f.x, f.z, e.x, e.z) < 30 * 30)) {
            // Not straight into canister: from more than 0.7 rad off its front, or while it is limbered.
            const off = Math.abs(angDiff(e.dir, Math.atan2(u.x - e.x, u.z - e.z)));
            if (e.form === 'limbered' || e.limbering > 0 || off > 0.7) { e.rout = true; e.guns = 0; continue; }
          }
          if (nr.d < FC.halt) { if (press) Forecast.shock(S, u, e, calib); continue; }
          if (e.cat === 'inf' && !e.skirm && gap <= (u.range || 37) * 0.85 && !tk.attack) {
            // A battalion of a column sent round, halted by the enemy within twenty paces of the
            // assembly point, is in position: it has got round and is engaged. (On the field the
            // battalions' places lie eight paces either side of that point, and one within ten of
            // its place has arrived: Brigade.places, Brigade.arrived.)
            if (tk.then && FC.assemble && !(tk.via && tk.via.length) && fcHyp(tk.x - u.x, tk.z - u.z) < 20) Forecast.assembled(S, u, bySide[u.side]);
            continue;
          }
        }
        if (tk.k === 'pin' && fcHyp(tk.x - u.x, tk.z - u.z) < (tk.r || 36)) continue;
        const dx = tk.x - u.x, dz = tk.z - u.z, d = fcHyp(dx, dz);
        // Arrived. A task may raise a flag others wait on (a turning column in position) and
        // carry on to a next mark (the column then goes in on the flank).
        if (d < 3) {
          // A march by waypoints goes on to the next.
          if (tk.via && tk.via.length) { u.task = { ...tk, x: tk.via[0][0], z: tk.via[0][1], via: tk.via.slice(1) }; continue; }
          // A column sent round a flank assembles: it is in position when all of it still in the
          // field has come up (Brigade.arrived), and then goes in as one, not battalion by
          // battalion as each arrives.
          if (tk.then && FC.assemble) { Forecast.assembled(S, u, bySide[u.side]); continue; }
          if (tk.then) {
            S.flags = S.flags || {};
            // When it was raised, for the commander's expectation of a march's length.
            if (!S.flags[tk.then]) S.flags[tk.then + 'T'] = S.t;
            S.flags[tk.then] = true;
          }
          if (tk.next) u.task = { k: 'go', x: tk.next[0], z: tk.next[1], attack: true };
          continue;
        }
        const col = d > 60 && u.cat === 'inf';
        let v = u.sp * (u.cat === 'inf' ? (col ? 1.14 : 0.8) : u.cat === 'art' ? 0.9 : 0.9) * FC.ground * (calib.march || 1) * Forecast.going(S, u, tk);
        // A battery in action limbers up before it moves, which takes some seconds, and is then
        // limbered (it does not fire again until it has halted and come into action).
        if (u.cat === 'art' && u.form !== 'limbered') {
          if (!(u.limbering > 0)) u.limbering = 7;
          u.limbering -= dt; u.limbT = S.t;
          if (u.limbering <= 0) { u.form = 'limbered'; u.limbering = 0; }
          continue;
        }
        const step = Math.min(d, v * dt);
        u.x += (dx / d) * step; u.z += (dz / d) * step;
        u.dir = Math.atan2(dx, dz);
        u.moved = true;
      }
      // Fire, all at once.
      for (const u of live) {
        const ft = u.ft;
        // Only a battery in action fires (Sim.updateGuns): not one limbered, nor one limbering up.
        // A limbered battery that has halted comes into action, ready from the next step. One
        // that was limbering up and no longer means to move stays in action.
        if (u.cat === 'art') {
          const limbering = u.limbering > 0 && u.limbT === S.t, ready = u.form === 'deployed' && !limbering;
          if (!limbering) u.limbering = 0;
          // (Not in the very step in which it finished limbering up: it has not moved yet then
          // only because limbering took the step, and would otherwise limber and unlimber for ever.)
          if (u.form === 'limbered' && !u.moved && u.limbT !== S.t) u.form = 'deployed';
          if (!ready) continue;
        }
        // Guns moving do not fire, nor does formed foot on the march (Sim.fireLogic).
        if (!ft || (u.moved && (u.cat === 'art' || (u.cat === 'inf' && !u.skirm && u.form !== 'skirmish')))) {
          if (u.cat === 'inf') u.loaded = Math.min(1, (u.loaded === undefined ? 1 : u.loaded) + dt / 10);
          continue;
        }
        const e = ft.e, d = ft.d;
        let k = 0;
        if (u.cat === 'inf' && ft.gap <= u.range) {
          const muskets = u.n * (u.armed === undefined ? 1 : u.armed) * (u.skirm || u.form === 'skirmish' ? FC.skirFire : u.form === 'column' ? FC.colFire : u.form === 'square' ? FC.squareFire : 1);
          k = muskets * FC.musket * fcFall(d, u.range) * dt;
          u.loaded = 0.55;
        } else if (u.cat === 'art' && u.guns && d <= u.range) {
          if (u.can && d < u.can) k = u.guns * (FC.canBase + FC.canRise * (1 - d / u.can)) * dt;
          else k = u.guns * FC.gunShot * (1 - FC.gunFall * (d / u.range)) * (e.form === 'column' || e.form === 'square' ? FC.gunCol : 1) * dt;
        } else if (u.cat === 'inf') {
          u.loaded = Math.min(1, (u.loaded === undefined ? 1 : u.loaded) + dt / 10);
        }
        if (!k) continue;
        const mark = e.form === 'column' && u.cat === 'inf' ? FC.colMark : e.form === 'square' ? FC.squareMark : e.form === 'skirmish' ? FC.skirMark : 1;
        e.hit += k * mark * (e.cover || 1);
        e.hitBy = true;
        // For the dev tools (fcerr.cjs): losses by the arm that caused them, when asked for.
        if (S.log) { const a = u.cat + (u.skirm ? '-skirm' : ''); S.log[e.side][a] = (S.log[e.side][a] || 0) + k * mark * (e.cover || 1); }
      }
      for (const u of live) u.moved = false;
      // Losses, nerve, breaking, recovery.
      for (const u of live) {
        if (u.rout) continue;
        // Each side's losses scaled by what experience has taught (calib.loss for ours, calib.kill
        // for his; see calibrate).
        const h = Math.min(u.n, u.hit * (u.side === calib.side ? calib.loss || 1 : calib.kill || 1));
        u.heat = u.hitBy ? 1 : Math.max(0, (u.heat || 0) - FC.heatDecay * dt);
        let steady = 1;
        if (h > 0 || u.mor < 26) {
          let sup = 0, guardNear = false;
          for (const o of allBySide[u.side]) {
            if (o === u || o.cat === 'art' || o.skirm) continue;
            const d2 = dist2(o.x, o.z, u.x, u.z);
            if (d2 > 55 * 55) continue;
            if (o.rout) { sup -= 0.5; continue; }
            const w = d2 < 45 * 45 ? 1 : 0.5;
            sup += w * clamp((o.mor - 20) / 40, 0, 1);
            if (o.guard) guardNear = true;
          }
          steady = clamp(1 - 0.2 * sup, 0.6, 1.25);
          if (guardNear && !u.guard) steady *= 0.92;
          if (u.fixedForm) steady *= 0.65;
          if (u.form === 'square') steady *= 0.85;
          steady *= 1 + 0.7 * Math.max(0, 1 - u.n / Math.max(1, u.n0));
        }
        if (h > 0) {
          u.n -= h;
          const cost = u.cat === 'cav' ? FC.cavNerveMan : FC.nerveMan;
          u.mor = Math.max(0, u.mor - h * (cost / Math.max(1, u.n0)) * steady);
          u.maxMor = Math.min(u.maxMor, u.maxMor0 * (FC.maxMorBase + FC.maxMorSpan * u.n / Math.max(1, u.n0)));
        } else if (u.heat < 0.1) u.mor = Math.min(u.maxMor, u.mor + FC.recover * dt);
        // The nerve test of M3, as an accumulated hazard: a unit low on nerve and under fire
        // breaks when the chance of breaking has added up to one.
        if (u.mor < 26 && (u.hitBy || u.heat > 0.1)) u.hz += Math.pow((26 - Math.max(0, u.mor)) / 26, 1.6) * 0.45 * steady * dt;
        if (u.mor < 4 || u.hz >= 1 || u.n < u.n0 * 0.14) Forecast.rout(S, u);
      }
      // Places change hands as in the game: held by whoever alone stands on them.
      for (const o of S.objs) {
        const c = [0, 0];
        for (const u of live) if (!u.rout && dist2(u.x, u.z, o.x, o.z) < (o.r + 6) * (o.r + 6)) c[u.side] += u.n;
        if (c[0] && !c[1]) o.prog = clamp(o.prog - 0.05 * dt, -1, 1);
        else if (c[1] && !c[0]) o.prog = clamp(o.prog + 0.05 * dt, -1, 1);
        if (o.prog <= -1) o.owner = 0; else if (o.prog >= 1) o.owner = 1;
      }
    }
    Forecast.ended(S);
    return S;
  }
  // A battalion of a column sent round a flank has come up. The column is in position when all
  // of it still in the field has, and then the word is given and it goes in as one.
  static assembled(S, u, mine) {
    const tk = u.task;
    tk.at = true;
    const col = mine.filter((v) => v.task && v.task.then === tk.then);
    if (!col.every((v) => v.task.at)) return;
    S.flags = S.flags || {};
    if (!S.flags[tk.then]) S.flags[tk.then + 'T'] = S.t;
    S.flags[tk.then] = true;
    for (const v of col) v.task = v.task.next ? { k: 'go', x: v.task.next[0], z: v.task.next[1], attack: true } : { k: 'hold' };
  }
  // Whether an attack on the place at (k.x, k.z) whose wait is over would be released: the
  // General's odds (Plans.feasible) for everyone of that side who is to attack there, the
  // battalions going round a flank for it included. Reckoned once a step for each place.
  static odds(S, u, k, mine, memo) {
    const key = u.side + ':' + k.x + ':' + k.z;
    if (!memo.has(key)) {
      const at = (x, z) => Math.abs(x - k.x) < 1 && Math.abs(z - k.z) < 1;
      const att = mine.filter((v) => v.task && ((at(v.task.x, v.task.z) && (v.task.k === 'wait' || v.task.attack)) || (v.task.next && at(v.task.next[0], v.task.next[1]))));
      memo.set(key, Plans.feasible(S, u.side, Plans.nearestObj(S, k.x, k.z), att));
    }
    return memo.get(key);
  }
  // Marks a unit routed and spreads the same contagion shock as Sim.startRout.
  static rout(S, u) {
    if (u.rout) return;
    u.rout = true;
    for (const o of S.units) {
      if (o === u || o.rout || o.n <= 0) continue;
      const d2 = dist2(o.x, o.z, u.x, u.z);
      if (o.side === u.side) {
        if (d2 < 48 * 48) {
          const k = clamp(1.2 - Math.sqrt(d2) / 50, 0.35, 1);
          o.mor = Math.max(0, o.mor - (u.guard ? 17 : 12) * k);
        } else if (u.guard) o.mor = Math.max(0, o.mor - 7);
        if (o.mor < 4) Forecast.rout(S, o);
      } else if (d2 < 60 * 60) o.mor = Math.min(o.maxMor, o.mor + 4);
    }
  }
  // Each army's strength as the game reckons it (Sim.strength): men standing over men at the
  // start, a unit broken but able to rally counting half.
  static strength(S) {
    const a = [0, 0], b = S.base ? S.base.slice() : [0, 0];
    for (const u of S.units) {
      if (!S.base) b[u.side] += u.n0;
      // (A unit broken that has already rallied once will not rally again, and is lost.)
      a[u.side] += u.rout ? (u.cat !== 'art' && (u.rallies || 0) < 1 && u.n >= u.n0 * 0.3 ? u.n * 0.5 : 0) : u.n;
    }
    // (A side with nobody on the field at all, as in some tests, is not an army that has broken.)
    return [b[0] ? a[0] / b[0] : 1, b[1] ? a[1] / b[1] : 1];
  }
  // Whether the battle is over, as the game decides it (Sim.checkEnd): an army below its breaking
  // strength has lost, and at nightfall the side with more places wins, or with equal places the
  // stronger. The result is kept in S.over.
  static ended(S) {
    if (S.over) return true;
    const s = Forecast.strength(S), at = S.breakAt || [0.3, 0.3];
    if (s[0] < at[0] || s[1] < at[1]) S.over = { winner: (at[0] === at[1] ? s[0] < s[1] : s[0] / at[0] < s[1] / at[1]) ? 1 : 0, why: 'broken', margin: 1 };
    else if (S.t >= S.limit - 1e-6) {
      const own = [0, 0];
      for (const o of S.objs) if (o.owner >= 0) own[o.owner]++;
      // With equal places the stronger army has the field, by however little: a result that
      // close is counted as close (margin), not as a whole victory.
      if (own[0] === own[1]) S.over = { winner: s[0] > s[1] ? 0 : 1, why: 'night', margin: clamp(Math.abs(s[0] - s[1]) / 0.1, 0, 1) };
      else S.over = { winner: own[0] > own[1] ? 0 : 1, why: 'night', margin: 1 };
    }
    return !!S.over;
  }
  // Horse (M11). Infantry charged by horse forms square if it is free to (as the General orders
  // it), and breaks it again once the horse has gone. Horse charges where a charge would succeed, as the
  // General's cavalry looks for prey: a shaken line, a line it can take in the flank, a battery
  // left alone; horse meets horse that comes close. A charge is settled on contact in
  // expectation: the target breaks if the measured chance is better than even, and each side
  // loses the measured men for the regiment's size. Horse that has charged rests a while.
  static horse(S, live, dt) {
    const C = FC.cav;
    // A square breaks again once no horse of his is near.
    for (const u of live) {
      if (u.form !== 'square' || u.fixedForm) continue;
      if (!live.some((e) => e.side !== u.side && e.cat === 'cav' && !e.rout && dist2(e.x, e.z, u.x, u.z) < 70 * 70)) { u.form = 'line'; u.formT = 4; }
    }
    for (const u of live) {
      if (u.cat !== 'cav' || u.rout) continue;
      if (u.cdT > 0) { u.cdT -= dt; continue; }
      if (u.mor < 44) continue;
      // Horse meets horse.
      let foe = null, fd = 1e9;
      for (const e of live) if (e.cat === 'cav' && e.side !== u.side && !e.rout) { const d = fcHyp(e.x - u.x, e.z - u.z); if (d < fd) { fd = d; foe = e; } }
      if (foe && fd < 40) { Forecast.melee(S, u, foe); continue; }
      // Horse the coordination keeps in hand (Coord 'hold') meets horse but charges nobody else.
      if (u.keep) continue;
      let best = null, bp = 0.5, kind = null;
      for (const e of live) {
        if (e.side === u.side || e.rout || e.cat === 'cav') continue;
        const d = fcHyp(e.x - u.x, e.z - u.z);
        if (d > C.reach) continue;
        let k;
        if (e.cat === 'art') {
          if (live.some((f) => f.side === e.side && f.cat === 'inf' && !f.skirm && dist2(f.x, f.z, e.x, e.z) < 30 * 30)) continue;
          k = 'battery';
        } else if (e.garrison || e.form === 'square') continue;
        else if (e.form === 'skirmish' || e.skirm) k = 'skirmish';
        // From more than 1.3 rad off its front (cos 1.3 = 0.267): a flank.
        else if ((u.x - e.x) * Math.sin(e.dir) + (u.z - e.z) * Math.cos(e.dir) < 0.267 * d) k = 'flank';
        else k = e.mor <= 50 || e.formT > 0 || (e.loaded !== undefined && e.loaded < 0.25) ? 'shaken' : 'steady';
        if (C[k].p >= bp) { bp = C[k].p; best = e; kind = k; }
      }
      if (!best) continue;
      // Infantry charged forms square, as the General orders it, if it can: not fixed in its
      // formation, not skirmishing, and not engaged with our foot close by.
      if (best.cat === 'inf' && !best.fixedForm && best.form !== 'skirmish' && !best.skirm && !live.some((f) => f.side === u.side && f.cat === 'inf' && !f.skirm && dist2(f.x, f.z, best.x, best.z) < 40 * 40)) {
        best.form = 'square'; best.charged = true; u.cdT = 10;
        continue;
      }
      const dx = best.x - u.x, dz = best.z - u.z, d = fcHyp(dx, dz);
      const up = S.height ? clamp((S.height(best.x, best.z) - S.height(u.x, u.z)) / Math.max(8, d), 0, 0.4) : 0;
      const step = Math.min(d, u.sp * C.gallop * clamp(1 - up * 1.4, 0.55, 1) * dt);
      // On the very spot of its prey (units of the forecast have no bodies to keep them apart)
      // there is no direction to ride in: it is in contact already, and afterwards falls back
      // the way it came, which is the way it faces.
      const ux = d > 1e-6 ? dx / d : Math.sin(u.dir), uz = d > 1e-6 ? dz / d : Math.cos(u.dir);
      u.x += ux * step; u.z += uz * step; if (d > 1e-6) u.dir = Math.atan2(dx, dz);
      u.charged = true;
      if (d - step > C.contact) continue;
      const r = C[kind], k = u.n / 20;
      const effP = r.p - up * 0.5 - (1 - (best.cover || 1)) * 0.35;
      best.n = Math.max(0, best.n - r.t * k * (1 - up * 0.7));
      u.n = Math.max(0, u.n - r.c * clamp(best.n / (best.cat === 'art' ? 15 : 46), 0.5, 1.5));
      if (effP >= 0.5) {
        Forecast.rout(S, best);
        if (best.cat === 'art') best.guns = 0;
      } else { u.mor = Math.max(0, u.mor - 20); best.mor = Math.max(0, best.mor - 8); }
      u.cdT = C.rest;
      u.x -= ux * 20; u.z -= uz * 20;
    }
  }
  // Horse against horse, by weight: men, quality, nerve, winded state and flank advantage.
  static melee(S, a, b) {
    const d = fcHyp(a.x - b.x, a.z - b.z);
    const flankB = d > 1e-6 && (a.x - b.x) * Math.sin(b.dir) + (a.z - b.z) * Math.cos(b.dir) < 0.267 * d;
    const w = (u) => u.n * u.melee * (0.5 + Math.max(0, u.mor) / 100) / u.armour * (u.cdT > 0 ? 0.4 : 1);
    const wa = w(a), wb = w(b) * (flankB ? 0.65 : 1), win = wa >= wb ? a : b, lose = win === a ? b : a;
    lose.n *= 0.75; win.n *= (lose.cdT > 0 || (lose === b && flankB)) ? 0.94 : 0.9;
    Forecast.rout(S, lose); win.cdT = FC.cav.rest;
  }
  // A bayonet charge settled as in M7, in expectation: the closing volley (scaled by loaded
  // share), then nerve against nerve, uphill slope and cover. Garrisons are settled by storm();
  // skirmishers never bounce a charge.
  static shock(S, a, d, calib) {
    if (a.done['shock' + d.id]) return;
    if (a.done === FC.none) a.done = {};
    a.done['shock' + d.id] = true;
    if (d.garrison) {
      const att = a.n * a.melee * (0.5 + Math.max(0, a.mor) / 100);
      const def = d.n * d.melee * (0.5 + Math.max(0, d.mor) / 100) * 1.9;
      a.n = Math.max(1, a.n - d.n * 0.27);
      d.n = Math.max(0, d.n - a.n * 0.12);
      if (att > def) Forecast.rout(S, d);
      else { a.mor = Math.max(0, a.mor - 18); a.task = { k: 'hold' }; a.x -= Math.sin(a.dir) * 18; a.z -= Math.cos(a.dir) * 18; }
      return;
    }
    const frontal = Math.abs(angDiff(d.dir, Math.atan2(a.x - d.x, a.z - d.z))) < 1.3;
    const up = S.height ? clamp((S.height(d.x, d.z) - S.height(a.x, a.z)) / Math.max(8, fcHyp(d.x - a.x, d.z - a.z)), 0, 0.4) : 0;
    const bar = clamp(1 - (d.cover || 1), 0, 1);
    const skirm = d.form === 'skirmish' || d.skirm;
    const steady = frontal && d.mor > 35 && !skirm;
    const share = d.loaded === undefined ? 1 : d.loaded;
    if (steady && share > 0) {
      const volley = d.n * (d.armed === undefined ? 1 : d.armed) * share * FC.musket * fcFall(10, d.range || 37) * 3;
      a.n -= Math.min(a.n, volley);
      a.mor = Math.max(0, a.mor - ((6 + 4 * bar) * share + (40 * volley) / Math.max(1, a.n)));
      d.loaded = 0;
    }
    if (skirm) {
      d.mor = Math.max(0, d.mor - 34 * (1 - up));
      if (d.mor < 26) Forecast.rout(S, d);
      else { d.x -= Math.sin(d.dir) * 18; d.z -= Math.cos(d.dir) * 18; }
      return;
    }
    const volleyPen = steady ? 0.15 * share : 0;
    const emptyBonus = steady && share < 0.25 ? 0.15 * (1 - share / 0.25) : 0;
    // Walls, hedges and hills hold a charge.
    const p = clamp(0.5 + (a.mor - d.mor) / 40 - volleyPen + emptyBonus - up * 0.6 - bar * 0.35 + (frontal ? 0 : 0.3) + (calib.assault || 0), 0.1, 0.92);
    d.mor = Math.max(0, d.mor - 34 * p * (1 - up) * (1 - bar * 0.4)); a.mor = Math.max(0, a.mor - 14 * (1 - p));
    if (d.mor < 26 || p > 0.6) { if (d.mor < 26) Forecast.rout(S, d); if (!d.rout) { d.x -= Math.sin(d.dir) * 18; d.z -= Math.cos(d.dir) * 18; } }
    if (p < 0.5) { a.task = { k: 'hold' }; a.x -= Math.sin(a.dir) * 18; a.z -= Math.cos(a.dir) * 18; }
  }
  // How good the position is for `side`: places held (worth more as nightfall nears), combat
  // power left on each side weighted by nerve, an army broken or not, the reserve still in hand.
  static value(S, side) {
    const left = Math.max(0, S.limit - S.t), late = 1 - left / Math.max(1, S.limit);
    const objW = 40 + 80 * late;
    let v = 0;
    for (const o of S.objs) {
      const own = side === 0 ? -o.prog : o.prog;
      v += o.owner === side ? objW : o.owner === 1 - side ? -objW : own * objW * 0.5;
    }
    const pw = [0, 0];
    for (const u of S.units) {
      if (u.rout) { pw[u.side] += u.n * 0.15; continue; }
      pw[u.side] += u.n * (0.5 + Math.max(0, u.mor) / 100) * (u.cat === 'art' ? 2 : u.cat === 'cav' ? 1.6 : 1);
    }
    v += (pw[side] - pw[1 - side]) * 0.6;
    if (S.units.some((u) => u.side === side && u.guard && !u.rout && (!u.task || u.task.k === 'hold'))) v += 12;
    // The result of the battle comes before the position, and no position outweighs it: a
    // thousand for the field won or lost, with a fifth of the position (bounded) to rank one
    // victory above another. An army is beaten when it breaks, and the approach to that is a
    // slope, not a cliff that makes scores jump: over the last tenth of its strength above its
    // breaking point the position counts for less and less and the coming result for more and
    // more. Strength is reckoned as the game reckons it (Forecast.strength): against the army as
    // it took the field, the units already destroyed included, and against its own breaking
    // point (S.breakAt).
    const st = Forecast.strength(S), at = S.breakAt || [0.3, 0.3];
    const near = [0, 1].map((k) => clamp((at[k] + 0.1 - st[k]) / 0.1, 0, 1)), tie = 0.2 * clamp(v, -500, 500);
    // A result comes first however narrow: a win is worth 150 at the least and up to a thousand
    // with its margin, a defeat the same below nothing, and the position (a fifth of it, a
    // hundred at most) only ranks one win above another. No defeat is worth more than any win.
    if (S.over) return (S.over.winner === side ? 1 : -1) * (150 + 850 * S.over.margin) + tie;
    const m = Math.max(near[0], near[1]);
    return m > 0 ? v + (1000 * (near[1 - side] - near[side]) + tie - v) * m : v;
  }
}

// Arrival times, reckoned one way for the General (usable) and for the forecast (Plans.feasible):
// who can be in the fight at a place by when.
const Travel = {
  // An attacking battalion d paces from a place: the time to come within musket range of it
  // (35 paces) at a column's pace over average ground, and a few seconds more to form column
  // first on a long march.
  attack(d, speed, column) { const m = Math.max(0, d - 35); return m / (speed * 1.14 * 0.85) + (!column && m > 60 ? 4 : 0); },
  // A unit of his free to come to a place d paces off: the time to come within reach of it, in
  // column and by the best of the ground (his reserve is reckoned as coming as fast as it can:
  // measured, 146 paces to within 50 of the place in 39 to 40 s).
  support(d, speed) { return Math.max(0, d - 50) / (speed * (Travel.fight ? 1.14 : 0.9)); },
  // How long the fight for a place takes to decide once the attack is there. A battalion of his
  // that can come up within that time fights in it. (Measured, dev/wing.cjs: three battalions
  // went in at 22 s against two, his reserve a minute's march off was at the place at 40 s, and
  // the place was not taken in any of four battles. Counting only what could be there before
  // the attack arrived launched attacks that his supports then beat.)
  decide: 60,
  // What a battalion of his free to come counts for against an attack that can be there in tc
  // seconds: in full if it can be up in the first half of the fight, six tenths if in the
  // second half (it comes into a fight already going one way), nothing if later.
  weigh(t, tc) { return !Travel.fight ? (t <= tc ? 0.6 : 0) : t <= tc + Travel.decide / 2 ? 1 : t <= tc + Travel.decide ? 0.6 : 0; },
  // fight: the rule above (his supports reckoned at column pace and weighed by the fight's
  // length). Off, the older rule stands: six tenths for a battalion that can be up before the
  // bulk of the attack, at a slower pace. An experiment until its paired comparison is in
  // (MODELS.md, iteration 16).
  fight: false,
};

// Courses of action. A plan is a small record (kind, target place, flank, how many more
// battalions to draw in, whether the reserve goes) that `Plans.assign` turns into tasks for every
// unit of its side in the abstract battle, and General (ai.js) into orders for the real one.
const Plans = {
  ahead(side) { return side === 0 ? 1 : -1; },
  nearestObj(S, x, z) { let b = 0, bd = 1e12; S.objs.forEach((o, i) => { const d = dist2(o.x, o.z, x, z); if (d < bd) { bd = d; b = i; } }); return b; },
  // The courses open to `side` from S.
  candidates(S, side) {
    const out = [{ kind: 'hold' }];
    const theirs = S.objs.map((o, i) => i).filter((i) => S.objs[i].owner !== side);
    for (const i of theirs) {
      out.push({ kind: 'assault', o: i, mass: 0 }, { kind: 'assault', o: i, mass: 2 }, { kind: 'assault', o: i, mass: 2, reserve: true });
      for (const f of [-1, 1]) if (Plans.flankPoint(S, side, i, f)) out.push({ kind: 'turn', o: i, flank: f });
      // (The show of a feint is made at another place of his: a show at a place we hold already
      // threatens nothing.)
      for (const j of theirs) if (j !== i) out.push({ kind: 'feint', o: i, f: j });
    }
    for (const i of S.objs.map((o, k) => k).filter((k) => S.objs[k].owner === side)) out.push({ kind: 'counter', o: i });
    return out;
  },
  // The replies we expect from the other side to a plan of ours, each with how likely we think
  // it (w) from the opponent model. He holds, reinforces the place threatened, counter-attacks
  // there, or strikes at a place of ours. Against a feint he may take the bait and reinforce the
  // place shown, or see through it and reinforce the place struck: which, is a belief about this
  // opponent (Opponent.baitP), not something assumed.
  replies(S, side, plan, opp) {
    const O = opp || new Opponent();
    const out = [{ kind: 'hold', w: O.weight('hold') }];
    if (plan.kind === 'feint') {
      const b = O.baitP(), wr = O.weight('reinforce');
      out.push({ kind: 'reinforce', o: plan.f, w: wr * b, bait: true }, { kind: 'reinforce', o: plan.o, w: wr * (1 - b) }, { kind: 'counter', o: plan.o, w: O.weight('counter') });
    } else if (plan.o !== undefined && plan.kind !== 'counter') out.push({ kind: 'reinforce', o: plan.o, w: O.weight('reinforce') }, { kind: 'counter', o: plan.o, w: O.weight('counter') });
    const mine = S.objs.map((o, i) => i).filter((i) => S.objs[i].owner !== side);
    if (mine.length) {
      // His best counter-stroke at a place of ours.
      const tgt = mine.reduce((a, i) => (Plans.weakness(S, side, i) > Plans.weakness(S, side, a) ? i : a));
      out.push({ kind: 'assault', o: tgt, mass: 0, w: O.weight('assault') });
      // A plan of ours that attacks nothing (hold, or a counter-attack at a place of ours) is
      // answered by his holding or by his attacking a place of ours: the place the plan is
      // about as well as the weakest. (A counter-attack plan used to be given his 'reinforce'
      // and 'counter' at our own place, which there are two more attacks, so it was weighed
      // against three attacks in four replies and a plain hold against one in two: the two
      // were not scored against the same opponent. And how readily he reinforces his own
      // places says nothing of how readily he attacks ours.)
      if (plan.kind === 'counter' && plan.o !== undefined && plan.o !== tgt && mine.includes(plan.o)) out.push({ kind: 'assault', o: plan.o, mass: 0, w: O.weight('assault') });
    }
    return out;
  },
  // How weakly the place is held against `side` (the more, the better a target).
  weakness(S, side, i) {
    const o = S.objs[i];
    let mine = 0, theirs = 0;
    for (const u of S.units) if (!u.rout && dist2(u.x, u.z, o.x, o.z) < 70 * 70) (u.side === side ? (mine += u.n) : (theirs += u.n));
    return mine - theirs;
  },
  // The assembly point off the end of the enemy's line about place i on flank f, if it is open.
  flankPoint(S, side, i, f) {
    const o = S.objs[i], ah = Plans.ahead(side);
    const front = S.units.filter((u) => u.side !== side && !u.rout && u.cat !== 'cav' && !u.skirm && Math.abs((u.z - o.z) * ah) < 70);
    if (front.length < 1) return null;
    const end = front.reduce((a, u) => ((u.x - a.x) * f > 0 ? u : a));
    const x = end.x + f * 46, z = end.z - ah * 6;
    if (x < 15 || x > S.W - 15) return null;
    if (S.units.some((u) => u.side !== side && !u.rout && !u.skirm && u.cat !== 'art' && dist2(u.x, u.z, x, z) < 42 * 42)) return null;
    return [x, z];
  },
  // Turns a plan into tasks for every unit of `side` in S.
  assign(S, side, plan) {
    const my = S.units.filter((u) => u.side === side && !u.rout);
    for (const u of my) u.task = { k: 'hold' };
    if (!plan || plan.kind === 'hold') return;
    const ah = Plans.ahead(side), inf = my.filter((u) => u.cat === 'inf' && !u.skirm);
    // An army whose General has told the staff its order of battle attacks by it.
    const duty = S.duty && S.duty[side] && ['assault', 'turn', 'feint'].includes(plan.kind) ? S.duty[side].of(plan) : null;
    if (duty) { Plans.byDuty(S, side, plan, my, inf, duty); return; }
    // Places of ours the enemy threatens keep holders, as the General keeps them (ai.js plan): enough
    // weight to meet the threat, at least one battalion. The threat is his weight on the place and,
    // at half, within a couple of minutes' march of it (the forecast does not know which way his
    // troops are heading, which the General reads from their marching). Unless the plan is about
    // that place.
    const wt = (u) => u.n * (0.3 + 0.7 * Math.max(0, u.mor) / Math.max(1, u.maxMor0)) * (u.cat === 'art' ? 0 : u.cat === 'cav' ? 1.3 : 1);
    const keep = new Set();
    S.objs.forEach((o, i) => {
      if (o.owner !== side || i === plan.o) return;
      let threat = 0;
      for (const u of S.units) {
        if (u.side === side || u.rout) continue;
        const d2 = dist2(u.x, u.z, o.x, o.z);
        if (d2 < 55 * 55) threat += wt(u); else if (d2 < 115 * 115) threat += wt(u) * 0.5;
      }
      if (!threat) return;
      let w = 0;
      while (w === 0 || w < threat * 0.85) {
        const h = inf.filter((u) => !keep.has(u)).sort((a, b) => dist2(a.x, a.z, o.x, o.z) - dist2(b.x, b.z, o.x, o.z))[0];
        if (!h) break;
        keep.add(h); w += wt(h);
      }
    });
    const free = inf.filter((u) => !keep.has(u) && !u.guard);
    const res = inf.find((u) => u.guard);
    const o = plan.o !== undefined ? S.objs[plan.o] : null;
    const byDist = (x, z) => free.slice().sort((a, b) => dist2(a.x, a.z, x, z) - dist2(b.x, b.z, x, z));
    const guns = (x, z) => Plans.guns(my, x, z);
    if (plan.kind === 'assault' || plan.kind === 'turn') {
      // The battalions whose sector faces the place, and as many more as the plan draws in.
      const facing = free.filter((u) => Plans.nearestObj(S, u.x, u.z) === plan.o);
      const n = Math.max(2, facing.length) + (plan.mass || 0);
      const att = byDist(o.x, o.z).slice(0, n);
      // An attack the General would put off for want of odds: they stand at their start line.
      // The reserve sent with the attack keeps the attack's timetable, as it does on the field
      // (frame): behind the attack while it waits, in with it when it goes.
      const grp = att.concat(plan.reserve && res ? [res] : []);
      if (!FC.release && !Plans.feasible(S, side, plan.o, grp)) {
        for (const u of grp) u.task = { k: 'wait', x: o.x, z: o.z, until: Infinity };
        guns(o.x, o.z);
        return;
      }
      if (plan.kind === 'turn') {
        const p = Plans.flankPoint(S, side, plan.o, plan.flank);
        // The two battalions furthest back go round; the rest wait for them, then all go in. A
        // brigade already on its way round for this place carries on from where it is.
        const going = my.filter((u) => u.brig && u.brig.o === plan.o);
        const turners = going.length ? going : att.slice().sort((a, b) => (a.z - b.z) * ah).slice(0, 2);
        for (const u of turners) {
          const b = u.brig, q = b ? b.asm : p;
          if (b && b.state !== 'assemble') { S.flags = S.flags || {}; S.flags.turned = true; u.task = { k: 'go', x: o.x, z: o.z, attack: true }; }
          else u.task = Plans.round(u, q, o);
        }
        for (const u of grp) if (!turners.includes(u)) u.task = { k: 'wait', x: o.x, z: o.z, until: S.t + 150, flag: 'turned', odds: true };
      } else {
        // The attack keeps the General's timetable: while his preparation runs (the guns at work,
        // the battalions staging), they stand at the start line; then they go in. S.prep[side] is
        // the preparation still to run, set by the General who asks (0: go now).
        const prep = ((S.prep && S.prep[side]) || 0) + Plans.late(S, side, plan.o, grp);
        for (const u of grp) u.task = prep > 0 || FC.release ? { k: 'wait', x: o.x, z: o.z, until: S.t + prep, odds: true } : { k: 'go', x: o.x, z: o.z, attack: true };
      }
      guns(o.x, o.z);
      return;
    }
    if (plan.kind === 'feint') {
      // Two battalions and the guns make a show at f, standing just out of musket range: a
      // demonstration threatens without committing, so the enemy must answer it but cannot
      // destroy it. After a minute the rest strike at o.
      const f = S.objs[plan.f];
      const show = byDist(f.x, f.z).slice(0, 2);
      for (const u of show) u.task = { k: 'pin', x: f.x, z: f.z, r: 55 };
      // The strike is the weight a direct assault with the same mass would have, no more: the
      // feint's only advantage is deception.
      const facing = free.filter((u) => !show.includes(u) && Plans.nearestObj(S, u.x, u.z) === plan.o);
      const strike = byDist(o.x, o.z).filter((u) => !show.includes(u)).slice(0, Math.max(2, facing.length) + 2);
      for (const u of strike) u.task = { k: 'wait', x: o.x, z: o.z, until: S.t + 60, odds: true };
      guns(f.x, f.z);
      return;
    }
    if (plan.kind === 'counter' || plan.kind === 'reinforce') {
      // Everything free goes to the place (a reinforcement) or the reserve and the nearest
      // battalion strike at whoever comes on to it (a counter-attack).
      if (plan.kind === 'reinforce') {
        let pool = free;
        if (FC.capReinforce) { pool = free.slice().sort((a, b) => (a.z - b.z) * ah).slice(0, Math.min(3, Math.ceil(free.length / 2))); if (res) pool.push(res); }
        for (const u of pool) u.task = { k: 'go', x: o.x, z: o.z, attack: false };
      }
      else {
        const c = byDist(o.x, o.z).slice(0, 1).concat(res ? [res] : []);
        for (const u of c) u.task = { k: 'wait', x: o.x, z: o.z, until: S.t + 30 };
      }
    }
  },
  // The march of a battalion round a flank to the assembly point q, to go in on place o from
  // there. It goes out to the flank at its own depth first and then forward, as the General's
  // column is routed round out of reach of his muskets (planTurn), not straight across his front.
  round(u, q, o) {
    const t = { k: 'go', x: q[0], z: q[1], then: 'turned', next: [o.x, o.z] };
    return !FC.assemble || Math.abs(u.x - q[0]) < 12 ? t : { ...t, z: u.z, via: [[q[0], q[1]]] };
  },
  // The batteries out of reach of (x, z) drive up to within two thirds of their range of it.
  guns(my, x, z) {
    for (const g of my) {
      if (g.cat !== 'art') continue;
      const d = fcHyp(g.x - x, g.z - z);
      if (d > g.range * 0.8) { const k = (d - g.range * 0.65) / d; g.task = { k: 'go', x: g.x + (x - g.x) * k, z: g.z + (z - g.z) * k }; }
    }
  },
  // An attacking plan for an army whose General has told the staff its order of battle
  // (General.dutyTable): every battalion does in the forecast what it would be given to do on
  // the field under this plan. The first line pins the enemy at his other places from musket
  // range and holds our own, the battalions facing the place and those drawn in to it attack,
  // the second line behind them follows, two battalions of the second line go round the flank
  // if the plan turns it, and the reserve goes if the plan sends it. What the commander weighs
  // is then the battle his army would fight, not a likeness of it in which the nearest
  // battalions attack and the rest of the line stands still.
  byDuty(S, side, plan, my, inf, duty) {
    const o = S.objs[plan.o], res = inf.find((u) => u.guard), att = [], turners = [];
    for (const u of inf) {
      if (u.brig && u.brig.o === plan.o) { turners.push(u); continue; }
      const d = duty.get(u.id);
      if (!d) continue;
      if (d.kind === 'turn') turners.push(u);
      else if (d.kind === 'assault') att.push(u);
      else if (d.kind === 'pin') u.task = { k: 'pin', x: d.x, z: d.z, r: 6 };
    }
    const f = plan.kind === 'feint' && S.objs[plan.f] ? S.objs[plan.f] : o;
    // The reserve sent with the attack keeps the attack's timetable, as it does on the field
    // (frame): behind the centre of the attack while the guns prepare or the turning column is
    // still on its way, and in on the place when the columns go.
    if (plan.reserve && res && !att.includes(res) && !turners.includes(res)) att.push(res);
    const all = att.concat(turners);
    if (!all.length) { Plans.guns(my, f.x, f.z); return; }
    // An attack the General would put off for want of odds: they stand at their start line.
    if (!FC.release && !Plans.feasible(S, side, plan.o, all)) {
      for (const u of all) u.task = { k: 'wait', x: o.x, z: o.z, until: Infinity };
      Plans.guns(my, o.x, o.z);
      return;
    }
    const p = plan.kind === 'turn' ? Plans.flankPoint(S, side, plan.o, plan.flank) : null;
    if (plan.kind === 'turn' && turners.length && (p || turners.every((u) => u.brig))) {
      // The battalions going round carry on from where they are, the rest wait for them.
      for (const u of turners) {
        const b = u.brig, q = b ? b.asm : p;
        if (b && b.state !== 'assemble') { S.flags = S.flags || {}; S.flags.turned = true; u.task = { k: 'go', x: o.x, z: o.z, attack: true }; }
        else u.task = Plans.round(u, q, o);
      }
      for (const u of att) u.task = { k: 'wait', x: o.x, z: o.z, until: S.t + 150, flag: 'turned', odds: true };
    } else {
      // The General's timetable: the attack stands at its start line while his preparation runs
      // (S.prep), or for a minute while the show is made at the other place, then goes in.
      const prep = ((S.prep && S.prep[side]) || 0) + Plans.late(S, side, plan.o, all), until = plan.kind === 'feint' ? S.t + Math.max(60, prep) : prep > 0 ? S.t + prep : 0;
      for (const u of att.concat(turners)) u.task = until || FC.release ? { k: 'wait', x: o.x, z: o.z, until: until || S.t, odds: true } : { k: 'go', x: o.x, z: o.z, attack: true };
    }
    Plans.guns(my, f.x, f.z);
  },
  // Every form an assault on place o can take (how many drawn in, from which side, with the
  // reserve or without): the whole space the refinements move in.
  forms(o) {
    const out = [];
    for (const reserve of [false, true]) for (let mass = 0; mass <= 3; mass++) for (const from of mass ? [0, -1, 1] : [0]) {
      const q = { kind: 'assault', o, mass };
      if (from) q.from = from;
      if (reserve) q.reserve = true;
      out.push(q);
    }
    return out;
  },
  // Whether the General would go in (ai.js operation, usable): our attack group's weight against
  // the enemy on the place and, at 0.6, his troops free to come to it (not pinned by our foot,
  // not holding a place of his own). Short of 1.1 to 1 the attack is put off, and the forecast
  // must not count on it.
  // (The General asks 1.25 to 1 of a new attack and eases evenly to 1.1 over the minute after
  // its preparation. An attack with odds between the two therefore goes in late by the share of
  // that minute its odds fall short: at 1.2 to 1 twenty seconds, at 1.1 the whole minute. The
  // forecast keeps it waiting as long.)
  // (The odds are the side's policy: POLICY oddsNew, oddsDrop, oddsEase.)
  late(S, side, oi, att) {
    const r = Plans.odds(S, side, oi, att), P = Policy.of(S, side);
    return r >= P.oddsNew || r < P.oddsNew - P.oddsDrop ? 0 : (P.oddsEase * (P.oddsNew - r)) / P.oddsDrop;
  },
  feasible(S, side, oi, att, need) { const P = Policy.of(S, side); return Plans.odds(S, side, oi, att) >= (need === undefined ? P.oddsNew - P.oddsDrop : need); },
  // Our weight in the attack over his at the place and free to come to it.
  odds(S, side, oi, att) {
    const o = S.objs[oi], wt = (u) => u.n * (0.3 + 0.7 * Math.max(0, u.mor) / Math.max(1, u.maxMor0)) * (u.cat === 'art' ? 2 : u.cat === 'cav' ? 1.3 : 1);
    const ours = att.reduce((a, u) => a + wt(u), 0);
    // When the bulk of the attack can be there (the middle arrival), as the General reckons it:
    // a battalion of his that cannot come up before the fight there is decided does not count.
    const ts = att.map((u) => Travel.attack(fcHyp(u.x - o.x, u.z - o.z), u.sp, u.form === 'column')).sort((a, b) => a - b), tc = ts.length ? ts[ts.length >> 1] : 0;
    let theirs = 0;
    for (const e of S.units) {
      if (e.side === side || e.rout || e.cat === 'cav') continue;
      const d2 = dist2(e.x, e.z, o.x, o.z);
      if (d2 < 55 * 55) { theirs += wt(e); continue; }
      const k = d2 > 160 * 160 ? 0 : Travel.weigh(Travel.support(Math.sqrt(d2), e.sp), tc);
      if (!k) continue;
      const pinned = S.units.some((u) => u.side === side && u.cat === 'inf' && !u.rout && dist2(u.x, u.z, e.x, e.z) < 50 * 50);
      const holding = S.objs.some((q, j) => j !== oi && dist2(q.x, q.z, e.x, e.z) < 50 * 50);
      if (!pinned && !holding) theirs += wt(e) * k;
    }
    return theirs > 0 ? ours / theirs : ours > 0 ? Infinity : 0;
  },
  // The follow-ups open to us halfway through a forecast.
  follow(S, side, plan, f) {
    if (f === 'carry') return;
    const my = S.units.filter((u) => u.side === side && !u.rout);
    if (f === 'break') for (const u of my) if (u.task && u.task.attack) u.task = { k: 'hold' };
    if (f === 'reserve' && plan.o !== undefined) {
      const o = S.objs[plan.o], res = my.find((u) => u.guard);
      if (res) res.task = { k: 'go', x: o.x, z: o.z, attack: true };
    }
  },
  // Whether the side's policy lets its staff weigh the plan (the league's specialists: POLICY
  // allow, massMin). Holding is always open.
  allowed(S, side, p) {
    const P = Policy.of(S, side);
    if (p.kind === 'hold') return true;
    if (P.allow && !P.allow.includes(p.kind)) return false;
    if (P.massMin && p.kind === 'assault' && (p.mass || 0) < P.massMin) return false;
    return true;
  },
  key(p) { return p ? [p.kind, p.o, p.f, p.flank, p.mass, p.from ? (p.from < 0 ? 'W' : 'E') : '', p.reserve ? 'R' : ''].filter((v) => v !== undefined && v !== '').join(':') : 'none'; },
  // The refinements of an assault: the same attack with one battalion more or fewer drawn in to
  // it, or with the battalions drawn in taken from the line to the west of the place only, or to
  // the east only (from). These are the changes of allocation that keep the order of battle: a
  // neighbour joins the attack or stays where it is, and nobody crosses anybody's front.
  // `held` is the concentration the army has already made at a place ({ o, n, from }): battalions
  // once drawn in stay with the attack, so a refinement that would thin it, or would only change
  // the side it was drawn from, could not be carried out and is not offered. A larger one draws
  // its further battalions from the side it names.
  variants(p, held = null) {
    if (!p || p.kind !== 'assault') return [];
    const h = held && held.o === p.o ? held : null, out = [];
    // (A plan that asks for less than has been drawn in already is, in effect, the concentration
    // as it stands, and is refined from there.)
    const under = h && (p.mass || 0) <= h.n, m = under ? h.n : p.mass || 0, f = under ? h.from || 0 : p.from || 0;
    const add = (mass, from) => {
      if (mass < 0 || mass > 3 || (mass === m && from === f)) return;
      if (h && (mass < h.n || (mass === h.n && (from || 0) !== (h.from || 0)))) return;
      const q = { kind: 'assault', o: p.o, mass };
      if (from && mass) q.from = from;
      if (p.reserve) q.reserve = true;
      out.push(q);
    };
    add(m - 1, m - 1 > 0 ? f : 0); add(m + 1, f);
    if (m > 0) for (const s of [-1, 1, 0]) add(m, s);
    return out;
  },
};

// What we believe of the opponent: how he answers a threat to one of his places, and whether he
// takes the bait of a feint. Counts of distinct episodes on a prior. Each new episode first
// draws the old counts a tenth of the way back to the prior, so that one episode does not label
// him for the rest of the battle (the counts do not fade with time alone, only as fresh
// episodes come in).
class Opponent {
  constructor() {
    this.prior = { hold: 1.4, reinforce: 1.4, counter: 0.6, assault: 0.6 }; this.c = { ...this.prior };
    this.bait0 = [1, 1]; this.bait = [1, 1];
  }
  observe(kind) {
    for (const k in this.c) this.c[k] = this.prior[k] + (this.c[k] - this.prior[k]) * 0.9;
    this.c[kind] = (this.c[kind] || 0) + 1;
  }
  observeBait(taken) {
    for (const i of [0, 1]) this.bait[i] = this.bait0[i] + (this.bait[i] - this.bait0[i]) * 0.9;
    this.bait[taken ? 0 : 1] += 1;
  }
  weight(kind) { const tot = Object.values(this.c).reduce((a, v) => a + v, 0); return (this.c[kind] || 0) / tot; }
  baitP() { return this.bait[0] / (this.bait[0] + this.bait[1]); }
}

// The search: each plan of ours against each likely reply over the horizon, with our follow-up
// chosen at the halfway point. A plan's score blends its expected value (replies weighted by the
// opponent model) and its worst case; a cautious general leans on the worst case.
const Commander = {
  // Long enough for the slowest course on offer, a march round a flank, to play out: a short
  // horizon would always prefer the quick blow.
  horizon: 240,
  // What the forecast expects at a moment: our men and his, units broken, the places, and for a
  // plan against a place, who holds it.
  mark(S, side, plan) {
    const men = [0, 0], broken = [0, 0];
    for (const u of S.units) { if (u.rout) broken[u.side]++; else men[u.side] += u.n; }
    const o = plan && plan.o !== undefined ? S.objs[plan.o] : null;
    return { t: S.t, men, broken, owners: S.objs.map((q) => q.owner), owner: o ? o.owner : null, turnedT: S.flags && S.flags.turnedT };
  },
  // One reply to one plan played out over the horizon, with our follow-up chosen at the halfway
  // point (follow-ups that would change nothing are skipped). The value, and the course expected
  // under the follow-up chosen.
  playout(S0, side, plan, r, calib, A = null) {
    const S = Forecast.clone(S0);
    S.flags = {};
    Plans.assign(S, side, plan);
    // The guns, the horse and the reserve as the coordination would have them (Coord), if it is
    // weighing an assignment.
    if (A) Coord.apply(S, side, plan, A);
    Plans.assign(S, 1 - side, r);
    const s0 = FC.follow === 'rule' ? Commander.attackState(S, side, plan) : null;
    Forecast.run(S, Commander.horizon / 2, calib);
    const mid = Commander.mark(S, side, plan);
    const attacking = S.units.some((u) => u.side === side && !u.rout && u.task && u.task.attack);
    const reserve = plan.o !== undefined && S.units.some((u) => u.side === side && u.guard && !u.rout && !(u.task && u.task.attack));
    let v = -1e9, end = null, fol = 'carry';
    const only = s0 ? Commander.followRule(S, side, plan, s0, attacking, reserve) : null;
    for (const f of ['carry', 'break', 'reserve']) {
      if ((f === 'break' && !attacking) || (f === 'reserve' && !reserve) || (only && f !== only)) continue;
      const S2 = Forecast.clone(S);
      Plans.follow(S2, side, plan, f);
      Forecast.run(S2, Commander.horizon / 2, calib);
      const w = Forecast.value(S2, side);
      if (w > v) { v = w; end = Commander.mark(S2, side, plan); fol = f; }
    }
    return { v, mid, end, fol };
  },
  // The attack on a plan's place as the General's rules look at it: the weight of those of ours
  // who are attacking it and their mean nerve, and his weight about the place (within 55 paces)
  // and its mean nerve.
  attackState(S, side, plan) {
    const o = plan.o !== undefined ? S.objs[plan.o] : null;
    if (!o) return null;
    const wt = (u) => u.n * (0.3 + 0.7 * Math.max(0, u.mor) / Math.max(1, u.maxMor0));
    let w = 0, m = 0, n = 0, e = 0, em = 0, en = 0;
    for (const u of S.units) {
      if (u.rout) continue;
      if (u.side === side) { if (u.cat === 'inf' && u.task && (u.task.attack || u.task.k === 'wait' || u.task.next)) { w += wt(u); m += u.mor * u.n; n += u.n; } }
      else if (u.cat !== 'cav' && dist2(u.x, u.z, o.x, o.z) < 55 * 55) { e += wt(u); em += u.mor; en++; }
    }
    return { w, mor: n ? m / n : 100, e, emor: en ? em / en : 100 };
  },
  // What the General would do halfway through, by his own rules (ai.js operation and
  // commitReserve). Break the attack off when the assault group is down to 55% of its weight or
  // its nerve is under 40 while he still has six tenths of his weight at the place (repulsed).
  // Send in the reserve when his men at the place are wavering (nerve under 55) or he is giving
  // way (his weight there under 35% of what it was). Otherwise carry on.
  // (The thresholds are the side's policy, the same entries the General's operation reads:
  // breakW, breakMor, breakHeld, resMor, exploitGive.)
  followRule(S, side, plan, s0, attacking, reserve) {
    const now = Commander.attackState(S, side, plan), P = Policy.of(S, side);
    if (!now || !s0) return 'carry';
    if (attacking && (now.w < s0.w * P.breakW || now.mor < P.breakMor) && now.e > s0.e * P.breakHeld) return 'break';
    // (The coordination may keep the reserve for a crisis of ours, or send it at the first sign
    // of the defence wavering: Coord, S.cRes.)
    const rm = S.cRes && S.cRes[side];
    if (rm === 'hold') return 'carry';
    const k = rm === 'early' ? 1 : 0;
    if (reserve && attacking && (now.emor < P.resMor + 10 * k || now.e < s0.e * (P.exploitGive + 0.15 * k))) return 'reserve';
    return 'carry';
  },
  // A plan's score from its replies: expected value under the opponent model blended with the
  // worst case, a cautious general leaning on the worst case. Carries the course expected under
  // the likeliest reply.
  score(plan, rows, caution) {
    const tw = rows.reduce((a, [r]) => a + r.w, 0) || 1;
    const E = rows.reduce((a, [r, o]) => a + o.v * r.w, 0) / tw, worst = Math.min(...rows.map(([, o]) => o.v));
    const likely = rows.reduce((a, x) => (x[0].w > a[0].w ? x : a));
    return { plan, score: (1 - caution) * E + caution * worst, E, worst, replies: rows.map(([r, o]) => [r.kind + (r.bait ? '(bait)' : ''), Math.round(o.v)]), expect: { reply: likely[0].kind, mid: likely[1].mid, end: likely[1].end } };
  },
  evaluate(S0, side, plan, opp, calib, caution) {
    const rows = Plans.replies(S0, 1 - side, plan, opp).map((r) => [r, Commander.playout(S0, side, plan, r, calib)]);
    return Commander.score(plan, rows, caution);
  },
  // The staff's work as a job done a few playouts at a time (work), so that a General can spread
  // a consultation over many turns; result ranks the plans once it is done. It goes in two
  // passes: every plan against his holding fast, then the best few (and the plan in hand, keep)
  // against all his replies. A plan that does badly even when he does nothing is not worth
  // weighing against everything he might do.
  // It goes in three passes. First every plan against two of his replies: his holding fast, and
  // the reply that would hurt it most (his counter-attack at the place, or for a plan that
  // attacks nothing his stroke at a place of ours). A plan that looks well only while he does
  // nothing is thus found out before it is preferred to a sounder one. Then the best few (and
  // the plan in hand, keep) against the rest of his replies. Then the refinements of the best
  // plan (Plans.variants), each against all his replies.
  job(S, side, opp, calib, caution, keep = null, best = 5, keepPlan = null) {
    const plans = Plans.candidates(S, side).filter((p) => Plans.allowed(S, side, p)), reps = new Map();
    // The plan in hand is weighed again even when it is a refinement adopted earlier and not one
    // of the standing courses, while its place is still to be taken.
    if (keepPlan && keepPlan.o !== undefined && S.objs[keepPlan.o] && S.objs[keepPlan.o].owner !== side && !plans.some((p) => Plans.key(p) === Plans.key(keepPlan))) plans.push({ ...keepPlan });
    for (const p of plans) reps.set(p, Plans.replies(S, 1 - side, p, opp));
    const tasks = [];
    for (const p of plans) {
      const r = reps.get(p), hard = r.find((q) => q.kind === 'counter') || r[r.length - 1];
      tasks.push([p, r[0]]);
      if (hard !== r[0]) tasks.push([p, hard]);
    }
    return { S, side, opp, calib, caution, plans, reps, tasks, i: 0, pass: 1, keep, best, rows: new Map() };
  },
  work(J, n = 1) {
    while (n-- > 0) {
      if (J.i >= J.tasks.length) {
        if (J.pass === 3) break;
        J.i = 0; J.tasks = [];
        if (J.pass === 1) {
          // The second pass: the plans worth weighing, by their score against the two replies
          // tried so far, against the rest of his replies.
          J.pass = 2;
          const v = (p) => Commander.score(p, J.rows.get(p), J.caution).score;
          const top = J.plans.slice().sort((a, b) => v(b) - v(a)).slice(0, J.best);
          const kp = J.keep && J.plans.find((p) => Plans.key(p) === J.keep);
          if (kp && !top.includes(kp)) top.push(kp);
          J.plans = top;
          for (const p of top) { const done = new Set(J.rows.get(p).map(([r]) => r)); for (const r of J.reps.get(p)) if (!done.has(r)) J.tasks.push([p, r]); }
        } else {
          // The third pass: the refinements of the best plan, each against all his replies.
          J.pass = 3;
          const have = new Set(J.plans.map((p) => Plans.key(p)));
          for (const q of Plans.variants(Commander.result(J)[0].plan, J.S.held && J.S.held[J.side])) {
            if (have.has(Plans.key(q)) || !Plans.allowed(J.S, J.side, q)) continue;
            q.refined = true;
            J.reps.set(q, Plans.replies(J.S, 1 - J.side, q, J.opp));
            J.plans.push(q);
            for (const r of J.reps.get(q)) J.tasks.push([q, r]);
          }
        }
        n++;
        continue;
      }
      const [p, r] = J.tasks[J.i++];
      if (!J.rows.has(p)) J.rows.set(p, []);
      J.rows.get(p).push([r, Commander.playout(J.S, J.side, p, r, J.calib)]);
      if (J.stats) J.stats.playouts++;
    }
    return J.pass === 3 && J.i >= J.tasks.length;
  },
  // (A refinement must beat the plan it refines clearly, by twelve points: the forecast is
  // jumpy near the breaking points of units, and a search that tries many small changes of
  // one plan would otherwise pick the luckiest reading, not the best allocation.)
  result(J) {
    const pen = Policy.of(J.S, J.side).refinePen;
    // (fscore keeps the staff's own score, before the General's memory of failures, a learned
    // evaluator or a specialist's leanings change score.)
    return J.plans.filter((p) => J.rows.has(p)).map((p) => { const s = Commander.score(p, J.rows.get(p), J.caution); if (p.refined) s.score -= pen; s.fscore = s.score; return s; }).sort((a, b) => b.score - a.score);
  },
  // Keeps the current plan unless the best new one beats it by the switching cost: every change of
  // plan costs marching, re-forming and lost preparation, so small gains are not worth it.
  adopt(current, ranked, cost = 25) {
    if (!ranked.length) return current;
    if (!current) return ranked[0];
    const now = ranked.find((r) => Plans.key(r.plan) === Plans.key(current.plan));
    if (now && ranked[0].score < now.score + cost) return now;
    return ranked[0];
  },
  // A bounded correction of one of the forecast's own estimates from an error: new = old +
  // rate * (observed ratio - 1), held within limits so one bad episode cannot wreck it.
  calibrate(calib, key, predicted, observed, rate = 0.3) {
    if (key === 'march') calib.march = clamp(calib.march * (1 + rate * (predicted / Math.max(1, observed) - 1)), 0.7, 1.3);
    if (key === 'assault') calib.assault = clamp(calib.assault + rate * 0.2 * (observed - predicted), -0.2, 0.2);
    // Our losses (loss) or his (kill) against the forecast's, as a multiplier on the fire each
    // side takes, moved a little way (in ratio) toward what was seen, and bounded.
    if (key === 'loss' || key === 'kill') calib[key] = clamp((calib[key] || 1) * Math.pow(clamp(observed / Math.max(0.01, predicted), 0.4, 2.5), rate), 0.4, 2.5);
    return calib;
  },
  // Ranks the plans open to `side`; the first is the choice.
  choose(S, side, opp, calib, caution, best = 99) {
    const J = Commander.job(S, side, opp, calib, caution, null, best);
    Commander.work(J, 1e9);
    return Commander.result(J);
  },
};

// The learned evaluator (dev/learn, stage 4). It predicts, for a plan the staff has weighed, the
// chance that the army wins the battle if it commits to that plan now, from a description of the
// battle and the plan (features) and from what the forecast made of the plan. It is a set of
// regression trees trained on counterfactual battles (dev/learn/cfgen.cjs: the same moment of a
// battle played on under each plan the staff weighed, on several seeds) and shipped as plain
// arrays in js/learned.js. Names of fields and seeds are deliberately not among the features.
// Where a battle lies outside what it was trained on (a feature beyond its training range, or
// its trees disagreeing more than they did on nine tenths of its training cases), the forecast's
// scores stand and the evaluator says so in the journal.
const Evaluator = {
  KINDS: ['hold', 'assault', 'turn', 'feint', 'counter'],
  NAMES: [
    // The battle.
    'tFrac', 'tLeftMin', 'strOwn', 'strEn', 'brkOwn', 'brkEn', 'placesOwn', 'placesEn', 'placesFree',
    'infOwn', 'infEn', 'cavOwn', 'cavEn', 'gunsOwn', 'gunsEn', 'morOwn', 'morEn', 'rho',
    'reserveOwn', 'reserveEn', 'calLoss', 'calKill', 'calMarch', 'calAssault',
    'oppReinforce', 'oppCounter', 'oppAssault', 'oppBait', 'failsAll', 'offensive', 'phase',
    // The plan.
    'kHold', 'kAssault', 'kTurn', 'kFeint', 'kCounter', 'mass', 'withReserve', 'from', 'refined', 'current',
    'tgtOwner', 'tgtWeak', 'tgtRatio', 'tgtDist', 'arriveMed', 'arriveSpread', 'enSupport', 'tgtCover',
    'tgtEnMor', 'tgtEnGuns', 'tgtOwnGuns', 'tgtFails',
    // What the forecast made of it.
    'fScore', 'fE', 'fWorst', 'fRepMean', 'fRepMin', 'fRepMax', 'fRepSd', 'fReplies',
    'xMenOwn', 'xMenEn', 'xBrokeOwn', 'xBrokeEn', 'xTgtMid', 'xTgtEnd', 'xPlacesEnd',
  ],
  // The description of the battle as the staff saw it when it sat (S, the forecast's picture),
  // from `side`'s point of view, with the General's own state of mind.
  state(g, S, side) {
    const own = side, en = 1 - side, st = Forecast.strength(S), at = S.breakAt || [0.3, 0.3];
    const pl = [0, 0, 0];
    for (const o of S.objs) pl[o.owner === own ? 0 : o.owner === en ? 1 : 2]++;
    const men = { inf: [0, 0], cav: [0, 0], guns: [0, 0] }, mor = [0, 0], morN = [0, 0], wt = [0, 0];
    let resEn = 0;
    for (const u of S.units) {
      if (u.rout) continue;
      const k = u.side === own ? 0 : 1;
      if (u.cat === 'art') men.guns[k] += u.guns || 0; else { men[u.cat][k] += u.n; mor[k] += u.mor * u.n; morN[k] += u.n; }
      wt[k] += u.n * (0.3 + 0.7 * Math.max(0, u.mor) / Math.max(1, u.maxMor0)) * (u.cat === 'art' ? 2 : u.cat === 'cav' ? 1.3 : 1);
      if (k === 1 && u.guard) resEn = 1;
    }
    const c = g.calib || {}, O = g.opp, fails = g.fails ? [...g.fails.values()].reduce((a, v) => a + v, 0) : 0;
    const phase = { prepare: 1, assault: 2, exploit: 3, repulsed: 4 }[g.op && g.op.phase] || 0;
    return [S.t / Math.max(1, S.limit), (S.limit - S.t) / 60, st[own], st[en], st[own] - at[own], st[en] - at[en], pl[0], pl[1], pl[2],
      men.inf[0] / 100, men.inf[1] / 100, men.cav[0] / 100, men.cav[1] / 100, men.guns[0], men.guns[1], morN[0] ? mor[0] / morN[0] : 0, morN[1] ? mor[1] / morN[1] : 0, wt[0] / Math.max(1, wt[1]),
      g.reserveUnit && g.reserveUnit() ? 1 : 0, resEn, c.loss || 1, c.kill || 1, c.march || 1, c.assault || 0,
      O ? O.weight('reinforce') : 0.35, O ? O.weight('counter') : 0.15, O ? O.weight('assault') : 0.15, O ? O.baitP() : 0.5, fails, g.posture === 'offensive' ? 1 : 0, phase];
  },
  // The plan and its place, and the forecast's reading of it (r: an entry of Commander.result).
  plan(g, S, side, r, was) {
    const p = r.plan, own = side, o = p.o !== undefined ? S.objs[p.o] : null;
    const kind = Evaluator.KINDS.map((k) => (p.kind === k ? 1 : 0));
    let tOwner = 0, weak = 0, ratio = 1, dist = 0, med = 0, spread = 0, sup = 0, cover = 1, emor = 0, eg = 0, og = 0, tf = 0;
    if (o) {
      tOwner = o.owner === own ? 1 : o.owner === 1 - own ? -1 : 0;
      weak = Plans.weakness(S, own, p.o) / 100;
      let w = [0, 0], cv = 0, cn = 0, em = 0;
      const ours = [];
      for (const u of S.units) {
        if (u.rout) continue;
        const d = fcHyp(u.x - o.x, u.z - o.z), k = u.side === own ? 0 : 1;
        if (d < 90) w[k] += u.n * (u.cat === 'art' ? 2 : u.cat === 'cav' ? 1.3 : 1);
        if (k === 1 && d < 55 && u.cat !== 'art') { cv += u.cover || 1; em += u.mor; cn++; }
        if (u.cat === 'art' && d < (u.range || 0)) (k === 0 ? og++ : eg++);
        if (k === 0 && u.cat === 'inf' && !u.skirm) ours.push(u);
      }
      ratio = w[0] / Math.max(10, w[1]);
      cover = cn ? cv / cn : 1; emor = cn ? em / cn : 0;
      if (ours.length) {
        dist = ours.reduce((a, u) => a + fcHyp(u.x - o.x, u.z - o.z), 0) / ours.length / 100;
        const ts = ours.map((u) => Travel.attack(fcHyp(u.x - o.x, u.z - o.z), u.sp, u.form === 'column')).sort((a, b) => a - b).slice(0, 4);
        med = ts[ts.length >> 1] / 60; spread = (ts[ts.length - 1] - ts[0]) / 60;
        const tc = ts[ts.length >> 1];
        for (const e of S.units) if (e.side !== own && !e.rout && e.cat === 'inf' && !e.skirm) { const d = fcHyp(e.x - o.x, e.z - o.z); if (d >= 55 && d < 160 && Travel.support(d, e.sp) <= tc + 60) sup++; }
      }
      const go = g.sim && g.sim.map.objectives[p.o];
      tf = go && g.fails ? g.fails.get(go) || 0 : 0;
    }
    const vs = (r.replies || []).map((x) => x[1]), n = vs.length || 1, mu = vs.reduce((a, v) => a + v, 0) / n;
    const sd = Math.sqrt(vs.reduce((a, v) => a + (v - mu) * (v - mu), 0) / n);
    const ex = (r.expect && r.expect.end) || null, mid = (r.expect && r.expect.mid) || null;
    const men0 = [0, 0], br0 = [0, 0];
    for (const u of S.units) { if (u.rout) br0[u.side]++; else men0[u.side] += u.n; }
    const pOwn = (m) => (m ? m.owners.filter((w) => w === own).length : 0);
    const tg = (m) => (m && o ? (m.owner === own ? 1 : m.owner === 1 - own ? -1 : 0) : 0);
    return [...kind, p.mass || 0, p.reserve ? 1 : 0, p.from || 0, p.refined ? 1 : 0, was && Plans.key(was.plan) === Plans.key(p) ? 1 : 0,
      tOwner, weak, ratio, dist, med, spread, sup, cover, emor, eg, og, tf,
      (r.fscore !== undefined ? r.fscore : r.score) / 1000, (r.E || 0) / 1000, (r.worst || 0) / 1000, mu / 1000, Math.min(...vs, 0) / 1000, Math.max(...vs, 0) / 1000, sd / 1000, vs.length,
      ex ? (ex.men[own] - men0[own]) / Math.max(1, men0[own]) : 0, ex ? (ex.men[1 - own] - men0[1 - own]) / Math.max(1, men0[1 - own]) : 0,
      ex ? ex.broken[own] - br0[own] : 0, ex ? ex.broken[1 - own] - br0[1 - own] : 0, tg(mid), tg(ex), ex ? pOwn(ex) - pOwn({ owners: S.objs.map((q) => q.owner) }) : 0];
  },
  features(g, S, side, r, was) { return Evaluator.state(g, S, side).concat(Evaluator.plan(g, S, side, r, was)); },
  // One tree: arrays of the split feature (-1 at a leaf), threshold, left and right child, and the
  // value at the node. A feature is compared as the trainer saw it (a 32-bit float), so that the
  // game predicts exactly what the trainer predicted.
  tree(T, x) {
    let k = 0;
    while (T.f[k] >= 0) k = Math.fround(x[T.f[k]]) <= T.t[k] ? T.l[k] : T.r[k];
    return T.v[k];
  },
  // The model's prediction for one feature vector, with the spread of its trees and whether it
  // has support there.
  predict(M, x) {
    const vs = M.trees.map((T) => Evaluator.tree(T, x));
    const mean = M.kind === 'gbm' ? M.base + M.lr * vs.reduce((a, v) => a + v, 0) : vs.reduce((a, v) => a + v, 0) / vs.length;
    let sd = 0;
    if (M.kind !== 'gbm') sd = Math.sqrt(vs.reduce((a, v) => a + (v - mean) * (v - mean), 0) / vs.length);
    // Support: no more than maxOut features beyond their training range by more than rangeSlack
    // of it (the model's own settings, written by the trainer), and the trees agreeing.
    const out = [], slack = M.rangeSlack === undefined ? 0 : M.rangeSlack, maxOut = M.maxOut || 0;
    for (let i = 0; i < x.length; i++) { const w = (M.hi[i] - M.lo[i]) * slack + 1e-9; if (!(x[i] >= M.lo[i] - w && x[i] <= M.hi[i] + w)) out.push(Evaluator.NAMES[i]); }
    const sdOk = M.kind === 'gbm' || sd <= M.sdMax, rangeOk = out.length <= maxOut;
    return { mean: clamp(mean, 0, 1), sd, out: out.length, ok: rangeOk && sdOk, why: !rangeOk ? 'outside training range: ' + out.slice(0, 3).join(', ') : sdOk ? '' : 'trees disagree (' + sd.toFixed(3) + ')' };
  },
  // Re-scores the staff's ranked plans: by the learned chance of victory alone ('learned', in
  // points of the forecast's own scale, a sure win 1000 and a sure defeat -1000) or blended with
  // the forecast's score ('blend'). All or nothing: if any plan open lacks support, the forecast's
  // scores stand for all of them, so that the plans are never ranked on two scales at once.
  rescore(g, ranked, P) {
    const M = typeof LEARNED !== 'undefined' && LEARNED && LEARNED.model;
    if (!M || !g.job || !ranked.length) return;
    if (M.names.join(',') !== Evaluator.NAMES.join(',')) { g.note(null, 'evaluator', 'model features do not match the game: not used'); return; }
    const preds = ranked.map((r) => Evaluator.predict(M, Evaluator.features(g, g.job.S, g.side, r, g.cplan)));
    const bad = preds.find((q) => !q.ok);
    g.stats.evalUsed = (g.stats.evalUsed || 0) + (bad ? 0 : 1);
    g.stats.evalFallback = (g.stats.evalFallback || 0) + (bad ? 1 : 0);
    if (bad) { g.note(null, 'evaluator', 'forecast kept: ' + bad.why); return; }
    ranked.forEach((r, i) => {
      const pts = 2000 * (preds[i].mean - 0.5);
      r.learned = preds[i].mean;
      r.score = P.evaluator === 'learned' ? pts : (1 - P.evalBlend) * r.score + P.evalBlend * pts;
    });
    ranked.sort((a, b) => b.score - a.score);
  },
};

// Coordination (stage 5). The plan gives the main effort; the line's battalions take their
// tasks from the order of battle. The rest of the army is given macro-actions of its own: the
// guns as one group prepare a place (the main effort, or another), each regiment of horse has a
// script (auto: as the General places it; strike: beside the main effort; shadow: watching his
// horse; hold: kept in hand, charging only horse that comes at it), and the reserve a release
// rule (auto: the General's rules; hold: only for a crisis at a place of ours; early: at the
// first sign of the defence wavering). An assignment is { guns, horse: { id: script }, reserve }.
// Every unit belongs to exactly one owner: the order of battle (the line), the guns, one
// regiment, or the reserve.
//
// The search is portfolio greedy (Churchill and Buro, 2013): from the assignment in force, try
// each other script for one group at a time and keep a change that the forecast says is better
// by a margin, group after group, within a budget of playouts. Each assignment is weighed
// against the same replies the staff expects (the likeliest and the hardest), not against a reply
// chosen after seeing ours, and over an ensemble of the forecast's calibrations (as it stands, our
// losses a quarter higher and his a fifth lower, and marches slower), so that it does not choose
// an assignment that only one reading of the forecast favours.
const Coord = {
  HORSE: ['auto', 'strike', 'shadow', 'hold'],
  RESERVE: ['auto', 'hold', 'early'],
  margin: 8,
  groups(S, side) {
    const mine = S.units.filter((u) => u.side === side && !u.rout);
    return { guns: mine.filter((u) => u.cat === 'art').map((u) => u.id), horse: mine.filter((u) => u.cat === 'cav').map((u) => u.id), reserve: (mine.find((u) => u.guard && u.cat === 'inf') || {}).id };
  },
  base(S, side) {
    const g = Coord.groups(S, side), horse = {};
    for (const id of g.horse) horse[id] = 'auto';
    return { guns: -1, horse, reserve: 'auto' };
  },
  key(A) { return A ? `g${A.guns}|` + Object.keys(A.horse).sort().map((k) => k + A.horse[k][0]).join(',') + '|' + A.reserve : 'none'; },
  // Whether an assignment can be carried out: every script known, every place there, every
  // regiment one of ours and none twice, and the line left to the order of battle.
  legal(S, side, plan, A) {
    const g = Coord.groups(S, side);
    if (!(A.guns === -1 || (A.guns >= 0 && A.guns < S.objs.length))) return false;
    if (!Coord.RESERVE.includes(A.reserve)) return false;
    if (A.reserve === 'early' && !['assault', 'turn', 'feint'].includes(plan.kind)) return false;
    const ids = Object.keys(A.horse).map(Number);
    if (new Set(ids).size !== ids.length || ids.some((id) => !g.horse.includes(id))) return false;
    if (Object.values(A.horse).some((s) => !Coord.HORSE.includes(s))) return false;
    if (A.horse && Object.values(A.horse).includes('strike') && plan.o === undefined) return false;
    const owners = new Map();
    for (const id of g.guns) owners.set(id, 'guns');
    for (const id of ids) { if (owners.has(id)) return false; owners.set(id, 'horse'); }
    if (g.reserve !== undefined && owners.has(g.reserve)) return false;
    return true;
  },
  // Every assignment that differs from A in one group's script.
  alternatives(S, side, plan, A) {
    const out = [];
    for (let j = -1; j < S.objs.length; j++) if (j !== A.guns) out.push({ group: 'guns', A: { ...A, guns: j } });
    for (const id of Object.keys(A.horse)) for (const s of Coord.HORSE) if (s !== A.horse[id]) out.push({ group: 'horse' + id, A: { ...A, horse: { ...A.horse, [id]: s } } });
    for (const r of Coord.RESERVE) if (r !== A.reserve) out.push({ group: 'reserve', A: { ...A, reserve: r } });
    const P = Policy.of(S, side), only = P.coordGroups;
    return out.filter((x) => Coord.legal(S, side, plan, x.A) && (!only || only.some((g) => x.group.startsWith(g))));
  },
  // The assignment in the forecast, after Plans.assign has given the plan's tasks.
  apply(S, side, plan, A) {
    const my = S.units.filter((u) => u.side === side && !u.rout), ah = Plans.ahead(side);
    const o = plan.o !== undefined ? S.objs[plan.o] : null;
    if (A.guns >= 0 && S.objs[A.guns]) {
      const q = S.objs[A.guns];
      for (const u of my) if (u.cat === 'art') u.task = { k: 'hold' };
      Plans.guns(my, q.x, q.z);
    }
    for (const u of my) {
      if (u.cat !== 'cav') continue;
      const s = A.horse[u.id] || 'auto';
      u.keep = s === 'hold';
      if (s === 'strike' && o) {
        // Off the flank of the main effort nearer to it, a little on our side of the place.
        const f = u.x < o.x ? -1 : 1;
        u.task = { k: 'go', x: clamp(o.x + f * 40, 10, S.W - 10), z: o.z - ah * 25 };
      } else if (s === 'shadow') {
        const e = S.units.filter((v) => v.side !== side && v.cat === 'cav' && !v.rout).sort((a, b) => dist2(a.x, a.z, u.x, u.z) - dist2(b.x, b.z, u.x, u.z))[0];
        if (e) { const d = fcHyp(e.x - u.x, e.z - u.z) || 1, k = Math.max(0, d - 60) / d; u.task = { k: 'go', x: u.x + (e.x - u.x) * k, z: u.z + (e.z - u.z) * k }; }
      }
    }
    if (!S.cRes) S.cRes = [null, null]; else S.cRes = S.cRes.slice();
    S.cRes[side] = A.reserve === 'auto' ? null : A.reserve;
  },
  // A search as a job worked a playout at a time between orders, like the staff's.
  job(S, side, plan, opp, calib, caution, A0, budget) {
    const reps = Plans.replies(S, 1 - side, plan, opp);
    const hard = reps.find((q) => q.kind === 'counter') || reps[reps.length - 1];
    const likely = reps.reduce((a, r) => (r.w > a.w ? r : a));
    const use = [...new Set([likely, hard])];
    const ens = [calib, { ...calib, loss: (calib.loss || 1) * 1.25, kill: (calib.kill || 1) * 0.8 }, { ...calib, march: (calib.march || 1) * 0.85 }];
    const J = { S, side, plan, opp, caution, reps: use, ens, best: A0, bestV: null, queue: [{ group: 'start', A: A0 }], pending: null, groups: null, gi: 0, cand: [], budget, used: 0, log: [] };
    return J;
  },
  value(J, A) {
    const rows = [];
    for (const r of J.reps) {
      let v = 0;
      for (const c of J.ens) v += Commander.playout(J.S, J.side, J.plan, r, c, A).v;
      rows.push([r, { v: v / J.ens.length }]);
      J.used += J.ens.length;
    }
    return Commander.score(J.plan, rows, J.caution).score;
  },
  // One assignment weighed per call (a few playouts). Returns true when the search is over.
  work(J) {
    if (J.done) return true;
    if (J.bestV === null) { J.bestV = Coord.value(J, J.best); J.v0 = J.bestV; return false; }
    if (!J.cand.length) {
      // The next group's alternatives, about the best assignment found so far.
      const alts = Coord.alternatives(J.S, J.side, J.plan, J.best);
      J.groups = J.groups || [...new Set(alts.map((a) => a.group))];
      if (J.gi >= J.groups.length || J.used >= J.budget) { J.done = true; return true; }
      const g = J.groups[J.gi++];
      J.cand = alts.filter((a) => a.group === g).map((a) => ({ ...a, v: null }));
      J.gbest = null;
      return false;
    }
    const c = J.cand.find((x) => x.v === null);
    if (c && J.used < J.budget) { c.v = Coord.value(J, c.A); J.log.push([c.group, Coord.key(c.A), Math.round(c.v)]); return false; }
    // The group's best change is kept only if it beats what is held by the margin.
    const done = J.cand.filter((x) => x.v !== null).sort((a, b) => b.v - a.v);
    if (done.length && done[0].v > J.bestV + Coord.margin) { J.best = done[0].A; J.bestV = done[0].v; }
    J.cand = [];
    return false;
  },
};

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
const AI = { counter: true, horse: true, tidyOrders: false };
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
  // Fighting weight of a unit: men, scaled by nerve. A battery counts for its guns, not its crews.
  weight(u) {
    if (u.routing || u.gone) return 0;
    return u.alive * (0.3 + (0.7 * u.morale) / u.T.morale) * (u.cat === 'cav' ? 1.3 : u.cat === 'art' ? 2 : 1);
  }
  q(o) { return this.obj.find((x) => x.o === o); }
  // Sends the reserve on a task: to go in with the attack on o, or to hold o. From then on the
  // order of battle gives it a place for that task (frame), and it is no longer in reserve.
  commit(r, role, o, text) {
    r.ai.committed = true; r.ai.role = role; r.goal = o;
    r.ai.sent = { role, o, until: this.sim.time + 90 };
    // An order to the reserve is a decision: its new place is taken at once, not after the
    // pause that keeps a place from changing on a passing estimate.
    r.ai.slotC = null; r.ai.slotP = null;
    if (text) this.say(text);
  }
  // The task the reserve was sent on, while it stands: an attack on a place that is still the
  // main effort, or the holding of a place of ours for as long as it is threatened and a minute
  // more. After that it is an ordinary battalion of the line.
  sentOn(u) {
    const s = u.ai && u.ai.sent;
    if (!s) return null;
    let ok;
    if (s.role === 'assault') ok = this.posture !== 'defensive' && !!this.op && this.op.o === s.o;
    else {
      const q = this.q(s.o);
      if (q && q.threat > 0) s.until = this.sim.time + 60;
      ok = s.o.owner === this.side && this.sim.time < s.until;
    }
    if (!ok) u.ai.sent = null;
    return ok ? s : null;
  }
  // The battalion kept back as the army's reserve, while it is still uncommitted.
  reserveUnit() {
    if (this.resU === undefined) this.resU = this.mine.find((u) => this.formed(u) && (u.type === 'guard' || /Guard/.test(u.kind))) || null;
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
    for (const e of this.foes) {
      if (e.routing || e.gone) continue;
      let range, f;
      if (e.cat === 'art') { if (e.form !== 'deployed') continue; range = e.T.range; f = e.guns.length * (e.T.power || 1) * 2; }
      else if (e.cat === 'inf') { range = e.T.range; f = e.alive * (e.T.acc || 0.12) * (e.form === 'skirmish' ? 0.6 : 1) * 0.35; }
      else { if (e.winded > 0) continue; range = 55; f = this.weight(e) * 0.05; }
      const i0 = clamp(((e.x - range) / RC) | 0, 0, cw - 1), i1 = clamp(((e.x + range) / RC) | 0, 0, cw - 1);
      const j0 = clamp(((e.z - range) / RC) | 0, 0, ch - 1), j1 = clamp(((e.z + range) / RC) | 0, 0, ch - 1);
      const key = R.cell(e.x, e.z) * 4 + (e.garrison ? 1 : 0);
      let vis = cache.get(e.id);
      if (!vis || vis.key !== key) { vis = { key, v: new Int8Array(cw * ch) }; cache.set(e.id, vis); }
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = i * RC + RC / 2, z = j * RC + RC / 2, dd = Math.hypot(x - e.x, z - e.z);
        if (dd > range) continue;
        const id = j * cw + i;
        if (e.cat !== 'cav' && dd > 8) {
          if (!vis.v[id]) vis.v[id] = sim.los(e, { x, z }) ? 1 : -1;
          if (vis.v[id] < 0) continue;
        }
        // Musketry falls away fast with range. A battery fires at its own rate wherever its
        // target stands in range, so against guns only time in their view, dead ground and
        // canister range count, not passing a little further off.
        let v = f * (1 - (e.cat === 'art' ? 0.2 : 0.6) * (dd / range));
        if (e.cat === 'inf' && e.form !== 'square' && Math.abs(angDiff(e.dir, Math.atan2(x - e.x, z - e.z))) > 1.2) v *= 0.35;
        if (e.cat === 'art' && e.T.canister && dd < e.T.canister) v *= 2.5;
        if (map.g[map.idx(x, z)] === G.WOOD) v *= 0.6;
        d[j * cw + i] += v;
      }
    }
    // Our own guns' ground: a march goes round a battery in action, not through it, and nobody
    // is posted among the guns.
    const own = new Set();
    for (const b of this.mine) {
      if (b.cat !== 'art' || b.form !== 'deployed' || b.routing || b.gone) continue;
      const c = Math.cos(b.dir), s = Math.sin(b.dir), hw = b.halfW + 3;
      for (let a = -hw; a <= hw; a += 2) for (let k = -9; k <= 6; k += 2) {
        const x = b.x + a * c + k * s, z = b.z - a * s + k * c;
        if (x >= 0 && z >= 0 && x < map.W && z < map.H) own.add(R.cell(x, z));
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
    if (this.danger && d > 8 && (!(u.form === 'line' && u.cat === 'inf' && d < 30) || this.gunsOnWay(u, tx, tz))) {
      // Guns and horse go through the intervals of the line, not through the battalions: for
      // their road, the ground our formed foot stands on (and is marching to) is marked costly.
      const un = u.cat === 'inf' ? null : this.stampFoot(u);
      const r = sim.router.route(u.cat, u.x, u.z, tx, tz, this.danger, care);
      if (un) for (const id of un) this.danger[id] -= 10;
      if (r && r.length) { pts = r; pts[pts.length - 1] = [tx, tz]; }
    }
    if (!pts) pts = [[tx, tz]];
    // Horse on a long, winding way rides in column and forms line again when it gets there: a
    // line of horse that wheels at every bend gets nowhere.
    if (u.cat === 'cav' && u.form === 'line' && pts.length > 2 && d > 40) sim.orderForm(u, 'column');
    sim.orderMove(u, pts, opt);
    u.ai.route = pts;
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
    for (const u of this.mine) if (u.cat === 'art') u.ai.resite = true;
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
    let best = null, bv = 1e9;
    for (const e of this.foes) {
      if (e.routing || e.cat === 'cav' || dist2(e.x, e.z, o.x, o.z) > 60 * 60) continue;
      const v = e.morale + (e.form === 'skirmish' ? 40 : 0) + Math.hypot(e.x - o.x, e.z - o.z) * 0.3;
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
      mark('odds', U.ours >= U.theirs * need || shaken, op.prepT + P.oddsEase, U.ours >= U.theirs ? 'met' : 'failed');
      // Short of the odds, the reserve is brought up once if it can reach the eased odds floor,
      // and otherwise left in hand for the attack to be put off.
      if (R.odds === 'pending' && age > op.prepT + 30 && !op.reserveCalled) {
        const r = this.reserveUnit();
        const floor = op.plan ? P.oddsNew - P.oddsDrop : 1.1;
        if (r && (!AI.tidyOrders || U.ours + this.weight(r) >= U.theirs * floor)) {
          op.reserveCalled = true;
          this.commit(r, 'assault', op.o, `${r.name} brought up for the attack on ${op.o.name}`);
          this.note(op, 'odds', `reserve brought up, usable ${U.ours.toFixed(0)} against ${U.theirs.toFixed(0)}`);
          return true;
        }
      }
      if (R.odds === 'failed') {
        this.cost.set(op.o, (this.cost.get(op.o) || 0) + 25);
        this.failed(op.o);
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
      const settled = stagedOk && R.guns !== 'pending' && turnOk && R.odds === 'met' && U.ours >= U.theirs * need;
      const early = shaken && U.ours >= U.theirs * 0.8 && ready >= 0.5 && !(B && B.state === 'assemble' && now < B.deadline);
      // A preparation that has run on long past its time without the attack going in is stalled.
      if (!settled && !early && age > op.prepT + P.stallAfter && !(B && B.state === 'assemble')) {
        this.cost.set(op.o, (this.cost.get(op.o) || 0) + 20);
        this.failed(op.o);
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
      if (settled || early || (q.theirs < q.ours * 0.45 && ready >= 0.5)) {
        op.phase = 'assault'; op.t1 = now; op.w0 = grp.w; op.e0 = Math.max(q.theirs, 1);
        this.say(op.e0 < 25 ? `advances on ${op.o.name}` : `columns forward against ${op.o.name}`);
        this.note(op, 'assault', `${settled ? 'requirements met' : early ? 'defence shaken' : 'place nearly empty'}: usable ${U.ours.toFixed(0)} against ${U.theirs.toFixed(0)}, arrival spread ${Math.round(U.spread)} s`);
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
    const crisis = this.obj.filter((q) => q.o.owner === this.side && q.theirs > 25 && (q.theirs > q.ours * 1.1 + 10 || (q.o === ctr && q.theirs > q.ours * 0.6)))
      .sort((a, b) => (b.theirs - b.ours) - (a.theirs - a.ours))[0];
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
      for (const b of this.mine) {
        if (b.cat !== 'art' || b.routing || !free.size) continue;
        // A battalion just cleared from escort duty does not count as already covering the guns
        // until it has been kept on as an escort again.
        if (this.mine.some((o) => this.formed(o) && !(AI.tidyOrders && was.get(o) === 'escort' && o.ai.role !== 'escort') && dist2(o.x, o.z, b.x, b.z) < 30 * 30)) continue;
        const c = ehorse.reduce((a, e) => (dist2(e.x, e.z, b.x, b.z) < dist2(a.x, a.z, b.x, b.z) ? e : a));
        if (dist2(c.x, c.z, b.x, b.z) > 130 * 130) continue;
        let u = null, bv = 1e9;
        for (const q of free) {
          if (q.ai.role === 'assault') continue;
          const v = Math.hypot(q.x - b.x, q.z - b.z) + (first.has(q) ? 40 : 0) - (was.get(q) === 'escort' ? 25 : 0);
          if (v < bv) { bv = v; u = q; }
        }
        if (!u || dist2(u.x, u.z, b.x, b.z) > 80 * 80) continue;
        const l = Math.hypot(c.x - b.x, c.z - b.z) || 1;
        const px = b.x + ((c.x - b.x) / l) * 10, pz = b.z + ((c.z - b.z) / l) * 10;
        detach(u, 'escort', { x: px, z: pz, dir: Math.atan2(c.x - px, c.z - pz), e: c });
      }
    }
    // Cavalry: the regiment nearest the fighting that matters strikes beside it, the other
    // watches the enemy horse.
    const fo = this.focusPoint();
    const cav = this.mine.filter((u) => u.cat === 'cav' && !u.routing);
    const ecav = this.foes.some((e) => e.cat === 'cav' && !e.routing);
    if (fo) cav.sort((a, b) => (dist2(a.x, a.z, fo.x, fo.z) - (a.ai.role === 'strike' ? 900 : 0)) - (dist2(b.x, b.z, fo.x, fo.z) - (b.ai.role === 'strike' ? 900 : 0)));
    cav.forEach((u, i) => { u.ai.role = i > 0 && ecav && !this.pol.cavStrike ? 'counter' : 'strike'; });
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
      for (const u of this.mine) if (u.cat === 'art' && u.ai) u.ai.resite = true;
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
  failed(o, finding = false) {
    if (!o) return;
    const now = this.sim.time, at = this.failAt || (this.failAt = new Map());
    if (finding && at.has(o) && now - at.get(o) < Commander.horizon) return;
    at.set(o, now);
    this.fails.set(o, (this.fails.get(o) || 0) + 1);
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
    if (this.eventPend && this.cplan && !this.job && sim.time > (this.sitT || 0) + 20) {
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
    // Off course, a change is cheaper: the plan in hand has already failed its own forecast.
    let pick = Commander.adopt(was, ranked, was && was.off ? P.switchOff : P.switchCost + P.switchScale * Math.abs(was ? was.score : 0));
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
    if (was && !same && !was.off && !forced) {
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
      if ((going && !feeds) || !confirmed) {
        const now = ranked.find((r) => Plans.key(r.plan) === Plans.key(was.plan));
        if (now) was.score = now.score;
        this.note(null, 'plan', `kept ${Plans.key(was.plan)} (${going && !feeds ? 'attack going in' : 'challenger ' + key + ' not yet confirmed'})`);
        return;
      }
    }
    this.challenger = null;
    // The coordination looks again at the guns, the horse and the reserve at each sitting.
    const cau = this.lastCaution;
    // Kept: its expectations stand until its horizon has passed, then are renewed.
    if (same && sim.time - was.t0 < Commander.horizon) { was.score = pick.score; this.startCoord(cau); return; }
    this.cplan = { plan: pick.plan, score: pick.score, expect: pick.expect, t0: sim.time, men0: this.menNow(), seen: {} };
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
  infantry(u) {
    const sim = this.sim;
    const cav = this.nearest(u, (e) => e.cat === 'cav' && !e.routing);
    // Skirmishers with horse riding at them run in to the nearest formed battalion close by
    // rather than try to form a square of two dozen men, which horse rides down while it forms.
    if (cav && cav.d < 60 && u.T.form === 'skirmish' && u.form !== 'square' && !u.melee && !u.garrison) {
      let best = null, bd = 45 * 45;
      for (const o of this.mine) if (o !== u && this.formed(o) && o.T.form !== 'skirmish') { const d = dist2(o.x, o.z, u.x, u.z); if (d < bd) { bd = d; best = o; } }
      if (best) {
        const bx = best.x - Math.sin(best.dir) * 10, bz = best.z - Math.cos(best.dir) * 10;
        if (u.path ? Math.hypot(u.path[u.path.length - 1][0] - bx, u.path[u.path.length - 1][1] - bz) > 6 : this.worth(u, bx, bz)) sim.orderMove(u, [[bx, bz]], { run: true });
        return;
      }
    }
    // A square takes time to form (Sim.squareTime: longest from line), so it is ordered while the
    // horse is still as far off as it can ride in that time and a little more. Left until the
    // horse is close, it is not formed when they arrive.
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
    if (u.melee || u.garrison || u.order === 'garrison') return;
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
    const shakenAt = press ? 46 + 10 * this.bold : 42;
    const shaken = near.e.morale < shakenAt || (near.e.alive < u.alive * 0.5 && near.e.morale < u.morale - 15);
    // (While the army is still drawing up, a screen of skirmishers is not chased with the bayonet
    // out of the line. Forbidding it altogether was tried and cost battles: shaken skirmishers
    // close under a battalion's muskets are driven in at the point of the bayonet. MODELS.md.)
    if (u.morale > (press ? 50 : 56) && near.d < (press ? 30 : 26) && shaken && near.e.cat !== 'cav' && !near.e.garrison && u.order !== 'charge' && (press || near.e.form !== 'skirmish' || !this.deploying)) {
      sim.orderCharge(u, near.e);
      return;
    }
    // A column pressing an attack is meant for the bayonet: it goes in at close range if it is
    // the steadier of the two.
    if (press && u.form === 'column' && near.d < 24 && u.morale > 55 && u.morale > near.e.morale + 4 && near.e.cat === 'inf' && !near.e.garrison && u.order !== 'charge') {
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
    // Storm a held house only as part of an attack, with numbers and nerve to spare.
    const house = this.nearest(u, (e) => e.garrison && !e.routing);
    if (house && house.d < 40 && u.morale > 56 && u.alive > house.e.alive * 1.35 && u.order !== 'charge' && this.posture === 'offensive' && (press || sim.time > this.opening)) {
      sim.orderCharge(u, house.e);
      return;
    }
    if (u.order === 'charge') return;
    // Stand to receive: formed foot coming on at this battalion (charging it, or marching at it
    // and closing) within reach of its muskets is met at the halt, facing it, with fire. A
    // battalion on the march toward its place, or re-forming, is caught without a shot otherwise.
    // While the army is still deploying, an enemy coming on is met where the battalion stands,
    // further out: marching on to a place on the map while his columns run at it is pointless.
    if (!press && near.e.cat === 'inf' && near.e.form !== 'skirmish' && near.d < u.T.range * (this.deploying ? 2.5 : 1.4) && this.coming(near.e, u)) {
      if (u.path) sim.orderHalt(u);
      if (u.form === 'column' && u.formT <= 0 && near.d > u.T.range * 0.9) sim.orderForm(u, 'line');
      this.face(u, near.e);
      return;
    }
    if (this.garrison(u, near)) return;
    // A beaten assault falls back out of musket range to re-form.
    if ((role === 'assault' || role === 'turn') && op && op.phase === 'repulsed' && this.standoff(u, near, 1.6)) return;
    // A column pressing the attack does not stop to fire until it is close.
    if (near.d < u.T.range * 0.72 && !(press && u.form === 'column' && near.d > u.T.range * 0.4)) {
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
    let ally = null, bd = 60 * 60;
    for (const o of this.mine) {
      // A formed neighbour, that is: a line battalion does not leave its place to rescue a
      // skirmish screen, whose business is to run in.
      if (o === u || o.cat !== 'inf' || o.routing || o.gone || o.T.form === 'skirmish') continue;
      const hard = o.melee || this.foes.some((e) => e.order === 'charge' && e.tgt === o);
      const d = dist2(o.x, o.z, u.x, u.z);
      if (hard && d < bd) { bd = d; ally = o; }
    }
    if (!ally) { ai.support = null; return false; }
    let e = null, ed = 1e12;
    for (const f of this.foes) { if (f.routing) continue; const d = dist2(f.x, f.z, ally.x, ally.z); if (d < ed) { ed = d; e = f; } }
    if (!e) return false;
    if (u.path && ai.support === e) return true;
    // A point off the enemy's flank, on our side of him, at musket range.
    const ax = e.x - ally.x, az = e.z - ally.z, l = Math.hypot(ax, az) || 1;
    const px = -az / l, pz = ax / l, sg = (u.x - e.x) * px + (u.z - e.z) * pz >= 0 ? 1 : -1;
    const r = u.T.range * 0.6, x = e.x + px * sg * r - (ax / l) * 6, z = e.z + pz * sg * r - (az / l) * 6;
    if (sim.map.solid(x, z)) return false;
    // And not far from its own place in the line: the neighbour is helped from close by.
    if (ai.slot && Math.hypot(x - ai.slot.x, z - ai.slot.z) > 34) return false;
    ai.support = e;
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
    const worn = u.morale < 34 || (u.alive < u.n0 * 0.4 && u.morale < 55);
    if (!ai.rest && worn && !u.melee && near.d < u.T.range * 1.4) {
      ai.rest = true; this.planT = 0;
      this.say(`${u.name} fall back to re-form`);
    }
    if (!ai.rest) return false;
    if (u.morale > Math.min(60, u.maxMorale * 0.85) && !worn) { ai.rest = false; this.planT = 0; return false; }
    if (!u.path && near.d < u.T.range * 1.5) {
      const back = this.front * -1, d = u.T.range * 1.7 - near.d + 6;
      const x = u.x + ((u.x - near.e.x) / near.d) * d * 0.5, z = clamp(u.z + back * d, 8, sim.map.H - 8);
      this.march(u, x, z, { face: Math.atan2(near.e.x - x, near.e.z - z) }, 1.6);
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
      const cand = (this.line2 || []).filter((u) => !u.gone && !u.routing && !u.melee && u.cat === 'inf' && u.morale > 50 && u.type !== 'guard' && !/Guard/.test(u.kind));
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
    const fresh = (u) => this.weight(u);
    while (L1.length < n1 && L2.length) { const b = L2.reduce((a, u) => (fresh(u) > fresh(a) ? u : a)); L2 = L2.filter((u) => u !== b); byX(L1, b); }
    while (L1.length > n1) { const w = L1.reduce((a, u) => (fresh(u) < fresh(a) ? u : a)); L1 = L1.filter((u) => u !== w); byX(L2, w); }
    if (L2.length && sim.time > (this.reliefT || 0)) {
      // The Guard is not spent relieving a tired line battalion.
      const w = L1.reduce((a, u) => (u.morale < a.morale ? u : a)), b = L2.filter((u) => inA.has(u) && u.type !== 'guard' && !/Guard/.test(u.kind)).reduce((a, u) => (!a || u.morale > a.morale ? u : a), null);
      if (b && w.morale < 45 && b.morale > w.morale + 22 && !w.melee) {
        L1 = L1.map((u) => (u === w ? b : u)); L2 = L2.filter((u) => u !== b); byX(L2, w);
        this.reliefT = sim.time + 40;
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
      if (k === 'assault' && doc.attack === 'column') form = doc.mixed && nAs >= 3 && ai > 0 && ai < nAs - 1 ? 'line' : 'column';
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
  planTurn(op, only = null) {
    const sim = this.sim, map = sim.map;
    const dO = this.depth(op.o.x, op.o.z);
    // The enemy's front about the main effort: his formed foot and his guns.
    const front = this.foes.filter((e) => !e.routing && e.cat !== 'cav' && e.form !== 'skirmish' && Math.abs(this.depth(e.x, e.z) - dO) < 70);
    if (front.length < 2) return null;
    // Two steady battalions of the second line, and never the Guard.
    const cand = (this.line2 || []).filter((u) => !u.gone && !u.routing && !u.melee && u.cat === 'inf' && u.morale > 50 && u.type !== 'guard' && !/Guard/.test(u.kind));
    if (cand.length < 2) return null;
    const ahead = this.front > 0 ? 0 : Math.PI;
    let best = null;
    for (const s of only ? [only] : [-1, 1]) {
      const end = front.reduce((a, e) => ((e.x - a.x) * s > 0 ? e : a));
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
        if (this.foes.some((e) => !e.routing && e.form !== 'skirmish' && e.cat === 'inf' && dist2(e.x, e.z, q[0], q[1]) < 40 * 40)) exposed += l;
      }
      const eta = len / 2.1 + 15;
      if (eta > 110 || exposed > len * 0.2) continue;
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
    let theirs = 0;
    const objs = this.sim.map.objectives;
    for (const e of this.foes) {
      if (e.routing || e.cat === 'cav') continue;
      const d = Math.hypot(o.x - e.x, o.z - e.z);
      if (d < 55) { theirs += this.weight(e); continue; }
      const k = d > 160 ? 0 : Travel.weigh(Travel.support(d, e.T.speed), tc);
      if (!k) continue;
      const pinned = this.mine.some((u) => this.formed(u) && dist2(u.x, u.z, e.x, e.z) < 50 * 50);
      const holding = objs.some((q) => q !== o && dist2(q.x, q.z, e.x, e.z) < 50 * 50);
      if (!pinned && !holding) theirs += this.weight(e) * k;
    }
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
    const ok = (px, pz) => px > 4 && pz > 4 && px < map.W - 4 && pz < map.H - 4 && !map.solid(px, pz) && map.g[map.idx(px, pz)] !== G.WATER && (!fort || fort[map.idx(px, pz)]);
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
    if (u.type === 'guard' || u.alive < u.n0 * 0.5 || u.morale < 50 || near.d > 120 || near.d < 30) return false;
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
      }
      return;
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
    if (near.d < u.T.range * 0.55) {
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
  // Orders a charge if the way in is short and open. Returns whether it did.
  charge(u, e) {
    const r = this.sim.router.route('cav', u.x, u.z, e.x, e.z);
    if (!r) return false;
    let len = 0, px = u.x, pz = u.z;
    for (const p of r) { len += Math.hypot(p[0] - px, p[1] - pz); px = p[0]; pz = p[1]; }
    if (len > Math.hypot(e.x - u.x, e.z - u.z) * 1.3 + 6) return false;
    this.sim.orderCharge(u, e);
    return true;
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
    let v = -d * 0.3 + (u.morale - 60) * 0.3 + bonus;
    if (e.routing) {
      if (e.cat === 'art' || e.alive <= 6) return null;
      v += 40 - sup * 30;
    } else if (e.cat === 'art') {
      v += (e.form === 'limbered' && !e.path ? 15 : 50) - sup * 25;
    } else if (e.cat === 'inf') {
      // A square formed is no prey. One still forming is, if the horse can be on it first.
      if (e.form === 'square' && (!AI.horse || this.sim.squareFormed(e) || e.formT < (d - 6) / ((u.T.gallop || 10) * 0.9))) return null;
      // Skirmishers are worth riding down only when caught out on their own, away from formed
      // friends who would empty the saddles.
      if (e.form === 'skirmish') v += sup ? -15 : 30;
      else {
        let weak = 0;
        if (e.morale < 50) weak += 30;
        if (e.dis > 0.3) weak += 20;
        if (e.formT > 0) weak += 25;
        if (ang > 1.3) weak += 30;
        v += weak - 25 - sup * 12;
        // A steady line seen from the front: worth riding round to its flank.
        if (!weak && e.morale >= 50) return { v: 22 - d * 0.2 - sup * 12 + bonus, flank: true };
      }
    } else if (e.cat === 'cav') {
      v += e.winded > 0 ? 30 : e.morale < u.morale - 10 ? 15 : -20;
    }
    return { v, flank: false };
  }
  cavalry(u) {
    const sim = this.sim, ai = u.ai;
    if (u.order === 'charge' && u.tgt && u.tgt.form === 'square') {
      // The target is forming square. If it will be formed before the horse can be on it, the
      // charge is called off rather than ridden onto the bayonets. If not, they ride it down
      // while it is still changing formation. (Before, the charge was called off the moment
      // the order to form square was given, formed or not.)
      const d = Math.hypot(u.tgt.x - u.x, u.tgt.z - u.z);
      const inTime = !AI.horse || sim.squareFormed(u.tgt) || u.tgt.formT < (d - 6) / ((u.T.gallop || 10) * 0.9);
      if (d > 14 && inTime) { sim.endCharge(u); return; }
    }
    if (u.order === 'charge' || u.winded > 0 || u.melee) return;
    if (u.form === 'column' && !u.path) sim.orderForm(u, 'line');
    // Enemy horse riding at one of ours: meet them.
    const threat = this.foes.find((e) => e.cat === 'cav' && e.order === 'charge' && e.tgt && e.tgt.side === this.side && !e.routing && dist2(e.x, e.z, u.x, u.z) < 85 * 85);
    if (threat && u.morale > 40 && this.charge(u, threat)) { ai.stage = null; return; }
    // On the way round a flank: when there, go in if the flank is still open.
    if (ai.stage) {
      const e = ai.stage.e;
      if (e.gone || e.routing || (AI.horse ? sim.squareFormed(e) : e.form === 'square') || sim.time > ai.stage.until) ai.stage = null;
      else if (!u.path) {
        const ang = Math.abs(angDiff(e.dir, Math.atan2(u.x - e.x, u.z - e.z)));
        ai.stage = null;
        if (ang > 1.1 && this.charge(u, e)) return;
      } else return;
    }
    if (u.path) return;
    const worn = u.alive < u.n0 * 0.4;
    let best = null;
    for (const e of this.foes) {
      const d = Math.hypot(e.x - u.x, e.z - u.z);
      if (d > 95) continue;
      const p = this.prey(u, e, d);
      if (!p) continue;
      if (worn && !e.routing) continue;
      if (!best || p.v > best.v) best = { ...p, e, d };
    }
    // A bold general risks his horse sooner, and everyone goes in when the enemy is breaking.
    // The regiment watching the enemy horse keeps itself for that.
    // Horse is kept in hand in the opening minutes, unless the enemy is already breaking.
    const early = sim.time < 120 && !(this.op && this.op.phase === 'exploit') ? 14 : 0;
    const bar = 20 + early - 6 * this.bold - (this.op && this.op.phase === 'exploit' ? 8 : 0) + (ai.role === 'counter' ? 6 : 0) + (ai.role === 'hold' ? 40 : 0);
    if (best && best.v > bar && u.morale > 44) {
      if (!best.flank) { if (this.charge(u, best.e)) return; }
      else if (this.flank(u, best.e)) return;
    }
    if (AI.horse && this.menace(u)) return;
    this.cavReserve(u);
  }
  // Horse that cannot break a square can still keep it one. A battalion stays in square while
  // horse stands within sixty paces, and a square is the best mark there is for guns and
  // muskets. So when an enemy battalion is in square and a battery of ours has it in range and
  // view, or formed foot of ours is within musket shot of it, the regiment stands off it just
  // beyond its muskets, so long as the place is not under his other fire.
  menace(u) {
    const sim = this.sim;
    if (u.alive < u.n0 * 0.4 || u.morale < 50) return false;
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
    if (this.danger && this.danger[sim.router.cell(x, z)] > 2.5) { u.ai.menace = null; return false; }
    const face = Math.atan2(e.x - x, e.z - z);
    if (Math.hypot(x - u.x, z - u.z) > 8) { if (!u.path) this.march(u, x, z, { face }, 1); }
    else if (!u.path) u.endDir = face;
    if (u.ai.menace !== e) { u.ai.menace = e; this.say(`${u.name} hold ${e.name} in square for the guns`); }
    return true;
  }
  // Rides to a point off the end of a steady line, from where a charge takes it in the flank.
  flank(u, e) {
    const sim = this.sim, map = sim.map;
    const lx = Math.cos(e.dir), lz = -Math.sin(e.dir);
    const side = (u.x - e.x) * lx + (u.z - e.z) * lz >= 0 ? 1 : -1;
    const r = e.halfW + 26;
    const x = e.x + lx * side * r - Math.sin(e.dir) * 6, z = e.z + lz * side * r - Math.cos(e.dir) * 6;
    if (x < 8 || z < 8 || x > map.W - 8 || z > map.H - 8 || map.solid(x, z) || map.g[map.idx(x, z)] === G.WOOD) return false;
    if (Math.hypot(x - u.x, z - u.z) > 75) return false;
    // Not into the fire of another battalion.
    if (this.foes.some((o) => o !== e && this.formed(o) && dist2(o.x, o.z, x, z) < 32 * 32)) return false;
    // Round the flank out of the enemy's musket range: the horse that rides along a line's front
    // to get at its end arrives with empty saddles.
    this.march(u, x, z, { face: Math.atan2(e.x - x, e.z - z), run: true }, 1.5);
    u.ai.stage = { e, until: sim.time + 30 };
    return true;
  }
  // Between charges: behind our own line, out of musket range, and where possible in dead ground
  // the enemy guns cannot see. The striking regiment waits off the flank of the fighting that
  // matters, on the side with fewer enemy foot, and closes up once the assault goes in. The other
  // keeps opposite the enemy horse.
  cavReserve(u) {
    const sim = this.sim, map = sim.map, op = this.op;
    if (this.lineDepth === null) return;
    // While the army draws up, the horse stays where it was posted, on the wings.
    if (this.deploying) return;
    // Each regiment keeps to the wing it was posted on: it waits there, watches the enemy horse
    // there, and strikes from that side. Two regiments that change wings ride through each other
    // and across the back of the army to do it, and arrive blown. A regiment that is the only
    // horse left is free of its wing.
    const foot = this.mine.filter((q) => this.formed(q));
    const cx = foot.length ? foot.reduce((a, q) => a + q.x, 0) / foot.length : map.W / 2;
    const horse = this.mine.filter((o) => o !== u && o.cat === 'cav' && !o.routing);
    if (u.ai.wing === undefined) u.ai.wing = u.x < cx ? -1 : 1;
    // If a charge has carried it right across, so that it now stands plainly outside the other
    // regiments, it takes the wing it is on and does not ride back through them.
    else if (horse.length && horse.every((o) => u.x < o.x - 30)) u.ai.wing = -1;
    else if (horse.length && horse.every((o) => u.x > o.x + 30)) u.ai.wing = 1;
    const wing = horse.length ? u.ai.wing : 0;
    const ecav = this.foes.filter((e) => e.cat === 'cav' && !e.routing);
    const inf = this.foes.filter((e) => this.formed(e));
    const fo = this.focusPoint();
    let ox, dd = this.lineDepth - 24;
    if (ecav.length && (u.ai.role === 'counter' || !fo)) {
      // Opposite the enemy horse on its own wing: the nearest of his regiments across the field
      // (the middle of all his horse is nobody's post).
      const pool = wing && ecav.some((e) => (e.x - cx) * wing > 0) ? ecav.filter((e) => (e.x - cx) * wing > 0) : ecav;
      ox = pool.reduce((a, e) => (Math.abs(e.x - u.x) < Math.abs(a.x - u.x) ? e : a)).x;
    }
    else if (fo) {
      const efoot = (x) => inf.filter((e) => dist2(e.x, e.z, x, fo.z) < 45 * 45).length;
      const s = wing || (efoot(fo.x - 34) < efoot(fo.x + 34) ? -1 : efoot(fo.x - 34) > efoot(fo.x + 34) ? 1 : (u.id & 1 ? 1 : -1));
      // Off the end of the line of battalions fighting there, not in among them.
      const ex = this.ext.get(fo);
      ox = ex ? (s < 0 ? ex.lo - 22 : ex.hi + 22) : fo.x + s * 34;
      if (op && (op.phase === 'assault' || op.phase === 'exploit')) dd = (this.attackDepth !== null ? this.attackDepth : this.lineDepth) - 12;
    } else ox = u.x;
    if (wing) ox = wing < 0 ? Math.min(ox, cx - 24) : Math.max(ox, cx + 24);
    const baseZ = dd * this.front;
    const guns = this.foes.filter((e) => e.cat === 'art' && e.form === 'deployed' && !e.routing);
    let best = null, bv = -1e9;
    for (const dx of [-32, -16, 0, 16, 32]) for (const dz of [-8, 0, 8]) {
      const x = clamp(ox + dx, 12, map.W - 12), z = clamp(baseZ + dz, 10, map.H - 10);
      if (map.solid(x, z) || map.g[map.idx(x, z)] === G.WOOD) continue;
      let v = -Math.hypot(x - u.x, z - u.z) * 0.05;
      if (wing && (x - cx) * wing < 8) v -= 30;
      for (const sl of this.slots) {
        if (dist2(sl.x, sl.z, x, z) < 22 * 22) v -= 25;
        // And out of the lanes the battalions march in, where it can: off a flank or in an interval.
        else if (Math.abs(sl.x - x) < sl.w / 2 + u.halfW + 3 && Math.abs(sl.z - z) < 50) v -= 10;
      }
      // Nor where another regiment of horse waits or is bound: two regiments on one spot ride
      // through each other every time one of them moves.
      for (const o of this.mine) {
        if (o === u || o.cat !== 'cav' || o.routing) continue;
        const q = o.ai && o.ai.resPt ? o.ai.resPt : [o.x, o.z];
        if (dist2(q[0], q[1], x, z) < 34 * 34 || dist2(o.x, o.z, x, z) < 30 * 30) v -= 25;
      }
      // Nor among our own guns, or in front of their muzzles.
      for (const b of this.mine) if (b.cat === 'art' && !b.routing && dist2(b.x, b.z, x, z) < 26 * 26) v -= 25;
      for (const g of guns) if (sim.los({ x, z }, g)) v -= 6;
      for (const e of inf) { const d = Math.hypot(e.x - x, e.z - z); if (d < 55) v -= (55 - d); }
      if (v > bv) { bv = v; best = [x, z]; }
    }
    // A waiting place is kept unless the new one lies well away, and not changed more than once
    // in a minute: horse galloping from one side of the field to the other tires itself
    // for nothing.
    if (!best) return;
    const ai = u.ai, keep = ai.resPt && Math.hypot(best[0] - ai.resPt[0], best[1] - ai.resPt[1]) < 40;
    if (keep || sim.time < (ai.resT || 0)) {
      if (ai.resPt && !u.path && Math.hypot(ai.resPt[0] - u.x, ai.resPt[1] - u.z) > 14) this.march(u, ai.resPt[0], ai.resPt[1], { face: this.front > 0 ? 0 : Math.PI }, 1.2);
      return;
    }
    ai.resPt = best; ai.resT = sim.time + 60;
    if (Math.hypot(best[0] - u.x, best[1] - u.z) > 12) this.march(u, best[0], best[1], { face: this.front > 0 ? 0 : Math.PI }, 1.2);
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
    let v = map.height(x, z) * 2.5, seen = 0, nearInf = 1e9;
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
    if (nearInf < 55) v -= (55 - nearInf) * 2.2;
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
    const friends = this.mine.some((o) => o !== u && this.formed(o) && dist2(o.x, o.z, x, z) < 35 * 35);
    if (friends) v += 8;
    if (this.foes.some((e) => e.cat === 'cav' && !e.routing && dist2(e.x, e.z, x, z) < 70 * 70) && !friends) v -= 25;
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
      if (dd > 14) v -= (dd - 14) * 1.5;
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
      // Enemy infantry about to close with the guns and no battalion of ours at hand: limber up and go.
      const inf = this.nearest(u, (e) => this.formed(e) && e.morale > 40);
      const covered = this.mine.some((o) => o !== u && this.formed(o) && dist2(o.x, o.z, u.x, u.z) < 28 * 28);
      if (inf && inf.d < 26 && !covered && !u.emplaced) {
        const x = u.x + ((u.x - inf.e.x) / inf.d) * 20, z = clamp(u.z - this.front * 36, 8, map.H - 8);
        this.march(u, x, z, { face: Math.atan2(inf.e.x - x, inf.e.z - z) }, 1.6);
        ai.moveT = sim.time + 30;
        return;
      }
      // Fire at the target that pays best: dense formations, whatever is closing on our line,
      // and above all the enemy on the ground that matters.
      let best = null, bv = 1e9;
      for (const e of this.foes) {
        if (e.routing) continue;
        const d = Math.hypot(e.x - u.x, e.z - u.z);
        if (d > u.T.range || d < 8 || !sim.los(u, e)) continue;
        let v = d * 0.4;
        if (e.form === 'column' || e.form === 'square') v -= 25;
        // A skirmish screen is a poor mark for roundshot, but skirmishers who have crept within
        // canister range of the guns are swept off before anything else.
        if (e.form === 'skirmish') v += u.T.canister && d < u.T.canister ? -24 : 45;
        if (e.garrison) v += 35;
        if (e.cat === 'art') v += 15;
        if (e.cat === 'cav' && e.order === 'charge') v -= 30;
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
    // Guns with nothing to shoot at for a while go to find a target.
    if (u.form === 'deployed' && !u.tgt) { if (!ai.idle) ai.idle = sim.time; } else ai.idle = 0;
    const idle = ai.idle && sim.time - ai.idle > 30;
    const resite = (ai.resite && sim.time >= (ai.lockT || 0)) || idle;
    ai.resite = false;
    if (!resite && sim.time < (ai.moveT || 0)) return;
    const here = u.form === 'deployed' ? this.siteScore(u, u.x, u.z) : -1e9;
    // A battery in action looks for better ground only now and then, and moves only for much better.
    if (!resite && u.tgt && here > -10 && sim.time < (ai.lookT || 0)) { ai.moveT = sim.time + 8; return; }
    ai.lookT = sim.time + 25;
    let best = null;
    for (let i = 0; i < 24; i++) {
      const a = hash2(i, u.id, (sim.time | 0)) * TAU, r = 16 + hash2(i, u.id + 3, (sim.time | 0)) * 46;
      const x = clamp(u.x + Math.sin(a) * r, 8, map.W - 8), z = clamp(u.z + Math.cos(a) * r, 8, map.H - 8);
      const v = this.siteScore(u, x, z) - r * 0.12;
      if (!best || v > best.v) best = { x, z, v };
    }
    if (best && best.v > here + (u.tgt ? 20 : resite ? 8 : 12)) {
      // Limbered and on the move a battery is helpless: not with enemy horse about, unless
      // infantry of ours will stand beside it at the new place.
      const horse = this.foes.some((e) => e.cat === 'cav' && !e.routing && e.winded <= 0 && (dist2(e.x, e.z, u.x, u.z) < 80 * 80 || dist2(e.x, e.z, best.x, best.z) < 80 * 80));
      if (horse && !this.mine.some((o) => this.formed(o) && dist2(o.x, o.z, best.x, best.z) < 30 * 30)) { ai.moveT = sim.time + 8; return; }
      // Not worth limbering up for a place that can only be reached by a long way round: the
      // guns would be out of action for minutes.
      const straight = Math.hypot(best.x - u.x, best.z - u.z);
      const r = this.danger ? sim.router.route(u.cat, u.x, u.z, best.x, best.z, this.danger, 1.4) : null;
      let len = 0, px = u.x, pz = u.z;
      if (r) for (const q of r) { len += Math.hypot(q[0] - px, q[1] - pz); px = q[0]; pz = q[1]; }
      if (r && len > straight * 1.5 + 15) { ai.moveT = sim.time + 15; return; }
      ai.idle = 0;
      const e = near.e;
      this.march(u, best.x, best.z, { face: Math.atan2(e.x - best.x, e.z - best.z) }, 1.4);
      ai.moveT = sim.time + 40; ai.lockT = sim.time + 75; ai.lookT = sim.time + 75;
    } else ai.moveT = sim.time + 8;
  }
}

return General;
})();
GENERALS.push({ id: 'nov24', name: 'v4', about: 'V4 before the V5 tactical rework: Forecast policy layer, dutyTable, counter-attack & square timing', make: (sim, side) => new Old(sim, side) });
})();

// v3: commit 1fb0aee.
(() => {
const Old = (function () {
const LEARNED = null;
'use strict';
// The commander's head (MODELS.md, M9). A commander does not compute volleys: he reasons in
// battalions and minutes, about who can be where by when, who wins the fire fight there, who
// breaks, who holds the place afterwards, and what the enemy will do about it. This file is that
// reasoning: an abstract battle (Forecast) fast enough to play forward many times, the courses of
// action open to each side (plans and replies), a search that weighs our plans against the
// enemy's likely replies and our own follow-up, an opponent model learnt from what he has done,
// and corrections of the forecast's own estimates from its errors. General (ai.js) carries the
// chosen plan out with its existing machinery.

// Rates of the abstract battle, calibrated against the detailed model's tests (dev/theory.cjs),
// not set by hand: equal lines at 28 paces lose about ten men a minute each (P1.5), a column
// fires a third of a line's muskets (P1.4) and is a half again deeper mark (P1.2), skirmishers a
// poor one (P1.3); a battery of three guns takes some 0.13 men a second from a line at 80 paces,
// a fifth less at 130 (P2.2), twice that from a column (P2.1), about 0.3 with canister at 40 (P2.3).
const FC = {
  dt: 5,
  musket: 0.0037, colFire: 0.33, skirFire: 0.5,
  colMark: 1.45, skirMark: 0.4, squareMark: 1.3,
  gunShot: 0.048, gunFall: 0.35, gunCol: 2.2, canBase: 0.035, canRise: 0.25,
  nerveMan: 88, recover: 0.75,
  // The pace a battalion keeps over average ground, as a share of its drill pace.
  ground: 0.85,
  // Halting to fire, and the range at which an attack goes in with the bayonet.
  halt: 27, closeIn: 24, contact: 45,
  // Shared by every unit that has charged nobody yet, so copies need not copy it.
  none: Object.freeze({}),
  // Horse (M11), from the detailed tests P7.4 to P7.8 (a regiment of 20 charging from 80 paces):
  // the chance the target breaks, and the men each side loses per 20 troopers, against a steady
  // line met frontally, a shaken line, a line taken in the flank, a square, and a battery alone.
  cav: {
    steady: { p: 0.3, t: 2.9, c: 5.1 }, shaken: { p: 0.9, t: 7, c: 0.9 }, flank: { p: 1, t: 6.6, c: 0.1 },
    square: { p: 0, t: 2.5, c: 8.6 }, battery: { p: 1, t: 9, c: 0 },
    // How far horse looks for prey, and the ride of a charge in one step of the forecast.
    reach: 90, gallop: 1.7, contact: 15, rest: 30,
  },
  squareFire: 0.25,
  // Two things the General does that the forecast can be made to do too. Both are off: tried in
  // iteration 16, they did not bring the forecast closer to the detailed battle on the scenes
  // held back (MODELS.md). release: an attack whose wait is over goes in only if the odds at
  // the place still hold. assemble: a column sent round a flank marches out to the flank before
  // it goes forward, and goes in only when all of it has come up.
  release: false, assemble: false,
  // overrun: attacking foot takes a battery that has no battalion by it, from a flank or the
  // rear or while it is limbered, as the General's battalions do (infantry). Without it the
  // forecast's foot halts 27 paces from the guns for good, and a place whose last defender is a
  // battery is never taken. An experiment until checked against the detailed battle (fcagree).
  overrun: false,
  // follow: what the forecast does at its halfway point. 'best': the best for us of carrying on,
  // breaking the attack off and sending in the reserve (as it has been: an attack is credited
  // with a timely retreat or reinforcement whether or not the General would make it). 'rule':
  // what the General would do there by his own rules (Commander.followRule). An experiment
  // until its paired comparison is in.
  follow: 'rule',
};

// Math.hypot is several times slower than this, and the forecast measures distances millions of
// times a search.
const fcHyp = (x, z) => Math.sqrt(x * x + z * z);

// Fall-off of musketry with range, the same shape as Sim.fireAt.
function fcFall(d, R) {
  const f = clamp(1 - (d / (R * 1.3)) ** 1.6, 0.1, 1);
  return 0.25 + 1.9 * f * f;
}

class Forecast {
  // The field as the commander sees it: every unit reduced to what matters at this scale.
  static fromSim(sim) {
    const map = sim.map, units = [];
    for (const u of sim.units) {
      if (u.gone) continue;
      const guns = u.cat === 'art' ? u.guns.filter((g) => g.crew > 0).length : 0;
      units.push({
        id: u.id, side: u.side, cat: u.cat, type: u.type, guard: u.type === 'guard' || /Guard/.test(u.kind || ''),
        x: u.x, z: u.z, dir: u.dir, n: u.alive, n0: u.n0 * (u.cat === 'art' ? (u.T.rocket ? 3 : 5) : 1), mor: u.morale, maxMor: u.maxMorale, maxMor0: u.T.morale,
        sp: u.T.speed, range: u.T.range || 0, can: u.T.canister || 0, guns, form: u.form, skirm: u.T.form === 'skirmish', melee: u.T.melee || 1, armour: u.T.armour || 1, fixedForm: !!u.garrison,
        // A turning brigade already under way: its stage and assembly point, so a plan in hand
        // is forecast from where it stands, not begun again.
        brig: u.ai && u.ai.brig && u.ai.brig.task === 'turn' && ['assemble', 'ready', 'attack'].includes(u.ai.brig.state) ? { state: u.ai.brig.state, asm: u.ai.brig.asm, o: sim.map.objectives.indexOf(u.ai.brig.o) } : null,
        cover: u.garrison ? 0.3 + (u.garrison.stage || 0) * 0.1 : Forecast.coverAhead(map, u), rout: !!u.routing, rallies: u.rallies || 0, hz: 0, task: null, done: FC.none,
      });
    }
    // What each battery can see now (Sim.los: crests and buildings), so the forecast's guns fire
    // only at what they could. Taken once; the forecast has no map to look again.
    const live = sim.units.filter((u) => !u.gone);
    for (const f of units) {
      if (f.cat !== 'art') continue;
      const g = sim.units.find((u) => u.id === f.id);
      f.sees = new Set(live.filter((e) => e.side !== g.side && sim.los(g, e)).map((e) => e.id));
    }
    const objs = map.objectives.map((o) => ({ x: o.x, z: o.z, r: o.r, owner: o.owner, prog: o.prog, name: o.name }));
    // The going: each unit's mean pace factor along the straight line to each place (Map.speedAt:
    // mud, plough, hedges, woods), and its mean over them for marches elsewhere.
    const OBS = [OB.HEDGE, OB.WALL, OB.FENCE];
    for (const f of units) {
      f.gnd = objs.map((o) => {
        const d = Math.hypot(o.x - f.x, o.z - f.z), n = Math.max(2, Math.ceil(d));
        let s = 0, cross = 0, was = false;
        for (let i = 1; i <= n; i++) {
          const x = f.x + ((o.x - f.x) * i) / n, z = f.z + ((o.z - f.z) * i) / n;
          s += map.speedAt(x, z, f.cat);
          const ob = OBS.includes(map.ob[map.idx(x, z)]);
          if (ob && !was) cross++;
          was = ob;
        }
        // (Charging each crossing twelve paces of march was tried and made the commander worse in
        // the head to head, 0.65 to 0.56; the crossings are counted but not charged. MODELS.md,
        // iteration 10.)
        void cross;
        return s / n;
      });
      f.gndAvg = f.gnd.length ? f.gnd.reduce((a, v) => a + v, 0) / f.gnd.length : 1;
    }
    // What ends the battle: each army's strength at the start (units already gone included, but not
    // one never brought on to the field, as in the test arenas), and
    // the strength at which it breaks (a garrison behind its walls holds out longer).
    const sbase = [0, 0], ft = map.cfg.fort;
    for (const u of sim.units) if (!u.bench) sbase[u.side] += u.n0 * (u.cat === 'art' ? (u.T.rocket ? 3 : 5) : 1);
    return { t: sim.time, limit: sim.limit, units, objs, W: map.W, H: map.H, base: sbase, breakAt: [ft && ft.side === 0 ? 0.15 : 0.3, ft && ft.side === 1 ? 0.15 : 0.3] };
  }
  // The cover a battalion has against fire from its front, as the detailed model gives it
  // (Sim.pointCover): a hedge, wall or fence a pace to five in front of its line, sampled along
  // its frontage, or the ground it stands on.
  static coverAhead(map, u) {
    const fx = Math.sin(u.dir), fz = Math.cos(u.dir), lx = Math.cos(u.dir), lz = -Math.sin(u.dir);
    const half = u.halfW || 8;
    let sum = 0, n = 0;
    for (let s = -1; s <= 1; s += 0.5) {
      let c = map.coverAt(u.x + lx * s * half, u.z + lz * s * half);
      for (let k = 0.6; k <= 5.2; k += 0.75) c = Math.min(c, map.coverAt(u.x + lx * s * half + fx * k, u.z + lz * s * half + fz * k));
      sum += c; n++;
    }
    return sum / n;
  }
  // Half a unit's frontage, as the detailed model lays its men out (Sim.reslot): foot three deep
  // (French) or two (British) in line, a column at least four files wide, skirmishers four paces
  // apart in pairs, horse two deep, a battery five and a half paces a gun.
  // The going for a unit marching to tk: toward a place, the line it was measured along; elsewhere
  // its mean. 1 where nothing was measured (the test fields).
  static going(S, u, tk) {
    if (!u.gnd) return 1;
    for (let i = 0; i < S.objs.length; i++) if (Math.abs(S.objs[i].x - tk.x) < 1 && Math.abs(S.objs[i].z - tk.z) < 1) return u.gnd[i];
    return u.gndAvg;
  }
  static halfW(u) {
    if (u.cat === 'art') return u.guns ? (u.guns - 1) * 5.5 + 3 : 4;
    const n = Math.max(1, u.n);
    if (u.cat === 'cav') return u.form === 'line' ? Math.ceil(n / 2) * 1.25 : 2.3;
    if (u.skirm || u.form === 'skirmish') return Math.ceil(n / 2) * 2.15;
    if (u.form === 'square') return 4;
    const R = u.side === 0 ? 3 : 2;
    return u.form === 'column' ? Math.max(4, Math.round(Math.ceil(n / R) * 0.45)) * 0.55 : Math.ceil(n / R) * 0.55;
  }
  static clone(S) {
    // Field by field: an object spread of every unit is most of a search's cost otherwise.
    const units = S.units.map((u) => ({
      id: u.id, side: u.side, cat: u.cat, type: u.type, guard: u.guard, x: u.x, z: u.z, dir: u.dir, n: u.n, n0: u.n0,
      mor: u.mor, maxMor: u.maxMor, maxMor0: u.maxMor0, sp: u.sp, range: u.range, can: u.can, guns: u.guns, form: u.form,
      skirm: u.skirm, melee: u.melee, armour: u.armour, fixedForm: u.fixedForm, brig: u.brig, sees: u.sees, gnd: u.gnd, gndAvg: u.gndAvg, cdT: u.cdT || 0, cover: u.cover, rout: u.rout, rallies: u.rallies || 0, hz: u.hz, task: u.task ? { ...u.task } : null, done: u.done === FC.none ? FC.none : { ...u.done },
      turnT: u.turnT || 0, formT: u.formT || 0, limbering: u.limbering || 0, stepped: u.stepped || 0, moved: false, nr: null, ft: null, hit: 0, hitBy: false,
    }));
    return { t: S.t, limit: S.limit, W: S.W, H: S.H, prep: S.prep, duty: S.duty, held: S.held, base: S.base, breakAt: S.breakAt, over: S.over, flags: { ...(S.flags || {}) }, objs: S.objs.map((o) => ({ ...o })), units };
  }
  // Moves the abstract battle on by `secs`, each side's units following their tasks.
  static run(S, secs, calib = { march: 1, assault: 0 }) {
    const U = S.units;
    for (let t = 0; t < secs; t += FC.dt) {
      // Nothing counts after the battle is over: an army broken, or nightfall. The last step
      // before nightfall is cut short to end on it.
      if (Forecast.ended(S)) break;
      const dt = Math.min(FC.dt, S.limit - S.t);
      S.t += dt;
      const live = U.filter((u) => !u.rout && u.n > 0);
      const bySide = [[], []];
      for (const u of live) { u.hw = Forecast.halfW(u); bySide[u.side].push(u); }
      const okGo = new Map();
      // Nearest enemy of each unit (nr), and what it fires at (ft), as the detailed model picks a
      // target (Sim.acquire): the nearest enemy within range measured by the gap between the two
      // frontages, not their centres (Sim.gap), and within the firer's front arc, about 77 degrees
      // either side for foot and 54 for guns, unless it is in square, skirmishing or in a house.
      for (const a of live) {
        let best = null, bd = 1e18, fr = null, fd = 1e9, fdc = 0;
        const fx = Math.sin(a.dir), fz = Math.cos(a.dir);
        const arc = a.form === 'square' || a.skirm || a.form === 'skirmish' || a.fixedForm ? -2 : a.cat === 'art' ? 0.58 : 0.22;
        const reach = a.range + a.hw * 0.25;
        for (const b of bySide[1 - a.side]) {
          const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
          if (d2 < bd) { bd = d2; best = b; }
          if (!a.range) continue;
          // Plainly out of reach, or behind its front: no square root needed.
          const lim = reach + b.hw * 0.55;
          if (d2 > lim * lim) continue;
          const dot = dx * fx + dz * fz;
          if (arc > 0 && (dot <= 0 || dot * dot < arc * arc * d2)) continue;
          if (arc <= 0 && arc > -1 && dot < arc * Math.sqrt(d2)) continue;
          if (a.sees && !a.sees.has(b.id)) continue;
          const d = Math.sqrt(d2), gap = Math.max(0, d - b.hw * 0.55 - a.hw * 0.25);
          if (gap >= fd) continue;
          fd = gap; fr = b; fdc = d;
        }
        a.nr = { e: best, d: Math.sqrt(bd) };
        // Range is judged by the gap; accuracy falls with the distance man to man, which for
        // lines facing each other is about that between their centres (Sim.fireAt).
        a.ft = fr ? { e: fr, d: fdc } : null;
        a.hit = 0; a.hitBy = false;
      }
      // A battalion threatened from well off its front turns to face, taking some seconds to
      // wheel, unless an enemy in musket range in front holds it where it is: that is what a
      // fixing attack is for. Its flank is then no longer a flank.
      for (const u of live) {
        if (u.cat !== 'inf' || u.skirm) continue;
        const nr = u.nr;
        if (!nr.e || nr.d > 60) { u.turnT = 0; continue; }
        // Already facing it (within 0.8 rad, cos 0.697): nothing to do.
        const ex = nr.e.x - u.x, ez = nr.e.z - u.z;
        if (ex * Math.sin(u.dir) + ez * Math.cos(u.dir) > 0.697 * nr.d) { u.turnT = 0; continue; }
        const b = Math.atan2(ex, ez);
        // Held: another enemy in musket range within 0.8 rad of its front (cos 0.8 = 0.697).
        const fx = Math.sin(u.dir), fz = Math.cos(u.dir), R = u.range || 37;
        const held = live.some((e) => {
          if (e.side === u.side || e === nr.e) return false;
          const dx = e.x - u.x, dz = e.z - u.z, d = fcHyp(dx, dz);
          return d < R && dx * fx + dz * fz > 0.697 * d;
        });
        if (held) continue;
        u.turnT = (u.turnT || 0) + dt;
        if (u.turnT >= 10) { u.dir = b; u.turnT = 0; }
      }
      // Deploying: a column nearing formed enemy forms line, as the detailed general orders it
      // (slotForm): a battalion not attacking at about 1.6 times musket range, an attacking one at
      // musket range unless the enemy before it is already shaken. Changing formation costs some
      // seconds in which it does not move.
      for (const u of live) {
        if (u.cat !== 'inf' || u.skirm || u.form !== 'column') continue;
        const nr = u.nr;
        if (!nr.e || nr.e.cat === 'art' || nr.e.skirm) continue;
        const attack = u.task && u.task.attack;
        const at = (u.range || 37) * (attack ? 1.05 : 1.6);
        if (nr.d < at && !(attack && nr.e.mor < 55)) { u.form = 'line'; u.formT = 4; }
      }
      Forecast.horse(S, live, dt);
      // Movement, by task.
      for (const u of live) {
        if (u.form === 'square' || u.charged) { u.charged = false; continue; }
        const k = u.task, nr = u.nr;
        if (u.formT > 0) { u.formT -= dt; continue; }
        // A battalion holding its ground steps up to meet formed foot coming on in front of it,
        // to musket range, as the General's holders do, but not far from where it stood.
        if ((!k || k.k === 'hold') && u.cat === 'inf' && !u.skirm && !u.fixedForm && nr.e && nr.e.cat === 'inf' && !nr.e.skirm && (u.stepped || 0) < 25) {
          const R = u.range || 37, dx = nr.e.x - u.x, dz = nr.e.z - u.z;
          if (nr.d > R * 0.95 && nr.d < R * 1.6 && dx * Math.sin(u.dir) + dz * Math.cos(u.dir) > 0.6 * nr.d) {
            const step = Math.min(nr.d - R * 0.9, u.sp * 0.8 * FC.ground * dt, 25 - (u.stepped || 0));
            u.x += (dx / nr.d) * step; u.z += (dz / nr.d) * step; u.stepped = (u.stepped || 0) + step;
          }
        }
        if (!k || k.k === 'hold') continue;
        // Waiting for the word, a battalion of the attack stands at its start line, about two
        // musket ranges from the place and no nearer than that to the enemy, as the General stages
        // it during the preparation (Sim staged: within 2.1 ranges of the defence).
        if (k.k === 'wait') {
          // The wait is over when its time has come or the word it waits for is given. An attack
          // is then released only if the odds at the place still hold, as the General looks at
          // them when the columns are to go (operation, usable): if he has been reinforced
          // meanwhile the attack is put off, and looked at again every fifteen seconds.
          const due = S.t >= k.until || (k.flag && S.flags && S.flags[k.flag]);
          if (due && k.odds && FC.release && S.t >= (k.again || 0) && !Forecast.odds(S, u, k, bySide[u.side], okGo)) k.again = S.t + 15;
          if (!due || S.t < (k.again || 0)) {
            const dx = k.x - u.x, dz = k.z - u.z, d = fcHyp(dx, dz), stop = 2 * (u.range || 37);
            if (u.cat === 'inf' && d > stop + 3 && !(nr.e && nr.d < (u.range || 37) * 2.1)) {
              const step = Math.min(d - stop, u.sp * (d > 60 ? 1.14 : 0.8) * FC.ground * (calib.march || 1) * Forecast.going(S, u, k) * dt);
              u.x += (dx / d) * step; u.z += (dz / d) * step; u.dir = Math.atan2(dx, dz);
            }
            continue;
          }
          u.task = { k: 'go', x: k.x, z: k.z, attack: true };
        }
        const tk = u.task;
        // A formed enemy close in front: halt and fire, or close with the bayonet.
        // A formed enemy in musket range in front: halt and fire. The attack goes in with the
        // bayonet, as the detailed general sends it (ai.js infantry), when the enemy is shaken,
        // or when a column pressing the attack is the steadier of the two.
        // Within 27 paces of formed foot an attack closes with the bayonet if the enemy wavers or a
        // column is the steadier, or else halts and fires. An attack keeps its pace up to there,
        // as the General's columns do (they halt to fire only when the enemy is close); a
        // battalion merely marching halts at musket range (gap within 85% of range) to fire.
        if (nr.e && u.cat === 'inf' && !u.skirm) {
          const e = nr.e, gap = Math.max(0, nr.d - e.hw * 0.55 - u.hw * 0.25);
          const press = tk.attack && (e.mor < 46 || (u.form === 'column' && u.mor > e.mor + 4));
          if (FC.overrun && tk.attack && e.cat === 'art' && nr.d < 38 && u.mor > 50 && !bySide[e.side].some((f) => f.cat === 'inf' && !f.skirm && dist2(f.x, f.z, e.x, e.z) < 30 * 30)) {
            // Not straight into canister: from more than 0.7 rad off its front, or while it is limbered.
            const off = Math.abs(angDiff(e.dir, Math.atan2(u.x - e.x, u.z - e.z)));
            if (e.form === 'limbered' || e.limbering > 0 || off > 0.7) { e.rout = true; e.guns = 0; continue; }
          }
          if (nr.d < FC.halt) { if (press) Forecast.shock(S, u, e, calib); continue; }
          if (e.cat === 'inf' && !e.skirm && gap <= (u.range || 37) * 0.85 && !tk.attack) {
            // A battalion of a column sent round, halted by the enemy within twenty paces of the
            // assembly point, is in position: it has got round and is engaged. (On the field the
            // battalions' places lie eight paces either side of that point, and one within ten of
            // its place has arrived: Brigade.places, Brigade.arrived.)
            if (tk.then && FC.assemble && !(tk.via && tk.via.length) && fcHyp(tk.x - u.x, tk.z - u.z) < 20) Forecast.assembled(S, u, bySide[u.side]);
            continue;
          }
        }
        if (tk.k === 'pin' && fcHyp(tk.x - u.x, tk.z - u.z) < (tk.r || 36)) continue;
        const dx = tk.x - u.x, dz = tk.z - u.z, d = fcHyp(dx, dz);
        // Arrived. A task may raise a flag others wait on (a turning column in position) and
        // carry on to a next mark (the column then goes in on the flank).
        if (d < 3) {
          // A march by waypoints goes on to the next.
          if (tk.via && tk.via.length) { u.task = { ...tk, x: tk.via[0][0], z: tk.via[0][1], via: tk.via.slice(1) }; continue; }
          // A column sent round a flank assembles: it is in position when all of it still in the
          // field has come up (Brigade.arrived), and then goes in as one, not battalion by
          // battalion as each arrives.
          if (tk.then && FC.assemble) { Forecast.assembled(S, u, bySide[u.side]); continue; }
          if (tk.then) {
            S.flags = S.flags || {};
            // When it was raised, for the commander's expectation of a march's length.
            if (!S.flags[tk.then]) S.flags[tk.then + 'T'] = S.t;
            S.flags[tk.then] = true;
          }
          if (tk.next) u.task = { k: 'go', x: tk.next[0], z: tk.next[1], attack: true };
          continue;
        }
        const col = d > 60 && u.cat === 'inf';
        let v = u.sp * (u.cat === 'inf' ? (col ? 1.14 : 0.8) : u.cat === 'art' ? 0.9 : 0.9) * FC.ground * (calib.march || 1) * Forecast.going(S, u, tk);
        // A battery in action limbers up before it moves, which takes some seconds, and is then
        // limbered (it does not fire again until it has halted and come into action).
        if (u.cat === 'art' && u.form !== 'limbered') {
          if (!(u.limbering > 0)) u.limbering = 7;
          u.limbering -= dt; u.limbT = S.t;
          if (u.limbering <= 0) { u.form = 'limbered'; u.limbering = 0; }
          continue;
        }
        const step = Math.min(d, v * dt);
        u.x += (dx / d) * step; u.z += (dz / d) * step;
        u.dir = Math.atan2(dx, dz);
        u.moved = true;
      }
      // Fire, all at once.
      for (const u of live) {
        const ft = u.ft;
        // Only a battery in action fires (Sim.updateGuns): not one limbered, nor one limbering up.
        // A limbered battery that has halted comes into action, ready from the next step. One
        // that was limbering up and no longer means to move stays in action.
        if (u.cat === 'art') {
          const limbering = u.limbering > 0 && u.limbT === S.t, ready = u.form === 'deployed' && !limbering;
          if (!limbering) u.limbering = 0;
          // (Not in the very step in which it finished limbering up: it has not moved yet then
          // only because limbering took the step, and would otherwise limber and unlimber for ever.)
          if (u.form === 'limbered' && !u.moved && u.limbT !== S.t) u.form = 'deployed';
          if (!ready) continue;
        }
        // Guns moving do not fire, nor does formed foot on the march (Sim.fireLogic).
        if (!ft || (u.moved && (u.cat === 'art' || (u.cat === 'inf' && !u.skirm && u.form !== 'skirmish')))) continue;
        const e = ft.e, d = ft.d;
        let k = 0;
        if (u.cat === 'inf' && d <= u.range) {
          const muskets = u.n * (u.skirm || u.form === 'skirmish' ? FC.skirFire : u.form === 'column' ? FC.colFire : u.form === 'square' ? FC.squareFire : 1);
          k = muskets * FC.musket * fcFall(d, u.range) * dt;
        } else if (u.cat === 'art' && u.guns && d <= u.range) {
          if (u.can && d < u.can) k = u.guns * (FC.canBase + FC.canRise * (1 - d / u.can)) * dt;
          else k = u.guns * FC.gunShot * (1 - FC.gunFall * (d / u.range)) * (e.form === 'column' || e.form === 'square' ? FC.gunCol : 1) * dt;
        }
        if (!k) continue;
        const mark = e.form === 'column' && u.cat === 'inf' ? FC.colMark : e.form === 'square' ? FC.squareMark : e.form === 'skirmish' ? FC.skirMark : 1;
        e.hit += k * mark * (e.cover || 1);
        e.hitBy = true;
        // For the dev tools (fcerr.cjs): losses by the arm that caused them, when asked for.
        if (S.log) { const a = u.cat + (u.skirm ? '-skirm' : ''); S.log[e.side][a] = (S.log[e.side][a] || 0) + k * mark * (e.cover || 1); }
      }
      for (const u of live) u.moved = false;
      // Losses, nerve, breaking, recovery.
      for (const u of live) {
        // Each side's losses scaled by what experience has taught (calib.loss for ours, calib.kill
        // for his; see calibrate).
        const h = Math.min(u.n, u.hit * (u.side === calib.side ? calib.loss || 1 : calib.kill || 1));
        if (h > 0) {
          u.n -= h;
          let sup = 0;
          for (const o of bySide[u.side]) if (o !== u && o.cat !== 'art' && !o.skirm && dist2(o.x, o.z, u.x, u.z) < 45 * 45) sup += clamp((o.mor - 20) / 40, 0, 1);
          u.mor -= h * (FC.nerveMan / Math.max(1, u.n0)) * clamp(1 - 0.2 * sup, 0.6, 1.25);
          u.maxMor = Math.min(u.maxMor, u.maxMor0 * (0.55 + 0.45 * u.n / Math.max(1, u.n0)));
        } else u.mor = Math.min(u.maxMor, u.mor + FC.recover * dt);
        // The nerve test of M3, as an accumulated hazard: a unit low on nerve and under fire
        // breaks when the chance of breaking has added up to one.
        if (u.mor < 26 && u.hitBy) u.hz += Math.pow((26 - Math.max(0, u.mor)) / 26, 1.6) * 0.45 * dt;
        if (u.mor < 4 || u.hz >= 1 || u.n < u.n0 * 0.14) u.rout = true;
      }
      // Places change hands as in the game: held by whoever alone stands on them.
      for (const o of S.objs) {
        const c = [0, 0];
        for (const u of live) if (!u.rout && dist2(u.x, u.z, o.x, o.z) < (o.r + 6) * (o.r + 6)) c[u.side] += u.n;
        if (c[0] && !c[1]) o.prog = clamp(o.prog - 0.05 * dt, -1, 1);
        else if (c[1] && !c[0]) o.prog = clamp(o.prog + 0.05 * dt, -1, 1);
        if (o.prog <= -1) o.owner = 0; else if (o.prog >= 1) o.owner = 1;
      }
    }
    Forecast.ended(S);
    return S;
  }
  // A battalion of a column sent round a flank has come up. The column is in position when all
  // of it still in the field has, and then the word is given and it goes in as one.
  static assembled(S, u, mine) {
    const tk = u.task;
    tk.at = true;
    const col = mine.filter((v) => v.task && v.task.then === tk.then);
    if (!col.every((v) => v.task.at)) return;
    S.flags = S.flags || {};
    if (!S.flags[tk.then]) S.flags[tk.then + 'T'] = S.t;
    S.flags[tk.then] = true;
    for (const v of col) v.task = v.task.next ? { k: 'go', x: v.task.next[0], z: v.task.next[1], attack: true } : { k: 'hold' };
  }
  // Whether an attack on the place at (k.x, k.z) whose wait is over would be released: the
  // General's odds (Plans.feasible) for everyone of that side who is to attack there, the
  // battalions going round a flank for it included. Reckoned once a step for each place.
  static odds(S, u, k, mine, memo) {
    const key = u.side + ':' + k.x + ':' + k.z;
    if (!memo.has(key)) {
      const at = (x, z) => Math.abs(x - k.x) < 1 && Math.abs(z - k.z) < 1;
      const att = mine.filter((v) => v.task && ((at(v.task.x, v.task.z) && (v.task.k === 'wait' || v.task.attack)) || (v.task.next && at(v.task.next[0], v.task.next[1]))));
      memo.set(key, Plans.feasible(S, u.side, Plans.nearestObj(S, k.x, k.z), att));
    }
    return memo.get(key);
  }
  // Each army's strength as the game reckons it (Sim.strength): men standing over men at the
  // start, a unit broken but able to rally counting half.
  static strength(S) {
    const a = [0, 0], b = S.base ? S.base.slice() : [0, 0];
    for (const u of S.units) {
      if (!S.base) b[u.side] += u.n0;
      // (A unit broken that has rallied twice already will not rally again, and is lost.)
      a[u.side] += u.rout ? (u.cat !== 'art' && (u.rallies || 0) < 2 && u.n >= u.n0 * 0.3 ? u.n * 0.5 : 0) : u.n;
    }
    // (A side with nobody on the field at all, as in some tests, is not an army that has broken.)
    return [b[0] ? a[0] / b[0] : 1, b[1] ? a[1] / b[1] : 1];
  }
  // Whether the battle is over, as the game decides it (Sim.checkEnd): an army below its breaking
  // strength has lost, and at nightfall the side with more places wins, or with equal places the
  // stronger. The result is kept in S.over.
  static ended(S) {
    if (S.over) return true;
    const s = Forecast.strength(S), at = S.breakAt || [0.3, 0.3];
    if (s[0] < at[0] || s[1] < at[1]) S.over = { winner: s[0] < s[1] ? 1 : 0, why: 'broken', margin: 1 };
    else if (S.t >= S.limit - 1e-6) {
      const own = [0, 0];
      for (const o of S.objs) if (o.owner >= 0) own[o.owner]++;
      // With equal places the stronger army has the field, by however little: a result that
      // close is counted as close (margin), not as a whole victory.
      if (own[0] === own[1]) S.over = { winner: s[0] > s[1] ? 0 : 1, why: 'night', margin: clamp(Math.abs(s[0] - s[1]) / 0.1, 0, 1) };
      else S.over = { winner: own[0] > own[1] ? 0 : 1, why: 'night', margin: 1 };
    }
    return !!S.over;
  }
  // Horse (M11). Infantry charged by horse forms square if it is free to (as the General orders
  // it), and breaks it again once the horse has gone. Horse charges where a charge would succeed, as the
  // General's cavalry looks for prey: a shaken line, a line it can take in the flank, a battery
  // left alone; horse meets horse that comes close. A charge is settled on contact in
  // expectation: the target breaks if the measured chance is better than even, and each side
  // loses the measured men for the regiment's size. Horse that has charged rests a while.
  static horse(S, live, dt) {
    const C = FC.cav;
    // A square breaks again once no horse of his is near.
    for (const u of live) {
      if (u.form !== 'square' || u.fixedForm) continue;
      if (!live.some((e) => e.side !== u.side && e.cat === 'cav' && !e.rout && dist2(e.x, e.z, u.x, u.z) < 70 * 70)) { u.form = 'line'; u.formT = 4; }
    }
    for (const u of live) {
      if (u.cat !== 'cav' || u.rout) continue;
      if (u.cdT > 0) { u.cdT -= dt; continue; }
      if (u.mor < 44) continue;
      // Horse meets horse.
      let foe = null, fd = 1e9;
      for (const e of live) if (e.cat === 'cav' && e.side !== u.side && !e.rout) { const d = fcHyp(e.x - u.x, e.z - u.z); if (d < fd) { fd = d; foe = e; } }
      if (foe && fd < 40) { Forecast.melee(u, foe); continue; }
      let best = null, bp = 0.5, kind = null;
      for (const e of live) {
        if (e.side === u.side || e.rout || e.cat === 'cav') continue;
        const d = fcHyp(e.x - u.x, e.z - u.z);
        if (d > C.reach) continue;
        let k;
        if (e.cat === 'art') {
          if (live.some((f) => f.side === e.side && f.cat === 'inf' && !f.skirm && dist2(f.x, f.z, e.x, e.z) < 30 * 30)) continue;
          k = 'battery';
        } else if (e.form === 'square') continue;
        // From more than 1.3 rad off its front (cos 1.3 = 0.267): a flank.
        else if ((u.x - e.x) * Math.sin(e.dir) + (u.z - e.z) * Math.cos(e.dir) < 0.267 * d) k = 'flank';
        else k = e.mor <= 50 || e.formT > 0 ? 'shaken' : 'steady';
        if (C[k].p >= bp) { bp = C[k].p; best = e; kind = k; }
      }
      if (!best) continue;
      // Infantry charged forms square, as the General orders it, if it can: not fixed in its
      // formation and not engaged with our foot close by. The charge is then called off.
      if (best.cat === 'inf' && !best.fixedForm && !live.some((f) => f.side === u.side && f.cat === 'inf' && !f.skirm && dist2(f.x, f.z, best.x, best.z) < 40 * 40)) {
        best.form = 'square'; best.charged = true; u.cdT = 10;
        continue;
      }
      const dx = best.x - u.x, dz = best.z - u.z, d = fcHyp(dx, dz), step = Math.min(d, u.sp * C.gallop * dt);
      // On the very spot of its prey (units of the forecast have no bodies to keep them apart)
      // there is no direction to ride in: it is in contact already, and afterwards falls back
      // the way it came, which is the way it faces.
      const ux = d > 1e-6 ? dx / d : Math.sin(u.dir), uz = d > 1e-6 ? dz / d : Math.cos(u.dir);
      u.x += ux * step; u.z += uz * step; if (d > 1e-6) u.dir = Math.atan2(dx, dz);
      u.charged = true;
      if (d - step > C.contact) continue;
      const r = C[kind], k = u.n / 20;
      best.n = Math.max(0, best.n - r.t * k);
      u.n = Math.max(0, u.n - r.c * clamp(best.n / (best.cat === 'art' ? 15 : 46), 0.5, 1.5));
      if (r.p >= 0.5) {
        best.rout = true;
        if (best.cat === 'art') best.guns = 0;
      } else { u.mor -= 20; best.mor -= 8; }
      u.cdT = C.rest;
      u.x -= ux * 20; u.z -= uz * 20;
    }
  }
  // Horse against horse, by weight: men, quality and nerve. The loser rides off broken.
  static melee(a, b) {
    const w = (u) => u.n * u.melee * (0.5 + Math.max(0, u.mor) / 100) / u.armour;
    const wa = w(a), wb = w(b), win = wa >= wb ? a : b, lose = win === a ? b : a;
    lose.n *= 0.75; win.n *= 0.9; lose.rout = true; win.cdT = FC.cav.rest;
  }
  // A bayonet charge settled as in M7, in expectation: the closing volley, then nerve against
  // nerve. A charge from the flank keeps its momentum; one against steady men falters.
  static shock(S, a, d, calib) {
    if (a.done['shock' + d.id]) return;
    if (a.done === FC.none) a.done = {};
    a.done['shock' + d.id] = true;
    const frontal = Math.abs(angDiff(d.dir, Math.atan2(a.x - d.x, a.z - d.z))) < 1.3;
    const steady = frontal && d.mor > 35 && d.form !== 'skirmish';
    if (steady) {
      const volley = d.n * FC.musket * fcFall(10, d.range || 37) * 3;
      a.n -= Math.min(a.n, volley);
      a.mor -= 6 + (40 * volley) / Math.max(1, a.n);
    }
    // Walls and houses hold a charge as they hold off fire.
    const p = clamp(0.5 + (a.mor - d.mor) / 40 - (steady ? 0.15 : 0) + (frontal ? 0 : 0.3) - (1 - (d.cover || 1)) * 0.3 + (calib.assault || 0), 0.1, 0.92);
    d.mor -= 34 * p; a.mor -= 14 * (1 - p);
    if (d.mor < 26 || p > 0.6) { d.rout = d.mor < 26 || d.rout; if (!d.rout) { d.x -= Math.sin(d.dir) * 18; d.z -= Math.cos(d.dir) * 18; } }
    if (p < 0.5) { a.task = { k: 'hold' }; a.x -= Math.sin(a.dir) * 18; a.z -= Math.cos(a.dir) * 18; }
  }
  // How good the position is for `side`: places held (worth more as nightfall nears), combat
  // power left on each side weighted by nerve, an army broken or not, the reserve still in hand.
  static value(S, side) {
    const left = Math.max(0, S.limit - S.t), late = 1 - left / Math.max(1, S.limit);
    const objW = 40 + 80 * late;
    let v = 0;
    for (const o of S.objs) {
      const own = side === 0 ? -o.prog : o.prog;
      v += o.owner === side ? objW : o.owner === 1 - side ? -objW : own * objW * 0.5;
    }
    const pw = [0, 0];
    for (const u of S.units) {
      if (u.rout) { pw[u.side] += u.n * 0.15; continue; }
      pw[u.side] += u.n * (0.5 + Math.max(0, u.mor) / 100) * (u.cat === 'art' ? 2 : u.cat === 'cav' ? 1.6 : 1);
    }
    v += (pw[side] - pw[1 - side]) * 0.6;
    if (S.units.some((u) => u.side === side && u.guard && !u.rout && (!u.task || u.task.k === 'hold'))) v += 12;
    // The result of the battle comes before the position, and no position outweighs it: a
    // thousand for the field won or lost, with a fifth of the position (bounded) to rank one
    // victory above another. An army is beaten when it breaks, and the approach to that is a
    // slope, not a cliff that makes scores jump: over the last tenth of its strength above its
    // breaking point the position counts for less and less and the coming result for more and
    // more. Strength is reckoned as the game reckons it (Forecast.strength): against the army as
    // it took the field, the units already destroyed included, and against its own breaking
    // point (S.breakAt).
    const st = Forecast.strength(S), at = S.breakAt || [0.3, 0.3];
    const near = [0, 1].map((k) => clamp((at[k] + 0.1 - st[k]) / 0.1, 0, 1)), tie = 0.2 * clamp(v, -500, 500);
    // A result comes first however narrow: a win is worth 150 at the least and up to a thousand
    // with its margin, a defeat the same below nothing, and the position (a fifth of it, a
    // hundred at most) only ranks one win above another. No defeat is worth more than any win.
    if (S.over) return (S.over.winner === side ? 1 : -1) * (150 + 850 * S.over.margin) + tie;
    const m = Math.max(near[0], near[1]);
    return m > 0 ? v + (1000 * (near[1 - side] - near[side]) + tie - v) * m : v;
  }
}

// Arrival times, reckoned one way for the General (usable) and for the forecast (Plans.feasible):
// who can be in the fight at a place by when.
const Travel = {
  // An attacking battalion d paces from a place: the time to come within musket range of it
  // (35 paces) at a column's pace over average ground, and a few seconds more to form column
  // first on a long march.
  attack(d, speed, column) { const m = Math.max(0, d - 35); return m / (speed * 1.14 * 0.85) + (!column && m > 60 ? 4 : 0); },
  // A unit of his free to come to a place d paces off: the time to come within reach of it, in
  // column and by the best of the ground (his reserve is reckoned as coming as fast as it can:
  // measured, 146 paces to within 50 of the place in 39 to 40 s).
  support(d, speed) { return Math.max(0, d - 50) / (speed * (Travel.fight ? 1.14 : 0.9)); },
  // How long the fight for a place takes to decide once the attack is there. A battalion of his
  // that can come up within that time fights in it. (Measured, dev/wing.cjs: three battalions
  // went in at 22 s against two, his reserve a minute's march off was at the place at 40 s, and
  // the place was not taken in any of four battles. Counting only what could be there before
  // the attack arrived launched attacks that his supports then beat.)
  decide: 60,
  // What a battalion of his free to come counts for against an attack that can be there in tc
  // seconds: in full if it can be up in the first half of the fight, six tenths if in the
  // second half (it comes into a fight already going one way), nothing if later.
  weigh(t, tc) { return !Travel.fight ? (t <= tc ? 0.6 : 0) : t <= tc + Travel.decide / 2 ? 1 : t <= tc + Travel.decide ? 0.6 : 0; },
  // fight: the rule above (his supports reckoned at column pace and weighed by the fight's
  // length). Off, the older rule stands: six tenths for a battalion that can be up before the
  // bulk of the attack, at a slower pace. An experiment until its paired comparison is in
  // (MODELS.md, iteration 16).
  fight: false,
};

// Courses of action. A plan is a small record (kind, target place, flank, how many more
// battalions to draw in, whether the reserve goes) that `Plans.assign` turns into tasks for every
// unit of its side in the abstract battle, and General (ai.js) into orders for the real one.
const Plans = {
  ahead(side) { return side === 0 ? 1 : -1; },
  nearestObj(S, x, z) { let b = 0, bd = 1e12; S.objs.forEach((o, i) => { const d = dist2(o.x, o.z, x, z); if (d < bd) { bd = d; b = i; } }); return b; },
  // The courses open to `side` from S.
  candidates(S, side) {
    const out = [{ kind: 'hold' }];
    const theirs = S.objs.map((o, i) => i).filter((i) => S.objs[i].owner !== side);
    for (const i of theirs) {
      out.push({ kind: 'assault', o: i, mass: 0 }, { kind: 'assault', o: i, mass: 2 }, { kind: 'assault', o: i, mass: 2, reserve: true });
      for (const f of [-1, 1]) if (Plans.flankPoint(S, side, i, f)) out.push({ kind: 'turn', o: i, flank: f });
      for (const j of S.objs.map((o, k) => k)) if (j !== i) out.push({ kind: 'feint', o: i, f: j });
    }
    for (const i of S.objs.map((o, k) => k).filter((k) => S.objs[k].owner === side)) out.push({ kind: 'counter', o: i });
    return out;
  },
  // The replies we expect from the other side to a plan of ours, each with how likely we think
  // it (w) from the opponent model. He holds, reinforces the place threatened, counter-attacks
  // there, or strikes at a place of ours. Against a feint he may take the bait and reinforce the
  // place shown, or see through it and reinforce the place struck: which, is a belief about this
  // opponent (Opponent.baitP), not something assumed.
  replies(S, side, plan, opp) {
    const O = opp || new Opponent();
    const out = [{ kind: 'hold', w: O.weight('hold') }];
    if (plan.kind === 'feint') {
      const b = O.baitP(), wr = O.weight('reinforce');
      out.push({ kind: 'reinforce', o: plan.f, w: wr * b, bait: true }, { kind: 'reinforce', o: plan.o, w: wr * (1 - b) }, { kind: 'counter', o: plan.o, w: O.weight('counter') });
    } else if (plan.o !== undefined) out.push({ kind: 'reinforce', o: plan.o, w: O.weight('reinforce') }, { kind: 'counter', o: plan.o, w: O.weight('counter') });
    const mine = S.objs.map((o, i) => i).filter((i) => S.objs[i].owner !== side);
    if (mine.length) {
      // His best counter-stroke at a place of ours.
      const tgt = mine.reduce((a, i) => (Plans.weakness(S, side, i) > Plans.weakness(S, side, a) ? i : a));
      out.push({ kind: 'assault', o: tgt, mass: 0, w: O.weight('assault') });
    }
    return out;
  },
  // How weakly the place is held against `side` (the more, the better a target).
  weakness(S, side, i) {
    const o = S.objs[i];
    let mine = 0, theirs = 0;
    for (const u of S.units) if (!u.rout && dist2(u.x, u.z, o.x, o.z) < 70 * 70) (u.side === side ? (mine += u.n) : (theirs += u.n));
    return mine - theirs;
  },
  // The assembly point off the end of the enemy's line about place i on flank f, if it is open.
  flankPoint(S, side, i, f) {
    const o = S.objs[i], ah = Plans.ahead(side);
    const front = S.units.filter((u) => u.side !== side && !u.rout && u.cat !== 'cav' && !u.skirm && Math.abs((u.z - o.z) * ah) < 70);
    if (front.length < 1) return null;
    const end = front.reduce((a, u) => ((u.x - a.x) * f > 0 ? u : a));
    const x = end.x + f * 46, z = end.z - ah * 6;
    if (x < 15 || x > S.W - 15) return null;
    if (S.units.some((u) => u.side !== side && !u.rout && !u.skirm && u.cat !== 'art' && dist2(u.x, u.z, x, z) < 42 * 42)) return null;
    return [x, z];
  },
  // Turns a plan into tasks for every unit of `side` in S.
  assign(S, side, plan) {
    const my = S.units.filter((u) => u.side === side && !u.rout);
    for (const u of my) u.task = { k: 'hold' };
    if (!plan || plan.kind === 'hold') return;
    const ah = Plans.ahead(side), inf = my.filter((u) => u.cat === 'inf' && !u.skirm);
    // An army whose General has told the staff its order of battle attacks by it.
    const duty = S.duty && S.duty[side] && ['assault', 'turn', 'feint'].includes(plan.kind) ? S.duty[side].of(plan) : null;
    if (duty) { Plans.byDuty(S, side, plan, my, inf, duty); return; }
    // Places of ours the enemy threatens keep holders, as the General keeps them (ai.js plan): enough
    // weight to meet the threat, at least one battalion. The threat is his weight on the place and,
    // at half, within a couple of minutes' march of it (the forecast does not know which way his
    // troops are heading, which the General reads from their marching). Unless the plan is about
    // that place.
    const wt = (u) => u.n * (0.3 + 0.7 * Math.max(0, u.mor) / Math.max(1, u.maxMor0)) * (u.cat === 'art' ? 0 : u.cat === 'cav' ? 1.3 : 1);
    const keep = new Set();
    S.objs.forEach((o, i) => {
      if (o.owner !== side || i === plan.o) return;
      let threat = 0;
      for (const u of S.units) {
        if (u.side === side || u.rout) continue;
        const d2 = dist2(u.x, u.z, o.x, o.z);
        if (d2 < 55 * 55) threat += wt(u); else if (d2 < 115 * 115) threat += wt(u) * 0.5;
      }
      if (!threat) return;
      let w = 0;
      while (w === 0 || w < threat * 0.85) {
        const h = inf.filter((u) => !keep.has(u)).sort((a, b) => dist2(a.x, a.z, o.x, o.z) - dist2(b.x, b.z, o.x, o.z))[0];
        if (!h) break;
        keep.add(h); w += wt(h);
      }
    });
    const free = inf.filter((u) => !keep.has(u) && !u.guard);
    const res = inf.find((u) => u.guard);
    const o = plan.o !== undefined ? S.objs[plan.o] : null;
    const byDist = (x, z) => free.slice().sort((a, b) => dist2(a.x, a.z, x, z) - dist2(b.x, b.z, x, z));
    const guns = (x, z) => Plans.guns(my, x, z);
    if (plan.kind === 'assault' || plan.kind === 'turn') {
      // The battalions whose sector faces the place, and as many more as the plan draws in.
      const facing = free.filter((u) => Plans.nearestObj(S, u.x, u.z) === plan.o);
      const n = Math.max(2, facing.length) + (plan.mass || 0);
      const att = byDist(o.x, o.z).slice(0, n);
      // An attack the General would put off for want of odds: they stand at their start line.
      // The reserve sent with the attack keeps the attack's timetable, as it does on the field
      // (frame): behind the attack while it waits, in with it when it goes.
      const grp = att.concat(plan.reserve && res ? [res] : []);
      if (!FC.release && !Plans.feasible(S, side, plan.o, grp)) {
        for (const u of grp) u.task = { k: 'wait', x: o.x, z: o.z, until: Infinity };
        guns(o.x, o.z);
        return;
      }
      if (plan.kind === 'turn') {
        const p = Plans.flankPoint(S, side, plan.o, plan.flank);
        // The two battalions furthest back go round; the rest wait for them, then all go in. A
        // brigade already on its way round for this place carries on from where it is.
        const going = my.filter((u) => u.brig && u.brig.o === plan.o);
        const turners = going.length ? going : att.slice().sort((a, b) => (a.z - b.z) * ah).slice(0, 2);
        for (const u of turners) {
          const b = u.brig, q = b ? b.asm : p;
          if (b && b.state !== 'assemble') { S.flags = S.flags || {}; S.flags.turned = true; u.task = { k: 'go', x: o.x, z: o.z, attack: true }; }
          else u.task = Plans.round(u, q, o);
        }
        for (const u of grp) if (!turners.includes(u)) u.task = { k: 'wait', x: o.x, z: o.z, until: S.t + 150, flag: 'turned', odds: true };
      } else {
        // The attack keeps the General's timetable: while his preparation runs (the guns at work,
        // the battalions staging), they stand at the start line; then they go in. S.prep[side] is
        // the preparation still to run, set by the General who asks (0: go now).
        const prep = (S.prep && S.prep[side]) || 0;
        for (const u of grp) u.task = prep > 0 || FC.release ? { k: 'wait', x: o.x, z: o.z, until: S.t + prep, odds: true } : { k: 'go', x: o.x, z: o.z, attack: true };
      }
      guns(o.x, o.z);
      return;
    }
    if (plan.kind === 'feint') {
      // Two battalions and the guns make a show at f, standing just out of musket range: a
      // demonstration threatens without committing, so the enemy must answer it but cannot
      // destroy it. After a minute the rest strike at o.
      const f = S.objs[plan.f];
      const show = byDist(f.x, f.z).slice(0, 2);
      for (const u of show) u.task = { k: 'pin', x: f.x, z: f.z, r: 55 };
      // The strike is the weight a direct assault with the same mass would have, no more: the
      // feint's only advantage is deception.
      const facing = free.filter((u) => !show.includes(u) && Plans.nearestObj(S, u.x, u.z) === plan.o);
      const strike = byDist(o.x, o.z).filter((u) => !show.includes(u)).slice(0, Math.max(2, facing.length) + 2);
      for (const u of strike) u.task = { k: 'wait', x: o.x, z: o.z, until: S.t + 60, odds: true };
      guns(f.x, f.z);
      return;
    }
    if (plan.kind === 'counter' || plan.kind === 'reinforce') {
      // Everything free goes to the place (a reinforcement) or the reserve and the nearest
      // battalion strike at whoever comes on to it (a counter-attack).
      if (plan.kind === 'reinforce') for (const u of free) u.task = { k: 'go', x: o.x, z: o.z, attack: false };
      else {
        const c = byDist(o.x, o.z).slice(0, 1).concat(res ? [res] : []);
        for (const u of c) u.task = { k: 'wait', x: o.x, z: o.z, until: S.t + 30 };
      }
    }
  },
  // The march of a battalion round a flank to the assembly point q, to go in on place o from
  // there. It goes out to the flank at its own depth first and then forward, as the General's
  // column is routed round out of reach of his muskets (planTurn), not straight across his front.
  round(u, q, o) {
    const t = { k: 'go', x: q[0], z: q[1], then: 'turned', next: [o.x, o.z] };
    return !FC.assemble || Math.abs(u.x - q[0]) < 12 ? t : { ...t, z: u.z, via: [[q[0], q[1]]] };
  },
  // The batteries out of reach of (x, z) drive up to within two thirds of their range of it.
  guns(my, x, z) {
    for (const g of my) {
      if (g.cat !== 'art') continue;
      const d = fcHyp(g.x - x, g.z - z);
      if (d > g.range * 0.8) { const k = (d - g.range * 0.65) / d; g.task = { k: 'go', x: g.x + (x - g.x) * k, z: g.z + (z - g.z) * k }; }
    }
  },
  // An attacking plan for an army whose General has told the staff its order of battle
  // (General.dutyTable): every battalion does in the forecast what it would be given to do on
  // the field under this plan. The first line pins the enemy at his other places from musket
  // range and holds our own, the battalions facing the place and those drawn in to it attack,
  // the second line behind them follows, two battalions of the second line go round the flank
  // if the plan turns it, and the reserve goes if the plan sends it. What the commander weighs
  // is then the battle his army would fight, not a likeness of it in which the nearest
  // battalions attack and the rest of the line stands still.
  byDuty(S, side, plan, my, inf, duty) {
    const o = S.objs[plan.o], res = inf.find((u) => u.guard), att = [], turners = [];
    for (const u of inf) {
      if (u.brig && u.brig.o === plan.o) { turners.push(u); continue; }
      const d = duty.get(u.id);
      if (!d) continue;
      if (d.kind === 'turn') turners.push(u);
      else if (d.kind === 'assault') att.push(u);
      else if (d.kind === 'pin') u.task = { k: 'pin', x: d.x, z: d.z, r: 6 };
    }
    const f = plan.kind === 'feint' && S.objs[plan.f] ? S.objs[plan.f] : o;
    // The reserve sent with the attack keeps the attack's timetable, as it does on the field
    // (frame): behind the centre of the attack while the guns prepare or the turning column is
    // still on its way, and in on the place when the columns go.
    if (plan.reserve && res && !att.includes(res) && !turners.includes(res)) att.push(res);
    const all = att.concat(turners);
    if (!all.length) { Plans.guns(my, f.x, f.z); return; }
    // An attack the General would put off for want of odds: they stand at their start line.
    if (!FC.release && !Plans.feasible(S, side, plan.o, all)) {
      for (const u of all) u.task = { k: 'wait', x: o.x, z: o.z, until: Infinity };
      Plans.guns(my, o.x, o.z);
      return;
    }
    const p = plan.kind === 'turn' ? Plans.flankPoint(S, side, plan.o, plan.flank) : null;
    if (plan.kind === 'turn' && turners.length && (p || turners.every((u) => u.brig))) {
      // The battalions going round carry on from where they are, the rest wait for them.
      for (const u of turners) {
        const b = u.brig, q = b ? b.asm : p;
        if (b && b.state !== 'assemble') { S.flags = S.flags || {}; S.flags.turned = true; u.task = { k: 'go', x: o.x, z: o.z, attack: true }; }
        else u.task = Plans.round(u, q, o);
      }
      for (const u of att) u.task = { k: 'wait', x: o.x, z: o.z, until: S.t + 150, flag: 'turned', odds: true };
    } else {
      // The General's timetable: the attack stands at its start line while his preparation runs
      // (S.prep), or for a minute while the show is made at the other place, then goes in.
      const prep = (S.prep && S.prep[side]) || 0, until = plan.kind === 'feint' ? S.t + 60 : prep > 0 ? S.t + prep : 0;
      for (const u of att.concat(turners)) u.task = until || FC.release ? { k: 'wait', x: o.x, z: o.z, until: until || S.t, odds: true } : { k: 'go', x: o.x, z: o.z, attack: true };
    }
    Plans.guns(my, f.x, f.z);
  },
  // Every form an assault on place o can take (how many drawn in, from which side, with the
  // reserve or without): the whole space the refinements move in.
  forms(o) {
    const out = [];
    for (const reserve of [false, true]) for (let mass = 0; mass <= 3; mass++) for (const from of mass ? [0, -1, 1] : [0]) {
      const q = { kind: 'assault', o, mass };
      if (from) q.from = from;
      if (reserve) q.reserve = true;
      out.push(q);
    }
    return out;
  },
  // Whether the General would go in (ai.js operation, usable): our attack group's weight against
  // the enemy on the place and, at 0.6, his troops free to come to it (not pinned by our foot,
  // not holding a place of his own). Short of 1.1 to 1 the attack is put off, and the forecast
  // must not count on it.
  feasible(S, side, oi, att) {
    const o = S.objs[oi], wt = (u) => u.n * (0.3 + 0.7 * Math.max(0, u.mor) / Math.max(1, u.maxMor0)) * (u.cat === 'art' ? 2 : u.cat === 'cav' ? 1.3 : 1);
    const ours = att.reduce((a, u) => a + wt(u), 0);
    // When the bulk of the attack can be there (the middle arrival), as the General reckons it:
    // a battalion of his that cannot come up before the fight there is decided does not count.
    const ts = att.map((u) => Travel.attack(fcHyp(u.x - o.x, u.z - o.z), u.sp, u.form === 'column')).sort((a, b) => a - b), tc = ts.length ? ts[ts.length >> 1] : 0;
    let theirs = 0;
    for (const e of S.units) {
      if (e.side === side || e.rout || e.cat === 'cav') continue;
      const d2 = dist2(e.x, e.z, o.x, o.z);
      if (d2 < 55 * 55) { theirs += wt(e); continue; }
      const k = d2 > 160 * 160 ? 0 : Travel.weigh(Travel.support(Math.sqrt(d2), e.sp), tc);
      if (!k) continue;
      const pinned = S.units.some((u) => u.side === side && u.cat === 'inf' && !u.rout && dist2(u.x, u.z, e.x, e.z) < 50 * 50);
      const holding = S.objs.some((q, j) => j !== oi && dist2(q.x, q.z, e.x, e.z) < 50 * 50);
      if (!pinned && !holding) theirs += wt(e) * k;
    }
    return ours >= theirs * 1.1;
  },
  // The follow-ups open to us halfway through a forecast.
  follow(S, side, plan, f) {
    if (f === 'carry') return;
    const my = S.units.filter((u) => u.side === side && !u.rout);
    if (f === 'break') for (const u of my) if (u.task && u.task.attack) u.task = { k: 'hold' };
    if (f === 'reserve' && plan.o !== undefined) {
      const o = S.objs[plan.o], res = my.find((u) => u.guard);
      if (res) res.task = { k: 'go', x: o.x, z: o.z, attack: true };
    }
  },
  key(p) { return p ? [p.kind, p.o, p.f, p.flank, p.mass, p.from ? (p.from < 0 ? 'W' : 'E') : '', p.reserve ? 'R' : ''].filter((v) => v !== undefined && v !== '').join(':') : 'none'; },
  // The refinements of an assault: the same attack with one battalion more or fewer drawn in to
  // it, or with the battalions drawn in taken from the line to the west of the place only, or to
  // the east only (from). These are the changes of allocation that keep the order of battle: a
  // neighbour joins the attack or stays where it is, and nobody crosses anybody's front.
  // `held` is the concentration the army has already made at a place ({ o, n, from }): battalions
  // once drawn in stay with the attack, so a refinement that would thin it, or would only change
  // the side it was drawn from, could not be carried out and is not offered. A larger one draws
  // its further battalions from the side it names.
  variants(p, held = null) {
    if (!p || p.kind !== 'assault') return [];
    const h = held && held.o === p.o ? held : null, out = [];
    // (A plan that asks for less than has been drawn in already is, in effect, the concentration
    // as it stands, and is refined from there.)
    const under = h && (p.mass || 0) <= h.n, m = under ? h.n : p.mass || 0, f = under ? h.from || 0 : p.from || 0;
    const add = (mass, from) => {
      if (mass < 0 || mass > 3 || (mass === m && from === f)) return;
      if (h && (mass < h.n || (mass === h.n && (from || 0) !== (h.from || 0)))) return;
      const q = { kind: 'assault', o: p.o, mass };
      if (from && mass) q.from = from;
      if (p.reserve) q.reserve = true;
      out.push(q);
    };
    add(m - 1, m - 1 > 0 ? f : 0); add(m + 1, f);
    if (m > 0) for (const s of [-1, 1, 0]) add(m, s);
    return out;
  },
};

// What we believe of the opponent: how he answers a threat to one of his places, and whether he
// takes the bait of a feint. Counts of distinct episodes on a prior, relaxing toward the prior
// without fresh evidence, so that one episode does not label him for the rest of the battle.
class Opponent {
  constructor() {
    this.prior = { hold: 1.4, reinforce: 1.4, counter: 0.6, assault: 0.6 }; this.c = { ...this.prior };
    this.bait0 = [1, 1]; this.bait = [1, 1];
  }
  observe(kind) {
    for (const k in this.c) this.c[k] = this.prior[k] + (this.c[k] - this.prior[k]) * 0.9;
    this.c[kind] = (this.c[kind] || 0) + 1;
  }
  observeBait(taken) {
    for (const i of [0, 1]) this.bait[i] = this.bait0[i] + (this.bait[i] - this.bait0[i]) * 0.9;
    this.bait[taken ? 0 : 1] += 1;
  }
  weight(kind) { const tot = Object.values(this.c).reduce((a, v) => a + v, 0); return (this.c[kind] || 0) / tot; }
  baitP() { return this.bait[0] / (this.bait[0] + this.bait[1]); }
}

// The search: each plan of ours against each likely reply over the horizon, with our follow-up
// chosen at the halfway point. A plan's score blends its expected value (replies weighted by the
// opponent model) and its worst case; a cautious general leans on the worst case.
const Commander = {
  // Long enough for the slowest course on offer, a march round a flank, to play out: a short
  // horizon would always prefer the quick blow.
  horizon: 240,
  // What the forecast expects at a moment: our men and his, units broken, the places, and for a
  // plan against a place, who holds it.
  mark(S, side, plan) {
    const men = [0, 0], broken = [0, 0];
    for (const u of S.units) { if (u.rout) broken[u.side]++; else men[u.side] += u.n; }
    const o = plan && plan.o !== undefined ? S.objs[plan.o] : null;
    return { t: S.t, men, broken, owners: S.objs.map((q) => q.owner), owner: o ? o.owner : null, turnedT: S.flags && S.flags.turnedT };
  },
  // One reply to one plan played out over the horizon, with our follow-up chosen at the halfway
  // point (follow-ups that would change nothing are skipped). The value, and the course expected
  // under the follow-up chosen.
  playout(S0, side, plan, r, calib) {
    const S = Forecast.clone(S0);
    S.flags = {};
    Plans.assign(S, side, plan);
    Plans.assign(S, 1 - side, r);
    const s0 = FC.follow === 'rule' ? Commander.attackState(S, side, plan) : null;
    Forecast.run(S, Commander.horizon / 2, calib);
    const mid = Commander.mark(S, side, plan);
    const attacking = S.units.some((u) => u.side === side && !u.rout && u.task && u.task.attack);
    const reserve = plan.o !== undefined && S.units.some((u) => u.side === side && u.guard && !u.rout && !(u.task && u.task.attack));
    let v = -1e9, end = null, fol = 'carry';
    const only = s0 ? Commander.followRule(S, side, plan, s0, attacking, reserve) : null;
    for (const f of ['carry', 'break', 'reserve']) {
      if ((f === 'break' && !attacking) || (f === 'reserve' && !reserve) || (only && f !== only)) continue;
      const S2 = Forecast.clone(S);
      Plans.follow(S2, side, plan, f);
      Forecast.run(S2, Commander.horizon / 2, calib);
      const w = Forecast.value(S2, side);
      if (w > v) { v = w; end = Commander.mark(S2, side, plan); fol = f; }
    }
    return { v, mid, end, fol };
  },
  // The attack on a plan's place as the General's rules look at it: the weight of those of ours
  // who are attacking it and their mean nerve, and his weight about the place (within 55 paces)
  // and its mean nerve.
  attackState(S, side, plan) {
    const o = plan.o !== undefined ? S.objs[plan.o] : null;
    if (!o) return null;
    const wt = (u) => u.n * (0.3 + 0.7 * Math.max(0, u.mor) / Math.max(1, u.maxMor0));
    let w = 0, m = 0, n = 0, e = 0, em = 0, en = 0;
    for (const u of S.units) {
      if (u.rout) continue;
      if (u.side === side) { if (u.cat === 'inf' && u.task && (u.task.attack || u.task.k === 'wait' || u.task.next)) { w += wt(u); m += u.mor * u.n; n += u.n; } }
      else if (u.cat !== 'cav' && dist2(u.x, u.z, o.x, o.z) < 55 * 55) { e += wt(u); em += u.mor; en++; }
    }
    return { w, mor: n ? m / n : 100, e, emor: en ? em / en : 100 };
  },
  // What the General would do halfway through, by his own rules (ai.js operation and
  // commitReserve). Break the attack off when the assault group is down to 55% of its weight or
  // its nerve is under 40 while he still has six tenths of his weight at the place (repulsed).
  // Send in the reserve when his men at the place are wavering (nerve under 55) or he is giving
  // way (his weight there under 35% of what it was). Otherwise carry on.
  followRule(S, side, plan, s0, attacking, reserve) {
    const now = Commander.attackState(S, side, plan);
    if (!now || !s0) return 'carry';
    if (attacking && (now.w < s0.w * 0.55 || now.mor < 40) && now.e > s0.e * 0.6) return 'break';
    if (reserve && attacking && (now.emor < 55 || now.e < s0.e * 0.35)) return 'reserve';
    return 'carry';
  },
  // A plan's score from its replies: expected value under the opponent model blended with the
  // worst case, a cautious general leaning on the worst case. Carries the course expected under
  // the likeliest reply.
  score(plan, rows, caution) {
    const tw = rows.reduce((a, [r]) => a + r.w, 0) || 1;
    const E = rows.reduce((a, [r, o]) => a + o.v * r.w, 0) / tw, worst = Math.min(...rows.map(([, o]) => o.v));
    const likely = rows.reduce((a, x) => (x[0].w > a[0].w ? x : a));
    return { plan, score: (1 - caution) * E + caution * worst, E, worst, replies: rows.map(([r, o]) => [r.kind + (r.bait ? '(bait)' : ''), Math.round(o.v)]), expect: { reply: likely[0].kind, mid: likely[1].mid, end: likely[1].end } };
  },
  evaluate(S0, side, plan, opp, calib, caution) {
    const rows = Plans.replies(S0, 1 - side, plan, opp).map((r) => [r, Commander.playout(S0, side, plan, r, calib)]);
    return Commander.score(plan, rows, caution);
  },
  // The staff's work as a job done a few playouts at a time (work), so that a General can spread
  // a consultation over many turns; result ranks the plans once it is done. It goes in two
  // passes: every plan against his holding fast, then the best few (and the plan in hand, keep)
  // against all his replies. A plan that does badly even when he does nothing is not worth
  // weighing against everything he might do.
  // It goes in three passes. First every plan against two of his replies: his holding fast, and
  // the reply that would hurt it most (his counter-attack at the place, or for a plan that
  // attacks nothing his stroke at a place of ours). A plan that looks well only while he does
  // nothing is thus found out before it is preferred to a sounder one. Then the best few (and
  // the plan in hand, keep) against the rest of his replies. Then the refinements of the best
  // plan (Plans.variants), each against all his replies.
  job(S, side, opp, calib, caution, keep = null, best = 5, keepPlan = null) {
    const plans = Plans.candidates(S, side), reps = new Map();
    // The plan in hand is weighed again even when it is a refinement adopted earlier and not one
    // of the standing courses, while its place is still to be taken.
    if (keepPlan && keepPlan.o !== undefined && S.objs[keepPlan.o] && S.objs[keepPlan.o].owner !== side && !plans.some((p) => Plans.key(p) === Plans.key(keepPlan))) plans.push({ ...keepPlan });
    for (const p of plans) reps.set(p, Plans.replies(S, 1 - side, p, opp));
    const tasks = [];
    for (const p of plans) {
      const r = reps.get(p), hard = r.find((q) => q.kind === 'counter') || r[r.length - 1];
      tasks.push([p, r[0]]);
      if (hard !== r[0]) tasks.push([p, hard]);
    }
    return { S, side, opp, calib, caution, plans, reps, tasks, i: 0, pass: 1, keep, best, rows: new Map() };
  },
  work(J, n = 1) {
    while (n-- > 0) {
      if (J.i >= J.tasks.length) {
        if (J.pass === 3) break;
        J.i = 0; J.tasks = [];
        if (J.pass === 1) {
          // The second pass: the plans worth weighing, by their score against the two replies
          // tried so far, against the rest of his replies.
          J.pass = 2;
          const v = (p) => Commander.score(p, J.rows.get(p), J.caution).score;
          const top = J.plans.slice().sort((a, b) => v(b) - v(a)).slice(0, J.best);
          const kp = J.keep && J.plans.find((p) => Plans.key(p) === J.keep);
          if (kp && !top.includes(kp)) top.push(kp);
          J.plans = top;
          for (const p of top) { const done = new Set(J.rows.get(p).map(([r]) => r)); for (const r of J.reps.get(p)) if (!done.has(r)) J.tasks.push([p, r]); }
        } else {
          // The third pass: the refinements of the best plan, each against all his replies.
          J.pass = 3;
          const have = new Set(J.plans.map((p) => Plans.key(p)));
          for (const q of Plans.variants(Commander.result(J)[0].plan, J.S.held && J.S.held[J.side])) {
            if (have.has(Plans.key(q))) continue;
            q.refined = true;
            J.reps.set(q, Plans.replies(J.S, 1 - J.side, q, J.opp));
            J.plans.push(q);
            for (const r of J.reps.get(q)) J.tasks.push([q, r]);
          }
        }
        n++;
        continue;
      }
      const [p, r] = J.tasks[J.i++];
      if (!J.rows.has(p)) J.rows.set(p, []);
      J.rows.get(p).push([r, Commander.playout(J.S, J.side, p, r, J.calib)]);
    }
    return J.pass === 3 && J.i >= J.tasks.length;
  },
  // (A refinement must beat the plan it refines clearly, by twelve points: the forecast is
  // jumpy near the breaking points of units, and a search that tries many small changes of
  // one plan would otherwise pick the luckiest reading, not the best allocation.)
  result(J) {
    return J.plans.filter((p) => J.rows.has(p)).map((p) => { const s = Commander.score(p, J.rows.get(p), J.caution); if (p.refined) s.score -= 12; return s; }).sort((a, b) => b.score - a.score);
  },
  // Keeps the current plan unless the best new one beats it by the switching cost: every change of
  // plan costs marching, re-forming and lost preparation, so small gains are not worth it.
  adopt(current, ranked, cost = 25) {
    if (!ranked.length) return current;
    if (!current) return ranked[0];
    const now = ranked.find((r) => Plans.key(r.plan) === Plans.key(current.plan));
    if (now && ranked[0].score < now.score + cost) return now;
    return ranked[0];
  },
  // A bounded correction of one of the forecast's own estimates from an error: new = old +
  // rate * (observed ratio - 1), held within limits so one bad episode cannot wreck it.
  calibrate(calib, key, predicted, observed, rate = 0.3) {
    if (key === 'march') calib.march = clamp(calib.march * (1 + rate * (predicted / Math.max(1, observed) - 1)), 0.7, 1.3);
    if (key === 'assault') calib.assault = clamp(calib.assault + rate * 0.2 * (observed - predicted), -0.2, 0.2);
    // Our losses (loss) or his (kill) against the forecast's, as a multiplier on the fire each
    // side takes, moved a little way (in ratio) toward what was seen, and bounded.
    if (key === 'loss' || key === 'kill') calib[key] = clamp((calib[key] || 1) * Math.pow(clamp(observed / Math.max(0.01, predicted), 0.4, 2.5), rate), 0.4, 2.5);
    return calib;
  },
  // Ranks the plans open to `side`; the first is the choice.
  choose(S, side, opp, calib, caution, best = 99) {
    const J = Commander.job(S, side, opp, calib, caution, null, best);
    Commander.work(J, 1e9);
    return Commander.result(J);
  },
};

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
  constructor(sim, side) {
    this.sim = sim; this.side = side; this.t = 0;
    this.front = side === 0 ? 1 : -1;
    // Temper: near 0 a cautious general, near 1 a bold one.
    this.bold = 0.15 + 0.7 * sim.rand();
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
    this.caution = 0.5 - 0.4 * this.bold;
    this.cplan = null; this.job = null; this.consultT = 0; this.episode = null; this.plans = [];
    // Attacks that failed at each place (put off, beaten off, stalled, or not taken when the plan
    // said it would be), fading over some minutes.
    this.fails = new Map();
  }
  update(dt) {
    this.t -= dt;
    // The staff works between orders: one forecast every four steps of the battle (about an
    // eighth of a second), so a consultation costs a few ms in a frame now and then rather than a
    // stall every turn. Counted in steps, so a battle replays the same.
    this.stepN = (this.stepN || 0) + 1;
    if (this.job && this.stepN % 4 === 0) Commander.work(this.job, 1);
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
  // Fighting weight of a unit: men, scaled by nerve. A battery counts for its guns, not its crews.
  weight(u) {
    if (u.routing || u.gone) return 0;
    return u.alive * (0.3 + (0.7 * u.morale) / u.T.morale) * (u.cat === 'cav' ? 1.3 : u.cat === 'art' ? 2 : 1);
  }
  q(o) { return this.obj.find((x) => x.o === o); }
  // Sends the reserve on a task: to go in with the attack on o, or to hold o. From then on the
  // order of battle gives it a place for that task (frame), and it is no longer in reserve.
  commit(r, role, o, text) {
    r.ai.committed = true; r.ai.role = role; r.goal = o;
    r.ai.sent = { role, o, until: this.sim.time + 90 };
    // An order to the reserve is a decision: its new place is taken at once, not after the
    // pause that keeps a place from changing on a passing estimate.
    r.ai.slotC = null; r.ai.slotP = null;
    if (text) this.say(text);
  }
  // The task the reserve was sent on, while it stands: an attack on a place that is still the
  // main effort, or the holding of a place of ours for as long as it is threatened and a minute
  // more. After that it is an ordinary battalion of the line.
  sentOn(u) {
    const s = u.ai && u.ai.sent;
    if (!s) return null;
    let ok;
    if (s.role === 'assault') ok = this.posture !== 'defensive' && !!this.op && this.op.o === s.o;
    else {
      const q = this.q(s.o);
      if (q && q.threat > 0) s.until = this.sim.time + 60;
      ok = s.o.owner === this.side && this.sim.time < s.until;
    }
    if (!ok) u.ai.sent = null;
    return ok ? s : null;
  }
  // The battalion kept back as the army's reserve, while it is still uncommitted.
  reserveUnit() {
    if (this.resU === undefined) this.resU = this.mine.find((u) => this.formed(u) && (u.type === 'guard' || /Guard/.test(u.kind))) || null;
    const r = this.resU;
    return r && !r.gone && !r.routing && !r.ai.committed ? r : null;
  }
  isReserve(u) { return u === this.resU && !u.ai.committed; }
  // Where the fighting that matters is: the main effort, or else the objective of ours most threatened.
  focusPoint() {
    const op = this.op;
    if (op && op.feint && op.phase === 'prepare' && this.sim.time < op.feintT) return op.feint;
    if (op && op.phase !== 'repulsed') return op.o;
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
    if (line.length) { this.minX = Math.min(...line.map((u) => u.x)); this.maxX = Math.max(...line.map((u) => u.x)); }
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
    for (const e of this.foes) {
      if (e.routing || e.gone) continue;
      let range, f;
      if (e.cat === 'art') { if (e.form !== 'deployed') continue; range = e.T.range; f = e.guns.length * (e.T.power || 1) * 2; }
      else if (e.cat === 'inf') { range = e.T.range; f = e.alive * (e.T.acc || 0.12) * (e.form === 'skirmish' ? 0.6 : 1) * 0.35; }
      else { if (e.winded > 0) continue; range = 55; f = this.weight(e) * 0.05; }
      const i0 = clamp(((e.x - range) / RC) | 0, 0, cw - 1), i1 = clamp(((e.x + range) / RC) | 0, 0, cw - 1);
      const j0 = clamp(((e.z - range) / RC) | 0, 0, ch - 1), j1 = clamp(((e.z + range) / RC) | 0, 0, ch - 1);
      const key = R.cell(e.x, e.z) * 4 + (e.garrison ? 1 : 0);
      let vis = cache.get(e.id);
      if (!vis || vis.key !== key) { vis = { key, v: new Int8Array(cw * ch) }; cache.set(e.id, vis); }
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = i * RC + RC / 2, z = j * RC + RC / 2, dd = Math.hypot(x - e.x, z - e.z);
        if (dd > range) continue;
        const id = j * cw + i;
        if (e.cat !== 'cav' && dd > 8) {
          if (!vis.v[id]) vis.v[id] = sim.los(e, { x, z }) ? 1 : -1;
          if (vis.v[id] < 0) continue;
        }
        // Musketry falls away fast with range. A battery fires at its own rate wherever its
        // target stands in range, so against guns only time in their view, dead ground and
        // canister range count, not passing a little further off.
        let v = f * (1 - (e.cat === 'art' ? 0.2 : 0.6) * (dd / range));
        if (e.cat === 'inf' && e.form !== 'square' && Math.abs(angDiff(e.dir, Math.atan2(x - e.x, z - e.z))) > 1.2) v *= 0.35;
        if (e.cat === 'art' && e.T.canister && dd < e.T.canister) v *= 2.5;
        if (map.g[map.idx(x, z)] === G.WOOD) v *= 0.6;
        d[j * cw + i] += v;
      }
    }
    // Our own guns' ground: a march goes round a battery in action, not through it, and nobody
    // is posted among the guns.
    const own = new Set();
    for (const b of this.mine) {
      if (b.cat !== 'art' || b.form !== 'deployed' || b.routing || b.gone) continue;
      const c = Math.cos(b.dir), s = Math.sin(b.dir), hw = b.halfW + 3;
      for (let a = -hw; a <= hw; a += 2) for (let k = -9; k <= 6; k += 2) {
        const x = b.x + a * c + k * s, z = b.z - a * s + k * c;
        if (x >= 0 && z >= 0 && x < map.W && z < map.H) own.add(R.cell(x, z));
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
    if (this.danger && d > 8 && (!(u.form === 'line' && u.cat === 'inf' && d < 30) || this.gunsOnWay(u, tx, tz))) {
      // Guns and horse go through the intervals of the line, not through the battalions: for
      // their road, the ground our formed foot stands on (and is marching to) is marked costly.
      const un = u.cat === 'inf' ? null : this.stampFoot(u);
      const r = sim.router.route(u.cat, u.x, u.z, tx, tz, this.danger, care);
      if (un) for (const id of un) this.danger[id] -= 10;
      if (r && r.length) { pts = r; pts[pts.length - 1] = [tx, tz]; }
    }
    if (!pts) pts = [[tx, tz]];
    // Horse on a long, winding way rides in column and forms line again when it gets there: a
    // line of horse that wheels at every bend gets nowhere.
    if (u.cat === 'cav' && u.form === 'line' && pts.length > 2 && d > 40) sim.orderForm(u, 'column');
    sim.orderMove(u, pts, opt);
    u.ai.route = pts;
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
    let prep = guns ? 25 + 35 * (1 - this.bold) : 10;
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
    for (const u of this.mine) if (u.cat === 'art') u.ai.resite = true;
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
    let best = null, bv = 1e9;
    for (const e of this.foes) {
      if (e.routing || e.cat === 'cav' || dist2(e.x, e.z, o.x, o.z) > 60 * 60) continue;
      const v = e.morale + (e.form === 'skirmish' ? 40 : 0) + Math.hypot(e.x - o.x, e.z - o.z) * 0.3;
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
      return changed;
    }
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
    const q = this.q(op.o), def = this.defenders(op.o), grp = this.group(), now = sim.time;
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
      }
      const B = this.brigadeFor(op, 'turn');
      // Tempo: waiting has a price (the defender reinforces and recovers, the day runs out), so
      // the odds demanded ease from 1.4 to 1.1 over the minute after the preparation, and the
      // attack is put off only if even then it would go in outnumbered.
      // Under the commander's plan the forecast has weighed the attack, but the General still wants
      // superiority at the point (1.25 to 1, easing to 1.1): attacks at about even odds on open
      // ground were costly failures the forecast did not foresee (MODELS.md, iteration 10). A
      // put-off sends the commander back to his plans, and is remembered.
      const urgency = clamp((age - op.prepT) / 60, 0, 1), need = op.plan ? 1.25 - 0.15 * urgency : 1.4 - 0.3 * urgency;
      mark('staged', ready >= 0.7, op.prepT + 30, 'dropped');
      mark('guns', !def.n || def.morale <= op.def0 - 8 || shaken, op.prepT + 10, 'dropped');
      mark('turn', !B || B.state === 'ready' || B.state === 'withdraw', B ? B.deadline - op.t0 : 0, 'dropped');
      mark('odds', U.ours >= U.theirs * need || shaken, op.prepT + 60, U.ours >= U.theirs ? 'met' : 'failed');
      // Short of the odds, the reserve is brought up once, and then the attack is put off.
      if (R.odds === 'pending' && age > op.prepT + 30 && !op.reserveCalled) {
        const r = this.reserveUnit();
        if (r) {
          op.reserveCalled = true;
          this.commit(r, 'assault', op.o, `${r.name} brought up for the attack on ${op.o.name}`);
          this.note(op, 'odds', `reserve brought up, usable ${U.ours.toFixed(0)} against ${U.theirs.toFixed(0)}`);
          return true;
        }
      }
      if (R.odds === 'failed') {
        this.cost.set(op.o, (this.cost.get(op.o) || 0) + 25);
        this.failed(op.o);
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
      const stagedOk = ready >= 0.7 || R.staged === 'dropped';
      const settled = stagedOk && R.guns !== 'pending' && turnOk && R.odds === 'met' && U.ours >= U.theirs * need;
      const early = shaken && U.ours >= U.theirs * 0.8 && ready >= 0.5 && !(B && B.state === 'assemble' && now < B.deadline);
      // A preparation that has run on long past its time without the attack going in is stalled.
      if (!settled && !early && age > op.prepT + 100 && !(B && B.state === 'assemble')) {
        this.cost.set(op.o, (this.cost.get(op.o) || 0) + 20);
        this.failed(op.o);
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
      if (settled || early || (q.theirs < q.ours * 0.45 && ready >= 0.5)) {
        op.phase = 'assault'; op.t1 = now; op.w0 = grp.w; op.e0 = Math.max(q.theirs, 1);
        this.say(op.e0 < 25 ? `advances on ${op.o.name}` : `columns forward against ${op.o.name}`);
        this.note(op, 'assault', `${settled ? 'requirements met' : early ? 'defence shaken' : 'place nearly empty'}: usable ${U.ours.toFixed(0)} against ${U.theirs.toFixed(0)}, arrival spread ${Math.round(U.spread)} s`);
        if (B && B.state === 'ready') B.stage('attack', 'the turning column goes in on the flank');
        return true;
      }
    } else if (op.phase === 'assault') {
      const t = now - op.t1;
      // A place with next to nobody in it is simply occupied: there is no defence to break.
      if (op.e0 >= 25 && t > 8 && (q.theirs < op.e0 * 0.35 || (def.routing && q.theirs < q.ours * 0.6))) {
        op.phase = 'exploit'; op.t2 = now;
        this.say(`the enemy at ${op.o.name} is giving way`);
        return true;
      }
      if (t > 15 && (grp.w < op.w0 * 0.55 || grp.morale < 40) && q.theirs > op.e0 * 0.6) {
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
    const crisis = this.obj.filter((q) => q.o.owner === this.side && q.theirs > 25 && (q.theirs > q.ours * 1.1 + 10 || (q.o === ctr && q.theirs > q.ours * 0.6)))
      .sort((a, b) => (b.theirs - b.ours) - (a.theirs - a.ours))[0];
    if (crisis) { goal = crisis.o; role = 'hold'; text = `${r.name} sent to hold ${goal.name}`; }
    else if (op && op.phase === 'exploit') { goal = op.o; text = `${r.name} go in at ${op.o.name}`; }
    else if (op && op.phase === 'assault') {
      const t = sim.time - op.t1;
      if ((t > 50 - 25 * this.bold && this.defenders(op.o).morale < 55) || t > 120) { goal = op.o; text = `${r.name} thrown in at ${op.o.name}`; }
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
      for (const b of this.mine) {
        if (b.cat !== 'art' || b.routing || !free.size) continue;
        if (this.mine.some((o) => this.formed(o) && dist2(o.x, o.z, b.x, b.z) < 30 * 30)) continue;
        const c = ehorse.reduce((a, e) => (dist2(e.x, e.z, b.x, b.z) < dist2(a.x, a.z, b.x, b.z) ? e : a));
        if (dist2(c.x, c.z, b.x, b.z) > 130 * 130) continue;
        let u = null, bv = 1e9;
        for (const q of free) {
          if (q.ai.role === 'assault') continue;
          const v = Math.hypot(q.x - b.x, q.z - b.z) + (first.has(q) ? 40 : 0) - (was.get(q) === 'escort' ? 25 : 0);
          if (v < bv) { bv = v; u = q; }
        }
        if (!u || dist2(u.x, u.z, b.x, b.z) > 80 * 80) continue;
        const l = Math.hypot(c.x - b.x, c.z - b.z) || 1;
        const px = b.x + ((c.x - b.x) / l) * 10, pz = b.z + ((c.z - b.z) / l) * 10;
        detach(u, 'escort', { x: px, z: pz, dir: Math.atan2(c.x - px, c.z - pz), e: c });
      }
    }
    // Cavalry: the regiment nearest the fighting that matters strikes beside it, the other
    // watches the enemy horse.
    const fo = this.focusPoint();
    const cav = this.mine.filter((u) => u.cat === 'cav' && !u.routing);
    const ecav = this.foes.some((e) => e.cat === 'cav' && !e.routing);
    if (fo) cav.sort((a, b) => (dist2(a.x, a.z, fo.x, fo.z) - (a.ai.role === 'strike' ? 900 : 0)) - (dist2(b.x, b.z, fo.x, fo.z) - (b.ai.role === 'strike' ? 900 : 0)));
    cav.forEach((u, i) => { u.ai.role = i > 0 && ecav ? 'counter' : 'strike'; });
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
    return (guns ? 25 + 35 * (1 - this.bold) : 10) + 15;
  }
  // An attack on o has failed: remembered for some minutes (see think).
  failed(o) { if (o) this.fails.set(o, (this.fails.get(o) || 0) + 1); }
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
    if (this.eventPend && this.cplan && !this.job && sim.time > (this.sitT || 0) + 20) {
      if (sim.time < this.consultT) { this.consultT = 0; this.note(null, 'plan', 'looked at again: ' + this.eventPend); }
      this.eventPend = null;
    }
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
      const caution = clamp(this.caution + (held > lost ? 0.25 + 0.25 * late : 0), 0, 0.9);
      // The staff weighs each plan with the army's own order of battle under it.
      this.dutyTable(S);
      this.job = Commander.job(S, this.side, this.opp, this.calib, caution, this.cplan ? Plans.key(this.cplan.plan) : null, 5, this.cplan ? this.cplan.plan : null);
      this.job.t0 = sim.time;
    }
    if (!Commander.work(this.job, 0)) return;
    // What was weighed must still be open when the staff rises: a place taken or lost while it
    // sat closes the plans against it.
    const ranked = Commander.result(this.job).filter((r) => this.stillOpen(r.plan)), was = this.cplan;
    // Recent failures: an attack at a place that was put off, beaten off or stalled lately is
    // marked down by what that cost (this.cost, fading a little each turn), as the General marks
    // it down when he picks a target himself. The forecast alone would send him straight back.
    const O = sim.map.objectives;
    // Failed attacks are remembered longer: a place where attacks have failed is not tried again
    // without new means, each failure marking it down by 40 (fading by half in some four minutes).
    for (const [o, n] of this.fails) this.fails.set(o, n * Math.pow(0.5, (sim.time - (this.failT || sim.time)) / 240));
    this.failT = sim.time;
    for (const r of ranked) if (['assault', 'turn', 'feint'].includes(r.plan.kind)) r.score -= (this.cost.get(O[r.plan.o]) || 0) + 40 * (this.fails.get(O[r.plan.o]) || 0);
    ranked.sort((a, b) => b.score - a.score);
    // The next consultation in 45 s (at once if the plan goes off course): a commander who
    // reviews his plan every half minute changes it too often.
    this.job = null; this.consultT = sim.time + 45; this.sitT = sim.time;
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
    // Off course, a change is cheaper: the plan in hand has already failed its own forecast.
    let pick = Commander.adopt(was, ranked, was && was.off ? 8 : 25 + 0.1 * Math.abs(was ? was.score : 0));
    if (!pick) return;
    let same = was && Plans.key(pick.plan) === Plans.key(was.plan);
    if (was && !same && !was.off) {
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
      if ((going && !feeds) || !confirmed) {
        const now = ranked.find((r) => Plans.key(r.plan) === Plans.key(was.plan));
        if (now) was.score = now.score;
        this.note(null, 'plan', `kept ${Plans.key(was.plan)} (${going && !feeds ? 'attack going in' : 'challenger ' + key + ' not yet confirmed'})`);
        return;
      }
    }
    this.challenger = null;
    // Kept: its expectations stand until its horizon has passed, then are renewed.
    if (same && sim.time - was.t0 < Commander.horizon) { was.score = pick.score; return; }
    this.cplan = { plan: pick.plan, score: pick.score, expect: pick.expect, t0: sim.time, men0: this.menNow(), seen: {} };
    this.applyPlanChange();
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
        if (e.owner === me && o.owner !== me) this.failed(o);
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
  infantry(u) {
    const sim = this.sim;
    const cav = this.nearest(u, (e) => e.cat === 'cav' && !e.routing);
    // Skirmishers with horse riding at them run in to the nearest formed battalion close by
    // rather than try to form a square of two dozen men, which horse rides down while it forms.
    if (cav && cav.d < 60 && u.T.form === 'skirmish' && u.form !== 'square' && !u.melee && !u.garrison) {
      let best = null, bd = 45 * 45;
      for (const o of this.mine) if (o !== u && this.formed(o) && o.T.form !== 'skirmish') { const d = dist2(o.x, o.z, u.x, u.z); if (d < bd) { bd = d; best = o; } }
      if (best) {
        const bx = best.x - Math.sin(best.dir) * 10, bz = best.z - Math.cos(best.dir) * 10;
        if (u.path ? Math.hypot(u.path[u.path.length - 1][0] - bx, u.path[u.path.length - 1][1] - bz) > 6 : this.worth(u, bx, bz)) sim.orderMove(u, [[bx, bz]], { run: true });
        return;
      }
    }
    // A square takes time to form (Sim.squareTime: longest from line), so it is ordered while the
    // horse is still as far off as it can ride in that time and a little more. Left until the
    // horse is close, it is not formed when they arrive.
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
      if (!cav || cav.d > 56) sim.orderForm(u, u.T.form === 'skirmish' ? 'skirmish' : 'line');
      else return;
    }
    if (u.melee || u.garrison || u.order === 'garrison') return;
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
    const press = (role === 'assault' || role === 'turn') && op && u.goal === op.o && (op.phase === 'assault' || op.phase === 'exploit');
    if (slot) this.slotForm(u, near, slot, press);
    else if (near.d > 78 && !inCover) {
      if (u.form !== 'column') sim.orderForm(u, 'column');
    } else if ((near.d < 66 || inCover) && u.form === 'column' && u.morale < 80) {
      sim.orderForm(u, 'line');
    }
    const shakenAt = press ? 46 + 10 * this.bold : 42;
    const shaken = near.e.morale < shakenAt || (near.e.alive < u.alive * 0.5 && near.e.morale < u.morale - 15);
    // (While the army is still drawing up, a screen of skirmishers is not chased with the bayonet
    // out of the line. Forbidding it altogether was tried and cost battles: shaken skirmishers
    // close under a battalion's muskets are driven in at the point of the bayonet. MODELS.md.)
    if (u.morale > (press ? 50 : 56) && near.d < (press ? 30 : 26) && shaken && near.e.cat !== 'cav' && !near.e.garrison && u.order !== 'charge' && (press || near.e.form !== 'skirmish' || !this.deploying)) {
      sim.orderCharge(u, near.e);
      return;
    }
    // A column pressing an attack is meant for the bayonet: it goes in at close range if it is
    // the steadier of the two.
    if (press && u.form === 'column' && near.d < 24 && u.morale > 55 && u.morale > near.e.morale + 4 && near.e.cat === 'inf' && !near.e.garrison && u.order !== 'charge') {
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
    // Storm a held house only as part of an attack, with numbers and nerve to spare.
    const house = this.nearest(u, (e) => e.garrison && !e.routing);
    if (house && house.d < 40 && u.morale > 56 && u.alive > house.e.alive * 1.35 && u.order !== 'charge' && this.posture === 'offensive' && (press || sim.time > this.opening)) {
      sim.orderCharge(u, house.e);
      return;
    }
    if (u.order === 'charge') return;
    // Stand to receive: formed foot coming on at this battalion (charging it, or marching at it
    // and closing) within reach of its muskets is met at the halt, facing it, with fire. A
    // battalion on the march toward its place, or re-forming, is caught without a shot otherwise.
    // While the army is still deploying, an enemy coming on is met where the battalion stands,
    // further out: marching on to a place on the map while his columns run at it is pointless.
    if (!press && near.e.cat === 'inf' && near.e.form !== 'skirmish' && near.d < u.T.range * (this.deploying ? 2.5 : 1.4) && this.coming(near.e, u)) {
      if (u.path) sim.orderHalt(u);
      if (u.form === 'column' && u.formT <= 0 && near.d > u.T.range * 0.9) sim.orderForm(u, 'line');
      this.face(u, near.e);
      return;
    }
    if (this.garrison(u, near)) return;
    // A beaten assault falls back out of musket range to re-form.
    if ((role === 'assault' || role === 'turn') && op && op.phase === 'repulsed' && this.standoff(u, near, 1.6)) return;
    // A column pressing the attack does not stop to fire until it is close.
    if (near.d < u.T.range * 0.72 && !(press && u.form === 'column' && near.d > u.T.range * 0.4)) {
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
    let ally = null, bd = 60 * 60;
    for (const o of this.mine) {
      // A formed neighbour, that is: a line battalion does not leave its place to rescue a
      // skirmish screen, whose business is to run in.
      if (o === u || o.cat !== 'inf' || o.routing || o.gone || o.T.form === 'skirmish') continue;
      const hard = o.melee || this.foes.some((e) => e.order === 'charge' && e.tgt === o);
      const d = dist2(o.x, o.z, u.x, u.z);
      if (hard && d < bd) { bd = d; ally = o; }
    }
    if (!ally) { ai.support = null; return false; }
    let e = null, ed = 1e12;
    for (const f of this.foes) { if (f.routing) continue; const d = dist2(f.x, f.z, ally.x, ally.z); if (d < ed) { ed = d; e = f; } }
    if (!e) return false;
    if (u.path && ai.support === e) return true;
    // A point off the enemy's flank, on our side of him, at musket range.
    const ax = e.x - ally.x, az = e.z - ally.z, l = Math.hypot(ax, az) || 1;
    const px = -az / l, pz = ax / l, sg = (u.x - e.x) * px + (u.z - e.z) * pz >= 0 ? 1 : -1;
    const r = u.T.range * 0.6, x = e.x + px * sg * r - (ax / l) * 6, z = e.z + pz * sg * r - (az / l) * 6;
    if (sim.map.solid(x, z)) return false;
    // And not far from its own place in the line: the neighbour is helped from close by.
    if (ai.slot && Math.hypot(x - ai.slot.x, z - ai.slot.z) > 34) return false;
    ai.support = e;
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
    const worn = u.morale < 34 || (u.alive < u.n0 * 0.4 && u.morale < 55);
    if (!ai.rest && worn && !u.melee && near.d < u.T.range * 1.4) {
      ai.rest = true; this.planT = 0;
      this.say(`${u.name} fall back to re-form`);
    }
    if (!ai.rest) return false;
    if (u.morale > Math.min(60, u.maxMorale * 0.85) && !worn) { ai.rest = false; this.planT = 0; return false; }
    if (!u.path && near.d < u.T.range * 1.5) {
      const back = this.front * -1, d = u.T.range * 1.7 - near.d + 6;
      const x = u.x + ((u.x - near.e.x) / near.d) * d * 0.5, z = clamp(u.z + back * d, 8, sim.map.H - 8);
      this.march(u, x, z, { face: Math.atan2(near.e.x - x, near.e.z - z) }, 1.6);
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
      const cand = (this.line2 || []).filter((u) => !u.gone && !u.routing && !u.melee && u.cat === 'inf' && u.morale > 50 && u.type !== 'guard' && !/Guard/.test(u.kind));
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
    const fresh = (u) => this.weight(u);
    while (L1.length < n1 && L2.length) { const b = L2.reduce((a, u) => (fresh(u) > fresh(a) ? u : a)); L2 = L2.filter((u) => u !== b); byX(L1, b); }
    while (L1.length > n1) { const w = L1.reduce((a, u) => (fresh(u) < fresh(a) ? u : a)); L1 = L1.filter((u) => u !== w); byX(L2, w); }
    if (L2.length && sim.time > (this.reliefT || 0)) {
      // The Guard is not spent relieving a tired line battalion.
      const w = L1.reduce((a, u) => (u.morale < a.morale ? u : a)), b = L2.filter((u) => inA.has(u) && u.type !== 'guard' && !/Guard/.test(u.kind)).reduce((a, u) => (!a || u.morale > a.morale ? u : a), null);
      if (b && w.morale < 45 && b.morale > w.morale + 22 && !w.melee) {
        L1 = L1.map((u) => (u === w ? b : u)); L2 = L2.filter((u) => u !== b); byX(L2, w);
        this.reliefT = sim.time + 40;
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
      if (k === 'assault' && doc.attack === 'column') form = doc.mixed && nAs >= 3 && ai > 0 && ai < nAs - 1 ? 'line' : 'column';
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
      const zk = Z.get(q.o), D = (Ds[q.a] + Ds[q.b]) / 2 - doc.back;
      slots.push({ u: q.u, x: q.x, z: D * this.front, dir: (row[q.a].z.dir + row[q.b].z.dir) / 2, form: doc.second, line: 2, w: width(q.u, 'column'), o: zk.o, kind: zk.kind, D });
    }
    // The reserve: a third line behind the main effort, or behind the place most threatened.
    const res = this.reserveUnit();
    if (res && res.ai) {
      let bx, bD;
      if (!defensive && op && this.mainD !== null) { bx = op.o.x; bD = this.mainD - doc.back - 22; }
      else {
        const q = this.hot ? this.q(this.hot) : this.obj.filter((q) => q.o.owner === this.side).sort((a, b) => b.threat - a.threat)[0];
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
      u.pace = ahead > 6 ? clamp(1 - (ahead - 6) / 20, 0.45, 1) : 1;
    }
  }
  // The turning movement (MODELS.md, M8) ------------------------------------------
  // The fixing attack and the flank march: while the guns prepare the main effort, a brigade of
  // two battalions from the second line marches round an open flank of the enemy, out of his
  // musket range, to an assembly point off the end of his line. The frontal assault waits for
  // it, and both go in together. The march is given up if the brigade is hurt, if the enemy
  // turns to meet it, or if it is too slow, and the brigade then rejoins the second line.
  isAssault(u) { return !!u.ai && (u.ai.role === 'assault' || (u.ai.role === 'turn' && !(u.ai.brig && u.ai.brig.state === 'withdraw'))); }
  planTurn(op, only = null) {
    const sim = this.sim, map = sim.map;
    const dO = this.depth(op.o.x, op.o.z);
    // The enemy's front about the main effort: his formed foot and his guns.
    const front = this.foes.filter((e) => !e.routing && e.cat !== 'cav' && e.form !== 'skirmish' && Math.abs(this.depth(e.x, e.z) - dO) < 70);
    if (front.length < 2) return null;
    // Two steady battalions of the second line, and never the Guard.
    const cand = (this.line2 || []).filter((u) => !u.gone && !u.routing && !u.melee && u.cat === 'inf' && u.morale > 50 && u.type !== 'guard' && !/Guard/.test(u.kind));
    if (cand.length < 2) return null;
    const ahead = this.front > 0 ? 0 : Math.PI;
    let best = null;
    for (const s of only ? [only] : [-1, 1]) {
      const end = front.reduce((a, e) => ((e.x - a.x) * s > 0 ? e : a));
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
        if (this.foes.some((e) => !e.routing && e.form !== 'skirmish' && e.cat === 'inf' && dist2(e.x, e.z, q[0], q[1]) < 40 * 40)) exposed += l;
      }
      const eta = len / 2.1 + 15;
      if (eta > 110 || exposed > len * 0.2) continue;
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
    let theirs = 0;
    const objs = this.sim.map.objectives;
    for (const e of this.foes) {
      if (e.routing || e.cat === 'cav') continue;
      const d = Math.hypot(o.x - e.x, o.z - e.z);
      if (d < 55) { theirs += this.weight(e); continue; }
      const k = d > 160 ? 0 : Travel.weigh(Travel.support(d, e.T.speed), tc);
      if (!k) continue;
      const pinned = this.mine.some((u) => this.formed(u) && dist2(u.x, u.z, e.x, e.z) < 50 * 50);
      const holding = objs.some((q) => q !== o && dist2(q.x, q.z, e.x, e.z) < 50 * 50);
      if (!pinned && !holding) theirs += this.weight(e) * k;
    }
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
    const ok = (px, pz) => px > 4 && pz > 4 && px < map.W - 4 && pz < map.H - 4 && !map.solid(px, pz) && map.g[map.idx(px, pz)] !== G.WATER && (!fort || fort[map.idx(px, pz)]);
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
    const press = this.isAssault(u) && op && u.goal === op.o && (op.phase === 'assault' || op.phase === 'exploit');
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
    if (u.type === 'guard' || u.alive < u.n0 * 0.5 || u.morale < 50 || near.d > 120 || near.d < 30) return false;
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
      }
      return;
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
    if (near.d < u.T.range * 0.55) {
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
  // Orders a charge if the way in is short and open. Returns whether it did.
  charge(u, e) {
    const r = this.sim.router.route('cav', u.x, u.z, e.x, e.z);
    if (!r) return false;
    let len = 0, px = u.x, pz = u.z;
    for (const p of r) { len += Math.hypot(p[0] - px, p[1] - pz); px = p[0]; pz = p[1]; }
    if (len > Math.hypot(e.x - u.x, e.z - u.z) * 1.3 + 6) return false;
    this.sim.orderCharge(u, e);
    return true;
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
    let v = -d * 0.3 + (u.morale - 60) * 0.3 + bonus;
    if (e.routing) {
      if (e.cat === 'art' || e.alive <= 6) return null;
      v += 40 - sup * 30;
    } else if (e.cat === 'art') {
      v += (e.form === 'limbered' && !e.path ? 15 : 50) - sup * 25;
    } else if (e.cat === 'inf') {
      if (e.form === 'square') return null;
      // Skirmishers are worth riding down only when caught out on their own, away from formed
      // friends who would empty the saddles.
      if (e.form === 'skirmish') v += sup ? -15 : 30;
      else {
        let weak = 0;
        if (e.morale < 50) weak += 30;
        if (e.dis > 0.3) weak += 20;
        if (e.formT > 0) weak += 25;
        if (ang > 1.3) weak += 30;
        v += weak - 25 - sup * 12;
        // A steady line seen from the front: worth riding round to its flank.
        if (!weak && e.morale >= 50) return { v: 22 - d * 0.2 - sup * 12 + bonus, flank: true };
      }
    } else if (e.cat === 'cav') {
      v += e.winded > 0 ? 30 : e.morale < u.morale - 10 ? 15 : -20;
    }
    return { v, flank: false };
  }
  cavalry(u) {
    const sim = this.sim, ai = u.ai;
    if (u.order === 'charge' && u.tgt && u.tgt.form === 'square' && Math.hypot(u.tgt.x - u.x, u.tgt.z - u.z) > 14) {
      // The target formed square in time: call the charge off rather than ride onto it.
      sim.endCharge(u);
      return;
    }
    if (u.order === 'charge' || u.winded > 0 || u.melee) return;
    if (u.form === 'column' && !u.path) sim.orderForm(u, 'line');
    // Enemy horse riding at one of ours: meet them.
    const threat = this.foes.find((e) => e.cat === 'cav' && e.order === 'charge' && e.tgt && e.tgt.side === this.side && !e.routing && dist2(e.x, e.z, u.x, u.z) < 85 * 85);
    if (threat && u.morale > 40 && this.charge(u, threat)) { ai.stage = null; return; }
    // On the way round a flank: when there, go in if the flank is still open.
    if (ai.stage) {
      const e = ai.stage.e;
      if (e.gone || e.routing || e.form === 'square' || sim.time > ai.stage.until) ai.stage = null;
      else if (!u.path) {
        const ang = Math.abs(angDiff(e.dir, Math.atan2(u.x - e.x, u.z - e.z)));
        ai.stage = null;
        if (ang > 1.1 && this.charge(u, e)) return;
      } else return;
    }
    if (u.path) return;
    const worn = u.alive < u.n0 * 0.4;
    let best = null;
    for (const e of this.foes) {
      const d = Math.hypot(e.x - u.x, e.z - u.z);
      if (d > 95) continue;
      const p = this.prey(u, e, d);
      if (!p) continue;
      if (worn && !e.routing) continue;
      if (!best || p.v > best.v) best = { ...p, e, d };
    }
    // A bold general risks his horse sooner, and everyone goes in when the enemy is breaking.
    // The regiment watching the enemy horse keeps itself for that.
    // Horse is kept in hand in the opening minutes, unless the enemy is already breaking.
    const early = sim.time < 120 && !(this.op && this.op.phase === 'exploit') ? 14 : 0;
    const bar = 20 + early - 6 * this.bold - (this.op && this.op.phase === 'exploit' ? 8 : 0) + (ai.role === 'counter' ? 6 : 0);
    if (best && best.v > bar && u.morale > 44) {
      if (!best.flank) { if (this.charge(u, best.e)) return; }
      else if (this.flank(u, best.e)) return;
    }
    this.cavReserve(u);
  }
  // Rides to a point off the end of a steady line, from where a charge takes it in the flank.
  flank(u, e) {
    const sim = this.sim, map = sim.map;
    const lx = Math.cos(e.dir), lz = -Math.sin(e.dir);
    const side = (u.x - e.x) * lx + (u.z - e.z) * lz >= 0 ? 1 : -1;
    const r = e.halfW + 26;
    const x = e.x + lx * side * r - Math.sin(e.dir) * 6, z = e.z + lz * side * r - Math.cos(e.dir) * 6;
    if (x < 8 || z < 8 || x > map.W - 8 || z > map.H - 8 || map.solid(x, z) || map.g[map.idx(x, z)] === G.WOOD) return false;
    if (Math.hypot(x - u.x, z - u.z) > 75) return false;
    // Not into the fire of another battalion.
    if (this.foes.some((o) => o !== e && this.formed(o) && dist2(o.x, o.z, x, z) < 32 * 32)) return false;
    // Round the flank out of the enemy's musket range: the horse that rides along a line's front
    // to get at its end arrives with empty saddles.
    this.march(u, x, z, { face: Math.atan2(e.x - x, e.z - z), run: true }, 1.5);
    u.ai.stage = { e, until: sim.time + 30 };
    return true;
  }
  // Between charges: behind our own line, out of musket range, and where possible in dead ground
  // the enemy guns cannot see. The striking regiment waits off the flank of the fighting that
  // matters, on the side with fewer enemy foot, and closes up once the assault goes in. The other
  // keeps opposite the enemy horse.
  cavReserve(u) {
    const sim = this.sim, map = sim.map, op = this.op;
    if (this.lineDepth === null) return;
    // While the army draws up, the horse stays where it was posted, on the wings.
    if (this.deploying) return;
    // Each regiment keeps to the wing it was posted on: it waits there, watches the enemy horse
    // there, and strikes from that side. Two regiments that change wings ride through each other
    // and across the back of the army to do it, and arrive blown. A regiment that is the only
    // horse left is free of its wing.
    const foot = this.mine.filter((q) => this.formed(q));
    const cx = foot.length ? foot.reduce((a, q) => a + q.x, 0) / foot.length : map.W / 2;
    const horse = this.mine.filter((o) => o !== u && o.cat === 'cav' && !o.routing);
    if (u.ai.wing === undefined) u.ai.wing = u.x < cx ? -1 : 1;
    // If a charge has carried it right across, so that it now stands plainly outside the other
    // regiments, it takes the wing it is on and does not ride back through them.
    else if (horse.length && horse.every((o) => u.x < o.x - 30)) u.ai.wing = -1;
    else if (horse.length && horse.every((o) => u.x > o.x + 30)) u.ai.wing = 1;
    const wing = horse.length ? u.ai.wing : 0;
    const ecav = this.foes.filter((e) => e.cat === 'cav' && !e.routing);
    const inf = this.foes.filter((e) => this.formed(e));
    const fo = this.focusPoint();
    let ox, dd = this.lineDepth - 24;
    if (ecav.length && (u.ai.role === 'counter' || !fo)) {
      // Opposite the enemy horse on its own wing: the nearest of his regiments across the field
      // (the middle of all his horse is nobody's post).
      const pool = wing && ecav.some((e) => (e.x - cx) * wing > 0) ? ecav.filter((e) => (e.x - cx) * wing > 0) : ecav;
      ox = pool.reduce((a, e) => (Math.abs(e.x - u.x) < Math.abs(a.x - u.x) ? e : a)).x;
    }
    else if (fo) {
      const efoot = (x) => inf.filter((e) => dist2(e.x, e.z, x, fo.z) < 45 * 45).length;
      const s = wing || (efoot(fo.x - 34) < efoot(fo.x + 34) ? -1 : efoot(fo.x - 34) > efoot(fo.x + 34) ? 1 : (u.id & 1 ? 1 : -1));
      // Off the end of the line of battalions fighting there, not in among them.
      const ex = this.ext.get(fo);
      ox = ex ? (s < 0 ? ex.lo - 22 : ex.hi + 22) : fo.x + s * 34;
      if (op && (op.phase === 'assault' || op.phase === 'exploit')) dd = (this.attackDepth !== null ? this.attackDepth : this.lineDepth) - 12;
    } else ox = u.x;
    if (wing) ox = wing < 0 ? Math.min(ox, cx - 24) : Math.max(ox, cx + 24);
    const baseZ = dd * this.front;
    const guns = this.foes.filter((e) => e.cat === 'art' && e.form === 'deployed' && !e.routing);
    let best = null, bv = -1e9;
    for (const dx of [-32, -16, 0, 16, 32]) for (const dz of [-8, 0, 8]) {
      const x = clamp(ox + dx, 12, map.W - 12), z = clamp(baseZ + dz, 10, map.H - 10);
      if (map.solid(x, z) || map.g[map.idx(x, z)] === G.WOOD) continue;
      let v = -Math.hypot(x - u.x, z - u.z) * 0.05;
      if (wing && (x - cx) * wing < 8) v -= 30;
      for (const sl of this.slots) {
        if (dist2(sl.x, sl.z, x, z) < 22 * 22) v -= 25;
        // And out of the lanes the battalions march in, where it can: off a flank or in an interval.
        else if (Math.abs(sl.x - x) < sl.w / 2 + u.halfW + 3 && Math.abs(sl.z - z) < 50) v -= 10;
      }
      // Nor where another regiment of horse waits or is bound: two regiments on one spot ride
      // through each other every time one of them moves.
      for (const o of this.mine) {
        if (o === u || o.cat !== 'cav' || o.routing) continue;
        const q = o.ai && o.ai.resPt ? o.ai.resPt : [o.x, o.z];
        if (dist2(q[0], q[1], x, z) < 34 * 34 || dist2(o.x, o.z, x, z) < 30 * 30) v -= 25;
      }
      // Nor among our own guns, or in front of their muzzles.
      for (const b of this.mine) if (b.cat === 'art' && !b.routing && dist2(b.x, b.z, x, z) < 26 * 26) v -= 25;
      for (const g of guns) if (sim.los({ x, z }, g)) v -= 6;
      for (const e of inf) { const d = Math.hypot(e.x - x, e.z - z); if (d < 55) v -= (55 - d); }
      if (v > bv) { bv = v; best = [x, z]; }
    }
    // A waiting place is kept unless the new one lies well away, and not changed more than once
    // in a minute: horse galloping from one side of the field to the other tires itself
    // for nothing.
    if (!best) return;
    const ai = u.ai, keep = ai.resPt && Math.hypot(best[0] - ai.resPt[0], best[1] - ai.resPt[1]) < 40;
    if (keep || sim.time < (ai.resT || 0)) {
      if (ai.resPt && !u.path && Math.hypot(ai.resPt[0] - u.x, ai.resPt[1] - u.z) > 14) this.march(u, ai.resPt[0], ai.resPt[1], { face: this.front > 0 ? 0 : Math.PI }, 1.2);
      return;
    }
    ai.resPt = best; ai.resT = sim.time + 60;
    if (Math.hypot(best[0] - u.x, best[1] - u.z) > 12) this.march(u, best[0], best[1], { face: this.front > 0 ? 0 : Math.PI }, 1.2);
  }

  // Artillery ----------------------------------------------------------------
  // How good a place (x, z) is for a battery to stand.
  siteScore(u, x, z) {
    const sim = this.sim, map = sim.map, fo = this.focusPoint();
    const c = Math.cos(u.dir), s = Math.sin(u.dir);
    for (const o of [-1, -0.5, 0, 0.5, 1]) {
      const px = x + o * u.halfW * c, pz = z - o * u.halfW * s, gi = map.idx(px, pz);
      if (px < 6 || pz < 6 || px > map.W - 6 || pz > map.H - 6) return -1e9;
      if (map.solid(px, pz) || map.g[gi] === G.WOOD || map.g[gi] === G.YARD || map.g[gi] === G.WATER) return -1e9;
    }
    let v = map.height(x, z) * 2.5, seen = 0, nearInf = 1e9;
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
    if (nearInf < 55) v -= (55 - nearInf) * 2.2;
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
    const friends = this.mine.some((o) => o !== u && this.formed(o) && dist2(o.x, o.z, x, z) < 35 * 35);
    if (friends) v += 8;
    if (this.foes.some((e) => e.cat === 'cav' && !e.routing && dist2(e.x, e.z, x, z) < 70 * 70) && !friends) v -= 25;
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
      if (dd > 14) v -= (dd - 14) * 1.5;
      if (dd < -45) v -= -45 - dd;
    }
    return v;
  }
  artillery(u) {
    const sim = this.sim, map = sim.map, ai = u.ai;
    if (u.path || u.limberT > 0) return;
    const near = this.nearest(u, (e) => !e.routing);
    if (!near) return;
    const fo = this.focusPoint();
    if (u.form === 'deployed') {
      // Enemy infantry about to close with the guns and no battalion of ours at hand: limber up and go.
      const inf = this.nearest(u, (e) => this.formed(e) && e.morale > 40);
      const covered = this.mine.some((o) => o !== u && this.formed(o) && dist2(o.x, o.z, u.x, u.z) < 28 * 28);
      if (inf && inf.d < 26 && !covered && !u.emplaced) {
        const x = u.x + ((u.x - inf.e.x) / inf.d) * 20, z = clamp(u.z - this.front * 36, 8, map.H - 8);
        this.march(u, x, z, { face: Math.atan2(inf.e.x - x, inf.e.z - z) }, 1.6);
        ai.moveT = sim.time + 30;
        return;
      }
      // Fire at the target that pays best: dense formations, whatever is closing on our line,
      // and above all the enemy on the ground that matters.
      let best = null, bv = 1e9;
      for (const e of this.foes) {
        if (e.routing) continue;
        const d = Math.hypot(e.x - u.x, e.z - u.z);
        if (d > u.T.range || d < 8 || !sim.los(u, e)) continue;
        let v = d * 0.4;
        if (e.form === 'column' || e.form === 'square') v -= 25;
        // A skirmish screen is a poor mark for roundshot, but skirmishers who have crept within
        // canister range of the guns are swept off before anything else.
        if (e.form === 'skirmish') v += u.T.canister && d < u.T.canister ? -24 : 45;
        if (e.garrison) v += 35;
        if (e.cat === 'art') v += 15;
        if (e.cat === 'cav' && e.order === 'charge') v -= 30;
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
    // Guns with nothing to shoot at for a while go to find a target.
    if (u.form === 'deployed' && !u.tgt) { if (!ai.idle) ai.idle = sim.time; } else ai.idle = 0;
    const idle = ai.idle && sim.time - ai.idle > 30;
    const resite = (ai.resite && sim.time >= (ai.lockT || 0)) || idle;
    ai.resite = false;
    if (!resite && sim.time < (ai.moveT || 0)) return;
    const here = u.form === 'deployed' ? this.siteScore(u, u.x, u.z) : -1e9;
    // A battery in action looks for better ground only now and then, and moves only for much better.
    if (!resite && u.tgt && here > -10 && sim.time < (ai.lookT || 0)) { ai.moveT = sim.time + 8; return; }
    ai.lookT = sim.time + 25;
    let best = null;
    for (let i = 0; i < 24; i++) {
      const a = hash2(i, u.id, (sim.time | 0)) * TAU, r = 16 + hash2(i, u.id + 3, (sim.time | 0)) * 46;
      const x = clamp(u.x + Math.sin(a) * r, 8, map.W - 8), z = clamp(u.z + Math.cos(a) * r, 8, map.H - 8);
      const v = this.siteScore(u, x, z) - r * 0.12;
      if (!best || v > best.v) best = { x, z, v };
    }
    if (best && best.v > here + (u.tgt ? 20 : resite ? 8 : 12)) {
      // Limbered and on the move a battery is helpless: not with enemy horse about, unless
      // infantry of ours will stand beside it at the new place.
      const horse = this.foes.some((e) => e.cat === 'cav' && !e.routing && e.winded <= 0 && (dist2(e.x, e.z, u.x, u.z) < 80 * 80 || dist2(e.x, e.z, best.x, best.z) < 80 * 80));
      if (horse && !this.mine.some((o) => this.formed(o) && dist2(o.x, o.z, best.x, best.z) < 30 * 30)) { ai.moveT = sim.time + 8; return; }
      // Not worth limbering up for a place that can only be reached by a long way round: the
      // guns would be out of action for minutes.
      const straight = Math.hypot(best.x - u.x, best.z - u.z);
      const r = this.danger ? sim.router.route(u.cat, u.x, u.z, best.x, best.z, this.danger, 1.4) : null;
      let len = 0, px = u.x, pz = u.z;
      if (r) for (const q of r) { len += Math.hypot(q[0] - px, q[1] - pz); px = q[0]; pz = q[1]; }
      if (r && len > straight * 1.5 + 15) { ai.moveT = sim.time + 15; return; }
      ai.idle = 0;
      const e = near.e;
      this.march(u, best.x, best.z, { face: Math.atan2(e.x - best.x, e.z - best.z) }, 1.4);
      ai.moveT = sim.time + 40; ai.lockT = sim.time + 75; ai.lookT = sim.time + 75;
    } else ai.moveT = sim.time + 8;
  }
}

return General;
})();
GENERALS.push({ id: 'nov13', name: 'v3', about: 'Before the counter-attack, the stand-off of the horse and the squares ridden down while forming', make: (sim, side) => new Old(sim, side) });
})();

// v2: commit ecbea2c.
(() => {
const Old = (function () {
const LEARNED = null;
'use strict';
// The commander's head (MODELS.md, M9). A commander does not compute volleys: he reasons in
// battalions and minutes, about who can be where by when, who wins the fire fight there, who
// breaks, who holds the place afterwards, and what the enemy will do about it. This file is that
// reasoning: an abstract battle (Forecast) fast enough to play forward many times, the courses of
// action open to each side (plans and replies), a search that weighs our plans against the
// enemy's likely replies and our own follow-up, an opponent model learnt from what he has done,
// and corrections of the forecast's own estimates from its errors. General (ai.js) carries the
// chosen plan out with its existing machinery.

// Rates of the abstract battle, calibrated against the detailed model's tests (dev/theory.cjs),
// not set by hand: equal lines at 28 paces lose about ten men a minute each (P1.5), a column
// fires a third of a line's muskets (P1.4) and is a half again deeper mark (P1.2), skirmishers a
// poor one (P1.3); a battery of three guns takes some 0.13 men a second from a line at 80 paces,
// a fifth less at 130 (P2.2), twice that from a column (P2.1), about 0.3 with canister at 40 (P2.3).
const FC = {
  dt: 5,
  musket: 0.0037, colFire: 0.33, skirFire: 0.5,
  colMark: 1.45, skirMark: 0.4, squareMark: 1.3,
  gunShot: 0.048, gunFall: 0.35, gunCol: 2.2, canBase: 0.035, canRise: 0.25,
  nerveMan: 88, recover: 0.75,
  // The pace a battalion keeps over average ground, as a share of its drill pace.
  ground: 0.85,
  // Halting to fire, and the range at which an attack goes in with the bayonet.
  halt: 27, closeIn: 24, contact: 45,
  // Shared by every unit that has charged nobody yet, so copies need not copy it.
  none: Object.freeze({}),
  // Horse (M11), from the detailed tests P7.4 to P7.8 (a regiment of 20 charging from 80 paces):
  // the chance the target breaks, and the men each side loses per 20 troopers, against a steady
  // line met frontally, a shaken line, a line taken in the flank, a square, and a battery alone.
  cav: {
    steady: { p: 0.3, t: 2.9, c: 5.1 }, shaken: { p: 0.9, t: 7, c: 0.9 }, flank: { p: 1, t: 6.6, c: 0.1 },
    square: { p: 0, t: 2.5, c: 8.6 }, battery: { p: 1, t: 9, c: 0 },
    // How far horse looks for prey, and the ride of a charge in one step of the forecast.
    reach: 90, gallop: 1.7, contact: 15, rest: 30,
  },
  squareFire: 0.25,
};

// Math.hypot is several times slower than this, and the forecast measures distances millions of
// times a search.
const fcHyp = (x, z) => Math.sqrt(x * x + z * z);

// Fall-off of musketry with range, the same shape as Sim.fireAt.
function fcFall(d, R) {
  const f = clamp(1 - (d / (R * 1.3)) ** 1.6, 0.1, 1);
  return 0.25 + 1.9 * f * f;
}

class Forecast {
  // The field as the commander sees it: every unit reduced to what matters at this scale.
  static fromSim(sim) {
    const map = sim.map, units = [];
    for (const u of sim.units) {
      if (u.gone) continue;
      const guns = u.cat === 'art' ? u.guns.filter((g) => g.crew > 0).length : 0;
      units.push({
        id: u.id, side: u.side, cat: u.cat, type: u.type, guard: u.type === 'guard' || /Guard/.test(u.kind || ''),
        x: u.x, z: u.z, dir: u.dir, n: u.alive, n0: u.n0 * (u.cat === 'art' ? (u.T.rocket ? 3 : 5) : 1), mor: u.morale, maxMor: u.maxMorale, maxMor0: u.T.morale,
        sp: u.T.speed, range: u.T.range || 0, can: u.T.canister || 0, guns, form: u.form, skirm: u.T.form === 'skirmish', melee: u.T.melee || 1, armour: u.T.armour || 1, fixedForm: !!u.garrison,
        // A turning brigade already under way: its stage and assembly point, so a plan in hand
        // is forecast from where it stands, not begun again.
        brig: u.ai && u.ai.brig && u.ai.brig.task === 'turn' && ['assemble', 'ready', 'attack'].includes(u.ai.brig.state) ? { state: u.ai.brig.state, asm: u.ai.brig.asm, o: sim.map.objectives.indexOf(u.ai.brig.o) } : null,
        cover: u.garrison ? 0.3 + (u.garrison.stage || 0) * 0.1 : Forecast.coverAhead(map, u), rout: !!u.routing, hz: 0, task: null, done: FC.none,
      });
    }
    // What each battery can see now (Sim.los: crests and buildings), so the forecast's guns fire
    // only at what they could. Taken once; the forecast has no map to look again.
    const live = sim.units.filter((u) => !u.gone);
    for (const f of units) {
      if (f.cat !== 'art') continue;
      const g = sim.units.find((u) => u.id === f.id);
      f.sees = new Set(live.filter((e) => e.side !== g.side && sim.los(g, e)).map((e) => e.id));
    }
    const objs = map.objectives.map((o) => ({ x: o.x, z: o.z, r: o.r, owner: o.owner, prog: o.prog, name: o.name }));
    // The going: each unit's mean pace factor along the straight line to each place (Map.speedAt:
    // mud, plough, hedges, woods), and its mean over them for marches elsewhere.
    const OBS = [OB.HEDGE, OB.WALL, OB.FENCE];
    for (const f of units) {
      f.gnd = objs.map((o) => {
        const d = Math.hypot(o.x - f.x, o.z - f.z), n = Math.max(2, Math.ceil(d));
        let s = 0, cross = 0, was = false;
        for (let i = 1; i <= n; i++) {
          const x = f.x + ((o.x - f.x) * i) / n, z = f.z + ((o.z - f.z) * i) / n;
          s += map.speedAt(x, z, f.cat);
          const ob = OBS.includes(map.ob[map.idx(x, z)]);
          if (ob && !was) cross++;
          was = ob;
        }
        // (Charging each crossing twelve paces of march was tried and made the commander worse in
        // the head to head, 0.65 to 0.56; the crossings are counted but not charged. MODELS.md,
        // iteration 10.)
        void cross;
        return s / n;
      });
      f.gndAvg = f.gnd.length ? f.gnd.reduce((a, v) => a + v, 0) / f.gnd.length : 1;
    }
    // What ends the battle: each army's strength at the start (units already gone included, but not
    // one never brought on to the field, as in the test arenas), and
    // the strength at which it breaks (a garrison behind its walls holds out longer).
    const sbase = [0, 0], ft = map.cfg.fort;
    for (const u of sim.units) if (!u.bench) sbase[u.side] += u.n0 * (u.cat === 'art' ? (u.T.rocket ? 3 : 5) : 1);
    return { t: sim.time, limit: sim.limit, units, objs, W: map.W, H: map.H, base: sbase, breakAt: [ft && ft.side === 0 ? 0.15 : 0.3, ft && ft.side === 1 ? 0.15 : 0.3] };
  }
  // The cover a battalion has against fire from its front, as the detailed model gives it
  // (Sim.pointCover): a hedge, wall or fence a pace to five in front of its line, sampled along
  // its frontage, or the ground it stands on.
  static coverAhead(map, u) {
    const fx = Math.sin(u.dir), fz = Math.cos(u.dir), lx = Math.cos(u.dir), lz = -Math.sin(u.dir);
    const half = u.halfW || 8;
    let sum = 0, n = 0;
    for (let s = -1; s <= 1; s += 0.5) {
      let c = map.coverAt(u.x + lx * s * half, u.z + lz * s * half);
      for (let k = 0.6; k <= 5.2; k += 0.75) c = Math.min(c, map.coverAt(u.x + lx * s * half + fx * k, u.z + lz * s * half + fz * k));
      sum += c; n++;
    }
    return sum / n;
  }
  // Half a unit's frontage, as the detailed model lays its men out (Sim.reslot): foot three deep
  // (French) or two (British) in line, a column at least four files wide, skirmishers four paces
  // apart in pairs, horse two deep, a battery five and a half paces a gun.
  // The going for a unit marching to tk: toward a place, the line it was measured along; elsewhere
  // its mean. 1 where nothing was measured (the test fields).
  static going(S, u, tk) {
    if (!u.gnd) return 1;
    for (let i = 0; i < S.objs.length; i++) if (Math.abs(S.objs[i].x - tk.x) < 1 && Math.abs(S.objs[i].z - tk.z) < 1) return u.gnd[i];
    return u.gndAvg;
  }
  static halfW(u) {
    if (u.cat === 'art') return u.guns ? (u.guns - 1) * 5.5 + 3 : 4;
    const n = Math.max(1, u.n);
    if (u.cat === 'cav') return u.form === 'line' ? Math.ceil(n / 2) * 1.25 : 2.3;
    if (u.skirm || u.form === 'skirmish') return Math.ceil(n / 2) * 2.15;
    if (u.form === 'square') return 4;
    const R = u.side === 0 ? 3 : 2;
    return u.form === 'column' ? Math.max(4, Math.round(Math.ceil(n / R) * 0.45)) * 0.55 : Math.ceil(n / R) * 0.55;
  }
  static clone(S) {
    // Field by field: an object spread of every unit is most of a search's cost otherwise.
    const units = S.units.map((u) => ({
      id: u.id, side: u.side, cat: u.cat, type: u.type, guard: u.guard, x: u.x, z: u.z, dir: u.dir, n: u.n, n0: u.n0,
      mor: u.mor, maxMor: u.maxMor, maxMor0: u.maxMor0, sp: u.sp, range: u.range, can: u.can, guns: u.guns, form: u.form,
      skirm: u.skirm, melee: u.melee, armour: u.armour, fixedForm: u.fixedForm, brig: u.brig, sees: u.sees, gnd: u.gnd, gndAvg: u.gndAvg, cdT: u.cdT || 0, cover: u.cover, rout: u.rout, hz: u.hz, task: u.task ? { ...u.task } : null, done: u.done === FC.none ? FC.none : { ...u.done },
      turnT: u.turnT || 0, formT: u.formT || 0, limbering: u.limbering || 0, stepped: u.stepped || 0, moved: false, nr: null, ft: null, hit: 0, hitBy: false,
    }));
    return { t: S.t, limit: S.limit, W: S.W, H: S.H, prep: S.prep, duty: S.duty, held: S.held, base: S.base, breakAt: S.breakAt, over: S.over, flags: { ...(S.flags || {}) }, objs: S.objs.map((o) => ({ ...o })), units };
  }
  // Moves the abstract battle on by `secs`, each side's units following their tasks.
  static run(S, secs, calib = { march: 1, assault: 0 }) {
    const U = S.units;
    for (let t = 0; t < secs; t += FC.dt) {
      // Nothing counts after the battle is over: an army broken, or nightfall. The last step
      // before nightfall is cut short to end on it.
      if (Forecast.ended(S)) break;
      const dt = Math.min(FC.dt, S.limit - S.t);
      S.t += dt;
      const live = U.filter((u) => !u.rout && u.n > 0);
      const bySide = [[], []];
      for (const u of live) { u.hw = Forecast.halfW(u); bySide[u.side].push(u); }
      // Nearest enemy of each unit (nr), and what it fires at (ft), as the detailed model picks a
      // target (Sim.acquire): the nearest enemy within range measured by the gap between the two
      // frontages, not their centres (Sim.gap), and within the firer's front arc, about 77 degrees
      // either side for foot and 54 for guns, unless it is in square, skirmishing or in a house.
      for (const a of live) {
        let best = null, bd = 1e18, fr = null, fd = 1e9, fdc = 0;
        const fx = Math.sin(a.dir), fz = Math.cos(a.dir);
        const arc = a.form === 'square' || a.skirm || a.form === 'skirmish' || a.fixedForm ? -2 : a.cat === 'art' ? 0.58 : 0.22;
        const reach = a.range + a.hw * 0.25;
        for (const b of bySide[1 - a.side]) {
          const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
          if (d2 < bd) { bd = d2; best = b; }
          if (!a.range) continue;
          // Plainly out of reach, or behind its front: no square root needed.
          const lim = reach + b.hw * 0.55;
          if (d2 > lim * lim) continue;
          const dot = dx * fx + dz * fz;
          if (arc > 0 && (dot <= 0 || dot * dot < arc * arc * d2)) continue;
          if (arc <= 0 && arc > -1 && dot < arc * Math.sqrt(d2)) continue;
          if (a.sees && !a.sees.has(b.id)) continue;
          const d = Math.sqrt(d2), gap = Math.max(0, d - b.hw * 0.55 - a.hw * 0.25);
          if (gap >= fd) continue;
          fd = gap; fr = b; fdc = d;
        }
        a.nr = { e: best, d: Math.sqrt(bd) };
        // Range is judged by the gap; accuracy falls with the distance man to man, which for
        // lines facing each other is about that between their centres (Sim.fireAt).
        a.ft = fr ? { e: fr, d: fdc } : null;
        a.hit = 0; a.hitBy = false;
      }
      // A battalion threatened from well off its front turns to face, taking some seconds to
      // wheel, unless an enemy in musket range in front holds it where it is: that is what a
      // fixing attack is for. Its flank is then no longer a flank.
      for (const u of live) {
        if (u.cat !== 'inf' || u.skirm) continue;
        const nr = u.nr;
        if (!nr.e || nr.d > 60) { u.turnT = 0; continue; }
        // Already facing it (within 0.8 rad, cos 0.697): nothing to do.
        const ex = nr.e.x - u.x, ez = nr.e.z - u.z;
        if (ex * Math.sin(u.dir) + ez * Math.cos(u.dir) > 0.697 * nr.d) { u.turnT = 0; continue; }
        const b = Math.atan2(ex, ez);
        // Held: another enemy in musket range within 0.8 rad of its front (cos 0.8 = 0.697).
        const fx = Math.sin(u.dir), fz = Math.cos(u.dir), R = u.range || 37;
        const held = live.some((e) => {
          if (e.side === u.side || e === nr.e) return false;
          const dx = e.x - u.x, dz = e.z - u.z, d = fcHyp(dx, dz);
          return d < R && dx * fx + dz * fz > 0.697 * d;
        });
        if (held) continue;
        u.turnT = (u.turnT || 0) + dt;
        if (u.turnT >= 10) { u.dir = b; u.turnT = 0; }
      }
      // Deploying: a column nearing formed enemy forms line, as the detailed general orders it
      // (slotForm): a battalion not attacking at about 1.6 times musket range, an attacking one at
      // musket range unless the enemy before it is already shaken. Changing formation costs some
      // seconds in which it does not move.
      for (const u of live) {
        if (u.cat !== 'inf' || u.skirm || u.form !== 'column') continue;
        const nr = u.nr;
        if (!nr.e || nr.e.cat === 'art' || nr.e.skirm) continue;
        const attack = u.task && u.task.attack;
        const at = (u.range || 37) * (attack ? 1.05 : 1.6);
        if (nr.d < at && !(attack && nr.e.mor < 55)) { u.form = 'line'; u.formT = 4; }
      }
      Forecast.horse(S, live, dt);
      // Movement, by task.
      for (const u of live) {
        if (u.form === 'square' || u.charged) { u.charged = false; continue; }
        const k = u.task, nr = u.nr;
        if (u.formT > 0) { u.formT -= dt; continue; }
        // A battalion holding its ground steps up to meet formed foot coming on in front of it,
        // to musket range, as the General's holders do, but not far from where it stood.
        if ((!k || k.k === 'hold') && u.cat === 'inf' && !u.skirm && !u.fixedForm && nr.e && nr.e.cat === 'inf' && !nr.e.skirm && (u.stepped || 0) < 25) {
          const R = u.range || 37, dx = nr.e.x - u.x, dz = nr.e.z - u.z;
          if (nr.d > R * 0.95 && nr.d < R * 1.6 && dx * Math.sin(u.dir) + dz * Math.cos(u.dir) > 0.6 * nr.d) {
            const step = Math.min(nr.d - R * 0.9, u.sp * 0.8 * FC.ground * dt, 25 - (u.stepped || 0));
            u.x += (dx / nr.d) * step; u.z += (dz / nr.d) * step; u.stepped = (u.stepped || 0) + step;
          }
        }
        if (!k || k.k === 'hold') continue;
        // Waiting for the word, a battalion of the attack stands at its start line, about two
        // musket ranges from the place and no nearer than that to the enemy, as the General stages
        // it during the preparation (Sim staged: within 2.1 ranges of the defence).
        if (k.k === 'wait') {
          if (S.t < k.until && !(k.flag && S.flags && S.flags[k.flag])) {
            const dx = k.x - u.x, dz = k.z - u.z, d = fcHyp(dx, dz), stop = 2 * (u.range || 37);
            if (u.cat === 'inf' && d > stop + 3 && !(nr.e && nr.d < (u.range || 37) * 2.1)) {
              const step = Math.min(d - stop, u.sp * (d > 60 ? 1.14 : 0.8) * FC.ground * (calib.march || 1) * Forecast.going(S, u, k) * dt);
              u.x += (dx / d) * step; u.z += (dz / d) * step; u.dir = Math.atan2(dx, dz);
            }
            continue;
          }
          u.task = { k: 'go', x: k.x, z: k.z, attack: true };
        }
        const tk = u.task;
        // A formed enemy close in front: halt and fire, or close with the bayonet.
        // A formed enemy in musket range in front: halt and fire. The attack goes in with the
        // bayonet, as the detailed general sends it (ai.js infantry), when the enemy is shaken,
        // or when a column pressing the attack is the steadier of the two.
        // Within 27 paces of formed foot an attack closes with the bayonet if the enemy wavers or a
        // column is the steadier, or else halts and fires. An attack keeps its pace up to there,
        // as the General's columns do (they halt to fire only when the enemy is close); a
        // battalion merely marching halts at musket range (gap within 85% of range) to fire.
        if (nr.e && u.cat === 'inf' && !u.skirm) {
          const e = nr.e, gap = Math.max(0, nr.d - e.hw * 0.55 - u.hw * 0.25);
          const press = tk.attack && (e.mor < 46 || (u.form === 'column' && u.mor > e.mor + 4));
          if (nr.d < FC.halt) { if (press) Forecast.shock(S, u, e, calib); continue; }
          if (e.cat === 'inf' && !e.skirm && gap <= (u.range || 37) * 0.85 && !tk.attack) continue;
        }
        if (tk.k === 'pin' && fcHyp(tk.x - u.x, tk.z - u.z) < (tk.r || 36)) continue;
        const dx = tk.x - u.x, dz = tk.z - u.z, d = fcHyp(dx, dz);
        // Arrived. A task may raise a flag others wait on (a turning column in position) and
        // carry on to a next mark (the column then goes in on the flank).
        if (d < 3) {
          if (tk.then) {
            S.flags = S.flags || {};
            // When it was raised, for the commander's expectation of a march's length.
            if (!S.flags[tk.then]) S.flags[tk.then + 'T'] = S.t;
            S.flags[tk.then] = true;
          }
          if (tk.next) u.task = { k: 'go', x: tk.next[0], z: tk.next[1], attack: true };
          continue;
        }
        const col = d > 60 && u.cat === 'inf';
        let v = u.sp * (u.cat === 'inf' ? (col ? 1.14 : 0.8) : u.cat === 'art' ? 0.9 : 0.9) * FC.ground * (calib.march || 1) * Forecast.going(S, u, tk);
        // A battery in action limbers up before it moves, which takes some seconds, and is then
        // limbered (it does not fire again until it has halted and come into action).
        if (u.cat === 'art' && u.form !== 'limbered') {
          if (!(u.limbering > 0)) u.limbering = 7;
          u.limbering -= dt; u.limbT = S.t;
          if (u.limbering <= 0) { u.form = 'limbered'; u.limbering = 0; }
          continue;
        }
        const step = Math.min(d, v * dt);
        u.x += (dx / d) * step; u.z += (dz / d) * step;
        u.dir = Math.atan2(dx, dz);
        u.moved = true;
      }
      // Fire, all at once.
      for (const u of live) {
        const ft = u.ft;
        // Only a battery in action fires (Sim.updateGuns): not one limbered, nor one limbering up.
        // A limbered battery that has halted comes into action, ready from the next step. One
        // that was limbering up and no longer means to move stays in action.
        if (u.cat === 'art') {
          const limbering = u.limbering > 0 && u.limbT === S.t, ready = u.form === 'deployed' && !limbering;
          if (!limbering) u.limbering = 0;
          // (Not in the very step in which it finished limbering up: it has not moved yet then
          // only because limbering took the step, and would otherwise limber and unlimber for ever.)
          if (u.form === 'limbered' && !u.moved && u.limbT !== S.t) u.form = 'deployed';
          if (!ready) continue;
        }
        // Guns moving do not fire, nor does formed foot on the march (Sim.fireLogic).
        if (!ft || (u.moved && (u.cat === 'art' || (u.cat === 'inf' && !u.skirm && u.form !== 'skirmish')))) continue;
        const e = ft.e, d = ft.d;
        let k = 0;
        if (u.cat === 'inf' && d <= u.range) {
          const muskets = u.n * (u.skirm || u.form === 'skirmish' ? FC.skirFire : u.form === 'column' ? FC.colFire : u.form === 'square' ? FC.squareFire : 1);
          k = muskets * FC.musket * fcFall(d, u.range) * dt;
        } else if (u.cat === 'art' && u.guns && d <= u.range) {
          if (u.can && d < u.can) k = u.guns * (FC.canBase + FC.canRise * (1 - d / u.can)) * dt;
          else k = u.guns * FC.gunShot * (1 - FC.gunFall * (d / u.range)) * (e.form === 'column' || e.form === 'square' ? FC.gunCol : 1) * dt;
        }
        if (!k) continue;
        const mark = e.form === 'column' && u.cat === 'inf' ? FC.colMark : e.form === 'square' ? FC.squareMark : e.form === 'skirmish' ? FC.skirMark : 1;
        e.hit += k * mark * (e.cover || 1);
        e.hitBy = true;
        // For the dev tools (fcerr.cjs): losses by the arm that caused them, when asked for.
        if (S.log) { const a = u.cat + (u.skirm ? '-skirm' : ''); S.log[e.side][a] = (S.log[e.side][a] || 0) + k * mark * (e.cover || 1); }
      }
      for (const u of live) u.moved = false;
      // Losses, nerve, breaking, recovery.
      for (const u of live) {
        // Each side's losses scaled by what experience has taught (calib.loss for ours, calib.kill
        // for his; see calibrate).
        const h = Math.min(u.n, u.hit * (u.side === calib.side ? calib.loss || 1 : calib.kill || 1));
        if (h > 0) {
          u.n -= h;
          let sup = 0;
          for (const o of bySide[u.side]) if (o !== u && o.cat !== 'art' && !o.skirm && dist2(o.x, o.z, u.x, u.z) < 45 * 45) sup += clamp((o.mor - 20) / 40, 0, 1);
          u.mor -= h * (FC.nerveMan / Math.max(1, u.n0)) * clamp(1 - 0.2 * sup, 0.6, 1.25);
          u.maxMor = Math.min(u.maxMor, u.maxMor0 * (0.55 + 0.45 * u.n / Math.max(1, u.n0)));
        } else u.mor = Math.min(u.maxMor, u.mor + FC.recover * dt);
        // The nerve test of M3, as an accumulated hazard: a unit low on nerve and under fire
        // breaks when the chance of breaking has added up to one.
        if (u.mor < 26 && u.hitBy) u.hz += Math.pow((26 - Math.max(0, u.mor)) / 26, 1.6) * 0.45 * dt;
        if (u.mor < 4 || u.hz >= 1 || u.n < u.n0 * 0.14) u.rout = true;
      }
      // Places change hands as in the game: held by whoever alone stands on them.
      for (const o of S.objs) {
        const c = [0, 0];
        for (const u of live) if (!u.rout && dist2(u.x, u.z, o.x, o.z) < (o.r + 6) * (o.r + 6)) c[u.side] += u.n;
        if (c[0] && !c[1]) o.prog = clamp(o.prog - 0.05 * dt, -1, 1);
        else if (c[1] && !c[0]) o.prog = clamp(o.prog + 0.05 * dt, -1, 1);
        if (o.prog <= -1) o.owner = 0; else if (o.prog >= 1) o.owner = 1;
      }
    }
    Forecast.ended(S);
    return S;
  }
  // Each army's strength as the game reckons it (Sim.strength): men standing over men at the
  // start, a unit broken but able to rally counting half.
  static strength(S) {
    const a = [0, 0], b = S.base ? S.base.slice() : [0, 0];
    for (const u of S.units) {
      if (!S.base) b[u.side] += u.n0;
      a[u.side] += u.rout ? (u.cat !== 'art' && u.n >= u.n0 * 0.3 ? u.n * 0.5 : 0) : u.n;
    }
    // (A side with nobody on the field at all, as in some tests, is not an army that has broken.)
    return [b[0] ? a[0] / b[0] : 1, b[1] ? a[1] / b[1] : 1];
  }
  // Whether the battle is over, as the game decides it (Sim.checkEnd): an army below its breaking
  // strength has lost, and at nightfall the side with more places wins, or with equal places the
  // stronger. The result is kept in S.over.
  static ended(S) {
    if (S.over) return true;
    const s = Forecast.strength(S), at = S.breakAt || [0.3, 0.3];
    if (s[0] < at[0] || s[1] < at[1]) S.over = { winner: s[0] < s[1] ? 1 : 0, why: 'broken', margin: 1 };
    else if (S.t >= S.limit - 1e-6) {
      const own = [0, 0];
      for (const o of S.objs) if (o.owner >= 0) own[o.owner]++;
      // With equal places the stronger army has the field, by however little: a result that
      // close is counted as close (margin), not as a whole victory.
      if (own[0] === own[1]) S.over = { winner: s[0] > s[1] ? 0 : 1, why: 'night', margin: clamp(Math.abs(s[0] - s[1]) / 0.1, 0, 1) };
      else S.over = { winner: own[0] > own[1] ? 0 : 1, why: 'night', margin: 1 };
    }
    return !!S.over;
  }
  // Horse (M11). Infantry charged by horse forms square if it is free to (as the General orders
  // it), and breaks it again once the horse has gone. Horse charges where a charge would succeed, as the
  // General's cavalry looks for prey: a shaken line, a line it can take in the flank, a battery
  // left alone; horse meets horse that comes close. A charge is settled on contact in
  // expectation: the target breaks if the measured chance is better than even, and each side
  // loses the measured men for the regiment's size. Horse that has charged rests a while.
  static horse(S, live, dt) {
    const C = FC.cav;
    // A square breaks again once no horse of his is near.
    for (const u of live) {
      if (u.form !== 'square' || u.fixedForm) continue;
      if (!live.some((e) => e.side !== u.side && e.cat === 'cav' && !e.rout && dist2(e.x, e.z, u.x, u.z) < 70 * 70)) { u.form = 'line'; u.formT = 4; }
    }
    for (const u of live) {
      if (u.cat !== 'cav' || u.rout) continue;
      if (u.cdT > 0) { u.cdT -= dt; continue; }
      if (u.mor < 44) continue;
      // Horse meets horse.
      let foe = null, fd = 1e9;
      for (const e of live) if (e.cat === 'cav' && e.side !== u.side && !e.rout) { const d = fcHyp(e.x - u.x, e.z - u.z); if (d < fd) { fd = d; foe = e; } }
      if (foe && fd < 40) { Forecast.melee(u, foe); continue; }
      let best = null, bp = 0.5, kind = null;
      for (const e of live) {
        if (e.side === u.side || e.rout || e.cat === 'cav') continue;
        const d = fcHyp(e.x - u.x, e.z - u.z);
        if (d > C.reach) continue;
        let k;
        if (e.cat === 'art') {
          if (live.some((f) => f.side === e.side && f.cat === 'inf' && !f.skirm && dist2(f.x, f.z, e.x, e.z) < 30 * 30)) continue;
          k = 'battery';
        } else if (e.form === 'square') continue;
        // From more than 1.3 rad off its front (cos 1.3 = 0.267): a flank.
        else if ((u.x - e.x) * Math.sin(e.dir) + (u.z - e.z) * Math.cos(e.dir) < 0.267 * d) k = 'flank';
        else k = e.mor <= 50 || e.formT > 0 ? 'shaken' : 'steady';
        if (C[k].p >= bp) { bp = C[k].p; best = e; kind = k; }
      }
      if (!best) continue;
      // Infantry charged forms square, as the General orders it, if it can: not fixed in its
      // formation and not engaged with our foot close by. The charge is then called off.
      if (best.cat === 'inf' && !best.fixedForm && !live.some((f) => f.side === u.side && f.cat === 'inf' && !f.skirm && dist2(f.x, f.z, best.x, best.z) < 40 * 40)) {
        best.form = 'square'; best.charged = true; u.cdT = 10;
        continue;
      }
      const dx = best.x - u.x, dz = best.z - u.z, d = fcHyp(dx, dz), step = Math.min(d, u.sp * C.gallop * dt);
      // On the very spot of its prey (units of the forecast have no bodies to keep them apart)
      // there is no direction to ride in: it is in contact already, and afterwards falls back
      // the way it came, which is the way it faces.
      const ux = d > 1e-6 ? dx / d : Math.sin(u.dir), uz = d > 1e-6 ? dz / d : Math.cos(u.dir);
      u.x += ux * step; u.z += uz * step; if (d > 1e-6) u.dir = Math.atan2(dx, dz);
      u.charged = true;
      if (d - step > C.contact) continue;
      const r = C[kind], k = u.n / 20;
      best.n = Math.max(0, best.n - r.t * k);
      u.n = Math.max(0, u.n - r.c * clamp(best.n / (best.cat === 'art' ? 15 : 46), 0.5, 1.5));
      if (r.p >= 0.5) {
        best.rout = true;
        if (best.cat === 'art') best.guns = 0;
      } else { u.mor -= 20; best.mor -= 8; }
      u.cdT = C.rest;
      u.x -= ux * 20; u.z -= uz * 20;
    }
  }
  // Horse against horse, by weight: men, quality and nerve. The loser rides off broken.
  static melee(a, b) {
    const w = (u) => u.n * u.melee * (0.5 + Math.max(0, u.mor) / 100) / u.armour;
    const wa = w(a), wb = w(b), win = wa >= wb ? a : b, lose = win === a ? b : a;
    lose.n *= 0.75; win.n *= 0.9; lose.rout = true; win.cdT = FC.cav.rest;
  }
  // A bayonet charge settled as in M7, in expectation: the closing volley, then nerve against
  // nerve. A charge from the flank keeps its momentum; one against steady men falters.
  static shock(S, a, d, calib) {
    if (a.done['shock' + d.id]) return;
    if (a.done === FC.none) a.done = {};
    a.done['shock' + d.id] = true;
    const frontal = Math.abs(angDiff(d.dir, Math.atan2(a.x - d.x, a.z - d.z))) < 1.3;
    const steady = frontal && d.mor > 35 && d.form !== 'skirmish';
    if (steady) {
      const volley = d.n * FC.musket * fcFall(10, d.range || 37) * 3;
      a.n -= Math.min(a.n, volley);
      a.mor -= 6 + (40 * volley) / Math.max(1, a.n);
    }
    // Walls and houses hold a charge as they hold off fire.
    const p = clamp(0.5 + (a.mor - d.mor) / 40 - (steady ? 0.15 : 0) + (frontal ? 0 : 0.3) - (1 - (d.cover || 1)) * 0.3 + (calib.assault || 0), 0.1, 0.92);
    d.mor -= 34 * p; a.mor -= 14 * (1 - p);
    if (d.mor < 26 || p > 0.6) { d.rout = d.mor < 26 || d.rout; if (!d.rout) { d.x -= Math.sin(d.dir) * 18; d.z -= Math.cos(d.dir) * 18; } }
    if (p < 0.5) { a.task = { k: 'hold' }; a.x -= Math.sin(a.dir) * 18; a.z -= Math.cos(a.dir) * 18; }
  }
  // How good the position is for `side`: places held (worth more as nightfall nears), combat
  // power left on each side weighted by nerve, an army broken or not, the reserve still in hand.
  static value(S, side) {
    const left = Math.max(0, S.limit - S.t), late = 1 - left / Math.max(1, S.limit);
    const objW = 40 + 80 * late;
    let v = 0;
    for (const o of S.objs) {
      const own = side === 0 ? -o.prog : o.prog;
      v += o.owner === side ? objW : o.owner === 1 - side ? -objW : own * objW * 0.5;
    }
    const pw = [0, 0];
    for (const u of S.units) {
      if (u.rout) { pw[u.side] += u.n * 0.15; continue; }
      pw[u.side] += u.n * (0.5 + Math.max(0, u.mor) / 100) * (u.cat === 'art' ? 2 : u.cat === 'cav' ? 1.6 : 1);
    }
    v += (pw[side] - pw[1 - side]) * 0.6;
    if (S.units.some((u) => u.side === side && u.guard && !u.rout && (!u.task || u.task.k === 'hold'))) v += 12;
    // The result of the battle comes before the position, and no position outweighs it: a
    // thousand for the field won or lost, with a fifth of the position (bounded) to rank one
    // victory above another. An army is beaten when it breaks, and the approach to that is a
    // slope, not a cliff that makes scores jump: over the last tenth of its strength above its
    // breaking point the position counts for less and less and the coming result for more and
    // more. Strength is reckoned as the game reckons it (Forecast.strength): against the army as
    // it took the field, the units already destroyed included, and against its own breaking
    // point (S.breakAt).
    const st = Forecast.strength(S), at = S.breakAt || [0.3, 0.3];
    const near = [0, 1].map((k) => clamp((at[k] + 0.1 - st[k]) / 0.1, 0, 1)), tie = 0.2 * clamp(v, -500, 500);
    // A result comes first however narrow: a win is worth 150 at the least and up to a thousand
    // with its margin, a defeat the same below nothing, and the position (a fifth of it, a
    // hundred at most) only ranks one win above another. No defeat is worth more than any win.
    if (S.over) return (S.over.winner === side ? 1 : -1) * (150 + 850 * S.over.margin) + tie;
    const m = Math.max(near[0], near[1]);
    return m > 0 ? v + (1000 * (near[1 - side] - near[side]) + tie - v) * m : v;
  }
}

// Arrival times, reckoned one way for the General (usable) and for the forecast (Plans.feasible):
// who can be in the fight at a place by when.
const Travel = {
  // An attacking battalion d paces from a place: the time to come within musket range of it
  // (35 paces) at a column's pace over average ground, and a few seconds more to form column
  // first on a long march.
  attack(d, speed, column) { const m = Math.max(0, d - 35); return m / (speed * 1.14 * 0.85) + (!column && m > 60 ? 4 : 0); },
  // A unit of his free to come to a place d paces off: the time to come within reach of it.
  support(d, speed) { return Math.max(0, d - 50) / (speed * 0.9); },
};

// Courses of action. A plan is a small record (kind, target place, flank, how many more
// battalions to draw in, whether the reserve goes) that `Plans.assign` turns into tasks for every
// unit of its side in the abstract battle, and General (ai.js) into orders for the real one.
const Plans = {
  ahead(side) { return side === 0 ? 1 : -1; },
  nearestObj(S, x, z) { let b = 0, bd = 1e12; S.objs.forEach((o, i) => { const d = dist2(o.x, o.z, x, z); if (d < bd) { bd = d; b = i; } }); return b; },
  // The courses open to `side` from S.
  candidates(S, side) {
    const out = [{ kind: 'hold' }];
    const theirs = S.objs.map((o, i) => i).filter((i) => S.objs[i].owner !== side);
    for (const i of theirs) {
      out.push({ kind: 'assault', o: i, mass: 0 }, { kind: 'assault', o: i, mass: 2 }, { kind: 'assault', o: i, mass: 2, reserve: true });
      for (const f of [-1, 1]) if (Plans.flankPoint(S, side, i, f)) out.push({ kind: 'turn', o: i, flank: f });
      for (const j of S.objs.map((o, k) => k)) if (j !== i) out.push({ kind: 'feint', o: i, f: j });
    }
    for (const i of S.objs.map((o, k) => k).filter((k) => S.objs[k].owner === side)) out.push({ kind: 'counter', o: i });
    return out;
  },
  // The replies we expect from the other side to a plan of ours, each with how likely we think
  // it (w) from the opponent model. He holds, reinforces the place threatened, counter-attacks
  // there, or strikes at a place of ours. Against a feint he may take the bait and reinforce the
  // place shown, or see through it and reinforce the place struck: which, is a belief about this
  // opponent (Opponent.baitP), not something assumed.
  replies(S, side, plan, opp) {
    const O = opp || new Opponent();
    const out = [{ kind: 'hold', w: O.weight('hold') }];
    if (plan.kind === 'feint') {
      const b = O.baitP(), wr = O.weight('reinforce');
      out.push({ kind: 'reinforce', o: plan.f, w: wr * b, bait: true }, { kind: 'reinforce', o: plan.o, w: wr * (1 - b) }, { kind: 'counter', o: plan.o, w: O.weight('counter') });
    } else if (plan.o !== undefined) out.push({ kind: 'reinforce', o: plan.o, w: O.weight('reinforce') }, { kind: 'counter', o: plan.o, w: O.weight('counter') });
    const mine = S.objs.map((o, i) => i).filter((i) => S.objs[i].owner !== side);
    if (mine.length) {
      // His best counter-stroke at a place of ours.
      const tgt = mine.reduce((a, i) => (Plans.weakness(S, side, i) > Plans.weakness(S, side, a) ? i : a));
      out.push({ kind: 'assault', o: tgt, mass: 0, w: O.weight('assault') });
    }
    return out;
  },
  // How weakly the place is held against `side` (the more, the better a target).
  weakness(S, side, i) {
    const o = S.objs[i];
    let mine = 0, theirs = 0;
    for (const u of S.units) if (!u.rout && dist2(u.x, u.z, o.x, o.z) < 70 * 70) (u.side === side ? (mine += u.n) : (theirs += u.n));
    return mine - theirs;
  },
  // The assembly point off the end of the enemy's line about place i on flank f, if it is open.
  flankPoint(S, side, i, f) {
    const o = S.objs[i], ah = Plans.ahead(side);
    const front = S.units.filter((u) => u.side !== side && !u.rout && u.cat !== 'cav' && !u.skirm && Math.abs((u.z - o.z) * ah) < 70);
    if (front.length < 1) return null;
    const end = front.reduce((a, u) => ((u.x - a.x) * f > 0 ? u : a));
    const x = end.x + f * 46, z = end.z - ah * 6;
    if (x < 15 || x > S.W - 15) return null;
    if (S.units.some((u) => u.side !== side && !u.rout && !u.skirm && u.cat !== 'art' && dist2(u.x, u.z, x, z) < 42 * 42)) return null;
    return [x, z];
  },
  // Turns a plan into tasks for every unit of `side` in S.
  assign(S, side, plan) {
    const my = S.units.filter((u) => u.side === side && !u.rout);
    for (const u of my) u.task = { k: 'hold' };
    if (!plan || plan.kind === 'hold') return;
    const ah = Plans.ahead(side), inf = my.filter((u) => u.cat === 'inf' && !u.skirm);
    // An army whose General has told the staff its order of battle attacks by it.
    const duty = S.duty && S.duty[side] && ['assault', 'turn', 'feint'].includes(plan.kind) ? S.duty[side].of(plan) : null;
    if (duty) { Plans.byDuty(S, side, plan, my, inf, duty); return; }
    // Places of ours the enemy threatens keep holders, as the General keeps them (ai.js plan): enough
    // weight to meet the threat, at least one battalion. The threat is his weight on the place and,
    // at half, within a couple of minutes' march of it (the forecast does not know which way his
    // troops are heading, which the General reads from their marching). Unless the plan is about
    // that place.
    const wt = (u) => u.n * (0.3 + 0.7 * Math.max(0, u.mor) / Math.max(1, u.maxMor0)) * (u.cat === 'art' ? 0 : u.cat === 'cav' ? 1.3 : 1);
    const keep = new Set();
    S.objs.forEach((o, i) => {
      if (o.owner !== side || i === plan.o) return;
      let threat = 0;
      for (const u of S.units) {
        if (u.side === side || u.rout) continue;
        const d2 = dist2(u.x, u.z, o.x, o.z);
        if (d2 < 55 * 55) threat += wt(u); else if (d2 < 115 * 115) threat += wt(u) * 0.5;
      }
      if (!threat) return;
      let w = 0;
      while (w === 0 || w < threat * 0.85) {
        const h = inf.filter((u) => !keep.has(u)).sort((a, b) => dist2(a.x, a.z, o.x, o.z) - dist2(b.x, b.z, o.x, o.z))[0];
        if (!h) break;
        keep.add(h); w += wt(h);
      }
    });
    const free = inf.filter((u) => !keep.has(u) && !u.guard);
    const res = inf.find((u) => u.guard);
    const o = plan.o !== undefined ? S.objs[plan.o] : null;
    const byDist = (x, z) => free.slice().sort((a, b) => dist2(a.x, a.z, x, z) - dist2(b.x, b.z, x, z));
    const guns = (x, z) => Plans.guns(my, x, z);
    if (plan.kind === 'assault' || plan.kind === 'turn') {
      // The battalions whose sector faces the place, and as many more as the plan draws in.
      const facing = free.filter((u) => Plans.nearestObj(S, u.x, u.z) === plan.o);
      const n = Math.max(2, facing.length) + (plan.mass || 0);
      const att = byDist(o.x, o.z).slice(0, n);
      // An attack the General would put off for want of odds: they stand at their start line.
      // The reserve sent with the attack keeps the attack's timetable, as it does on the field
      // (frame): behind the attack while it waits, in with it when it goes.
      const grp = att.concat(plan.reserve && res ? [res] : []);
      if (!Plans.feasible(S, side, plan.o, grp)) {
        for (const u of grp) u.task = { k: 'wait', x: o.x, z: o.z, until: Infinity };
        guns(o.x, o.z);
        return;
      }
      if (plan.kind === 'turn') {
        const p = Plans.flankPoint(S, side, plan.o, plan.flank);
        // The two battalions furthest back go round; the rest wait for them, then all go in. A
        // brigade already on its way round for this place carries on from where it is.
        const going = my.filter((u) => u.brig && u.brig.o === plan.o);
        const turners = going.length ? going : att.slice().sort((a, b) => (a.z - b.z) * ah).slice(0, 2);
        for (const u of turners) {
          const b = u.brig, q = b ? b.asm : p;
          if (b && b.state !== 'assemble') { S.flags = S.flags || {}; S.flags.turned = true; u.task = { k: 'go', x: o.x, z: o.z, attack: true }; }
          else u.task = { k: 'go', x: q[0], z: q[1], then: 'turned', next: [o.x, o.z] };
        }
        for (const u of grp) if (!turners.includes(u)) u.task = { k: 'wait', x: o.x, z: o.z, until: S.t + 150, flag: 'turned' };
      } else {
        // The attack keeps the General's timetable: while his preparation runs (the guns at work,
        // the battalions staging), they stand at the start line; then they go in. S.prep[side] is
        // the preparation still to run, set by the General who asks (0: go now).
        const prep = (S.prep && S.prep[side]) || 0;
        for (const u of grp) u.task = prep > 0 ? { k: 'wait', x: o.x, z: o.z, until: S.t + prep } : { k: 'go', x: o.x, z: o.z, attack: true };
      }
      guns(o.x, o.z);
      return;
    }
    if (plan.kind === 'feint') {
      // Two battalions and the guns make a show at f, standing just out of musket range: a
      // demonstration threatens without committing, so the enemy must answer it but cannot
      // destroy it. After a minute the rest strike at o.
      const f = S.objs[plan.f];
      const show = byDist(f.x, f.z).slice(0, 2);
      for (const u of show) u.task = { k: 'pin', x: f.x, z: f.z, r: 55 };
      // The strike is the weight a direct assault with the same mass would have, no more: the
      // feint's only advantage is deception.
      const facing = free.filter((u) => !show.includes(u) && Plans.nearestObj(S, u.x, u.z) === plan.o);
      const strike = byDist(o.x, o.z).filter((u) => !show.includes(u)).slice(0, Math.max(2, facing.length) + 2);
      for (const u of strike) u.task = { k: 'wait', x: o.x, z: o.z, until: S.t + 60 };
      guns(f.x, f.z);
      return;
    }
    if (plan.kind === 'counter' || plan.kind === 'reinforce') {
      // Everything free goes to the place (a reinforcement) or the reserve and the nearest
      // battalion strike at whoever comes on to it (a counter-attack).
      if (plan.kind === 'reinforce') for (const u of free) u.task = { k: 'go', x: o.x, z: o.z, attack: false };
      else {
        const c = byDist(o.x, o.z).slice(0, 1).concat(res ? [res] : []);
        for (const u of c) u.task = { k: 'wait', x: o.x, z: o.z, until: S.t + 30 };
      }
    }
  },
  // The batteries out of reach of (x, z) drive up to within two thirds of their range of it.
  guns(my, x, z) {
    for (const g of my) {
      if (g.cat !== 'art') continue;
      const d = fcHyp(g.x - x, g.z - z);
      if (d > g.range * 0.8) { const k = (d - g.range * 0.65) / d; g.task = { k: 'go', x: g.x + (x - g.x) * k, z: g.z + (z - g.z) * k }; }
    }
  },
  // An attacking plan for an army whose General has told the staff its order of battle
  // (General.dutyTable): every battalion does in the forecast what it would be given to do on
  // the field under this plan. The first line pins the enemy at his other places from musket
  // range and holds our own, the battalions facing the place and those drawn in to it attack,
  // the second line behind them follows, two battalions of the second line go round the flank
  // if the plan turns it, and the reserve goes if the plan sends it. What the commander weighs
  // is then the battle his army would fight, not a likeness of it in which the nearest
  // battalions attack and the rest of the line stands still.
  byDuty(S, side, plan, my, inf, duty) {
    const o = S.objs[plan.o], res = inf.find((u) => u.guard), att = [], turners = [];
    for (const u of inf) {
      if (u.brig && u.brig.o === plan.o) { turners.push(u); continue; }
      const d = duty.get(u.id);
      if (!d) continue;
      if (d.kind === 'turn') turners.push(u);
      else if (d.kind === 'assault') att.push(u);
      else if (d.kind === 'pin') u.task = { k: 'pin', x: d.x, z: d.z, r: 6 };
    }
    const f = plan.kind === 'feint' && S.objs[plan.f] ? S.objs[plan.f] : o;
    // The reserve sent with the attack keeps the attack's timetable, as it does on the field
    // (frame): behind the centre of the attack while the guns prepare or the turning column is
    // still on its way, and in on the place when the columns go.
    if (plan.reserve && res && !att.includes(res) && !turners.includes(res)) att.push(res);
    const all = att.concat(turners);
    if (!all.length) { Plans.guns(my, f.x, f.z); return; }
    // An attack the General would put off for want of odds: they stand at their start line.
    if (!Plans.feasible(S, side, plan.o, all)) {
      for (const u of all) u.task = { k: 'wait', x: o.x, z: o.z, until: Infinity };
      Plans.guns(my, o.x, o.z);
      return;
    }
    const p = plan.kind === 'turn' ? Plans.flankPoint(S, side, plan.o, plan.flank) : null;
    if (plan.kind === 'turn' && turners.length && (p || turners.every((u) => u.brig))) {
      // The battalions going round carry on from where they are, the rest wait for them.
      for (const u of turners) {
        const b = u.brig, q = b ? b.asm : p;
        if (b && b.state !== 'assemble') { S.flags = S.flags || {}; S.flags.turned = true; u.task = { k: 'go', x: o.x, z: o.z, attack: true }; }
        else u.task = { k: 'go', x: q[0], z: q[1], then: 'turned', next: [o.x, o.z] };
      }
      for (const u of att) u.task = { k: 'wait', x: o.x, z: o.z, until: S.t + 150, flag: 'turned' };
    } else {
      // The General's timetable: the attack stands at its start line while his preparation runs
      // (S.prep), or for a minute while the show is made at the other place, then goes in.
      const prep = (S.prep && S.prep[side]) || 0, until = plan.kind === 'feint' ? S.t + 60 : prep > 0 ? S.t + prep : 0;
      for (const u of att.concat(turners)) u.task = until ? { k: 'wait', x: o.x, z: o.z, until } : { k: 'go', x: o.x, z: o.z, attack: true };
    }
    Plans.guns(my, f.x, f.z);
  },
  // Every form an assault on place o can take (how many drawn in, from which side, with the
  // reserve or without): the whole space the refinements move in.
  forms(o) {
    const out = [];
    for (const reserve of [false, true]) for (let mass = 0; mass <= 3; mass++) for (const from of mass ? [0, -1, 1] : [0]) {
      const q = { kind: 'assault', o, mass };
      if (from) q.from = from;
      if (reserve) q.reserve = true;
      out.push(q);
    }
    return out;
  },
  // Whether the General would go in (ai.js operation, usable): our attack group's weight against
  // the enemy on the place and, at 0.6, his troops free to come to it (not pinned by our foot,
  // not holding a place of his own). Short of 1.1 to 1 the attack is put off, and the forecast
  // must not count on it.
  feasible(S, side, oi, att) {
    const o = S.objs[oi], wt = (u) => u.n * (0.3 + 0.7 * Math.max(0, u.mor) / Math.max(1, u.maxMor0)) * (u.cat === 'art' ? 2 : u.cat === 'cav' ? 1.3 : 1);
    const ours = att.reduce((a, u) => a + wt(u), 0);
    // When the bulk of the attack can be there (the middle arrival), as the General reckons it:
    // a battalion of his that cannot come up by then does not count against it.
    const ts = att.map((u) => Travel.attack(fcHyp(u.x - o.x, u.z - o.z), u.sp, u.form === 'column')).sort((a, b) => a - b), tc = ts.length ? ts[ts.length >> 1] : 0;
    let theirs = 0;
    for (const e of S.units) {
      if (e.side === side || e.rout || e.cat === 'cav') continue;
      const d2 = dist2(e.x, e.z, o.x, o.z);
      if (d2 < 55 * 55) { theirs += wt(e); continue; }
      if (d2 > 160 * 160 || Travel.support(Math.sqrt(d2), e.sp) > tc) continue;
      const pinned = S.units.some((u) => u.side === side && u.cat === 'inf' && !u.rout && dist2(u.x, u.z, e.x, e.z) < 50 * 50);
      const holding = S.objs.some((q, j) => j !== oi && dist2(q.x, q.z, e.x, e.z) < 50 * 50);
      if (!pinned && !holding) theirs += wt(e) * 0.6;
    }
    return ours >= theirs * 1.1;
  },
  // The follow-ups open to us halfway through a forecast.
  follow(S, side, plan, f) {
    if (f === 'carry') return;
    const my = S.units.filter((u) => u.side === side && !u.rout);
    if (f === 'break') for (const u of my) if (u.task && u.task.attack) u.task = { k: 'hold' };
    if (f === 'reserve' && plan.o !== undefined) {
      const o = S.objs[plan.o], res = my.find((u) => u.guard);
      if (res) res.task = { k: 'go', x: o.x, z: o.z, attack: true };
    }
  },
  key(p) { return p ? [p.kind, p.o, p.f, p.flank, p.mass, p.from ? (p.from < 0 ? 'W' : 'E') : '', p.reserve ? 'R' : ''].filter((v) => v !== undefined && v !== '').join(':') : 'none'; },
  // The refinements of an assault: the same attack with one battalion more or fewer drawn in to
  // it, or with the battalions drawn in taken from the line to the west of the place only, or to
  // the east only (from). These are the changes of allocation that keep the order of battle: a
  // neighbour joins the attack or stays where it is, and nobody crosses anybody's front.
  // `held` is the concentration the army has already made at a place ({ o, n, from }): battalions
  // once drawn in stay with the attack, so a refinement that would thin it, or would only change
  // the side it was drawn from, could not be carried out and is not offered. A larger one draws
  // its further battalions from the side it names.
  variants(p, held = null) {
    if (!p || p.kind !== 'assault') return [];
    const h = held && held.o === p.o ? held : null, out = [];
    // (A plan that asks for less than has been drawn in already is, in effect, the concentration
    // as it stands, and is refined from there.)
    const under = h && (p.mass || 0) <= h.n, m = under ? h.n : p.mass || 0, f = under ? h.from || 0 : p.from || 0;
    const add = (mass, from) => {
      if (mass < 0 || mass > 3 || (mass === m && from === f)) return;
      if (h && (mass < h.n || (mass === h.n && (from || 0) !== (h.from || 0)))) return;
      const q = { kind: 'assault', o: p.o, mass };
      if (from && mass) q.from = from;
      if (p.reserve) q.reserve = true;
      out.push(q);
    };
    add(m - 1, m - 1 > 0 ? f : 0); add(m + 1, f);
    if (m > 0) for (const s of [-1, 1, 0]) add(m, s);
    return out;
  },
};

// What we believe of the opponent: how he answers a threat to one of his places, and whether he
// takes the bait of a feint. Counts of distinct episodes on a prior, relaxing toward the prior
// without fresh evidence, so that one episode does not label him for the rest of the battle.
class Opponent {
  constructor() {
    this.prior = { hold: 1.4, reinforce: 1.4, counter: 0.6, assault: 0.6 }; this.c = { ...this.prior };
    this.bait0 = [1, 1]; this.bait = [1, 1];
  }
  observe(kind) {
    for (const k in this.c) this.c[k] = this.prior[k] + (this.c[k] - this.prior[k]) * 0.9;
    this.c[kind] = (this.c[kind] || 0) + 1;
  }
  observeBait(taken) {
    for (const i of [0, 1]) this.bait[i] = this.bait0[i] + (this.bait[i] - this.bait0[i]) * 0.9;
    this.bait[taken ? 0 : 1] += 1;
  }
  weight(kind) { const tot = Object.values(this.c).reduce((a, v) => a + v, 0); return (this.c[kind] || 0) / tot; }
  baitP() { return this.bait[0] / (this.bait[0] + this.bait[1]); }
}

// The search: each plan of ours against each likely reply over the horizon, with our follow-up
// chosen at the halfway point. A plan's score blends its expected value (replies weighted by the
// opponent model) and its worst case; a cautious general leans on the worst case.
const Commander = {
  // Long enough for the slowest course on offer, a march round a flank, to play out: a short
  // horizon would always prefer the quick blow.
  horizon: 240,
  // What the forecast expects at a moment: our men and his, units broken, the places, and for a
  // plan against a place, who holds it.
  mark(S, side, plan) {
    const men = [0, 0], broken = [0, 0];
    for (const u of S.units) { if (u.rout) broken[u.side]++; else men[u.side] += u.n; }
    const o = plan && plan.o !== undefined ? S.objs[plan.o] : null;
    return { t: S.t, men, broken, owners: S.objs.map((q) => q.owner), owner: o ? o.owner : null, turnedT: S.flags && S.flags.turnedT };
  },
  // One reply to one plan played out over the horizon, with our follow-up chosen at the halfway
  // point (follow-ups that would change nothing are skipped). The value, and the course expected
  // under the follow-up chosen.
  playout(S0, side, plan, r, calib) {
    const S = Forecast.clone(S0);
    S.flags = {};
    Plans.assign(S, side, plan);
    Plans.assign(S, 1 - side, r);
    Forecast.run(S, Commander.horizon / 2, calib);
    const mid = Commander.mark(S, side, plan);
    const attacking = S.units.some((u) => u.side === side && !u.rout && u.task && u.task.attack);
    const reserve = plan.o !== undefined && S.units.some((u) => u.side === side && u.guard && !u.rout && !(u.task && u.task.attack));
    let v = -1e9, end = null, fol = 'carry';
    for (const f of ['carry', 'break', 'reserve']) {
      if ((f === 'break' && !attacking) || (f === 'reserve' && !reserve)) continue;
      const S2 = Forecast.clone(S);
      Plans.follow(S2, side, plan, f);
      Forecast.run(S2, Commander.horizon / 2, calib);
      const w = Forecast.value(S2, side);
      if (w > v) { v = w; end = Commander.mark(S2, side, plan); fol = f; }
    }
    return { v, mid, end, fol };
  },
  // A plan's score from its replies: expected value under the opponent model blended with the
  // worst case, a cautious general leaning on the worst case. Carries the course expected under
  // the likeliest reply.
  score(plan, rows, caution) {
    const tw = rows.reduce((a, [r]) => a + r.w, 0) || 1;
    const E = rows.reduce((a, [r, o]) => a + o.v * r.w, 0) / tw, worst = Math.min(...rows.map(([, o]) => o.v));
    const likely = rows.reduce((a, x) => (x[0].w > a[0].w ? x : a));
    return { plan, score: (1 - caution) * E + caution * worst, E, worst, replies: rows.map(([r, o]) => [r.kind + (r.bait ? '(bait)' : ''), Math.round(o.v)]), expect: { reply: likely[0].kind, mid: likely[1].mid, end: likely[1].end } };
  },
  evaluate(S0, side, plan, opp, calib, caution) {
    const rows = Plans.replies(S0, 1 - side, plan, opp).map((r) => [r, Commander.playout(S0, side, plan, r, calib)]);
    return Commander.score(plan, rows, caution);
  },
  // The staff's work as a job done a few playouts at a time (work), so that a General can spread
  // a consultation over many turns; result ranks the plans once it is done. It goes in two
  // passes: every plan against his holding fast, then the best few (and the plan in hand, keep)
  // against all his replies. A plan that does badly even when he does nothing is not worth
  // weighing against everything he might do.
  // It goes in three passes. First every plan against two of his replies: his holding fast, and
  // the reply that would hurt it most (his counter-attack at the place, or for a plan that
  // attacks nothing his stroke at a place of ours). A plan that looks well only while he does
  // nothing is thus found out before it is preferred to a sounder one. Then the best few (and
  // the plan in hand, keep) against the rest of his replies. Then the refinements of the best
  // plan (Plans.variants), each against all his replies.
  job(S, side, opp, calib, caution, keep = null, best = 5, keepPlan = null) {
    const plans = Plans.candidates(S, side), reps = new Map();
    // The plan in hand is weighed again even when it is a refinement adopted earlier and not one
    // of the standing courses, while its place is still to be taken.
    if (keepPlan && keepPlan.o !== undefined && S.objs[keepPlan.o] && S.objs[keepPlan.o].owner !== side && !plans.some((p) => Plans.key(p) === Plans.key(keepPlan))) plans.push({ ...keepPlan });
    for (const p of plans) reps.set(p, Plans.replies(S, 1 - side, p, opp));
    const tasks = [];
    for (const p of plans) {
      const r = reps.get(p), hard = r.find((q) => q.kind === 'counter') || r[r.length - 1];
      tasks.push([p, r[0]]);
      if (hard !== r[0]) tasks.push([p, hard]);
    }
    return { S, side, opp, calib, caution, plans, reps, tasks, i: 0, pass: 1, keep, best, rows: new Map() };
  },
  work(J, n = 1) {
    while (n-- > 0) {
      if (J.i >= J.tasks.length) {
        if (J.pass === 3) break;
        J.i = 0; J.tasks = [];
        if (J.pass === 1) {
          // The second pass: the plans worth weighing, by their score against the two replies
          // tried so far, against the rest of his replies.
          J.pass = 2;
          const v = (p) => Commander.score(p, J.rows.get(p), J.caution).score;
          const top = J.plans.slice().sort((a, b) => v(b) - v(a)).slice(0, J.best);
          const kp = J.keep && J.plans.find((p) => Plans.key(p) === J.keep);
          if (kp && !top.includes(kp)) top.push(kp);
          J.plans = top;
          for (const p of top) { const done = new Set(J.rows.get(p).map(([r]) => r)); for (const r of J.reps.get(p)) if (!done.has(r)) J.tasks.push([p, r]); }
        } else {
          // The third pass: the refinements of the best plan, each against all his replies.
          J.pass = 3;
          const have = new Set(J.plans.map((p) => Plans.key(p)));
          for (const q of Plans.variants(Commander.result(J)[0].plan, J.S.held && J.S.held[J.side])) {
            if (have.has(Plans.key(q))) continue;
            q.refined = true;
            J.reps.set(q, Plans.replies(J.S, 1 - J.side, q, J.opp));
            J.plans.push(q);
            for (const r of J.reps.get(q)) J.tasks.push([q, r]);
          }
        }
        n++;
        continue;
      }
      const [p, r] = J.tasks[J.i++];
      if (!J.rows.has(p)) J.rows.set(p, []);
      J.rows.get(p).push([r, Commander.playout(J.S, J.side, p, r, J.calib)]);
    }
    return J.pass === 3 && J.i >= J.tasks.length;
  },
  // (A refinement must beat the plan it refines clearly, by twelve points: the forecast is
  // jumpy near the breaking points of units, and a search that tries many small changes of
  // one plan would otherwise pick the luckiest reading, not the best allocation.)
  result(J) {
    return J.plans.filter((p) => J.rows.has(p)).map((p) => { const s = Commander.score(p, J.rows.get(p), J.caution); if (p.refined) s.score -= 12; return s; }).sort((a, b) => b.score - a.score);
  },
  // Keeps the current plan unless the best new one beats it by the switching cost: every change of
  // plan costs marching, re-forming and lost preparation, so small gains are not worth it.
  adopt(current, ranked, cost = 25) {
    if (!ranked.length) return current;
    if (!current) return ranked[0];
    const now = ranked.find((r) => Plans.key(r.plan) === Plans.key(current.plan));
    if (now && ranked[0].score < now.score + cost) return now;
    return ranked[0];
  },
  // A bounded correction of one of the forecast's own estimates from an error: new = old +
  // rate * (observed ratio - 1), held within limits so one bad episode cannot wreck it.
  calibrate(calib, key, predicted, observed, rate = 0.3) {
    if (key === 'march') calib.march = clamp(calib.march * (1 + rate * (predicted / Math.max(1, observed) - 1)), 0.7, 1.3);
    if (key === 'assault') calib.assault = clamp(calib.assault + rate * 0.2 * (observed - predicted), -0.2, 0.2);
    // Our losses (loss) or his (kill) against the forecast's, as a multiplier on the fire each
    // side takes, moved a little way (in ratio) toward what was seen, and bounded.
    if (key === 'loss' || key === 'kill') calib[key] = clamp((calib[key] || 1) * Math.pow(clamp(observed / Math.max(0.01, predicted), 0.4, 2.5), rate), 0.4, 2.5);
    return calib;
  },
  // Ranks the plans open to `side`; the first is the choice.
  choose(S, side, opp, calib, caution, best = 99) {
    const J = Commander.job(S, side, opp, calib, caution, null, best);
    Commander.work(J, 1e9);
    return Commander.result(J);
  },
};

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
  constructor(sim, side) {
    this.sim = sim; this.side = side; this.t = 0;
    this.front = side === 0 ? 1 : -1;
    // Temper: near 0 a cautious general, near 1 a bold one.
    this.bold = 0.15 + 0.7 * sim.rand();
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
    this.caution = 0.5 - 0.4 * this.bold;
    this.cplan = null; this.job = null; this.consultT = 0; this.episode = null; this.plans = [];
    // Attacks that failed at each place (put off, beaten off, stalled, or not taken when the plan
    // said it would be), fading over some minutes.
    this.fails = new Map();
  }
  update(dt) {
    this.t -= dt;
    // The staff works between orders: one forecast every four steps of the battle (about an
    // eighth of a second), so a consultation costs a few ms in a frame now and then rather than a
    // stall every turn. Counted in steps, so a battle replays the same.
    this.stepN = (this.stepN || 0) + 1;
    if (this.job && this.stepN % 4 === 0) Commander.work(this.job, 1);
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
  // Fighting weight of a unit: men, scaled by nerve. A battery counts for its guns, not its crews.
  weight(u) {
    if (u.routing || u.gone) return 0;
    return u.alive * (0.3 + (0.7 * u.morale) / u.T.morale) * (u.cat === 'cav' ? 1.3 : u.cat === 'art' ? 2 : 1);
  }
  q(o) { return this.obj.find((x) => x.o === o); }
  // Sends the reserve on a task: to go in with the attack on o, or to hold o. From then on the
  // order of battle gives it a place for that task (frame), and it is no longer in reserve.
  commit(r, role, o, text) {
    r.ai.committed = true; r.ai.role = role; r.goal = o;
    r.ai.sent = { role, o, until: this.sim.time + 90 };
    // An order to the reserve is a decision: its new place is taken at once, not after the
    // pause that keeps a place from changing on a passing estimate.
    r.ai.slotC = null; r.ai.slotP = null;
    if (text) this.say(text);
  }
  // The task the reserve was sent on, while it stands: an attack on a place that is still the
  // main effort, or the holding of a place of ours for as long as it is threatened and a minute
  // more. After that it is an ordinary battalion of the line.
  sentOn(u) {
    const s = u.ai && u.ai.sent;
    if (!s) return null;
    let ok;
    if (s.role === 'assault') ok = this.posture !== 'defensive' && !!this.op && this.op.o === s.o;
    else {
      const q = this.q(s.o);
      if (q && q.threat > 0) s.until = this.sim.time + 60;
      ok = s.o.owner === this.side && this.sim.time < s.until;
    }
    if (!ok) u.ai.sent = null;
    return ok ? s : null;
  }
  // The battalion kept back as the army's reserve, while it is still uncommitted.
  reserveUnit() {
    if (this.resU === undefined) this.resU = this.mine.find((u) => this.formed(u) && (u.type === 'guard' || /Guard/.test(u.kind))) || null;
    const r = this.resU;
    return r && !r.gone && !r.routing && !r.ai.committed ? r : null;
  }
  isReserve(u) { return u === this.resU && !u.ai.committed; }
  // Where the fighting that matters is: the main effort, or else the objective of ours most threatened.
  focusPoint() {
    const op = this.op;
    if (op && op.feint && op.phase === 'prepare' && this.sim.time < op.feintT) return op.feint;
    if (op && op.phase !== 'repulsed') return op.o;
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
    if (line.length) { this.minX = Math.min(...line.map((u) => u.x)); this.maxX = Math.max(...line.map((u) => u.x)); }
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
    for (const e of this.foes) {
      if (e.routing || e.gone) continue;
      let range, f;
      if (e.cat === 'art') { if (e.form !== 'deployed') continue; range = e.T.range; f = e.guns.length * (e.T.power || 1) * 2; }
      else if (e.cat === 'inf') { range = e.T.range; f = e.alive * (e.T.acc || 0.12) * (e.form === 'skirmish' ? 0.6 : 1) * 0.35; }
      else { if (e.winded > 0) continue; range = 55; f = this.weight(e) * 0.05; }
      const i0 = clamp(((e.x - range) / RC) | 0, 0, cw - 1), i1 = clamp(((e.x + range) / RC) | 0, 0, cw - 1);
      const j0 = clamp(((e.z - range) / RC) | 0, 0, ch - 1), j1 = clamp(((e.z + range) / RC) | 0, 0, ch - 1);
      const key = R.cell(e.x, e.z) * 4 + (e.garrison ? 1 : 0);
      let vis = cache.get(e.id);
      if (!vis || vis.key !== key) { vis = { key, v: new Int8Array(cw * ch) }; cache.set(e.id, vis); }
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = i * RC + RC / 2, z = j * RC + RC / 2, dd = Math.hypot(x - e.x, z - e.z);
        if (dd > range) continue;
        const id = j * cw + i;
        if (e.cat !== 'cav' && dd > 8) {
          if (!vis.v[id]) vis.v[id] = sim.los(e, { x, z }) ? 1 : -1;
          if (vis.v[id] < 0) continue;
        }
        // Musketry falls away fast with range. A battery fires at its own rate wherever its
        // target stands in range, so against guns only time in their view, dead ground and
        // canister range count, not passing a little further off.
        let v = f * (1 - (e.cat === 'art' ? 0.2 : 0.6) * (dd / range));
        if (e.cat === 'inf' && e.form !== 'square' && Math.abs(angDiff(e.dir, Math.atan2(x - e.x, z - e.z))) > 1.2) v *= 0.35;
        if (e.cat === 'art' && e.T.canister && dd < e.T.canister) v *= 2.5;
        if (map.g[map.idx(x, z)] === G.WOOD) v *= 0.6;
        d[j * cw + i] += v;
      }
    }
    // Our own guns' ground: a march goes round a battery in action, not through it, and nobody
    // is posted among the guns.
    const own = new Set();
    for (const b of this.mine) {
      if (b.cat !== 'art' || b.form !== 'deployed' || b.routing || b.gone) continue;
      const c = Math.cos(b.dir), s = Math.sin(b.dir), hw = b.halfW + 3;
      for (let a = -hw; a <= hw; a += 2) for (let k = -9; k <= 6; k += 2) {
        const x = b.x + a * c + k * s, z = b.z - a * s + k * c;
        if (x >= 0 && z >= 0 && x < map.W && z < map.H) own.add(R.cell(x, z));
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
    if (this.danger && d > 8 && (!(u.form === 'line' && u.cat === 'inf' && d < 30) || this.gunsOnWay(u, tx, tz))) {
      // Guns and horse go through the intervals of the line, not through the battalions: for
      // their road, the ground our formed foot stands on (and is marching to) is marked costly.
      const un = u.cat === 'inf' ? null : this.stampFoot(u);
      const r = sim.router.route(u.cat, u.x, u.z, tx, tz, this.danger, care);
      if (un) for (const id of un) this.danger[id] -= 10;
      if (r && r.length) { pts = r; pts[pts.length - 1] = [tx, tz]; }
    }
    if (!pts) pts = [[tx, tz]];
    // Horse on a long, winding way rides in column and forms line again when it gets there: a
    // line of horse that wheels at every bend gets nowhere.
    if (u.cat === 'cav' && u.form === 'line' && pts.length > 2 && d > 40) sim.orderForm(u, 'column');
    sim.orderMove(u, pts, opt);
    u.ai.route = pts;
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
    let prep = guns ? 25 + 35 * (1 - this.bold) : 10;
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
    for (const u of this.mine) if (u.cat === 'art') u.ai.resite = true;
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
    let best = null, bv = 1e9;
    for (const e of this.foes) {
      if (e.routing || e.cat === 'cav' || dist2(e.x, e.z, o.x, o.z) > 60 * 60) continue;
      const v = e.morale + (e.form === 'skirmish' ? 40 : 0) + Math.hypot(e.x - o.x, e.z - o.z) * 0.3;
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
      return changed;
    }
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
    const q = this.q(op.o), def = this.defenders(op.o), grp = this.group(), now = sim.time;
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
      }
      const B = this.brigadeFor(op, 'turn');
      // Tempo: waiting has a price (the defender reinforces and recovers, the day runs out), so
      // the odds demanded ease from 1.4 to 1.1 over the minute after the preparation, and the
      // attack is put off only if even then it would go in outnumbered.
      // Under the commander's plan the forecast has weighed the attack, but the General still wants
      // superiority at the point (1.25 to 1, easing to 1.1): attacks at about even odds on open
      // ground were costly failures the forecast did not foresee (MODELS.md, iteration 10). A
      // put-off sends the commander back to his plans, and is remembered.
      const urgency = clamp((age - op.prepT) / 60, 0, 1), need = op.plan ? 1.25 - 0.15 * urgency : 1.4 - 0.3 * urgency;
      mark('staged', ready >= 0.7, op.prepT + 30, 'dropped');
      mark('guns', !def.n || def.morale <= op.def0 - 8 || shaken, op.prepT + 10, 'dropped');
      mark('turn', !B || B.state === 'ready' || B.state === 'withdraw', B ? B.deadline - op.t0 : 0, 'dropped');
      mark('odds', U.ours >= U.theirs * need || shaken, op.prepT + 60, U.ours >= U.theirs ? 'met' : 'failed');
      // Short of the odds, the reserve is brought up once, and then the attack is put off.
      if (R.odds === 'pending' && age > op.prepT + 30 && !op.reserveCalled) {
        const r = this.reserveUnit();
        if (r) {
          op.reserveCalled = true;
          this.commit(r, 'assault', op.o, `${r.name} brought up for the attack on ${op.o.name}`);
          this.note(op, 'odds', `reserve brought up, usable ${U.ours.toFixed(0)} against ${U.theirs.toFixed(0)}`);
          return true;
        }
      }
      if (R.odds === 'failed') {
        this.cost.set(op.o, (this.cost.get(op.o) || 0) + 25);
        this.failed(op.o);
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
      const stagedOk = ready >= 0.7 || R.staged === 'dropped';
      const settled = stagedOk && R.guns !== 'pending' && turnOk && R.odds === 'met' && U.ours >= U.theirs * need;
      const early = shaken && U.ours >= U.theirs * 0.8 && ready >= 0.5 && !(B && B.state === 'assemble' && now < B.deadline);
      // A preparation that has run on long past its time without the attack going in is stalled.
      if (!settled && !early && age > op.prepT + 100 && !(B && B.state === 'assemble')) {
        this.cost.set(op.o, (this.cost.get(op.o) || 0) + 20);
        this.failed(op.o);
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
      if (settled || early || (q.theirs < q.ours * 0.45 && ready >= 0.5)) {
        op.phase = 'assault'; op.t1 = now; op.w0 = grp.w; op.e0 = Math.max(q.theirs, 1);
        this.say(op.e0 < 25 ? `advances on ${op.o.name}` : `columns forward against ${op.o.name}`);
        this.note(op, 'assault', `${settled ? 'requirements met' : early ? 'defence shaken' : 'place nearly empty'}: usable ${U.ours.toFixed(0)} against ${U.theirs.toFixed(0)}, arrival spread ${Math.round(U.spread)} s`);
        if (B && B.state === 'ready') B.stage('attack', 'the turning column goes in on the flank');
        return true;
      }
    } else if (op.phase === 'assault') {
      const t = now - op.t1;
      // A place with next to nobody in it is simply occupied: there is no defence to break.
      if (op.e0 >= 25 && t > 8 && (q.theirs < op.e0 * 0.35 || (def.routing && q.theirs < q.ours * 0.6))) {
        op.phase = 'exploit'; op.t2 = now;
        this.say(`the enemy at ${op.o.name} is giving way`);
        return true;
      }
      if (t > 15 && (grp.w < op.w0 * 0.55 || grp.morale < 40) && q.theirs > op.e0 * 0.6) {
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
    const crisis = this.obj.filter((q) => q.o.owner === this.side && q.theirs > 25 && (q.theirs > q.ours * 1.1 + 10 || (q.o === ctr && q.theirs > q.ours * 0.6)))
      .sort((a, b) => (b.theirs - b.ours) - (a.theirs - a.ours))[0];
    if (crisis) { goal = crisis.o; role = 'hold'; text = `${r.name} sent to hold ${goal.name}`; }
    else if (op && op.phase === 'exploit') { goal = op.o; text = `${r.name} go in at ${op.o.name}`; }
    else if (op && op.phase === 'assault') {
      const t = sim.time - op.t1;
      if ((t > 50 - 25 * this.bold && this.defenders(op.o).morale < 55) || t > 120) { goal = op.o; text = `${r.name} thrown in at ${op.o.name}`; }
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
      for (const b of this.mine) {
        if (b.cat !== 'art' || b.routing || !free.size) continue;
        if (this.mine.some((o) => this.formed(o) && dist2(o.x, o.z, b.x, b.z) < 30 * 30)) continue;
        const c = ehorse.reduce((a, e) => (dist2(e.x, e.z, b.x, b.z) < dist2(a.x, a.z, b.x, b.z) ? e : a));
        if (dist2(c.x, c.z, b.x, b.z) > 130 * 130) continue;
        let u = null, bv = 1e9;
        for (const q of free) {
          if (q.ai.role === 'assault') continue;
          const v = Math.hypot(q.x - b.x, q.z - b.z) + (first.has(q) ? 40 : 0) - (was.get(q) === 'escort' ? 25 : 0);
          if (v < bv) { bv = v; u = q; }
        }
        if (!u || dist2(u.x, u.z, b.x, b.z) > 80 * 80) continue;
        const l = Math.hypot(c.x - b.x, c.z - b.z) || 1;
        const px = b.x + ((c.x - b.x) / l) * 10, pz = b.z + ((c.z - b.z) / l) * 10;
        detach(u, 'escort', { x: px, z: pz, dir: Math.atan2(c.x - px, c.z - pz), e: c });
      }
    }
    // Cavalry: the regiment nearest the fighting that matters strikes beside it, the other
    // watches the enemy horse.
    const fo = this.focusPoint();
    const cav = this.mine.filter((u) => u.cat === 'cav' && !u.routing);
    const ecav = this.foes.some((e) => e.cat === 'cav' && !e.routing);
    if (fo) cav.sort((a, b) => (dist2(a.x, a.z, fo.x, fo.z) - (a.ai.role === 'strike' ? 900 : 0)) - (dist2(b.x, b.z, fo.x, fo.z) - (b.ai.role === 'strike' ? 900 : 0)));
    cav.forEach((u, i) => { u.ai.role = i > 0 && ecav ? 'counter' : 'strike'; });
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
    return (guns ? 25 + 35 * (1 - this.bold) : 10) + 15;
  }
  // An attack on o has failed: remembered for some minutes (see think).
  failed(o) { if (o) this.fails.set(o, (this.fails.get(o) || 0) + 1); }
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
    if (this.eventPend && this.cplan && !this.job && sim.time > (this.sitT || 0) + 20) {
      if (sim.time < this.consultT) { this.consultT = 0; this.note(null, 'plan', 'looked at again: ' + this.eventPend); }
      this.eventPend = null;
    }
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
      const caution = clamp(this.caution + (held > lost ? 0.25 + 0.25 * late : 0), 0, 0.9);
      // The staff weighs each plan with the army's own order of battle under it.
      this.dutyTable(S);
      this.job = Commander.job(S, this.side, this.opp, this.calib, caution, this.cplan ? Plans.key(this.cplan.plan) : null, 5, this.cplan ? this.cplan.plan : null);
      this.job.t0 = sim.time;
    }
    if (!Commander.work(this.job, 0)) return;
    // What was weighed must still be open when the staff rises: a place taken or lost while it
    // sat closes the plans against it.
    const ranked = Commander.result(this.job).filter((r) => this.stillOpen(r.plan)), was = this.cplan;
    // Recent failures: an attack at a place that was put off, beaten off or stalled lately is
    // marked down by what that cost (this.cost, fading a little each turn), as the General marks
    // it down when he picks a target himself. The forecast alone would send him straight back.
    const O = sim.map.objectives;
    // Failed attacks are remembered longer: a place where attacks have failed is not tried again
    // without new means, each failure marking it down by 40 (fading by half in some four minutes).
    for (const [o, n] of this.fails) this.fails.set(o, n * Math.pow(0.5, (sim.time - (this.failT || sim.time)) / 240));
    this.failT = sim.time;
    for (const r of ranked) if (['assault', 'turn', 'feint'].includes(r.plan.kind)) r.score -= (this.cost.get(O[r.plan.o]) || 0) + 40 * (this.fails.get(O[r.plan.o]) || 0);
    ranked.sort((a, b) => b.score - a.score);
    // The next consultation in 45 s (at once if the plan goes off course): a commander who
    // reviews his plan every half minute changes it too often.
    this.job = null; this.consultT = sim.time + 45; this.sitT = sim.time;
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
    // Off course, a change is cheaper: the plan in hand has already failed its own forecast.
    let pick = Commander.adopt(was, ranked, was && was.off ? 8 : 25 + 0.1 * Math.abs(was ? was.score : 0));
    if (!pick) return;
    let same = was && Plans.key(pick.plan) === Plans.key(was.plan);
    if (was && !same && !was.off) {
      // Commitment: an attack going in is not called off for a better idea, only when it goes
      // wrong. And no change on one reading: the forecast is chaotic near the breaking points of
      // units, so a challenger must come out on top at two consultations running.
      const key = Plans.key(pick.plan), confirmed = this.challenger === key;
      this.challenger = key;
      if (going || !confirmed) {
        const now = ranked.find((r) => Plans.key(r.plan) === Plans.key(was.plan));
        if (now) was.score = now.score;
        this.note(null, 'plan', `kept ${Plans.key(was.plan)} (${going ? 'attack going in' : 'challenger ' + key + ' not yet confirmed'})`);
        return;
      }
    }
    this.challenger = null;
    // Kept: its expectations stand until its horizon has passed, then are renewed.
    if (same && sim.time - was.t0 < Commander.horizon) { was.score = pick.score; return; }
    this.cplan = { plan: pick.plan, score: pick.score, expect: pick.expect, t0: sim.time, men0: this.menNow(), seen: {} };
    this.applyPlanChange();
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
        if (e.owner === me && o.owner !== me) this.failed(o);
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
  infantry(u) {
    const sim = this.sim;
    const cav = this.nearest(u, (e) => e.cat === 'cav' && !e.routing);
    // Skirmishers with horse riding at them run in to the nearest formed battalion close by
    // rather than try to form a square of two dozen men, which horse rides down while it forms.
    if (cav && cav.d < 60 && u.T.form === 'skirmish' && u.form !== 'square' && !u.melee && !u.garrison) {
      let best = null, bd = 45 * 45;
      for (const o of this.mine) if (o !== u && this.formed(o) && o.T.form !== 'skirmish') { const d = dist2(o.x, o.z, u.x, u.z); if (d < bd) { bd = d; best = o; } }
      if (best) {
        const bx = best.x - Math.sin(best.dir) * 10, bz = best.z - Math.cos(best.dir) * 10;
        if (u.path ? Math.hypot(u.path[u.path.length - 1][0] - bx, u.path[u.path.length - 1][1] - bz) > 6 : this.worth(u, bx, bz)) sim.orderMove(u, [[bx, bz]], { run: true });
        return;
      }
    }
    if (cav && cav.d < 40 && !u.garrison && u.T.forms.includes('square') && u.form !== 'square' && !u.melee) {
      // Square against horse, but a square is a dense, slow target for musketry and guns: with
      // formed enemy foot close by it is formed only when the horse is actually riding at this
      // battalion. Otherwise the line stands and trusts its volley and its neighbours.
      const foot = this.nearest(u, (e) => e.cat === 'inf' && !e.routing && e.form !== 'skirmish');
      const atUs = cav.e.order === 'charge' && cav.e.tgt === u;
      if (atUs || ((cav.e.order === 'charge' || cav.d < 26) && !(foot && foot.d < 35))) { sim.orderHalt(u); sim.orderForm(u, 'square'); return; }
    }
    if (u.form === 'square') {
      if (!cav || cav.d > 56) sim.orderForm(u, u.T.form === 'skirmish' ? 'skirmish' : 'line');
      else return;
    }
    if (u.melee || u.garrison || u.order === 'garrison') return;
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
    const press = (role === 'assault' || role === 'turn') && op && u.goal === op.o && (op.phase === 'assault' || op.phase === 'exploit');
    if (slot) this.slotForm(u, near, slot, press);
    else if (near.d > 78 && !inCover) {
      if (u.form !== 'column') sim.orderForm(u, 'column');
    } else if ((near.d < 66 || inCover) && u.form === 'column' && u.morale < 80) {
      sim.orderForm(u, 'line');
    }
    const shakenAt = press ? 46 + 10 * this.bold : 42;
    const shaken = near.e.morale < shakenAt || (near.e.alive < u.alive * 0.5 && near.e.morale < u.morale - 15);
    // (While the army is still drawing up, a screen of skirmishers is not chased with the bayonet
    // out of the line. Forbidding it altogether was tried and cost battles: shaken skirmishers
    // close under a battalion's muskets are driven in at the point of the bayonet. MODELS.md.)
    if (u.morale > (press ? 50 : 56) && near.d < (press ? 30 : 26) && shaken && near.e.cat !== 'cav' && !near.e.garrison && u.order !== 'charge' && (press || near.e.form !== 'skirmish' || !this.deploying)) {
      sim.orderCharge(u, near.e);
      return;
    }
    // A column pressing an attack is meant for the bayonet: it goes in at close range if it is
    // the steadier of the two.
    if (press && u.form === 'column' && near.d < 24 && u.morale > 55 && u.morale > near.e.morale + 4 && near.e.cat === 'inf' && !near.e.garrison && u.order !== 'charge') {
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
    // Storm a held house only as part of an attack, with numbers and nerve to spare.
    const house = this.nearest(u, (e) => e.garrison && !e.routing);
    if (house && house.d < 40 && u.morale > 56 && u.alive > house.e.alive * 1.35 && u.order !== 'charge' && this.posture === 'offensive' && (press || sim.time > this.opening)) {
      sim.orderCharge(u, house.e);
      return;
    }
    if (u.order === 'charge') return;
    // Stand to receive: formed foot coming on at this battalion (charging it, or marching at it
    // and closing) within reach of its muskets is met at the halt, facing it, with fire. A
    // battalion on the march toward its place, or re-forming, is caught without a shot otherwise.
    // While the army is still deploying, an enemy coming on is met where the battalion stands,
    // further out: marching on to a place on the map while his columns run at it is pointless.
    if (!press && near.e.cat === 'inf' && near.e.form !== 'skirmish' && near.d < u.T.range * (this.deploying ? 2.5 : 1.4) && this.coming(near.e, u)) {
      if (u.path) sim.orderHalt(u);
      if (u.form === 'column' && u.formT <= 0 && near.d > u.T.range * 0.9) sim.orderForm(u, 'line');
      this.face(u, near.e);
      return;
    }
    if (this.garrison(u, near)) return;
    // A beaten assault falls back out of musket range to re-form.
    if ((role === 'assault' || role === 'turn') && op && op.phase === 'repulsed' && this.standoff(u, near, 1.6)) return;
    // A column pressing the attack does not stop to fire until it is close.
    if (near.d < u.T.range * 0.72 && !(press && u.form === 'column' && near.d > u.T.range * 0.4)) {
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
    let ally = null, bd = 60 * 60;
    for (const o of this.mine) {
      // A formed neighbour, that is: a line battalion does not leave its place to rescue a
      // skirmish screen, whose business is to run in.
      if (o === u || o.cat !== 'inf' || o.routing || o.gone || o.T.form === 'skirmish') continue;
      const hard = o.melee || this.foes.some((e) => e.order === 'charge' && e.tgt === o);
      const d = dist2(o.x, o.z, u.x, u.z);
      if (hard && d < bd) { bd = d; ally = o; }
    }
    if (!ally) { ai.support = null; return false; }
    let e = null, ed = 1e12;
    for (const f of this.foes) { if (f.routing) continue; const d = dist2(f.x, f.z, ally.x, ally.z); if (d < ed) { ed = d; e = f; } }
    if (!e) return false;
    if (u.path && ai.support === e) return true;
    // A point off the enemy's flank, on our side of him, at musket range.
    const ax = e.x - ally.x, az = e.z - ally.z, l = Math.hypot(ax, az) || 1;
    const px = -az / l, pz = ax / l, sg = (u.x - e.x) * px + (u.z - e.z) * pz >= 0 ? 1 : -1;
    const r = u.T.range * 0.6, x = e.x + px * sg * r - (ax / l) * 6, z = e.z + pz * sg * r - (az / l) * 6;
    if (sim.map.solid(x, z)) return false;
    // And not far from its own place in the line: the neighbour is helped from close by.
    if (ai.slot && Math.hypot(x - ai.slot.x, z - ai.slot.z) > 34) return false;
    ai.support = e;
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
    const worn = u.morale < 34 || (u.alive < u.n0 * 0.4 && u.morale < 55);
    if (!ai.rest && worn && !u.melee && near.d < u.T.range * 1.4) {
      ai.rest = true; this.planT = 0;
      this.say(`${u.name} fall back to re-form`);
    }
    if (!ai.rest) return false;
    if (u.morale > Math.min(60, u.maxMorale * 0.85) && !worn) { ai.rest = false; this.planT = 0; return false; }
    if (!u.path && near.d < u.T.range * 1.5) {
      const back = this.front * -1, d = u.T.range * 1.7 - near.d + 6;
      const x = u.x + ((u.x - near.e.x) / near.d) * d * 0.5, z = clamp(u.z + back * d, 8, sim.map.H - 8);
      this.march(u, x, z, { face: Math.atan2(near.e.x - x, near.e.z - z) }, 1.6);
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
      const cand = (this.line2 || []).filter((u) => !u.gone && !u.routing && !u.melee && u.cat === 'inf' && u.morale > 50 && u.type !== 'guard' && !/Guard/.test(u.kind));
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
    const fresh = (u) => this.weight(u);
    while (L1.length < n1 && L2.length) { const b = L2.reduce((a, u) => (fresh(u) > fresh(a) ? u : a)); L2 = L2.filter((u) => u !== b); byX(L1, b); }
    while (L1.length > n1) { const w = L1.reduce((a, u) => (fresh(u) < fresh(a) ? u : a)); L1 = L1.filter((u) => u !== w); byX(L2, w); }
    if (L2.length && sim.time > (this.reliefT || 0)) {
      // The Guard is not spent relieving a tired line battalion.
      const w = L1.reduce((a, u) => (u.morale < a.morale ? u : a)), b = L2.filter((u) => inA.has(u) && u.type !== 'guard' && !/Guard/.test(u.kind)).reduce((a, u) => (!a || u.morale > a.morale ? u : a), null);
      if (b && w.morale < 45 && b.morale > w.morale + 22 && !w.melee) {
        L1 = L1.map((u) => (u === w ? b : u)); L2 = L2.filter((u) => u !== b); byX(L2, w);
        this.reliefT = sim.time + 40;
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
      if (k === 'assault' && doc.attack === 'column') form = doc.mixed && nAs >= 3 && ai > 0 && ai < nAs - 1 ? 'line' : 'column';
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
      const zk = Z.get(q.o), D = (Ds[q.a] + Ds[q.b]) / 2 - doc.back;
      slots.push({ u: q.u, x: q.x, z: D * this.front, dir: (row[q.a].z.dir + row[q.b].z.dir) / 2, form: doc.second, line: 2, w: width(q.u, 'column'), o: zk.o, kind: zk.kind, D });
    }
    // The reserve: a third line behind the main effort, or behind the place most threatened.
    const res = this.reserveUnit();
    if (res && res.ai) {
      let bx, bD;
      if (!defensive && op && this.mainD !== null) { bx = op.o.x; bD = this.mainD - doc.back - 22; }
      else {
        const q = this.hot ? this.q(this.hot) : this.obj.filter((q) => q.o.owner === this.side).sort((a, b) => b.threat - a.threat)[0];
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
      u.pace = ahead > 6 ? clamp(1 - (ahead - 6) / 20, 0.45, 1) : 1;
    }
  }
  // The turning movement (MODELS.md, M8) ------------------------------------------
  // The fixing attack and the flank march: while the guns prepare the main effort, a brigade of
  // two battalions from the second line marches round an open flank of the enemy, out of his
  // musket range, to an assembly point off the end of his line. The frontal assault waits for
  // it, and both go in together. The march is given up if the brigade is hurt, if the enemy
  // turns to meet it, or if it is too slow, and the brigade then rejoins the second line.
  isAssault(u) { return !!u.ai && (u.ai.role === 'assault' || (u.ai.role === 'turn' && !(u.ai.brig && u.ai.brig.state === 'withdraw'))); }
  planTurn(op, only = null) {
    const sim = this.sim, map = sim.map;
    const dO = this.depth(op.o.x, op.o.z);
    // The enemy's front about the main effort: his formed foot and his guns.
    const front = this.foes.filter((e) => !e.routing && e.cat !== 'cav' && e.form !== 'skirmish' && Math.abs(this.depth(e.x, e.z) - dO) < 70);
    if (front.length < 2) return null;
    // Two steady battalions of the second line, and never the Guard.
    const cand = (this.line2 || []).filter((u) => !u.gone && !u.routing && !u.melee && u.cat === 'inf' && u.morale > 50 && u.type !== 'guard' && !/Guard/.test(u.kind));
    if (cand.length < 2) return null;
    const ahead = this.front > 0 ? 0 : Math.PI;
    let best = null;
    for (const s of only ? [only] : [-1, 1]) {
      const end = front.reduce((a, e) => ((e.x - a.x) * s > 0 ? e : a));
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
        if (this.foes.some((e) => !e.routing && e.form !== 'skirmish' && e.cat === 'inf' && dist2(e.x, e.z, q[0], q[1]) < 40 * 40)) exposed += l;
      }
      const eta = len / 2.1 + 15;
      if (eta > 110 || exposed > len * 0.2) continue;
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
    let theirs = 0;
    const objs = this.sim.map.objectives;
    for (const e of this.foes) {
      if (e.routing || e.cat === 'cav') continue;
      const d = Math.hypot(o.x - e.x, o.z - e.z);
      if (d < 55) { theirs += this.weight(e); continue; }
      if (d > 160 || Travel.support(d, e.T.speed) > tc) continue;
      const pinned = this.mine.some((u) => this.formed(u) && dist2(u.x, u.z, e.x, e.z) < 50 * 50);
      const holding = objs.some((q) => q !== o && dist2(q.x, q.z, e.x, e.z) < 50 * 50);
      if (!pinned && !holding) theirs += this.weight(e) * 0.6;
    }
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
    const ok = (px, pz) => px > 4 && pz > 4 && px < map.W - 4 && pz < map.H - 4 && !map.solid(px, pz) && map.g[map.idx(px, pz)] !== G.WATER && (!fort || fort[map.idx(px, pz)]);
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
    const press = this.isAssault(u) && op && u.goal === op.o && (op.phase === 'assault' || op.phase === 'exploit');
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
    if (u.type === 'guard' || u.alive < u.n0 * 0.5 || u.morale < 50 || near.d > 120 || near.d < 30) return false;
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
      }
      return;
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
    if (near.d < u.T.range * 0.55) {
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
  // Orders a charge if the way in is short and open. Returns whether it did.
  charge(u, e) {
    const r = this.sim.router.route('cav', u.x, u.z, e.x, e.z);
    if (!r) return false;
    let len = 0, px = u.x, pz = u.z;
    for (const p of r) { len += Math.hypot(p[0] - px, p[1] - pz); px = p[0]; pz = p[1]; }
    if (len > Math.hypot(e.x - u.x, e.z - u.z) * 1.3 + 6) return false;
    this.sim.orderCharge(u, e);
    return true;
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
    let v = -d * 0.3 + (u.morale - 60) * 0.3 + bonus;
    if (e.routing) {
      if (e.cat === 'art' || e.alive <= 6) return null;
      v += 40 - sup * 30;
    } else if (e.cat === 'art') {
      v += (e.form === 'limbered' && !e.path ? 15 : 50) - sup * 25;
    } else if (e.cat === 'inf') {
      if (e.form === 'square') return null;
      // Skirmishers are worth riding down only when caught out on their own, away from formed
      // friends who would empty the saddles.
      if (e.form === 'skirmish') v += sup ? -15 : 30;
      else {
        let weak = 0;
        if (e.morale < 50) weak += 30;
        if (e.dis > 0.3) weak += 20;
        if (e.formT > 0) weak += 25;
        if (ang > 1.3) weak += 30;
        v += weak - 25 - sup * 12;
        // A steady line seen from the front: worth riding round to its flank.
        if (!weak && e.morale >= 50) return { v: 22 - d * 0.2 - sup * 12 + bonus, flank: true };
      }
    } else if (e.cat === 'cav') {
      v += e.winded > 0 ? 30 : e.morale < u.morale - 10 ? 15 : -20;
    }
    return { v, flank: false };
  }
  cavalry(u) {
    const sim = this.sim, ai = u.ai;
    if (u.order === 'charge' && u.tgt && u.tgt.form === 'square' && Math.hypot(u.tgt.x - u.x, u.tgt.z - u.z) > 14) {
      // The target formed square in time: call the charge off rather than ride onto it.
      sim.endCharge(u);
      return;
    }
    if (u.order === 'charge' || u.winded > 0 || u.melee) return;
    if (u.form === 'column' && !u.path) sim.orderForm(u, 'line');
    // Enemy horse riding at one of ours: meet them.
    const threat = this.foes.find((e) => e.cat === 'cav' && e.order === 'charge' && e.tgt && e.tgt.side === this.side && !e.routing && dist2(e.x, e.z, u.x, u.z) < 85 * 85);
    if (threat && u.morale > 40 && this.charge(u, threat)) { ai.stage = null; return; }
    // On the way round a flank: when there, go in if the flank is still open.
    if (ai.stage) {
      const e = ai.stage.e;
      if (e.gone || e.routing || e.form === 'square' || sim.time > ai.stage.until) ai.stage = null;
      else if (!u.path) {
        const ang = Math.abs(angDiff(e.dir, Math.atan2(u.x - e.x, u.z - e.z)));
        ai.stage = null;
        if (ang > 1.1 && this.charge(u, e)) return;
      } else return;
    }
    if (u.path) return;
    const worn = u.alive < u.n0 * 0.4;
    let best = null;
    for (const e of this.foes) {
      const d = Math.hypot(e.x - u.x, e.z - u.z);
      if (d > 95) continue;
      const p = this.prey(u, e, d);
      if (!p) continue;
      if (worn && !e.routing) continue;
      if (!best || p.v > best.v) best = { ...p, e, d };
    }
    // A bold general risks his horse sooner, and everyone goes in when the enemy is breaking.
    // The regiment watching the enemy horse keeps itself for that.
    // Horse is kept in hand in the opening minutes, unless the enemy is already breaking.
    const early = sim.time < 120 && !(this.op && this.op.phase === 'exploit') ? 14 : 0;
    const bar = 20 + early - 6 * this.bold - (this.op && this.op.phase === 'exploit' ? 8 : 0) + (ai.role === 'counter' ? 6 : 0);
    if (best && best.v > bar && u.morale > 44) {
      if (!best.flank) { if (this.charge(u, best.e)) return; }
      else if (this.flank(u, best.e)) return;
    }
    this.cavReserve(u);
  }
  // Rides to a point off the end of a steady line, from where a charge takes it in the flank.
  flank(u, e) {
    const sim = this.sim, map = sim.map;
    const lx = Math.cos(e.dir), lz = -Math.sin(e.dir);
    const side = (u.x - e.x) * lx + (u.z - e.z) * lz >= 0 ? 1 : -1;
    const r = e.halfW + 26;
    const x = e.x + lx * side * r - Math.sin(e.dir) * 6, z = e.z + lz * side * r - Math.cos(e.dir) * 6;
    if (x < 8 || z < 8 || x > map.W - 8 || z > map.H - 8 || map.solid(x, z) || map.g[map.idx(x, z)] === G.WOOD) return false;
    if (Math.hypot(x - u.x, z - u.z) > 75) return false;
    // Not into the fire of another battalion.
    if (this.foes.some((o) => o !== e && this.formed(o) && dist2(o.x, o.z, x, z) < 32 * 32)) return false;
    // Round the flank out of the enemy's musket range: the horse that rides along a line's front
    // to get at its end arrives with empty saddles.
    this.march(u, x, z, { face: Math.atan2(e.x - x, e.z - z), run: true }, 1.5);
    u.ai.stage = { e, until: sim.time + 30 };
    return true;
  }
  // Between charges: behind our own line, out of musket range, and where possible in dead ground
  // the enemy guns cannot see. The striking regiment waits off the flank of the fighting that
  // matters, on the side with fewer enemy foot, and closes up once the assault goes in. The other
  // keeps opposite the enemy horse.
  cavReserve(u) {
    const sim = this.sim, map = sim.map, op = this.op;
    if (this.lineDepth === null) return;
    // While the army draws up, the horse stays where it was posted, on the wings.
    if (this.deploying) return;
    // Each regiment keeps to the wing it was posted on: it waits there, watches the enemy horse
    // there, and strikes from that side. Two regiments that change wings ride through each other
    // and across the back of the army to do it, and arrive blown. A regiment that is the only
    // horse left is free of its wing.
    const foot = this.mine.filter((q) => this.formed(q));
    const cx = foot.length ? foot.reduce((a, q) => a + q.x, 0) / foot.length : map.W / 2;
    const horse = this.mine.filter((o) => o !== u && o.cat === 'cav' && !o.routing);
    if (u.ai.wing === undefined) u.ai.wing = u.x < cx ? -1 : 1;
    // If a charge has carried it right across, so that it now stands plainly outside the other
    // regiments, it takes the wing it is on and does not ride back through them.
    else if (horse.length && horse.every((o) => u.x < o.x - 30)) u.ai.wing = -1;
    else if (horse.length && horse.every((o) => u.x > o.x + 30)) u.ai.wing = 1;
    const wing = horse.length ? u.ai.wing : 0;
    const ecav = this.foes.filter((e) => e.cat === 'cav' && !e.routing);
    const inf = this.foes.filter((e) => this.formed(e));
    const fo = this.focusPoint();
    let ox, dd = this.lineDepth - 24;
    if (ecav.length && (u.ai.role === 'counter' || !fo)) {
      // Opposite the enemy horse on its own wing: the nearest of his regiments across the field
      // (the middle of all his horse is nobody's post).
      const pool = wing && ecav.some((e) => (e.x - cx) * wing > 0) ? ecav.filter((e) => (e.x - cx) * wing > 0) : ecav;
      ox = pool.reduce((a, e) => (Math.abs(e.x - u.x) < Math.abs(a.x - u.x) ? e : a)).x;
    }
    else if (fo) {
      const efoot = (x) => inf.filter((e) => dist2(e.x, e.z, x, fo.z) < 45 * 45).length;
      const s = wing || (efoot(fo.x - 34) < efoot(fo.x + 34) ? -1 : efoot(fo.x - 34) > efoot(fo.x + 34) ? 1 : (u.id & 1 ? 1 : -1));
      // Off the end of the line of battalions fighting there, not in among them.
      const ex = this.ext.get(fo);
      ox = ex ? (s < 0 ? ex.lo - 22 : ex.hi + 22) : fo.x + s * 34;
      if (op && (op.phase === 'assault' || op.phase === 'exploit')) dd = (this.attackDepth !== null ? this.attackDepth : this.lineDepth) - 12;
    } else ox = u.x;
    if (wing) ox = wing < 0 ? Math.min(ox, cx - 24) : Math.max(ox, cx + 24);
    const baseZ = dd * this.front;
    const guns = this.foes.filter((e) => e.cat === 'art' && e.form === 'deployed' && !e.routing);
    let best = null, bv = -1e9;
    for (const dx of [-32, -16, 0, 16, 32]) for (const dz of [-8, 0, 8]) {
      const x = clamp(ox + dx, 12, map.W - 12), z = clamp(baseZ + dz, 10, map.H - 10);
      if (map.solid(x, z) || map.g[map.idx(x, z)] === G.WOOD) continue;
      let v = -Math.hypot(x - u.x, z - u.z) * 0.05;
      if (wing && (x - cx) * wing < 8) v -= 30;
      for (const sl of this.slots) {
        if (dist2(sl.x, sl.z, x, z) < 22 * 22) v -= 25;
        // And out of the lanes the battalions march in, where it can: off a flank or in an interval.
        else if (Math.abs(sl.x - x) < sl.w / 2 + u.halfW + 3 && Math.abs(sl.z - z) < 50) v -= 10;
      }
      // Nor where another regiment of horse waits or is bound: two regiments on one spot ride
      // through each other every time one of them moves.
      for (const o of this.mine) {
        if (o === u || o.cat !== 'cav' || o.routing) continue;
        const q = o.ai && o.ai.resPt ? o.ai.resPt : [o.x, o.z];
        if (dist2(q[0], q[1], x, z) < 34 * 34 || dist2(o.x, o.z, x, z) < 30 * 30) v -= 25;
      }
      // Nor among our own guns, or in front of their muzzles.
      for (const b of this.mine) if (b.cat === 'art' && !b.routing && dist2(b.x, b.z, x, z) < 26 * 26) v -= 25;
      for (const g of guns) if (sim.los({ x, z }, g)) v -= 6;
      for (const e of inf) { const d = Math.hypot(e.x - x, e.z - z); if (d < 55) v -= (55 - d); }
      if (v > bv) { bv = v; best = [x, z]; }
    }
    // A waiting place is kept unless the new one lies well away, and not changed more than once
    // in a minute: horse galloping from one side of the field to the other tires itself
    // for nothing.
    if (!best) return;
    const ai = u.ai, keep = ai.resPt && Math.hypot(best[0] - ai.resPt[0], best[1] - ai.resPt[1]) < 40;
    if (keep || sim.time < (ai.resT || 0)) {
      if (ai.resPt && !u.path && Math.hypot(ai.resPt[0] - u.x, ai.resPt[1] - u.z) > 14) this.march(u, ai.resPt[0], ai.resPt[1], { face: this.front > 0 ? 0 : Math.PI }, 1.2);
      return;
    }
    ai.resPt = best; ai.resT = sim.time + 60;
    if (Math.hypot(best[0] - u.x, best[1] - u.z) > 12) this.march(u, best[0], best[1], { face: this.front > 0 ? 0 : Math.PI }, 1.2);
  }

  // Artillery ----------------------------------------------------------------
  // How good a place (x, z) is for a battery to stand.
  siteScore(u, x, z) {
    const sim = this.sim, map = sim.map, fo = this.focusPoint();
    const c = Math.cos(u.dir), s = Math.sin(u.dir);
    for (const o of [-1, -0.5, 0, 0.5, 1]) {
      const px = x + o * u.halfW * c, pz = z - o * u.halfW * s, gi = map.idx(px, pz);
      if (px < 6 || pz < 6 || px > map.W - 6 || pz > map.H - 6) return -1e9;
      if (map.solid(px, pz) || map.g[gi] === G.WOOD || map.g[gi] === G.YARD || map.g[gi] === G.WATER) return -1e9;
    }
    let v = map.height(x, z) * 2.5, seen = 0, nearInf = 1e9;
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
    if (nearInf < 55) v -= (55 - nearInf) * 2.2;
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
    const friends = this.mine.some((o) => o !== u && this.formed(o) && dist2(o.x, o.z, x, z) < 35 * 35);
    if (friends) v += 8;
    if (this.foes.some((e) => e.cat === 'cav' && !e.routing && dist2(e.x, e.z, x, z) < 70 * 70) && !friends) v -= 25;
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
      if (dd > 14) v -= (dd - 14) * 1.5;
      if (dd < -45) v -= -45 - dd;
    }
    return v;
  }
  artillery(u) {
    const sim = this.sim, map = sim.map, ai = u.ai;
    if (u.path || u.limberT > 0) return;
    const near = this.nearest(u, (e) => !e.routing);
    if (!near) return;
    const fo = this.focusPoint();
    if (u.form === 'deployed') {
      // Enemy infantry about to close with the guns and no battalion of ours at hand: limber up and go.
      const inf = this.nearest(u, (e) => this.formed(e) && e.morale > 40);
      const covered = this.mine.some((o) => o !== u && this.formed(o) && dist2(o.x, o.z, u.x, u.z) < 28 * 28);
      if (inf && inf.d < 26 && !covered && !u.emplaced) {
        const x = u.x + ((u.x - inf.e.x) / inf.d) * 20, z = clamp(u.z - this.front * 36, 8, map.H - 8);
        this.march(u, x, z, { face: Math.atan2(inf.e.x - x, inf.e.z - z) }, 1.6);
        ai.moveT = sim.time + 30;
        return;
      }
      // Fire at the target that pays best: dense formations, whatever is closing on our line,
      // and above all the enemy on the ground that matters.
      let best = null, bv = 1e9;
      for (const e of this.foes) {
        if (e.routing) continue;
        const d = Math.hypot(e.x - u.x, e.z - u.z);
        if (d > u.T.range || d < 8 || !sim.los(u, e)) continue;
        let v = d * 0.4;
        if (e.form === 'column' || e.form === 'square') v -= 25;
        // A skirmish screen is a poor mark for roundshot, but skirmishers who have crept within
        // canister range of the guns are swept off before anything else.
        if (e.form === 'skirmish') v += u.T.canister && d < u.T.canister ? -24 : 45;
        if (e.garrison) v += 35;
        if (e.cat === 'art') v += 15;
        if (e.cat === 'cav' && e.order === 'charge') v -= 30;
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
    // Guns with nothing to shoot at for a while go to find a target.
    if (u.form === 'deployed' && !u.tgt) { if (!ai.idle) ai.idle = sim.time; } else ai.idle = 0;
    const idle = ai.idle && sim.time - ai.idle > 30;
    const resite = (ai.resite && sim.time >= (ai.lockT || 0)) || idle;
    ai.resite = false;
    if (!resite && sim.time < (ai.moveT || 0)) return;
    const here = u.form === 'deployed' ? this.siteScore(u, u.x, u.z) : -1e9;
    // A battery in action looks for better ground only now and then, and moves only for much better.
    if (!resite && u.tgt && here > -10 && sim.time < (ai.lookT || 0)) { ai.moveT = sim.time + 8; return; }
    ai.lookT = sim.time + 25;
    let best = null;
    for (let i = 0; i < 24; i++) {
      const a = hash2(i, u.id, (sim.time | 0)) * TAU, r = 16 + hash2(i, u.id + 3, (sim.time | 0)) * 46;
      const x = clamp(u.x + Math.sin(a) * r, 8, map.W - 8), z = clamp(u.z + Math.cos(a) * r, 8, map.H - 8);
      const v = this.siteScore(u, x, z) - r * 0.12;
      if (!best || v > best.v) best = { x, z, v };
    }
    if (best && best.v > here + (u.tgt ? 20 : resite ? 8 : 12)) {
      // Limbered and on the move a battery is helpless: not with enemy horse about, unless
      // infantry of ours will stand beside it at the new place.
      const horse = this.foes.some((e) => e.cat === 'cav' && !e.routing && e.winded <= 0 && (dist2(e.x, e.z, u.x, u.z) < 80 * 80 || dist2(e.x, e.z, best.x, best.z) < 80 * 80));
      if (horse && !this.mine.some((o) => this.formed(o) && dist2(o.x, o.z, best.x, best.z) < 30 * 30)) { ai.moveT = sim.time + 8; return; }
      // Not worth limbering up for a place that can only be reached by a long way round: the
      // guns would be out of action for minutes.
      const straight = Math.hypot(best.x - u.x, best.z - u.z);
      const r = this.danger ? sim.router.route(u.cat, u.x, u.z, best.x, best.z, this.danger, 1.4) : null;
      let len = 0, px = u.x, pz = u.z;
      if (r) for (const q of r) { len += Math.hypot(q[0] - px, q[1] - pz); px = q[0]; pz = q[1]; }
      if (r && len > straight * 1.5 + 15) { ai.moveT = sim.time + 15; return; }
      ai.idle = 0;
      const e = near.e;
      this.march(u, best.x, best.z, { face: Math.atan2(e.x - best.x, e.z - best.z) }, 1.4);
      ai.moveT = sim.time + 40; ai.lockT = sim.time + 75; ai.lookT = sim.time + 75;
    } else ai.moveT = sim.time + 8;
  }
}

return General;
})();
GENERALS.push({ id: 'nov12', name: 'v2', about: 'One owner for each battalion, the shared order of battle, the wider search', make: (sim, side) => new Old(sim, side) });
})();

// v1: commit d70f176.
(() => {
const Old = (function () {
const LEARNED = null;
'use strict';
// The commander's head (MODELS.md, M9). A commander does not compute volleys: he reasons in
// battalions and minutes, about who can be where by when, who wins the fire fight there, who
// breaks, who holds the place afterwards, and what the enemy will do about it. This file is that
// reasoning: an abstract battle (Forecast) fast enough to play forward many times, the courses of
// action open to each side (plans and replies), a search that weighs our plans against the
// enemy's likely replies and our own follow-up, an opponent model learnt from what he has done,
// and corrections of the forecast's own estimates from its errors. General (ai.js) carries the
// chosen plan out with its existing machinery.

// Rates of the abstract battle, calibrated against the detailed model's tests (dev/theory.cjs),
// not set by hand: equal lines at 28 paces lose about ten men a minute each (P1.5), a column
// fires a third of a line's muskets (P1.4) and is a half again deeper mark (P1.2), skirmishers a
// poor one (P1.3); a battery of three guns takes some 0.13 men a second from a line at 80 paces,
// a fifth less at 130 (P2.2), twice that from a column (P2.1), about 0.3 with canister at 40 (P2.3).
const FC = {
  dt: 5,
  musket: 0.0037, colFire: 0.33, skirFire: 0.5,
  colMark: 1.45, skirMark: 0.4, squareMark: 1.3,
  gunShot: 0.048, gunFall: 0.35, gunCol: 2.2, canBase: 0.035, canRise: 0.25,
  nerveMan: 88, recover: 0.75,
  // The pace a battalion keeps over average ground, as a share of its drill pace.
  ground: 0.85,
  // Halting to fire, and the range at which an attack goes in with the bayonet.
  halt: 27, closeIn: 24, contact: 45,
  // Shared by every unit that has charged nobody yet, so copies need not copy it.
  none: Object.freeze({}),
  // Horse (M11), from the detailed tests P7.4 to P7.8 (a regiment of 20 charging from 80 paces):
  // the chance the target breaks, and the men each side loses per 20 troopers, against a steady
  // line met frontally, a shaken line, a line taken in the flank, a square, and a battery alone.
  cav: {
    steady: { p: 0.3, t: 2.9, c: 5.1 }, shaken: { p: 0.9, t: 7, c: 0.9 }, flank: { p: 1, t: 6.6, c: 0.1 },
    square: { p: 0, t: 2.5, c: 8.6 }, battery: { p: 1, t: 9, c: 0 },
    // How far horse looks for prey, and the ride of a charge in one step of the forecast.
    reach: 90, gallop: 1.7, contact: 15, rest: 30,
  },
  squareFire: 0.25,
};

// Math.hypot is several times slower than this, and the forecast measures distances millions of
// times a search.
const fcHyp = (x, z) => Math.sqrt(x * x + z * z);

// Fall-off of musketry with range, the same shape as Sim.fireAt.
function fcFall(d, R) {
  const f = clamp(1 - (d / (R * 1.3)) ** 1.6, 0.1, 1);
  return 0.25 + 1.9 * f * f;
}

class Forecast {
  // The field as the commander sees it: every unit reduced to what matters at this scale.
  static fromSim(sim) {
    const map = sim.map, units = [];
    for (const u of sim.units) {
      if (u.gone) continue;
      const guns = u.cat === 'art' ? u.guns.filter((g) => g.crew > 0).length : 0;
      units.push({
        id: u.id, side: u.side, cat: u.cat, type: u.type, guard: u.type === 'guard' || /Guard/.test(u.kind || ''),
        x: u.x, z: u.z, dir: u.dir, n: u.alive, n0: u.n0 * (u.cat === 'art' ? (u.T.rocket ? 3 : 5) : 1), mor: u.morale, maxMor: u.maxMorale, maxMor0: u.T.morale,
        sp: u.T.speed, range: u.T.range || 0, can: u.T.canister || 0, guns, form: u.form, skirm: u.T.form === 'skirmish', melee: u.T.melee || 1, armour: u.T.armour || 1, fixedForm: !!u.garrison,
        // A turning brigade already under way: its stage and assembly point, so a plan in hand
        // is forecast from where it stands, not begun again.
        brig: u.ai && u.ai.brig && u.ai.brig.task === 'turn' && ['assemble', 'ready', 'attack'].includes(u.ai.brig.state) ? { state: u.ai.brig.state, asm: u.ai.brig.asm, o: sim.map.objectives.indexOf(u.ai.brig.o) } : null,
        cover: u.garrison ? 0.3 + (u.garrison.stage || 0) * 0.1 : Forecast.coverAhead(map, u), rout: !!u.routing, hz: 0, task: null, done: FC.none,
      });
    }
    // What each battery can see now (Sim.los: crests and buildings), so the forecast's guns fire
    // only at what they could. Taken once; the forecast has no map to look again.
    const live = sim.units.filter((u) => !u.gone);
    for (const f of units) {
      if (f.cat !== 'art') continue;
      const g = sim.units.find((u) => u.id === f.id);
      f.sees = new Set(live.filter((e) => e.side !== g.side && sim.los(g, e)).map((e) => e.id));
    }
    const objs = map.objectives.map((o) => ({ x: o.x, z: o.z, r: o.r, owner: o.owner, prog: o.prog, name: o.name }));
    // The going: each unit's mean pace factor along the straight line to each place (Map.speedAt:
    // mud, plough, hedges, woods), and its mean over them for marches elsewhere.
    const OBS = [OB.HEDGE, OB.WALL, OB.FENCE];
    for (const f of units) {
      f.gnd = objs.map((o) => {
        const d = Math.hypot(o.x - f.x, o.z - f.z), n = Math.max(2, Math.ceil(d));
        let s = 0, cross = 0, was = false;
        for (let i = 1; i <= n; i++) {
          const x = f.x + ((o.x - f.x) * i) / n, z = f.z + ((o.z - f.z) * i) / n;
          s += map.speedAt(x, z, f.cat);
          const ob = OBS.includes(map.ob[map.idx(x, z)]);
          if (ob && !was) cross++;
          was = ob;
        }
        // (Charging each crossing twelve paces of march was tried and made the commander worse in
        // the head to head, 0.65 to 0.56; the crossings are counted but not charged. MODELS.md,
        // iteration 10.)
        void cross;
        return s / n;
      });
      f.gndAvg = f.gnd.length ? f.gnd.reduce((a, v) => a + v, 0) / f.gnd.length : 1;
    }
    // What ends the battle: each army's strength at the start (units already gone included, but not
    // one never brought on to the field, as in the test arenas), and
    // the strength at which it breaks (a garrison behind its walls holds out longer).
    const sbase = [0, 0], ft = map.cfg.fort;
    for (const u of sim.units) if (!u.bench) sbase[u.side] += u.n0 * (u.cat === 'art' ? (u.T.rocket ? 3 : 5) : 1);
    return { t: sim.time, limit: sim.limit, units, objs, W: map.W, H: map.H, base: sbase, breakAt: [ft && ft.side === 0 ? 0.15 : 0.3, ft && ft.side === 1 ? 0.15 : 0.3] };
  }
  // The cover a battalion has against fire from its front, as the detailed model gives it
  // (Sim.pointCover): a hedge, wall or fence a pace to five in front of its line, sampled along
  // its frontage, or the ground it stands on.
  static coverAhead(map, u) {
    const fx = Math.sin(u.dir), fz = Math.cos(u.dir), lx = Math.cos(u.dir), lz = -Math.sin(u.dir);
    const half = u.halfW || 8;
    let sum = 0, n = 0;
    for (let s = -1; s <= 1; s += 0.5) {
      let c = map.coverAt(u.x + lx * s * half, u.z + lz * s * half);
      for (let k = 0.6; k <= 5.2; k += 0.75) c = Math.min(c, map.coverAt(u.x + lx * s * half + fx * k, u.z + lz * s * half + fz * k));
      sum += c; n++;
    }
    return sum / n;
  }
  // Half a unit's frontage, as the detailed model lays its men out (Sim.reslot): foot three deep
  // (French) or two (British) in line, a column at least four files wide, skirmishers four paces
  // apart in pairs, horse two deep, a battery five and a half paces a gun.
  // The going for a unit marching to tk: toward a place, the line it was measured along; elsewhere
  // its mean. 1 where nothing was measured (the test fields).
  static going(S, u, tk) {
    if (!u.gnd) return 1;
    for (let i = 0; i < S.objs.length; i++) if (Math.abs(S.objs[i].x - tk.x) < 1 && Math.abs(S.objs[i].z - tk.z) < 1) return u.gnd[i];
    return u.gndAvg;
  }
  static halfW(u) {
    if (u.cat === 'art') return u.guns ? (u.guns - 1) * 5.5 + 3 : 4;
    const n = Math.max(1, u.n);
    if (u.cat === 'cav') return u.form === 'line' ? Math.ceil(n / 2) * 1.25 : 2.3;
    if (u.skirm || u.form === 'skirmish') return Math.ceil(n / 2) * 2.15;
    if (u.form === 'square') return 4;
    const R = u.side === 0 ? 3 : 2;
    return u.form === 'column' ? Math.max(4, Math.round(Math.ceil(n / R) * 0.45)) * 0.55 : Math.ceil(n / R) * 0.55;
  }
  static clone(S) {
    // Field by field: an object spread of every unit is most of a search's cost otherwise.
    const units = S.units.map((u) => ({
      id: u.id, side: u.side, cat: u.cat, type: u.type, guard: u.guard, x: u.x, z: u.z, dir: u.dir, n: u.n, n0: u.n0,
      mor: u.mor, maxMor: u.maxMor, maxMor0: u.maxMor0, sp: u.sp, range: u.range, can: u.can, guns: u.guns, form: u.form,
      skirm: u.skirm, melee: u.melee, armour: u.armour, fixedForm: u.fixedForm, brig: u.brig, sees: u.sees, gnd: u.gnd, gndAvg: u.gndAvg, cdT: u.cdT || 0, cover: u.cover, rout: u.rout, hz: u.hz, task: u.task ? { ...u.task } : null, done: u.done === FC.none ? FC.none : { ...u.done },
      turnT: u.turnT || 0, formT: u.formT || 0, limbering: u.limbering || 0, stepped: u.stepped || 0, moved: false, nr: null, ft: null, hit: 0, hitBy: false,
    }));
    return { t: S.t, limit: S.limit, W: S.W, H: S.H, prep: S.prep, base: S.base, breakAt: S.breakAt, over: S.over, flags: { ...(S.flags || {}) }, objs: S.objs.map((o) => ({ ...o })), units };
  }
  // Moves the abstract battle on by `secs`, each side's units following their tasks.
  static run(S, secs, calib = { march: 1, assault: 0 }) {
    const U = S.units;
    for (let t = 0; t < secs; t += FC.dt) {
      // Nothing counts after the battle is over: an army broken, or nightfall. The last step
      // before nightfall is cut short to end on it.
      if (Forecast.ended(S)) break;
      const dt = Math.min(FC.dt, S.limit - S.t);
      S.t += dt;
      const live = U.filter((u) => !u.rout && u.n > 0);
      const bySide = [[], []];
      for (const u of live) { u.hw = Forecast.halfW(u); bySide[u.side].push(u); }
      // Nearest enemy of each unit (nr), and what it fires at (ft), as the detailed model picks a
      // target (Sim.acquire): the nearest enemy within range measured by the gap between the two
      // frontages, not their centres (Sim.gap), and within the firer's front arc, about 77 degrees
      // either side for foot and 54 for guns, unless it is in square, skirmishing or in a house.
      for (const a of live) {
        let best = null, bd = 1e18, fr = null, fd = 1e9, fdc = 0;
        const fx = Math.sin(a.dir), fz = Math.cos(a.dir);
        const arc = a.form === 'square' || a.skirm || a.form === 'skirmish' || a.fixedForm ? -2 : a.cat === 'art' ? 0.58 : 0.22;
        const reach = a.range + a.hw * 0.25;
        for (const b of bySide[1 - a.side]) {
          const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
          if (d2 < bd) { bd = d2; best = b; }
          if (!a.range) continue;
          // Plainly out of reach, or behind its front: no square root needed.
          const lim = reach + b.hw * 0.55;
          if (d2 > lim * lim) continue;
          const dot = dx * fx + dz * fz;
          if (arc > 0 && (dot <= 0 || dot * dot < arc * arc * d2)) continue;
          if (arc <= 0 && arc > -1 && dot < arc * Math.sqrt(d2)) continue;
          if (a.sees && !a.sees.has(b.id)) continue;
          const d = Math.sqrt(d2), gap = Math.max(0, d - b.hw * 0.55 - a.hw * 0.25);
          if (gap >= fd) continue;
          fd = gap; fr = b; fdc = d;
        }
        a.nr = { e: best, d: Math.sqrt(bd) };
        // Range is judged by the gap; accuracy falls with the distance man to man, which for
        // lines facing each other is about that between their centres (Sim.fireAt).
        a.ft = fr ? { e: fr, d: fdc } : null;
        a.hit = 0; a.hitBy = false;
      }
      // A battalion threatened from well off its front turns to face, taking some seconds to
      // wheel, unless an enemy in musket range in front holds it where it is: that is what a
      // fixing attack is for. Its flank is then no longer a flank.
      for (const u of live) {
        if (u.cat !== 'inf' || u.skirm) continue;
        const nr = u.nr;
        if (!nr.e || nr.d > 60) { u.turnT = 0; continue; }
        // Already facing it (within 0.8 rad, cos 0.697): nothing to do.
        const ex = nr.e.x - u.x, ez = nr.e.z - u.z;
        if (ex * Math.sin(u.dir) + ez * Math.cos(u.dir) > 0.697 * nr.d) { u.turnT = 0; continue; }
        const b = Math.atan2(ex, ez);
        // Held: another enemy in musket range within 0.8 rad of its front (cos 0.8 = 0.697).
        const fx = Math.sin(u.dir), fz = Math.cos(u.dir), R = u.range || 37;
        const held = live.some((e) => {
          if (e.side === u.side || e === nr.e) return false;
          const dx = e.x - u.x, dz = e.z - u.z, d = fcHyp(dx, dz);
          return d < R && dx * fx + dz * fz > 0.697 * d;
        });
        if (held) continue;
        u.turnT = (u.turnT || 0) + dt;
        if (u.turnT >= 10) { u.dir = b; u.turnT = 0; }
      }
      // Deploying: a column nearing formed enemy forms line, as the detailed general orders it
      // (slotForm): a battalion not attacking at about 1.6 times musket range, an attacking one at
      // musket range unless the enemy before it is already shaken. Changing formation costs some
      // seconds in which it does not move.
      for (const u of live) {
        if (u.cat !== 'inf' || u.skirm || u.form !== 'column') continue;
        const nr = u.nr;
        if (!nr.e || nr.e.cat === 'art' || nr.e.skirm) continue;
        const attack = u.task && u.task.attack;
        const at = (u.range || 37) * (attack ? 1.05 : 1.6);
        if (nr.d < at && !(attack && nr.e.mor < 55)) { u.form = 'line'; u.formT = 4; }
      }
      Forecast.horse(S, live, dt);
      // Movement, by task.
      for (const u of live) {
        if (u.form === 'square' || u.charged) { u.charged = false; continue; }
        const k = u.task, nr = u.nr;
        if (u.formT > 0) { u.formT -= dt; continue; }
        // A battalion holding its ground steps up to meet formed foot coming on in front of it,
        // to musket range, as the General's holders do, but not far from where it stood.
        if ((!k || k.k === 'hold') && u.cat === 'inf' && !u.skirm && !u.fixedForm && nr.e && nr.e.cat === 'inf' && !nr.e.skirm && (u.stepped || 0) < 25) {
          const R = u.range || 37, dx = nr.e.x - u.x, dz = nr.e.z - u.z;
          if (nr.d > R * 0.95 && nr.d < R * 1.6 && dx * Math.sin(u.dir) + dz * Math.cos(u.dir) > 0.6 * nr.d) {
            const step = Math.min(nr.d - R * 0.9, u.sp * 0.8 * FC.ground * dt, 25 - (u.stepped || 0));
            u.x += (dx / nr.d) * step; u.z += (dz / nr.d) * step; u.stepped = (u.stepped || 0) + step;
          }
        }
        if (!k || k.k === 'hold') continue;
        // Waiting for the word, a battalion of the attack stands at its start line, about two
        // musket ranges from the place and no nearer than that to the enemy, as the General stages
        // it during the preparation (Sim staged: within 2.1 ranges of the defence).
        if (k.k === 'wait') {
          if (S.t < k.until && !(k.flag && S.flags && S.flags[k.flag])) {
            const dx = k.x - u.x, dz = k.z - u.z, d = fcHyp(dx, dz), stop = 2 * (u.range || 37);
            if (u.cat === 'inf' && d > stop + 3 && !(nr.e && nr.d < (u.range || 37) * 2.1)) {
              const step = Math.min(d - stop, u.sp * (d > 60 ? 1.14 : 0.8) * FC.ground * (calib.march || 1) * Forecast.going(S, u, k) * dt);
              u.x += (dx / d) * step; u.z += (dz / d) * step; u.dir = Math.atan2(dx, dz);
            }
            continue;
          }
          u.task = { k: 'go', x: k.x, z: k.z, attack: true };
        }
        const tk = u.task;
        // A formed enemy close in front: halt and fire, or close with the bayonet.
        // A formed enemy in musket range in front: halt and fire. The attack goes in with the
        // bayonet, as the detailed general sends it (ai.js infantry), when the enemy is shaken,
        // or when a column pressing the attack is the steadier of the two.
        // Within 27 paces of formed foot an attack closes with the bayonet if the enemy wavers or a
        // column is the steadier, or else halts and fires. An attack keeps its pace up to there,
        // as the General's columns do (they halt to fire only when the enemy is close); a
        // battalion merely marching halts at musket range (gap within 85% of range) to fire.
        if (nr.e && u.cat === 'inf' && !u.skirm) {
          const e = nr.e, gap = Math.max(0, nr.d - e.hw * 0.55 - u.hw * 0.25);
          const press = tk.attack && (e.mor < 46 || (u.form === 'column' && u.mor > e.mor + 4));
          if (nr.d < FC.halt) { if (press) Forecast.shock(S, u, e, calib); continue; }
          if (e.cat === 'inf' && !e.skirm && gap <= (u.range || 37) * 0.85 && !tk.attack) continue;
        }
        if (tk.k === 'pin' && fcHyp(tk.x - u.x, tk.z - u.z) < (tk.r || 36)) continue;
        const dx = tk.x - u.x, dz = tk.z - u.z, d = fcHyp(dx, dz);
        // Arrived. A task may raise a flag others wait on (a turning column in position) and
        // carry on to a next mark (the column then goes in on the flank).
        if (d < 3) {
          if (tk.then) {
            S.flags = S.flags || {};
            // When it was raised, for the commander's expectation of a march's length.
            if (!S.flags[tk.then]) S.flags[tk.then + 'T'] = S.t;
            S.flags[tk.then] = true;
          }
          if (tk.next) u.task = { k: 'go', x: tk.next[0], z: tk.next[1], attack: true };
          continue;
        }
        const col = d > 60 && u.cat === 'inf';
        let v = u.sp * (u.cat === 'inf' ? (col ? 1.14 : 0.8) : u.cat === 'art' ? 0.9 : 0.9) * FC.ground * (calib.march || 1) * Forecast.going(S, u, tk);
        // A battery in action limbers up before it moves, which takes some seconds, and is then
        // limbered (it does not fire again until it has halted and come into action).
        if (u.cat === 'art' && u.form !== 'limbered') {
          if (!(u.limbering > 0)) u.limbering = 7;
          u.limbering -= dt; u.limbT = S.t;
          if (u.limbering <= 0) { u.form = 'limbered'; u.limbering = 0; }
          continue;
        }
        const step = Math.min(d, v * dt);
        u.x += (dx / d) * step; u.z += (dz / d) * step;
        u.dir = Math.atan2(dx, dz);
        u.moved = true;
      }
      // Fire, all at once.
      for (const u of live) {
        const ft = u.ft;
        // Only a battery in action fires (Sim.updateGuns): not one limbered, nor one limbering up.
        // A limbered battery that has halted comes into action, ready from the next step. One
        // that was limbering up and no longer means to move stays in action.
        if (u.cat === 'art') {
          const limbering = u.limbering > 0 && u.limbT === S.t, ready = u.form === 'deployed' && !limbering;
          if (!limbering) u.limbering = 0;
          // (Not in the very step in which it finished limbering up: it has not moved yet then
          // only because limbering took the step, and would otherwise limber and unlimber for ever.)
          if (u.form === 'limbered' && !u.moved && u.limbT !== S.t) u.form = 'deployed';
          if (!ready) continue;
        }
        // Guns moving do not fire, nor does formed foot on the march (Sim.fireLogic).
        if (!ft || (u.moved && (u.cat === 'art' || (u.cat === 'inf' && !u.skirm && u.form !== 'skirmish')))) continue;
        const e = ft.e, d = ft.d;
        let k = 0;
        if (u.cat === 'inf' && d <= u.range) {
          const muskets = u.n * (u.skirm || u.form === 'skirmish' ? FC.skirFire : u.form === 'column' ? FC.colFire : u.form === 'square' ? FC.squareFire : 1);
          k = muskets * FC.musket * fcFall(d, u.range) * dt;
        } else if (u.cat === 'art' && u.guns && d <= u.range) {
          if (u.can && d < u.can) k = u.guns * (FC.canBase + FC.canRise * (1 - d / u.can)) * dt;
          else k = u.guns * FC.gunShot * (1 - FC.gunFall * (d / u.range)) * (e.form === 'column' || e.form === 'square' ? FC.gunCol : 1) * dt;
        }
        if (!k) continue;
        const mark = e.form === 'column' && u.cat === 'inf' ? FC.colMark : e.form === 'square' ? FC.squareMark : e.form === 'skirmish' ? FC.skirMark : 1;
        e.hit += k * mark * (e.cover || 1);
        e.hitBy = true;
        // For the dev tools (fcerr.cjs): losses by the arm that caused them, when asked for.
        if (S.log) { const a = u.cat + (u.skirm ? '-skirm' : ''); S.log[e.side][a] = (S.log[e.side][a] || 0) + k * mark * (e.cover || 1); }
      }
      for (const u of live) u.moved = false;
      // Losses, nerve, breaking, recovery.
      for (const u of live) {
        // Each side's losses scaled by what experience has taught (calib.loss for ours, calib.kill
        // for his; see calibrate).
        const h = Math.min(u.n, u.hit * (u.side === calib.side ? calib.loss || 1 : calib.kill || 1));
        if (h > 0) {
          u.n -= h;
          let sup = 0;
          for (const o of bySide[u.side]) if (o !== u && o.cat !== 'art' && !o.skirm && dist2(o.x, o.z, u.x, u.z) < 45 * 45) sup += clamp((o.mor - 20) / 40, 0, 1);
          u.mor -= h * (FC.nerveMan / Math.max(1, u.n0)) * clamp(1 - 0.2 * sup, 0.6, 1.25);
          u.maxMor = Math.min(u.maxMor, u.maxMor0 * (0.55 + 0.45 * u.n / Math.max(1, u.n0)));
        } else u.mor = Math.min(u.maxMor, u.mor + FC.recover * dt);
        // The nerve test of M3, as an accumulated hazard: a unit low on nerve and under fire
        // breaks when the chance of breaking has added up to one.
        if (u.mor < 26 && u.hitBy) u.hz += Math.pow((26 - Math.max(0, u.mor)) / 26, 1.6) * 0.45 * dt;
        if (u.mor < 4 || u.hz >= 1 || u.n < u.n0 * 0.14) u.rout = true;
      }
      // Places change hands as in the game: held by whoever alone stands on them.
      for (const o of S.objs) {
        const c = [0, 0];
        for (const u of live) if (!u.rout && dist2(u.x, u.z, o.x, o.z) < (o.r + 6) * (o.r + 6)) c[u.side] += u.n;
        if (c[0] && !c[1]) o.prog = clamp(o.prog - 0.05 * dt, -1, 1);
        else if (c[1] && !c[0]) o.prog = clamp(o.prog + 0.05 * dt, -1, 1);
        if (o.prog <= -1) o.owner = 0; else if (o.prog >= 1) o.owner = 1;
      }
    }
    Forecast.ended(S);
    return S;
  }
  // Each army's strength as the game reckons it (Sim.strength): men standing over men at the
  // start, a unit broken but able to rally counting half.
  static strength(S) {
    const a = [0, 0], b = S.base ? S.base.slice() : [0, 0];
    for (const u of S.units) {
      if (!S.base) b[u.side] += u.n0;
      a[u.side] += u.rout ? (u.cat !== 'art' && u.n >= u.n0 * 0.3 ? u.n * 0.5 : 0) : u.n;
    }
    // (A side with nobody on the field at all, as in some tests, is not an army that has broken.)
    return [b[0] ? a[0] / b[0] : 1, b[1] ? a[1] / b[1] : 1];
  }
  // Whether the battle is over, as the game decides it (Sim.checkEnd): an army below its breaking
  // strength has lost, and at nightfall the side with more places wins, or with equal places the
  // stronger. The result is kept in S.over.
  static ended(S) {
    if (S.over) return true;
    const s = Forecast.strength(S), at = S.breakAt || [0.3, 0.3];
    if (s[0] < at[0] || s[1] < at[1]) S.over = { winner: s[0] < s[1] ? 1 : 0, why: 'broken', margin: 1 };
    else if (S.t >= S.limit - 1e-6) {
      const own = [0, 0];
      for (const o of S.objs) if (o.owner >= 0) own[o.owner]++;
      // With equal places the stronger army has the field, by however little: a result that
      // close is counted as close (margin), not as a whole victory.
      if (own[0] === own[1]) S.over = { winner: s[0] > s[1] ? 0 : 1, why: 'night', margin: clamp(Math.abs(s[0] - s[1]) / 0.1, 0, 1) };
      else S.over = { winner: own[0] > own[1] ? 0 : 1, why: 'night', margin: 1 };
    }
    return !!S.over;
  }
  // Horse (M11). Infantry charged by horse forms square if it is free to (as the General orders
  // it), and breaks it again once the horse has gone. Horse charges where a charge would succeed, as the
  // General's cavalry looks for prey: a shaken line, a line it can take in the flank, a battery
  // left alone; horse meets horse that comes close. A charge is settled on contact in
  // expectation: the target breaks if the measured chance is better than even, and each side
  // loses the measured men for the regiment's size. Horse that has charged rests a while.
  static horse(S, live, dt) {
    const C = FC.cav;
    // A square breaks again once no horse of his is near.
    for (const u of live) {
      if (u.form !== 'square' || u.fixedForm) continue;
      if (!live.some((e) => e.side !== u.side && e.cat === 'cav' && !e.rout && dist2(e.x, e.z, u.x, u.z) < 70 * 70)) { u.form = 'line'; u.formT = 4; }
    }
    for (const u of live) {
      if (u.cat !== 'cav' || u.rout) continue;
      if (u.cdT > 0) { u.cdT -= dt; continue; }
      if (u.mor < 44) continue;
      // Horse meets horse.
      let foe = null, fd = 1e9;
      for (const e of live) if (e.cat === 'cav' && e.side !== u.side && !e.rout) { const d = fcHyp(e.x - u.x, e.z - u.z); if (d < fd) { fd = d; foe = e; } }
      if (foe && fd < 40) { Forecast.melee(u, foe); continue; }
      let best = null, bp = 0.5, kind = null;
      for (const e of live) {
        if (e.side === u.side || e.rout || e.cat === 'cav') continue;
        const d = fcHyp(e.x - u.x, e.z - u.z);
        if (d > C.reach) continue;
        let k;
        if (e.cat === 'art') {
          if (live.some((f) => f.side === e.side && f.cat === 'inf' && !f.skirm && dist2(f.x, f.z, e.x, e.z) < 30 * 30)) continue;
          k = 'battery';
        } else if (e.form === 'square') continue;
        // From more than 1.3 rad off its front (cos 1.3 = 0.267): a flank.
        else if ((u.x - e.x) * Math.sin(e.dir) + (u.z - e.z) * Math.cos(e.dir) < 0.267 * d) k = 'flank';
        else k = e.mor <= 50 || e.formT > 0 ? 'shaken' : 'steady';
        if (C[k].p >= bp) { bp = C[k].p; best = e; kind = k; }
      }
      if (!best) continue;
      // Infantry charged forms square, as the General orders it, if it can: not fixed in its
      // formation and not engaged with our foot close by. The charge is then called off.
      if (best.cat === 'inf' && !best.fixedForm && !live.some((f) => f.side === u.side && f.cat === 'inf' && !f.skirm && dist2(f.x, f.z, best.x, best.z) < 40 * 40)) {
        best.form = 'square'; best.charged = true; u.cdT = 10;
        continue;
      }
      const dx = best.x - u.x, dz = best.z - u.z, d = fcHyp(dx, dz), step = Math.min(d, u.sp * C.gallop * dt);
      // On the very spot of its prey (units of the forecast have no bodies to keep them apart)
      // there is no direction to ride in: it is in contact already, and afterwards falls back
      // the way it came, which is the way it faces.
      const ux = d > 1e-6 ? dx / d : Math.sin(u.dir), uz = d > 1e-6 ? dz / d : Math.cos(u.dir);
      u.x += ux * step; u.z += uz * step; if (d > 1e-6) u.dir = Math.atan2(dx, dz);
      u.charged = true;
      if (d - step > C.contact) continue;
      const r = C[kind], k = u.n / 20;
      best.n = Math.max(0, best.n - r.t * k);
      u.n = Math.max(0, u.n - r.c * clamp(best.n / (best.cat === 'art' ? 15 : 46), 0.5, 1.5));
      if (r.p >= 0.5) {
        best.rout = true;
        if (best.cat === 'art') best.guns = 0;
      } else { u.mor -= 20; best.mor -= 8; }
      u.cdT = C.rest;
      u.x -= ux * 20; u.z -= uz * 20;
    }
  }
  // Horse against horse, by weight: men, quality and nerve. The loser rides off broken.
  static melee(a, b) {
    const w = (u) => u.n * u.melee * (0.5 + Math.max(0, u.mor) / 100) / u.armour;
    const wa = w(a), wb = w(b), win = wa >= wb ? a : b, lose = win === a ? b : a;
    lose.n *= 0.75; win.n *= 0.9; lose.rout = true; win.cdT = FC.cav.rest;
  }
  // A bayonet charge settled as in M7, in expectation: the closing volley, then nerve against
  // nerve. A charge from the flank keeps its momentum; one against steady men falters.
  static shock(S, a, d, calib) {
    if (a.done['shock' + d.id]) return;
    if (a.done === FC.none) a.done = {};
    a.done['shock' + d.id] = true;
    const frontal = Math.abs(angDiff(d.dir, Math.atan2(a.x - d.x, a.z - d.z))) < 1.3;
    const steady = frontal && d.mor > 35 && d.form !== 'skirmish';
    if (steady) {
      const volley = d.n * FC.musket * fcFall(10, d.range || 37) * 3;
      a.n -= Math.min(a.n, volley);
      a.mor -= 6 + (40 * volley) / Math.max(1, a.n);
    }
    // Walls and houses hold a charge as they hold off fire.
    const p = clamp(0.5 + (a.mor - d.mor) / 40 - (steady ? 0.15 : 0) + (frontal ? 0 : 0.3) - (1 - (d.cover || 1)) * 0.3 + (calib.assault || 0), 0.1, 0.92);
    d.mor -= 34 * p; a.mor -= 14 * (1 - p);
    if (d.mor < 26 || p > 0.6) { d.rout = d.mor < 26 || d.rout; if (!d.rout) { d.x -= Math.sin(d.dir) * 18; d.z -= Math.cos(d.dir) * 18; } }
    if (p < 0.5) { a.task = { k: 'hold' }; a.x -= Math.sin(a.dir) * 18; a.z -= Math.cos(a.dir) * 18; }
  }
  // How good the position is for `side`: places held (worth more as nightfall nears), combat
  // power left on each side weighted by nerve, an army broken or not, the reserve still in hand.
  static value(S, side) {
    const left = Math.max(0, S.limit - S.t), late = 1 - left / Math.max(1, S.limit);
    const objW = 40 + 80 * late;
    let v = 0;
    for (const o of S.objs) {
      const own = side === 0 ? -o.prog : o.prog;
      v += o.owner === side ? objW : o.owner === 1 - side ? -objW : own * objW * 0.5;
    }
    const pw = [0, 0], men = [0, 0], men0 = [0, 0];
    for (const u of S.units) {
      men0[u.side] += u.n0;
      if (u.rout) { pw[u.side] += u.n * 0.15; men[u.side] += u.n * 0.5; continue; }
      pw[u.side] += u.n * (0.5 + Math.max(0, u.mor) / 100) * (u.cat === 'art' ? 2 : u.cat === 'cav' ? 1.6 : 1);
      men[u.side] += u.n;
    }
    v += (pw[side] - pw[1 - side]) * 0.6;
    // An army near breaking (the game ends at 30% of its men) costs a great deal, on a slope from
    // 40% down to 30%, not a cliff that makes scores jump.
    for (const s of [0, 1]) { const b = clamp((0.4 - men[s] / Math.max(1, men0[s])) / 0.1, 0, 1); v += (s === side ? -400 : 400) * b; }
    if (S.units.some((u) => u.side === side && u.guard && !u.rout && (!u.task || u.task.k === 'hold'))) v += 12;
    // Nightfall decides the battle, and that result comes before the position: the field won or
    // lost outweighs any one place or the men saved. (An army broken is already counted in full
    // by the slope above.)
    if (S.over && S.over.why === 'night') v += (S.over.winner === side ? 300 : -300) * S.over.margin;
    return v;
  }
}

// Courses of action. A plan is a small record (kind, target place, flank, how many more
// battalions to draw in, whether the reserve goes) that `Plans.assign` turns into tasks for every
// unit of its side in the abstract battle, and General (ai.js) into orders for the real one.
const Plans = {
  ahead(side) { return side === 0 ? 1 : -1; },
  nearestObj(S, x, z) { let b = 0, bd = 1e12; S.objs.forEach((o, i) => { const d = dist2(o.x, o.z, x, z); if (d < bd) { bd = d; b = i; } }); return b; },
  // The courses open to `side` from S.
  candidates(S, side) {
    const out = [{ kind: 'hold' }];
    const theirs = S.objs.map((o, i) => i).filter((i) => S.objs[i].owner !== side);
    for (const i of theirs) {
      out.push({ kind: 'assault', o: i, mass: 0 }, { kind: 'assault', o: i, mass: 2 }, { kind: 'assault', o: i, mass: 2, reserve: true });
      for (const f of [-1, 1]) if (Plans.flankPoint(S, side, i, f)) out.push({ kind: 'turn', o: i, flank: f });
      for (const j of S.objs.map((o, k) => k)) if (j !== i) out.push({ kind: 'feint', o: i, f: j });
    }
    for (const i of S.objs.map((o, k) => k).filter((k) => S.objs[k].owner === side)) out.push({ kind: 'counter', o: i });
    return out;
  },
  // The replies we expect from the other side to a plan of ours, each with how likely we think
  // it (w) from the opponent model. He holds, reinforces the place threatened, counter-attacks
  // there, or strikes at a place of ours. Against a feint he may take the bait and reinforce the
  // place shown, or see through it and reinforce the place struck: which, is a belief about this
  // opponent (Opponent.baitP), not something assumed.
  replies(S, side, plan, opp) {
    const O = opp || new Opponent();
    const out = [{ kind: 'hold', w: O.weight('hold') }];
    if (plan.kind === 'feint') {
      const b = O.baitP(), wr = O.weight('reinforce');
      out.push({ kind: 'reinforce', o: plan.f, w: wr * b, bait: true }, { kind: 'reinforce', o: plan.o, w: wr * (1 - b) }, { kind: 'counter', o: plan.o, w: O.weight('counter') });
    } else if (plan.o !== undefined) out.push({ kind: 'reinforce', o: plan.o, w: O.weight('reinforce') }, { kind: 'counter', o: plan.o, w: O.weight('counter') });
    const mine = S.objs.map((o, i) => i).filter((i) => S.objs[i].owner !== side);
    if (mine.length) {
      // His best counter-stroke at a place of ours.
      const tgt = mine.reduce((a, i) => (Plans.weakness(S, side, i) > Plans.weakness(S, side, a) ? i : a));
      out.push({ kind: 'assault', o: tgt, mass: 0, w: O.weight('assault') });
    }
    return out;
  },
  // How weakly the place is held against `side` (the more, the better a target).
  weakness(S, side, i) {
    const o = S.objs[i];
    let mine = 0, theirs = 0;
    for (const u of S.units) if (!u.rout && dist2(u.x, u.z, o.x, o.z) < 70 * 70) (u.side === side ? (mine += u.n) : (theirs += u.n));
    return mine - theirs;
  },
  // The assembly point off the end of the enemy's line about place i on flank f, if it is open.
  flankPoint(S, side, i, f) {
    const o = S.objs[i], ah = Plans.ahead(side);
    const front = S.units.filter((u) => u.side !== side && !u.rout && u.cat !== 'cav' && !u.skirm && Math.abs((u.z - o.z) * ah) < 70);
    if (front.length < 1) return null;
    const end = front.reduce((a, u) => ((u.x - a.x) * f > 0 ? u : a));
    const x = end.x + f * 46, z = end.z - ah * 6;
    if (x < 15 || x > S.W - 15) return null;
    if (S.units.some((u) => u.side !== side && !u.rout && !u.skirm && u.cat !== 'art' && dist2(u.x, u.z, x, z) < 42 * 42)) return null;
    return [x, z];
  },
  // Turns a plan into tasks for every unit of `side` in S.
  assign(S, side, plan) {
    const my = S.units.filter((u) => u.side === side && !u.rout);
    for (const u of my) u.task = { k: 'hold' };
    if (!plan || plan.kind === 'hold') return;
    const ah = Plans.ahead(side), inf = my.filter((u) => u.cat === 'inf' && !u.skirm);
    // Places of ours the enemy threatens keep holders, as the General keeps them (ai.js plan): enough
    // weight to meet the threat, at least one battalion. The threat is his weight on the place and,
    // at half, within a couple of minutes' march of it (the forecast does not know which way his
    // troops are heading, which the General reads from their marching). Unless the plan is about
    // that place.
    const wt = (u) => u.n * (0.3 + 0.7 * Math.max(0, u.mor) / Math.max(1, u.maxMor0)) * (u.cat === 'art' ? 0 : u.cat === 'cav' ? 1.3 : 1);
    const keep = new Set();
    S.objs.forEach((o, i) => {
      if (o.owner !== side || i === plan.o) return;
      let threat = 0;
      for (const u of S.units) {
        if (u.side === side || u.rout) continue;
        const d2 = dist2(u.x, u.z, o.x, o.z);
        if (d2 < 55 * 55) threat += wt(u); else if (d2 < 115 * 115) threat += wt(u) * 0.5;
      }
      if (!threat) return;
      let w = 0;
      while (w === 0 || w < threat * 0.85) {
        const h = inf.filter((u) => !keep.has(u)).sort((a, b) => dist2(a.x, a.z, o.x, o.z) - dist2(b.x, b.z, o.x, o.z))[0];
        if (!h) break;
        keep.add(h); w += wt(h);
      }
    });
    const free = inf.filter((u) => !keep.has(u) && !u.guard);
    const res = inf.find((u) => u.guard);
    const o = plan.o !== undefined ? S.objs[plan.o] : null;
    const byDist = (x, z) => free.slice().sort((a, b) => dist2(a.x, a.z, x, z) - dist2(b.x, b.z, x, z));
    const go = (u, x, z, extra) => { u.task = { k: 'go', x, z, attack: true, ...(extra || {}) }; };
    const guns = (x, z) => {
      for (const g of my.filter((u) => u.cat === 'art')) {
        const d = fcHyp(g.x - x, g.z - z);
        if (d > g.range * 0.8) { const k = (d - g.range * 0.65) / d; g.task = { k: 'go', x: g.x + (x - g.x) * k, z: g.z + (z - g.z) * k }; }
      }
    };
    if (plan.kind === 'assault' || plan.kind === 'turn') {
      // The battalions whose sector faces the place, and as many more as the plan draws in.
      const facing = free.filter((u) => Plans.nearestObj(S, u.x, u.z) === plan.o);
      const n = Math.max(2, facing.length) + (plan.mass || 0);
      const att = byDist(o.x, o.z).slice(0, n);
      // An attack the General would put off for want of odds: they stand at their start line.
      if (!Plans.feasible(S, side, plan.o, att.concat(plan.reserve && res ? [res] : []))) {
        for (const u of att) u.task = { k: 'wait', x: o.x, z: o.z, until: Infinity };
        guns(o.x, o.z);
        return;
      }
      if (plan.kind === 'turn') {
        const p = Plans.flankPoint(S, side, plan.o, plan.flank);
        // The two battalions furthest back go round; the rest wait for them, then all go in. A
        // brigade already on its way round for this place carries on from where it is.
        const going = my.filter((u) => u.brig && u.brig.o === plan.o);
        const turners = going.length ? going : att.slice().sort((a, b) => (a.z - b.z) * ah).slice(0, 2);
        for (const u of turners) {
          const b = u.brig, q = b ? b.asm : p;
          if (b && b.state !== 'assemble') { S.flags = S.flags || {}; S.flags.turned = true; u.task = { k: 'go', x: o.x, z: o.z, attack: true }; }
          else u.task = { k: 'go', x: q[0], z: q[1], then: 'turned', next: [o.x, o.z] };
        }
        for (const u of att) if (!turners.includes(u)) u.task = { k: 'wait', x: o.x, z: o.z, until: S.t + 150, flag: 'turned' };
      } else {
        // The attack keeps the General's timetable: while his preparation runs (the guns at work,
        // the battalions staging), they stand at the start line; then they go in. S.prep[side] is
        // the preparation still to run, set by the General who asks (0: go now).
        const prep = (S.prep && S.prep[side]) || 0;
        for (const u of att) u.task = prep > 0 ? { k: 'wait', x: o.x, z: o.z, until: S.t + prep } : { k: 'go', x: o.x, z: o.z, attack: true };
      }
      if (plan.reserve && res) go(res, o.x, o.z);
      guns(o.x, o.z);
      return;
    }
    if (plan.kind === 'feint') {
      // Two battalions and the guns make a show at f, standing just out of musket range: a
      // demonstration threatens without committing, so the enemy must answer it but cannot
      // destroy it. After a minute the rest strike at o.
      const f = S.objs[plan.f];
      const show = byDist(f.x, f.z).slice(0, 2);
      for (const u of show) u.task = { k: 'pin', x: f.x, z: f.z, r: 55 };
      // The strike is the weight a direct assault with the same mass would have, no more: the
      // feint's only advantage is deception.
      const facing = free.filter((u) => !show.includes(u) && Plans.nearestObj(S, u.x, u.z) === plan.o);
      const strike = byDist(o.x, o.z).filter((u) => !show.includes(u)).slice(0, Math.max(2, facing.length) + 2);
      for (const u of strike) u.task = { k: 'wait', x: o.x, z: o.z, until: S.t + 60 };
      guns(f.x, f.z);
      return;
    }
    if (plan.kind === 'counter' || plan.kind === 'reinforce') {
      // Everything free goes to the place (a reinforcement) or the reserve and the nearest
      // battalion strike at whoever comes on to it (a counter-attack).
      if (plan.kind === 'reinforce') for (const u of free) u.task = { k: 'go', x: o.x, z: o.z, attack: false };
      else {
        const c = byDist(o.x, o.z).slice(0, 1).concat(res ? [res] : []);
        for (const u of c) u.task = { k: 'wait', x: o.x, z: o.z, until: S.t + 30 };
      }
    }
  },
  // Whether the General would go in (ai.js operation, usable): our attack group's weight against
  // the enemy on the place and, at 0.6, his troops free to come to it (not pinned by our foot,
  // not holding a place of his own). Short of 1.1 to 1 the attack is put off, and the forecast
  // must not count on it.
  feasible(S, side, oi, att) {
    const o = S.objs[oi], wt = (u) => u.n * (0.3 + 0.7 * Math.max(0, u.mor) / Math.max(1, u.maxMor0)) * (u.cat === 'art' ? 2 : u.cat === 'cav' ? 1.3 : 1);
    const ours = att.reduce((a, u) => a + wt(u), 0);
    let theirs = 0;
    for (const e of S.units) {
      if (e.side === side || e.rout || e.cat === 'cav') continue;
      const d2 = dist2(e.x, e.z, o.x, o.z);
      if (d2 < 55 * 55) { theirs += wt(e); continue; }
      if (d2 > 160 * 160) continue;
      const pinned = S.units.some((u) => u.side === side && u.cat === 'inf' && !u.rout && dist2(u.x, u.z, e.x, e.z) < 50 * 50);
      const holding = S.objs.some((q, j) => j !== oi && dist2(q.x, q.z, e.x, e.z) < 50 * 50);
      if (!pinned && !holding) theirs += wt(e) * 0.6;
    }
    return ours >= theirs * 1.1;
  },
  // The follow-ups open to us halfway through a forecast.
  follow(S, side, plan, f) {
    if (f === 'carry') return;
    const my = S.units.filter((u) => u.side === side && !u.rout);
    if (f === 'break') for (const u of my) if (u.task && u.task.attack) u.task = { k: 'hold' };
    if (f === 'reserve' && plan.o !== undefined) {
      const o = S.objs[plan.o], res = my.find((u) => u.guard);
      if (res) res.task = { k: 'go', x: o.x, z: o.z, attack: true };
    }
  },
  key(p) { return p ? [p.kind, p.o, p.f, p.flank, p.mass, p.reserve ? 'R' : ''].filter((v) => v !== undefined && v !== '').join(':') : 'none'; },
};

// What we believe of the opponent: how he answers a threat to one of his places, and whether he
// takes the bait of a feint. Counts of distinct episodes on a prior, relaxing toward the prior
// without fresh evidence, so that one episode does not label him for the rest of the battle.
class Opponent {
  constructor() {
    this.prior = { hold: 1.4, reinforce: 1.4, counter: 0.6, assault: 0.6 }; this.c = { ...this.prior };
    this.bait0 = [1, 1]; this.bait = [1, 1];
  }
  observe(kind) {
    for (const k in this.c) this.c[k] = this.prior[k] + (this.c[k] - this.prior[k]) * 0.9;
    this.c[kind] = (this.c[kind] || 0) + 1;
  }
  observeBait(taken) {
    for (const i of [0, 1]) this.bait[i] = this.bait0[i] + (this.bait[i] - this.bait0[i]) * 0.9;
    this.bait[taken ? 0 : 1] += 1;
  }
  weight(kind) { const tot = Object.values(this.c).reduce((a, v) => a + v, 0); return (this.c[kind] || 0) / tot; }
  baitP() { return this.bait[0] / (this.bait[0] + this.bait[1]); }
}

// The search: each plan of ours against each likely reply over the horizon, with our follow-up
// chosen at the halfway point. A plan's score blends its expected value (replies weighted by the
// opponent model) and its worst case; a cautious general leans on the worst case.
const Commander = {
  // Long enough for the slowest course on offer, a march round a flank, to play out: a short
  // horizon would always prefer the quick blow.
  horizon: 240,
  // What the forecast expects at a moment: our men and his, units broken, the places, and for a
  // plan against a place, who holds it.
  mark(S, side, plan) {
    const men = [0, 0], broken = [0, 0];
    for (const u of S.units) { if (u.rout) broken[u.side]++; else men[u.side] += u.n; }
    const o = plan && plan.o !== undefined ? S.objs[plan.o] : null;
    return { t: S.t, men, broken, owners: S.objs.map((q) => q.owner), owner: o ? o.owner : null, turnedT: S.flags && S.flags.turnedT };
  },
  // One reply to one plan played out over the horizon, with our follow-up chosen at the halfway
  // point (follow-ups that would change nothing are skipped). The value, and the course expected
  // under the follow-up chosen.
  playout(S0, side, plan, r, calib) {
    const S = Forecast.clone(S0);
    S.flags = {};
    Plans.assign(S, side, plan);
    Plans.assign(S, 1 - side, r);
    Forecast.run(S, Commander.horizon / 2, calib);
    const mid = Commander.mark(S, side, plan);
    const attacking = S.units.some((u) => u.side === side && !u.rout && u.task && u.task.attack);
    const reserve = plan.o !== undefined && S.units.some((u) => u.side === side && u.guard && !u.rout && !(u.task && u.task.attack));
    let v = -1e9, end = null, fol = 'carry';
    for (const f of ['carry', 'break', 'reserve']) {
      if ((f === 'break' && !attacking) || (f === 'reserve' && !reserve)) continue;
      const S2 = Forecast.clone(S);
      Plans.follow(S2, side, plan, f);
      Forecast.run(S2, Commander.horizon / 2, calib);
      const w = Forecast.value(S2, side);
      if (w > v) { v = w; end = Commander.mark(S2, side, plan); fol = f; }
    }
    return { v, mid, end, fol };
  },
  // A plan's score from its replies: expected value under the opponent model blended with the
  // worst case, a cautious general leaning on the worst case. Carries the course expected under
  // the likeliest reply.
  score(plan, rows, caution) {
    const tw = rows.reduce((a, [r]) => a + r.w, 0) || 1;
    const E = rows.reduce((a, [r, o]) => a + o.v * r.w, 0) / tw, worst = Math.min(...rows.map(([, o]) => o.v));
    const likely = rows.reduce((a, x) => (x[0].w > a[0].w ? x : a));
    return { plan, score: (1 - caution) * E + caution * worst, E, worst, replies: rows.map(([r, o]) => [r.kind + (r.bait ? '(bait)' : ''), Math.round(o.v)]), expect: { reply: likely[0].kind, mid: likely[1].mid, end: likely[1].end } };
  },
  evaluate(S0, side, plan, opp, calib, caution) {
    const rows = Plans.replies(S0, 1 - side, plan, opp).map((r) => [r, Commander.playout(S0, side, plan, r, calib)]);
    return Commander.score(plan, rows, caution);
  },
  // The staff's work as a job done a few playouts at a time (work), so that a General can spread
  // a consultation over many turns; result ranks the plans once it is done. It goes in two
  // passes: every plan against his holding fast, then the best few (and the plan in hand, keep)
  // against all his replies. A plan that does badly even when he does nothing is not worth
  // weighing against everything he might do.
  job(S, side, opp, calib, caution, keep = null, best = 5) {
    const plans = Plans.candidates(S, side), reps = new Map();
    for (const p of plans) reps.set(p, Plans.replies(S, 1 - side, p, opp));
    const tasks = plans.map((p) => [p, reps.get(p)[0]]);
    return { S, side, calib, caution, plans, reps, tasks, i: 0, pass: 1, keep, best, rows: new Map() };
  },
  work(J, n = 1) {
    while (n-- > 0) {
      if (J.i >= J.tasks.length) {
        if (J.pass === 2) break;
        // The second pass: the plans worth weighing.
        J.pass = 2; J.i = 0;
        const v = (p) => J.rows.get(p)[0][1].v;
        const top = J.plans.slice().sort((a, b) => v(b) - v(a)).slice(0, J.best);
        const kp = J.keep && J.plans.find((p) => Plans.key(p) === J.keep);
        if (kp && !top.includes(kp)) top.push(kp);
        J.plans = top;
        J.tasks = [];
        for (const p of top) for (const r of J.reps.get(p).slice(1)) J.tasks.push([p, r]);
        n++;
        continue;
      }
      const [p, r] = J.tasks[J.i++];
      if (!J.rows.has(p)) J.rows.set(p, []);
      J.rows.get(p).push([r, Commander.playout(J.S, J.side, p, r, J.calib)]);
    }
    return J.pass === 2 && J.i >= J.tasks.length;
  },
  result(J) { return J.plans.map((p) => Commander.score(p, J.rows.get(p), J.caution)).sort((a, b) => b.score - a.score); },
  // Keeps the current plan unless the best new one beats it by the switching cost: every change of
  // plan costs marching, re-forming and lost preparation, so small gains are not worth it.
  adopt(current, ranked, cost = 25) {
    if (!ranked.length) return current;
    if (!current) return ranked[0];
    const now = ranked.find((r) => Plans.key(r.plan) === Plans.key(current.plan));
    if (now && ranked[0].score < now.score + cost) return now;
    return ranked[0];
  },
  // A bounded correction of one of the forecast's own estimates from an error: new = old +
  // rate * (observed ratio - 1), held within limits so one bad episode cannot wreck it.
  calibrate(calib, key, predicted, observed, rate = 0.3) {
    if (key === 'march') calib.march = clamp(calib.march * (1 + rate * (predicted / Math.max(1, observed) - 1)), 0.7, 1.3);
    if (key === 'assault') calib.assault = clamp(calib.assault + rate * 0.2 * (observed - predicted), -0.2, 0.2);
    // Our losses (loss) or his (kill) against the forecast's, as a multiplier on the fire each
    // side takes, moved a little way (in ratio) toward what was seen, and bounded.
    if (key === 'loss' || key === 'kill') calib[key] = clamp((calib[key] || 1) * Math.pow(clamp(observed / Math.max(0.01, predicted), 0.4, 2.5), rate), 0.4, 2.5);
    return calib;
  },
  // Ranks the plans open to `side`; the first is the choice.
  choose(S, side, opp, calib, caution, best = 99) {
    const J = Commander.job(S, side, opp, calib, caution, null, best);
    Commander.work(J, 1e9);
    return Commander.result(J);
  },
};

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
    const lx = Math.cos(dir), lz = -Math.sin(dir), l = this.live;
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
  constructor(sim, side) {
    this.sim = sim; this.side = side; this.t = 0;
    this.front = side === 0 ? 1 : -1;
    // Temper: near 0 a cautious general, near 1 a bold one.
    this.bold = 0.15 + 0.7 * sim.rand();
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
    this.caution = 0.5 - 0.4 * this.bold;
    this.cplan = null; this.job = null; this.consultT = 0; this.episode = null; this.plans = [];
    // Attacks that failed at each place (put off, beaten off, stalled, or not taken when the plan
    // said it would be), fading over some minutes.
    this.fails = new Map();
  }
  update(dt) {
    this.t -= dt;
    // The staff works between orders: one forecast every eight steps of the battle (about a
    // quarter of a second), so a consultation costs a few ms in a frame now and then rather than a
    // stall every turn. Counted in steps, so a battle replays the same.
    this.stepN = (this.stepN || 0) + 1;
    if (this.job && this.stepN % 8 === 0) Commander.work(this.job, 1);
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
  // Fighting weight of a unit: men, scaled by nerve. A battery counts for its guns, not its crews.
  weight(u) {
    if (u.routing || u.gone) return 0;
    return u.alive * (0.3 + (0.7 * u.morale) / u.T.morale) * (u.cat === 'cav' ? 1.3 : u.cat === 'art' ? 2 : 1);
  }
  q(o) { return this.obj.find((x) => x.o === o); }
  // The battalion kept back as the army's reserve, while it is still uncommitted.
  reserveUnit() {
    if (this.resU === undefined) this.resU = this.mine.find((u) => this.formed(u) && (u.type === 'guard' || /Guard/.test(u.kind))) || null;
    const r = this.resU;
    return r && !r.gone && !r.routing && !r.ai.committed ? r : null;
  }
  isReserve(u) { return u === this.resU && !u.ai.committed; }
  // Where the fighting that matters is: the main effort, or else the objective of ours most threatened.
  focusPoint() {
    const op = this.op;
    if (op && op.feint && op.phase === 'prepare' && this.sim.time < op.feintT) return op.feint;
    if (op && op.phase !== 'repulsed') return op.o;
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
    if (line.length) { this.minX = Math.min(...line.map((u) => u.x)); this.maxX = Math.max(...line.map((u) => u.x)); }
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
    for (const e of this.foes) {
      if (e.routing || e.gone) continue;
      let range, f;
      if (e.cat === 'art') { if (e.form !== 'deployed') continue; range = e.T.range; f = e.guns.length * (e.T.power || 1) * 2; }
      else if (e.cat === 'inf') { range = e.T.range; f = e.alive * (e.T.acc || 0.12) * (e.form === 'skirmish' ? 0.6 : 1) * 0.35; }
      else { if (e.winded > 0) continue; range = 55; f = this.weight(e) * 0.05; }
      const i0 = clamp(((e.x - range) / RC) | 0, 0, cw - 1), i1 = clamp(((e.x + range) / RC) | 0, 0, cw - 1);
      const j0 = clamp(((e.z - range) / RC) | 0, 0, ch - 1), j1 = clamp(((e.z + range) / RC) | 0, 0, ch - 1);
      const key = R.cell(e.x, e.z) * 4 + (e.garrison ? 1 : 0);
      let vis = cache.get(e.id);
      if (!vis || vis.key !== key) { vis = { key, v: new Int8Array(cw * ch) }; cache.set(e.id, vis); }
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = i * RC + RC / 2, z = j * RC + RC / 2, dd = Math.hypot(x - e.x, z - e.z);
        if (dd > range) continue;
        const id = j * cw + i;
        if (e.cat !== 'cav' && dd > 8) {
          if (!vis.v[id]) vis.v[id] = sim.los(e, { x, z }) ? 1 : -1;
          if (vis.v[id] < 0) continue;
        }
        // Musketry falls away fast with range. A battery fires at its own rate wherever its
        // target stands in range, so against guns only time in their view, dead ground and
        // canister range count, not passing a little further off.
        let v = f * (1 - (e.cat === 'art' ? 0.2 : 0.6) * (dd / range));
        if (e.cat === 'inf' && e.form !== 'square' && Math.abs(angDiff(e.dir, Math.atan2(x - e.x, z - e.z))) > 1.2) v *= 0.35;
        if (e.cat === 'art' && e.T.canister && dd < e.T.canister) v *= 2.5;
        if (map.g[map.idx(x, z)] === G.WOOD) v *= 0.6;
        d[j * cw + i] += v;
      }
    }
    // Our own guns' ground: a march goes round a battery in action, not through it, and nobody
    // is posted among the guns.
    const own = new Set();
    for (const b of this.mine) {
      if (b.cat !== 'art' || b.form !== 'deployed' || b.routing || b.gone) continue;
      const c = Math.cos(b.dir), s = Math.sin(b.dir), hw = b.halfW + 3;
      for (let a = -hw; a <= hw; a += 2) for (let k = -9; k <= 6; k += 2) {
        const x = b.x + a * c + k * s, z = b.z - a * s + k * c;
        if (x >= 0 && z >= 0 && x < map.W && z < map.H) own.add(R.cell(x, z));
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
    if (this.danger && d > 8 && (!(u.form === 'line' && u.cat === 'inf' && d < 30) || this.gunsOnWay(u, tx, tz))) {
      // Guns and horse go through the intervals of the line, not through the battalions: for
      // their road, the ground our formed foot stands on (and is marching to) is marked costly.
      const un = u.cat === 'inf' ? null : this.stampFoot(u);
      const r = sim.router.route(u.cat, u.x, u.z, tx, tz, this.danger, care);
      if (un) for (const id of un) this.danger[id] -= 10;
      if (r && r.length) { pts = r; pts[pts.length - 1] = [tx, tz]; }
    }
    if (!pts) pts = [[tx, tz]];
    // Horse on a long, winding way rides in column and forms line again when it gets there: a
    // line of horse that wheels at every bend gets nowhere.
    if (u.cat === 'cav' && u.form === 'line' && pts.length > 2 && d > 40) sim.orderForm(u, 'column');
    sim.orderMove(u, pts, opt);
    u.ai.route = pts;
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
    let prep = guns ? 25 + 35 * (1 - this.bold) : 10;
    if (sim.time < this.opening) prep = Math.max(prep, this.opening - sim.time);
    this.op = { o, phase: 'prepare', t0: sim.time, prepT: prep, t1: 0, t2: 0, w0: 0, e0: 1 };
    const cp = this.commanding(), objs = sim.map.objectives;
    if (cp && objs[cp.o] === o) {
      this.op.plan = cp;
      // Concentration as the plan asks, on top of what earlier put-offs have added.
      if (cp.mass) this.mass = { o, n: Math.max(cp.mass, this.mass && this.mass.o === o ? this.mass.n : 0) };
      // The reserve goes with the attack from the start.
      if (cp.reserve) {
        const r = this.reserveUnit();
        if (r) { r.ai.committed = true; r.ai.role = 'assault'; r.goal = o; this.op.reserveCalled = true; this.say(`${r.name} to go in with the attack on ${o.name}`); }
      }
      // A feint: the guns and the first show are at the other place, to draw his eyes and his
      // reserves there, for most of the preparation.
      if (cp.kind === 'feint' && objs[cp.f]) { this.op.feint = objs[cp.f]; this.op.feintT = sim.time + prep * 0.75; }
    }
    for (const u of this.mine) if (u.cat === 'art') u.ai.resite = true;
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
    let best = null, bv = 1e9;
    for (const e of this.foes) {
      if (e.routing || e.cat === 'cav' || dist2(e.x, e.z, o.x, o.z) > 60 * 60) continue;
      const v = e.morale + (e.form === 'skirmish' ? 40 : 0) + Math.hypot(e.x - o.x, e.z - o.z) * 0.3;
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
      return changed;
    }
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
    const q = this.q(op.o), def = this.defenders(op.o), grp = this.group(), now = sim.time;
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
      }
      const B = this.brigadeFor(op, 'turn');
      // Tempo: waiting has a price (the defender reinforces and recovers, the day runs out), so
      // the odds demanded ease from 1.4 to 1.1 over the minute after the preparation, and the
      // attack is put off only if even then it would go in outnumbered.
      // Under the commander's plan the forecast has weighed the attack, but the General still wants
      // superiority at the point (1.25 to 1, easing to 1.1): attacks at about even odds on open
      // ground were costly failures the forecast did not foresee (MODELS.md, iteration 10). A
      // put-off sends the commander back to his plans, and is remembered.
      const urgency = clamp((age - op.prepT) / 60, 0, 1), need = op.plan ? 1.25 - 0.15 * urgency : 1.4 - 0.3 * urgency;
      mark('staged', ready >= 0.7, op.prepT + 30, 'dropped');
      mark('guns', !def.n || def.morale <= op.def0 - 8 || shaken, op.prepT + 10, 'dropped');
      mark('turn', !B || B.state === 'ready' || B.state === 'withdraw', B ? B.deadline - op.t0 : 0, 'dropped');
      mark('odds', U.ours >= U.theirs * need || shaken, op.prepT + 60, U.ours >= U.theirs ? 'met' : 'failed');
      // Short of the odds, the reserve is brought up once, and then the attack is put off.
      if (R.odds === 'pending' && age > op.prepT + 30 && !op.reserveCalled) {
        const r = this.reserveUnit();
        if (r) {
          op.reserveCalled = true;
          r.ai.committed = true; r.ai.role = 'assault'; r.goal = op.o;
          this.say(`${r.name} brought up for the attack on ${op.o.name}`);
          this.note(op, 'odds', `reserve brought up, usable ${U.ours.toFixed(0)} against ${U.theirs.toFixed(0)}`);
          return true;
        }
      }
      if (R.odds === 'failed') {
        this.cost.set(op.o, (this.cost.get(op.o) || 0) + 25);
        this.failed(op.o);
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
      const stagedOk = ready >= 0.7 || R.staged === 'dropped';
      const settled = stagedOk && R.guns !== 'pending' && turnOk && R.odds === 'met' && U.ours >= U.theirs * need;
      const early = shaken && U.ours >= U.theirs * 0.8 && ready >= 0.5 && !(B && B.state === 'assemble' && now < B.deadline);
      // A preparation that has run on long past its time without the attack going in is stalled.
      if (!settled && !early && age > op.prepT + 100 && !(B && B.state === 'assemble')) {
        this.cost.set(op.o, (this.cost.get(op.o) || 0) + 20);
        this.failed(op.o);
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
      if (settled || early || (q.theirs < q.ours * 0.45 && ready >= 0.5)) {
        op.phase = 'assault'; op.t1 = now; op.w0 = grp.w; op.e0 = Math.max(q.theirs, 1);
        this.say(op.e0 < 25 ? `advances on ${op.o.name}` : `columns forward against ${op.o.name}`);
        this.note(op, 'assault', `${settled ? 'requirements met' : early ? 'defence shaken' : 'place nearly empty'}: usable ${U.ours.toFixed(0)} against ${U.theirs.toFixed(0)}, arrival spread ${Math.round(U.spread)} s`);
        if (B && B.state === 'ready') B.stage('attack', 'the turning column goes in on the flank');
        return true;
      }
    } else if (op.phase === 'assault') {
      const t = now - op.t1;
      // A place with next to nobody in it is simply occupied: there is no defence to break.
      if (op.e0 >= 25 && t > 8 && (q.theirs < op.e0 * 0.35 || (def.routing && q.theirs < q.ours * 0.6))) {
        op.phase = 'exploit'; op.t2 = now;
        this.say(`the enemy at ${op.o.name} is giving way`);
        return true;
      }
      if (t > 15 && (grp.w < op.w0 * 0.55 || grp.morale < 40) && q.theirs > op.e0 * 0.6) {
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
    const crisis = this.obj.filter((q) => q.o.owner === this.side && q.theirs > 25 && (q.theirs > q.ours * 1.1 + 10 || (q.o === ctr && q.theirs > q.ours * 0.6)))
      .sort((a, b) => (b.theirs - b.ours) - (a.theirs - a.ours))[0];
    if (crisis) { goal = crisis.o; role = 'hold'; text = `${r.name} sent to hold ${goal.name}`; }
    else if (op && op.phase === 'exploit') { goal = op.o; text = `${r.name} go in at ${op.o.name}`; }
    else if (op && op.phase === 'assault') {
      const t = sim.time - op.t1;
      if ((t > 50 - 25 * this.bold && this.defenders(op.o).morale < 55) || t > 120) { goal = op.o; text = `${r.name} thrown in at ${op.o.name}`; }
    }
    if (!goal && op && sim.limit - sim.time < 200 && this.held <= this.lost) { goal = op.o; text = `${r.name} thrown in at ${op.o.name}`; }
    if (!goal) return false;
    r.ai.committed = true; r.ai.role = role; r.goal = goal;
    this.say(text);
    return true;
  }
  // Gives every formed battalion a role and an objective, and each cavalry regiment its job.
  plan() {
    const sim = this.sim, op = this.op, defensive = this.posture === 'defensive';
    const res = this.reserveUnit();
    const pool = this.mine.filter((u) => this.formed(u) && u.T.form !== 'skirmish' && !u.ai.rest && u !== res && !u.ai.brig);
    const free = new Set(pool);
    const give = (u, role, goal, post) => {
      if (role === 'flank' && u.ai.role !== 'flank') this.say(`${u.name} wheel to meet ${post.e.name} on the flank`);
      if (role === 'escort' && u.ai.role !== 'escort') this.say(`${u.name} sent to guard the guns`);
      u.ai.role = role; u.goal = goal; u.ai.post = post || null; free.delete(u);
    };
    // The nearest free battalion to a point, favouring one already doing the job.
    const nearest = (x, z, role, goal) => {
      let best = null, bv = 1e9;
      for (const u of free) {
        const v = Math.hypot(u.x - x, u.z - z) - (u.ai.role === role && u.goal === goal ? 25 : 0);
        if (v < bv) { bv = v; best = u; }
      }
      return best;
    };
    const owned = this.obj.filter((q) => q.o.owner === this.side).sort((a, b) => b.threat - a.threat);
    const need = (q) => q.threat * (defensive ? 1.1 : 0.85);
    // Battalions kept for the attack whatever else is wanted.
    const keep = defensive || !op ? 0 : Math.min(2, pool.length);
    // Our objectives first, each held by enough to meet the threat to it, and by one battalion
    // at least unless a garrison is already there.
    const holdW = new Map();
    for (const q of owned) {
      let w = 0;
      for (const u of this.mine) if (u.garrison && dist2(u.x, u.z, q.o.x, q.o.z) < 55 * 55) w += this.weight(u);
      while (free.size > keep && (w === 0 || w < need(q))) {
        const u = nearest(q.o.x, q.o.z, 'hold', q.o);
        give(u, 'hold', q.o);
        w += this.weight(u);
      }
      holdW.set(q.o, w);
    }
    // A battalion turned to face anyone working round the end of the line.
    const ft = this.flankThreat;
    if (ft && free.size > (defensive ? 0 : 1)) {
      const e = ft.e;
      let f = null, fd = 1e12;
      for (const u of free) { const d = dist2(u.x, u.z, e.x, e.z) + (u === this.resU ? 3600 : 0); if (d < fd) { fd = d; f = u; } }
      fd = dist2(f.x, f.z, e.x, e.z);
      const d = Math.sqrt(fd) || 1, k = Math.min(16, d * 0.4);
      const p = sim.openNear(f.x + ((e.x - f.x) / d) * k, f.z + ((e.z - f.z) / d) * k) || [f.x, f.z];
      give(f, 'flank', f.goal, { x: p[0], z: p[1], dir: Math.atan2(e.x - p[0], e.z - p[1]), e });
    }
    // A reserve once thrown in stays with the attack it was sent to.
    if (op && !defensive) for (const u of [...free]) if (u.ai.committed && u.goal === op.o) give(u, 'assault', op.o);
    // The assault group, big enough to outnumber the defence by half again.
    if (op && !defensive) {
      const q = this.q(op.o), want = Math.max(q.theirs * 1.5, q.threat * 1.2, 1);
      let w = 0, n = 0;
      while (free.size && (n < 2 || w < want)) {
        const u = nearest(op.o.x, op.o.z, 'assault', op.o);
        give(u, 'assault', op.o);
        w += this.weight(u); n++;
      }
    }
    // Escorts: a battery with no infantry of ours beside it, while enemy horse is about, gets the
    // nearest free battalion to stand by it.
    const ehorse = this.foes.filter((e) => e.cat === 'cav' && !e.routing);
    if (ehorse.length) {
      for (const b of this.mine) {
        if (b.cat !== 'art' || b.routing || !free.size) continue;
        if (this.mine.some((o) => this.formed(o) && dist2(o.x, o.z, b.x, b.z) < 30 * 30)) continue;
        const c = ehorse.reduce((a, e) => (dist2(e.x, e.z, b.x, b.z) < dist2(a.x, a.z, b.x, b.z) ? e : a));
        if (dist2(c.x, c.z, b.x, b.z) > 130 * 130) continue;
        const u = nearest(b.x, b.z, 'escort', null);
        if (!u || dist2(u.x, u.z, b.x, b.z) > 80 * 80) continue;
        const l = Math.hypot(c.x - b.x, c.z - b.z) || 1;
        const px = b.x + ((c.x - b.x) / l) * 10, pz = b.z + ((c.z - b.z) / l) * 10;
        give(u, 'escort', u.goal, { x: px, z: pz, dir: Math.atan2(c.x - px, c.z - pz), e: c });
      }
    }
    // The rest: to an objective of ours that is short of men, else to pin the enemy at his other
    // objectives, else into the attack, else wherever we hold.
    const others = this.obj.filter((q) => q.o.owner !== this.side && (!op || q.o !== op.o));
    const pins = new Map();
    for (const u of [...free]) {
      let role = 'hold', goal = null;
      const short = owned.find((q) => (holdW.get(q.o) || 0) < need(q));
      if (short) goal = short.o;
      else if (!defensive && (others.length || op)) {
        // The nearest useful work: pinning the enemy at another of his places, or joining the
        // main effort, which is worth a longer walk because weight there decides the day. A
        // battalion keeps the work it has unless another is much nearer.
        let bv = 1e9;
        for (const q of others) {
          const v = Math.hypot(q.o.x - u.x, q.o.z - u.z) + (pins.get(q.o) || 0) * 45 - (u.goal === q.o && u.ai.role === 'pin' ? 40 : 0);
          if (v < bv) { bv = v; role = 'pin'; goal = q.o; }
        }
        if (op) {
          const v = Math.hypot(op.o.x - u.x, op.o.z - u.z) - 30 - (u.goal === op.o && u.ai.role === 'assault' ? 40 : 0);
          if (v < bv) { bv = v; role = 'assault'; goal = op.o; }
        }
        if (role === 'pin') pins.set(goal, (pins.get(goal) || 0) + 1);
      } else if (owned.length) {
        let bv = 1e9;
        for (const q of owned) {
          const v = (holdW.get(q.o) || 0) - q.threat + Math.hypot(q.o.x - u.x, q.o.z - u.z) * 0.2;
          if (v < bv) { bv = v; goal = q.o; }
        }
      }
      if (role === 'hold' && goal) holdW.set(goal, (holdW.get(goal) || 0) + this.weight(u));
      give(u, role, goal, goal ? null : { x: u.x, z: u.z, dir: u.dir });
    }
    // Cavalry: the regiment nearest the fighting that matters strikes beside it, the other
    // watches the enemy horse.
    const fo = this.focusPoint();
    const cav = this.mine.filter((u) => u.cat === 'cav' && !u.routing);
    const ecav = this.foes.some((e) => e.cat === 'cav' && !e.routing);
    if (fo) cav.sort((a, b) => (dist2(a.x, a.z, fo.x, fo.z) - (a.ai.role === 'strike' ? 900 : 0)) - (dist2(b.x, b.z, fo.x, fo.z) - (b.ai.role === 'strike' ? 900 : 0)));
    cav.forEach((u, i) => { u.ai.role = i > 0 && ecav ? 'counter' : 'strike'; });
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
    return (guns ? 25 + 35 * (1 - this.bold) : 10) + 15;
  }
  // An attack on o has failed: remembered for some minutes (see think).
  failed(o) { if (o) this.fails.set(o, (this.fails.get(o) || 0) + 1); }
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
      const caution = clamp(this.caution + (held > lost ? 0.25 + 0.25 * late : 0), 0, 0.9);
      this.job = Commander.job(S, this.side, this.opp, this.calib, caution, this.cplan ? Plans.key(this.cplan.plan) : null);
      this.job.t0 = sim.time;
    }
    if (!Commander.work(this.job, 0)) return;
    const ranked = Commander.result(this.job), was = this.cplan;
    // Recent failures: an attack at a place that was put off, beaten off or stalled lately is
    // marked down by what that cost (this.cost, fading a little each turn), as the General marks
    // it down when he picks a target himself. The forecast alone would send him straight back.
    const O = sim.map.objectives;
    // Failed attacks are remembered longer: a place where attacks have failed is not tried again
    // without new means, each failure marking it down by 40 (fading by half in some four minutes).
    for (const [o, n] of this.fails) this.fails.set(o, n * Math.pow(0.5, (sim.time - (this.failT || sim.time)) / 240));
    this.failT = sim.time;
    for (const r of ranked) if (['assault', 'turn', 'feint'].includes(r.plan.kind)) r.score -= (this.cost.get(O[r.plan.o]) || 0) + 40 * (this.fails.get(O[r.plan.o]) || 0);
    ranked.sort((a, b) => b.score - a.score);
    // The next consultation in 45 s (at once if the plan goes off course): a commander who
    // reviews his plan every half minute changes it too often.
    this.job = null; this.consultT = sim.time + 45;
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
    // Off course, a change is cheaper: the plan in hand has already failed its own forecast.
    let pick = Commander.adopt(was, ranked, was && was.off ? 8 : 25 + 0.1 * Math.abs(was ? was.score : 0));
    if (!pick) return;
    let same = was && Plans.key(pick.plan) === Plans.key(was.plan);
    if (was && !same && !was.off) {
      // Commitment: an attack going in is not called off for a better idea, only when it goes
      // wrong. And no change on one reading: the forecast is chaotic near the breaking points of
      // units, so a challenger must come out on top at two consultations running.
      const key = Plans.key(pick.plan), confirmed = this.challenger === key;
      this.challenger = key;
      if (going || !confirmed) {
        const now = ranked.find((r) => Plans.key(r.plan) === Plans.key(was.plan));
        if (now) was.score = now.score;
        this.note(null, 'plan', `kept ${Plans.key(was.plan)} (${going ? 'attack going in' : 'challenger ' + key + ' not yet confirmed'})`);
        return;
      }
    }
    this.challenger = null;
    // Kept: its expectations stand until its horizon has passed, then are renewed.
    if (same && sim.time - was.t0 < Commander.horizon) { was.score = pick.score; return; }
    this.cplan = { plan: pick.plan, score: pick.score, expect: pick.expect, t0: sim.time, men0: this.menNow(), seen: {} };
    this.applyPlanChange();
    this.note(null, 'plan', `${Plans.key(pick.plan)} score ${Math.round(pick.score)} (E ${Math.round(pick.E)}, worst ${Math.round(pick.worst)}) against ${pick.expect.reply}; next ${ranked.slice(1, 3).map((r) => Plans.key(r.plan) + ' ' + Math.round(r.score)).join(', ')}`);
    if (!same) { this.say(this.describe(pick.plan)); this.beginEpisode(pick.plan); }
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
    if (cp.mass > (this.mass && this.mass.o === o ? this.mass.n : 0)) this.mass = { o, n: cp.mass };
    if (cp.reserve && !op.reserveCalled) {
      const r = this.reserveUnit();
      if (r) { r.ai.committed = true; r.ai.role = 'assault'; r.goal = o; op.reserveCalled = true; this.say(`${r.name} to go in with the attack on ${o.name}`); }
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
    return `resolves to storm ${n(p.o)}${p.reserve ? ' with the reserve' : p.mass ? ' in strength' : ''}`;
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
        if (e.owner === me && o.owner !== me) this.failed(o);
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
  infantry(u) {
    const sim = this.sim;
    const cav = this.nearest(u, (e) => e.cat === 'cav' && !e.routing);
    // Skirmishers with horse riding at them run in to the nearest formed battalion close by
    // rather than try to form a square of two dozen men, which horse rides down while it forms.
    if (cav && cav.d < 60 && u.T.form === 'skirmish' && u.form !== 'square' && !u.melee && !u.garrison) {
      let best = null, bd = 45 * 45;
      for (const o of this.mine) if (o !== u && this.formed(o) && o.T.form !== 'skirmish') { const d = dist2(o.x, o.z, u.x, u.z); if (d < bd) { bd = d; best = o; } }
      if (best) {
        const bx = best.x - Math.sin(best.dir) * 10, bz = best.z - Math.cos(best.dir) * 10;
        if (u.path ? Math.hypot(u.path[u.path.length - 1][0] - bx, u.path[u.path.length - 1][1] - bz) > 6 : this.worth(u, bx, bz)) sim.orderMove(u, [[bx, bz]], { run: true });
        return;
      }
    }
    if (cav && cav.d < 40 && !u.garrison && u.T.forms.includes('square') && u.form !== 'square' && !u.melee) {
      // Square against horse, but a square is a dense, slow target for musketry and guns: with
      // formed enemy foot close by it is formed only when the horse is actually riding at this
      // battalion. Otherwise the line stands and trusts its volley and its neighbours.
      const foot = this.nearest(u, (e) => e.cat === 'inf' && !e.routing && e.form !== 'skirmish');
      const atUs = cav.e.order === 'charge' && cav.e.tgt === u;
      if (atUs || ((cav.e.order === 'charge' || cav.d < 26) && !(foot && foot.d < 35))) { sim.orderHalt(u); sim.orderForm(u, 'square'); return; }
    }
    if (u.form === 'square') {
      if (!cav || cav.d > 56) sim.orderForm(u, u.T.form === 'skirmish' ? 'skirmish' : 'line');
      else return;
    }
    if (u.melee || u.garrison || u.order === 'garrison') return;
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
    const press = (role === 'assault' || role === 'turn') && op && u.goal === op.o && (op.phase === 'assault' || op.phase === 'exploit');
    if (slot) this.slotForm(u, near, slot, press);
    else if (near.d > 78 && !inCover) {
      if (u.form !== 'column') sim.orderForm(u, 'column');
    } else if ((near.d < 66 || inCover) && u.form === 'column' && u.morale < 80) {
      sim.orderForm(u, 'line');
    }
    const shakenAt = press ? 46 + 10 * this.bold : 42;
    const shaken = near.e.morale < shakenAt || (near.e.alive < u.alive * 0.5 && near.e.morale < u.morale - 15);
    // (While the army is still drawing up, a screen of skirmishers is not chased with the bayonet
    // out of the line. Forbidding it altogether was tried and cost battles: shaken skirmishers
    // close under a battalion's muskets are driven in at the point of the bayonet. MODELS.md.)
    if (u.morale > (press ? 50 : 56) && near.d < (press ? 30 : 26) && shaken && near.e.cat !== 'cav' && !near.e.garrison && u.order !== 'charge' && (press || near.e.form !== 'skirmish' || !this.deploying)) {
      sim.orderCharge(u, near.e);
      return;
    }
    // A column pressing an attack is meant for the bayonet: it goes in at close range if it is
    // the steadier of the two.
    if (press && u.form === 'column' && near.d < 24 && u.morale > 55 && u.morale > near.e.morale + 4 && near.e.cat === 'inf' && !near.e.garrison && u.order !== 'charge') {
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
    // Storm a held house only as part of an attack, with numbers and nerve to spare.
    const house = this.nearest(u, (e) => e.garrison && !e.routing);
    if (house && house.d < 40 && u.morale > 56 && u.alive > house.e.alive * 1.35 && u.order !== 'charge' && this.posture === 'offensive' && (press || sim.time > this.opening)) {
      sim.orderCharge(u, house.e);
      return;
    }
    if (u.order === 'charge') return;
    // Stand to receive: formed foot coming on at this battalion (charging it, or marching at it
    // and closing) within reach of its muskets is met at the halt, facing it, with fire. A
    // battalion on the march toward its place, or re-forming, is caught without a shot otherwise.
    // While the army is still deploying, an enemy coming on is met where the battalion stands,
    // further out: marching on to a place on the map while his columns run at it is pointless.
    if (!press && near.e.cat === 'inf' && near.e.form !== 'skirmish' && near.d < u.T.range * (this.deploying ? 2.5 : 1.4) && this.coming(near.e, u)) {
      if (u.path) sim.orderHalt(u);
      if (u.form === 'column' && u.formT <= 0 && near.d > u.T.range * 0.9) sim.orderForm(u, 'line');
      this.face(u, near.e);
      return;
    }
    if (this.garrison(u, near)) return;
    // A beaten assault falls back out of musket range to re-form.
    if ((role === 'assault' || role === 'turn') && op && op.phase === 'repulsed' && this.standoff(u, near, 1.6)) return;
    // A column pressing the attack does not stop to fire until it is close.
    if (near.d < u.T.range * 0.72 && !(press && u.form === 'column' && near.d > u.T.range * 0.4)) {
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
    let ally = null, bd = 60 * 60;
    for (const o of this.mine) {
      // A formed neighbour, that is: a line battalion does not leave its place to rescue a
      // skirmish screen, whose business is to run in.
      if (o === u || o.cat !== 'inf' || o.routing || o.gone || o.T.form === 'skirmish') continue;
      const hard = o.melee || this.foes.some((e) => e.order === 'charge' && e.tgt === o);
      const d = dist2(o.x, o.z, u.x, u.z);
      if (hard && d < bd) { bd = d; ally = o; }
    }
    if (!ally) { ai.support = null; return false; }
    let e = null, ed = 1e12;
    for (const f of this.foes) { if (f.routing) continue; const d = dist2(f.x, f.z, ally.x, ally.z); if (d < ed) { ed = d; e = f; } }
    if (!e) return false;
    if (u.path && ai.support === e) return true;
    // A point off the enemy's flank, on our side of him, at musket range.
    const ax = e.x - ally.x, az = e.z - ally.z, l = Math.hypot(ax, az) || 1;
    const px = -az / l, pz = ax / l, sg = (u.x - e.x) * px + (u.z - e.z) * pz >= 0 ? 1 : -1;
    const r = u.T.range * 0.6, x = e.x + px * sg * r - (ax / l) * 6, z = e.z + pz * sg * r - (az / l) * 6;
    if (sim.map.solid(x, z)) return false;
    // And not far from its own place in the line: the neighbour is helped from close by.
    if (ai.slot && Math.hypot(x - ai.slot.x, z - ai.slot.z) > 34) return false;
    ai.support = e;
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
    const worn = u.morale < 34 || (u.alive < u.n0 * 0.4 && u.morale < 55);
    if (!ai.rest && worn && !u.melee && near.d < u.T.range * 1.4) {
      ai.rest = true; this.planT = 0;
      this.say(`${u.name} fall back to re-form`);
    }
    if (!ai.rest) return false;
    if (u.morale > Math.min(60, u.maxMorale * 0.85) && !worn) { ai.rest = false; this.planT = 0; return false; }
    if (!u.path && near.d < u.T.range * 1.5) {
      const back = this.front * -1, d = u.T.range * 1.7 - near.d + 6;
      const x = u.x + ((u.x - near.e.x) / near.d) * d * 0.5, z = clamp(u.z + back * d, 8, sim.map.H - 8);
      this.march(u, x, z, { face: Math.atan2(near.e.x - x, near.e.z - z) }, 1.6);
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
  // The order of battle -----------------------------------------------------------
  // Gives every battalion of the line its place: first line or second, where it stands, which
  // way it faces and in what formation. The army keeps one line from flank to flank, and the
  // same battalions keep their places in it. What each does comes from the ground in front of
  // it: the battalions facing the main effort attack, those facing another enemy objective pin
  // it, those on our own ground hold it. Run at every look, so the places move as the attack
  // goes forward and the enemy shifts.
  frame() {
    const sim = this.sim, map = sim.map, op = this.op, doc = DOCTRINE[this.side];
    const ahead = this.front > 0 ? 0 : Math.PI, R = this.side === 0 ? 3 : 2, defensive = this.posture === 'defensive';
    const width = (u, form) => (form === 'column' ? Math.max(4, Math.round(Math.ceil(Math.max(6, u.alive - 3) / R) * 0.45)) : Math.ceil(Math.max(6, u.alive - 3) / R)) * 1.1;
    const objs = map.objectives;
    if (this.base === null && this.lineDepth !== null) this.base = this.lineDepth;
    // While deploying, no battalion's place lies more than a short march beyond where the army
    // stood at first.
    const lim = this.deploying && this.base !== null ? this.base + 42 : 1e9;
    const A = [];
    for (const u of this.mine) {
      if (!u.ai) continue;
      u.ai.slot = null;
      if (!this.formed(u) || u.T.form === 'skirmish' || u.ai.rest || this.isReserve(u) || u.post) continue;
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
    const member = (u) => !u.gone && !u.routing && u.ai && u.T.form !== 'skirmish' && !this.isReserve(u) && !u.ai.brig;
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
    const fresh = (u) => this.weight(u);
    while (L1.length < n1 && L2.length) { const b = L2.reduce((a, u) => (fresh(u) > fresh(a) ? u : a)); L2 = L2.filter((u) => u !== b); byX(L1, b); }
    while (L1.length > n1) { const w = L1.reduce((a, u) => (fresh(u) < fresh(a) ? u : a)); L1 = L1.filter((u) => u !== w); byX(L2, w); }
    if (L2.length && sim.time > (this.reliefT || 0)) {
      // The Guard is not spent relieving a tired line battalion.
      const w = L1.reduce((a, u) => (u.morale < a.morale ? u : a)), b = L2.filter((u) => inA.has(u) && u.type !== 'guard' && !/Guard/.test(u.kind)).reduce((a, u) => (!a || u.morale > a.morale ? u : a), null);
      if (b && w.morale < 45 && b.morale > w.morale + 22 && !w.melee) {
        L1 = L1.map((u) => (u === w ? b : u)); L2 = L2.filter((u) => u !== b); byX(L2, w);
        this.reliefT = sim.time + 40;
        this.say(`${b.name} move up to relieve ${w.name}`);
      }
    }
    this.line1 = L1; this.line2 = L2;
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
      const kind = o.owner === this.side ? 'hold' : !defensive && op && o === op.o ? 'assault' : defensive ? 'stand' : 'pin';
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
    const zoneOf = (x) => Z.get(objs.reduce((a, o) => (Math.abs(o.x - x) < Math.abs(a.x - x) ? o : a)));
    // The first line, spread from flank to flank across the objectives, at intervals no wider
    // than a battalion's front, closer toward the main effort.
    const ws = L1.map((u) => width(u, 'line')), sumW = ws.reduce((s, w) => s + w, 0), meanW = sumW / ws.length;
    const xl = Math.min(...objs.map((o) => o.x)) - 25, xr = Math.max(...objs.map((o) => o.x)) + 25;
    const gap = L1.length > 1 ? clamp((xr - xl - sumW) / (L1.length - 1), doc.gap, meanW) : 0;
    const tot = sumW + gap * (L1.length - 1);
    // Where the line is centred is settled once, when it is first drawn up, a little toward the
    // first main effort. A later main effort is weighted by the second line and the reserve, not
    // by sliding the whole first line sideways across the field.
    if (this.lineCx === undefined) this.lineCx = op && !defensive ? lerp((xl + xr) / 2, op.o.x, 0.35) : (xl + xr) / 2;
    const cx = clamp(this.lineCx, tot / 2 + 8, map.W - tot / 2 - 8);
    const P = [];
    let c = cx - tot / 2;
    for (const w of ws) { P.push(c + w / 2); c += w + gap; }
    const row = L1.map((u, i) => ({ u, x: P[i], w: ws[i], z: zoneOf(P[i]) }));
    // The battalion nearest the main effort attacks whichever objective it is nearest.
    if (op && !defensive && Z.get(op.o) && !row.some((r) => r.z.o === op.o)) row.reduce((a, r) => (Math.abs(r.x - op.o.x) < Math.abs(a.x - op.o.x) ? r : a)).z = Z.get(op.o);
    // Concentration: an attack on this place has been put off for want of strength, so the
    // quiet sectors are stripped. The battalions of the first line nearest the main effort that
    // are only pinning elsewhere, or holding ground nobody threatens, are drawn into it.
    if (op && !defensive && Z.get(op.o) && this.mass && this.mass.o === op.o) {
      // A battalion once drawn in stays with the attack: it is sent back to hold only when its own
      // ground comes under real threat, not each time a threat estimate crosses a line.
      const thr = (r) => (this.q(r.z.o) || {}).threat || 0;
      const quiet = (r, lim) => r.z.o !== op.o && (r.z.kind === 'pin' || r.z.kind === 'stand' || (r.z.kind === 'hold' && thr(r) < lim));
      if (!this.massU || this.massU.o !== op.o) this.massU = { o: op.o, set: new Set() };
      const drawn = this.massU.set;
      let k = 0;
      for (const r of row) {
        if (!drawn.has(r.u) || k >= this.mass.n) continue;
        if (r.z.o === op.o) continue;
        if (quiet(r, 25)) { r.z = Z.get(op.o); k++; } else drawn.delete(r.u);
      }
      for (const u of [...drawn]) if (!row.some((r) => r.u === u)) drawn.delete(u);
      for (; k < this.mass.n; k++) {
        const c = row.filter((r) => quiet(r, 10));
        if (!c.length) break;
        const r = c.reduce((a, r) => (Math.abs(r.x - op.o.x) < Math.abs(a.x - op.o.x) ? r : a));
        r.z = Z.get(op.o); drawn.add(r.u);
      }
    }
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
      if (k === 'assault' && doc.attack === 'column') form = doc.mixed && nAs >= 3 && ai > 0 && ai < nAs - 1 ? 'line' : 'column';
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
    if (L2.length) {
      // The last main effort is kept in mind for a while when there is none (between an attack put
      // off and the next), so the second line does not march away and back again.
      if (op && !defensive) this.lastFx = { x: op.o.x, t: sim.time };
      const fx = this.steady('l2fx', op && !defensive ? op.o.x : this.lastFx && sim.time - this.lastFx.t < 40 ? this.lastFx.x : (this.focusPoint() || { x: cx }).x, 20);
      const cand = [];
      for (let i = 0; i + 1 < row.length; i++) cand.push({ x: (row[i].x + row[i + 1].x) / 2, D: (Ds[i] + Ds[i + 1]) / 2, dir: (row[i].z.dir + row[i + 1].z.dir) / 2 });
      for (let k = 1; cand.length < L2.length; k++) {
        cand.push({ x: row[0].x - k * meanW, D: Ds[0], dir: row[0].z.dir });
        cand.push({ x: row[row.length - 1].x + k * meanW, D: Ds[row.length - 1], dir: row[row.length - 1].z.dir });
      }
      const pick = cand.sort((a, b) => Math.abs(a.x - fx) - Math.abs(b.x - fx)).slice(0, L2.length).sort((a, b) => a.x - b.x);
      L2.forEach((u, i) => {
        if (!inA.has(u)) return;
        const q = pick[i], zn = zoneOf(q.x);
        const zk = zn.kind === 'assault' || (op && !defensive && Math.abs(q.x - op.o.x) < 60) ? Z.get(op ? op.o : zn.o) || zn : zn;
        slots.push({ u, x: q.x, z: (q.D - doc.back) * this.front, dir: q.dir, form: doc.second, line: 2, w: width(u, 'column'), o: zk.o, kind: zk.kind, D: q.D - doc.back });
      });
    }
    // The reserve: a third line behind the main effort, or behind the place most threatened.
    const res = this.reserveUnit();
    if (res && res.ai) {
      let bx, bD;
      if (!defensive && op && this.mainD !== null) { bx = op.o.x; bD = this.mainD - doc.back - 22; }
      else {
        const q = this.hot ? this.q(this.hot) : this.obj.filter((q) => q.o.owner === this.side).sort((a, b) => b.threat - a.threat)[0];
        if (q) { bx = q.o.x; bD = this.depth(q.o.x, q.o.z) - doc.back - 18; }
        else { bx = cx; bD = this.lineDepth - doc.back - 18; }
      }
      slots.push({ u: res, x: bx, z: bD * this.front, dir: ahead, form: 'column', line: 3, w: width(res, 'column'), o: null, kind: 'reserve' });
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
    const epoch = this.posture + '|' + (op ? op.o.name + op.phase + op.t0 : '') + '|' + this.deploying + '|' + (this.mass ? this.mass.n : 0);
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
      u.pace = ahead > 6 ? clamp(1 - (ahead - 6) / 20, 0.45, 1) : 1;
    }
  }
  // The turning movement (MODELS.md, M8) ------------------------------------------
  // The fixing attack and the flank march: while the guns prepare the main effort, a brigade of
  // two battalions from the second line marches round an open flank of the enemy, out of his
  // musket range, to an assembly point off the end of his line. The frontal assault waits for
  // it, and both go in together. The march is given up if the brigade is hurt, if the enemy
  // turns to meet it, or if it is too slow, and the brigade then rejoins the second line.
  isAssault(u) { return !!u.ai && (u.ai.role === 'assault' || (u.ai.role === 'turn' && !(u.ai.brig && u.ai.brig.state === 'withdraw'))); }
  planTurn(op, only = null) {
    const sim = this.sim, map = sim.map;
    const dO = this.depth(op.o.x, op.o.z);
    // The enemy's front about the main effort: his formed foot and his guns.
    const front = this.foes.filter((e) => !e.routing && e.cat !== 'cav' && e.form !== 'skirmish' && Math.abs(this.depth(e.x, e.z) - dO) < 70);
    if (front.length < 2) return null;
    // Two steady battalions of the second line, and never the Guard.
    const cand = (this.line2 || []).filter((u) => !u.gone && !u.routing && !u.melee && u.cat === 'inf' && u.morale > 50 && u.type !== 'guard' && !/Guard/.test(u.kind));
    if (cand.length < 2) return null;
    const ahead = this.front > 0 ? 0 : Math.PI;
    let best = null;
    for (const s of only ? [only] : [-1, 1]) {
      const end = front.reduce((a, e) => ((e.x - a.x) * s > 0 ? e : a));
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
        if (this.foes.some((e) => !e.routing && e.form !== 'skirmish' && e.cat === 'inf' && dist2(e.x, e.z, q[0], q[1]) < 40 * 40)) exposed += l;
      }
      const eta = len / 2.1 + 15;
      if (eta > 110 || exposed > len * 0.2) continue;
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
    const eta = (u) => {
      const d = Math.max(0, Math.hypot(o.x - u.x, o.z - u.z) - 35);
      return d / (u.T.speed * 1.14 * 0.85) + (u.form !== 'column' && d > 60 ? 4 : 0);
    };
    const mine = this.mine.filter((u) => u.cat === 'inf' && this.isAssault(u) && u.goal === o && !u.routing && !(u.ai.brig && u.ai.brig.state === 'withdraw'));
    if (!mine.length) return { ours: 0, theirs: 0, t: 0, spread: 0, n: 0 };
    const ts = mine.map(eta).sort((a, b) => a - b), tc = ts[ts.length >> 1];
    let ours = 0, n = 0;
    for (const u of mine) if (eta(u) <= tc + 20) { ours += this.weight(u); n++; }
    // The enemy at the place, and his troops free to come to it in time. A battalion in contact
    // with ours is pinned where it stands, and one holding another place of his has its own
    // ground to keep: neither can simply walk over. That is the point of pinning attacks.
    // Reinforcements arrive piecemeal, so they count for less.
    let theirs = 0;
    const objs = this.sim.map.objectives;
    for (const e of this.foes) {
      if (e.routing || e.cat === 'cav') continue;
      const d = Math.hypot(o.x - e.x, o.z - e.z);
      if (d < 55) { theirs += this.weight(e); continue; }
      if (d > 160 || (d - 50) / (e.T.speed * 0.9) > tc) continue;
      const pinned = this.mine.some((u) => this.formed(u) && dist2(u.x, u.z, e.x, e.z) < 50 * 50);
      const holding = objs.some((q) => q !== o && dist2(q.x, q.z, e.x, e.z) < 50 * 50);
      if (!pinned && !holding) theirs += this.weight(e) * 0.6;
    }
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
    const ok = (px, pz) => px > 4 && pz > 4 && px < map.W - 4 && pz < map.H - 4 && !map.solid(px, pz) && map.g[map.idx(px, pz)] !== G.WATER && (!fort || fort[map.idx(px, pz)]);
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
    const press = this.isAssault(u) && op && u.goal === op.o && (op.phase === 'assault' || op.phase === 'exploit');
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
    if (u.type === 'guard' || u.alive < u.n0 * 0.5 || u.morale < 50 || near.d > 120 || near.d < 30) return false;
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
      }
      return;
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
    if (near.d < u.T.range * 0.55) {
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
  // Orders a charge if the way in is short and open. Returns whether it did.
  charge(u, e) {
    const r = this.sim.router.route('cav', u.x, u.z, e.x, e.z);
    if (!r) return false;
    let len = 0, px = u.x, pz = u.z;
    for (const p of r) { len += Math.hypot(p[0] - px, p[1] - pz); px = p[0]; pz = p[1]; }
    if (len > Math.hypot(e.x - u.x, e.z - u.z) * 1.3 + 6) return false;
    this.sim.orderCharge(u, e);
    return true;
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
    let v = -d * 0.3 + (u.morale - 60) * 0.3 + bonus;
    if (e.routing) {
      if (e.cat === 'art' || e.alive <= 6) return null;
      v += 40 - sup * 30;
    } else if (e.cat === 'art') {
      v += (e.form === 'limbered' && !e.path ? 15 : 50) - sup * 25;
    } else if (e.cat === 'inf') {
      if (e.form === 'square') return null;
      // Skirmishers are worth riding down only when caught out on their own, away from formed
      // friends who would empty the saddles.
      if (e.form === 'skirmish') v += sup ? -15 : 30;
      else {
        let weak = 0;
        if (e.morale < 50) weak += 30;
        if (e.dis > 0.3) weak += 20;
        if (e.formT > 0) weak += 25;
        if (ang > 1.3) weak += 30;
        v += weak - 25 - sup * 12;
        // A steady line seen from the front: worth riding round to its flank.
        if (!weak && e.morale >= 50) return { v: 22 - d * 0.2 - sup * 12 + bonus, flank: true };
      }
    } else if (e.cat === 'cav') {
      v += e.winded > 0 ? 30 : e.morale < u.morale - 10 ? 15 : -20;
    }
    return { v, flank: false };
  }
  cavalry(u) {
    const sim = this.sim, ai = u.ai;
    if (u.order === 'charge' && u.tgt && u.tgt.form === 'square' && Math.hypot(u.tgt.x - u.x, u.tgt.z - u.z) > 14) {
      // The target formed square in time: call the charge off rather than ride onto it.
      sim.endCharge(u);
      return;
    }
    if (u.order === 'charge' || u.winded > 0 || u.melee) return;
    if (u.form === 'column' && !u.path) sim.orderForm(u, 'line');
    // Enemy horse riding at one of ours: meet them.
    const threat = this.foes.find((e) => e.cat === 'cav' && e.order === 'charge' && e.tgt && e.tgt.side === this.side && !e.routing && dist2(e.x, e.z, u.x, u.z) < 85 * 85);
    if (threat && u.morale > 40 && this.charge(u, threat)) { ai.stage = null; return; }
    // On the way round a flank: when there, go in if the flank is still open.
    if (ai.stage) {
      const e = ai.stage.e;
      if (e.gone || e.routing || e.form === 'square' || sim.time > ai.stage.until) ai.stage = null;
      else if (!u.path) {
        const ang = Math.abs(angDiff(e.dir, Math.atan2(u.x - e.x, u.z - e.z)));
        ai.stage = null;
        if (ang > 1.1 && this.charge(u, e)) return;
      } else return;
    }
    if (u.path) return;
    const worn = u.alive < u.n0 * 0.4;
    let best = null;
    for (const e of this.foes) {
      const d = Math.hypot(e.x - u.x, e.z - u.z);
      if (d > 95) continue;
      const p = this.prey(u, e, d);
      if (!p) continue;
      if (worn && !e.routing) continue;
      if (!best || p.v > best.v) best = { ...p, e, d };
    }
    // A bold general risks his horse sooner, and everyone goes in when the enemy is breaking.
    // The regiment watching the enemy horse keeps itself for that.
    // Horse is kept in hand in the opening minutes, unless the enemy is already breaking.
    const early = sim.time < 120 && !(this.op && this.op.phase === 'exploit') ? 14 : 0;
    const bar = 20 + early - 6 * this.bold - (this.op && this.op.phase === 'exploit' ? 8 : 0) + (ai.role === 'counter' ? 6 : 0);
    if (best && best.v > bar && u.morale > 44) {
      if (!best.flank) { if (this.charge(u, best.e)) return; }
      else if (this.flank(u, best.e)) return;
    }
    this.cavReserve(u);
  }
  // Rides to a point off the end of a steady line, from where a charge takes it in the flank.
  flank(u, e) {
    const sim = this.sim, map = sim.map;
    const lx = Math.cos(e.dir), lz = -Math.sin(e.dir);
    const side = (u.x - e.x) * lx + (u.z - e.z) * lz >= 0 ? 1 : -1;
    const r = e.halfW + 26;
    const x = e.x + lx * side * r - Math.sin(e.dir) * 6, z = e.z + lz * side * r - Math.cos(e.dir) * 6;
    if (x < 8 || z < 8 || x > map.W - 8 || z > map.H - 8 || map.solid(x, z) || map.g[map.idx(x, z)] === G.WOOD) return false;
    if (Math.hypot(x - u.x, z - u.z) > 75) return false;
    // Not into the fire of another battalion.
    if (this.foes.some((o) => o !== e && this.formed(o) && dist2(o.x, o.z, x, z) < 32 * 32)) return false;
    // Round the flank out of the enemy's musket range: the horse that rides along a line's front
    // to get at its end arrives with empty saddles.
    this.march(u, x, z, { face: Math.atan2(e.x - x, e.z - z), run: true }, 1.5);
    u.ai.stage = { e, until: sim.time + 30 };
    return true;
  }
  // Between charges: behind our own line, out of musket range, and where possible in dead ground
  // the enemy guns cannot see. The striking regiment waits off the flank of the fighting that
  // matters, on the side with fewer enemy foot, and closes up once the assault goes in. The other
  // keeps opposite the enemy horse.
  cavReserve(u) {
    const sim = this.sim, map = sim.map, op = this.op;
    if (this.lineDepth === null) return;
    // While the army draws up, the horse stays where it was posted, on the wings.
    if (this.deploying) return;
    // Each regiment keeps to the wing it was posted on: it waits there, watches the enemy horse
    // there, and strikes from that side. Two regiments that change wings ride through each other
    // and across the back of the army to do it, and arrive blown. A regiment that is the only
    // horse left is free of its wing.
    const foot = this.mine.filter((q) => this.formed(q));
    const cx = foot.length ? foot.reduce((a, q) => a + q.x, 0) / foot.length : map.W / 2;
    const horse = this.mine.filter((o) => o !== u && o.cat === 'cav' && !o.routing);
    if (u.ai.wing === undefined) u.ai.wing = u.x < cx ? -1 : 1;
    // If a charge has carried it right across, so that it now stands plainly outside the other
    // regiments, it takes the wing it is on and does not ride back through them.
    else if (horse.length && horse.every((o) => u.x < o.x - 30)) u.ai.wing = -1;
    else if (horse.length && horse.every((o) => u.x > o.x + 30)) u.ai.wing = 1;
    const wing = horse.length ? u.ai.wing : 0;
    const ecav = this.foes.filter((e) => e.cat === 'cav' && !e.routing);
    const inf = this.foes.filter((e) => this.formed(e));
    const fo = this.focusPoint();
    let ox, dd = this.lineDepth - 24;
    if (ecav.length && (u.ai.role === 'counter' || !fo)) {
      // Opposite the enemy horse on its own wing: the nearest of his regiments across the field
      // (the middle of all his horse is nobody's post).
      const pool = wing && ecav.some((e) => (e.x - cx) * wing > 0) ? ecav.filter((e) => (e.x - cx) * wing > 0) : ecav;
      ox = pool.reduce((a, e) => (Math.abs(e.x - u.x) < Math.abs(a.x - u.x) ? e : a)).x;
    }
    else if (fo) {
      const efoot = (x) => inf.filter((e) => dist2(e.x, e.z, x, fo.z) < 45 * 45).length;
      const s = wing || (efoot(fo.x - 34) < efoot(fo.x + 34) ? -1 : efoot(fo.x - 34) > efoot(fo.x + 34) ? 1 : (u.id & 1 ? 1 : -1));
      // Off the end of the line of battalions fighting there, not in among them.
      const ex = this.ext.get(fo);
      ox = ex ? (s < 0 ? ex.lo - 22 : ex.hi + 22) : fo.x + s * 34;
      if (op && (op.phase === 'assault' || op.phase === 'exploit')) dd = (this.attackDepth !== null ? this.attackDepth : this.lineDepth) - 12;
    } else ox = u.x;
    if (wing) ox = wing < 0 ? Math.min(ox, cx - 24) : Math.max(ox, cx + 24);
    const baseZ = dd * this.front;
    const guns = this.foes.filter((e) => e.cat === 'art' && e.form === 'deployed' && !e.routing);
    let best = null, bv = -1e9;
    for (const dx of [-32, -16, 0, 16, 32]) for (const dz of [-8, 0, 8]) {
      const x = clamp(ox + dx, 12, map.W - 12), z = clamp(baseZ + dz, 10, map.H - 10);
      if (map.solid(x, z) || map.g[map.idx(x, z)] === G.WOOD) continue;
      let v = -Math.hypot(x - u.x, z - u.z) * 0.05;
      if (wing && (x - cx) * wing < 8) v -= 30;
      for (const sl of this.slots) {
        if (dist2(sl.x, sl.z, x, z) < 22 * 22) v -= 25;
        // And out of the lanes the battalions march in, where it can: off a flank or in an interval.
        else if (Math.abs(sl.x - x) < sl.w / 2 + u.halfW + 3 && Math.abs(sl.z - z) < 50) v -= 10;
      }
      // Nor where another regiment of horse waits or is bound: two regiments on one spot ride
      // through each other every time one of them moves.
      for (const o of this.mine) {
        if (o === u || o.cat !== 'cav' || o.routing) continue;
        const q = o.ai && o.ai.resPt ? o.ai.resPt : [o.x, o.z];
        if (dist2(q[0], q[1], x, z) < 34 * 34 || dist2(o.x, o.z, x, z) < 30 * 30) v -= 25;
      }
      // Nor among our own guns, or in front of their muzzles.
      for (const b of this.mine) if (b.cat === 'art' && !b.routing && dist2(b.x, b.z, x, z) < 26 * 26) v -= 25;
      for (const g of guns) if (sim.los({ x, z }, g)) v -= 6;
      for (const e of inf) { const d = Math.hypot(e.x - x, e.z - z); if (d < 55) v -= (55 - d); }
      if (v > bv) { bv = v; best = [x, z]; }
    }
    // A waiting place is kept unless the new one lies well away, and not changed more than once
    // in a minute: horse galloping from one side of the field to the other tires itself
    // for nothing.
    if (!best) return;
    const ai = u.ai, keep = ai.resPt && Math.hypot(best[0] - ai.resPt[0], best[1] - ai.resPt[1]) < 40;
    if (keep || sim.time < (ai.resT || 0)) {
      if (ai.resPt && !u.path && Math.hypot(ai.resPt[0] - u.x, ai.resPt[1] - u.z) > 14) this.march(u, ai.resPt[0], ai.resPt[1], { face: this.front > 0 ? 0 : Math.PI }, 1.2);
      return;
    }
    ai.resPt = best; ai.resT = sim.time + 60;
    if (Math.hypot(best[0] - u.x, best[1] - u.z) > 12) this.march(u, best[0], best[1], { face: this.front > 0 ? 0 : Math.PI }, 1.2);
  }

  // Artillery ----------------------------------------------------------------
  // How good a place (x, z) is for a battery to stand.
  siteScore(u, x, z) {
    const sim = this.sim, map = sim.map, fo = this.focusPoint();
    const c = Math.cos(u.dir), s = Math.sin(u.dir);
    for (const o of [-1, -0.5, 0, 0.5, 1]) {
      const px = x + o * u.halfW * c, pz = z - o * u.halfW * s, gi = map.idx(px, pz);
      if (px < 6 || pz < 6 || px > map.W - 6 || pz > map.H - 6) return -1e9;
      if (map.solid(px, pz) || map.g[gi] === G.WOOD || map.g[gi] === G.YARD || map.g[gi] === G.WATER) return -1e9;
    }
    let v = map.height(x, z) * 2.5, seen = 0, nearInf = 1e9;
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
    if (nearInf < 55) v -= (55 - nearInf) * 2.2;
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
    const friends = this.mine.some((o) => o !== u && this.formed(o) && dist2(o.x, o.z, x, z) < 35 * 35);
    if (friends) v += 8;
    if (this.foes.some((e) => e.cat === 'cav' && !e.routing && dist2(e.x, e.z, x, z) < 70 * 70) && !friends) v -= 25;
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
      if (dd > 14) v -= (dd - 14) * 1.5;
      if (dd < -45) v -= -45 - dd;
    }
    return v;
  }
  artillery(u) {
    const sim = this.sim, map = sim.map, ai = u.ai;
    if (u.path || u.limberT > 0) return;
    const near = this.nearest(u, (e) => !e.routing);
    if (!near) return;
    const fo = this.focusPoint();
    if (u.form === 'deployed') {
      // Enemy infantry about to close with the guns and no battalion of ours at hand: limber up and go.
      const inf = this.nearest(u, (e) => this.formed(e) && e.morale > 40);
      const covered = this.mine.some((o) => o !== u && this.formed(o) && dist2(o.x, o.z, u.x, u.z) < 28 * 28);
      if (inf && inf.d < 26 && !covered && !u.emplaced) {
        const x = u.x + ((u.x - inf.e.x) / inf.d) * 20, z = clamp(u.z - this.front * 36, 8, map.H - 8);
        this.march(u, x, z, { face: Math.atan2(inf.e.x - x, inf.e.z - z) }, 1.6);
        ai.moveT = sim.time + 30;
        return;
      }
      // Fire at the target that pays best: dense formations, whatever is closing on our line,
      // and above all the enemy on the ground that matters.
      let best = null, bv = 1e9;
      for (const e of this.foes) {
        if (e.routing) continue;
        const d = Math.hypot(e.x - u.x, e.z - u.z);
        if (d > u.T.range || d < 8 || !sim.los(u, e)) continue;
        let v = d * 0.4;
        if (e.form === 'column' || e.form === 'square') v -= 25;
        // A skirmish screen is a poor mark for roundshot, but skirmishers who have crept within
        // canister range of the guns are swept off before anything else.
        if (e.form === 'skirmish') v += u.T.canister && d < u.T.canister ? -24 : 45;
        if (e.garrison) v += 35;
        if (e.cat === 'art') v += 15;
        if (e.cat === 'cav' && e.order === 'charge') v -= 30;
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
    // Guns with nothing to shoot at for a while go to find a target.
    if (u.form === 'deployed' && !u.tgt) { if (!ai.idle) ai.idle = sim.time; } else ai.idle = 0;
    const idle = ai.idle && sim.time - ai.idle > 30;
    const resite = (ai.resite && sim.time >= (ai.lockT || 0)) || idle;
    ai.resite = false;
    if (!resite && sim.time < (ai.moveT || 0)) return;
    const here = u.form === 'deployed' ? this.siteScore(u, u.x, u.z) : -1e9;
    // A battery in action looks for better ground only now and then, and moves only for much better.
    if (!resite && u.tgt && here > -10 && sim.time < (ai.lookT || 0)) { ai.moveT = sim.time + 8; return; }
    ai.lookT = sim.time + 25;
    let best = null;
    for (let i = 0; i < 24; i++) {
      const a = hash2(i, u.id, (sim.time | 0)) * TAU, r = 16 + hash2(i, u.id + 3, (sim.time | 0)) * 46;
      const x = clamp(u.x + Math.sin(a) * r, 8, map.W - 8), z = clamp(u.z + Math.cos(a) * r, 8, map.H - 8);
      const v = this.siteScore(u, x, z) - r * 0.12;
      if (!best || v > best.v) best = { x, z, v };
    }
    if (best && best.v > here + (u.tgt ? 20 : resite ? 8 : 12)) {
      // Limbered and on the move a battery is helpless: not with enemy horse about, unless
      // infantry of ours will stand beside it at the new place.
      const horse = this.foes.some((e) => e.cat === 'cav' && !e.routing && e.winded <= 0 && (dist2(e.x, e.z, u.x, u.z) < 80 * 80 || dist2(e.x, e.z, best.x, best.z) < 80 * 80));
      if (horse && !this.mine.some((o) => this.formed(o) && dist2(o.x, o.z, best.x, best.z) < 30 * 30)) { ai.moveT = sim.time + 8; return; }
      // Not worth limbering up for a place that can only be reached by a long way round: the
      // guns would be out of action for minutes.
      const straight = Math.hypot(best.x - u.x, best.z - u.z);
      const r = this.danger ? sim.router.route(u.cat, u.x, u.z, best.x, best.z, this.danger, 1.4) : null;
      let len = 0, px = u.x, pz = u.z;
      if (r) for (const q of r) { len += Math.hypot(q[0] - px, q[1] - pz); px = q[0]; pz = q[1]; }
      if (r && len > straight * 1.5 + 15) { ai.moveT = sim.time + 15; return; }
      ai.idle = 0;
      const e = near.e;
      this.march(u, best.x, best.z, { face: Math.atan2(e.x - best.x, e.z - best.z) }, 1.4);
      ai.moveT = sim.time + 40; ai.lockT = sim.time + 75; ai.lookT = sim.time + 75;
    } else ai.moveT = sim.time + 8;
  }
}

return General;
})();
GENERALS.push({ id: 'nov11', name: 'v1', about: 'Before the rework of 12 November: the staff and the army each gave out the attack', make: (sim, side) => new Old(sim, side) });
})();

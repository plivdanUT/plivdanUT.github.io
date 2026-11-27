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
    skirmish: { p: 1, t: 7, c: 0.4 }, square: { p: 0, t: 0, c: 8.5 }, battery: { p: 1, t: 7.2, c: 0 },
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
const POLICY_OPTS = { allow: null, massMin: 0, bias: null, weakBias: 0, cavStrike: false, evaluator: 'off', evalBlend: 0.5, coord: 'off', coordBudget: 24, coordGroups: null, v5Survival: true, v5Tactics: true, v5Forecast: true, v5OpTempo: true };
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
        cdT: u.winded || 0, cover: gar ? 0.3 + (gar.stage || 0) * 0.1 : Forecast.coverAhead(map, u), coverX: u.x, coverZ: u.z, coverDir: u.dir, rout: !!u.routing, routT: u.routT || 0, rallies: u.rallies || 0, heat: u.heat || 0, armed, loaded, hz: 0, task: null, done: FC.none,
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
    // Share terrain fields between formations and between all candidate plans in this snapshot.
    const fields = {};
    for (const f of units) {
      if (!fields[f.cat]) fields[f.cat] = objs.map(o => sim.router.objectiveField(f.cat, o.x, o.z));
      const cell = sim.router.cell(f.x, f.z);
      f.gnd = fields[f.cat].map((field, i) => {
        const d = field.distance[cell];
        if (!Number.isFinite(d)) return 0;
        if (!d) return 1 / field.goalCost;
        const [sx, sz] = sim.router.centre(cell), [ex, ez] = sim.router.centre(field.target);
        return Math.hypot(ex - sx, ez - sz) / d;
      });
      const reachable = f.gnd.filter(p => p > 0);
      f.gndAvg = reachable.length ? reachable.reduce((a, b) => a + b, 0) / reachable.length : 1;
    }
    // What ends the battle: each army's strength at the start (units already gone included, but not
    // one never brought on to the field, as in the test arenas), and
    // the strength at which it breaks (a garrison behind its walls holds out longer).
    const sbase = [0, 0], ft = map.cfg.fort;
    for (const u of sim.units) if (!u.bench) sbase[u.side] += u.n0 * (u.cat === 'art' ? (u.T.rocket ? 3 : 5) : 1);
    return { t: sim.time, limit: sim.limit, units, objs, fields, W: map.W, H: map.H, base: sbase, breakAt: [ft && ft.side === 0 ? 0.15 : 0.3, ft && ft.side === 1 ? 0.15 : 0.3], height: (x, z) => map.height(x, z) };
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
  // Effective terrain pace for tasks without a shared objective field or for synthetic forecasts.
  static going(S, u, tk) {
    if (!u.gnd) return 1;
    for (let i = 0; i < S.objs.length; i++) if (Math.abs(S.objs[i].x - tk.x) < 1 && Math.abs(S.objs[i].z - tk.z) < 1) return u.gnd[i];
    return u.gndAvg;
  }
  // Spend one forecast step's clear-ground march budget along the descending route.
  static march(S, u, task, budget, stop = 0) {
    const i = S.fields ? S.objs.findIndex(o => o.x === task.x && o.z === task.z) : -1;
    const field = i < 0 ? null : S.fields[u.cat][i];
    while (budget > 0.00001) {
      const remaining = Math.hypot(task.x - u.x, task.z - u.z) - stop;
      if (remaining <= 0.001) break;
      let x = task.x, z = task.z, cost;
      if (field) {
        const cell = Math.floor(u.z / RC) * field.cw + Math.floor(u.x / RC);
        if (!Number.isFinite(field.distance[cell])) break;
        cost = field.goalCost;
        if (cell !== field.target) {
          const next = field.next[cell], dx = next % field.cw - cell % field.cw;
          const dz = Math.floor(next / field.cw) - Math.floor(cell / field.cw);
          cost = (field.distance[cell] - field.distance[next]) / (RC * Math.hypot(dx, dz));
          x = (next % field.cw + 0.5) * RC; z = (Math.floor(next / field.cw) + 0.5) * RC;
        } else if (Math.floor(x / RC) !== cell % field.cw || Math.floor(z / RC) !== Math.floor(cell / field.cw)) break;
      } else cost = 1 / Forecast.going(S, u, task);
      const dx = x - u.x, dz = z - u.z, d = Math.hypot(dx, dz);
      if (d < 0.001 || !Number.isFinite(cost)) break;
      const step = Math.min(d, remaining, budget / cost);
      u.x += dx * step / d; u.z += dz * step / d; u.dir = Math.atan2(dx, dz);
      budget -= step * cost;
      if (step >= remaining || !field) break;
    }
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
  static checkCover(S, u) {
    if (Policy.of(S, u.side).v5Forecast && !u.garrison && (u.cover || 1) < 1 && u.coverX !== undefined && dist2(u.x, u.z, u.coverX, u.coverZ) > 8 * 8) u.cover = 1;
  }
  static clone(S) {
    // Field by field: an object spread of every unit is most of a search's cost otherwise.
    const units = S.units.map((u) => ({
      id: u.id, side: u.side, cat: u.cat, type: u.type, guard: u.guard, x: u.x, z: u.z, dir: u.dir, n: u.n, n0: u.n0,
      mor: u.mor, maxMor: u.maxMor, maxMor0: u.maxMor0, sp: u.sp, range: u.range, can: u.can, guns: u.guns, form: u.form,
      skirm: u.skirm, melee: u.melee, armour: u.armour, fixedForm: u.fixedForm, garrison: u.garrison || false, bHw: u.bHw || 0, bHd: u.bHd || 0, bYaw: u.bYaw || 0, brig: u.brig, sees: u.sees, gnd: u.gnd, gndAvg: u.gndAvg, cdT: u.cdT || 0, cover: u.cover, coverX: u.coverX, coverZ: u.coverZ, coverDir: u.coverDir, rout: u.rout, routT: u.routT || 0, rallies: u.rallies || 0, heat: u.heat || 0, armed: u.armed === undefined ? 1 : u.armed, loaded: u.loaded === undefined ? 1 : u.loaded, hz: u.hz, task: u.task ? { ...u.task } : null, done: u.done === FC.none ? FC.none : { ...u.done },
      turnT: u.turnT || 0, formT: u.formT || 0, limbering: u.limbering || 0, stepped: u.stepped || 0, moved: false, nr: null, ft: null, hit: 0, hitBy: false, keep: u.keep || false,
      hw: 0, hd: 0, fx: 0, fz: 0, rad: 0, _gn: NaN, _gf: '', _gd: NaN, _nr: { e: null, d: 0 }, _ft: { e: null, d: 0, gap: 0 },
    }));
    return { t: S.t, fields: S.fields, limit: S.limit, W: S.W, H: S.H, prep: S.prep, duty: S.duty, held: S.held, base: S.base, breakAt: S.breakAt, over: S.over, pol: S.pol, cRes: S.cRes, height: S.height, flags: { ...(S.flags || {}) }, objs: S.objs.map((o) => ({ ...o })), units };
  }
  // Moves the abstract battle on by `secs`, each side's units following their tasks.
  static run(S, secs, calib = { march: 1, assault: 0 }) {
    const U = S.units;
    const live = [], by0 = [], by1 = [], bySide = [by0, by1], all0 = [], all1 = [], allBySide = [all0, all1];
    const v5f = [Policy.of(S, 0).v5Forecast, Policy.of(S, 1).v5Forecast];
    let okGo = null;
    for (let t = 0; t < secs; t += FC.dt) {
      // Nothing counts after the battle is over: an army broken, or nightfall. The last step
      // before nightfall is cut short to end on it.
      if (Forecast.ended(S)) break;
      const dt = Math.min(FC.dt, S.limit - S.t);
      S.t += dt;
      live.length = 0; by0.length = 0; by1.length = 0; all0.length = 0; all1.length = 0;
      if (okGo && okGo.size) okGo.clear();
      for (let ui = 0; ui < U.length; ui++) {
        const u = U[ui];
        if (u.n <= 0) continue;
        if (u.side === 0) all0.push(u); else all1.push(u);
        if (u.rout) continue;
        live.push(u);
        const gn = u.cat === 'art' ? u.guns : u.n;
        if (u._gn !== gn || u._gf !== u.form) {
          u.hw = Forecast.halfW(u); u.hd = Forecast.depthOf(u);
          u.rad = u.hw + u.hd;
          u._gn = gn; u._gf = u.form;
        }
        const dir = u.garrison ? (u.bYaw || 0) : u.dir;
        if (u._gd !== dir) {
          u.fx = Math.sin(dir); u.fz = Math.cos(dir);
          u._gd = dir;
        }
        if (u.side === 0) by0.push(u); else by1.push(u);
      }
      // Nearest enemy of each unit (nr), and what it fires at (ft), as the detailed model picks a
      // target (Sim.acquire): the nearest enemy within range measured by the gap between the two
      // oriented footprints (Sim.gap), and within the firer's front arc, about 77 degrees
      // either side for foot and 54 for guns, unless it is in square, skirmishing or in a house.
      for (let ui = 0; ui < live.length; ui++) {
        const a = live[ui];
        let best = null, bd = 1e18, fr = null, fd = 1e9, fdc = 0;
        const aRange = a.range, afx = a.fx, afz = a.fz, ahd = a.hd, ahw = a.hw;
        const fx = a.garrison ? Math.sin(a.dir) : afx;
        const fz = a.garrison ? Math.cos(a.dir) : afz;
        const arc = a.form === 'square' || a.skirm || a.form === 'skirmish' || a.fixedForm ? -2 : a.cat === 'art' ? 0.58 : 0.22;
        const arc2 = arc * arc;
        const reach = aRange + a.rad;
        const ax = a.x, az = a.z, asees = a.sees;
        const foes = a.side === 0 ? by1 : by0;
        for (let bi = 0; bi < foes.length; bi++) {
          const b = foes[bi];
          const dx = b.x - ax, dz = b.z - az, d2 = dx * dx + dz * dz;
          if (d2 < bd) { bd = d2; best = b; }
          if (!aRange) continue;
          // Plainly out of reach, or behind its front: no square root needed.
          const lim = reach + b.rad;
          if (d2 > lim * lim) continue;
          let d = -1;
          if (arc > -1) {
            const dot = dx * fx + dz * fz;
            if (arc > 0) {
              if (dot <= 0 || dot * dot < arc2 * d2) continue;
            } else {
              d = Math.sqrt(d2);
              if (dot < arc * d) continue;
            }
          }
          if (asees && !asees.has(b.id)) continue;
          if (d < 0) d = Math.sqrt(d2);
          let gap = 0;
          if (d >= 1e-6) {
            const nx = dx / d, nz = dz / d;
            const extA = Math.abs(nx * afx + nz * afz) * ahd + Math.abs(nx * afz - nz * afx) * ahw;
            const extB = Math.abs(nx * b.fx + nz * b.fz) * b.hd + Math.abs(nx * b.fz - nz * b.fx) * b.hw;
            const g = d - extA - extB;
            if (g > 0) gap = g;
          }
          if (gap > aRange || gap >= fd) continue;
          fd = gap; fr = b; fdc = d;
        }
        const nr = a._nr || (a._nr = { e: null, d: 0 });
        nr.e = best; nr.d = Math.sqrt(bd);
        a.nr = nr;
        // Range is judged by the oriented footprint gap; accuracy falls with centre distance (Sim.fireAt).
        if (fr) {
          const ft = a._ft || (a._ft = { e: null, d: 0, gap: 0 });
          ft.e = fr; ft.d = fdc; ft.gap = fd;
          a.ft = ft;
        } else a.ft = null;
        a.hit = 0; a.hitBy = false;
      }
      // A battalion threatened from well off its front turns to face, taking some seconds to
      // wheel, unless an enemy in musket range in front holds it where it is: that is what a
      // fixing attack is for. Its flank is then no longer a flank.
      for (let ui = 0; ui < live.length; ui++) {
        const u = live[ui];
        if (u.cat !== 'inf' || u.skirm) continue;
        const nr = u.nr;
        if (!nr.e || nr.d > 60) { u.turnT = 0; continue; }
        // Already facing it (within 0.8 rad, cos 0.697): nothing to do.
        const fx = u.garrison ? Math.sin(u.dir) : u.fx, fz = u.garrison ? Math.cos(u.dir) : u.fz;
        const ex = nr.e.x - u.x, ez = nr.e.z - u.z;
        if (ex * fx + ez * fz > 0.697 * nr.d) { u.turnT = 0; continue; }
        // Held: another enemy in musket range within 0.8 rad of its front (cos 0.8 = 0.697).
        const R = u.range || 37, R2 = R * R, foes = u.side === 0 ? by1 : by0;
        let held = false;
        for (let fi = 0; fi < foes.length; fi++) {
          const e = foes[fi];
          if (e === nr.e) continue;
          const dx = e.x - u.x, dz = e.z - u.z, d2 = dx * dx + dz * dz;
          if (d2 >= R2) continue;
          const d = Math.sqrt(d2);
          if (d < R && dx * fx + dz * fz > 0.697 * d) { held = true; break; }
        }
        if (held) continue;
        u.turnT = (u.turnT || 0) + dt;
        if (u.turnT >= 10) { u.dir = Math.atan2(ex, ez); u.turnT = 0; }
      }
      // Deploying: a column nearing formed enemy forms line, as the detailed general orders it
      // (slotForm): a battalion not attacking at about 1.6 times musket range, an attacking one at
      // musket range unless the enemy before it is already shaken. Changing formation costs some
      // seconds in which it does not move.
      for (let ui = 0; ui < live.length; ui++) {
        const u = live[ui];
        if (u.cat !== 'inf' || u.skirm || u.form !== 'column') continue;
        const nr = u.nr;
        if (!nr.e || nr.e.cat === 'art' || nr.e.skirm) continue;
        const attack = u.task && u.task.attack;
        const at = (u.range || 37) * (attack ? 1.05 : 1.6);
        if (nr.d < at && !(attack && nr.e.mor < 55)) { u.form = 'line'; u.formT = 4; }
      }
      Forecast.horse(S, live, dt, bySide);
      // Movement, by task.
      for (let ui = 0; ui < live.length; ui++) {
        const u = live[ui];
        if (u.form === 'square' || u.charged) { u.charged = false; continue; }
        const k = u.task, nr = u.nr;
        if (u.formT > 0) { u.formT -= dt; continue; }
        // A battalion holding its ground steps up to meet formed foot coming on in front of it,
        // to musket range, as the General's holders do, but not far from where it stood.
        if ((!k || k.k === 'hold') && u.cat === 'inf' && !u.skirm && !u.fixedForm && nr.e && nr.e.cat === 'inf' && !nr.e.skirm && (u.stepped || 0) < 25) {
          const R = u.range || 37, dx = nr.e.x - u.x, dz = nr.e.z - u.z;
          const fx = (!u.garrison && u._gd === u.dir) ? u.fx : Math.sin(u.dir), fz = (!u.garrison && u._gd === u.dir) ? u.fz : Math.cos(u.dir);
          if (nr.d > R * 0.95 && nr.d < R * 1.6 && dx * fx + dz * fz > 0.6 * nr.d) {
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
          if (due && k.odds && FC.release && S.t >= (k.again || 0) && !Forecast.odds(S, u, k, bySide[u.side], okGo || (okGo = new Map()))) k.again = S.t + 15;
          if (!due || S.t < (k.again || 0)) {
            const dx = k.x - u.x, dz = k.z - u.z, d = fcHyp(dx, dz), stop = 2 * (u.range || 37);
            if (u.cat === 'inf' && d > stop + 3 && !(nr.e && nr.d < (u.range || 37) * 2.1)) {
              Forecast.march(S, u, k, u.sp * (d > 60 ? 1.14 : 0.8) * FC.ground * (calib.march || 1) * dt, stop);
              if (v5f[u.side] && !u.garrison && (u.cover || 1) < 1 && u.coverX !== undefined && dist2(u.x, u.z, u.coverX, u.coverZ) > 64) u.cover = 1;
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
          if (FC.overrun && tk.attack && e.cat === 'art' && nr.d < 38 && u.mor > 50) {
            let infNear = false;
            const eAll = bySide[e.side];
            for (let fi = 0; fi < eAll.length; fi++) {
              const f = eAll[fi];
              if (f.cat === 'inf' && !f.skirm && dist2(f.x, f.z, e.x, e.z) < 900) { infNear = true; break; }
            }
            if (!infNear) {
              // Not straight into canister: from more than 0.7 rad off its front, or while it is limbered.
              const off = Math.abs(angDiff(e.dir, Math.atan2(u.x - e.x, u.z - e.z)));
              if (e.form === 'limbered' || e.limbering > 0 || off > 0.7) { e.rout = true; e.guns = 0; continue; }
            }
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
        const v = u.sp * (u.cat === 'inf' ? (col ? 1.14 : 0.8) : u.cat === 'art' ? 0.9 : 0.9) * FC.ground * (calib.march || 1);
        // A battery in action limbers up before it moves, which takes some seconds, and is then
        // limbered (it does not fire again until it has halted and come into action).
        if (u.cat === 'art' && u.form !== 'limbered') {
          if (!(u.limbering > 0)) u.limbering = 7;
          u.limbering -= dt; u.limbT = S.t;
          if (u.limbering <= 0) { u.form = 'limbered'; u.limbering = 0; }
          continue;
        }
        const beforeX = u.x, beforeZ = u.z;
        Forecast.march(S, u, tk, v * dt);
        u.moved = u.x !== beforeX || u.z !== beforeZ;
        if (v5f[u.side] && !u.garrison && (u.cover || 1) < 1 && u.coverX !== undefined && dist2(u.x, u.z, u.coverX, u.coverZ) > 64) u.cover = 1;
      }
      // Fire, all at once.
      for (let ui = 0; ui < live.length; ui++) {
        const u = live[ui];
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
        let effCover = e.cover || 1;
        if (v5f[e.side] && !e.garrison && effCover < 1) {
          const cdir = e.coverDir !== undefined ? e.coverDir : e.dir;
          const ang = Math.abs(angDiff(cdir, Math.atan2(u.x - e.x, u.z - e.z)));
          if (ang > 1.25) effCover = 1;
        }
        e.hit += k * mark * effCover;
        e.hitBy = true;
        // For the dev tools (fcerr.cjs): losses by the arm that caused them, when asked for.
        if (S.log) { const a = u.cat + (u.skirm ? '-skirm' : ''); S.log[e.side][a] = (S.log[e.side][a] || 0) + k * mark * effCover; }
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
      // Rally: routed units flee rearward and can rally once after ~22s clear of the enemy (mirrors Sim.updateRout).
      for (let ui = 0; ui < U.length; ui++) {
        const u = U[ui];
        if (!u.rout || u.n <= 0 || u.cat === 'art' || (u.rallies || 0) >= 1 || u.n < u.n0 * 0.3) continue;
        const back = u.side === 0 ? -1 : 1;
        u.z = clamp(u.z + back * u.sp * 1.1 * dt, 4, S.H - 4);
        u.routT = (u.routT || 0) + dt;
        if (u.routT < 22) continue;
        const foes = u.side === 0 ? by1 : by0;
        let nearFoe = false;
        for (let fi = 0; fi < foes.length; fi++) {
          const e = foes[fi];
          if (dist2(e.x, e.z, u.x, u.z) < 42 * 42) { nearFoe = true; break; }
        }
        if (!nearFoe) {
          u.rout = false; u.routT = 0; u.rallies = (u.rallies || 0) + 1;
          u.maxMor *= 0.85; u.mor = Math.min(u.maxMor, 36); u.hz = 0; u.heat = 0;
          u.armed = Math.min(u.armed === undefined ? 1 : u.armed, 0.55);
          if (u.cat === 'inf') u.form = u.skirm ? 'skirmish' : 'column';
          u.dir = u.side === 0 ? 0 : Math.PI;
          u.task = { k: 'hold' };
        }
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
    u.rout = true; u.routT = 0;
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
  static horse(S, live, dt, bySide) {
    const C = FC.cav;
    const allCav = [], cav0 = [], cav1 = [], cavBySide = [cav0, cav1];
    for (let i = 0; i < live.length; i++) {
      const e = live[i];
      if (e.cat === 'cav' && !e.rout) {
        allCav.push(e);
        if (e.side === 0) cav0.push(e); else cav1.push(e);
      }
    }
    // A square breaks again once no horse of his is near.
    for (let i = 0; i < live.length; i++) {
      const u = live[i];
      if (u.form !== 'square' || u.fixedForm) continue;
      const eCav = cavBySide[1 - u.side];
      let near = false;
      for (let fi = 0; fi < eCav.length; fi++) {
        const e = eCav[fi];
        if (dist2(e.x, e.z, u.x, u.z) < 4900) { near = true; break; }
      }
      if (!near) { u.form = 'line'; u.formT = 4; }
    }
    if (!allCav.length) return;
    const reach2 = C.reach * C.reach;
    for (let ui = 0; ui < allCav.length; ui++) {
      const u = allCav[ui];
      if (u.rout) continue;
      if (u.cdT > 0) { u.cdT -= dt; continue; }
      if (u.mor < 44) continue;
      // Horse meets horse.
      const eCav = cavBySide[1 - u.side];
      let foe = null, fd2 = 1e18;
      for (let fi = 0; fi < eCav.length; fi++) {
        const e = eCav[fi];
        if (e.rout) continue;
        const dx = e.x - u.x, dz = e.z - u.z, d2 = dx * dx + dz * dz;
        if (d2 < fd2) { fd2 = d2; foe = e; }
      }
      if (foe && Math.sqrt(fd2) < 40) { Forecast.melee(S, u, foe); continue; }
      // Horse the coordination keeps in hand (Coord 'hold') meets horse but charges nobody else.
      if (u.keep) continue;
      let best = null, bp = 0.5, kind = null;
      const foes = bySide ? bySide[1 - u.side] : live, allies = bySide ? bySide[u.side] : live;
      for (let ei = 0; ei < foes.length; ei++) {
        const e = foes[ei];
        if (e.side === u.side || e.rout || e.cat === 'cav') continue;
        const dx = e.x - u.x, dz = e.z - u.z, d2 = dx * dx + dz * dz;
        if (d2 > reach2) continue;
        const d = Math.sqrt(d2);
        if (d > C.reach) continue;
        let k;
        if (e.cat === 'art') {
          let guard = false;
          for (let fi = 0; fi < foes.length; fi++) {
            const f = foes[fi];
            if (f.side === e.side && f.cat === 'inf' && !f.skirm && dist2(f.x, f.z, e.x, e.z) < 900) { guard = true; break; }
          }
          if (guard) continue;
          k = 'battery';
        } else if (e.garrison || e.form === 'square') continue;
        else if (e.form === 'skirmish' || e.skirm) k = 'skirmish';
        // From more than 1.3 rad off its front (cos 1.3 = 0.267): a flank.
        else if ((u.x - e.x) * (e._gd === e.dir ? e.fx : Math.sin(e.dir)) + (u.z - e.z) * (e._gd === e.dir ? e.fz : Math.cos(e.dir)) < 0.267 * d) k = 'flank';
        else k = e.mor <= 50 || e.formT > 0 || (e.loaded !== undefined && e.loaded < 0.25) ? 'shaken' : 'steady';
        if (C[k].p >= bp) { bp = C[k].p; best = e; kind = k; }
      }
      if (!best) continue;
      // Infantry charged forms square, as the General orders it, if it can: not fixed in its
      // formation, not skirmishing, and not engaged with our foot close by.
      if (best.cat === 'inf' && !best.fixedForm && best.form !== 'skirmish' && !best.skirm) {
        let eng = false;
        for (let fi = 0; fi < allies.length; fi++) {
          const f = allies[fi];
          if (f.side === u.side && f.cat === 'inf' && !f.skirm && dist2(f.x, f.z, best.x, best.z) < 1600) { eng = true; break; }
        }
        if (!eng) {
          best.form = 'square'; best.charged = true; u.cdT = 10;
          continue;
        }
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
      else { a.mor = Math.max(0, a.mor - 18); a.task = { k: 'hold' }; a.x -= Math.sin(a.dir) * 18; a.z -= Math.cos(a.dir) * 18; Forecast.checkCover(S, a); }
      return;
    }
    const frontal = Math.abs(angDiff(d.dir, Math.atan2(a.x - d.x, a.z - d.z))) < 1.3;
    const up = S.height ? clamp((S.height(d.x, d.z) - S.height(a.x, a.z)) / Math.max(8, fcHyp(d.x - a.x, d.z - a.z)), 0, 0.4) : 0;
    let bar = clamp(1 - (d.cover || 1), 0, 1);
    if (Policy.of(S, d.side).v5Forecast) {
      const cdir = d.coverDir !== undefined ? d.coverDir : d.dir;
      const coverFrontal = d.garrison || Math.abs(angDiff(cdir, Math.atan2(a.x - d.x, a.z - d.z))) <= 1.25;
      bar = coverFrontal ? clamp(1 - (d.cover || 1), 0, 1) : 0;
    }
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
      else { d.x -= Math.sin(d.dir) * 18; d.z -= Math.cos(d.dir) * 18; Forecast.checkCover(S, d); }
      return;
    }
    const volleyPen = steady ? 0.15 * share : 0;
    const emptyBonus = steady && share < 0.25 ? 0.15 * (1 - share / 0.25) : 0;
    // Walls, hedges and hills hold a charge.
    const p = clamp(0.5 + (a.mor - d.mor) / 40 - volleyPen + emptyBonus - up * 0.6 - bar * 0.35 + (frontal ? 0 : 0.3) + (calib.assault || 0), 0.1, 0.92);
    d.mor = Math.max(0, d.mor - 34 * p * (1 - up) * (1 - bar * 0.4)); a.mor = Math.max(0, a.mor - 14 * (1 - p));
    if (d.mor < 26 || p > 0.6) { if (d.mor < 26) Forecast.rout(S, d); if (!d.rout) { d.x -= Math.sin(d.dir) * 18; d.z -= Math.cos(d.dir) * 18; Forecast.checkCover(S, d); } }
    if (p < 0.5) { a.task = { k: 'hold' }; a.x -= Math.sin(a.dir) * 18; a.z -= Math.cos(a.dir) * 18; Forecast.checkCover(S, a); }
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
      const p = plan.kind === 'turn' ? Plans.flankPoint(S, side, plan.o, plan.flank) : null;
      const going = plan.kind === 'turn' ? my.filter((u) => u.brig && u.brig.o === plan.o) : [];
      const turners = plan.kind === 'turn' ? (going.length ? going : att.slice().sort((a, b) => (a.z - b.z) * ah).slice(0, 2)) : [];
      if (plan.kind === 'turn' && turners.length && (p || turners.every((u) => u.brig))) {
        // The two battalions furthest back go round; the rest wait for them, then all go in. A
        // brigade already on its way round for this place carries on from where it is.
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
    if (!q) return { k: 'go', x: o.x, z: o.z, attack: true };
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
    let theirs = 0, cavThreat = 0, cavScreen = 0;
    for (const e of S.units) {
      if (e.rout) continue;
      if (e.side === side) {
        if (e.cat === 'cav' && (e.winded || 0) <= 0 && dist2(e.x, e.z, o.x, o.z) < 95 * 95) cavScreen += wt(e) * 0.5;
        continue;
      }
      if (e.cat === 'cav') {
        if ((e.winded || 0) <= 0 && dist2(e.x, e.z, o.x, o.z) < 110 * 110) cavThreat += wt(e) * 0.5;
        continue;
      }
      const d2 = dist2(e.x, e.z, o.x, o.z);
      if (d2 < 55 * 55) { theirs += wt(e); continue; }
      const k = d2 > 160 * 160 ? 0 : Travel.weigh(Travel.support(Math.sqrt(d2), e.sp), tc);
      if (!k) continue;
      const pinned = S.units.some((u) => u.side === side && u.cat === 'inf' && !u.rout && dist2(u.x, u.z, e.x, e.z) < 50 * 50);
      const holding = S.objs.some((q, j) => j !== oi && dist2(q.x, q.z, e.x, e.z) < 50 * 50);
      if (!pinned && !holding) theirs += wt(e) * k;
    }
    theirs += Math.max(0, cavThreat - cavScreen);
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
    for (const u of S.units) {
      if (u.rout) {
        broken[u.side]++;
        if (u.cat !== 'art' && (u.rallies || 0) < 1 && u.n >= u.n0 * 0.3) men[u.side] += u.n * 0.5;
      } else men[u.side] += u.n;
    }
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

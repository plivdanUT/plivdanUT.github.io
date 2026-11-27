'use strict';
// Replays of battles against a human (stage 5 of dev/LEARNING.md: human evaluation). The battle
// is deterministic given its field, its seed and every order given, so a replay is the field, the
// seed, the General commanding against the player (with the fingerprint of his policy as the game
// ships it), and the player's orders, each with the step before which it was given. The settings
// that bear on a human result are recorded with it: the side, how long and how often the game was
// paused, the speeds used, what the player can see (the whole field: the game has no fog of war,
// and the General too plays with perfect information), and the General's cost per update in this
// browser. dev/league/replay.cjs plays a replay again without the picture, checks that it ends as
// it ended here, and writes it as a league record.
const Replay = {
  ORDERS: ['orderMove', 'orderForm', 'orderHalt', 'orderCharge', 'orderAttack', 'orderGarrison', 'orderWall', 'orderHold', 'orderLimber'],
  // Begins recording the orders given to `side`'s units on sim. Only the outermost order is
  // recorded (an order may give others in turn, which a replay gives again by itself), and only
  // the player's: the General gives his through the same calls.
  start(sim, meta) {
    const rec = { v: 1, meta: { ...meta, t0: new Date().toISOString() }, orders: [], step: 0, paused: { n: 0, seconds: 0, orders: 0 }, speeds: {}, latency: [], done: false };
    let depth = 0;
    for (const name of Replay.ORDERS) {
      const f = sim[name].bind(sim);
      sim[name] = (...args) => {
        const mine = depth === 0 && args[0] && args[0].side === meta.side;
        depth++;
        try {
          if (mine) {
            rec.orders.push([rec.step, name, ...args.map((a) => Replay.pack(sim, a))]);
            if (rec.isPaused) rec.paused.orders++;
          }
          return f(...args);
        } finally { depth--; }
      };
    }
    // Orders the rules give by themselves during a step (a unit charged forming square, say) are
    // not the player's, and a replay gives them again by itself.
    const step = sim.step.bind(sim);
    sim.step = (...a) => { depth++; try { return step(...a); } finally { depth--; } };
    return rec;
  },
  // Units and buildings are recorded by their ids; everything else as it is.
  pack(sim, a) {
    if (a && typeof a === 'object' && a.men && a.id !== undefined) return { unit: a.id };
    if (a && typeof a === 'object' && sim.map.buildings.includes(a)) return { building: sim.map.buildings.indexOf(a) };
    return a === undefined ? null : JSON.parse(JSON.stringify(a));
  },
  unpack(sim, a) {
    if (a && typeof a === 'object' && a.unit !== undefined && Object.keys(a).length === 1) return sim.units.find((u) => u.id === a.unit);
    if (a && typeof a === 'object' && a.building !== undefined && Object.keys(a).length === 1) return sim.map.buildings[a.building];
    return a === null ? undefined : a;
  },
  // Gives the orders recorded before step n (called before the step is taken).
  apply(sim, rec, n, from) {
    let i = from;
    while (i < rec.orders.length && rec.orders[i][0] === n) {
      const [, name, ...args] = rec.orders[i++];
      sim[name](...args.map((a) => Replay.unpack(sim, a)));
    }
    return i;
  },
  finish(rec, sim) {
    if (rec.done) return;
    rec.done = true;
    const xs = rec.latency.slice().sort((a, b) => a - b), q = (p) => (xs.length ? +xs[Math.min(xs.length - 1, Math.floor(p * xs.length))].toFixed(3) : null);
    rec.generalLatencyMs = { p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1), updates: xs.length };
    delete rec.latency;
    rec.result = { winner: sim.over ? sim.over.winner : null, why: sim.over ? sim.over.why : null, t: +sim.time.toFixed(2), steps: rec.step, strength: [sim.strength(0), sim.strength(1)].map((v) => +v.toFixed(4)), objectives: [0, 1].map((s) => sim.map.objectives.filter((o) => o.owner === s).length) };
  },
};

'use strict';
// Player-facing views of the Generals' thinking (slice 1):
//   Director        scored shot director for Watch/Follow mode with smooth critical damping
//   Despatch        persistent battle log (game.log), deterministic period-prose translator,
//                   and top-centre phase banner
//   BattleRecorder  compact 5-second battle recorder into game.record for the after-battle atlas
//
// Strictly read-only on Sim and General: never mutates sim state, never calls sim.rand(),
// and never alters General timing or decisions.

const SIDE_ADJ = ['French', 'British'];
const RECORD_FORMS = ['line', 'column', 'square', 'skirmish', 'deployed', 'limbered', 'wall'];

// The game's 5x7 pixel font covers ASCII 32..122 (' ' through 'z'). Keep every string inside it.
function cleanAscii(s) {
  return String(s || '')
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\|/g, '/')
    .replace(/[^\x20-\x7a]/g, '');
}

function fmtClock(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

// ---------------------------------------------------------------------------
// Director camera
// ---------------------------------------------------------------------------
class Director {
  constructor(game) {
    this.g = game;
    this.reset();
  }
  reset() {
    this.vx = 0;
    this.vz = 0;
    this.cur = null;
    this.resAt = new Map();       // side -> sim.time when reserve first seen committed
    this.seenFeint = new Map();   // key -> { shown } real seconds spent showing this feint
    this.manual = null;           // { x, z } one-shot smooth pan from clicking a log entry
    this.lastZoomT = -99;
    this.zoomClock = 0;
  }
  stopMotion() {
    this.vx = 0;
    this.vz = 0;
    this.manual = null;
  }
  panTo(x, z) {
    this.manual = { x, z };
  }
  // Read-only observation called each sim step so event ages stay accurate even under fastForward.
  observe(sim, ai) {
    if (!sim || !ai) return;
    for (const G of ai) {
      if (!G) continue;
      const r = G.resU;
      if (r && !r.gone && r.ai && r.ai.committed) {
        if (!this.resAt.has(G.side)) this.resAt.set(G.side, sim.time);
      }
    }
  }
  // Evaluates every candidate shot purely from read-only sim + General state.
  candidates() {
    const g = this.g, sim = g.sim, ai = g.ai || [];
    if (!sim) return [];
    const now = sim.time, out = [];

    // 1. Highest priority: cavalry charging a square still forming.
    for (const u of sim.units) {
      if (u.gone || u.routing || u.cat !== 'cav' || u.order !== 'charge') continue;
      const t = u.tgt;
      if (!t || t.gone) continue;
      if (t.form === 'square' && t.formT > 0) {
        out.push({
          key: 'cavsq:' + u.id + ':' + t.id,
          kind: 'cav-square',
          prio: 105,
          hold: 7.5,
          zoom: 3,
          x: u.x * 0.35 + t.x * 0.65,
          z: u.z * 0.35 + t.z * 0.65,
        });
      }
    }

    // 2. Guard / reserve just committed.
    for (const G of ai) {
      const r = G && G.resU;
      if (!r || r.gone || r.routing || !r.ai || !r.ai.committed) continue;
      if (!this.resAt.has(G.side)) this.resAt.set(G.side, now);
      const age = now - this.resAt.get(G.side);
      if (age >= 0 && age < 14) {
        const gx = r.goal ? r.x * 0.72 + r.goal.x * 0.28 : r.x;
        const gz = r.goal ? r.z * 0.72 + r.goal.z * 0.28 : r.z;
        out.push({
          key: 'guard:' + G.side,
          kind: 'guard',
          prio: 96,
          hold: 8.5,
          zoom: 2,
          x: gx,
          z: gz,
        });
      }
    }

    // 3. Active counter-stroke (G.ctr).
    for (const G of ai) {
      if (!G || !G.ctr || !G.ctr.o) continue;
      const o = G.ctr.o, age = now - (G.ctr.t0 || 0);
      let sx = 0, sz = 0, n = 0;
      for (const u of sim.units) {
        if (u.gone || u.routing || u.side !== G.side || u.goal !== o) continue;
        if (u === G.resU || (u.ai && u.ai.slot && u.ai.slot.ctr)) { sx += u.x; sz += u.z; n++; }
      }
      const x = n ? o.x * 0.72 + (sx / n) * 0.28 : o.x;
      const z = n ? o.z * 0.72 + (sz / n) * 0.28 : o.z;
      out.push({
        key: 'ctr:' + G.side + ':' + o.name,
        kind: 'counter',
        prio: age < 16 ? 92 : 85,
        hold: 9,
        zoom: 2,
        x,
        z,
      });
    }

    // 4. Assault about to launch (or just launched / exploiting), turning brigade ready, feint.
    for (const G of ai) {
      if (!G) continue;
      const op = G.op;
      if (op && op.o) {
        const o = op.o;
        const assaultCentroid = () => {
          let ax = 0, az = 0, n = 0;
          for (const u of sim.units) {
            if (u.gone || u.routing || u.side !== G.side || u.cat !== 'inf' || u.goal !== o) continue;
            if (u.ai && (u.ai.role === 'assault' || u.ai.role === 'turn')) { ax += u.x; az += u.z; n++; }
          }
          return n ? [o.x * 0.65 + (ax / n) * 0.35, o.z * 0.65 + (az / n) * 0.35] : [o.x, o.z];
        };

        if (op.phase === 'prepare' && !G.deploying) {
          const age = now - (op.t0 || 0);
          const rem = (op.prepT || 0) - age;
          const R = op.reqs || {};
          const oddsOk = R.odds === 'met';
          const stagedOk = R.staged === 'met' || R.staged === 'dropped';
          const turnOk = !R.turn || R.turn !== 'pending';
          const gunsSoon = R.guns === 'met' || R.guns === 'dropped' || rem <= 15;
          if (oddsOk && stagedOk && turnOk && gunsSoon && rem <= 18) {
            const p = assaultCentroid();
            out.push({
              key: 'op:' + G.side + ':' + o.name,
              kind: 'anticipate-assault',
              prio: 82,
              hold: 9,
              zoom: 2,
              x: p[0],
              z: p[1],
            });
          } else if (op.feint && now < (op.feintT || 0)) {
            const fk = G.side + ':' + Math.round(op.t0 || 0);
            const st = this.seenFeint.get(fk);
            const shown = st ? st.shown : 0;
            if (shown < 6.5 && (op.feintT - now) > 4) {
              out.push({
                key: 'feint:' + fk,
                kind: 'feint',
                feintKey: fk,
                prio: 74,
                hold: 6.5,
                zoom: 2,
                x: op.feint.x,
                z: op.feint.z,
              });
            } else {
              out.push({
                key: 'real:' + fk,
                kind: 'real-effort',
                prio: 71,
                hold: 8,
                zoom: 2,
                x: o.x,
                z: o.z,
              });
            }
          }
        } else if (op.phase === 'assault' && now - (op.t1 || 0) < 18) {
          const p = assaultCentroid();
          out.push({
            key: 'op:' + G.side + ':' + o.name,
            kind: 'assault',
            prio: 84,
            hold: 9.5,
            zoom: 2,
            x: p[0],
            z: p[1],
          });
        } else if (op.phase === 'exploit' && now - (op.t2 || 0) < 14) {
          out.push({
            key: 'op:' + G.side + ':' + o.name,
            kind: 'exploit',
            prio: 83,
            hold: 8.5,
            zoom: 2,
            x: o.x,
            z: o.z,
          });
        }
      }

      // 5. Turning brigade 'ready' (or just launching its flank attack).
      if (G.brigades && G.brigades.length) {
        for (const B of G.brigades) {
          if (!B || B.task !== 'turn' || B.state === 'done') continue;
          const live = B.live;
          if (!live || !live.length) continue;
          if (B.state === 'ready' || (B.state === 'attack' && now - (B.since || 0) < 14)) {
            let bx = 0, bz = 0;
            for (const u of live) { bx += u.x; bz += u.z; }
            bx /= live.length; bz /= live.length;
            const x = B.o ? bx * 0.72 + B.o.x * 0.28 : bx;
            const z = B.o ? bz * 0.72 + B.o.z * 0.28 : bz;
            out.push({
              key: 'turn:' + G.side + ':' + Math.round(B.t0 || 0),
              kind: 'turn-ready',
              prio: B.state === 'attack' ? 80 : 78,
              hold: 8,
              zoom: 2,
              x,
              z,
            });
          }
        }
      }
    }

    // 6. Tactical fallback: cavalry charge, melee cluster, or hottest combat cluster.
    let bestCav = null, cavScore = 0;
    for (const u of sim.units) {
      if (u.gone || u.routing || u.cat !== 'cav' || u.order !== 'charge' || !u.tgt || u.tgt.gone) continue;
      const sc = u.alive;
      if (sc > cavScore) { cavScore = sc; bestCav = u; }
    }
    if (bestCav) {
      out.push({
        key: 'cav:' + bestCav.id,
        kind: 'charge',
        prio: 62,
        hold: 7,
        zoom: 3,
        x: (bestCav.x + bestCav.tgt.x) * 0.5,
        z: (bestCav.z + bestCav.tgt.z) * 0.5,
      });
    }

    // Hottest cluster (avoids averaging two distant flanks into empty ground).
    let hotU = null, hotW = 0;
    const active = [];
    for (const u of sim.units) {
      if (u.gone || u.routing) continue;
      const k = u.melee ? 4 : u.order === 'charge' ? 3 : u.tgt ? 1 + u.heat * 3 : 0;
      if (!k) continue;
      active.push([u, k]);
    }
    if (active.length) {
      for (const [u] of active) {
        let lw = 0;
        for (const [v, kv] of active) if (dist2(u.x, u.z, v.x, v.z) < 70 * 70) lw += kv;
        if (lw > hotW) { hotW = lw; hotU = u; }
      }
      let sx = 0, sz = 0, w = 0, hasMelee = false;
      for (const [v, kv] of active) {
        if (dist2(hotU.x, hotU.z, v.x, v.z) < 75 * 75) {
          sx += v.x * kv; sz += v.z * kv; w += kv;
          if (v.melee) hasMelee = true;
        }
      }
      if (w > 0) {
        out.push({
          key: hasMelee ? 'melee' : 'heat',
          kind: hasMelee ? 'melee' : 'heat',
          prio: hasMelee ? 54 : 35,
          hold: 7.5,
          zoom: hasMelee ? 3 : 2,
          x: sx / w,
          z: sz / w,
        });
      }
    }

    // Opening / quiet field fallback.
    let quiet = null;
    for (const G of ai) if (G && G.op && G.op.o) { quiet = G.op.o; break; }
    if (quiet) {
      out.push({ key: 'quiet-op:' + quiet.name, kind: 'opening', prio: 20, hold: 8, zoom: 2, x: quiet.x, z: quiet.z });
    } else {
      let sx = 0, sz = 0, n = 0;
      for (const u of sim.units) if (!u.gone) { sx += u.x; sz += u.z; n++; }
      if (n) out.push({ key: 'centroid', kind: 'centroid', prio: 10, hold: 8, zoom: 2, x: sx / n, z: sz / n });
    }
    return out;
  }

  // Chooses or holds the shot and returns [x, z] for the camera to target.
  pick(dt, paused) {
    const g = this.g;
    // If the player explicitly selected unit(s), follow them as before.
    const sel = g.ui ? [...g.ui.sel].filter((u) => !u.gone) : [];
    if (sel.length) {
      let sx = 0, sz = 0;
      for (const u of sel) { sx += u.x; sz += u.z; }
      this.cur = null;
      return [sx / sel.length, sz / sel.length];
    }

    const stepDt = paused ? 0 : dt;
    this.zoomClock += stepDt;
    if (this.cur) {
      this.cur.age += stepDt;
      if (this.cur.feintKey) {
        let st = this.seenFeint.get(this.cur.feintKey);
        if (!st) { st = { shown: 0 }; this.seenFeint.set(this.cur.feintKey, st); }
        st.shown += stepDt;
      }
    }

    const list = this.candidates();
    if (!list.length) return null;
    let best = list[0];
    for (let i = 1; i < list.length; i++) if (list[i].prio > best.prio) best = list[i];

    if (this.cur) {
      const same = list.find((c) => c.key === this.cur.key);
      if (same) {
        this.cur.x = same.x;
        this.cur.z = same.z;
        this.cur.prio = same.prio;
        this.cur.zoom = same.zoom;
      }
      // Interrupt early only on a strictly higher-priority event; otherwise hold 6-10s.
      const interrupt = best.key !== this.cur.key && best.prio >= this.cur.prio + 10;
      const expired = this.cur.age >= this.cur.hold || (!same && this.cur.age >= 6);
      if (interrupt || (expired && best.key !== this.cur.key)) {
        this.cur = { ...best, age: 0 };
        this.maybeZoom(best.zoom);
      } else if (expired) {
        this.cur.age = 0;
      }
    } else {
      this.cur = { ...best, age: 0 };
      this.maybeZoom(best.zoom);
    }
    return [this.cur.x, this.cur.z];
  }

  maybeZoom(wantPixelIdx) {
    const g = this.g;
    if (!g.autoZoom || !Number.isFinite(wantPixelIdx)) return;
    if (this.zoomClock - this.lastZoomT < 6) return;
    const Z = g.zooms();
    const idx = g.pixel ? clamp(wantPixelIdx, 1, Z.length - 2) : clamp(wantPixelIdx + 1, 1, Z.length - 2);
    if (idx !== g.zi) {
      g.setZoom(idx);
      this.lastZoomT = this.zoomClock;
    }
  }

  // Exact analytical critically damped spring pan toward (tx, tz). Never touches cam.yaw.
  dampTo(c, tx, tz, dt, omega = 2.2) {
    if (dt <= 0) return;
    const f = Math.exp(-omega * dt);
    const dx = c.x - tx, dz = c.z - tz;
    const nx = (dx + (this.vx + omega * dx) * dt) * f;
    const nz = (dz + (this.vz + omega * dz) * dt) * f;
    this.vx = (this.vx - omega * (this.vx + omega * dx) * dt) * f;
    this.vz = (this.vz - omega * (this.vz + omega * dz) * dt) * f;
    c.x = tx + nx;
    c.z = tz + nz;
  }

  // Drives either a one-shot manual log pan or the Watch/Follow director.
  step(dt) {
    const g = this.g, c = g.cam;
    if (this.manual) {
      this.dampTo(c, this.manual.x, this.manual.z, dt, 3.8);
      if (Math.hypot(c.x - this.manual.x, c.z - this.manual.z) < 0.8 && Math.hypot(this.vx, this.vz) < 1) {
        c.x = this.manual.x; c.z = this.manual.z;
        this.stopMotion();
      }
      return;
    }
    if (!g.follow || g.mode !== 'battle') return;
    const tgt = this.pick(dt, g.paused);
    if (tgt) this.dampTo(c, tgt[0], tgt[1], dt, 2.2);
  }
}

// ---------------------------------------------------------------------------
// Despatch log, deterministic translator, and phase banner
// ---------------------------------------------------------------------------
class Despatch {
  constructor(game) {
    this.g = game;
    this.reset();
  }
  reset() {
    this.entries = [];
    this.banner = null;       // { text, side, t, dur, prio }
    this.genState = new Map();
    this.brigSeen = new WeakMap();
    this.brigState = new WeakMap();
    this.recentTags = [];     // [{ t, side, tag }] to dedup sim.news vs journal on same tick
    this.seenHead = null;     // latest entry timestamp for subtle highlight
  }

  // Best world coordinate (x, z) for a side/objective/text so clicking any log entry pans there.
  locate(side, objName, text) {
    const sim = this.g.sim;
    if (!sim) return [0, 0];
    const objs = sim.map.objectives;
    if (objName && objName !== '-') {
      const o = objs.find((q) => q.name === objName);
      if (o) return [Math.round(o.x), Math.round(o.z)];
    }
    if (text) {
      // Match a unit mentioned by name first (most specific).
      for (const u of sim.units) {
        if (u.name && text.includes(u.name)) return [Math.round(u.x), Math.round(u.z)];
      }
      // Then match an objective mentioned by name.
      for (const o of objs) {
        if (o.name && text.includes(o.name)) return [Math.round(o.x), Math.round(o.z)];
      }
    }
    const G = (this.g.ai || []).find((q) => q && q.side === side);
    if (G && G.ctr && G.ctr.o) return [Math.round(G.ctr.o.x), Math.round(G.ctr.o.z)];
    if (G && G.op && G.op.o) return [Math.round(G.op.o.x), Math.round(G.op.o.z)];
    // Army centroid fallback.
    let sx = 0, sz = 0, n = 0;
    for (const u of sim.units) if (!u.gone && (side < 0 || u.side === side)) { sx += u.x; sz += u.z; n++; }
    if (n) return [Math.round(sx / n), Math.round(sz / n)];
    return [Math.round(sim.map.W / 2), Math.round(sim.map.H / 2)];
  }

  add(side, title, x, z, tag) {
    const sim = this.g.sim;
    const t = sim ? Math.round(sim.time) : 0;
    const clean = cleanAscii(title).trim();
    if (!clean) return null;
    // Suppress identical back-to-back entries for the same side within 5s.
    for (let i = this.entries.length - 1; i >= 0 && i >= this.entries.length - 6; i--) {
      const e = this.entries[i];
      if (t - e.t > 5) break;
      if (e.side === side && e.title === clean) return null;
    }
    const loc = Number.isFinite(x) && Number.isFinite(z) ? [Math.round(x), Math.round(z)] : this.locate(side, null, clean);
    const entry = { t, side, title: clean, x: loc[0], z: loc[1] };
    this.entries.push(entry);
    if (this.entries.length > 300) this.entries.shift();
    if (tag) {
      this.recentTags.push({ t, side, tag });
      if (this.recentTags.length > 32) this.recentTags.shift();
    }
    return entry;
  }

  hasRecentTag(side, tag, t) {
    for (let i = this.recentTags.length - 1; i >= 0; i--) {
      const r = this.recentTags[i];
      if (t - r.t > 3) break;
      if (r.side === side && r.tag === tag) return true;
    }
    return false;
  }

  setBanner(side, text, prio = 2, dur = 6.5) {
    const clean = cleanAscii(text).trim();
    if (!clean) return;
    if (this.banner && this.banner.t < 1.2 && this.banner.prio > prio) return;
    this.banner = { text: clean, side, t: 0, dur, prio };
  }

  tickBanner(dt) {
    if (!this.banner) return;
    this.banner.t += dt;
    if (this.banner.t >= this.banner.dur) this.banner = null;
  }

  // Deterministic translator for General.journal entries [t, objName, what, detail].
  translateJournal(side, item) {
    const obj = item[1], what = item[2], detail = String(item[3] || '');
    const place = obj && obj !== '-' ? obj : 'the objective';
    if (what === 'put off') {
      if (detail.includes('stalled')) return { title: `Assault on ${place} put off: preparation stalled`, tag: 'putoff' };
      return { title: `Assault on ${place} put off: enemy too strong`, tag: 'putoff' };
    }
    if (what === 'assault') {
      const formWord = side === 0 ? 'columns' : 'lines';
      if (detail.includes('defence shaken')) return { title: `Assault on ${place}: defence shaken`, tag: 'assault' };
      if (detail.includes('nearly empty')) return { title: `Advance on ${place}: ground lightly held`, tag: 'assault' };
      return { title: `Assault on ${place}: ${formWord} go in`, tag: 'assault' };
    }
    if (what === 'guns' && detail.startsWith('met')) {
      return { title: `Guns telling on ${place}: defenders shaken`, tag: 'guns-met' };
    }
    if (what === 'staged' && detail.startsWith('met')) {
      return { title: `Assault ${side === 0 ? 'columns' : 'lines'} staged before ${place}`, tag: 'staged-met' };
    }
    if (what === 'turn') {
      if (detail.includes('no open flank')) return { title: `No open flank at ${place}; frontal effort`, tag: 'turn-none' };
      return null; // brigade journal & sim.news report the rest with richer names
    }
    if (what === 'expect') {
      if (detail.includes('off course')) {
        return { title: obj && obj !== '-' ? `Plan off course at ${place}: heavy losses` : 'Battle off course: losses above reckoning', tag: 'offcourse' };
      }
      return null;
    }
    if (what === 'episode') {
      if (detail.includes('he took the bait')) return { title: 'Feint succeeded: enemy took the bait', tag: 'feint-ok' };
      if (detail.includes('he was not deceived')) return { title: 'Feint failed: enemy not deceived', tag: 'feint-no' };
      if (detail.startsWith('episode: reinforce')) return { title: 'Staff notes: enemy reinforcing threats', tag: 'ep-reinf' };
      if (detail.startsWith('episode: counter')) return { title: 'Staff notes: enemy counter-attacking', tag: 'ep-ctr' };
      return null;
    }
    if (what === 'plan') {
      if (detail.includes('a place has changed hands')) return { title: 'Staff reassesses: objective changed hands', tag: 'reassess' };
      if (detail.includes('one of his units has broken')) return { title: 'Staff reassesses: enemy battalion broke', tag: 'reassess' };
      if (detail.startsWith('changed in hand')) return { title: `Orders revised against ${place}`, tag: 'plan-rev' };
      return null;
    }
    if (what === 'counter') {
      if (detail.startsWith('over after')) {
        const m = detail.match(/at (.+)$/);
        return { title: `Counter-stroke at ${m ? m[1] : place} concluded`, tag: 'ctr-end' };
      }
      return null; // counter start is reported with Guard name in sim.news
    }
    return null;
  }

  // Deterministic translator for Brigade.journal entries [t, state, text].
  translateBrigade(B, item) {
    const state = item[1], text = String(item[2] || '');
    const place = B && B.o ? B.o.name : 'the flank';
    const flank = B && B.flank < 0 ? 'west' : 'east';
    if (state === 'hold') return { title: `Turning column holds ${flank} flank of ${place}`, tag: 'brig-hold' };
    if (state === 'assemble') return { title: `Turning column marches round ${place} (${flank})`, tag: 'brig-asm', raw: text };
    if (state === 'ready') return { title: `Turning column ready on ${place} ${flank} flank`, tag: 'brig-ready', raw: text };
    if (state === 'attack') return { title: `Turning column strikes ${place} flank`, tag: 'brig-atk', raw: text };
    if (state === 'withdraw') {
      let reason = 'called off';
      if (text.includes('is too badly hurt')) reason = 'is too worn to continue';
      else if (text.includes('has been met by the enemy')) reason = 'finds its flank blocked';
      else if (text.includes('is too slow')) reason = 'misses its assembly deadline';
      return { title: `Turning column at ${place} ${reason}`, tag: 'brig-wd', raw: text };
    }
    if (state === 'done' && text) return { title: 'Turning column rejoins the line', tag: 'brig-done', raw: text };
    return null;
  }

  // Deterministic translator for sim.news lines into terse period prose.
  translateNews(side, raw, t) {
    const s = String(raw || '').trim();
    if (!s) return null;
    if (/^the attack on .+ is put off$/i.test(s) && this.hasRecentTag(side, 'putoff', t)) return null;
    if (/^(columns forward against|advances on) /i.test(s) && this.hasRecentTag(side, 'assault', t)) return null;
    if (/^finds the battle is not going as he expected$/i.test(s) && this.hasRecentTag(side, 'offcourse', t)) return null;
    if (/turning column|march round the enemy's/i.test(s) && (
      this.hasRecentTag(side, 'brig-asm', t) || this.hasRecentTag(side, 'brig-ready', t) ||
      this.hasRecentTag(side, 'brig-atk', t) || this.hasRecentTag(side, 'brig-wd', t) ||
      this.hasRecentTag(side, 'brig-done', t)
    )) return null;

    let m;
    if ((m = s.match(/^the guns open on (.+)$/i))) return `Guns open on ${m[1]}`;
    if ((m = s.match(/^skirmishers forward against (.+)$/i))) return `Skirmishers advance on ${m[1]}`;
    if (/^goes over to the defensive$/i.test(s)) return 'Shifts to the defensive';
    if (/^goes over to the attack$/i.test(s)) return 'Goes over to the attack';
    if (/^the army has deployed$/i.test(s)) return 'Army deployed in order of battle';
    if ((m = s.match(/^(.+) is taken$/i))) return `${m[1]} carried`;
    if ((m = s.match(/^the enemy at (.+) is giving way$/i))) return `Defence giving way at ${m[1]}`;
    if ((m = s.match(/^the attack on (.+) is beaten off$/i))) return `Assault on ${m[1]} repulsed`;
    if ((m = s.match(/^the attack on (.+) has stalled$/i))) return `Assault on ${m[1]} stalled`;
    if ((m = s.match(/^the attack on (.+) is put off$/i))) return `Assault on ${m[1]} put off`;
    if ((m = s.match(/^columns forward against (.+)$/i))) return `Assault columns advance on ${m[1]}`;
    if ((m = s.match(/^advances on (.+)$/i))) return `Advances on ${m[1]}`;
    if ((m = s.match(/^counter-attacks at (.+) with (.+)$/i))) return `Counter-stroke at ${m[1]} with ${m[2]}`;
    if ((m = s.match(/^counter-attacks at (.+)$/i))) return `Counter-stroke launched at ${m[1]}`;
    if ((m = s.match(/^resolves to hold what he has$/i))) return 'Resolves to hold present ground';
    if ((m = s.match(/^resolves to hold, ready to counter-attack at (.+)$/i))) return `Holds ground; counter-stroke poised at ${m[1]}`;
    if ((m = s.match(/^resolves to fix (.+) and turn its (western|eastern) flank$/i))) return `Plan: fix ${m[1]}, turn ${m[2]} flank`;
    if ((m = s.match(/^resolves to make a show at (.+) and strike at (.+)$/i))) return `Plan: feint at ${m[1]}, strike ${m[2]}`;
    if ((m = s.match(/^resolves to storm (.+)$/i))) return `Plan: storm ${m[1]}`;
    if ((m = s.match(/^(.+) move up to relieve (.+)$/i))) return `${m[1]} relieve ${m[2]}`;
    if ((m = s.match(/^(.+) wheel to meet (.+) on the flank$/i))) return `${m[1]} wheel against ${m[2]}`;
    if ((m = s.match(/^(.+) sent to guard the guns$/i))) return `${m[1]} escort the battery`;
    if ((m = s.match(/^(.+) fall back to re-form$/i))) return `${m[1]} retire to re-form`;
    if ((m = s.match(/^(.+) drawn into the fight$/i))) return `${m[1]} drawn into the fight`;
    if ((m = s.match(/^(.+) hold (.+) in square for the guns$/i))) return `${m[1]} pin ${m[2]} in square`;
    if (/^finds the battle is not going as he expected$/i.test(s)) return 'Plan off course: battle defies reckoning';
    // Fallback: capitalize first letter cleanly.
    return s[0].toUpperCase() + s.slice(1);
  }

  // Polls General journals, brigade journals, sim.news, and phase transitions (read-only on G & B).
  poll(sim, ai) {
    if (!sim) return;
    const now = Math.round(sim.time);

    for (const G of (ai || [])) {
      if (!G) continue;
      const side = G.side;
      let st = this.genState.get(side);
      if (!st) {
        st = {
          lastJ: null,
          opObj: null,
          opPhase: null,
          resCommitted: !!(G.resU && G.resU.ai && G.resU.ai.committed),
          ctrObj: G.ctr ? G.ctr.o : null,
          ctrT0: G.ctr ? G.ctr.t0 : -1,
        };
        this.genState.set(side, st);
      }

      // 1. General.journal new entries (cursor via object identity, immune to shift() at 300).
      const J = G.journal || [];
      let startIdx = st.lastJ ? J.lastIndexOf(st.lastJ) + 1 : 0;
      if (startIdx < 0) startIdx = 0;
      for (let i = startIdx; i < J.length; i++) {
        const tr = this.translateJournal(side, J[i]);
        if (tr) {
          const loc = this.locate(side, J[i][1], J[i][3]);
          this.add(side, tr.title, loc[0], loc[1], tr.tag);
        }
      }
      if (J.length) st.lastJ = J[J.length - 1];

      // 2. Brigade journals + turning column phase banners.
      for (const B of (G.brigades || [])) {
        if (!B) continue;
        const BJ = B.journal || [];
        const prevRef = this.brigSeen.get(B) || null;
        let bi = prevRef ? BJ.lastIndexOf(prevRef) + 1 : 0;
        if (bi < 0) bi = 0;
        const bloc = () => {
          const l = B.live;
          if (l && l.length) {
            let sx = 0, sz = 0;
            for (const u of l) { sx += u.x; sz += u.z; }
            return [Math.round(sx / l.length), Math.round(sz / l.length)];
          }
          if (B.asm) return [Math.round(B.asm[0]), Math.round(B.asm[1])];
          return B.o ? [Math.round(B.o.x), Math.round(B.o.z)] : this.locate(side, null, null);
        };
        for (let i = bi; i < BJ.length; i++) {
          const tr = this.translateBrigade(B, BJ[i]);
          if (tr) {
            const p = bloc();
            this.add(side, tr.title, p[0], p[1], tr.tag);
          }
        }
        if (BJ.length) this.brigSeen.set(B, BJ[BJ.length - 1]);

        const prevBState = this.brigState.get(B);
        if (B.task === 'turn' && B.state !== prevBState) {
          this.brigState.set(B, B.state);
          const place = B.o ? B.o.name : 'the flank';
          if (B.state === 'assemble') {
            this.setBanner(side, `II. TURNING COLUMN - ${SIDE_ADJ[side]} march on ${place}`, 3, 6.0);
          } else if (B.state === 'attack') {
            this.setBanner(side, `III. FLANK ASSAULT - ${SIDE_ADJ[side]} column strikes ${place}`, 4, 6.5);
          }
        }
      }

      // 3. Phase banner transitions (read-only checks on G.op, G.resU, G.ctr).
      const opObj = G.op && G.op.o ? G.op.o : null;
      const opPhase = G.op ? G.op.phase : null;
      if (opObj && (opObj !== st.opObj || opPhase !== st.opPhase)) {
        if (opPhase === 'prepare') {
          if (G.op.feint) this.setBanner(side, `I. FEINT - ${SIDE_ADJ[side]} show at ${G.op.feint.name}`, 2, 5.5);
          else this.setBanner(side, `I. PREPARATION - ${SIDE_ADJ[side]} guns on ${opObj.name}`, 1, 5.0);
        } else if (opPhase === 'assault') {
          const formWord = side === 0 ? 'columns' : 'lines';
          this.setBanner(side, `III. ASSAULT - ${SIDE_ADJ[side]} ${formWord} on ${opObj.name}`, 4, 7.0);
        } else if (opPhase === 'exploit') {
          this.setBanner(side, `IV. EXPLOITATION - ${SIDE_NAME[side]} presses ${opObj.name}`, 3, 6.5);
        }
      }
      st.opObj = opObj;
      st.opPhase = opPhase;

      const resNow = !!(G.resU && !G.resU.gone && G.resU.ai && G.resU.ai.committed);
      if (resNow && !st.resCommitted) {
        const r = G.resU, place = r.goal ? r.goal.name : (opObj ? opObj.name : 'the line');
        this.setBanner(side, `GUARD COMMITTED - ${r.name} on ${place}`, 5, 7.0);
      }
      st.resCommitted = resNow;

      const ctrObj = G.ctr && G.ctr.o ? G.ctr.o : null;
      const ctrT0 = G.ctr ? G.ctr.t0 : -1;
      if (ctrObj && (ctrObj !== st.ctrObj || ctrT0 !== st.ctrT0)) {
        this.setBanner(side, `COUNTER-STROKE - ${SIDE_NAME[side]} strikes at ${ctrObj.name}`, 5, 7.0);
      }
      st.ctrObj = ctrObj;
      st.ctrT0 = ctrT0;
    }

    // 4. Drain sim.news into persistent game.log (both Watch and Player-vs-AI).
    if (sim.news && sim.news.length) {
      for (const n of sim.news) {
        const title = this.translateNews(n.side, n.text, now);
        if (title) {
          const loc = this.locate(n.side, null, n.text);
          this.add(n.side, title, loc[0], loc[1]);
        }
      }
      sim.news.length = 0;
    }
  }
}

// ---------------------------------------------------------------------------
// Battle recorder (compact 5-second snapshots into game.record for Battle Atlas)
// ---------------------------------------------------------------------------
class BattleRecorder {
  constructor(sim, scenarioId, seed) {
    this.interval = 5;
    this.nextT = 0;
    this.lastT = -1;
    const ft = sim && sim.map && sim.map.cfg ? sim.map.cfg.fort : null;
    this.data = {
      scenario: scenarioId || (sim && sim.map && sim.map.cfg ? sim.map.cfg.id : 'unknown'),
      seed: seed || 0,
      interval: 5,
      breakAt: [ft && ft.side === 0 ? 0.15 : 0.3, ft && ft.side === 1 ? 0.15 : 0.3],
      forms: RECORD_FORMS,
      objs: sim ? sim.map.objectives.map((o) => ({ name: o.name, x: Math.round(o.x), z: Math.round(o.z) })) : [],
      units: sim ? sim.units.map((u) => ({
        id: u.id, side: u.side, name: u.name, type: u.type, cat: u.cat, n0: u.n0,
        guard: (u.type === 'guard' || /Guard/.test(u.kind || u.name || '')) ? 1 : 0,
      })) : [],
      frames: [],
    };
  }
  sample(sim, ai, force = false) {
    if (!sim) return;
    if (!force && sim.time + 1e-6 < this.nextT) return;
    const t = Math.round(sim.time);
    if (force && t === this.lastT) return;
    const objs = sim.map.objectives;
    const uList = [];
    for (const u of sim.units) {
      if (u.gone) continue;
      let fi = RECORD_FORMS.indexOf(u.form);
      if (fi < 0) fi = 0;
      const row = [
        u.id,
        Math.round(u.x),
        Math.round(u.z),
        Math.round(u.dir * 10) / 10,
        fi,
        u.alive,
      ];
      if (u.routing) row.push(1);
      uList.push(row);
    }
    const gList = [0, 1].map((side) => {
      const G = (ai || []).find((q) => q && q.side === side);
      if (!G) return ['player', -1, null, -1, null];
      const opObj = G.op && G.op.o ? objs.indexOf(G.op.o) : -1;
      const opPhase = G.op ? G.op.phase : null;
      const feintObj = G.op && G.op.feint && G.op.phase === 'prepare' && sim.time < (G.op.feintT || Infinity) ? objs.indexOf(G.op.feint) : -1;
      const planKind = G.cplan && G.cplan.plan ? G.cplan.plan.kind : null;
      const ctrObj = G.ctr && G.ctr.o ? objs.indexOf(G.ctr.o) : -1;
      const resC = (G.resU && !G.resU.gone && G.resU.ai && G.resU.ai.committed) ? 1 : 0;
      let turn = 0;
      for (const B of (G.brigades || [])) {
        if (!B || B.task !== 'turn' || B.state === 'done' || !B.asm || !B.o) continue;
        const live = B.live || [];
        let bx = B.rally ? B.rally[0] : B.asm[0], bz = B.rally ? B.rally[1] : B.asm[1];
        if (live.length) {
          bx = 0; bz = 0;
          for (const u of live) { bx += u.x; bz += u.z; }
          bx /= live.length; bz /= live.length;
        }
        const stc = B.state === 'attack' ? 'k' : B.state[0];
        turn = [Math.round(bx), Math.round(bz), Math.round(B.asm[0]), Math.round(B.asm[1]), objs.indexOf(B.o), stc];
        break;
      }
      if (opObj < 0 && ctrObj < 0 && !turn && !resC) {
        return [G.posture || 'offensive', opObj, opPhase, feintObj, planKind];
      }
      let ax = 0, az = 0, an = 0;
      if (opObj >= 0) {
        const tgt = G.op.o;
        for (const u of sim.units) {
          if (u.gone || u.routing || u.side !== side || u.cat !== 'inf' || u.goal !== tgt) continue;
          if (u.ai && u.ai.role === 'assault') { ax += u.x; az += u.z; an++; }
        }
        if (!an) {
          for (const u of sim.units) {
            if (u.gone || u.routing || u.side !== side || u.cat !== 'inf' || u.form === 'skirmish') continue;
            ax += u.x; az += u.z; an++;
          }
        }
      } else if (ctrObj >= 0) {
        const tgt = G.ctr.o;
        for (const u of sim.units) {
          if (u.gone || u.routing || u.side !== side || u.goal !== tgt) continue;
          if (u === G.resU || (u.ai && u.ai.slot && u.ai.slot.ctr)) { ax += u.x; az += u.z; an++; }
        }
        if (!an && G.resU && !G.resU.gone) { ax = G.resU.x; az = G.resU.z; an = 1; }
      }
      const ex = [an ? Math.round(ax / an) : 0, an ? Math.round(az / an) : 0];
      if (resC) ex.push(turn, ctrObj, 1);
      else if (ctrObj >= 0) ex.push(turn, ctrObj);
      else if (turn) ex.push(turn);
      return [G.posture || 'offensive', opObj, opPhase, feintObj, planKind, ex];
    });
    this.data.frames.push({
      t,
      s: [+sim.strength(0).toFixed(2), +sim.strength(1).toFixed(2)],
      o: objs.map((o) => o.owner),
      u: uList,
      g: gList,
    });
    this.lastT = t;
    while (this.nextT <= sim.time + 1e-6) this.nextT += this.interval;
  }
}

'use strict';
// Camera-centred dynamic soundscape director (AudioDirector).
// Maps zoom altitude, viewport focus, unit activity, terrain surfaces, burning buildings,
// waterways, seasons, and battle intensity onto the Sound engine's 4 distance zones and
// persistent bed slots. Strictly read-only on sim state; never calls sim.rand.

const DRUM_CADENCES = {
  fr_march:  'F.t.A.t.F.t.ddA.', // French ordinary step
  fr_charge: 'F.d.F.d.FdddF...', // Pas de charge figure
  gb_quick:  'F.t.t.t.F.t.RRA.', // British quick march
  square:    'RRRRRRRRRRRRA...', // Form square crescendo roll
  rally:     'F.F.F.RRRRA.....', // Rally call
};

class AudioDirector {
  constructor(game, sound) {
    this.g = game;
    this.S = sound;
    this.L = { h: 32 };
    this.zN = 0.5;
    this.clusters = new Map();
    this.volleyCells = new Set();

    // 20x16 coarse battle-intensity grids (16-pace cells on 320x256 fields)
    this.gW = 20; this.gH = 16;
    this.Im = new Float32Array(this.gW * this.gH);
    this.Ic = new Float32Array(this.gW * this.gH);

    // Persistent unit/feature slot assignments with hysteresis
    this.marchSlots = [this._mkMarch(0), this._mkMarch(1), this._mkMarch(2)];
    this.cavSlots = [this._mkCav(0), this._mkCav(1)];
    this.artSlots = [this._mkArt(0), this._mkArt(1)];
    this.meleeSlots = [this._mkMelee(0), this._mkMelee(1)];
    this.fireSlots = [this._mkFire(0), this._mkFire(1)];
    this.projSlots = [this._mkProj(0), this._mkProj(1), this._mkProj(2)];

    this.scoreT = 0;
    this.envT = 0;
    this.calmT = 10;
    this.lastCannonT = -999;
    this.lastConcussT = -999;
    this.nextNatureT = 6;
    this.limberTrack = new WeakMap();
    this.specialCadence = new WeakMap(); // unit -> { pattern, stepsLeft }
    this.fifeNext = new WeakMap();       // unit -> clock time for next fife phrase
    this.slotsInit = false;
  }

  _mkMarch(i) { return { i, u: null, score: 0, ph: 0, lastSlot: -1, pattern: DRUM_CADENCES.fr_march, rollEnd: 0 }; }
  _mkCav(i) { return { i, u: null, score: 0, gait: 'trot', nextTack: 0, nextSnort: 4 + i * 3 }; }
  _mkArt(i) { return { i, u: null, score: 0 }; }
  _mkMelee(i) { return { i, u: null, score: 0, nextGrain: 0 }; }
  _mkFire(i) { return { i, b: null, score: 0, stageKey: 'fire_0' }; }
  _mkProj(i) { return { i, obj: null, kind: null, lastR: 999 }; }

  // Virtual listener directly above camera focus at altitude proportional to view half-width.
  listener() {
    const c = this.g.cam;
    const hw = Math.max(12, c.hw || 60);
    this.L.h = clamp(hw * 0.8, 10, 140);
    this.zN = clamp(Math.log(hw / 22) / Math.log(160 / 22), 0, 1);
  }

  locate(x, z) {
    const c = this.g.cam;
    const dx = x - c.x, dz = z - c.z;
    const cy = c.cyaw !== undefined ? c.cyaw : Math.cos(c.yaw || 0);
    const sy = c.syaw !== undefined ? c.syaw : Math.sin(c.yaw || 0);
    const lat = dx * cy - dz * sy;
    const dep = cy * dz + sy * dx;
    const horiz = Math.hypot(lat, dep);
    const h = this.L.h;
    const r = Math.sqrt(horiz * horiz + h * h) + Math.max(0, -dep) * 0.3;
    const hw = Math.max(14, c.hw || 60);
    const vh = Math.max(12, c.vh || hw * 0.8);
    const out = Math.max(0, Math.abs(lat) - hw, Math.abs(dep) - vh);
    const focus = 1 / (1 + out / (0.5 * hw));
    const pan = clamp(lat / (hw * 1.1), -1, 1) * 0.85;
    const zone = r < 30 ? 0 : r < 70 ? 1 : r < 140 ? 2 : 3;
    const spd = Math.max(1, this.g.speed || 1);
    const delay = Math.min(1.4, Math.max(0, horiz - 0.5 * hw) * 3.5 / 343) / spd;
    return { r, pan, focus, zone, delay, horiz };
  }

  gainFor(power, L, alpha = 1) {
    const makeup = Math.sqrt(this.L.h / 18);
    return power * Math.pow(10 / Math.max(L.r, 10), alpha) * L.focus * makeup;
  }

  _gridIdx(x, z) {
    const map = this.g.map;
    if (!map) return -1;
    const gx = clamp(Math.floor((x / map.W) * this.gW), 0, this.gW - 1);
    const gz = clamp(Math.floor((z / map.H) * this.gH), 0, this.gH - 1);
    return gz * this.gW + gx;
  }

  surfaceAt(x, z) {
    const map = this.g.map;
    if (!map) return 'grass';
    const season = map.cfg && map.cfg.season;
    const ci = map.idx ? map.idx(clamp(x, 0, map.W - 1), clamp(z, 0, map.H - 1)) : -1;
    const g = ci >= 0 && map.g ? map.g[ci] : 0;
    if (g === G.WATER) return 'water';
    if (g === G.ROAD || g === G.YARD) return 'road';
    if (season === 'winter') return 'snow';
    if (season === 'desert') return 'sand';
    if (g === G.MUD || g === G.PLOUGH) return 'mud';
    if (g === G.WOOD) return 'wood';
    if (g === G.TALL || g === G.WHEAT) return 'tall';
    if (map.cfg && map.cfg.rain) return 'mud';
    return 'grass';
  }

  _boomSurf(x, z) {
    const s = this.surfaceAt(x, z);
    if (s === 'road' || s === 'mud' || s === 'snow' || s === 'sand') return s;
    return 'earth';
  }

  _apparentWidth(u) {
    const c = this.g.cam;
    if (!u || !c) return 0;
    const lx = Math.cos(u.dir || 0), lz = -Math.sin(u.dir || 0);
    const rx = c.right ? c.right[0] : 1, rz = c.right ? c.right[2] : 0;
    return clamp(Math.abs((u.halfW || 6) * (lx * rx + lz * rz)) / Math.max(14, (c.hw || 50) * 1.1), 0, 0.42);
  }

  // Called once per sim event from Effects.handle(). Buffers muskets for step-level aggregation.
  event(e, stepOff = 0) {
    const S = this.S;
    if (!S || !S.ctx || S.muted || S.hold || !S.bank) return;
    if (this.g.mode === 'end' && e.t !== 'end') return;
    this.listener();
    const now = S.ctx.currentTime;
    const tBase = now + 0.03 + stepOff;

    switch (e.t) {
      case 'musket': {
        const gi = this._gridIdx(e.x, e.z);
        if (gi >= 0) this.Im[gi] = Math.min(40, this.Im[gi] + 1);
        const cx = Math.floor(e.x / 16), cz = Math.floor(e.z / 16);
        const key = `${e.side || 0}:${cx}:${cz}`;
        let cl = this.clusters.get(key);
        if (!cl) { cl = { sx: 0, sz: 0, n: 0, shots: [], stepOff }; this.clusters.set(key, cl); }
        cl.sx += e.x; cl.sz += e.z; cl.n++;
        if (cl.shots.length < 6) cl.shots.push(e);
        return;
      }
      case 'volley': {
        const u = e.u;
        if (!u) return;
        const gi = this._gridIdx(u.x, u.z);
        if (gi >= 0) this.Im[gi] = Math.min(40, this.Im[gi] + (e.n || 8));
        const cx = Math.floor(u.x / 16), cz = Math.floor(u.z / 16);
        this.volleyCells.add(`${u.side || 0}:${cx}:${cz}`);
        this._playVolley(u.x, u.z, e.n || 10, u, tBase);
        return;
      }
      case 'cannon': {
        const gi = this._gridIdx(e.x, e.z);
        if (gi >= 0) this.Ic[gi] = Math.min(25, this.Ic[gi] + (e.big ? 2.2 : 1.5));
        const L = this.locate(e.x, e.z);
        const g = this.gainFor(e.big ? 1.15 : 0.96, L, 0.85);
        if (L.r < 90) this.lastCannonT = this.g.clock;
        if (g < 0.008) return;
        const key = e.big ? (L.zone <= 1 ? 'cannon_big_near' : 'cannon_big_far')
          : (L.zone <= 1 ? 'cannon_near' : 'cannon_far');
        S.playBuf(S.bank.get(key), {
          t: tBase + L.delay, gain: Math.min(1.0, g), pan: L.pan, zone: L.zone,
          cat: 'cannon', prio: g * 1.6, rate: 0.95 + Math.random() * 0.10, echo: 0.38,
        });
        if (L.r < 40 && this.g.mode === 'battle') S.duckBeds(-5.5, 0.35);
        return;
      }
      case 'explosion': {
        const gi = this._gridIdx(e.x, e.z);
        if (gi >= 0) this.Ic[gi] = Math.min(25, this.Ic[gi] + 2.5);
        const L = this.locate(e.x, e.z);
        const g = this.gainFor(1.12, L, 0.85);
        if (L.r < 100) this.lastCannonT = this.g.clock;
        if (g < 0.008) return;
        const surf = this._boomSurf(e.x, e.z);
        const entry = S.bank.get(`boom_${surf}`) || S.bank.get('cannon_near');
        S.playBuf(entry, {
          t: tBase + L.delay, gain: Math.min(1.0, g), pan: L.pan, zone: L.zone,
          cat: 'cannon', prio: g * 1.7, rate: 0.94 + Math.random() * 0.12, echo: 0.42,
        });
        if (L.r < 42 && this.g.mode === 'battle') S.duckBeds(-6.5, 0.40);
        if (L.r < 15 && this.g.mode === 'battle' && this.g.clock - this.lastConcussT > 8) {
          this.lastConcussT = this.g.clock;
          S.concussion();
        }
        return;
      }
      case 'rocketLaunch': {
        const L = this.locate(e.x, e.z);
        const g = this.gainFor(0.75, L, 0.95);
        if (g < 0.008) return;
        S.playBuf(S.bank.get('rocket_launch'), {
          t: tBase + L.delay, gain: Math.min(0.85, g), pan: L.pan, zone: L.zone,
          cat: 'cannon', prio: g * 1.1, rate: 0.92 + Math.random() * 0.16,
        });
        return;
      }
      case 'charge': {
        const u = e.u;
        if (!u) return;
        const L = this.locate(u.x, u.z);
        if (u.cat === 'cav') {
          if (this.g.mode !== 'menu') {
            const g = this.gainFor(0.68, L, 0.95);
            S.playBuf(S.bank.get('trumpet_charge') || S.bank.get('trumpet_advance'), {
              t: tBase + L.delay, gain: Math.min(0.72, g), pan: L.pan, zone: Math.max(1, L.zone),
              cat: 'music', prio: g * 1.5,
            });
          }
        } else {
          // Infantry charge: aggressive drum cadence + national battle cheer/hurrah
          this.specialCadence.set(u, { pattern: u.side === 0 ? DRUM_CADENCES.fr_charge : DRUM_CADENCES.gb_quick, stepsLeft: 32 });
          const g = this.gainFor(0.42, L, 1.1);
          const ck = u.side === 0 ? 'crowd_cheer' : 'crowd_hurrah';
          S.playBuf(S.bank.get(ck), {
            t: tBase + L.delay + 0.08, gain: Math.min(0.45, g), pan: L.pan, zone: Math.max(1, L.zone),
            cat: 'voice', prio: g * 0.7, rate: 0.94 + Math.random() * 0.12,
          });
        }
        return;
      }
      case 'melee':
      case 'contact': {
        const u = e.u;
        if (!u) return;
        const L = this.locate(u.x, u.z);
        const g = this.gainFor(0.48, L, 1.1);
        if (g < 0.01) return;
        const keys = ['clash_steel', 'clash_wood', 'clash_thud'];
        for (let i = 0; i < 4; i++) {
          const k = keys[i % keys.length];
          S.playBuf(S.bank.get(k), {
            t: tBase + L.delay + i * 0.075 + Math.random() * 0.04,
            gain: Math.min(0.55, g * (0.7 + Math.random() * 0.4)),
            pan: clamp(L.pan + (Math.random() - 0.5) * 0.2, -0.85, 0.85),
            zone: L.zone, cat: 'clash', prio: g * 0.75, rate: 0.88 + Math.random() * 0.24,
          });
        }
        return;
      }
      case 'clash': {
        const L = this.locate(e.x, e.z);
        const g = this.gainFor(0.44, L, 1.15);
        if (g < 0.01) return;
        const r = Math.random();
        const k = r < 0.58 ? 'clash_steel' : r < 0.84 ? 'clash_wood' : 'clash_thud';
        S.playBuf(S.bank.get(k), {
          t: tBase + L.delay, gain: Math.min(0.50, g), pan: L.pan, zone: L.zone,
          cat: 'clash', prio: g * 0.7, rate: 0.86 + Math.random() * 0.28,
        });
        return;
      }
      case 'form': {
        const u = e.u;
        if (!u) return;
        if (u.form === 'square') {
          this.specialCadence.set(u, { pattern: DRUM_CADENCES.square, stepsLeft: 16 });
          const L = this.locate(u.x, u.z);
          const g = this.gainFor(0.45, L, 1.05);
          if (g >= 0.01) {
            const surf = this.surfaceAt(u.x, u.z);
            S.playBuf(S.bank.get(`tramp_${surf}_l`) || S.bank.get('tramp_grass_l'), {
              t: tBase + L.delay, gain: Math.min(0.45, g), pan: L.pan, zone: L.zone, cat: 'foley', prio: g * 0.5,
            });
          }
        }
        return;
      }
      case 'rout': {
        const u = e.u;
        if (!u) return;
        this.specialCadence.delete(u);
        const L = this.locate(u.x, u.z);
        const g = this.gainFor(0.44, L, 1.1);
        if (g >= 0.01) {
          S.playBuf(S.bank.get('crowd_panic'), {
            t: tBase + L.delay, gain: Math.min(0.42, g), pan: L.pan, zone: Math.max(1, L.zone),
            cat: 'voice', prio: g * 0.65, rate: 0.94 + Math.random() * 0.12,
          });
          S.playBuf(S.bank.get('imp_musket_drop'), {
            t: tBase + L.delay + 0.05, gain: Math.min(0.35, g * 0.75), pan: L.pan, zone: L.zone,
            cat: 'foley', prio: g * 0.5,
          });
        }
        return;
      }
      case 'rally': {
        const u = e.u;
        if (!u) return;
        this.specialCadence.set(u, { pattern: DRUM_CADENCES.rally, stepsLeft: 16 });
        if (u.cat === 'cav' && this.g.mode !== 'menu') {
          const L = this.locate(u.x, u.z);
          const g = this.gainFor(0.56, L, 0.95);
          S.playBuf(S.bank.get('trumpet_rally'), {
            t: tBase + L.delay, gain: Math.min(0.60, g), pan: L.pan, zone: Math.max(1, L.zone),
            cat: 'music', prio: g * 0.9,
          });
        }
        return;
      }
      case 'order': {
        const u = e.u;
        if (!u || this.zN > 0.45 || this.g.mode !== 'battle') return;
        const L = this.locate(u.x, u.z);
        if (L.r > 42) return;
        const g = this.gainFor(0.24, L, 1.15);
        S.playBuf(S.bank.get('crowd_officer'), {
          t: tBase, gain: Math.min(0.22, g), pan: L.pan, zone: 1,
          cat: 'voice', prio: g * 0.5, rate: 0.9 + Math.random() * 0.2,
        });
        return;
      }
      case 'die': {
        if (e.cat !== 'cav' || this.zN > 0.35) return;
        const L = this.locate(e.x, e.z);
        if (L.r > 32) return;
        const g = this.gainFor(0.28, L, 1.2);
        S.playBuf(S.bank.get('imp_thud'), {
          t: tBase, gain: Math.min(0.28, g), pan: L.pan, zone: L.zone, cat: 'impact', prio: g * 0.4,
        });
        return;
      }
      case 'graze':
      case 'mudspout':
      case 'waterspout':
      case 'masonry':
      case 'splinter':
      case 'collapse':
      case 'treefall':
      case 'leaves':
      case 'hay':
      case 'splash':
      case 'dirt':
      case 'fireStart': {
        if (e.t === 'splash' && this.zN > 0.45) return; // foot splashes near zoom only
        if (e.t === 'dirt' && this.zN > 0.38) return;
        const L = this.locate(e.x, e.z);
        const pwr = e.t === 'collapse' ? 0.95 : e.t === 'treefall' ? 0.78 : e.t === 'waterspout' || e.t === 'mudspout' ? 0.65
          : e.t === 'fireStart' ? 0.62 : e.t === 'graze' || e.t === 'masonry' || e.t === 'splinter' ? 0.56
          : e.t === 'dirt' || e.t === 'splash' ? 0.24 : 0.42;
        const g = this.gainFor(pwr, L, e.t === 'collapse' ? 0.9 : 1.1);
        if (g < 0.009) return;
        const bk = e.t === 'fireStart' ? 'imp_fire_start' : `imp_${e.t}`;
        S.playBuf(S.bank.get(bk), {
          t: tBase + L.delay, gain: Math.min(0.88, g), pan: L.pan, zone: L.zone,
          cat: 'impact', prio: g * 0.85, rate: 0.90 + Math.random() * 0.20,
          echo: e.t === 'collapse' ? 0.25 : 0,
        });
        return;
      }
      case 'end': {
        const over = this.g.sim && this.g.sim.over;
        if (over && over.winner !== undefined) {
          const wUnits = this.g.sim.units.filter((u) => !u.gone && !u.routing && u.side === over.winner);
          let wx = this.g.cam.x, wz = this.g.cam.z;
          if (wUnits.length) {
            wx = wUnits.reduce((s, u) => s + u.x, 0) / wUnits.length;
            wz = wUnits.reduce((s, u) => s + u.z, 0) / wUnits.length;
          }
          const L = this.locate(wx, wz);
          const ck = over.winner === 0 ? 'crowd_cheer' : 'crowd_hurrah';
          S.playBuf(S.bank.get(ck), { t: now + 0.4, gain: 0.34, pan: L.pan, zone: 2, bus: 'amb', cat: 'voice', prio: 10 });
          S.playBuf(S.bank.get(over.winner === 0 ? 'drum_fr_A' : 'drum_gb_A'), { t: now + 0.2, gain: 0.30, pan: L.pan, zone: 2, bus: 'amb', cat: 'music', prio: 10 });
        }
        return;
      }
      default:
    }
  }

  _playVolley(x, z, n, u, tBase) {
    const S = this.S;
    const L = this.locate(x, z);
    const g = this.gainFor(0.84 + Math.min(0.28, n * 0.012), L, 1.05);
    if (g < 0.008) return;
    const sheetKey = n >= 20 ? 'volley_32' : n >= 9 ? 'volley_16' : 'volley_8';
    const sheet = S.bank.get(sheetKey) || S.bank.get('volley_16');
    const spread = u ? this._apparentWidth(u) : 0.12;
    if (sheet) {
      // Spread stereo volley sheet across battalion frontage
      S.playBuf(sheet, {
        t: tBase + L.delay, gain: Math.min(0.88, g), pan: clamp(L.pan - spread * 0.5, -0.85, 0.85),
        zone: L.zone, cat: 'volley', prio: g * 1.25, rate: 0.95 + Math.random() * 0.10, echo: 0.26,
      });
      if (spread > 0.14 && g > 0.12) {
        S.playBuf(sheet, {
          t: tBase + L.delay + 0.025, gain: Math.min(0.65, g * 0.72), pan: clamp(L.pan + spread * 0.65, -0.85, 0.85),
          zone: L.zone, cat: 'volley', prio: g * 1.0, rate: 0.97 + Math.random() * 0.08,
        });
      }
    }
    // Close-up zoom detail: 3-4 individual flintlock musket_near cracks from the closest living men!
    if (L.r < 36 && this.zN < 0.5 && u && u.men) {
      const c = this.g.cam;
      const nearMen = [];
      for (let i = 0; i < u.men.length; i++) {
        const m = u.men[i];
        if (!m.alive) continue;
        const d2 = (m.x - c.x) * (m.x - c.x) + (m.z - c.z) * (m.z - c.z);
        if (nearMen.length < 4) nearMen.push({ m, d2 });
        else {
          let maxI = 0;
          for (let k = 1; k < 4; k++) if (nearMen[k].d2 > nearMen[maxI].d2) maxI = k;
          if (d2 < nearMen[maxI].d2) nearMen[maxI] = { m, d2 };
        }
      }
      for (let i = 0; i < nearMen.length; i++) {
        const m = nearMen[i].m;
        const Lm = this.locate(m.x, m.z);
        const gm = this.gainFor(0.46, Lm, 1.15);
        S.playBuf(S.bank.get('musket_near'), {
          t: tBase + i * 0.022 + Math.random() * 0.045, gain: Math.min(0.52, gm), pan: Lm.pan,
          zone: 0, cat: 'musket', prio: gm * 1.05, rate: 0.93 + Math.random() * 0.14, alignBang: true,
        });
      }
    }
  }

  // Flushes clustered musket events at end of each simStep().
  flush() {
    const S = this.S;
    if (!this.clusters.size) { this.volleyCells.clear(); return; }
    if (!S || !S.ctx || S.muted || S.hold || !S.bank) {
      this.clusters.clear(); this.volleyCells.clear(); return;
    }
    const now = S.ctx.currentTime;
    for (const [key, cl] of this.clusters) {
      if (this.volleyCells.has(key)) continue; // already rendered as an explicit volley sheet
      const cx = cl.sx / cl.n, cz = cl.sz / cl.n;
      const tBase = now + 0.03 + cl.stepOff;
      const L = this.locate(cx, cz);
      if (cl.n >= 5) {
        this._playVolley(cx, cz, cl.n, null, tBase);
        if (L.r < 36 && this.zN < 0.5) {
          for (let i = 0; i < Math.min(3, cl.shots.length); i++) {
            const sh = cl.shots[i];
            const Ls = this.locate(sh.x, sh.z);
            const gs = this.gainFor(0.48, Ls, 1.15);
            S.playBuf(S.bank.get('musket_near'), {
              t: tBase + i * 0.018 + Math.random() * 0.03, gain: Math.min(0.55, gs), pan: Ls.pan,
              zone: 0, cat: 'musket', prio: gs, rate: 0.93 + Math.random() * 0.14, alignBang: true,
            });
          }
        }
      } else {
        const useNear = L.r < 42 && this.zN < 0.55;
        const maxV = useNear ? Math.min(3, cl.shots.length) : 1;
        for (let i = 0; i < maxV; i++) {
          const sh = cl.shots[i];
          const Ls = this.locate(sh.x, sh.z);
          const gs = this.gainFor(useNear ? 0.62 : 0.52, Ls, 1.15) * (0.85 + Math.random() * 0.30);
          if (gs < 0.008) continue;
          const entry = S.bank.get(useNear ? 'musket_near' : 'musket_far');
          S.playBuf(entry, {
            t: tBase + Ls.delay + i * 0.02 + Math.random() * 0.025,
            gain: Math.min(0.74, gs), pan: Ls.pan, zone: Ls.zone,
            cat: 'musket', prio: gs, rate: 0.93 + Math.random() * 0.14, alignBang: useNear,
          });
        }
      }
    }
    this.clusters.clear();
    this.volleyCells.clear();
  }

  _ensureBeds() {
    if (this.slotsInit || !this.S || !this.S.ctx) return;
    const S = this.S;
    S.ensureSlot('wind_body', 'wind_body', 'amb', false, true);
    S.ensureSlot('wind_whistle', 'wind_whistle', 'amb', false, true);
    S.ensureSlot('water', 'water_brook', 'amb', false, true);
    S.ensureSlot('water_swollen', 'water_swollen', 'amb', false, true);
    S.ensureSlot('rain', 'rain_loop', 'amb', false, true);
    S.ensureSlot('din_musket', 'din_musket', 'bed', true, true);
    S.ensureSlot('din_cannon', 'din_cannon', 'bed', true, true);
    S.ensureSlot('din_crowd', 'din_crowd', 'bed', true, true);
    S.ensureSlot('tramp_loop', 'tramp_loop', 'bed', true, true);
    for (let i = 0; i < 3; i++) {
      S.ensureSlot(`drum_roll_fr_${i}`, 'drum_fr_roll', 'music', true, true);
      S.ensureSlot(`drum_roll_gb_${i}`, 'drum_gb_roll', 'music', true, true);
    }
    for (let i = 0; i < 2; i++) {
      for (const g of ['walk', 'trot', 'canter', 'gallop']) {
        S.ensureSlot(`cav_${i}_${g}_thud`, `hoof_${g}_thud`, 'bed', true, true);
        S.ensureSlot(`cav_${i}_${g}_clack`, `hoof_${g}_clack`, 'bed', true, true);
        S.ensureSlot(`cav_${i}_${g}_slosh`, `hoof_${g}_slosh`, 'bed', true, true);
      }
      S.ensureSlot(`cav_${i}_rumble`, 'cav_rumble', 'bed', true, true);
      S.ensureSlot(`art_${i}_rumble`, 'wheel_rumble', 'bed', true, true);
      S.ensureSlot(`art_${i}_grind`, 'wheel_grind', 'bed', true, true);
      S.ensureSlot(`art_${i}_squeal`, 'wheel_squeal', 'bed', true, true);
      S.ensureSlot(`art_${i}_hoof`, 'hoof_trot_thud', 'bed', true, true);
      for (const fk of ['fire_0', 'fire_1', 'fire_2', 'fire_smoulder']) {
        S.ensureSlot(`fire_${i}_${fk}`, fk, 'amb', true, true);
      }
    }
    for (let i = 0; i < 3; i++) {
      S.ensureSlot(`proj_r_${i}`, 'rocket_loop', 'bed', true, true);
      S.ensureSlot(`proj_s_${i}`, 'roundshot_loop', 'bed', true, true);
    }
    this.slotsInit = true;
  }

  // Called every rendered frame after cam.update().
  update(dt, running) {
    const S = this.S;
    if (!S || !S.ctx || S.hold) return;
    S.beginFrame();
    this._ensureBeds();
    S.attachPendingSlots();
    this.listener();

    const sim = this.g.sim, map = this.g.map;
    if (!sim || !map) return;
    const now = S.ctx.currentTime;
    const sdt = running ? dt * (this.g.speed || 1) : 0;

    // 1. Decay battle-intensity grids in sim time (frozen while paused)
    if (sdt > 0) {
      const dec = Math.exp(-sdt / 4.2);
      for (let i = 0; i < this.Im.length; i++) {
        this.Im[i] *= dec;
        this.Ic[i] *= dec;
      }
    }

    // 2. Periodic slot re-scoring (10 Hz) with 1.5x hysteresis & selection bonus
    this.scoreT -= dt;
    if (this.scoreT <= 0) {
      this.scoreT = 0.1;
      this._scoreSlots(sim, map);
    }

    // 3. Periodic environment probe (2 Hz): village slap, woods, seasonal reverb
    this.envT -= dt;
    if (this.envT <= 0) {
      this.envT = 0.5;
      this._probeEnvironment(map);
    }

    // 4. Update all continuous & rhythmic layers
    this._updateMarch(dt, running, now);
    this._updateCavalry(dt, running, now);
    this._updateArtillery(dt, running, now);
    this._updateMelee(dt, running, now);
    this._updateFires(dt, running, sim);
    this._updateProjectiles(dt, running, sim);
    this._updateAmbienceAndDin(dt, running, sim, map, now);
  }

  _selBonus(u) {
    return (this.g.ui && this.g.ui.sel && this.g.ui.sel.has(u)) ? 1.26 : 1.0; // +2 dB
  }

  _assignHysteresis(slots, candidates, keyField = 'u') {
    const used = new Set();
    // Re-score current owners first
    for (const s of slots) {
      const cur = s[keyField];
      const found = cur ? candidates.find((c) => c.obj === cur) : null;
      if (found) { s.score = found.score; used.add(cur); }
      else { s[keyField] = null; s.score = 0; }
    }
    // Sort challengers highest first
    candidates.sort((a, b) => b.score - a.score);
    for (const cand of candidates) {
      if (used.has(cand.obj)) continue;
      // Find empty slot or weakest slot beaten by >= 1.5x
      let target = slots.find((s) => !s[keyField]);
      if (!target) {
        let weak = slots[0];
        for (let i = 1; i < slots.length; i++) if (slots[i].score < weak.score) weak = slots[i];
        if (cand.score > weak.score * 1.5) target = weak;
      }
      if (!target) break;
      if (target[keyField]) used.delete(target[keyField]);
      target[keyField] = cand.obj;
      target.score = cand.score;
      target.lastSlot = -1;
      used.add(cand.obj);
    }
  }

  _scoreSlots(sim, map) {
    const marchC = [], cavC = [], artC = [], meleeC = [], fireC = [];
    for (const u of sim.units) {
      if (u.gone || u.alive <= 0) continue;
      const L = this.locate(u.x, u.z);
      const sel = this._selBonus(u);

      // Limber transition detection for artillery
      if (u.cat === 'art') {
        const prevL = this.limberTrack.get(u) || 0;
        if (u.limberT > 0.2 && prevL <= 0.05 && this.S.bank && !this.g.paused) {
          const g = this.gainFor(0.46, L, 1.05);
          if (g >= 0.01) {
            this.S.playBuf(this.S.bank.get('imp_limber'), {
              gain: Math.min(0.48, g), pan: L.pan, zone: L.zone, cat: 'foley', prio: g * 0.6,
            });
          }
        }
        this.limberTrack.set(u, u.limberT || 0);
      }

      if (u.cat === 'inf' && !u.routing && !u.garrison && (u.form === 'line' || u.form === 'column' || u.form === 'square')) {
        const spec = this.specialCadence.get(u);
        if ((u.curSpeed || 0) > 0.25 || spec) {
          const sc = this.gainFor(1, L, 1.0) * Math.sqrt(u.alive) * sel;
          if (sc > 0.05) marchC.push({ obj: u, score: sc });
        }
      }
      if (u.cat === 'cav' && (u.curSpeed || 0) > 0.45) {
        const sc = this.gainFor(1, L, 1.0) * Math.sqrt(u.alive) * Math.max(0.4, (u.curSpeed || 1) / 6) * sel;
        if (sc > 0.04) cavC.push({ obj: u, score: sc });
      }
      if (u.cat === 'art' && u.form === 'limbered' && (u.curSpeed || 0) > 0.25) {
        const sc = this.gainFor(1, L, 1.05) * sel;
        if (sc > 0.03) artC.push({ obj: u, score: sc });
      }
      if (u.melee) {
        const sc = this.gainFor(1, L, 1.05) * Math.sqrt(u.alive) * sel;
        if (sc > 0.06) meleeC.push({ obj: u, score: sc });
      }
    }
    if (map.buildings) {
      for (const b of map.buildings) {
        if ((b.burn || 0) > 0 || (b.smoulder || 0) > sim.time) {
          const L = this.locate(b.x, b.z);
          const sc = this.gainFor(1, L, 1.1) * ((b.stage || 0) + 1);
          if (sc > 0.04) fireC.push({ obj: b, score: sc });
        }
      }
    }
    this._assignHysteresis(this.marchSlots, marchC, 'u');
    this._assignHysteresis(this.cavSlots, cavC, 'u');
    this._assignHysteresis(this.artSlots, artC, 'u');
    this._assignHysteresis(this.meleeSlots, meleeC, 'u');
    this._assignHysteresis(this.fireSlots, fireC, 'b');
  }

  _nearestEnemyDist(u) {
    let best = 9999;
    const units = this.g.sim.units;
    for (let i = 0; i < units.length; i++) {
      const o = units[i];
      if (o.gone || o.side === u.side || o.alive <= 0) continue;
      const d = Math.hypot(o.x - u.x, o.z - u.z);
      if (d < best) best = d;
    }
    return best;
  }

  _updateMarch(dt, running, now) {
    const S = this.S;
    const spd = this.g.speed || 1;
    let bestTrampGain = 0, bestTrampPan = 0, bestTrampLP = 6000;

    for (const slot of this.marchSlots) {
      const u = slot.u;
      const rFr = `drum_roll_fr_${slot.i}`, rGb = `drum_roll_gb_${slot.i}`;
      if (!running || !u || u.gone || u.routing || this.g.mode === 'end') {
        S.setSlot(rFr, 0, 0, 4000, 1, 0.14);
        S.setSlot(rGb, 0, 0, 4000, 1, 0.14);
        continue;
      }
      const L = this.locate(u.x, u.z);
      const gDrum = this.gainFor(0.46, L, 1.0) * (this._selBonus(u) > 1 ? 1.12 : 1.0);
      const tag = u.side === 0 ? 'fr' : 'gb';

      // Choose authentic cadence pattern (special form/rally override, else French march/charge vs British quick)
      const spec = this.specialCadence.get(u);
      let pat;
      if (spec) pat = spec.pattern;
      else if (u.side === 0) {
        const attacking = u.order === 'charge' || u.order === 'attack' || u.form === 'column' && this._nearestEnemyDist(u) < 120;
        pat = attacking ? DRUM_CADENCES.fr_charge : DRUM_CADENCES.fr_march;
      } else {
        pat = DRUM_CADENCES.gb_quick;
      }
      slot.pattern = pat;

      // Two-clock scheduler: locked to u.stepPh at 1x, real-time tempo at 2x-4x so drums never machine-gun!
      const pacesPerSec = spd === 1
        ? Math.max(0.8, u.curSpeed || 1.7)
        : clamp(u.curSpeed || 1.8, 1.4, 2.45);
      let ph;
      if (spd === 1 && !spec) {
        ph = (u.stepPh || 0) * 2;
      } else {
        slot.ph += dt * pacesPerSec * 2;
        ph = slot.ph;
      }
      if (slot.lastSlot < 0 || Math.abs(ph - slot.lastSlot) > 8) slot.lastSlot = Math.floor(ph);
      let next = slot.lastSlot + 1;
      const horizon = ph + pacesPerSec * 2 * 0.12;
      let rolling = now < slot.rollEnd;

      for (; next < horizon; next++) {
        const t = now + 0.025 + Math.max(0, (next - ph) / (pacesPerSec * 2));
        const code = pat[next & 15];
        if (spec) {
          spec.stepsLeft--;
          if (spec.stepsLeft <= 0) this.specialCadence.delete(u);
        }
        if (gDrum >= 0.01 && code !== '.') {
          // At 3x-4x, play only strong downbeats/flams so tempo stays stately and musical
          if (spd < 3 || code === 'F' || code === 'A' || code === 'R') {
            this._drumStroke(code, tag, t, gDrum, L, pacesPerSec, slot);
            if (code === 'R') rolling = true;
          }
        }
        // Footfall-locked infantry tramp on every whole pace!
        if ((next & 1) === 0 && (u.curSpeed || 0) > 0.25) {
          const gTramp = this.gainFor(0.38, L, 1.12) * Math.min(1.25, Math.sqrt(u.alive / 80));
          if (spd >= 3) {
            if (gTramp > bestTrampGain) { bestTrampGain = gTramp; bestTrampPan = L.pan; bestTrampLP = L.zone === 0 ? 12000 : 4800; }
          } else if (gTramp >= 0.012 && L.zone <= 2) {
            const surf = this.surfaceAt(u.x, u.z);
            const sz = u.alive >= 75 ? 'l' : 's';
            const buf = S.bank.get(`tramp_${surf}_${sz}`) || S.bank.get('tramp_grass_l');
            const sp = u.form === 'line' ? this._apparentWidth(u) : 0;
            S.playBuf(buf, {
              t, gain: Math.min(0.42, gTramp), pan: clamp(L.pan - sp * 0.5, -0.85, 0.85),
              zone: L.zone, cat: 'foley', prio: gTramp * 0.5, rate: 0.94 + Math.random() * 0.12,
            });
            if (sp > 0.16 && gTramp > 0.08) {
              S.playBuf(buf, {
                t: t + 0.015, gain: Math.min(0.32, gTramp * 0.72), pan: clamp(L.pan + sp * 0.55, -0.85, 0.85),
                zone: L.zone, cat: 'foley', prio: gTramp * 0.4, rate: 0.96 + Math.random() * 0.10,
              });
            }
          }
        }
        slot.lastSlot = next;
      }

      // Smooth roll bed for 'R' segments (e.g. forming square / British quick roll)
      const rollGain = (rolling && !S.musicMuted) ? Math.min(0.45, gDrum * 0.95) : 0;
      const rollLP = L.zone === 0 ? 12000 : L.zone === 1 ? 6500 : 2800;
      S.setSlot(rFr, tag === 'fr' ? rollGain : 0, L.pan, rollLP, 1, 0.06);
      S.setSlot(rGb, tag === 'gb' ? rollGain : 0, L.pan, rollLP, 1, 0.06);

      // British fife phrases when marching out of combat at near/mid zoom and speed <= 2!
      if (u.side === 1 && this.g.mode === 'battle' && spd <= 2 && L.zone <= 1 && !spec && (u.curSpeed || 0) > 0.4) {
        const nextF = this.fifeNext.get(u);
        if (nextF === undefined) this.fifeNext.set(u, this.g.clock + 8 + Math.random() * 18);
        else if (this.g.clock >= nextF) {
          this.fifeNext.set(u, this.g.clock + 28 + Math.random() * 28);
          if (this._nearestEnemyDist(u) > 65) {
            const gFife = this.gainFor(0.18, L, 1.2);
            if (gFife >= 0.01) {
              S.playBuf(S.bank.get('fife'), {
                t: now + 0.05, gain: Math.min(0.20, gFife), pan: L.pan, zone: Math.max(1, L.zone),
                cat: 'music', prio: gFife * 0.8,
              });
            }
          }
        }
      }
    }
    S.setSlot('tramp_loop', running && spd >= 3 ? Math.min(0.32, bestTrampGain) : 0, bestTrampPan, bestTrampLP, 1, 0.18);
  }

  _drumStroke(code, tag, t, gain, L, pacesPerSec, slot) {
    const S = this.S;
    if (S.musicMuted) return;
    const rate = 0.97 + Math.random() * 0.06;
    const opt = (g, tm) => ({
      t: tm, gain: Math.min(0.55, g), pan: L.pan, zone: L.zone, cat: 'music', prio: g * 0.9, rate,
    });
    if (code === 'F') {
      S.playBuf(S.bank.get(`drum_${tag}_g`), opt(gain * 0.48, t));
      S.playBuf(S.bank.get(`drum_${tag}_A`), opt(gain * 1.0, t + 0.022));
    } else if (code === 'A') {
      S.playBuf(S.bank.get(`drum_${tag}_A`), opt(gain * 0.92, t));
    } else if (code === 't') {
      S.playBuf(S.bank.get(`drum_${tag}_t`), opt(gain * 0.68, t));
    } else if (code === 'd') {
      const dt = 0.25 / Math.max(0.8, pacesPerSec);
      S.playBuf(S.bank.get(`drum_${tag}_t`), opt(gain * 0.65, t));
      S.playBuf(S.bank.get(`drum_${tag}_t`), opt(gain * 0.58, t + dt));
    } else if (code === 'R') {
      slot.rollEnd = Math.max(slot.rollEnd, t + 0.34);
    }
  }

  _updateCavalry(dt, running, now) {
    const S = this.S;
    const gaits = ['walk', 'trot', 'canter', 'gallop'];
    const nom = { walk: 1.6, trot: 4.5, canter: 7.5, gallop: 10.5 };

    for (const slot of this.cavSlots) {
      const u = slot.u;
      if (!running || !u || u.gone || (u.curSpeed || 0) < 0.35 || this.g.mode === 'end') {
        for (const g of gaits) {
          S.setSlot(`cav_${slot.i}_${g}_thud`, 0, 0, 4000, 1, 0.22);
          S.setSlot(`cav_${slot.i}_${g}_clack`, 0, 0, 4000, 1, 0.22);
          S.setSlot(`cav_${slot.i}_${g}_slosh`, 0, 0, 4000, 1, 0.22);
        }
        S.setSlot(`cav_${slot.i}_rumble`, 0, 0, 200, 1, 0.25);
        continue;
      }
      const L = this.locate(u.x, u.z);
      const v = u.chargeV || u.curSpeed || 2;
      const activeGait = v >= 9.0 ? 'gallop' : v >= 6.5 ? 'canter' : v >= 2.2 ? 'trot' : 'walk';
      const surf = this.surfaceAt(u.x, u.z);
      const isHard = surf === 'road';
      const isWet = surf === 'mud' || surf === 'water';
      const baseG = this.gainFor(0.42, L, 1.05) * Math.min(1.3, Math.sqrt(u.alive / 40));
      const lp = L.zone === 0 ? 12000 : L.zone === 1 ? 5800 : L.zone === 2 ? 2600 : 1200;

      for (const g of gaits) {
        const on = g === activeGait ? 1 : 0;
        const rate = clamp(v / nom[g], 0.84, 1.22);
        S.setSlot(`cav_${slot.i}_${g}_thud`, on * baseG * (isHard ? 0.65 : 1.0), L.pan, lp, rate, 0.24);
        S.setSlot(`cav_${slot.i}_${g}_clack`, on * baseG * (isHard ? 0.85 : 0.0), L.pan, lp, rate, 0.24);
        S.setSlot(`cav_${slot.i}_${g}_slosh`, on * baseG * (isWet ? 0.85 : 0.0), L.pan, lp, rate, 0.24);
      }

      // Ground charge thunder rumble (near & mid zoom)
      const rumbG = (L.zone <= 1 && v >= 5.5) ? this.gainFor(0.56, L, 0.95) * Math.min(1.2, Math.sqrt(u.alive / 45) * (v / 11)) : 0;
      S.setSlot(`cav_${slot.i}_rumble`, Math.min(0.65, rumbG), L.pan, 240, 1, 0.28);

      // Near-zoom bridle/tack jingle, cuirassier armour rattle & horse snorts
      if (L.r < 38 && this.zN < 0.45) {
        slot.nextTack -= dt;
        if (slot.nextTack <= 0) {
          slot.nextTack = (activeGait === 'gallop' ? 0.18 : 0.36) + Math.random() * 0.4;
          const gT = this.gainFor(0.18, L, 1.2);
          const tk = (u.type === 'cuir' && Math.random() < 0.65) ? 'tack_cuirass' : 'tack_jingle';
          S.playBuf(S.bank.get(tk), { gain: Math.min(0.20, gT), pan: L.pan, zone: 0, cat: 'foley', prio: gT * 0.4, rate: 0.9 + Math.random() * 0.2 });
        }
        if (activeGait === 'walk' || activeGait === 'trot') {
          slot.nextSnort -= dt;
          if (slot.nextSnort <= 0) {
            slot.nextSnort = 7 + Math.random() * 9;
            const gS = this.gainFor(0.14, L, 1.2);
            S.playBuf(S.bank.get('tack_snort'), { gain: Math.min(0.16, gS), pan: L.pan, zone: 0, cat: 'foley', prio: gS * 0.35 });
          }
        }
      }
    }
  }

  _updateArtillery(dt, running) {
    const S = this.S;
    for (const slot of this.artSlots) {
      const u = slot.u;
      if (!running || !u || u.gone || u.form !== 'limbered' || (u.curSpeed || 0) < 0.25 || this.g.mode === 'end') {
        S.setSlot(`art_${slot.i}_rumble`, 0, 0, 1000, 1, 0.22);
        S.setSlot(`art_${slot.i}_grind`, 0, 0, 4000, 1, 0.22);
        S.setSlot(`art_${slot.i}_squeal`, 0, 0, 4000, 1, 0.22);
        S.setSlot(`art_${slot.i}_hoof`, 0, 0, 4000, 1, 0.22);
        continue;
      }
      const L = this.locate(u.x, u.z);
      const v = u.curSpeed || 2;
      const g = this.gainFor(0.36, L, 1.05);
      const surf = this.surfaceAt(u.x, u.z);
      const lp = L.zone === 0 ? 10000 : L.zone === 1 ? 4500 : 2000;
      const rate = clamp(v / 2.6, 0.75, 1.35);
      S.setSlot(`art_${slot.i}_rumble`, Math.min(0.40, g), L.pan, 420, rate, 0.22);
      S.setSlot(`art_${slot.i}_grind`, surf === 'road' ? Math.min(0.28, g * 0.75) : 0, L.pan, lp, rate, 0.22);
      S.setSlot(`art_${slot.i}_squeal`, L.zone === 0 ? Math.min(0.08, g * 0.22) : 0, L.pan, lp, 1, 0.35);
      S.setSlot(`art_${slot.i}_hoof`, Math.min(0.24, g * 0.62), L.pan, lp, rate * 0.85, 0.22);
    }
  }

  _updateMelee(dt, running, now) {
    const S = this.S;
    if (!running || this.g.mode === 'end') return;
    for (const slot of this.meleeSlots) {
      const u = slot.u;
      if (!u || u.gone || !u.melee) continue;
      const L = this.locate(u.x, u.z);
      if (L.zone > 2) continue;
      slot.nextGrain -= dt;
      if (slot.nextGrain <= 0) {
        const rate = clamp(Math.sqrt(u.alive) * 1.1, 3, 18);
        slot.nextGrain = (0.4 + Math.random() * 1.2) / rate;
        const g = this.gainFor(0.34, L, 1.15);
        if (g >= 0.01) {
          const r = Math.random();
          const k = r < 0.52 ? 'clash_steel' : r < 0.80 ? 'clash_wood' : 'clash_thud';
          S.playBuf(S.bank.get(k), {
            t: now + 0.01, gain: Math.min(0.38, g),
            pan: clamp(L.pan + (Math.random() - 0.5) * 0.22, -0.85, 0.85),
            zone: L.zone, cat: 'clash', prio: g * 0.65, rate: 0.85 + Math.random() * 0.30,
          });
        }
      }
    }
  }

  _updateFires(dt, running, sim) {
    const S = this.S;
    const keys = ['fire_0', 'fire_1', 'fire_2', 'fire_smoulder'];
    const windMag = typeof WIND !== 'undefined' ? Math.hypot(WIND[0], WIND[1]) : 1.2;
    const gust = 0.85 + 0.25 * clamp(windMag / 1.8, 0, 1.3);
    const pauseScale = running ? 1.0 : 0.32; // -10 dB when paused

    for (const slot of this.fireSlots) {
      const b = slot.b;
      if (!b || ((b.burn || 0) <= 0 && (b.smoulder || 0) <= sim.time)) {
        for (const k of keys) S.setSlot(`fire_${slot.i}_${k}`, 0, 0, 4000, 1, 0.3);
        continue;
      }
      const L = this.locate(b.x, b.z);
      const burning = (b.burn || 0) > 0;
      const activeKey = !burning ? 'fire_smoulder' : `fire_${clamp(b.stage || 0, 0, 2)}`;
      const pwr = burning ? (0.30 + (b.stage || 0) * 0.12) * gust : 0.14;
      const g = this.gainFor(pwr, L, 1.15) * pauseScale;
      const lp = L.zone === 0 ? 11000 : L.zone === 1 ? 5200 : 2200;
      for (const k of keys) {
        S.setSlot(`fire_${slot.i}_${k}`, k === activeKey ? Math.min(0.45, g) : 0, L.pan, lp, 1, 0.28);
      }
    }
  }

  _updateProjectiles(dt, running, sim) {
    const S = this.S;
    if (!running || this.g.mode === 'end') {
      for (let i = 0; i < 3; i++) {
        S.setSlot(`proj_r_${i}`, 0, 0, 4000, 1, 0.12);
        S.setSlot(`proj_s_${i}`, 0, 0, 2000, 1, 0.12);
      }
      return;
    }
    // Nearest rockets (up to 3) with Doppler pitch shift
    const rockets = (sim.rockets || []).map((r) => ({ r, L: this.locate(r.x, r.z) })).sort((a, b) => a.L.r - b.L.r);
    for (let i = 0; i < 3; i++) {
      const slot = this.projSlots[i];
      const item = rockets[i];
      if (!item || item.L.r > 95) {
        S.setSlot(`proj_r_${i}`, 0, 0, 4000, 1, 0.12);
        continue;
      }
      const { r, L } = item;
      const g = this.gainFor(0.44, L, 1.0);
      const vx = Math.sin(r.dir || 0) * (r.v || 60), vz = Math.cos(r.dir || 0) * (r.v || 60);
      const dx = r.x - this.g.cam.x, dz = r.z - this.g.cam.z;
      const d = Math.max(1, Math.hypot(dx, dz));
      const vRad = (vx * dx + vz * dz) / d; // + receding, - approaching
      const doppler = clamp(343 / (343 + vRad * 1.4), 0.80, 1.24);
      const lp = L.zone === 0 ? 11000 : L.zone === 1 ? 5200 : 2400;
      S.setSlot(`proj_r_${i}`, Math.min(0.48, g), L.pan, lp, doppler, 0.06);
    }

    // Nearest close roundshot whirr (near/mid zoom only)
    const shots = this.zN < 0.65
      ? (sim.shots || []).map((s) => ({ s, L: this.locate(s.x, s.z) })).filter((x) => x.L.r < 42).sort((a, b) => a.L.r - b.L.r)
      : [];
    for (let i = 0; i < 3; i++) {
      const item = shots[i];
      if (!item) { S.setSlot(`proj_s_${i}`, 0, 0, 1200, 1, 0.08); continue; }
      const { s, L } = item;
      const g = this.gainFor(0.28, L, 1.2);
      const dx = s.x - this.g.cam.x, dz = s.z - this.g.cam.z;
      const d = Math.max(1, Math.hypot(dx, dz));
      const vRad = ((s.vx || 0) * dx + (s.vz || 0) * dz) / d;
      const doppler = clamp(343 / (343 + vRad * 1.1), 0.82, 1.22);
      S.setSlot(`proj_s_${i}`, Math.min(0.32, g), L.pan, 1600, doppler, 0.05);
    }
  }

  _updateAmbienceAndDin(dt, running, sim, map, now) {
    const S = this.S;
    const season = (map.cfg && map.cfg.season) || 'summer';
    const isRain = !!(map.cfg && map.cfg.rain);
    const windMag = typeof WIND !== 'undefined' ? Math.hypot(WIND[0], WIND[1]) : 1.2;
    const pauseAmb = running ? 1.0 : 0.63; // -4 dB on pause

    // 1. Aerial + seasonal wind (rises with camera altitude zN!)
    const wBase = (0.045 + 0.11 * this.zN) * clamp(windMag / 1.4, 0.5, 1.6) * pauseAmb;
    const wSeason = season === 'winter' ? 1.35 : season === 'desert' ? 1.25 : season === 'wet' ? 1.15 : 1.0;
    S.setSlot('wind_body', Math.min(0.26, wBase * wSeason), 0, 600 + 800 * this.zN, 1, 0.4);
    const whistleOn = season === 'winter' || season === 'desert' || this.zN > 0.55;
    S.setSlot('wind_whistle', whistleOn ? Math.min(0.11, wBase * (season === 'winter' ? 0.55 : 0.28)) : 0, 0, 2600, 1, 0.45);

    // 2. Rain bed (wet map)
    S.setSlot('rain', isRain ? (0.14 - 0.04 * this.zN) * pauseAmb : 0, 0, 6800 - 2200 * this.zN, 1, 0.4);

    // 3. Brook / river water proximity (uses map.waterEdgeD / map.riverD + 3x3 G.WATER sample)
    let waterG = 0;
    const c = this.g.cam;
    const ci = map.idx ? map.idx(clamp(c.x, 0, map.W - 1), clamp(c.z, 0, map.H - 1)) : -1;
    const edgeD = map.waterEdgeD && ci >= 0 ? map.waterEdgeD[ci] : (map.riverD && ci >= 0 ? map.riverD[ci] : 99);
    if (edgeD < 34) {
      waterG = clamp(1 - edgeD / 34, 0, 1) * (1 - this.zN * 0.65) * 0.24 * pauseAmb;
    }
    S.setSlot('water', !isRain ? waterG : 0, 0, 5200 - 2400 * this.zN, 1, 0.35);
    S.setSlot('water_swollen', isRain ? waterG * 1.25 : 0, 0, 4800 - 2200 * this.zN, 1, 0.35);

    // 4. Distant battle din beds (musketry, cannonade, melee crowd) — rise smoothly as you zoom out!
    let M = 0, C = 0, panM = 0, panC = 0;
    const cw = map.W / this.gW, ch = map.H / this.gH;
    for (let gz = 0; gz < this.gH; gz++) {
      for (let gx = 0; gx < this.gW; gx++) {
        const idx = gz * this.gW + gx;
        const im = this.Im[idx], ic = this.Ic[idx];
        if (im < 0.05 && ic < 0.05) continue;
        const L = this.locate((gx + 0.5) * cw, (gz + 0.5) * ch);
        const w = Math.pow(25 / Math.max(L.r, 25), 0.9);
        M += im * w; panM += im * w * L.pan;
        C += ic * w; panC += ic * w * L.pan;
      }
    }
    let meleeSum = 0, panCr = 0;
    for (const u of sim.units) {
      if (u.gone || !u.melee) continue;
      const L = this.locate(u.x, u.z);
      const w = this.gainFor(1, L, 1.05) * Math.sqrt(u.alive / 60);
      meleeSum += w; panCr += w * L.pan;
    }

    if (running && this.g.mode !== 'end') {
      const zScale = 0.32 + 0.68 * this.zN;
      S.setSlot('din_musket', clamp(Math.sqrt(M) * 0.048, 0, 0.42) * zScale, M > 0.01 ? panM / M : 0, 2600 - 900 * this.zN, 1, 1.0);
      S.setSlot('din_cannon', clamp(Math.sqrt(C) * 0.075, 0, 0.46) * zScale, C > 0.01 ? panC / C : 0, 950 - 300 * this.zN, 1, 1.1);
      S.setSlot('din_crowd', clamp(meleeSum * 0.22, 0, 0.28), meleeSum > 0.01 ? panCr / meleeSum : 0, 2600, 1, 0.5);
    } else {
      S.setSlot('din_musket', 0, 0, 1800, 1, 0.16);
      S.setSlot('din_cannon', 0, 0, 800, 1, 0.16);
      S.setSlot('din_crowd', 0, 0, 1800, 1, 0.16);
    }

    // 5. Calm-only countryside life (larks in summer, crickets in summer/evening)
    const intensity = M + C * 2 + meleeSum * 3;
    if (intensity < 0.8 && this.g.clock - this.lastCannonT > 55) this.calmT += dt;
    else this.calmT = 0;
    if (this.calmT > 16 && (season === 'summer' || season === 'evening') && !isRain) {
      this.nextNatureT -= dt;
      if (this.nextNatureT <= 0) {
        this.nextNatureT = 5 + Math.random() * 8;
        const kind = season === 'evening' ? 'calm_cricket' : (Math.random() < 0.55 ? 'calm_lark' : 'calm_cricket');
        const gN = (0.065 + (1 - this.zN) * 0.04) * pauseAmb;
        S.playBuf(S.bank.get(kind), {
          t: now + 0.02, gain: gN, pan: (Math.random() - 0.5) * 1.4, zone: 1, bus: 'amb', cat: 'foley', prio: 0.1,
          rate: 0.92 + Math.random() * 0.16,
        });
      }
    }
  }

  _probeEnvironment(map) {
    const c = this.g.cam;
    const season = (map.cfg && map.cfg.season) || 'summer';
    let nearBld = 0;
    if (map.buildings) {
      for (const b of map.buildings) {
        if (Math.hypot(b.x - c.x, b.z - c.z) < 32) nearBld++;
      }
    }
    let woodHits = 0, samples = 0;
    for (let dz = -18; dz <= 18; dz += 12) {
      for (let dx = -18; dx <= 18; dx += 12) {
        const x = clamp(c.x + dx, 0, map.W - 1), z = clamp(c.z + dz, 0, map.H - 1);
        const ci = map.idx(x, z);
        if (map.g[ci] === G.WOOD) woodHits++;
        samples++;
      }
    }
    const woodFrac = woodHits / Math.max(1, samples);
    const sVal = season === 'evening' ? 1.25 : season === 'wet' ? 0.85 : season === 'winter' ? 0.60 : season === 'desert' ? 0.70 : 1.0;
    const erSeason = season === 'winter' ? 0.72 : season === 'desert' ? 0.45 : 1.0;
    this.S.setEnvironment({
      village: clamp(nearBld * 0.16, 0, 0.52) * (1 - this.zN * 0.6),
      erGain: erSeason * (1 + woodFrac * 0.45),
      valleyGain: sVal * (1 - woodFrac * 0.30),
      valleyLP: season === 'wet' ? 2400 : season === 'winter' ? 3200 : 16000,
    });
  }

  // Non-spatial UI confirmation feedback when issuing orders or pausing
  uiOrder(cat) {
    const S = this.S;
    if (!S || !S.ctx || S.muted || !S.bank) return;
    const now = S.ctx.currentTime;
    if (cat === 'cav') {
      S.playBuf(S.bank.get('ui_cav'), { t: now, gain: 0.14, bus: 'ui', cat: 'ui', prio: 90 });
    } else if (cat === 'art') {
      S.playBuf(S.bank.get('ui_art'), { t: now, gain: 0.15, bus: 'ui', cat: 'ui', prio: 90 });
    } else {
      S.playBuf(S.bank.get('ui_inf'), { t: now, gain: 0.14, bus: 'ui', cat: 'ui', prio: 90 });
      S.playBuf(S.bank.get('ui_inf'), { t: now + 0.085, gain: 0.17, bus: 'ui', cat: 'ui', prio: 90, rate: 1.04 });
    }
  }

  uiPauseRuffle() {
    const S = this.S;
    if (!S || !S.ctx || S.muted || !S.bank) return;
    const now = S.ctx.currentTime;
    S.playBuf(S.bank.get('drum_gb_g') || S.bank.get('ui_inf'), { t: now, gain: 0.09, bus: 'ui', cat: 'ui', prio: 80 });
    S.playBuf(S.bank.get('drum_gb_t') || S.bank.get('ui_inf'), { t: now + 0.035, gain: 0.11, bus: 'ui', cat: 'ui', prio: 80 });
  }

  setPaused(p) { this.S.setPaused(p); }
  setMode(m) { this.S.setMode(m); }

  // Dev audition hook & live telemetry
  audition(name, zone = 0) {
    const S = this.S;
    if (!S) return false;
    S.init();
    const entry = S.bank && S.bank.get(name);
    if (!entry) return false;
    S.playBuf(entry, { gain: 0.72, zone, cat: 'ui', prio: 99, alignBang: name === 'musket_near' });
    return true;
  }

  stats() {
    const S = this.S;
    const byCat = {};
    for (const v of (S ? S.voices : [])) byCat[v.cat] = (byCat[v.cat] || 0) + 1;
    return {
      ready: !!(S && S.bank && S.bank.ready),
      voices: S ? S.voices.length : 0,
      byCat,
      zN: +this.zN.toFixed(2),
      h: Math.round(this.L.h),
      march: this.marchSlots.map((s) => s.u ? s.u.name : null),
      cav: this.cavSlots.map((s) => s.u ? s.u.name : null),
      fires: this.fireSlots.filter((s) => s.b).length,
    };
  }
}

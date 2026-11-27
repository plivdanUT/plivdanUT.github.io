'use strict';
// Game shell: owns the loop, the camera, and the title, battle and end states.
const PPU = [2, 3, 4, 5, 6, 8, 10];
// The pixel look's zooms, [pixels a pace, enlargement]: at each a voxel of the models drawn
// there is one pixel of the scene. A far model's voxel is three of the full model's, a middle
// one's two (see Meshes.lod and Meshes.mid), so those zooms are a third and a half of the
// full one. The closest is the full zoom doubled, every pixel two by two. The widest, for an
// overview of the whole field, is the one zoom that is not pixel for pixel.
const PIX_ZOOMS = [[2, 1], [1 / (3 * VS), 1], [1 / (2 * VS), 1], [1 / VS, 1], [2 / VS, 2]];

// The Generals that can command when the computer commands both armies. The game's own is
// always here. The earlier versions are a large file (js/generals.js, made by
// dev/mkgenerals.py) that is fetched only when Watch is chosen in the menu, so a player who
// never watches does not download them.
const GENERALS = [{ id: 'now', name: 'Latest', about: 'The General as he now is, the latest', make: (sim, side) => new General(sim, side) }];
class Game {
  constructor() {
    this.view = document.getElementById('view');
    this.over = document.getElementById('over');
    this.R = new Renderer(this.view);
    this.cam = new Camera();
    this.P = new Particles();
    this.sound = new Sound();
    this.audio = new AudioDirector(this, this.sound);
    this.fx = new Effects(this.P, this.sound, this);
    this.ui = new UI(this.over, this);
    this.debug = new DebugTools(this);
    this.layers = new FieldLayers(this);
    this.trouble = new Trouble();
    this.director = new Director(this);
    this.despatch = new Despatch(this);
    this.atlas = typeof AtlasView !== 'undefined' ? new AtlasView(this) : null;
    this.log = this.despatch.entries;
    this.record = null;
    this.mode = 'menu';
    this.pickS = 0; this.pickSide = 0;
    // Which General commands each army when the computer commands both (the menu's Watch): an
    // index into GENERALS (js/generals.js), remembered between visits.
    this.genPick = [0, 0];
    this.speed = 1; this.paused = false; this.runMode = false;
    this.player = 0;
    this.clock = 0; this.acc = 0; this.wearT = 0;
    this.zi = 3;
    this.follow = false;
    this.autoZoom = false;
    // The pixel look (every zoom at one voxel to a pixel), or the zooms as they
    // were before (F8 switches between them, remembered in the browser).
    let look = null;
    try { look = localStorage.getItem('ph.look'); } catch (e) { /* storage blocked */ }
    this.pixel = look !== 'old';
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('keydown', (e) => { if (e.key === 'F9') { e.preventDefault(); this.saveReplay(); } });
    window.addEventListener('keydown', (e) => { if (e.key === 'F8') { e.preventDefault(); this.setLook(!this.pixel); } });
    this.load(0, true);
    this.setLook(this.pixel, true);
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const ps = Math.max(2, Math.round(Math.min(w / 640, h / 360)));
    // Even, so that the doubled zoom covers the view exactly.
    const lw = Math.ceil(w / ps / 2) * 2, lh = Math.ceil(h / ps / 2) * 2;
    this.R.resize(lw, lh);
    this.over.width = lw; this.over.height = lh;
    this.cam.w = lw; this.cam.h = lh;
    for (const c of [this.view, this.over]) { c.style.width = lw * ps + 'px'; c.style.height = lh * ps + 'px'; }
  }
  load(i, demo) {
    const sc = SCENARIOS[i];
    // The models are built for a season, and building them is most of the wait before a battle:
    // they are kept while the season stays the same (the title screen and the battle on one
    // field, a battle fought again).
    // The fort's own models (stockade, blockhouse and the rest) are only built for a field that
    // has a fort.
    const key = sc.season + (sc.fort ? '+fort' : '');
    if (this.season !== key) {
      buildModels(SEASONS[sc.season], !!sc.fort);
      this.R.uploadMeshes();
      this.season = key;
    }
    this.acc = 0;
    this.map = new GameMap(sc);
    this.R.setMap(this.map);
    const seed = sc.seed + (demo ? 0 : Math.floor(Math.random() * 1e6));
    this.sim = new Sim(this.map, seed);
    this.R.wearData = this.sim.wear;
    this.R.updateWear();
    this.P.p.fill(0);
    this.P.n = 0;
    this.ui.sel.clear();
    this.ui.notes.length = 0;
    this.ui.logScroll = 0;
    this.ui.logSide = -1;
    this.director.reset();
    this.despatch.reset();
    if (this.atlas) this.atlas.reset();
    this.log = this.despatch.entries;
    this.ui.buildMinimap();
    if (this.layers) { this.layers.shadow = null; this.layers.reset(); }
    // Watching, each army has the General chosen for it in the menu. Against the player, and in
    // the picture behind the menu, it is the game's own.
    const watch = !demo && this.player === 2, gen = (s) => GENERALS[watch ? this.genPick[s] : 0];
    this.ai = demo || this.player === 2 ? [gen(0).make(this.sim, 0), gen(1).make(this.sim, 1)] : [new General(this.sim, 1 - this.player)];
    this.genNames = watch ? [gen(0).name, gen(1).name] : null;
    this.recorder = new BattleRecorder(this.sim, sc.id, seed);
    this.record = this.recorder.data;
    this.recorder.sample(this.sim, this.ai);
    // A battle against the player is recorded, so that it can be played again and counted
    // (js/replay.js; F9 saves the latest).
    this.rec = !demo && this.player !== 2 && typeof Replay !== 'undefined' ? Replay.start(this.sim, {
      scenario: sc.id, terrainSeed: sc.seed, combatSeed: seed, side: this.player, limit: this.sim.limit,
      general: { policy: this.ai[0].pol || null, learned: typeof LEARNED !== 'undefined' && LEARNED ? LEARNED.provenance || 'learned' : null },
      information: 'whole field visible to both: no fog of war; the General plays with perfect information',
      control: 'orders may be drawn while paused; speeds 1 to 3',
    }) : null;
    this.cam.ty = this.map.height(this.cam.x, this.cam.z);
  }
  pick(i) {
    if (i === this.pickS) return;
    this.pickS = i;
    this.load(i, true);
    this.lookAt(this.map.W / 2, this.map.H / 2);
  }
  start() {
    this.player = this.pickSide;
    this.load(this.pickS, false);
    this.mode = 'battle';
    this.speed = 1;
    this.endT = undefined;
    if (this.audio) this.audio.setMode('battle');
    if (this.player === 2) {
      // Watching: start at once, from the flank, with the camera on the fighting.
      this.paused = false;
      if (this.audio) this.audio.setPaused(false);
      this.follow = true;
      this.setZoom(2);
      this.cam.yaw = Math.PI / 2;
      this.lookAt(this.map.W / 2, this.map.H / 2);
      this.note(null, 'Both armies are under the computer. V toggles the follow camera.');
      if (this.genNames && (this.genPick[0] || this.genPick[1])) this.note(null, `France: General ${this.genNames[0]}. Britain: General ${this.genNames[1]}.`);
      return;
    }
    this.paused = true;
    if (this.audio) this.audio.setPaused(true);
    this.follow = false;
    this.setZoom(3);
    this.cam.yaw = this.player === 0 ? Math.PI : 0;
    const own = this.sim.units.filter((u) => u.side === this.player);
    const cx = own.reduce((s, u) => s + u.x, 0) / own.length, cz = own.reduce((s, u) => s + u.z, 0) / own.length;
    this.lookAt(cx, cz + (this.player === 0 ? 30 : -30));
    this.note(null, 'The army is deployed. Draw your orders, then press Space.');
  }
  // Fetches the earlier Generals once, and then restores the choice remembered from last time.
  loadGenerals() {
    if (this.generalsAsked) return;
    this.generalsAsked = true;
    const el = document.createElement('script');
    el.src = 'js/generals.js';
    el.onload = () => {
      try { const q = JSON.parse(localStorage.getItem('ph.generals') || '[]'); for (const s of [0, 1]) { const i = GENERALS.findIndex((G) => G.id === q[s]); if (i >= 0) this.genPick[s] = i; } } catch (e) { /* storage blocked */ }
    };
    document.head.appendChild(el);
  }
  toMenu() {
    this.mode = 'menu';
    this.paused = false;
    this.speed = 1;
    if (this.audio) { this.audio.setPaused(false); this.audio.setMode('menu'); }
    this.load(this.pickS, true);
    this.lookAt(this.map.W / 2, this.map.H / 2);
  }
  note(u, s) {
    const side = u && u.side !== undefined ? u.side : -1;
    this.despatch.add(side, s, u ? u.x : undefined, u ? u.z : undefined);
  }
  panTo(x, z) {
    this.follow = false;
    this.director.panTo(clamp(x, 4, this.map.W - 4), clamp(z, 4, this.map.H - 4));
  }
  togglePause() {
    this.paused = !this.paused;
    if (this.audio) { this.audio.setPaused(this.paused); this.audio.uiPauseRuffle(); }
    if (this.paused && this.rec && !this.rec.done) this.rec.paused.n++;
  }
  // The last twenty replays are kept in the browser; F9 saves the latest as a file.
  keepReplay(rec) {
    try { const q = JSON.parse(localStorage.getItem('ph.replays') || '[]'); q.push(rec); localStorage.setItem('ph.replays', JSON.stringify(q.slice(-20))); } catch (e) { /* storage blocked or full */ }
  }
  saveReplay() {
    let rec = this.rec;
    if (!rec) { try { const q = JSON.parse(localStorage.getItem('ph.replays') || '[]'); rec = q[q.length - 1]; } catch (e) { rec = null; } }
    if (!rec) { this.note(null, 'No battle against the computer to save yet.'); return; }
    // A battle still going is saved as it stands (its result has no winner yet).
    if (!rec.done) { const c = { ...rec, latency: rec.latency.slice() }; Replay.finish(c, this.sim); c.done = false; rec = c; }
    const blob = new Blob([JSON.stringify(rec)], { type: 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `replay-${rec.meta.scenario}-${rec.meta.combatSeed}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  speedUp(d) {
    if (d === 0) this.speed = this.speed >= (this.player === 2 ? 4 : 3) ? 1 : this.speed + 1;
    else this.speed = clamp(this.speed + d, 1, this.player === 2 ? 4 : 3);
  }
  lookAt(x, z) { this.cam.x = x; this.cam.z = z; if (this.director) this.director.stopMotion(); }
  zooms() { return this.pixel ? PIX_ZOOMS : PPU.map((p) => [p, 1]); }
  setZoom(i) {
    const Z = this.zooms();
    this.zi = clamp(i, 0, Z.length - 1);
    this.cam.ppu = Z[this.zi][0];
    this.cam.scale = Z[this.zi][1];
    this.R.setScale(this.cam.scale);
  }
  // Switches between the pixel look and the old one, keeping the zoom nearest the one in use.
  setLook(on, first = false) {
    const ppu = this.cam.ppu;
    this.pixel = on;
    try { localStorage.setItem('ph.look', on ? 'pixel' : 'old'); } catch (e) { /* storage blocked */ }
    const Z = this.zooms();
    let best = 0;
    for (let i = 1; i < Z.length; i++) if (Math.abs(Math.log(Z[i][0] / ppu)) < Math.abs(Math.log(Z[best][0] / ppu))) best = i;
    this.setZoom(best);
    if (!first && this.mode === 'battle') this.note(null, on ? 'The pixel look: one voxel to a pixel. F8 for the old look.' : 'The old look. F8 for the pixel look.');
  }
  zoom(d) { this.setZoom(this.zi + d); }
  simStep() {
    const sim = this.sim, rec = this.rec && !this.rec.done ? this.rec : null;
    if (rec) for (const a of this.ai) { const t0 = performance.now(); a.update(DT); rec.latency.push(performance.now() - t0); }
    else for (const a of this.ai) a.update(DT);
    // Where every man stood before this step, so a frame drawn between steps can show him part
    // of the way along (see drawWorld). The battle moves thirty times a second and a screen may
    // show many more frames than that.
    for (const u of sim.units) for (const m of u.men) if (m.alive) { m.rx0 = m.x; m.ry0 = m.y; m.rz0 = m.z; m.rd0 = m.dir; }
    sim.step();
    if (rec) { rec.step++; if (sim.over) { Replay.finish(rec, sim); this.keepReplay(rec); } }
    for (const e of sim.fx) this.fx.handle(sim, e);
    sim.fx.length = 0;
    if (this.audio) this.audio.flush();
    // Observe General & battle state for the director, despatch log, phase banner and recorder.
    this.director.observe(sim, this.ai);
    if (this.mode === 'battle') {
      this.despatch.poll(sim, this.ai);
      if (this.recorder) this.recorder.sample(sim, this.ai, !!sim.over);
    } else if (sim.news && sim.news.length) {
      sim.news.length = 0;
    }
    if (sim.over && this.mode === 'menu') { this.load(this.pickS, true); return; }
    if (sim.over && this.mode === 'battle') {
      this.endT = (this.endT === undefined ? 4 : this.endT) - DT;
      if (this.endT <= 0) {
        this.mode = 'end';
        this.endT = undefined;
        if (this.audio) this.audio.setMode('end');
        if (this.recorder) this.recorder.sample(sim, this.ai, true);
        if (this.atlas) this.atlas.enterEnd();
      }
    }
  }
  controls(dt) {
    const k = this.ui.keys, c = this.cam;
    const sp = (150 / c.ppu + 16) * dt;
    let mx = 0, mz = 0;
    if (this.mode === 'battle' && !(this.atlas && this.atlas.staffOpen)) {
      if (k.a || k.ArrowLeft) mx -= 1;
      if (k.d || k.ArrowRight) mx += 1;
      if (k.w || k.ArrowUp) mz -= 1;
      if (k.s || k.ArrowDown) mz += 1;
      if (k.q) c.yaw -= dt * 1.1;
      if (k.e) c.yaw += dt * 1.1;
    } else if (this.mode === 'menu') {
      // The title screen drifts slowly over the field. It does not turn: a slow turn of a
      // low-resolution pixel view makes every pixel shimmer, while a drift moves whole pixels.
      this.menuT = (this.menuT || 0) + dt;
      c.x = this.map.W / 2 + Math.sin(this.menuT * 0.021) * 46;
      c.z = this.map.H / 2 + Math.sin(this.menuT * 0.013 + 1) * 24;
    }
    if (mx || mz) {
      if (this.follow) this.follow = false;
      this.director.stopMotion();
    }
    if (this.mode === 'battle') this.director.step(dt);
    c.x += (c.right ? c.right[0] : 1) * mx * sp + Math.sin(c.yaw) * mz * sp;
    c.z += (c.right ? c.right[2] : 0) * mx * sp + Math.cos(c.yaw) * mz * sp;
    c.x = clamp(c.x, 4, this.map.W - 4);
    c.z = clamp(c.z, 4, this.map.H - 4);
    const target = this.map.height(c.x, c.z);
    c.ty += (target - c.ty) * Math.min(1, dt * 4);
  }
  // Where the follow camera looks: selected unit(s), or the scored shot director.
  focusPoint() {
    return this.director.pick(0, true);
  }
  frame(t) {
    requestAnimationFrame((n) => this.frame(n));
    // Never negative: the first frame's time can lie before the moment the game finished loading,
    // and a negative step ran the battle clock backwards (a second's freeze after the title).
    const dt = clamp((t - this.last) / 1000, 0, 0.05);
    this.last = t;
    this.tick(dt);
  }
  tick(dt) {
    this.clock += dt;
    this.controls(dt);
    const running = !this.paused && this.mode !== 'end';
    if (this.rec && !this.rec.done && this.mode === 'battle') {
      this.rec.isPaused = this.paused;
      if (this.paused) this.rec.paused.seconds += dt; else this.rec.speeds[this.speed] = (this.rec.speeds[this.speed] || 0) + dt;
    }
    const sdt = running ? dt * this.speed : 0;
    if (running) {
      this.acc += sdt;
      let n = 0;
      while (this.acc >= DT && n < 8) {
        this.fx.stepOffset = (n * DT) / Math.max(1, this.speed);
        this.simStep();
        trailEffects(this.fx, this.sim, DT);
        this.acc -= DT;
        n++;
      }
      this.fx.stepOffset = 0;
      if (n === 8) this.acc = 0;
      if (n) this.R.press(this.sim, n * DT);
    }
    if (sdt > 0) this.P.update(sdt, this.map);
    this.wearT -= dt;
    if (this.wearT <= 0 && this.sim.wearDirty) {
      this.wearT = 0.4;
      this.sim.wearDirty = false;
      this.R.updateWear();
    }
    this.cam.update();
    if (this.audio) this.audio.update(dt, running);
    if (this.mode === 'battle') this.layers.update();
    drawWorld(this.R, this.sim, this.cam, this.clock, this.mode === 'battle' ? this.ui.sel : null, clamp(this.acc / DT, 0, 1));
    // Smoke would hide a map layer, so it is left out while one shows.
    this.R.render(this.cam, this.clock, this.layers.on && this.mode === 'battle' ? null : this.P);
    if (this.mode === 'battle') this.despatch.tickBanner(dt);
    this.ui.render(dt);
  }
  // Dev hook: runs the battle forward with no frames drawn.
  fastForward(seconds) {
    const n = Math.round(seconds / DT);
    this.sound.hold = true;
    try {
      for (let i = 0; i < n; i++) {
        this.simStep();
        if (i > n - 400) { trailEffects(this.fx, this.sim, DT); this.P.update(DT, this.map); }
      }
    } finally {
      this.sound.hold = false;
    }
    this.sim.wearDirty = false;
    this.R.updateWear();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  try {
    window.game = new Game();
    document.title = 'Powder & Hedgerow';
  } catch (e) {
    const el = document.getElementById('err');
    el.textContent = 'This game needs WebGL2, which this browser could not start. (' + e.message + ')';
    el.style.display = 'block';
    throw e;
  }
});

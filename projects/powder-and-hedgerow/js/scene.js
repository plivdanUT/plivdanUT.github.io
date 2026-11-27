'use strict';
// Fills the renderer's instance batches from the current simulation state.
// (The camera keeps the sine and cosine of its turn and the depth of the view on the ground, so
// that this test, made for every man and every tree each frame, is a few multiplications.)
function inView(cam, x, z, r) {
  const dx = x - cam.x, dz = z - cam.z;
  const rx = dx * cam.cyaw - dz * cam.syaw;
  if (rx > cam.hw + r + 4 || rx < -cam.hw - r - 4) return false;
  const c = cam.cyaw * dz + cam.syaw * dx;
  return c < cam.vh + r + 8 && c > -cam.vh - r - 8;
}

// The field's trees, hedges, walls and houses, in square cells, so a frame only looks at the
// cells the view covers. (They never move. A building's model changes as it is knocked about,
// which the grid does not mind, since it holds the objects themselves.)
const OBJ_CELL = 24;
function objGrid(map) {
  if (map.objGrid && map.objGrid.n === map.objs.length) return map.objGrid;
  const nx = Math.ceil(map.W / OBJ_CELL) + 1, nz = Math.ceil(map.H / OBJ_CELL) + 1, cells = [];
  for (let i = 0; i < nx * nz; i++) cells.push([]);
  let rmax = 0;
  map.objs.forEach((o, i) => {
    const cx = clamp(Math.floor(o.x / OBJ_CELL), 0, nx - 1), cz = clamp(Math.floor(o.z / OBJ_CELL), 0, nz - 1);
    cells[cz * nx + cx].push(i);
    rmax = Math.max(rmax, o.r || 0);
  });
  map.objGrid = { n: map.objs.length, nx, nz, cells, rmax, out: [] };
  return map.objGrid;
}
// The objects that may be in view, in the order they stand in map.objs.
function objsNear(map, cam) {
  const G = objGrid(map), out = G.out;
  out.length = 0;
  const a = cam.hw + G.rmax + 4, b = cam.vh + G.rmax + 8;
  const ex = Math.abs(cam.cyaw) * a + Math.abs(cam.syaw) * b, ez = Math.abs(cam.syaw) * a + Math.abs(cam.cyaw) * b;
  const x0 = clamp(Math.floor((cam.x - ex) / OBJ_CELL), 0, G.nx - 1), x1 = clamp(Math.floor((cam.x + ex) / OBJ_CELL), 0, G.nx - 1);
  const z0 = clamp(Math.floor((cam.z - ez) / OBJ_CELL), 0, G.nz - 1), z1 = clamp(Math.floor((cam.z + ez) / OBJ_CELL), 0, G.nz - 1);
  for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) for (const i of G.cells[cz * G.nx + cx]) out.push(i);
  out.sort((p, q) => p - q);
  return out;
}

function manMesh(m, u, time) {
  const f4 = Math.floor(m.ph * 2) & 3;
  if (u.cat === 'cav') {
    const set = CAV[u.kind][m.coat % CAV[u.kind].length];
    if (m.act === 6) {
      // The cut: sabre up, then down. A rider on the move cuts from a horse that keeps its gait.
      const cut = m.slashT > 0.22 ? 0 : 1;
      if (set.slashMove && m.sp > 1.5) return set.slashMove[m.sp > 7 ? 'gallop' : 'trot'][cut][Math.floor(m.ph * 2.4) & 3];
      return set.slash[cut];
    }
    if (m.act === 2) return set.gallop[Math.floor(m.ph * 2.2) & 3];
    if (m.act === 8) return set.trot[Math.floor(m.ph * 2.6) & 3];
    if (m.act === 1) return set.walk[Math.floor(m.ph * 3) & 3];
    return set.stand[0];
  }
  const M = MAN[u.kind];
  if (u.cat === 'art') {
    // At the gun, each man at the work of the moment (see crewDrill in sim.js).
    if (m.gun >= 0 && u.form === 'deployed' && m.act === 0 && m.pose && M[m.pose]) {
      if (m.pose === 'ram') return M.ram[Math.floor(time * 2.6 + m.gun) & 1];
      return M[m.pose][0];
    }
    if (m.act === 2) return M.run[f4];
    if (m.act === 1) return M.march[f4];
    return M.stand[0];
  }
  const moving = m.act === 1 || m.act === 2;
  if (m.act === 7 && M.surrender) return M.surrender[0];
  if (u.routing && moving && m.noGun && M.flee) return M.flee[f4];
  if (m.role === 1) {
    // The colonel of a battalion in good order sits his horse.
    // (His successor, if he falls, commands on foot.)
    if (M.mounted && !u.routing && !u.garrison && !m.onFoot) {
      if (moving) return M.mounted.walk[Math.floor(m.ph * 1.1) & 3];
      return u.tgt ? M.mounted.wave[Math.floor(time * 1.4 + u.id) & 1] : M.mounted.stand[0];
    }
    if (moving) return M.officerMarch[f4];
    return u.tgt ? M.officerWave[Math.floor(time * 2.2 + u.id) & 1] : M.officer[0];
  }
  if (m.role === 2) return moving ? M.drumMarch[f4] : M.drum[0];
  if (m.role === 3) return moving ? M.bearerMarch[f4] : M.bearer[0];
  // The front rank kneels in a square, and in a line that horse is riding at, bayonets out.
  const front = (u.form === 'square' || (u.form === 'line' && u.braced)) && m.rank === 0;
  // A skirmisher in cover, or one who simply prefers to, kneels to aim and to watch. The front
  // rank of a line three deep kneels for the first fire, so the rear rank can fire over it.
  // A battalion taking cover from cannon fire kneels in its ranks.
  const low = front || (m.kneel && u.form === 'skirmish') || (m.kneelFire && m.rank === 0 && u.form === 'line' && (m.act === 3 || m.act === 4)) ||
    (u.down && (m.act === 0 || m.act === 5));
  // Formed troops on the march keep the battalion's step, unless a man is hurrying to his place.
  const inStep = inBattalionStep(m, u);
  switch (m.act) {
    case 1:
      if (m.dressStep === 2) return M.march[-Math.floor(m.ph * 2) & 3];
      if (m.dressStep) return M.sideStep[m.dressStep * Math.floor(m.ph * 2) & 3];
      return M.march[inStep ? Math.floor((u.stepPh || 0) * 2) & 3 : f4];
    case 2: return M.run[f4];
    case 3: return low ? M.kneel[0] : u.form === 'line' && m.aimT > 0.52 ? M.present[0] : M.aim[0];
    case 4: return low ? M.kfire[0] : M.fire[0];
    case 5: {
      if (front) return M.brace[0];
      // Loading follows the man's own reload: musket down, cartridge, the ramrod's strokes,
      // musket up. A man who is kneeling loads on his knee.
      const ram = Math.floor(time * 2.4 + m.i * 0.37) & 1;
      if (low) return M.kload[ram];
      const r = clamp((m.reloadT || 0) / (u.T.reload || 12), 0, 1);
      return M.load[r > 0.86 ? 0 : r > 0.68 ? 1 : r > 0.14 ? 2 + ram : 4];
    }
    case 6: return M.thrust[m.slashT > 0.22 ? 0 : 1];
    default: {
      if (front) return M.brace[0];
      if (low) return M.kneel[0];
      // At ease a man now and then grounds his musket, so a halted line is not one figure
      // copied fifty times.
      const v = M.stand.length > 1 && hash2(m.i, Math.floor(time / 9 + m.i * 0.37), u.id) < 0.35 ? 1 : 0;
      return M.stand[v];
    }
  }
}

// How far over a felled tree has gone t seconds after the ball struck: it hangs a moment as the
// trunk tears, then goes over faster and faster, hits the ground at 1.6 s and bounces on its
// branches before it settles, propped a little off the ground by the crown.
function fallAngle(t) {
  if (t < 0.35) return 0.05 * (t / 0.35);
  const k = (t - 0.35) / 1.25;
  if (k < 1) return 0.05 + 1.31 * k * k;
  const b = t - 1.6;
  return 1.36 - 0.09 * Math.abs(Math.sin(b * 9)) * Math.exp(-b * 4);
}

// A point k of the way along a curve from a to b that swings out to one side, as a team is
// wheeled about rather than driven through its own guns. Returns [x, z, heading].
function arcPt(ax, az, bx, bz, rx, rz, k) {
  const cx = (ax + bx) / 2 + rx * 9, cz = (az + bz) / 2 + rz * 9;
  const q = (t) => [(1 - t) * (1 - t) * ax + 2 * (1 - t) * t * cx + t * t * bx, (1 - t) * (1 - t) * az + 2 * (1 - t) * t * cz + t * t * bz];
  const p = q(k), n = q(Math.min(1, k + 0.03)), b = q(Math.max(0, k - 0.03));
  return [p[0], p[1], Math.atan2(n[0] - b[0], n[1] - b[1])];
}
function drawGun(R, sim, u, g, tint, cam) {
  const map = sim.map;
  if (!inView(cam, g.x, g.z, 12)) return;
  const sx = Math.sin(g.dir), cz = Math.cos(g.dir);
  const gy = map.height(g.x, g.z);
  const Gs = GUN[u.side];
  const f = Math.floor(g.ph) & 3;
  // Wheels turn with the distance rolled: a spoke's width every four frames.
  const wg = Math.floor(g.ph * 7) & 3, wl = Math.floor(g.ph * 8.4) & 3;
  if (u.form === 'limbered') {
    if (!u.T.rocket) {
      R.add(Gs.gunF[wg], g.x, gy, g.z, g.dir + Math.PI, tint);
      R.blob(g.x, gy, g.z, 1.5);
    }
    // The train: limber on the gun's hook, team at the end of the limber's pole, each with its own heading.
    const hitched = g.hitched && g.kx !== undefined;
    let lx = hitched ? g.kx : g.x + sx * 3.4, lz = hitched ? g.kz : g.z + cz * 3.4;
    let tx = hitched ? g.hx : lx + sx * 4.4, tz = hitched ? g.hz : lz + cz * 4.4;
    let ld = hitched ? Math.atan2(tx - lx, tz - lz) : g.dir, hd = hitched ? g.hdir : g.dir;
    if (!hitched && u.limberT > 0) {
      // Limbering up: limber and team are wheeled round from where they waited behind the
      // battery, out on the gun's outer side, up to its trail.
      const k = smooth(0, 1, 1 - u.limberT / 3.2), fd = u.bdir !== undefined ? u.bdir : u.dir, bs = Math.sin(fd), bc = Math.cos(fd);
      const sg = g.lx >= 0 ? 1 : -1, rx = Math.cos(fd) * sg, rz = -Math.sin(fd) * sg;
      const px = g.x - bs * 11, pz = g.z - bc * 11;
      const L = arcPt(px, pz, lx, lz, rx, rz, k), T = arcPt(px - bs * 6, pz - bc * 6, tx, tz, rx, rz, k);
      lx = L[0]; lz = L[1]; tx = T[0]; tz = T[1];
      ld = Math.atan2(tx - lx, tz - lz); hd = k < 0.97 ? T[2] : hd;
    }
    R.add(Gs.limF[wl], lx, map.height(lx, lz), lz, ld, tint);
    const trot = u.run || u.curSpeed > 3.4;
    R.add((trot ? Gs.teamTrot : Gs.team)[u.limberT > 0 ? Math.floor((1 - u.limberT / 3.2) * 8) & 3 : f], tx, map.height(tx, tz), tz, hd, tint);
    for (const k of [0, 3.6, 7.3]) R.blob(tx + Math.sin(hd) * k, map.height(tx, tz), tz + Math.cos(hd) * k, 1.8);
    return;
  }
  const rec = gunRecoil(g.rec);
  const x = g.x - sx * rec, z = g.z - cz * rec;
  if (u.T.rocket) R.add(GUN.frame, x, gy, z, g.dir, tint);
  else R.add(Gs.gunF[wg], x, gy, z, g.dir, tint);
  R.blob(x, gy, z, 1.4);
  // A gun in an emplacement has no limber standing by.
  if (u.emplaced) return;
  // The limber waits behind the gun's place in the battery. It does not follow the trail as
  // the gun is laid on a target. Just unlimbered, limber and team are still pulling away to it.
  const fd = u.bdir !== undefined ? u.bdir : u.dir, bs = Math.sin(fd), bc = Math.cos(fd);
  let lx = g.x - bs * 11, lz = g.z - bc * 11, ld = fd + Math.PI;
  if (u.limberT > 0 && g.ukx !== undefined) {
    // Just unlimbered: the drivers wheel team and limber about, out on the gun's outer side and
    // round to the rear, instead of backing through their own guns.
    const k = smooth(0, 1, 1 - u.limberT / 3.6), sg = g.lx >= 0 ? 1 : -1, rx = Math.cos(fd) * sg, rz = -Math.sin(fd) * sg;
    const T = arcPt(g.uhx, g.uhz, lx - bs * 6, lz - bc * 6, rx, rz, k), L = arcPt(g.ukx, g.ukz, lx, lz, rx, rz, k);
    R.add(Gs.team[Math.floor(k * 8) & 3], T[0], map.height(T[0], T[1]), T[1], k < 0.97 ? T[2] : fd + Math.PI, tint);
    lx = L[0]; lz = L[1];
    ld = Math.atan2(T[0] - lx, T[1] - lz);
  }
  R.add(Gs.limber, lx, map.height(lx, lz), lz, ld, tint);
}

// A held house flies the garrison's colours from the roof, and muskets show at the windows
// that face the enemy, drawn in and pushed out again as the men load and fire.
function drawGarrison(R, sim, b, time) {
  const map = sim.map, u = b.garrison, st = STATIC[b.name];
  if (!st || !st.shape || !u || u.gone) return;
  const sh = st.shape, c = Math.cos(b.yaw), s = Math.sin(b.yaw);
  const gy = map.height(b.x, b.z) - 0.3;
  const W = (lx, lz) => [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
  const f = Math.floor(time * 4 + u.id) & 3;
  const fp = W(-sh.hw * 0.55, 0);
  R.add(GUN[u.side].roofFlag[f], fp[0], gy + (b.stage >= 2 ? sh.eave * 0.7 : sh.ridge - 0.4), fp[1], b.yaw + Math.PI / 2, 1);
  const e = sim.nearestEnemy(u);
  const ex = e ? e.x : b.x, ez = e ? e.z : b.z + (u.side === 0 ? 1 : -1);
  let shown = 0;
  const cap = Math.min(sh.win.length, Math.ceil(u.alive / 3));
  sh.win.forEach((w, i) => {
    if (shown >= cap) return;
    const p = W(w[0], w[2]);
    const nx = w[3] * c + w[4] * s, nz = -w[3] * s + w[4] * c;
    if ((ex - p[0]) * nx + (ez - p[1]) * nz < 0) return;
    if (hash2(i, Math.floor(time * 0.8 + i * 0.37), u.id) < 0.25) return;
    shown++;
    const aim = Math.atan2(ex - p[0], ez - p[1]), out = Math.atan2(nx, nz);
    const yaw = out + clamp(angDiff(out, aim), -0.5, 0.5);
    R.add(STATIC.poke, p[0] + nx * 0.15, gy + w[1], p[1] + nz * 0.15, yaw, 1);
  });
}

// Where the troops in view stand on screen, for the renderer to see them through leaves: a row
// of small points along each unit's front, one about every seven paces, and a second row for a
// deep column, with depth and a radius in pixels, so the see-through patch hugs the men.
function peekUnits(R, sim, cam) {
  const P = R.peek, m = cam.vp, MAX = 96;
  let n = 0;
  for (const u of sim.units) {
    if (u.gone || u.garrison || n >= MAX) continue;
    if (!inView(cam, u.x, u.z, u.halfW + 6)) continue;
    const k = clamp(Math.ceil((2 * u.halfW) / 7), 1, 6), c = Math.cos(u.dir), s = Math.sin(u.dir);
    const rows = u.form === 'column' && (u.colFront || 0) > 3 ? [-u.colFront * 0.5, u.colFront * 0.5] : [0];
    const r = (Math.min(u.halfW / k, 3.5) + 2) * cam.ppu;
    for (const lz of rows) for (let i = 0; i < k && n < MAX; i++) {
      const o = (i - (k - 1) / 2) * ((2 * u.halfW) / k);
      const x = u.x + o * c + lz * s, z = u.z - o * s + lz * c, y = sim.map.height(x, z) + 1.2;
      const p = cam.project(x, y, z), cz = m[2] * x + m[6] * y + m[10] * z + m[14];
      // (In the scene's own pixels, which at the doubled zoom are two of the overlay's.)
      const sc = R.scale || 1;
      P[n * 4] = p[0] / sc; P[n * 4 + 1] = (cam.h - p[1]) / sc; P[n * 4 + 2] = cz * 0.5 + 0.5; P[n * 4 + 3] = r / sc;
      n++;
    }
  }
  R.peekN = n;
}

// k is how far the frame lies between the battle's last step and the one before it: the men
// are drawn that far along their way (main.js keeps where each stood a step ago).
function drawWorld(R, sim, cam, time, sel, k = 1) {
  const map = sim.map;
  R.clearBatches();
  // Zoomed well out, trees, hedges, walls and every soldier and horse are drawn from far
  // versions of their models: a fraction of the triangles, and a clean figure a few pixels high
  // instead of a speckle of sub-pixel detail.
  // At the middle zooms soldiers and horses are drawn from their middle versions (Meshes.mid).
  const far = cam.ppu <= 3, mid = !far && cam.ppu <= 6, L = far ? Meshes.lod : Meshes.mid;
  const pick = far || mid ? (id) => L[id] : (id) => id;
  // Trees with troops close by are flagged (tint 1.5) so the renderer looks for men under them.
  const live = sim ? sim.units.filter((u) => !u.gone && !u.garrison) : [];
  for (const oi of objsNear(map, cam)) {
    const o = map.objs[oi];
    if (!inView(cam, o.x, o.z, o.r)) continue;
    let tint = 1;
    if (Meshes.list[o.mesh].cls === DBG.TREE) for (const u of live) if (Math.abs(u.x - o.x) < u.halfW + 9 && Math.abs(u.z - o.z) < u.halfW + 9) { tint = 1.5; break; }
    // A felled tree going over, a cart knocked on its side.
    let tilt = 0, td = 0;
    if (o.fall && sim) { tilt = fallAngle(sim.time - o.fall.t0); td = o.fall.dir; }
    else if (o.tip && sim) { tilt = o.tip.to * smooth(0, 0.45, sim.time - o.tip.t0); td = o.tip.dir; }
    R.add(pick(o.mesh), o.x, o.y, o.z, o.yaw, tint, tilt, td);
  }
  const sf = Math.floor(time * 3) & 7;
  for (const w of map.windmills) R.add(STATIC.sails[sf], w.x, w.y, w.z, w.yaw);
  const wf = Math.floor(time * 2.5) & 7;
  if (map.watermills) for (const w of map.watermills) R.add(STATIC.waterwheel[wf], w.x, w.y, w.z, w.yaw);
  for (const o of map.objectives) {
    const id = o.owner < 0 ? GUN.objectiveNone : GUN[o.owner].objective;
    R.add(id, o.x, map.height(o.x, o.z), o.z, cam.yaw + 0.5);
  }
  if (!sim) return;
  peekUnits(R, sim, cam);
  for (const w of sim.wrecks) {
    if (!inView(cam, w.x, w.z, 4)) continue;
    R.add(w.frame ? GUN.frame : GUN[w.side].gun, w.x, map.height(w.x, w.z), w.z, w.dir, 0.72);
  }
  for (const b of map.buildings) {
    if (b.garrison && inView(cam, b.x, b.z, 16)) drawGarrison(R, sim, b, time);
    const burning = b.burn > 0;
    const smouldering = b.smoulder > (sim.time || 0);
    const ruined = b.stage >= 2;
    if ((burning || smouldering || ruined) && inView(cam, b.x, b.z, 28)) {
      const st = STATIC[b.name];
      if (st && st.shape) {
        const gy = map.height(b.x, b.z) - 0.3;
        const top = ruined ? st.shape.eave : st.shape.ridge;
        // Register voxel-native burning state: emissive windows, Bayer-stepped char,
        // burned-through roof breaches, and slow 3-4 fps ruin embers.
        const burnAmt = burning ? clamp(b.burn / 42, 0.45, 1.0) : 0;
        const ruinAmt = smouldering ? 1.0 : ruined ? 0.65 : burning ? 0.5 : 0;
        const charReach = ruined || smouldering ? 1.0 : b.stage >= 1 ? 0.85 : 0.62;
        R.addBurn(b.x, gy, b.z, b.yaw, b.hw + 0.45, b.hd + 0.45, st.shape.eave, st.shape.ridge,
          burnAmt, ruinAmt, charReach, (b.x * 0.13 + b.z * 0.17) % 17);
        // Step firelight intensity at 8 fps so light pulses with the 12 fps flames without strobing.
        const t8 = Math.floor(time * 8) / 8;
        if (burning) {
          const fl = 0.84 + 0.16 * Math.sin(t8 * 11.3 + b.x) + 0.08 * Math.sin(t8 * 19.7 + b.z);
          R.addLight(b.x, gy + top * 0.95, b.z, Math.max(b.hw, b.hd) * 2.6 + 11, 1.0, 0.46, 0.10, fl);
          R.addLight(b.x, gy + st.shape.eave * 0.45, b.z, Math.max(b.hw, b.hd) * 2.0 + 7.5, 1.0, 0.38, 0.08, fl * 0.68);
        } else if (smouldering) {
          const fl = 0.26 + 0.06 * Math.sin(t8 * 4.2 + b.x);
          R.addLight(b.x, gy + st.shape.eave * 0.8, b.z, 7.5, 0.96, 0.28, 0.06, fl);
        }
      }
    }
  }
  for (const b of sim.bodies) {
    if (!inView(cam, b.x, b.z, 3)) continue;
    let id;
    if (b.kind === 'musket') { R.add(STATIC.musket, b.x, b.y + 0.05, b.z, b.dir, 2.8); continue; }
    if (b.cat === 'cav') { const s = CAV[b.kind][b.coat % CAV[b.kind].length]; id = s.dead[0]; }
    else id = MAN[b.kind].dead[b.v];
    R.add(pick(id), b.x, b.y, b.z, b.dir, 2.86 + 16 * (b.co || 0));
  }
  for (const u of sim.units) {
    if (u.gone && !u.men.some((m) => m.alive || m.fallT < 1)) continue;
    const hot = sel && sel.has(u);
    const r = u.halfW + (u.path ? 20 : 12);
    const unitIn = inView(cam, u.x, u.z, r) || u.routing;
    if (!unitIn) continue;
    const boost = hot ? 1.16 : 1;
    const flagF = Math.floor(time * 5 + u.id) & 3;
    for (const g of u.guns) drawGun(R, sim, u, g, hot ? 1.14 : 1, cam);
    for (const m of u.men) {
      if (m.inside || m.left) continue;
      if (!m.alive) {
        if (m.fallT >= 1) continue;
        const k = m.fallT < 0.5 ? 0 : 1;
        const id = u.cat === 'cav' ? CAV[u.kind][m.coat % CAV[u.kind].length].fall[k] : MAN[u.kind].fall[k];
        R.add(pick(id), m.x, m.y, m.z, m.dir, 2.95 + 16 * companyOf(m, u));
        continue;
      }
      if (!inView(cam, m.x, m.z, 3)) continue;
      // Part of the way from where he stood a step ago (not across a jump of more than a few
      // paces, as when a man is put straight into a building or a new place).
      let x = m.x, y = m.y, z = m.z, d = m.dir;
      if (k < 1 && m.rx0 !== undefined) {
        const dx = x - m.rx0, dz = z - m.rz0;
        if (dx * dx + dz * dz < 9) {
          let dd = d - m.rd0;
          dd -= Math.round(dd / (2 * Math.PI)) * 2 * Math.PI;
          x = m.rx0 + dx * k; z = m.rz0 + dz * k; y = m.ry0 + (y - m.ry0) * k; d = m.rd0 + dd * k;
        }
      }
      // (The man's company rides on the tint, in sixteens: the renderer takes it off again and
      // gives him his company's colours. See KITS in models.js.)
      const tint = 2 + (0.97 + (m.tint - 1) * 0.3) * boost + 16 * companyOf(m, u);
      // Men are not all of a height: a voxel or so either way, fixed for each man.
      const ht = u.cat === 'inf' && !m.role ? 0.95 + hash2(m.i, 13, u.id) * 0.1 : 1;
      R.add(pick(manMesh(m, u, time)), x, y, z, d, tint, 0, 0, ht);
      if (m.role === 3 && u.cat === 'inf') R.add(GUN[u.side].flag[flagF], x, y, z, d, 2 + boost);
      R.blob(x, y, z, u.cat === 'cav' || (m.role === 1 && !m.onFoot && MAN[u.kind] && MAN[u.kind].mounted && !u.routing) ? 1.5 : 0.62);
    }
  }
  for (const r of sim.rockets) {
    if (!inView(cam, r.x, r.z, 6)) continue;
    R.add(GUN.rocket, r.x, r.y, r.z, r.dir, 1.2);
    const fl = 0.85 + 0.22 * Math.sin(time * 28 + (r.ph || 0));
    R.addLight(r.x - Math.sin(r.dir) * 0.8, r.y, r.z - Math.cos(r.dir) * 0.8, 10.5, 1.0, 0.62, 0.18, fl);
  }
}

// Shots, rockets and smoke trails are emitted per frame so they stay visible when paused off.
function trailEffects(fx, sim, dt) {
  const map = sim.map;
  for (const u of sim.units) {
    if (u.gone) continue;
    // Hot cannon barrels curl thin pale after-smoke while crews sponge and reload.
    if (u.cat === 'art' && !u.T.rocket && u.form === 'deployed') {
      for (const g of u.guns) {
        if (!g.alive) continue;
        const hot = g.rec > 0.02 || (g.phase > 0.02 && g.phase < 0.52);
        if (!hot || Math.random() > dt * 5.2) continue;
        const rec = gunRecoil(g.rec), bore = 17.5 * VS - rec;
        const dx = Math.sin(g.dir), dz = Math.cos(g.dir);
        const mx = g.x + dx * bore, mz = g.z + dz * bore, my = map.height(mx, mz) + 10.5 * VS;
        fx.smoke(mx, my + 0.08, mz, dx * 0.6 + (Math.random() - 0.5) * 0.4, 1.15 + Math.random() * 0.45, dz * 0.6 + (Math.random() - 0.5) * 0.4,
          0.44 + Math.random() * 0.18, 2.4 + Math.random() * 1.4, 0.45, 0.88, 1.5, 0, false, { rise: 1.15 });
      }
      continue;
    }
    if (u.cat !== 'cav' || u.curSpeed < 6) continue;
    for (const m of u.men) {
      if (!m.alive || Math.random() > dt * 2.4) continue;
      const g = map.g[map.idx(m.x, m.z)];
      if (g === G.WATER || g === G.WOOD) continue;
      const mud = g === G.MUD || g === G.PLOUGH;
      fx.dust(m.x - Math.sin(m.dir) * 1.2, m.y, m.z - Math.cos(m.dir) * 1.2, 1, mud ? 0.48 : 0.74, mud ? 0.4 : 0.66, mud ? 0.32 : 0.5, 1.4, 1.1);
    }
  }
  for (const b of map.buildings) {
    const st = STATIC[b.name];
    if (!st || !st.shape) continue;
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), gy = map.height(b.x, b.z) - 0.3;
    if (b.burn > 0) {
      // Alight from within: fewer, taller flame tongues merged via the GL_MAX fire field so
      // they rise organically out of burned-through roof breaches, backed by dense dark soot.
      // Window interiors glow directly inside FS_VOX (no wall-glued candle teardrops).
      const top = b.stage >= 2 ? st.shape.eave : st.shape.ridge;
      const eave = st.shape.eave;
      // 1. Cohesive ridge fire core (merged seamlessly by GL_MAX).
      for (let k = 0; k < 2; k++) {
        if (Math.random() > dt * 13) continue;
        const lx = (Math.random() - 0.5) * b.hw * 1.15;
        const lz = (Math.random() - 0.5) * b.hd * 0.36;
        const x = b.x + lx * c + lz * s, z = b.z - lx * s + lz * c;
        fx.flame(x, gy + top + 0.04 + Math.random() * 0.22, z,
          WIND[0] * 0.26 + (Math.random() - 0.5) * 0.5, 1.8 + Math.random() * 1.6, WIND[1] * 0.26 + (Math.random() - 0.5) * 0.5,
          1.85 + Math.random() * 0.65, 0.48 + Math.random() * 0.26, 1, 0.52, 0.14);
      }
      // 2. Taller whipping tongues, swirling embers, and drifting dark ash.
      for (let k = 0; k < 3; k++) {
        if (Math.random() > dt * 11) continue;
        const lx = (Math.random() - 0.5) * b.hw * 1.35;
        const lz = (Math.random() - 0.5) * b.hd * 0.95;
        const slopeFrac = clamp(Math.abs(lz) / Math.max(0.5, b.hd), 0, 1);
        const roofY = lerp(top, eave, slopeFrac * 0.72);
        const x = b.x + lx * c + lz * s, z = b.z - lx * s + lz * c;
        const y = gy + roofY + 0.14 + Math.random() * 0.35;
        if (k === 1) {
          fx.ember(x, y + 0.6, z,
            WIND[0] * 0.75 + (Math.random() - 0.5) * 1.9, 3.8 + Math.random() * 3.0, WIND[1] * 0.75 + (Math.random() - 0.5) * 1.9,
            0.32 + Math.random() * 0.14, 1.1 + Math.random() * 0.9,
            { coal: true, grav: 0.42, ad: 1.2, flutter: 2.0 });
        } else if (k === 2) {
          fx.ash(x, y + 1.2, z,
            WIND[0] * 1.1 + (Math.random() - 0.5) * 1.5, 2.2 + Math.random() * 2.0, WIND[1] * 1.1 + (Math.random() - 0.5) * 1.5,
            0.16 + Math.random() * 0.10, 2.2 + Math.random() * 1.8);
        } else {
          fx.flame(x, y, z,
            WIND[0] * 0.45 + (Math.random() - 0.5) * 0.8, 3.0 + Math.random() * 2.4, WIND[1] * 0.45 + (Math.random() - 0.5) * 0.8,
            1.25 + Math.random() * 0.55, 0.36 + Math.random() * 0.24, 1, 0.44, 0.10);
        }
      }
      // 3. Occasional subtle lick out the top lintel of an engulfed window only (stage >= 1).
      if (b.stage >= 1 && st.shape.win && st.shape.win.length && Math.random() < dt * 2.6) {
        const w = st.shape.win[(Math.random() * st.shape.win.length) | 0];
        const nx = w[3] * c + w[4] * s, nz = -w[3] * s + w[4] * c;
        const wx = b.x + w[0] * c + w[2] * s + nx * 0.22;
        const wz = b.z - w[0] * s + w[2] * c + nz * 0.22;
        fx.flame(wx, gy + w[1] + 0.35, wz, nx * 0.9 + WIND[0] * 0.2, 2.0, nz * 0.9 + WIND[1] * 0.2,
          0.65, 0.24, 1, 0.56, 0.14);
      }
      // 4. Dense dark soot column rising immediately behind/above the flames for natural contrast.
      if (Math.random() < dt * 9.5) {
        const lx = (Math.random() - 0.5) * b.hw * 1.1, lz = (Math.random() - 0.5) * b.hd * 0.45;
        const x = b.x + lx * c + lz * s, z = b.z - lx * s + lz * c;
        const core = Math.random() < 0.70;
        fx.smoke(x, gy + top + 0.55, z,
          WIND[0] * 0.42 + (Math.random() - 0.5) * 1.0, 3.1 + Math.random() * 1.6, WIND[1] * 0.42 + (Math.random() - 0.5) * 1.0,
          (core ? 2.05 : 1.65) + Math.random() * 0.65, 9.5 + Math.random() * 5.5,
          1.28, core ? 0.19 + Math.random() * 0.08 : 0.34 + Math.random() * 0.10, 0.78, 0, false,
          { rise: 2.4 + Math.random() * 1.15, hot: true });
      }
      continue;
    }
    if (b.smoulder > (sim.time || 0) || b.stage >= 2) {
      // Smouldering: wispy grey smoke curling up from the broken roof, plus occasional dying coals.
      if (Math.random() < dt * 1.8) {
        const lx = (Math.random() - 0.5) * b.hw * 1.1, lz = (Math.random() - 0.5) * b.hd * 0.9;
        fx.smoke(b.x + lx * c + lz * s, gy + st.shape.eave + 0.3, b.z - lx * s + lz * c,
          (Math.random() - 0.5) * 0.5, 1.2 + Math.random() * 0.6, (Math.random() - 0.5) * 0.5,
          0.9 + Math.random() * 0.35, 8 + Math.random() * 4.5, 0.72, 0.54 + Math.random() * 0.12, 1.0, 0, false,
          { rise: 1.05 + Math.random() * 0.35 });
      }
      if (b.smoulder > (sim.time || 0) && Math.random() < dt * 1.1) {
        const lx = (Math.random() - 0.5) * b.hw, lz = (Math.random() - 0.5) * b.hd;
        fx.ember(b.x + lx * c + lz * s, gy + st.shape.eave + 0.4, b.z - lx * s + lz * c,
          WIND[0] * 0.5, 2.2 + Math.random() * 1.5, WIND[1] * 0.5, 0.28, 0.9 + Math.random() * 0.6,
          { coal: true, grav: 0.5, ad: 1.2, flutter: 1.4 });
      }
      continue;
    }
    if (!st.shape.chim || b.garrison || b.stage > 0 || Math.random() > dt * 0.95) continue;
    const q = st.shape.chim;
    const x = b.x + q[0] * c + q[2] * s, z = b.z - q[0] * s + q[2] * c;
    fx.smoke(x, gy + q[1] + 0.15, z, 0, 1.05, 0, 0.52, 7.5 + Math.random() * 4, 0.50, 0.82, 1.1, 0, false, { rise: 0.95 });
  }
  for (const s of sim.shots) {
    fx.P.add(s.x, s.y, s.z, 0, 0, 0, 0.42, 0, dt * 2.2, 0.1, 0.1, 0.12, 1);
    if (Math.random() < 0.4) fx.spark(s.x, s.y, s.z, 0, 0, 0, 0.14, 0.14, 0.7, 0.7, 0.72);
  }
  for (const r of sim.rockets) {
    // Directional fiery Congreve motor lance, sputtering golden spark shower, and a corkscrewing
    // smoke ribbon that tapers from tight hot exhaust into billowing drifting puffs.
    const dx = Math.sin(r.dir), dz = Math.cos(r.dir), travel = r.v * dt;
    const tailX = r.x - dx * 0.55, tailY = r.y, tailZ = r.z - dz * 0.55;
    fx.jet(tailX, tailY, tailZ, r.dir + Math.PI, -dx * 5, (Math.random() - 0.5) * 1.0, -dz * 5,
      1.05 + Math.random() * 0.30, Math.max(dt * 1.8, 0.055), 0.96);
    for (let s = 0; s < 2; s++) {
      const back = 8 + Math.random() * 11, spread = (Math.random() - 0.5) * 4.5;
      fx.ember(tailX, tailY, tailZ, -dx * back + dz * spread, (Math.random() - 0.5) * 2.8, -dz * back - dx * spread,
        0.26 + Math.random() * 0.12, 0.16 + Math.random() * 0.18, { grav: 4.5, ad: 1.5 });
    }
    const pieces = Math.max(1, Math.ceil(travel / 1.15));
    for (let i = 0; i < pieces; i++) {
      const fraction = i / pieces, behind = 0.95 + fraction * travel;
      const curl = Math.sin((r.t - dt * fraction) * 15 + r.ph);
      const hot = i === 0;
      fx.smoke(r.x - dx * behind, r.y - (r.vy || 0) * dt * fraction, r.z - dz * behind,
        -dx * 1.6 + dz * curl * 1.5, 0.55 + 0.55 * curl, -dz * 1.6 - dx * curl * 1.5,
        (hot ? 1.45 : 1.85) + 0.30 * curl, 2.6 + Math.random() * 1.2, hot ? 1.15 : 0.92,
        hot ? 0.96 : 0.86 + Math.random() * 0.08, 1.65, 0, false, { rise: 0.45 + 0.25 * Math.abs(curl) });
    }
    fx.smoke(tailX - dx * 0.45, tailY, tailZ - dz * 0.45, -dx * 4, 0.3, -dz * 4,
      1.15, 0.22, 1.2, 0.96, 2.2, 0, false, { rise: 0.3, hot: true });
  }
}

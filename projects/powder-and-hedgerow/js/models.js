'use strict';
// Every model in the game is a posed voxel figure baked to a low-res mesh at load time.
// Proportions follow a tin soldier: about 4.5 heads tall, oversized headgear, strong belts.
const VS = 0.14;
// lod[id] is the mesh to draw far off in place of mesh id (itself when it has none). lodK, when
// set, gives every mesh added a coarser copy that many times coarser (see Vox.coarse).
// mid[id] is the mesh to draw at the middle zooms (four to six pixels a pace). There a voxel of
// a soldier is smaller than a pixel, and his belts, lace and musket flicker as specks; the
// middle version is twice as coarse, with the coat and the hat carrying the figure and a thing
// one voxel thick (a musket, a sabre) kept as a clean line. midK, when set, makes one.
// plain: no contact shading for the meshes added (figures are lit evenly, see litFigure).
const Meshes = { list: [], byName: new Map(), lod: [], mid: [], lodK: 0, midK: 0, plain: false, lodPrefer: null, midPrefer: null, lodNeed: 0, kit: -1 };
// The coarser versions are made from lodSrc when it is given: the same pose without the bob of
// the step, which at a coarse grain shifts a head or a pair of legs from one block to the next
// and makes the figure change size from frame to frame. The middle version keeps the face, the
// coat and the trousers as its ruling colours (midPrefer), so the hat does not swallow the head
// nor the gaiters the legs.
function addMesh(name, vox, scale = VS, sway = 0, swayY = 0, lodK = Meshes.lodK, lodSrc = null) {
  const id = addMesh1(name, vox, scale, sway, swayY), src = lodSrc || vox;
  if (Meshes.midK > 1) Meshes.mid[id] = addMesh1(name + '.mid', src.coarse(Meshes.midK, Meshes.midPrefer || Meshes.lodPrefer, 2), scale * Meshes.midK, sway, swayY / Meshes.midK);
  Meshes.lod[id] = lodK > 1 ? addMesh1(name + '.far', src.coarse(lodK, Meshes.lodPrefer, Meshes.lodNeed), scale * lodK, sway, swayY / lodK) : id;
  return id;
}
function addMesh1(name, vox, scale, sway, swayY) {
  // Contact shading for everything built (houses, walls, bridges, carts), not for foliage,
  // which is lit as a mass, nor for figures.
  const bytes = meshVox(vox, scale, sway, swayY, sway || Meshes.plain ? 0 : 0.36);
  const id = Meshes.list.length;
  Meshes.lod[id] = id; Meshes.mid[id] = id;
  // Height, for how far a tree reaches when it comes down.
  const f = new Float32Array(bytes.buffer);
  let h = 0;
  for (let i = 1; i < f.length; i += 4) if (f[i] > h) h = f[i];
  Meshes.list.push({ name, bytes, count: bytes.length / 16, h, kit: Meshes.kit });
  Meshes.byName.set(name, id);
  return id;
}

const PAL = {
  skin: 0xe2ab7e, skinD: 0xc98c60, hair: 0x4a3020, black: 0x26262e, white: 0xf2eee2, offwhite: 0xd8d2c4,
  brass: 0xe0b040, steel: 0xb9c2cc, steelD: 0x7c8690, wood: 0xa06a36, woodD: 0x6e4524, leather: 0x6b4424,
  roll: 0x9a9aa2, frBlue: 0x2c52c4, frDark: 0x233a94, red: 0xd42c20, redD: 0x8e1a14, yellow: 0xe6c232,
  green: 0x2f8a3e, rifle: 0x2c6a3c, buff: 0xd8bf8c, grey: 0xa2a5ae, navy: 0x24386e, scarlet: 0xd42a1c,
  horseBay: 0x6e3c1e, horseBlack: 0x2a2226, horseChest: 0x94552a, horseGrey: 0xc9c7c2, hoof: 0x2a2420,
};

// Uniform specifications, taken from regulation plates. French line 1806-12: blue coat,
// white lapels, red collar and cuffs, white breeches, black gaiters, white belts, brass
// diamond plate. British line: red coat, facings on collar and cuffs, white lace across the
// chest, stovepipe shako with white-over-red plume, grey trousers.
const UNIFORMS = {
  frLine: { coat: PAL.frBlue, lapel: PAL.white, collar: PAL.red, cuff: PAL.red, legs: PAL.white, gaiter: PAL.black,
    belt: PAL.white, hat: 'shako', pom: PAL.green, turn: PAL.white, pack: PAL.leather },
  frGuard: { coat: PAL.frDark, lapel: PAL.white, collar: PAL.frDark, cuff: PAL.red, legs: PAL.white, gaiter: PAL.white,
    belt: PAL.white, hat: 'bearskin', pom: PAL.red, epa: PAL.red, turn: PAL.red, pack: PAL.leather },
  frVolt: { coat: PAL.frBlue, lapel: PAL.white, collar: PAL.yellow, cuff: PAL.red, legs: PAL.white, gaiter: PAL.black,
    belt: PAL.white, hat: 'shako', pom: PAL.yellow, epa: PAL.green, turn: PAL.white, pack: PAL.leather },
  frArty: { coat: PAL.frDark, lapel: PAL.frDark, collar: PAL.frDark, cuff: PAL.red, legs: PAL.frDark, gaiter: PAL.black,
    belt: PAL.white, hat: 'shako', pom: PAL.red, epa: PAL.red, turn: PAL.red, gunner: true },
  gbLine: { coat: PAL.red, lace: PAL.white, collar: PAL.yellow, cuff: PAL.yellow, legs: PAL.grey, gaiter: PAL.black,
    belt: PAL.white, hat: 'stovepipe', pom: PAL.white, pom2: PAL.red, turn: PAL.white, pack: 0x4a4038 },
  gbGuard: { coat: PAL.scarlet, lace: PAL.white, collar: PAL.navy, cuff: PAL.navy, legs: PAL.grey, gaiter: PAL.black,
    belt: PAL.white, hat: 'belgic', pom: PAL.white, pom2: PAL.red, epa: PAL.white, turn: PAL.white, pack: 0x4a4038 },
  gbRifle: { coat: PAL.rifle, lace: PAL.black, collar: PAL.black, cuff: PAL.black, legs: 0x1f3a27, gaiter: PAL.black,
    belt: PAL.black, hat: 'stovepipe', pom: PAL.green, turn: PAL.rifle, pack: PAL.black, rifle: true },
  gbArty: { coat: PAL.navy, lace: PAL.yellow, collar: PAL.scarlet, cuff: PAL.scarlet, legs: PAL.grey, gaiter: PAL.black,
    belt: PAL.white, hat: 'stovepipe', pom: PAL.white, turn: PAL.scarlet, gunner: true },
  gbRHA: { coat: PAL.navy, lace: PAL.yellow, collar: PAL.scarlet, cuff: PAL.scarlet, legs: PAL.grey, gaiter: PAL.black,
    belt: PAL.white, hat: 'tarleton', pom: PAL.white, turn: PAL.scarlet, gunner: true },
  frCuir: { coat: PAL.frBlue, cuirass: true, collar: PAL.red, cuff: PAL.red, legs: PAL.buff, gaiter: PAL.black, belt: PAL.white,
    hat: 'cuirhelm', pom: PAL.red, epa: PAL.red, turn: PAL.red, shab: PAL.frBlue, shabEdge: PAL.white, fleece: PAL.white,
    horses: [PAL.horseBay, PAL.horseBlack] },
  gbLD: { coat: PAL.navy, lace: PAL.white, collar: PAL.buff, cuff: PAL.buff, legs: PAL.grey, gaiter: PAL.black, belt: PAL.white,
    hat: 'tarleton', pom: PAL.white, turn: PAL.buff, shab: PAL.navy, shabEdge: PAL.buff, fleece: PAL.black,
    horses: [PAL.horseChest, PAL.horseBay] },
  gbHD: { coat: PAL.scarlet, lace: PAL.yellow, collar: PAL.navy, cuff: PAL.navy, legs: PAL.white, gaiter: PAL.black, belt: PAL.white,
    hat: 'bearskin', pom: PAL.white, turn: PAL.white, shab: PAL.navy, shabEdge: PAL.yellow, fleece: PAL.white,
    horses: [PAL.horseGrey, 0xa8a6a2] },
};

// Regiments with a dress of their own, by name (the roster gives the dress of the arm). Two French
// line regiments fight in their greatcoats with covered shakos, as on campaign. The light
// infantry is in blue throughout with green epaulettes. The 32nd has white facings, the 52nd and
// 71st the buff facings, buff belts and green plumes of light infantry. The 42nd and 79th are
// Highlanders in the kilt and feather bonnet (government tartan and blue facings for the 42nd,
// the red-lined Cameron tartan and green facings for the 79th). The 60th's riflemen have red
// facings and blue pantaloons. Cuirassier regiments are told by their facings (the 4th aurore,
// the 9th yellow), and the 12th Light Dragoons wear yellow.
Object.assign(UNIFORMS, {
  frCapote: { ...UNIFORMS.frLine, coat: 0xb4a688, lapel: null, capote: true, collar: 0xb4a688, cuff: 0xb4a688, turn: 0xb4a688, hat: 'shakoCov' },
  frLeger: { ...UNIFORMS.frLine, coat: PAL.frDark, lapel: PAL.frDark, collar: PAL.red, cuff: PAL.frDark, legs: PAL.frDark, epa: PAL.green },
  gb32: { ...UNIFORMS.gbLine, collar: PAL.white, cuff: PAL.white },
  gbBuff: { ...UNIFORMS.gbLine, collar: PAL.buff, cuff: PAL.buff, belt: PAL.buff, pom: PAL.green, pom2: null, epa: PAL.white },
  gb42: { ...UNIFORMS.gbLine, collar: PAL.navy, cuff: PAL.navy, legs: PAL.skin, hat: 'bonnet', pom: PAL.red, pom2: null, kilt: [0x21403a, 0x15223c], hose: [PAL.red, PAL.white] },
  gb79: { ...UNIFORMS.gbLine, collar: 0x2c5a34, cuff: 0x2c5a34, legs: PAL.skin, hat: 'bonnet', pom: PAL.white, pom2: null, kilt: [0x27463a, 0xa02c26], hose: [PAL.red, PAL.white] },
  gbRifle60: { ...UNIFORMS.gbRifle, collar: PAL.red, cuff: PAL.red, legs: 0x34487a },
  frCuir9: { ...UNIFORMS.frCuir, collar: PAL.yellow, cuff: PAL.yellow, turn: PAL.yellow, shabEdge: PAL.yellow },
});
Object.assign(UNIFORMS.frCuir, { collar: 0xf08a30, cuff: 0xf08a30, turn: 0xf08a30 });
Object.assign(UNIFORMS.gbLD, { collar: PAL.yellow, cuff: PAL.yellow, turn: PAL.yellow, shabEdge: PAL.yellow });
const REGIMENT_KIT = {
  '84e de Ligne': 'frCapote', '105e de Ligne': 'frCapote', '13e Leger': 'frLeger', '17e Leger': 'frLeger',
  '32nd Foot': 'gb32', '42nd Foot': 'gb42', '79th Foot': 'gb79', '52nd Foot': 'gbBuff', '71st Foot': 'gbBuff',
  '5/60th Rifles': 'gbRifle60', '9e Cuirassiers': 'frCuir9',
};

// Variety within a unit, at no cost in meshes. A soldier's plume, his shoulder straps, his
// trousers and (for a regiment in greatcoats) his coat are baked in four marker colours, and the
// renderer gives each man the real colours of his company from a small table (KITS: a row for
// each kind of infantry, eight companies across, four colours each). So one set of meshes
// serves the whole battalion, and the battalion is not one man copied fifty times. The variety
// is of the period: the grenadier company on one flank and the light company on the other with
// their own plumes and epaulettes or wings, greatcoats of several cloths, and here and there a
// man in campaign trousers. The pompon is the regiment's own in every centre company.
const MARK = { pom: 0xfe00fe, epa: 0x00fefe, legs: 0xfefe00, coat: 0xfe7f00 };
const KITS = [];
function kitRows(kind, u) {
  const base = [u.pom, u.epa || u.coat, u.legs, u.coat];
  const row = (o) => [o.pom !== undefined ? o.pom : base[0], o.epa !== undefined ? o.epa : base[1], o.legs !== undefined ? o.legs : base[2], o.coat !== undefined ? o.coat : base[3]];
  const R = PAL.red, W = PAL.white, Y = PAL.yellow, Gn = PAL.green;
  let v;
  // 0 and 3 to 5 the centre companies, 1 the grenadier company (red plume and epaulettes in the
  // French service, white shoulder wings in the British), 2 the light company (yellow and green,
  // or a green tuft and wings): the two flank companies every battalion had. 6 and 7 men in
  // campaign trousers of another cloth. The pompon is the regiment's own in every centre
  // company. What varies from man to man is the cloth: greatcoats in the beiges, greys and
  // browns they were issued in, trousers in white, buff and grey-brown.
  if (kind === 'frGuard') v = [{}, {}, {}, {}, {}, {}, {}, {}];
  else if (kind === 'frCapote') v = [{}, { pom: R, epa: R }, { pom: Y, epa: Gn, coat: 0x8b93a6 }, { coat: 0x94805e }, { coat: 0xa9a8a0 }, { coat: 0xc0b08c }, { coat: 0x8b93a6, legs: 0xb8a47c }, { coat: 0x94805e, legs: 0x8a7f72 }];
  else if (kind === 'frLeger') v = [{}, { pom: R, epa: R }, { pom: Y, epa: Y }, {}, {}, {}, { legs: W }, { legs: 0x8a8f9c }];
  else if (kind.startsWith('fr')) v = [{}, { pom: R, epa: R }, { pom: Y, epa: Gn }, {}, {}, {}, { legs: 0xb8a47c }, { legs: 0x8a7f72 }];
  else if (u.rifle) v = [{}, {}, {}, {}, {}, {}, { legs: 0x18301f }, { legs: 0x2f4a36 }];
  else if (u.kilt) v = [{}, { pom: W, epa: W }, { pom: Gn, epa: W }, {}, {}, {}, {}, {}];
  else if (kind === 'gbGuard') v = [{}, { epa: W }, { pom: Gn }, {}, {}, {}, {}, {}];
  else v = [{}, { epa: W }, { pom: Gn, epa: W }, {}, {}, {}, { legs: W }, { legs: 0x8c8478 }];
  return v.map(row);
}
// A man's company, fixed for him: the first eighth of a battalion's men are its grenadiers and
// the last eighth its light company (they stand on the flanks), the rest its centre companies in
// order, with one man in four of those in campaign trousers. Light troops have no flank companies.
function companyOf(m, u) {
  if (u.cat !== 'inf' || m.role) return 0;
  const n = u.n0 || 40, k = Math.max(2, n >> 3);
  if (u.T.form !== 'skirmish') { if (m.i < k) return 1; if (m.i >= n - k) return 2; }
  const h = hash2(m.i, 7, u.id);
  if (h < 0.14) return 6;
  if (h < 0.26) return 7;
  return [0, 3, 4, 5][Math.min(3, Math.floor((m.i / n) * 4))];
}

// The middle joint of a limb (knee, elbow) between its ends a and b, for bones of lengths la and
// lb, bent toward pole. A limb stretched past its length comes out straight.
function joint(a, b, la, lb, pole) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(d[0], d[1], d[2]) || 0.01, l = Math.min(L, la + lb - 0.01);
  const u = [d[0] / L, d[1] / L, d[2] / L];
  const t = (la * la - lb * lb + l * l) / (2 * l), h = Math.sqrt(Math.max(0, la * la - t * t));
  const k = pole[0] * u[0] + pole[1] * u[1] + pole[2] * u[2];
  const p = [pole[0] - k * u[0], pole[1] - k * u[1], pole[2] - k * u[2]], pl = Math.hypot(p[0], p[1], p[2]) || 1;
  const f = (t / l) * L;
  return [a[0] + u[0] * f + (p[0] / pl) * h, a[1] + u[1] * f + (p[1] / pl) * h, a[2] + u[2] * f + (p[2] / pl) * h];
}

function drawHat(v, u, y, z) {
  const K = 0x363644, TOP = 0x4c4e5e;
  switch (u.hat) {
    case 'shako': {
      v.box(-2, y, -2 + z, 2, y + 2, 1 + z, K);
      v.box(-2, y + 2, -2 + z, 2, y + 2, 1 + z, TOP);
      v.box(-2, y, 2 + z, 2, y, 2 + z, K);
      v.set(0, y + 1, 2 + z, PAL.brass); v.set(-1, y + 1, 2 + z, PAL.brass); v.set(1, y + 1, 2 + z, PAL.brass);
      v.box(0, y + 3, 1 + z, 0, y + 4, 1 + z, u.pom);
      break;
    }
    case 'shakoCov': {
      // The shako in its oilskin cover, as worn on campaign.
      v.box(-2, y, -2 + z, 2, y + 2, 1 + z, 0x2c2c34);
      v.box(-2, y + 2, -2 + z, 2, y + 2, 1 + z, 0x3c3c46);
      v.box(-2, y, 2 + z, 2, y, 2 + z, 0x2c2c34);
      v.set(0, y + 3, 1 + z, u.pom);
      break;
    }
    case 'bonnet': {
      // The Highland feather bonnet: a diced band, black ostrich feathers, a hackle at the side.
      v.box(-2, y, -2 + z, 2, y, 2 + z, (x, yy, zz) => ((x + zz) & 1 ? PAL.red : PAL.white));
      v.box(-2, y + 1, -2 + z, 2, y + 3, 2 + z, 0x25252c);
      v.box(-1, y + 4, -1 + z, 1, y + 4, 1 + z, 0x25252c);
      v.box(-3, y + 1, -1 + z, -3, y + 3, 1 + z, 0x25252c);
      v.box(2, y + 3, 1 + z, 2, y + 6, 1 + z, u.pom);
      break;
    }
    case 'stovepipe': {
      v.box(-2, y, -2 + z, 2, y + 3, 1 + z, K);
      v.box(-2, y + 3, -2 + z, 2, y + 3, 1 + z, TOP);
      v.box(-2, y, 2 + z, 2, y, 2 + z, K);
      v.box(-1, y + 1, 2 + z, 1, y + 2, 2 + z, PAL.brass);
      v.box(2, y + 4, z, 2, y + 5, z, u.pom);
      if (u.pom2) v.set(2, y + 3, z + 1, u.pom2);
      break;
    }
    case 'belgic': {
      v.box(-2, y, -2 + z, 2, y + 1, 1 + z, K);
      v.box(-2, y + 2, 0 + z, 2, y + 4, 1 + z, K);
      v.box(-2, y, 2 + z, 2, y, 2 + z, K);
      v.box(-1, y + 1, 2 + z, 1, y + 2, 2 + z, PAL.brass);
      v.box(2, y + 4, z, 2, y + 6, z, u.pom);
      if (u.pom2) v.set(2, y + 3, z, u.pom2);
      break;
    }
    case 'bearskin': {
      v.box(-3, y, -3 + z, 3, y + 5, 3 + z, K);
      v.box(-2, y + 6, -2 + z, 2, y + 7, 2 + z, K);
      v.box(-1, y + 8, -1 + z, 1, y + 8, 1 + z, TOP);
      v.box(-1, y + 2, -3 + z, 1, y + 4, -3 + z, PAL.red);
      v.box(3, y + 5, z, 3, y + 8, z, u.pom);
      v.set(0, y, 3 + z, PAL.brass);
      break;
    }
    case 'bicorne': {
      v.box(-5, y, z, 5, y + 1, z, K);
      v.box(-4, y + 2, z, 4, y + 2, z, K);
      v.box(-2, y + 3, z, 2, y + 3, z, K);
      v.box(-2, y, -1 + z, 2, y, 1 + z, K);
      v.set(1, y + 2, z + 1, PAL.red); v.set(2, y + 3, z + 1, PAL.white);
      break;
    }
    case 'tarleton': {
      v.box(-2, y, -2 + z, 2, y + 2, 2 + z, K);
      v.box(-2, y, -2 + z, 2, y, 2 + z, u.turn === PAL.buff || u.turn === PAL.yellow ? u.turn : 0x7a1c18);
      v.box(-2, y - 1, 2 + z, 2, y - 1, 3 + z, K);
      v.box(0, y + 3, -3 + z, 0, y + 4, 3 + z, K);
      v.box(-1, y + 3, -2 + z, 1, y + 3, 2 + z, TOP);
      v.box(2, y + 3, z, 2, y + 5, z, u.pom);
      break;
    }
    case 'cuirhelm': {
      v.box(-2, y, -2 + z, 2, y + 2, 2 + z, PAL.steel);
      v.box(-2, y, -2 + z, 2, y, 2 + z, PAL.black);
      v.box(-2, y - 1, 2 + z, 2, y - 1, 3 + z, PAL.black);
      v.box(0, y + 3, -2 + z, 0, y + 4, 2 + z, PAL.brass);
      v.seg([0, y + 4, -3 + z], [0, y - 4, -4 + z], PAL.black, 1);
      v.box(2, y + 3, 1 + z, 2, y + 6, 1 + z, u.pom);
      break;
    }
    default: v.box(-2, y, -2 + z, 2, y + 1, 2 + z, K);
  }
}

function drawUpper(v, u, hip, p) {
  const lean = p.lean || 0;
  const zo = (y) => Math.round((lean * (y - hip)) / 5);
  for (let y = hip; y <= hip + 4; y++) {
    const z = zo(y);
    v.box(-2, y, -1 + z, 2, y, 1 + z, u.coat);
    if (u.cuirass) {
      v.box(-2, y, -1 + z, 2, y, 1 + z, y < hip + 1 ? PAL.steelD : PAL.steel);
      v.box(0, y, 1 + z, 0, y, 1 + z, PAL.steelD);
    } else if (u.lapel && y > hip) {
      v.box(-1, y, 1 + z, 1, y, 1 + z, u.lapel);
    } else if (u.lace && y > hip && (y - hip) % 2 === 1) {
      v.box(-1, y, 1 + z, 1, y, 1 + z, u.lace);
    }
  }
  if (!u.cuirass) {
    for (let i = 0; i <= 4; i++) {
      const y = hip + i, z = zo(y);
      v.set(-2 + i, y, 2 + z, u.belt); v.set(2 - i, y, 2 + z, u.belt);
      v.set(-2 + i, y, -1 + z, u.belt); v.set(2 - i, y, -1 + z, u.belt);
    }
  }
  if (!p.mounted && !u.capote && !u.kilt) {
    v.box(-2, hip - 2, -1, 2, hip - 1, -1, u.coat);
    v.box(-1, hip - 2, -1, 1, hip - 2, -1, u.turn);
  }
  const zt = zo(hip + 4);
  v.box(-1, hip + 5, -1 + zt, 1, hip + 5, 1 + zt, u.collar);
  v.box(-1, hip + 6, -1 + zt, 1, hip + 8, 1 + zt, PAL.skin);
  v.box(-1, hip + 6, -1 + zt, 1, hip + 7, -1 + zt, PAL.hair);
  v.set(-1, hip + 7, 1 + zt, PAL.black); v.set(1, hip + 7, 1 + zt, PAL.black);
  v.set(0, hip + 6, 1 + zt, PAL.skinD);
  drawHat(v, u, hip + 9, zt);
  if (u.pack && !p.mounted) {
    v.box(-1, hip + 2, -2 + zt, 1, hip + 3, -2 + zt, u.pack);
    v.box(-1, hip + 4, -2 + zt, 1, hip + 4, -2 + zt, PAL.roll);
  }
  for (const side of [-1, 1]) {
    const hand = side < 0 ? p.armL : p.armR;
    if (!hand) continue;
    const dy = hip - 6;
    const sh = [side * 3, hip + 4, zt];
    const h = [hand[0], hand[1] + dy, hand[2]];
    // Shoulder to elbow to hand: the elbow hangs down and a little back and out.
    const el = joint(sh, h, 3, 3, [side * 0.35, -1, -0.6]);
    v.seg(sh, el, u.coat);
    v.seg(el, h, (t) => (t > 0.5 ? u.cuff : u.coat));
    v.set(h[0], h[1], h[2], PAL.skin);
    if (u.epa) { v.box(side * 3, hip + 5, zt - 1, side * 3, hip + 5, zt + 1, u.epa); }
    else v.set(side * 3, hip + 4, zt, u.collar);
  }
}

// Hip to knee to ankle. In the stride the leg coming forward is the one that swings: its foot
// leaves the ground and its knee bends, while the other stands straight under the man. (The
// foot never left the ground before: the lift was asked for only where the stride had none.)
function drawLegs(v, u, hip, p) {
  const st = p.stride || 0, lift = p.lift || 0, bone = (hip - 2) / 2 + 0.2;
  const thigh = u.kilt ? PAL.skin : u.legs;
  const shin = u.hose ? (t) => (t < 0.2 ? PAL.skin : Math.floor(t * 5) & 1 ? u.hose[1] : u.hose[0]) : (t) => (t > 0.2 ? u.gaiter : u.legs);
  for (const side of [-1, 1]) {
    const s = side < 0 ? st : -st;
    const fz = p.sideStep ? 0 : Math.round(s * 3), fy = lift && s < 0 ? Math.round(lift) : 0;
    const x = side * 1.5, H = [x, hip - 1, 0], A = [x + (p.sideStep ? Math.round(side * st) : 0), fy + 1, fz], K = joint(H, A, bone, bone, [0, 0, 1]);
    for (const dx of [-0.5, 0.5]) {
      v.seg([x + dx, H[1], H[2]], [K[0] + dx, K[1], K[2]], thigh);
      v.seg([K[0] + dx, K[1], K[2]], [A[0] + dx, A[1], A[2]], shin);
    }
    // (Both boots: the right one was given its corners the wrong way round and was never built.)
    const shift = A[0] - x;
    v.box(Math.min(side, side * 2) + shift, fy, fz, Math.max(side, side * 2) + shift, fy, fz + 1, PAL.black);
  }
  v.box(-2, hip - 1, -1, 2, hip - 1, 1, u.kilt ? u.kilt[0] : u.legs);
  if (u.kilt) {
    // The kilt to the knee, a little fuller at the hem, and the sporran.
    for (let y = hip - 3; y <= hip - 1; y++) {
      const w = y === hip - 3 ? 2 : 1;
      v.box(-2, y, -w, 2, y, w, (xx, yy, zz) => ((xx + 2 * yy + zz) % 3 === 0 ? u.kilt[1] : (xx + yy) & 1 ? u.kilt[0] : shade(u.kilt[0], 0.82)));
    }
    v.set(0, hip - 2, 2, PAL.white); v.set(0, hip - 3, 3, 0x3a3a3a);
  } else if (u.capote) {
    // The greatcoat's skirts to the knee, open down the front.
    for (let y = hip - 4; y <= hip - 1; y++) { v.box(-2, y, -1, 2, y, 1, u.coat); v.set(0, y, 1, 0x7d745c); }
  }
}

function drawKneelLegs(v, u, hip) {
  v.seg([-1.5, hip, 0], [-1.5, 2, 3], u.legs, 1);
  v.seg([-1.5, 2, 3], [-1.5, 0, 3], u.gaiter, 1);
  v.seg([1.5, hip, 0], [1.5, 0, 2], u.legs, 1);
  v.seg([1.5, 0, 2], [1.5, 0, -3], u.gaiter, 1);
}

function drawMusket(v, a, b, u, bayonet = true) {
  const steel = u && u.rifle ? 0x8a8a84 : PAL.steel;
  v.seg(a, b, (t) => (t < 0.34 ? PAL.wood : steel));
  if (bayonet && !(u && u.rifle)) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]);
    const e = [b[0] + (d[0] / l) * 4, b[1] + (d[1] / l) * 4, b[2] + (d[2] / l) * 4];
    v.seg(b, e, 0xf4f6f8);
  }
}

// The step in four: both feet down at full stride, then one leg passing the other with its
// foot clear of the ground and the body at its highest, and the same again on the other foot.
const STRIDE = [1, 0.15, -1, -0.15], LIFT = [0, 1.4, 0, 1.4], BOB = [0, 1, 0, 1];
function infantryPose(name, f = 0) {
  switch (name) {
    case 'sideStep': return { ...infantryPose('march', f), sideStep: true, bob: 0 };
    case 'present': return { stride: 0.35, armR: [3, 9, 2], armL: [1, 10, 5], gun: [[3, 6, 0], [1, 13, 12]] };
    case 'stand': return f ? { armR: [3, 9, 2], armL: [-3, 6, 0], gun: [[4, 0, 2], [4, 15, 2]] } : { armR: [3, 8, 2], armL: [-3, 6, 1], gun: [[3, 3, 2], [3, 18, 1]] };
    case 'march': return { stride: STRIDE[f], lift: LIFT[f], bob: BOB[f], armR: [3, 8, 2], armL: [-3, 7, f % 2 ? 1 : 2 - f], gun: [[3, 8, 3], [3, 18, -4]] };
    case 'run': return { stride: STRIDE[f] * 1.3, lift: LIFT[f] * 1.4, bob: BOB[f], lean: 1, armR: [3, 8, 3], armL: [0, 10, 5], gun: [[3, 7, 0], [1, 11, 13]] };
    case 'aim': return { stride: 0.5, armR: [2, 10, 2], armL: [1, 10, 6], lean: 1, gun: [[2, 10, 0], [1, 10.5, 14]] };
    case 'fire': return { stride: 0.5, armR: [2, 10, 1], armL: [1, 10, 5], lean: -1, gun: [[2, 10, -1], [1, 12, 13]] };
    // Loading, in the order of the drill: the musket brought down across the body, the hand to
    // the pouch for a cartridge with the butt grounded, the ramrod drawn and driven home (two
    // poses, alternated for the strokes), and the musket brought up again. The scene picks the
    // stage from how far the man's reload has run.
    case 'load': return [
      { stride: 0.3, armR: [2, 9, 3], armL: [0, 10, 6], gun: [[2, 4, 1], [1, 15, 8]] },
      { stride: 0.3, armR: [3, 6, -1], armL: [1, 9, 4], gun: [[2, 0, 4], [2, 15, 4]] },
      { stride: 0.3, armR: [2, 15, 4], armL: [1, 8, 4], gun: [[2, 0, 4], [2, 13, 4]], ramrod: [[2, 9, 4], [2, 17, 4]] },
      { stride: 0.3, armR: [2, 12, 4], armL: [1, 8, 4], gun: [[2, 0, 4], [2, 13, 4]], ramrod: [[2, 6, 4], [2, 14, 4]] },
      { stride: 0.3, armR: [2, 8, 2], armL: [1, 10, 6], gun: [[2, 6, 1], [1, 13, 11]] },
    ][f];
    case 'kneel': return { kneel: true, hip: 3, armR: [2, 10, 2], armL: [1, 9, 6], gun: [[2, 7, 0], [1, 9, 13]] };
    // A man who knelt to fire stays down to load, and takes the kick of his musket kneeling.
    case 'kload': return { kneel: true, hip: 3, armR: [2, f ? 10 : 12, 4], armL: [1, 9, 4], gun: [[2, 0, 4], [2, 11, 5]], ramrod: [[2, f ? 3 : 5, 4], [2, f ? 10 : 12, 4]] };
    case 'kfire': return { kneel: true, hip: 3, lean: -1, armR: [2, 10, 1], armL: [1, 9, 5], gun: [[2, 7, -1], [1, 10, 12]] };
    case 'brace': return { kneel: true, hip: 3, armR: [3, 8, 3], armL: [0, 9, 6], gun: [[3, 0, 0], [1, 13, 12]] };
    case 'flee': return { stride: STRIDE[f] * 1.4, lift: LIFT[f] * 1.5, bob: BOB[f], lean: 2, armR: [3, f % 2 ? 9 : 7, f < 2 ? 4 : -2], armL: [-3, f % 2 ? 7 : 9, f < 2 ? -2 : 4] };
    case 'surrender': return { armR: [3, 16, 1], armL: [-3, 16, 1] };
    case 'thrust': return f ? { stride: 1, lean: 2, armR: [2, 9, 6], armL: [0, 9, 9], gun: [[3, 8, 3], [1, 9, 19]] }
      : { stride: 0.3, lean: 0, armR: [3, 9, 1], armL: [1, 9, 5], gun: [[3, 9, -3], [1, 10, 12]] };
    default: return { armR: [3, 7, 1], armL: [-3, 7, 1] };
  }
}
function gunnerPose(name, f = 0) {
  switch (name) {
    case 'stand': return { stride: 0.25, armR: [4, 6, 2], armL: [-4, 6, 0] };
    case 'march': return { stride: STRIDE[f], lift: LIFT[f], bob: BOB[f], armR: [3, 6, f % 2 ? 1 : 2 - f], armL: [-3, 6, f % 2 ? 1 : f - 2] };
    case 'run': return { stride: STRIDE[f] * 1.3, lift: LIFT[f] * 1.4, bob: BOB[f], lean: 1, armR: [3, 7, 3], armL: [-3, 7, -1] };
    // The poses of the gun drill are made to the gun's own measures (gunVox: the bore nine and a
    // half voxels up, the muzzle sixteen forward of the axle, the wheels six out, the trail's
    // end twenty back) and to where Sim.crewDrill stands each man and turns him, so that hands
    // and tools meet the piece.
    // The sponge-and-rammer stands before the muzzle, a little to one side, facing the piece:
    // the staff lies along the bore, drawn back and then driven home.
    case 'ram': return f ? { stride: 1, lean: 2, armR: [3, 9.5, 7], armL: [2, 9.5, 11], rammer: [[3, 9.5, -1], [3, 9.5, 16]] }
      : { stride: 0.4, lean: 1, armR: [3, 9.5, 2], armL: [2, 9.5, 6], rammer: [[3, 9.5, -8], [3, 9.5, 9]] };
    case 'carry': return { armR: [2, 7, 4], armL: [-2, 7, 4], parcel: [0, 8, 5] };
    // The loader puts the charge in at the muzzle, from the other side of it.
    case 'charge': return { stride: 0.6, lean: 1, armR: [-1, 9.5, 6], armL: [-3, 9.5, 6], parcel: [-3, 9.5, 7] };
    // The firer stands clear of the wheel, turned to the piece, and reaches the linstock to the vent.
    case 'crouch': return { stride: 0.6, lean: 2, armR: [1, 8, 3], armL: [-4, 7, -1], linstock: [[1, 8, 3], [-5, 10.5, 10]] };
    // Running the gun up after the recoil: behind a wheel, both hands on its rim.
    case 'push': return { stride: 1, lean: 2, armR: [2, 8, 5], armL: [-1, 6, 5] };
    // Laying: a handspike under the end of the trail, heaving it round.
    case 'heave': return { stride: 0.7, lean: 2, armR: [2, 7, 1], armL: [0, 5, 3], spike: [[2, 0.5, 8], [1, 9, -1]] };
    // The gunner kneels at the breech, beside the trail, and sights along the barrel.
    case 'sight': return { kneel: true, hip: 3, lean: 1, armR: [3, 12, 5], armL: [1, 11, 4] };
    // The ventsman's thumb on the vent while the bore is sponged.
    case 'vent': return { stride: 0.4, lean: 1, armR: [4, 10.5, 5], armL: [-4, 6, -1] };
    default: return gunnerPose('stand');
  }
}

function soldier(u, p, item = 'gun') {
  const v = new Vox();
  const hip = (p.hip !== undefined ? p.hip : 6) + (p.bob || 0);
  if (p.kneel) drawKneelLegs(v, u, hip);
  else drawLegs(v, u, hip, p);
  drawUpper(v, u, hip, p);
  if (item === 'gun' && p.gun) drawMusket(v, p.gun[0], p.gun[1], u);
  if (p.ramrod) v.seg(p.ramrod[0], p.ramrod[1], PAL.steel);
  if (p.rammer) {
    v.seg(p.rammer[0], p.rammer[1], (t) => (t > 0.86 ? 0xc4beb0 : PAL.wood));
    const e = p.rammer[1];
    v.box(e[0], e[1] - 0.5, e[2] - 1, e[0], e[1] + 0.5, e[2], 0xc4beb0);
  }
  if (p.spike) v.seg(p.spike[0], p.spike[1], PAL.wood);
  if (p.linstock) v.seg(p.linstock[0], p.linstock[1], (t) => (t > 0.9 ? 0xff9020 : PAL.wood));
  if (p.parcel) { const q = p.parcel; v.box(q[0] - 1, Math.round(q[1]) - 1, q[2] - 1, q[0] + 1, Math.round(q[1]) + 1, q[2] + 1, 0xc8b890); }
  if (p.sword) v.seg(p.sword[0], p.sword[1], PAL.steel);
  if (p.drum) {
    v.ball(4, 6, 2, 2.6, (x, y) => (y >= 8 || y <= 4 ? PAL.white : y === 6 ? PAL.brass : PAL.frBlue));
    v.box(2, 8, 2, 5, 8, 3, PAL.offwhite);
    if (p.sticks) { v.seg([2, 9, 5], [4, 8 + p.sticks, 3], PAL.wood); v.seg([-1, 9, 5], [3, 10 - p.sticks, 3], PAL.wood); }
  }
  if (p.pole) {
    const y0 = p.poleY || 0;
    v.seg([4, y0, 2], [4, 38, 2], PAL.wood);
    v.set(4, y0, 2, PAL.brass);
    if (p.pole === 'fr') {
      // French 1804 Imperial Eagle finial atop the staff.
      v.box(4, 39, 2, 4, 41, 2, PAL.brass);
      v.set(4, 40, 1, PAL.brass); v.set(4, 40, 3, PAL.brass);
    } else {
      // British gilded spearhead finial atop the staff.
      v.box(4, 39, 2, 4, 41, 2, PAL.brass);
      v.set(4, 39, 1, PAL.brass); v.set(4, 39, 3, PAL.brass);
    }
  }
  return v;
}

function flagVox(side, f) {
  const v = new Vox();
  const Wd = 20, Hh = 14;
  let prevX = 4;
  for (let i = 0; i < Wd; i++) {
    const t = i / Wd;
    const xf = 4 + t * 3.0 + Math.sin(i * 0.5 + f * (TAU / 4)) * t * 2.0;
    const x0 = Math.round(xf);
    const xLo = i === 0 ? x0 : Math.min(x0, prevX + (x0 > prevX ? 1 : 0));
    const xHi = i === 0 ? x0 : Math.max(x0, prevX - (x0 < prevX ? 1 : 0));
    const yDrop = t * 1.1;
    for (let j = 0; j < Hh; j++) {
      let c;
      if (side === 0) {
        // French 1804 pattern: white lozenge with blue and red corners and gilt centre.
        const a = Math.abs(i - Wd / 2 + 0.5) / (Wd / 2), b = Math.abs(j - Hh / 2 + 0.5) / (Hh / 2);
        c = a + b < 1 ? PAL.white : (i < Wd / 2) === (j < Hh / 2) ? PAL.red : 0x2546a8;
        if (a + b < 0.34) c = PAL.brass;
      } else {
        // 1801 Union pattern: red cross and saltire fimbriated in white on royal blue.
        const a = i - Wd / 2 + 0.5, b = (j - Hh / 2 + 0.5) * (Wd / Hh);
        const diag = Math.abs(Math.abs(a) - Math.abs(b));
        c = 0x20429e;
        if (diag < 1.7) c = PAL.white;
        if (diag < 0.55) c = PAL.red;
        if (Math.abs(a) < 2.6 || Math.abs(b) < 2.6) c = PAL.white;
        if (Math.abs(a) < 1.35 || Math.abs(b) < 1.35) c = PAL.red;
      }
      for (let x = xLo; x <= xHi; x++) v.set(x, 38 - j - yDrop, 2 - 1 - i, c);
    }
    prevX = x0;
  }
  return v;
}

// A horse in one frame of its gait. Walk is four-beat, trot two-beat on diagonal pairs, gallop
// a bounding stride with the body rocking. Forelegs fold at the knee with the hoof tucked back,
// hind legs at the hock with the hoof brought under, as a horse's legs really bend.
function horseVox(col, gait, f, u) {
  const v = new Vox();
  const dark = shade(col, 0.78), mane = col === PAL.horseGrey ? 0xe8e6e2 : col === PAL.horseChest ? 0x3a2416 : PAL.black;
  const gal = gait === 'gallop', trot = gait === 'trot';
  const rise = gal ? [1, 0, -1, 0][f] : 0;
  const bob = trot ? [1, 0, 1, 0][f] : gait === 'walk' ? [0, 0, 1, 0][f] * 0 : 0;
  for (let z = -7; z <= 7; z++) {
    const e = Math.abs(z) > 5 ? 1 : 0;
    const dy = Math.round(rise * (z / 7)) + bob;
    v.box(-2 + e, 8 + e + dy, z, 2 - e, 12 - e + dy, z, col);
    v.box(-2 + e, 8 + e + dy, z, 2 - e, 8 + e + dy, z, dark);
  }
  // Head and neck: a nod at the walk, carried lower and stretched out at the gallop.
  const nod = gait === 'walk' ? [0, -1, 0, -1][f] : trot ? [0, -1, 0, -1][f] : 0;
  const nb = [0, 12 + rise + bob, 7], nt = [0, (gal ? 16 + rise : 18) + nod + bob, gal ? 12 : 10];
  v.seg(nb, nt, col, 2);
  v.seg([0, nb[1] + 2, nb[2] - 1], [0, nt[1] + 2, nt[2] - 1], mane);
  const hd = gal ? [0, 13 + rise, 16] : [0, 15 + nod + bob, 14];
  v.seg(nt, hd, col, 1);
  v.set(hd[0], hd[1] - 1, hd[2] + 1, dark);
  v.set(-1, nt[1] + 2, nt[2], dark); v.set(1, nt[1] + 2, nt[2], dark);
  v.set(-2, nt[1] - 1, nt[2] + 1, PAL.black); v.set(2, nt[1] - 1, nt[2] + 1, PAL.black);
  const tail = gal ? [0, 11, -13] : trot ? [0, 8, -12] : [0, 6, -10];
  v.seg([0, 12 - rise + bob, -7], tail, mane, 1);
  // Leg order: left fore, right fore, left hind, right hind.
  const phases = gal ? [0, 0.12, 0.5, 0.62] : trot ? [0, 0.5, 0.5, 0] : [0, 0.5, 0.25, 0.75];
  const legs = [[-2, 6], [2, 6], [-2, -6], [2, -6]];
  legs.forEach(([x, z], i) => {
    let fz = 0, lift = 0;
    if (gait !== 'stand') {
      const ph = (f / 4 + phases[i]) * TAU;
      const amp = gal ? 6 : trot ? 4.2 : 3, la = gal ? 4 : trot ? 3.4 : 2.4;
      fz = Math.sin(ph) * amp;
      lift = Math.max(0, Math.cos(ph)) * la;
    }
    const fore = z > 0;
    const top = [x, 8 + (fore ? rise : -rise) + bob, z];
    let joint, foot;
    if (fore) {
      joint = [x, 4.2 + lift * 0.55, z + fz * 0.55 + lift * 0.7];
      foot = [x, lift * 0.6, z + fz - lift * 0.5];
    } else {
      joint = [x, 4.6 + lift * 0.4, z + fz * 0.4 - lift * 0.6 - 0.8];
      foot = [x, lift * 0.6, z + fz + lift * 0.4];
    }
    v.seg(top, joint, dark, 1);
    v.seg(joint, foot, dark);
    v.set(foot[0], foot[1], foot[2], PAL.hoof);
  });
  if (u) {
    const by = bob;
    v.box(-3, 8 + by, -5, 3, 12 + by, 3, u.shab);
    v.box(-3, 8 + by, -5, 3, 8 + by, 3, u.shabEdge);
    v.box(-3, 8 + by, -5, -3, 12 + by, -5, u.shabEdge);
    v.box(3, 8 + by, -5, 3, 12 + by, -5, u.shabEdge);
    v.box(-2, 13 + by, -3, 2, 13 + by, 3, u.fleece);
    v.box(-2, 11 + by, -7, 2, 13 + by, -6, PAL.roll);
    v.seg([0, 14 + by, 9], hd, PAL.black);
  }
  return v;
}

function cavalry(u, col, gait, f, arm) {
  const v = horseVox(col, gait, f, u);
  const rise = gait === 'gallop' ? [1, 0, -1, 0][f] : 0;
  const hip = 14 + (gait === 'stand' ? 0 : gait === 'trot' ? [2, 0, 2, 0][f] : f % 2);
  // The rider goes with his horse: forward as it stretches in the gallop, back as it gathers.
  const p = { mounted: true, lean: (arm === 'charge' ? 2 : 0) + rise };
  if (arm === 'charge') { p.armR = [3, 12, 7]; p.armL = [-2, 7, 5]; }
  else if (arm === 'up') { p.armR = [3, 14, 2]; p.armL = [-2, 7, 5]; }
  else if (arm === 'down') { p.armR = [3, 8, 6]; p.armL = [-2, 7, 5]; }
  else { p.armR = [3, 7, 4]; p.armL = [-2, 7, 4]; }
  drawUpper(v, u, hip, p);
  for (const s of [-1, 1]) {
    v.seg([s * 3, hip, 1], [s * 4, hip - 4, 2], u.legs, 0);
    v.seg([s * 4, hip - 4, 2], [s * 4, hip - 8, 2], u.gaiter, 0);
    v.box(s * 4, hip - 6, 2, s * 4, hip - 8, 2, u.gaiter);
  }
  const dy = hip - 6;
  if (arm === 'charge') v.seg([3, 12 + dy, 7], [3, 13 + dy, 20], PAL.steel);
  else if (arm === 'up') v.seg([3, 14 + dy, 2], [3, 26 + dy, -3], PAL.steel);
  else if (arm === 'down') v.seg([3, 8 + dy, 6], [3, 1 + dy, 15], PAL.steel);
  else v.seg([3, 7 + dy, 4], [3, 17 + dy, 2], PAL.steel);
  return v;
}

function gunVox(side, howitzer, spin = 0) {
  const v = new Vox();
  const car = side === 0 ? 0x6e7c3c : 0x8a9096;
  const carD = shade(car, 0.72);
  const barrel = side === 0 ? 0xc9a23c : 0xb28a34;
  const barrelHi = mixc(barrel, 0xf6e294, 0.36);
  const barrelD = shade(barrel, 0.76);
  for (const s of [-1, 1]) {
    const x = s * 6;
    // Single-voxel iron tire and slim spokes leave open air inside each wheel at play zoom.
    for (let a = 0; a < 40; a++) {
      const t = (a / 40) * TAU;
      v.set(x, 6.5 + Math.cos(t) * 6.2, Math.sin(t) * 6.2, PAL.black);
    }
    for (let a = 0; a < 6; a++) {
      const t = (a / 6) * TAU + spin;
      const cy = Math.cos(t), sz = Math.sin(t);
      for (let r = 2; r <= 5; r++) v.set(x, 6.5 + cy * r, sz * r, car);
    }
    v.box(x, 6, 0, x, 7, 1, carD);
  }
  v.box(-6, 6, 0, 6, 7, 0, carD);
  // Symmetrical slim carriage cheeks keep daylight between the wheels, trail and bronze tube.
  for (const s of [-1, 1]) {
    for (let z = -20; z <= 2; z++) {
      const t = (2 - z) / 22;
      const x = s * (t < 0.55 ? 2 : 1);
      const y = Math.round(lerp(7, 0, t));
      v.set(x, y, z, car);
      if (y > 0) v.set(x, y - 1, z, carD);
    }
  }
  v.box(-1, 2, -14, 1, 2, -14, carD);
  v.box(-1, 0, -21, 1, 1, -20, carD);
  const len = howitzer ? 12 : 20;
  for (let z = -4; z <= len - 4; z++) {
    const t = (z + 4) / len;
    const cy = Math.round(lerp(9, 10, t));
    if (z <= 3) {
      v.box(-1, cy - 1, z, 1, cy + 1, z, (x, y) => (y === cy + 1 && x === 0 ? barrelHi : y === cy - 1 ? barrelD : barrel));
    } else {
      v.box(-1, cy, z, 1, cy, z, barrel);
      v.set(0, cy + 1, z, barrelHi);
      v.set(0, cy - 1, z, barrelD);
    }
  }
  v.set(0, 9, -5, barrelD);
  v.set(0, 9, -6, barrel);
  v.box(-2, 9, 1, 2, 9, 2, barrelD);
  v.box(-1, 9, len - 5, 1, 11, len - 4, (x, y) => (y === 11 ? barrelHi : y === 9 ? barrelD : barrel));
  v.set(0, 10, len - 3, PAL.black);
  return v;
}
function limberVox(side, spin = 0) {
  const v = new Vox();
  const car = side === 0 ? 0x6e7c3c : 0x8a9096;
  for (const s of [-1, 1]) {
    const x = s * 6;
    for (let a = 0; a < 36; a++) {
      const t = (a / 36) * TAU;
      v.set(x, 5.5 + Math.cos(t) * 5.2, Math.sin(t) * 5.2, PAL.black);
    }
    for (let a = 0; a < 6; a++) {
      const t = (a / 6) * TAU + spin;
      v.seg([x, 5.5, 0], [x, 5.5 + Math.cos(t) * 4.4, Math.sin(t) * 4.4], car);
    }
  }
  v.box(-5, 5, -1, 5, 6, 1, shade(car, 0.72));
  v.box(-4, 7, -3, 4, 10, 3, car);
  v.box(-4, 11, -3, 4, 11, 3, shade(car, 1.15));
  v.seg([0, 6, 2], [0, 5, 22], shade(car, 0.72), 1);
  return v;
}
// The gun team: three pairs of horses in draught, a driver riding the near horse of each pair.
function teamVox(u, col, f, gait = 'walk') {
  const v = new Vox();
  for (const [dx, dz] of [[-4, 0], [4, 0], [-4, 26], [4, 26], [-4, 52], [4, 52]]) {
    v.merge(horseVox(dx < 0 ? col : shade(col, 0.9), gait, (f + (dz / 26) * 1 + (dx > 0 ? 2 : 0)) % 4, null), dx, 0, dz);
  }
  const p = { mounted: true, armR: [3, 7, 4], armL: [-2, 7, 4] };
  for (const dz of [0, 26, 52]) {
    const rider = new Vox(), hip = 14 + (gait === 'trot' ? [2, 0, 2, 0][(f + dz / 26) % 4] : 0);
    drawUpper(rider, u, hip, p);
    for (const s of [-1, 1]) rider.seg([s * 3, hip, 1], [s * 4, hip - 7, 2], u.legs);
    v.merge(rider, -4, 0, dz);
  }
  return v;
}
// A musket thrown down in a rout.
function litterMusketVox() {
  const v = new Vox();
  v.seg([0, 0, -9], [0, 0, 3], PAL.wood, 0);
  v.seg([0, 0.4, 3], [0, 0.4, 11], PAL.steel, 0);
  return v;
}
function rocketFrameVox() {
  const v = new Vox();
  const w = 0x7a5a34;
  v.seg([0, 14, 2], [-5, 0, -2], w, 0);
  v.seg([0, 14, 2], [5, 0, -2], w, 0);
  v.seg([0, 14, 2], [0, 0, 10], w, 0);
  v.seg([0, 2, -8], [0, 16, 10], PAL.steelD, 1);
  v.box(-1, 15, 9, 1, 17, 12, 0x5e6670);
  v.set(0, 18, 13, PAL.red);
  return v;
}
function rocketVox() {
  const v = new Vox();
  v.box(-1, -1, 0, 1, 1, 7, 0x5e6670);
  v.set(0, 0, 8, PAL.red);
  v.seg([0, -1, 0], [0, -1, -16], PAL.wood);
  // The flight mesh carries its pilot flame so the exhaust stays on the motor between ticks.
  v.seg([0, 0, -1], [0, 0, -4], 0xffebaa);
  v.seg([0, 0, -5], [0, 0, -8], 0xffa043);
  return v;
}

const qz = (c, x, y, z, s, amt = 0.12) => shade(c, 1 + (Math.floor(hash2(x * 3 + z, y * 5 - z, s) * 4) / 3 - 0.5) * amt * 2);

function gableHouse(o) {
  const v = new Vox();
  const hw = o.w >> 1, hd = o.d >> 1, h = o.h, s = o.seed || 1;
  v.box(-hw, 0, -hd, hw, h, hd, (x, y, z) => {
    // A plinth of rubble stone, a course higher at the corners.
    if (y < 2) return qz(0x6e6a62, x, y, z, s, 0.14);
    if (o.stone) {
      // Coursed rubble: stones two or three long, every course offset, a few darker.
      const sx = Math.floor((x + z + (y % 2) * 1.5) / (2 + (y % 3 === 0 ? 1 : 0)));
      const k = hash2(sx, y, s + 3);
      return shade(o.wall, k < 0.2 ? 0.84 : k > 0.85 ? 1.08 : 0.94 + k * 0.1);
    }
    // Dressed stone at the corners of a plastered house, every other course reaching further.
    const qw = Math.floor(y / 2) % 2 ? 1 : 2;
    const corner = !o.timber && ((Math.abs(x) === hw && Math.abs(z) >= hd - qw) || (Math.abs(z) === hd && Math.abs(x) >= hw - qw));
    if (corner) return qz(0xb8b0a0, x, Math.floor(y / 2), z, s, 0.08);
    // Damp creeping up from the ground, weathered patches of limewash, the odd stain, and the
    // wall darkening under the eaves.
    if (y < 4 && hash2(x * 3 + z, y, s + 9) < 0.5 - y * 0.12) return shade(o.wall, 0.84);
    if (y === h) return shade(o.wall, 0.9);
    if (hash2(Math.floor((x + z) / 3), Math.floor(y / 3), s + 11) < 0.16) return shade(o.wall, 0.94);
    return hash2(x + z, y, s) < 0.05 ? shade(o.wall, 0.86) : o.wall;
  });
  if (o.timber) {
    // Close studding with a rail at the first floor and braces at the corners.
    const T = 0x4a3524;
    for (const zz of [hd, -hd]) {
      for (let x = -hw; x <= hw; x += 4) v.box(x, 2, zz, x, h, zz, T);
      v.box(-hw, h, zz, hw, h, zz, T);
      v.box(-hw, 7, zz, hw, 7, zz, T);
      v.seg([-hw, 2, zz], [-hw + 4, 7, zz], T); v.seg([hw, 2, zz], [hw - 4, 7, zz], T);
    }
    for (const xx of [hw, -hw]) { v.box(xx, h, -hd, xx, h, hd, T); v.box(xx, 7, -hd, xx, 7, hd, T); }
  }
  const roofC = (x, yy, z) => {
    // Under snow, the roof shows only in a few bare patches, mostly along the eaves.
    if (SNOWFALL && hash2(x * 7 + z, yy, s + 31) > (yy < h + 3 ? 0.45 : 0.07)) return shade(SNOWC, hash2(x, yy + z, s + 33) < 0.3 ? 0.95 : 1);
    if (o.thatch) {
      // Straw laid in courses, combed down the slope, with darker weathered streaks.
      const k = hash2(x, Math.floor(yy / 2), s + 6);
      return shade(o.roof, (yy % 2 ? 0.95 : 1.02) * (k < 0.15 ? 0.86 : 1));
    }
    if (o.slate) {
      // Slates in even courses, a few darker or patched.
      const k = hash2(Math.floor((x + (yy % 2)) / 2), yy, s + 4);
      return shade(o.roof, (yy % 2 ? 0.94 : 1) * (k < 0.12 ? 0.84 : k > 0.92 ? 1.1 : 1));
    }
    // Pantiles: rolls running down the slope, courses across, moss on the lower, shadier rows,
    // and the odd tile replaced in a brighter red.
    if (yy < h + 4 && hash2(x, yy * 5 + z, s + 4) < 0.16) return mixc(o.roof, 0x6a7a3a, 0.45);
    const k = hash2(x, yy * 3 + z, s + 8);
    if (k > 0.96) return shade(o.roof, 1.16);
    return shade(o.roof, (x % 3 === 0 ? 0.86 : 1) * (yy % 2 ? 0.96 : 1.02));
  };
  for (let i = 0; ; i++) {
    const zh = hd + 2 - i, y = h + 1 + i;
    if (zh < 0) break;
    v.box(-hw + 1, y, -zh + 2, hw - 1, y, zh - 2, o.wall);
    v.box(-hw - 1, y, -zh, hw + 1, y, -zh + 1, roofC);
    v.box(-hw - 1, y, zh - 1, hw + 1, y, zh, roofC);
    // A thatch is thick at the eave, and its edge is ragged.
    if (o.thatch && i === 0) {
      for (let x = -hw - 1; x <= hw + 1; x++) for (const zz of [-zh - 1, zh + 1]) if (hash2(x, zz, s + 2) < 0.75) v.set(x, y - 1, zz, shade(o.roof, 0.78));
    }
    // Bargeboards along the verge of a tiled roof.
    if (!o.thatch && i > 0) for (const xx of [-hw - 1, hw + 1]) { v.set(xx, y - 1, -zh, 0x4a3a2c); v.set(xx, y - 1, zh, 0x4a3a2c); }
    if (zh <= 1) {
      // The ridge: a roll of straw pegged down on a thatch, ridge tiles on the rest.
      const rc = o.thatch ? shade(o.roof, 0.82) : o.slate ? 0x5a5650 : shade(o.roof, 0.82);
      v.box(-hw - 1, y, -1, hw + 1, y, 1, (x) => (SNOWFALL ? SNOWC : o.thatch && x % 4 === 0 ? shade(rc, 0.85) : rc));
    }
  }
  const win = (x, y, z, axis, small) => {
    const G = 0x232a34, F = o.shutter || 0x466a4a;
    const tall = small ? 1 : 3;
    if (axis === 'z') {
      v.box(x - 1, y, z, x + 1, y + tall, z, G);
      // Glazing bars, and shutters folded back either side.
      v.box(x, y, z, x, y + tall, z, 0xcfc8b0);
      if (!small) v.box(x - 1, y + 2, z, x + 1, y + 2, z, 0xcfc8b0);
      v.box(x - 2, y, z, x - 2, y + tall, z, F); v.box(x + 2, y, z, x + 2, y + tall, z, F);
      // Sill below, lintel above, standing proud of the wall.
      const out = z > 0 ? 1 : -1;
      v.box(x - 1, y - 1, z + out, x + 1, y - 1, z + out, 0xd8d0bc);
      v.box(x - 2, y + tall + 1, z, x + 2, y + tall + 1, z, o.stone ? 0x8a8478 : 0x9a8a72);
    } else {
      v.box(x, y, z - 1, x, y + tall, z + 1, G);
      v.box(x, y, z, x, y + tall, z, 0xcfc8b0);
      v.box(x, y, z - 2, x, y + tall, z - 2, F); v.box(x, y, z + 2, x, y + tall, z + 2, F);
    }
  };
  // A tall window with a round head and leaded lights, set in a dressed-stone surround.
  const arch = (x, z) => {
    const G = 0x26303c, L = 0x3c4a58, S = 0xc8c0b0;
    v.box(x - 2, 3, z, x + 2, 12, z, S);
    v.box(x - 1, 4, z, x + 1, 11, z, (xx, yy) => ((xx + yy) % 3 === 0 ? L : G));
    v.set(x, 12, z, G);
    v.set(x - 1, 12, z, S); v.set(x + 1, 12, z, S); v.set(x, 13, z, S);
  };
  const dx = o.door || 0;
  if (!o.bare) {
    v.box(dx - 2, 0, hd, dx + 2, 8, hd, 0x4a3524);
    v.box(dx - 1, 0, hd, dx + 1, 7, hd, (x, y) => (y === 4 ? shade(o.doorC || 0x6a3a22, 0.8) : o.doorC || 0x6a3a22));
    v.box(dx - 2, 0, hd + 1, dx + 2, 0, hd + 2, 0x8a8478);
    // A hood over the door on brackets.
    if (!o.arched) v.box(dx - 3, 9, hd + 1, dx + 3, 9, hd + 2, o.thatch ? shade(o.roof, 0.8) : shade(o.roof || 0x8a4a30, 0.9));
    for (let x = -hw + 5; x <= hw - 4; x += 8) {
      if (o.arched) { if (Math.abs(x - dx) > 3) arch(x, hd); arch(x, -hd); continue; }
      if (Math.abs(x - dx) > 3) { win(x, 5, hd, 'z'); }
      win(x, 5, -hd, 'z');
    }
    if (o.h > 14) for (let x = -hw + 5; x <= hw - 4; x += 8) { win(x, 12, hd, 'z'); win(x, 12, -hd, 'z'); }
    if (!o.arched) {
      win(hw, 5, 0, 'x'); win(-hw, 5, 0, 'x');
      // A small window lighting the loft, high in each gable.
      if (hd >= 8) { win(hw, h + 3, 0, 'x', true); win(-hw, h + 3, 0, 'x', true); }
    } else {
      // Buttresses between the windows, stepping in as they rise.
      for (let x = -hw + 9; x <= hw - 4; x += 8) for (const zz of [hd, -hd]) {
        const out = zz > 0 ? 1 : -1;
        v.box(x, 0, zz + out, x, h - 4, zz + out * 2, (xx, y, z) => qz(o.wall, xx, y, z, s, 0.08));
        v.box(x, h - 3, zz + out, x, h - 1, zz + out, (xx, y, z) => qz(o.wall, xx, y, z, s, 0.08));
      }
    }
  }
  if (o.chimney !== false) {
    for (const cx of o.chimneys || [hw - 4]) {
      const top = h + hd + 5;
      v.box(cx - 1, h, -1, cx + 1, top - 1, 1, (x, y, z) => qz(0x7a6e62, x, y, z, s, 0.15));
      // A projecting cap course, soot-black at the flue.
      v.box(cx - 2, top - 1, -2, cx + 2, top - 1, 2, 0x8a8074);
      v.box(cx - 1, top, -1, cx + 1, top, 1, 0x5a524a);
      v.set(cx, top, 0, 0x1e1e20);
    }
  }
  return v;
}
// Window openings of a gabled house in model units: [x, y, z, outward x, outward z].
function houseWindows(o, s) {
  const hw = o.w >> 1, hd = o.d >> 1, dx = o.door || 0, out = [];
  for (let x = -hw + 5; x <= hw - 4; x += 8) {
    if (Math.abs(x - dx) > 3) out.push([x * s, 6.5 * s, hd * s, 0, 1]);
    out.push([x * s, 6.5 * s, -hd * s, 0, -1]);
    if (o.h > 14) out.push([x * s, 13.5 * s, hd * s, 0, 1]);
  }
  out.push([hw * s, 6.5 * s, 0, 1, 0], [-hw * s, 6.5 * s, 0, -1, 0]);
  const chim = o.chimney === false ? null : [(hw - 4) * s, (o.h + hd + 6) * s, 0];
  return { win: out, ridge: (o.h + hd + 2) * s, eave: o.h * s, hw: hw * s, chim };
}
function musketPokeVox() {
  const v = new Vox();
  // Stock and barrel thrust out over the sill, with a glint of steel at the muzzle.
  v.box(0, 0, -4, 1, 1, 5, 0x4a3020);
  v.box(0, 1, 6, 0, 1, 11, 0x9aa0a8);
  v.box(0, 0, 0, 1, 2, 1, 0x2a2a2c);
  return v;
}
function roofFlagVox(side, f) {
  const v = flagVox(side, f);
  v.box(4, 0, 2, 4, 38, 2, PAL.wood);
  v.box(4, 39, 2, 4, 40, 2, PAL.brass);
  return v;
}
function barnVox() {
  const o = { w: 34, d: 18, h: 11, wall: 0x7a5a3c, roof: 0x8a4a30, chimney: false, seed: 9, bare: true };
  const v = gableHouse(o);
  const hw = 17, hd = 9, h = 11, P = 0x4a3524, D = 0x22180f;
  // Weatherboarding: upright planks each its own shade, on posts and a mid rail. The gables are
  // boarded too, inside the verges.
  const plank = (u, k) => shade(0x7a5a3c, 0.8 + hash2(u, k, 9) * 0.24);
  for (const zz of [hd, -hd]) for (let x = -hw; x <= hw; x++) for (let y = 2; y <= h; y++) {
    v.set(x, y, zz, x % 6 === 0 ? P : y === 6 ? shade(P, 1.2) : plank(x, zz));
  }
  for (const xx of [hw, -hw]) for (let z = -hd; z <= hd; z++) for (let y = 2; y <= h; y++) {
    v.set(xx, y, z, z % 6 === 0 ? P : y === 6 ? shade(P, 1.2) : plank(z, xx));
  }
  for (const xx of [hw - 1, -(hw - 1)]) for (let y = h + 1; y <= h + hd + 1; y++) {
    const lim = hd - (y - h - 1);
    for (let z = -lim; z <= lim; z++) v.set(xx, y, z, plank(z, xx + 1));
  }
  // Cart doors, ledged and braced, standing a hand's breadth ajar.
  const leaf = (xa, xb, flip) => {
    v.box(xa, 0, hd + 1, xb, 10, hd + 1, (x, y) => shade(0x8a6a44, 0.86 + hash2(x, 3, 9) * 0.2));
    for (const y of [1, 5, 9]) v.box(xa, y, hd + 1, xb, y, hd + 1, P);
    v.seg([flip ? xb : xa, 1, hd + 1], [flip ? xa : xb, 5, hd + 1], P);
    v.seg([flip ? xb : xa, 5, hd + 1], [flip ? xa : xb, 9, hd + 1], P);
  };
  v.box(-6, 0, hd, 6, 11, hd, D);
  leaf(-6, -1, false); leaf(1, 6, true);
  v.box(-7, 11, hd + 1, 7, 11, hd + 1, P);
  v.box(-2, 0, -hd, 2, 8, -hd, D);
  v.box(-2, 0, -hd - 1, -1, 8, -hd - 1, 0x8a6a44);
  // A loft door in one gable with hay showing and a hoist beam over it, slits for air in the
  // other.
  v.box(hw - 1, h + 2, -2, hw - 1, h + 5, 2, D);
  v.box(hw - 1, h + 2, -2, hw - 1, h + 2, 2, 0xc8a850);
  v.set(hw - 1, h + 3, -1, 0xb89840); v.set(hw - 1, h + 3, 1, 0xc8a850);
  v.box(hw, h + 6, 0, hw + 3, h + 6, 0, P);
  v.box(hw + 3, h + 3, 0, hw + 3, h + 5, 0, 0x8a7a5a);
  for (const z of [-3, 0, 3]) v.box(-(hw - 1), h + 2, z, -(hw - 1), h + 5, z, D);
  // Loopholes knocked through where a garrison would fire from (see houseWindows).
  for (let x = -hw + 5; x <= hw - 4; x += 8) {
    if (Math.abs(x) > 3) v.box(x, 6, hd + 0, x, 7, hd, D);
    v.box(x, 6, -hd, x, 7, -hd, D);
  }
  return v;
}
function churchVox() {
  const wall = 0xb2aca0, slate = 0x4e5560;
  const v = gableHouse({ w: 30, d: 16, h: 16, wall, roof: slate, slate: true, stone: true, arched: true, chimney: false, door: 0, seed: 21 });
  // The west tower: coursed stone with dressed quoins, string courses, a belfry with louvred
  // openings on every face, a clock, and a slated spire.
  const x0 = -25, x1 = -13, cx = -19, H = 30;
  const stone = (x, y, z) => {
    if (Math.abs(Math.abs(x - cx) - 6) < 1 && Math.abs(Math.abs(z) - 6) < 1) return Math.floor(y / 2) % 2 ? 0xc8c2b4 : 0xbcb5a6;
    const k = hash2(Math.floor((x + z + (y % 2) * 1.5) / 2), y, 22);
    return shade(wall, k < 0.2 ? 0.84 : k > 0.85 ? 1.08 : 0.94 + k * 0.1);
  };
  v.box(x0, 0, -6, x1, H, 6, stone);
  for (const y of [11, 21]) v.box(x0 - 1, y, -7, x1 + 1, y, 7, 0xc4bcac);
  v.box(x0 - 1, H, -7, x1 + 1, H, 7, 0xc4bcac);
  const louvre = (y) => (y % 2 ? 0x1e2228 : 0x6a6458);
  for (const s of [-1, 1]) {
    for (const d of [-2, 2]) {
      v.box(cx + d, 23, s * 6, cx + d + (d > 0 ? 1 : -1), 27, s * 6, (x, y) => louvre(y));
      v.box(s > 0 ? x1 : x0, 23, d, s > 0 ? x1 : x0, 27, d + (d > 0 ? 1 : -1), (x, y) => louvre(y));
    }
    // The clock, on the faces to the nave's front and back.
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (a * a + b * b <= 5) v.set(cx + a, 16 + b, s * 7, a * a + b * b > 3 ? 0x2a2a2c : 0xe8e2d0);
    v.set(cx, 16, s * 7, 0x2a2a2c); v.set(cx, 17, s * 7, 0x2a2a2c); v.set(cx + 1, 16, s * 7, 0x2a2a2c);
  }
  // The west door, round-headed, in the tower's foot.
  v.box(cx - 2, 0, 6, cx + 2, 8, 6, 0xc8c0b0);
  v.box(cx - 1, 0, 6, cx + 1, 7, 6, 0x5a3020);
  v.set(cx, 8, 6, 0x5a3020);
  for (let y = H + 1; y <= H + 24; y++) {
    const hh = Math.round(5.4 * Math.pow(1 - (y - H - 1) / 24, 1.15));
    v.box(cx - hh, y, -hh, cx + hh, y, hh, (x, yy, z) => shade(slate, (yy % 2 ? 0.92 : 1) * (hash2(x + z, yy, 23) < 0.1 ? 0.86 : 1)));
  }
  v.box(cx, H + 25, 0, cx, H + 30, 0, PAL.brass);
  v.box(cx - 1, H + 28, 0, cx + 1, H + 28, 0, PAL.brass);
  return v;
}
function windmillBase() {
  const v = new Vox();
  // A tower mill of rendered brick, tapering, tarred at the foot, with a door, a window to
  // each floor, and the stage round its middle from which the miller set the sails.
  for (let y = 0; y < 36; y++) {
    const r = 9 - y * 0.12;
    v.ball(0, y, 0, r, (x, yy, z) => {
      if (yy < 3) return qz(0x4e4a46, x, yy, z, 3, 0.1);
      const k = hash2(Math.floor((x + z) / 2), Math.floor(yy / 2), 3);
      return shade(0xcfc6b2, (k < 0.15 ? 0.9 : 1) * (yy > 33 ? 0.86 : 1));
    }, 0.15);
  }
  v.box(-2, 0, 8, 2, 8, 9, 0x4a3524);
  v.box(-1, 0, 9, 1, 7, 9, 0x6a3a22);
  v.box(-2, 0, 10, 2, 0, 11, 0x8a8478);
  for (const [x, y, z] of [[0, 20, 7], [7, 9, 0], [-6, 27, 0], [0, 29, -6]]) {
    if (z) v.box(-1, y, z, 1, y + 2, z + Math.sign(z), 0x232a34);
    else v.box(x, y, -1, x + Math.sign(x), y + 2, 1, 0x232a34);
  }
  for (let x = -11; x <= 11; x++) for (let z = -11; z <= 11; z++) {
    const d = Math.hypot(x, z);
    if (d < 7 || d > 10.6) continue;
    v.set(x, 15, z, (Math.round(Math.atan2(z, x) * 8) & 1) ? 0x7a5a3c : 0x6a4a30);
    if (d > 9.8) {
      v.set(x, 17, z, PAL.woodD);
      if ((Math.round(Math.atan2(z, x) * 6) & 3) === 0) v.set(x, 16, z, PAL.woodD);
    }
  }
  for (let a = 0; a < 8; a++) {
    const c = Math.cos((a / 8) * TAU), s = Math.sin((a / 8) * TAU);
    v.seg([c * 7.3, 11, s * 7.3], [c * 9.8, 14.5, s * 9.8], PAL.woodD);
  }
  // The cap: a boarded hood shaped like an upturned boat, turned to the wind by the tail pole
  // that reaches down behind to the ground.
  for (let y = 0; y <= 6; y++) {
    const w = Math.round(5.6 - y * 0.85), z0 = Math.round(-6 + y * 0.6), z1 = Math.round(8 - y * 0.4);
    if (w < 0) break;
    v.box(-w, 36 + y, z0, w, 36 + y, z1, (x, yy, z) => (Math.abs(x) === w && y < 6 ? 0x4e3624 : qz(0x6a4a30, x, yy, z, 5, 0.1)));
  }
  v.box(-1, 37, 8, 1, 39, 11, PAL.woodD);
  v.seg([0, 37, -6], [0, 3, -21], PAL.woodD);
  v.seg([1, 37, -6], [1, 3, -21], PAL.woodD);
  v.seg([0, 41, -4], [0, 22, -13], PAL.woodD);
  v.box(-1, 0, -22, 1, 3, -21, 0x5a4a38);
  return v;
}
function windmillSails(f) {
  const v = new Vox();
  for (let k = 0; k < 4; k++) {
    const t = (k / 4) * TAU + (f / 8) * (TAU / 4);
    const c = Math.cos(t), s = Math.sin(t);
    for (let r = 2; r < 25; r++) {
      v.set(c * r, 38 + s * r, 12, PAL.woodD);
      if (r > 5) for (let w = 1; w < 6; w++) {
        const x = c * r - s * w, y = 38 + s * r + c * w;
        v.set(x, y, 12, (w + r) % 3 === 0 ? PAL.woodD : 0xd8d0b8);
      }
    }
  }
  return v;
}
// A long grey-stone courtyard barn: coursed rubble walls, dressed quoins, an arched cart
// entrance on +Z with ledged oak double doors standing ajar, a gable loft shutter and hoist
// beam, and loopholes knocked through at the garrison window positions.
function stoneBarnVox() {
  const wall = 0x969288, slate = 0x505660;
  const o = { w: 36, d: 18, h: 12, wall, roof: slate, slate: true, stone: true, chimney: false, seed: 17, bare: true };
  const v = gableHouse(o);
  const hw = 18, hd = 9, h = 12, P = 0x463422, D = 0x22180f, Q = 0xb0aaa0;
  // Dressed stone quoins at the four corners.
  for (let y = 2; y <= h; y++) {
    const qw = Math.floor(y / 2) % 2 ? 1 : 2, c = Math.floor(y / 2) % 2 ? Q : shade(Q, 0.93);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      v.box(sx * hw, y, sz * (hd - qw), sx * hw, y, sz * hd, c);
      v.box(sx * (hw - qw), y, sz * hd, sx * hw, y, sz * hd, c);
    }
  }
  // Arched dressed-stone cart entrance on +Z with slightly ajar double timber doors.
  v.box(-6, 0, hd, 6, 10, hd, D);
  for (let x = -6; x <= 6; x++) {
    const archY = Math.round(9 + 2 * Math.sqrt(Math.max(0, 1 - (x / 6.5) ** 2)));
    v.set(x, archY, hd, (x & 1) ? Q : shade(Q, 0.92));
    if (Math.abs(x) <= 5) v.box(x, 0, hd, x, archY - 1, hd, D);
    if (SNOWFALL && archY >= 10 && hash2(x, 1, 17) > 0.3) v.set(x, archY + 1, hd + 1, SNOWC);
  }
  for (const sx of [-1, 1]) v.box(sx * 6, 0, hd, sx * 6, 9, hd, Q);
  v.box(-1, 11, hd + 1, 1, 11, hd + 1, shade(Q, 1.04));
  const leaf = (xa, xb, flip) => {
    v.box(xa, 0, hd + 1, xb, 9, hd + 1, (x) => shade(0x6e543a, 0.86 + hash2(x, 4, 17) * 0.2));
    for (const y of [1, 5, 8]) v.box(xa, y, hd + 1, xb, y, hd + 1, P);
    v.seg([flip ? xb : xa, 1, hd + 1], [flip ? xa : xb, 5, hd + 1], P);
    v.seg([flip ? xb : xa, 5, hd + 1], [flip ? xa : xb, 8, hd + 1], P);
  };
  leaf(-5, -1, false); leaf(1, 5, true);
  // Smaller timber back door on -Z under a stone lintel.
  v.box(-2, 0, -hd, 2, 7, -hd, D);
  v.box(-2, 0, -hd - 1, -1, 7, -hd - 1, 0x6e543a);
  v.box(-3, 8, -hd, 3, 8, -hd, Q);
  // Loft shutter with hoist beam on +X gable, ventilation slits on -X gable.
  v.box(hw - 1, h + 2, -2, hw - 1, h + 5, 2, D);
  v.box(hw - 1, h + 2, 1, hw - 1, h + 5, 2, 0x685038);
  v.box(hw, h + 6, 0, hw + 3, h + 6, 0, P);
  v.box(hw + 3, h + 3, 0, hw + 3, h + 5, 0, 0x7c7056);
  for (const z of [-3, 0, 3]) v.box(-(hw - 1), h + 2, z, -(hw - 1), h + 5, z, D);
  // Garrison loopholes at houseWindows positions.
  for (let x = -hw + 5; x <= hw - 4; x += 8) {
    if (Math.abs(x) > 6) v.box(x, 6, hd, x, 7, hd, D);
    v.box(x, 6, -hd, x, 7, -hd, D);
  }
  for (const sx of [-1, 1]) v.box(sx * hw, 6, 0, sx * hw, 7, 0, D);
  return v;
}
// A round stone dovecote (colombier / pigeonnier) with a projecting stone rat-ledge
// string course, small doorway, pigeon holes under the eaves, and a conical slate roof.
function dovecoteVox() {
  const v = new Vox();
  const wall = 0xaaa294, slate = 0x505660, trim = 0xbcb6a8;
  for (let y = 0; y <= 12; y++) {
    const r = y === 8 ? 5.6 : 5.2 - y * 0.025;
    v.ball(0, y, 0, r, (x, yy, z) => {
      if (yy < 2) return qz(0x6e6a62, x, yy, z, 23, 0.14);
      if (yy === 8) return SNOWFALL && hash2(x, z, 24) > 0.35 ? SNOWC : qz(trim, x, yy, z, 23, 0.07);
      const sx = Math.floor((x + z + (yy % 2) * 1.5) / 2);
      const k = hash2(sx, yy, 23);
      return shade(wall, k < 0.2 ? 0.85 : k > 0.85 ? 1.07 : 0.94 + k * 0.09);
    }, 0.15);
  }
  // Small timber door on +Z and pigeon entry openings high under the eaves.
  v.box(-1, 0, 4, 1, 5, 5, 0x4a3524);
  v.box(-1, 0, 5, 1, 4, 5, 0x62442c);
  v.box(-2, 6, 5, 2, 6, 5, trim);
  v.box(-1, 0, 6, 1, 0, 6, 0x868076);
  for (const [x, z] of [[0, 5], [5, 0], [-5, 0], [0, -5]]) v.set(x, 11, z, 0x22262c);
  // Steep conical slate roof with overhanging eaves and a small finial.
  for (let i = 0; i <= 8; i++) {
    const y = 13 + i, r = Math.max(0.6, 5.8 - i * 0.65);
    v.ball(0, y, 0, r, (x, yy, z) => {
      if (SNOWFALL && hash2(x * 7 + z, yy, 25) > (i < 2 ? 0.42 : 0.08)) return shade(SNOWC, hash2(x, yy + z, 26) < 0.3 ? 0.95 : 1);
      const k = hash2(Math.floor((x + z) / 2), yy, 27);
      return shade(slate, (yy % 2 ? 0.94 : 1) * (k < 0.14 ? 0.86 : k > 0.9 ? 1.08 : 1));
    }, 0.15);
  }
  v.box(0, 21, 0, 0, 22, 0, trim);
  return v;
}
// A modest rural stone wayside chapel: buttressed single nave, lancet arched windows,
// steep slate roof, and an open stone-and-timber bell-cote on the -X gable.
function chapelVox() {
  const wall = 0xaea89c, slate = 0x4c535e, trim = 0xc2bcb0;
  const o = { w: 28, d: 16, h: 12, wall, roof: slate, slate: true, stone: true, chimney: false, bare: true, seed: 29 };
  const v = gableHouse(o);
  const hw = 14, hd = 8, h = 12;
  // Corner quoins.
  for (let y = 2; y <= h; y++) {
    const qw = Math.floor(y / 2) % 2 ? 1 : 2, c = Math.floor(y / 2) % 2 ? trim : shade(trim, 0.93);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      v.box(sx * hw, y, sz * (hd - qw), sx * hw, y, sz * hd, c);
      v.box(sx * (hw - qw), y, sz * hd, sx * hw, y, sz * hd, c);
    }
  }
  // Round-headed dressed-stone entrance door on +Z with stone step and slate hood.
  v.box(-2, 0, hd, 2, 8, hd, trim);
  v.box(-1, 0, hd, 1, 7, hd, (x, y) => (y === 4 ? 0x442818 : 0x563422));
  v.set(0, 8, hd, 0x563422);
  v.box(-2, 0, hd + 1, 2, 0, hd + 2, 0x8a8478);
  v.box(-3, 9, hd + 1, 3, 9, hd + 2, SNOWFALL ? SNOWC : slate);
  // Small arched lancet windows at the exact houseWindows positions.
  const lancet = (x, z, axis) => {
    const G = 0x26303c, L = 0x3c4a58;
    if (axis === 'z') {
      v.box(x - 2, 4, z, x + 2, 9, z, trim);
      v.box(x - 1, 5, z, x + 1, 8, z, (xx, yy) => ((xx + yy) % 3 === 0 ? L : G));
      v.set(x, 9, z, G); v.set(x, 10, z, trim);
    } else {
      v.box(x, 4, z - 2, x, 9, z + 2, trim);
      v.box(x, 5, z - 1, x, 8, z + 1, (xx, yy, zz) => ((zz + yy) % 3 === 0 ? L : G));
      v.set(x, 9, z, G); v.set(x, 10, z, trim);
    }
  };
  for (let x = -hw + 5; x <= hw - 4; x += 8) {
    if (Math.abs(x) > 3) lancet(x, hd, 'z');
    lancet(x, -hd, 'z');
  }
  lancet(hw, 0, 'x'); lancet(-hw, 0, 'x');
  // Stepped buttresses along both long walls.
  for (const x of [-5, 3]) for (const zz of [hd, -hd]) {
    const out = zz > 0 ? 1 : -1;
    v.box(x, 0, zz + out, x, 7, zz + out * 2, (xx, y, z) => qz(wall, xx, y, z, 29, 0.08));
    v.box(x, 8, zz + out, x, 10, zz + out, (xx, y, z) => qz(wall, xx, y, z, 29, 0.08));
    if (SNOWFALL) v.set(x, 8, zz + out * 2, SNOWC);
  }
  // Open stone-and-timber bell-cote on the -X gable end of the ridge, open along Z so the
  // bronze bell shows through the arch from front and back, topped with a quiet brass cross.
  const bx = -11;
  v.box(bx - 2, h + hd - 2, -1, bx + 2, h + hd + 1, 1, (x, y, z) => qz(wall, x, y, z, 30, 0.08));
  for (const sx of [-2, 2]) v.box(bx + sx, h + hd + 2, -1, bx + sx, h + hd + 6, 1, trim);
  v.box(bx - 1, h + hd + 5, 0, bx + 1, h + hd + 5, 0, 0x4a3524);
  v.box(bx, h + hd + 3, 0, bx, h + hd + 4, 0, 0x9a8048);
  for (let i = 0; i <= 2; i++) {
    const r = 3 - i;
    v.box(bx - r, h + hd + 7 + i, -1, bx + r, h + hd + 7 + i, 1, SNOWFALL && i > 0 ? SNOWC : slate);
  }
  v.box(bx, h + hd + 10, 0, bx, h + hd + 13, 0, 0xb89640);
  v.box(bx - 1, h + hd + 12, 0, bx + 1, h + hd + 12, 0, 0xb89640);
  return v;
}
// Two-storey Breton granite watermill with a timber-and-slate wheel housing and millrace
// on its -X gable. Pairs with waterwheelVox(f) drawn at the same origin.
function watermillVox() {
  const wall = 0x948e82, slate = 0x4c525c, trim = 0xb0aaa0, T = 0x4a3524;
  const o = { w: 34, d: 20, h: 17, wall, roof: slate, slate: true, stone: true, shutter: 0x4a5a4e, door: 2, chimneys: [13], seed: 37 };
  const v = gableHouse(o);
  const hw = 17, hd = 10, h = 17;
  // Damp mossy granite near the waterline, heaviest on the -X wheel gable.
  v.each((x, y, z, c) => {
    if (y > 5) return;
    if (x <= -hw + 2 || y <= 2) {
      const m = x <= -hw + 2 ? (y <= 3 ? 0.38 : 0.2) : 0.16;
      if (hash2(x * 3 + z, y, 38) < 0.72) v.set(x, y, z, mixc(shade(c, 0.86), 0x4a5c3c, m));
    }
  });
  // Corner quoins and weathered timber upper-storey band.
  for (let y = 2; y <= h; y++) {
    const qw = Math.floor(y / 2) % 2 ? 1 : 2, c = Math.floor(y / 2) % 2 ? trim : shade(trim, 0.92);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      v.box(sx * hw, y, sz * (hd - qw), sx * hw, y, sz * hd, c);
      v.box(sx * (hw - qw), y, sz * hd, sx * hw, y, sz * hd, c);
    }
  }
  for (const zz of [hd, -hd]) v.box(-hw, 10, zz, hw, 10, zz, T);
  for (const xx of [hw, -hw]) v.box(xx, 10, -hd, xx, 10, hd, T);
  // Solid granite axle bearing block on the -X gable (replaces the ground window behind the wheel).
  v.box(-hw, 3, -3, -hw, 9, 3, (x, y, z) => mixc(qz(wall, x, y, z, 37, 0.1), 0x4a5c3c, y < 5 ? 0.34 : 0.14));
  v.box(-hw - 1, 5, -1, -hw, 7, 1, trim);
  // Wheel housing on -X gable: low stone wheel-pit sill, cantilevered timber brackets (leaving
  // the wheel open to view), millrace launder behind, and slated pentice hood overhead.
  v.box(-hw - 5, 0, -5, -hw - 1, 3, -5, (x, y, z) => mixc(qz(0x7c786e, x, y, z, 39, 0.12), 0x4a5c3c, 0.3));
  v.box(-hw - 5, 0, 5, -hw - 1, 1, 5, (x, y, z) => mixc(qz(0x7c786e, x, y, z, 39, 0.12), 0x4a5c3c, 0.3));
  for (const sz of [-5, 5]) v.seg([-hw - 1, 10, sz], [-hw - 5, 13, sz], T);
  // Wooden millrace launder leading into the wheel pit.
  v.box(-hw - 5, 1, -9, -hw - 2, 2, -5, (x, y, z) => (x === -hw - 5 || x === -hw - 2 ? T : 0x5c4630));
  v.box(-hw - 4, 2, -9, -hw - 3, 2, -5, 0x4c6872);
  // Sloped pentice hood over the wheel.
  for (let k = 0; k <= 5; k++) {
    const x = -hw - 1 - k, y = 15 - Math.floor(k * 0.45);
    v.box(x, y, -5, x, y, 5, (xx, yy, z) => (SNOWFALL && hash2(xx * 5 + z, yy, 40) > 0.2 ? SNOWC : shade(slate, (k & 1) ? 0.92 : 1)));
  }
  return v;
}
// An undershot oak waterwheel (8 animation frames), centered on the watermill's -X gable axle.
function waterwheelVox(f) {
  const v = new Vox();
  const cx = -20, cy = 6.5, ang0 = (f / 8) * (TAU / 8);
  const wetOak = 0x6c5234, rimC = 0x58422a, padC = 0x826440, wetTip = 0x565c3e, iron = 0x36383e;
  // Horizontal axle shaft from the mill wall out to the wheel hub.
  v.box(-22, 6, -1, -17, 7, 1, (x, y, z) => (x === -20 ? iron : rimC));
  // Twin circular rims at x = -21 and x = -19.
  for (let a = 0; a < 36; a++) {
    const t = (a / 36) * TAU;
    for (const r of [5.2, 5.9]) {
      const y = cy + Math.sin(t) * r, z = Math.cos(t) * r;
      for (const x of [cx - 1, cx + 1]) v.set(x, y, z, r > 5.6 ? iron : rimC);
    }
  }
  // Eight spokes and transverse oak paddles turning through the stream.
  for (let k = 0; k < 8; k++) {
    const t = (k / 8) * TAU + ang0, s = Math.sin(t), c = Math.cos(t);
    for (const x of [cx - 1, cx + 1]) v.seg([x, cy + s * 1.4, c * 1.4], [x, cy + s * 5.6, c * 5.6], wetOak);
    for (let r = 5.3; r <= 7.0; r += 0.5) {
      const y = cy + s * r, z = c * r;
      for (let x = cx - 1; x <= cx + 1; x++) v.set(x, y, z, r > 6.6 && y < 3 ? wetTip : padC);
    }
  }
  return v;
}
function hedgeVox(seed, season) {
  const v = new Vox();
  const base = season.hedge, top = season.hedgeTop;
  for (let x = -5; x <= 5; x++) {
    const h = 5 + Math.round(vnoise(x * 0.5, seed, 3) * 3);
    const w = 2 + Math.round(vnoise(x * 0.4, seed, 4) * 1.6);
    for (let y = 0; y <= h; y++) {
      const ww = Math.round(w * (y > h - 2 ? 0.6 : 1));
      for (let z = -ww; z <= ww; z++) {
        if (y === h && hash2(x * 7 + z, y * 3, seed) < 0.3) continue;
        const n = vnoise(x * 0.5 + z * 0.3, y * 0.5, seed);
        let c = y > h - 2 ? top : y < 2 ? shade(base, 0.76) : base;
        if (n < 0.34) c = shade(c, 0.88);
        v.set(x, y, z, c);
      }
    }
  }
  return v;
}
// A Breton talus: a raised earth-and-granite-rubble bank topped with dense hawthorn.
// Same segment length (-5..5 at s = 0.22) as hedge and wall so wallLine places it seamlessly.
function hedgeBankVox(seed, season) {
  const v = new Vox();
  const base = season.hedge, top = season.hedgeTop;
  const earth = SNOWFALL ? 0x8a867e : shade(season.plough[0] || 0x64503a, 0.94);
  const stones = [0x827e76, 0x908c84, 0x726e68, 0x9a968c];
  for (let x = -5; x <= 5; x++) {
    // Raised sloped earth-and-stone bank (y = 0..3).
    for (let y = 0; y <= 3; y++) {
      const bw = y < 2 ? 3 : 2;
      for (let z = -bw; z <= bw; z++) {
        const edge = Math.abs(z) === bw;
        let c = earth;
        if (edge && y < 3 && hash2(x * 5 + z, y * 7, seed + 11) < 0.42) {
          c = stones[Math.floor(hash2(x + y, z * 3, seed + 13) * stones.length)];
        } else if (y === 3 && hash2(x * 3 + z, y, seed + 15) < 0.55) {
          c = SNOWFALL ? shade(SNOWC, 0.95) : shade(base, 0.8);
        } else if (SNOWFALL && edge && y === 2 && hash2(x, z, seed + 17) < 0.45) {
          c = shade(SNOWC, 0.94);
        } else {
          c = shade(earth, 0.88 + hash2(x * 3 + z, y, seed + 19) * 0.2);
        }
        v.set(x, y, z, c);
      }
    }
    // Dense gnarled hawthorn hedge growing along the crest of the bank (y = 4..9).
    const h = 8 + Math.round(vnoise(x * 0.45, seed + 5, 3) * 2);
    const w = 2 + Math.round(vnoise(x * 0.4, seed + 5, 4) * 1.4);
    for (let y = 4; y <= h; y++) {
      const ww = Math.round(w * (y > h - 2 ? 0.6 : 1));
      for (let z = -ww; z <= ww; z++) {
        if (y === h && hash2(x * 7 + z, y * 3, seed + 5) < 0.28) continue;
        const n = vnoise(x * 0.5 + z * 0.3, y * 0.5, seed + 5);
        let c = y > h - 2 ? top : y === 4 && hash2(x, z, seed + 21) < 0.25 ? 0x4c3a28 : base;
        if (n < 0.34) c = shade(c, 0.88);
        v.set(x, y, z, c);
      }
    }
  }
  return v;
}
// A length of stockade: sharpened logs set upright side by side, taller than a man, with a
// ribbon rail pinned along the inside and a firing step of planks below it for the garrison to
// stand on (the inside is the mesh's +z). Outside, at its foot, the fraise: stout sharpened
// stakes driven in between the logs and pointing out and a little down over the ditch, so that
// nobody climbs the scarp with both hands free. gun: the same length with an embrasure sawn in
// it, the logs cut off knee high between two standing posts for a cannon to fire over.
function palisadeVox(seed, gun) {
  const v = new Vox();
  for (let x = -5; x <= 5; x++) {
    const cut = gun && Math.abs(x) <= 4;
    const h = cut ? 4 : 10 + Math.floor(hash2(x, 1, seed) * 2.2), c = shade(0x7a5a3c, 0.82 + hash2(x, 2, seed) * 0.3);
    for (let y = 0; y <= h; y++) for (let z = -1; z <= 0; z++) {
      if (!cut && y === h && z === -1) continue;
      v.set(x, y, z, cut && y === h ? 0xb89868 : y > h - 2 && !cut ? shade(c, 1.14) : y < 2 ? shade(c, 0.78) : c);
    }
  }
  for (const x of [-4, -1, 2, 5]) {
    const c = shade(0x6e5234, 0.9 + hash2(x, 7, seed) * 0.2), d = Math.round(hash2(x, 8, seed));
    v.seg([x, 4, -2], [x, 2, -6 - d], c);
    v.seg([x, 3, -2], [x, 2, -5], shade(c, 0.8));
    v.set(x, 2, -7 - d, 0xc8a878);
  }
  if (gun) {
    v.box(-4, 5, 1, 4, 5, 2, 0x8a6a44);
    return v;
  }
  v.box(-5, 7, 1, 5, 7, 1, PAL.woodD);
  v.box(-5, 3, 2, 5, 3, 5, (x, y, z) => shade(0x8a6a44, (z === 5 ? 0.78 : 0.9) + hash2(x >> 1, z, seed + 4) * 0.16));
  for (const x of [-5, 0, 5]) v.box(x, 0, 5, x, 2, 5, PAL.woodD);
  return v;
}
// The post at each angle of the stockade: a whole trunk, taller than the rest, banded with iron.
function palPostVox() {
  const v = new Vox();
  for (let y = 0; y <= 14; y++) v.box(-1, y, -1, 1, y, 1, (x, yy, z) => (yy === 11 ? 0x3a3a40 : shade(0x6a4a30, 0.84 + hash2(x * 3 + z, yy, 31) * 0.24)));
  v.box(0, 15, 0, 0, 16, 0, 0x8a6a44);
  v.set(-1, 15, 0, 0x7a5a3c); v.set(1, 15, 0, 0x7a5a3c); v.set(0, 15, -1, 0x7a5a3c); v.set(0, 15, 1, 0x7a5a3c);
  return v;
}
// The gate: two great posts and a lintel, the leaves of ledged planks swung inward.
function gateVox() {
  const v = new Vox();
  for (const sx of [-1, 1]) {
    v.box(sx * 13 - 1, 0, -1, sx * 13 + 1, 15, 1, 0x5a4028);
    for (let k = 1; k <= 11; k++) {
      const x = sx * (12 - Math.round(k * 0.3)), z = 1 + k;
      for (let y = 1; y <= 11; y++) v.set(x, y, z, y === 3 || y === 9 ? 0x3e2c1c : shade(0x7a5a3c, 0.86 + hash2(k, y, 7) * 0.2));
    }
  }
  v.box(-14, 14, -1, 14, 15, 1, 0x5a4028);
  v.box(-15, 16, 0, 15, 16, 0, 0x6a4a30);
  return v;
}
// A gun platform: planks spiked to sleepers, a hurter across the front to stop the wheels, a
// pile of shot and a sponge bucket to hand (the front is the mesh's +z).
function gunPlatformVox() {
  const v = new Vox();
  for (let x = -10; x <= 10; x++) for (let z = -12; z <= 12; z++) v.set(x, 0, z, shade(0x8a6a44, (x % 3 === 0 ? 0.72 : 0.9) + hash2(x, z >> 2, 3) * 0.14));
  v.box(-11, 0, -12, -11, 1, 12, PAL.woodD); v.box(11, 0, -12, 11, 1, 12, PAL.woodD);
  v.box(-11, 0, 13, 11, 2, 13, 0x5a4028);
  for (let y = 0; y < 3; y++) for (let a = -1 + y; a <= 1 - y; a++) for (let b = -1 + y; b <= 1 - y; b++) v.set(-8 + a, 1 + y, -9 + b, 0x2a2a30);
  v.box(7, 1, -10, 8, 2, -9, 0x6e4524);
  v.set(7, 3, -10, 0x3a4a5a); v.set(8, 3, -9, 0x3a4a5a);
  return v;
}
// A soldier's tent: a ridge pole on two uprights and canvas pegged down either side, open at
// one end. Solid, so it keeps its shape when drawn small from far off.
function tentVox(k) {
  const v = new Vox(), C = k ? 0xcfc7b3 : 0xdcd6c4;
  for (let x = -8; x <= 8; x++) for (let y = 0; y <= 8; y++) {
    const w = Math.round(6 - y * 0.75);
    for (let z = -w; z <= w; z++) {
      const skin = Math.abs(z) === w || Math.abs(x) === 8 || y === 8;
      v.set(x, y, z, skin ? shade(C, (z > 0 ? 0.8 : z < 0 ? 1.04 : 0.92) * (0.97 + hash2(x, y, 3 + k) * 0.05)) : 0x3a3228);
    }
  }
  for (let y = 0; y <= 5; y++) { const w = Math.round(2.4 - y * 0.45); v.box(8, y, -w, 8, y, w, 0x2e2822); }
  v.box(-9, 8, 0, -9, 9, 0, PAL.woodD); v.box(9, 8, 0, 9, 9, 0, PAL.woodD);
  for (const x of [-7, 0, 7]) for (const z of [-8, 8]) v.set(x, 0, z, PAL.woodD);
  return v;
}
// The powder magazine: a low hut of logs, half sunk, its roof heaped with earth and turfed.
function magazineVox() {
  const v = new Vox();
  const log = (y, k) => shade(0x6a4a30, (y % 2 ? 0.8 : 0.96) + hash2(k, y, 21) * 0.12);
  for (let y = 0; y <= 5; y++) for (let a = -7; a <= 7; a++) {
    if (Math.abs(a) <= 5) for (const x of [-7, 7]) v.set(x, y, a, log(y, a + 30));
    for (const z of [-5, 5]) v.set(a, y, z, log(y, a));
  }
  for (let y = 6; y <= 9; y++) {
    const k = y - 6;
    v.box(-8 + k * 2, y, -6 + k * 1.5, 8 - k * 2, y, 6 - k * 1.5, (x, yy, z) => (hash2(x, z, 23) < 0.3 ? 0x7a6a48 : shade(0x6e7c40, 0.86 + hash2(x >> 1, z >> 1, 24) * 0.22)));
  }
  v.box(-2, 0, 5, 2, 4, 5, 0x1e1812);
  v.box(-3, 0, 6, -3, 5, 6, 0x4a3524); v.box(3, 0, 6, 3, 5, 6, 0x4a3524); v.box(-3, 5, 6, 3, 5, 6, 0x4a3524);
  return v;
}
// Stores stacked in the open: powder casks, biscuit boxes, shot.
function storesVox(k) {
  const v = new Vox();
  const barrel = (x, z) => { for (let y = 0; y <= 4; y++) v.box(x - 1, y, z - 1, x + 1, y, z + 1, y === 1 || y === 3 ? 0x3a3228 : 0x8a5a34); v.set(x, 5, z, 0x6e4524); };
  const crate = (x, z, h) => v.box(x - 2, 0, z - 1, x + 1, h, z + 1, (a, y) => shade(0xa07a48, (a + y) % 3 === 0 ? 0.8 : 1));
  if (k === 0) { barrel(-3, 0); barrel(1, -1); barrel(1, 3); crate(-4, 4, 2); }
  else { crate(-2, 0, 3); crate(2, 2, 2); crate(-2, 0, 5); barrel(4, -2); v.box(-5, 0, -4, -3, 1, -3, 0x2a2a30); }
  return v;
}
function logPileVox() {
  const v = new Vox();
  for (let y = 0; y <= 2; y++) for (let z = -2 + y; z <= 2 - y; z++) v.box(-6, y, z, 6, y, z, (x) => (Math.abs(x) === 6 ? 0xc8a878 : shade(0x7a5a3c, 0.8 + hash2(z, y, 4) * 0.3)));
  for (const x of [-7, 7]) v.box(x, 0, -3, x, 3, -3, PAL.woodD);
  return v;
}
// The garrison's flag on a tall pole.
function flagpoleVox(side) {
  const v = new Vox();
  v.box(0, 0, 0, 0, 34, 0, 0x8a7a5a);
  v.box(-1, 0, -1, 1, 1, 1, 0x6e4524);
  for (let x = 1; x <= 10; x++) for (let y = 27; y <= 33; y++) {
    const c = side === 0 ? (x <= 3 ? 0x2c52c4 : x <= 6 ? PAL.white : PAL.red) : (x <= 4 && y >= 30 ? (x === 2 || y === 31 ? PAL.white : 0x24386e) : PAL.red);
    v.set(x, y - (x > 7 ? 1 : 0), 0, c);
  }
  return v;
}
// A cooking fire: a ring of stones, the kettle on its tripod.
function campfireVox() {
  const v = new Vox();
  for (let a = 0; a < 8; a++) v.set(Math.round(Math.cos((a / 8) * TAU) * 3), 0, Math.round(Math.sin((a / 8) * TAU) * 3), 0x8c887e);
  v.box(-1, 0, -1, 1, 0, 1, 0x2a2420); v.set(0, 1, 0, 0xd86a20); v.set(1, 0, 0, 0xe0a030);
  for (const [x, z] of [[-3, -2], [3, -2], [0, 3]]) v.seg([x, 0, z], [0, 7, 0], PAL.woodD);
  v.box(-1, 3, -1, 1, 4, 1, 0x26262e);
  return v;
}
// The same length after the guns have been at it: stumps, and the logs thrown down behind.
function palisadeBrokenVox(seed) {
  const v = new Vox();
  for (let x = -5; x <= 5; x++) {
    const k = hash2(x, 5, seed);
    if (k < 0.45) continue;
    const h = 1 + Math.floor(k * 4);
    for (let y = 0; y <= h; y++) v.set(x, y, 0, shade(0x6a4a30, 0.8 + hash2(x, y, seed) * 0.3));
  }
  for (let i = 0; i < 4; i++) {
    const x = Math.round((hash2(i, 9, seed) - 0.5) * 8), z = Math.round(1 + hash2(i, 8, seed) * 3);
    v.box(x, 0, z, x + 3, 0, z, PAL.woodD);
  }
  return v;
}
// A blockhouse: two storeys of squared logs, the upper overhanging the lower all round so the
// garrison can fire down on anyone at the foot of the wall, loopholed on every face, under a
// low shingled roof.
function blockhouseVox() {
  const v = new Vox();
  const L = 11, U = 13, h1 = 11, h2 = 20, D = 0x1e1812;
  const log = (y, k) => shade(0x7a5a3c, (y % 3 === 0 ? 0.76 : 0.94) + hash2(k, y, 12) * 0.14);
  for (let y = 0; y <= h1; y++) for (let a = -L; a <= L; a++) for (const s of [-L, L]) { v.set(a, y, s, log(y, a)); v.set(s, y, a, log(y, a + 40)); }
  v.box(-U, h1 + 1, -U, U, h1 + 1, U, 0x5a4028);
  for (let y = h1 + 2; y <= h2; y++) for (let a = -U; a <= U; a++) for (const s of [-U, U]) { v.set(a, y, s, log(y, a + 7)); v.set(s, y, a, log(y, a + 47)); }
  // Corner posts, darker, where the logs are notched together.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { v.box(sx * L, 0, sz * L, sx * L, h1, sz * L, 0x5a4028); v.box(sx * U, h1 + 2, sz * U, sx * U, h2, sz * U, 0x5a4028); }
  for (let k = 0; k <= 7; k++) {
    const r = U + 1 - k * 2, y = h2 + 1 + k;
    if (r < 0) break;
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) v.set(a, y, b, shade(0x5c4c3e, 0.84 + hash2(a * 3 + b, y, 5) * 0.26));
  }
  // Loopholes, where houseWindows puts the garrison's muskets, and a low door.
  for (const x of [-6, 2]) for (const s of [-L, L]) v.box(x, 6, s, x, 7, s, D);
  for (const x of [-6, 2]) for (const s of [-U, U]) v.box(x, 14, s, x + 1, 14, s, D);
  for (const s of [-L, L]) v.box(s, 6, 0, s, 7, 0, D);
  for (const s of [-U, U]) for (const z of [-6, 4]) v.box(s, 14, z, s, 14, z + 1, D);
  v.box(-5, 0, L, -3, 7, L, 0x3a2a1c);
  return v;
}
// The bridges: one of stone for a high road, one of timber for a cart track. Their measures in
// world units, shared by the models and by the map that shapes the ground to them: vs the size
// of one voxel, len the length, hw half the width over the parapets or rails, walk half the
// width of the roadway between them, base how high the roadway at its two ends stands above the
// foot of the piers, rise how much higher it is at the crown.
const BRIDGES = {
  stone: { vs: 0.25, len: 24.25, hw: 4.125, walk: 3.6, base: 3, rise: 0.75 },
  wood: { vs: 0.2, len: 22.2, hw: 2.9, walk: 2.7, base: 3, rise: 0 },
  brook: { vs: 0.2, len: 12.2, hw: 2.7, walk: 2.2, base: 1.8, rise: 0.4 },
};
// The height of a bridge's roadway above its ends, s paces along from the middle.
function bridgeDeck(k, s) {
  const q = s / (k.len / 2);
  return k.rise * Math.max(0, 1 - q * q);
}
// Three arches of coursed stone, the middle one the widest, carrying a roadway that rises a
// little to the crown. The piers stand on pointed cutwaters, upstream and down, each carried up
// the face as a flat buttress. Ring stones round each arch with a keystone standing proud, a
// string course at the level of the road, parapets waist high under a coping, a pier at each of
// the four corners, and on one buttress a wayside cross. Below the springing the stone is dark
// and green from the stream. The length runs along x, and the foot of the piers is y = 0.
function bridgeVox(season) {
  const v = new Vox();
  const X = 48, Z = 16, SPR = 6;
  const top = (x) => 11 + Math.round(3 * (1 - (x / X) * (x / X)));
  const arches = [[0, 8.5, 6.6], [-20, 6.5, 5], [20, 6.5, 5]];
  // Whether (x, y) is in the open of an arch grown by g all round.
  const open = (x, y, g = 0) => {
    for (const [c, a, r] of arches) {
      const d = Math.abs(x - c);
      if (d >= a + g) continue;
      if (y < SPR + (r + g) * Math.sqrt(1 - (d / (a + g)) * (d / (a + g)))) return true;
    }
    return false;
  };
  const tones = ARID ? [0xc8b288, 0xb8a076, 0xd4be94, 0xa89068] : [0x979286, 0x878277, 0xa39e91, 0x7b766c];
  const light = ARID ? 0xd8c49a : 0xa7a194, cap = ARID ? 0xe0cda6 : 0xb1ab9d;
  // Coursed ashlar: blocks four long and two high, each course breaking joint with the last.
  const stone = (x, y, z) => {
    const course = y >> 1;
    let c = tones[Math.floor(hash2(Math.floor((x + z + (course & 1) * 2 + 400) / 4), course, 31) * 4)];
    if (y <= SPR) c = mixc(shade(c, 0.8), 0x56664a, y <= SPR - 2 ? 0.34 : 0.18);
    else if (y === SPR + 1 && hash2(x, z, 7) < 0.5) c = shade(c, 0.9);
    return c;
  };
  for (let x = -X; x <= X; x++) {
    const t = top(x);
    for (let y = 0; y <= t; y++) {
      if (open(x, y)) continue;
      // The ring of arch stones shows on the two faces. Under the arch the vault is in shadow.
      const ring = y >= SPR && open(x, y, 1.7), under = open(x, y, 1.05);
      for (let z = -Z; z <= Z; z++) {
        let c = stone(x, y, z);
        if (Math.abs(z) === Z) { if (ring) c = ((Math.atan2(y - SPR + 3, x - (x < -11 ? -20 : x > 11 ? 20 : 0)) * 4.4) | 0) & 1 ? light : shade(light, 0.9); }
        else if (under) c = shade(c, 0.72);
        v.set(x, y, z, c);
      }
    }
    // The roadway: the dirt of the road over setts, rutted by wheels, a gutter under each parapet.
    for (let z = -Z + 2; z <= Z - 2; z++) {
      const n = hash2(x, z, 77), end = smooth(0.45, 1, Math.abs(x) / X);
      let c = shade(season.road[n < 0.45 ? 0 : n < 0.8 ? 1 : 2], 0.94);
      if (hash2(x >> 1, z >> 1, 78) < 0.3 - end * 0.22) c = mixc(c, 0x858076, 0.5);
      c = mixc(c, season.mud[1], end * (0.3 + hash2(x >> 2, z >> 1, 79) * 0.4));
      if (Math.abs(z) === 6) c = shade(c, 0.86);
      if (Math.abs(z) === Z - 2) c = shade(c, 0.78);
      v.set(x, t, z, c);
    }
    for (const sz of [-1, 1]) {
      // The parapet and its coping, and the string course at the foot of it.
      for (let z = Z - 1; z <= Z; z++) {
        for (let y = t + 1; y <= t + 3; y++) v.set(x, y, sz * z, stone(x + 2, y + 1, z));
        v.set(x, t + 4, sz * z, SNOWFALL && hash2(x, z, 82) > 0.25 ? SNOWC : hash2(x >> 1, z, 81) < 0.25 ? shade(light, 0.92) : light);
      }
      v.set(x, t, sz * (Z + 1), hash2(x >> 2, sz, 83) < 0.3 ? shade(light, 0.92) : light);
    }
  }
  for (const [c, a, r] of arches) {
    const ky = Math.ceil(SPR + r);
    for (const sz of [-1, 1]) for (let y = ky; y <= ky + 1; y++) v.set(c, y, sz * (Z + 1), cap);
  }
  for (const px of [-11, 11]) for (const sz of [-1, 1]) {
    // The cutwater: a wedge of stone against the stream, its top sloped to shed the water.
    for (let k = 1; k <= 3; k++) {
      const yt = SPR + 5 - k;
      for (let x = px - 3 + k; x <= px + 3 - k; x++) for (let y = 0; y <= yt; y++) v.set(x, y, sz * (Z + k), y === yt ? light : stone(x, y, Z + k));
    }
    // The buttress above it, up the face to the coping.
    const t = top(px);
    for (let x = px - 1; x <= px + 1; x++) for (let y = SPR + 4; y <= t + 4; y++) v.set(x, y, sz * (Z + 1), y === t + 4 ? light : stone(x + 1, y, Z + 1));
    if (hash2(px, sz, 85) < 0.6) v.set(px + sz, SPR + 4, sz * (Z + 2), 0x6f8a48);
  }
  // The pier at each corner, a head taller than the parapet, under a cap.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const t = top(X);
    for (let x = X - 3; x <= X; x++) for (let z = Z - 2; z <= Z + 1; z++) {
      for (let y = t + 1; y <= t + 5; y++) v.set(sx * x, y, sz * z, stone(x, y, z + 1));
      v.set(sx * x, t + 6, sz * z, SNOWFALL ? SNOWC : cap);
    }
    for (const x of [X - 2, X - 1]) for (const z of [Z - 1, Z]) v.set(sx * x, t + 7, sz * z, SNOWFALL ? SNOWC : light);
  }
  // The cross, on the buttress of one pier: a stone shaft on a block, weathered pale.
  {
    const px = -11, t = top(px);
    v.box(px - 1, t + 5, Z, px + 1, t + 5, Z + 1, cap);
    for (let y = t + 6; y <= t + 13; y++) v.set(px, y, Z, y < t + 8 ? light : cap);
    v.box(px - 2, t + 11, Z, px + 2, t + 11, Z, cap);
  }
  // Ivy on the abutments, thickest low down and at the ends, and weed at the foot of the piers.
  for (const sz of [-1, 1]) for (let x = 28; x <= X - 4; x++) for (const sx of [-1, 1]) {
    const t = top(x);
    for (let y = SPR - 1; y <= t - 1; y++) {
      const n = hash2((sx * x) >> 1, y >> 1, 87 + sz) * 0.6 + hash2(sx * x, y, 88 + sz) * 0.4;
      if (n > 0.5 + (y - SPR) * 0.035 - (x - 28) * 0.006 + (sx * sz > 0 ? 0 : 0.12)) v.set(sx * x, y, sz * (Z + 1), hash2(x, y, 89) < 0.5 ? season.hedge : season.hedgeTop);
    }
  }
  return v;
}
// A timber bridge for a cart track. A roadway of planks laid across four stringers, carried on
// trestles: each a row of driven piles, the outer pair raked, under a cap beam, with braces
// from the head of one trestle to the foot of the next. A kerb and a post-and-rail fence either
// side, log cribs holding the bank at the two ends, the piles dark and green where the stream
// wets them, and a punt moored to one of them. The length runs along x, the foot of the piles
// is y = 0.
function woodBridgeVox(season) {
  const v = new Vox();
  const X = 55, Z = 13, D = 14;
  const oak = (k, f = 1) => shade(0x7a5a3c, f * (0.82 + hash2(k, 5, 61) * 0.3));
  const damp = (c, y) => (y <= 4 ? mixc(shade(c, 0.72), 0x4e5e40, 0.32) : y <= 6 ? shade(c, 0.86) : c);
  const bents = [-45, -30, -15, 0, 15, 30, 45];
  for (const bx of bents) {
    for (const sz of [-1, 1]) {
      for (const x of [bx, bx + 1]) v.seg([x, D - 4, sz * 10], [x, 0, sz * 13], (t) => damp(oak(bx + sz, 0.8), (D - 4) * (1 - t)));
      v.box(bx, 0, sz * 4, bx + 1, D - 4, sz * 4, (x, y) => damp(oak(bx + sz * 3, 0.78), y));
      // The brace along the bridge, from the head of this trestle to the foot of the next.
      if (bx >= -30 && bx < 30) v.seg(bx < 0 ? [bx + 1, D - 4, sz * 12] : [bx + 15, D - 4, sz * 12], bx < 0 ? [bx + 15, 4, sz * 12] : [bx + 1, 4, sz * 12], (t) => damp(oak(bx + 9, 0.7), 4 + (D - 8) * (1 - t)));
    }
    // The braces across, and the cap the stringers rest on.
    v.seg([bx, D - 5, -9], [bx, 3, 9], (t) => damp(oak(bx + 5, 0.7), 3 + (D - 8) * (1 - t)));
    v.seg([bx + 1, D - 5, 9], [bx + 1, 3, -9], (t) => damp(oak(bx + 6, 0.7), 3 + (D - 8) * (1 - t)));
    v.box(bx - 1, D - 3, -Z, bx + 2, D - 3, Z, (x, y, z) => oak(bx + (z >> 3), 0.7));
  }
  for (const z of [-11, -4, 4, 11]) v.box(-X, D - 2, z, X, D - 1, z, (x) => oak((x >> 4) + z, 0.66));
  // The planks, each two voxels wide and its own shade, a few new and pale, their ends uneven.
  // Wheels have worn two tracks along them, and the mud of the lane is carried on at each end.
  for (let x = -X; x <= X; x++) {
    const p = x >> 1, fresh = hash2(p, 3, 62) < 0.08, short = hash2(p, 4, 62) < 0.22 ? 1 : 0, end = smooth(0.5, 1, Math.abs(x) / X);
    for (let z = -Z + (p & 1 ? short : 0); z <= Z - (p & 1 ? 0 : short); z++) {
      let c = fresh ? 0xb09a72 : shade(0x8c7656, 0.84 + hash2(p, 6, 62) * 0.3);
      if (!(x & 1)) c = shade(c, 0.93);
      if (Math.abs(Math.abs(z) - 5) <= 1) c = shade(c, 0.9);
      c = mixc(c, season.mud[1], end * (0.35 + hash2(x >> 2, z >> 1, 63) * 0.4));
      v.set(x, D, z, c);
    }
  }
  for (const sz of [-1, 1]) {
    v.box(-X, D + 1, sz * Z, X, D + 1, sz * Z, (x) => oak(x >> 3, 0.72));
    // Posts over every trestle and midway between, a top rail and a middle rail.
    for (let x = -X; x <= X; x++) {
      const post = x === -X || x === X || bents.includes(x) || bents.includes(x - 7) || bents.includes(x + 8);
      if (post) for (let y = D - 1; y <= D + 6; y++) v.set(x, y, sz * (Z + 1), oak(x, y > D + 5 ? 1.05 : 0.86));
      v.set(x, D + 5, sz * (Z + 1), oak(x >> 4, 0.95));
      v.set(x, D + 3, sz * (Z + 1), oak((x >> 4) + 9, 0.8));
    }
  }
  // Cribs of logs at the two ends, holding back the bank.
  for (const sx of [-1, 1]) for (let x = 50; x <= X; x++) for (let y = 4; y <= D - 1; y++) for (let z = -Z; z <= Z; z++) {
    v.set(sx * x, y, z, damp(shade(0x6e5234, (y & 1 ? 0.8 : 1) * (0.86 + hash2(z >> 2, y, 64) * 0.24)), y));
  }
  // The punt: flat bottomed, square at the stern, tied by the head to a pile, its pole laid in it.
  {
    const x0 = 5, x1 = 17, z0 = 18, z1 = 22, y = 3, hull = 0x5e4630, inside = 0x8a7250;
    for (let x = x0; x <= x1 + 2; x++) {
      const pinch = x > x1 ? x - x1 : 0;
      for (let z = z0 + pinch; z <= z1 - pinch; z++) {
        const edge = x === x0 || z === z0 + pinch || z === z1 - pinch || x === x1 + 2;
        v.set(x, y, z, shade(hull, 0.85));
        v.set(x, y + 1, z, edge ? hull : inside);
        if (edge) v.set(x, y + 2, z, shade(hull, 1.12));
      }
    }
    for (const x of [8, 13]) v.box(x, y + 2, z0 + 1, x, y + 2, z1 - 1, 0x9a8260);
    v.seg([x0 + 1, y + 3, z0 + 2], [x1 + 1, y + 3, z1 - 1], 0xa89468);
    v.seg([x1 + 2, y + 2, 20], [15, D - 6, 13], 0xb8a878);
  }
  return v;
}
// A compact single-arch humped granite bridge for a narrow country brook. Length along x,
// foot of abutments at y = 0, roadway ends at y = 8 (1.8 paces at vs = 0.2) rising 0.4 paces
// to the crown.
function bridgeBrookVox(season) {
  const v = new Vox();
  const X = 30, Z = 13, SPR = 3, A = 11, R = 5.2;
  const top = (x) => 8 + Math.round(2 * (1 - (x / X) * (x / X)));
  const open = (x, y, g = 0) => {
    const d = Math.abs(x);
    if (d >= A + g) return false;
    return y < SPR + (R + g) * Math.sqrt(1 - (d / (A + g)) * (d / (A + g)));
  };
  const tones = ARID ? [0xc6b086, 0xb69e74, 0xd2bc92, 0xa68e66] : [0x8e8a80, 0x7e7a70, 0x9c988e, 0x726e66];
  const light = ARID ? 0xd6c298 : 0xa6a298, cap = ARID ? 0xdecba2 : 0xb0aca2;
  const stone = (x, y, z) => {
    const course = y >> 1;
    let c = tones[Math.floor(hash2(Math.floor((x + z + (course & 1) * 1.5 + 300) / 3), course, 41) * 4)];
    if (y <= SPR + 1) c = mixc(shade(c, 0.8), 0x526446, y <= SPR ? 0.36 : 0.18);
    return c;
  };
  for (let x = -X; x <= X; x++) {
    const t = top(x);
    for (let y = 0; y <= t; y++) {
      if (open(x, y)) continue;
      const ring = y >= SPR && open(x, y, 1.5), under = open(x, y, 1.0);
      for (let z = -Z; z <= Z; z++) {
        let c = stone(x, y, z);
        if (Math.abs(z) === Z && ring) c = ((Math.atan2(y - SPR + 2, x) * 4.2) | 0) & 1 ? light : shade(light, 0.9);
        else if (under) c = shade(c, 0.72);
        v.set(x, y, z, c);
      }
    }
    // Dirt-and-cobble rutted lane deck between the parapets.
    for (let z = -Z + 2; z <= Z - 2; z++) {
      const n = hash2(x, z, 43), end = smooth(0.45, 1, Math.abs(x) / X);
      let c = shade(season.road[n < 0.45 ? 0 : n < 0.8 ? 1 : 2], 0.94);
      if (hash2(x >> 1, z >> 1, 44) < 0.28 - end * 0.2) c = mixc(c, 0x827d73, 0.48);
      c = mixc(c, season.mud[1], end * (0.32 + hash2(x >> 2, z >> 1, 45) * 0.35));
      if (Math.abs(z) === 4) c = shade(c, 0.86);
      if (Math.abs(z) === Z - 2) c = shade(c, 0.78);
      v.set(x, t, z, c);
    }
    // Low rubble-stone parapets under a weathered coping.
    for (const sz of [-1, 1]) {
      for (let z = Z - 1; z <= Z; z++) {
        for (let y = t + 1; y <= t + 2; y++) v.set(x, y, sz * z, stone(x + 1, y + 1, z));
        let cp = hash2(x >> 1, z, 46) < 0.25 ? shade(light, 0.9) : light;
        if (SNOWFALL && hash2(x, z, 47) > 0.22) cp = SNOWC;
        else if (!SNOWFALL && hash2(x, z, 48) < 0.24) cp = mixc(cp, 0x6c7c48, 0.42);
        v.set(x, t + 3, sz * z, cp);
      }
    }
  }
  // Proud keystone on both faces of the single arch.
  for (const sz of [-1, 1]) v.box(0, 8, sz * (Z + 1), 0, 9, sz * (Z + 1), cap);
  // Modest corner end-piers slightly taller than the parapet.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const t = top(X);
    for (let x = X - 2; x <= X; x++) for (let z = Z - 1; z <= Z + 1; z++) {
      for (let y = t + 1; y <= t + 3; y++) v.set(sx * x, y, sz * z, stone(x, y, z + 1));
      v.set(sx * x, t + 4, sz * z, SNOWFALL ? SNOWC : cap);
    }
  }
  // Moss and ivy creeping on the damp spandrels near the banks.
  if (!SNOWFALL) {
    for (const sz of [-1, 1]) for (let x = 14; x <= X - 3; x++) for (const sx of [-1, 1]) {
      const t = top(x);
      for (let y = SPR; y <= t - 1; y++) {
        const n = hash2((sx * x) >> 1, y >> 1, 49 + sz);
        if (n > 0.58 + (y - SPR) * 0.05) v.set(sx * x, y, sz * (Z + 1), hash2(x, y, 50) < 0.5 ? season.hedge : season.hedgeTop);
      }
    }
  }
  return v;
}
function wallVox(seed) {
  const v = new Vox();
  const stones = ARID ? [0xc8ae82, 0xbc9f72, 0xd4bc90, 0xb09266] : [0x9a968c, 0x88847a, 0xaaa59a, 0x7c786e];
  for (let x = -5; x <= 5; x++) for (let y = 0; y <= 4; y++) for (let z = -1; z <= 1; z++) {
    const sx = Math.floor((x + (y % 2) * 1) / 2);
    const c = stones[Math.floor(hash2(sx, y * 7 + z, seed) * 4)];
    if (y === 4 && hash2(x, z, seed + 3) < 0.25) continue;
    v.set(x, y, z, c);
  }
  if (SNOWFALL) {
    for (let x = -5; x <= 5; x++) for (let z = -1; z <= 1; z++) {
      if (v.get(x, 4, z) !== undefined && hash2(x * 3 + z, 2, seed) > 0.25) v.set(x, 5, z, shade(SNOWC, hash2(x, z, seed + 5) < 0.3 ? 0.94 : 1));
    }
  } else {
    for (let x = -5; x <= 5; x++) if (hash2(x, 2, seed) < 0.35) v.set(x, 5, 0, 0x7f8a5a);
  }
  return v;
}
function fenceVox() {
  const v = new Vox();
  for (const x of [-5, 0, 5]) v.box(x, 0, 0, x, 5, 0, PAL.woodD);
  v.box(-5, 2, 0, 5, 2, 0, PAL.wood);
  v.box(-5, 4, 0, 5, 4, 0, PAL.wood);
  return v;
}
// Trees are built the way they grow: a trunk with a root flare, main limbs that fork, and
// foliage in masses at the ends of the limbs. The crown is then a cluster of lobes with gaps
// between them, its underside open enough to show the limbs, rather than one ball on a stick.
// Each mass is lit on the side toward the sun and dark beneath, and masses differ a little in
// tone, so a crown reads as clumps of foliage.
// Bark: darker at the foot, with faint vertical fissures.
const barkC = (c, seed) => (x, y, z) => {
  const f = hash2(x * 5 + z * 3, Math.floor(y / 3), seed);
  return shade(c, (y < 2 ? 0.84 : 1) * (f < 0.3 ? 0.86 : f > 0.86 ? 1.1 : 1));
};
// A limb from a to b tapering from radius r0 to r1.
function limb(v, a, b, r0, r1, col) {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 2) + 1;
  for (let i = 0; i <= n; i++) {
    const t = i / n, r = lerp(r0, r1, t);
    const x = lerp(a[0], b[0], t), y = lerp(a[1], b[1], t), z = lerp(a[2], b[2], t);
    if (r < 0.95) v.set(x, y, z, col(Math.round(x), Math.round(y), Math.round(z)));
    else v.ball(x, y, z, r, col);
  }
}
function treeVox(kind, seed, season, size = 1) {
  const v = new Vox();
  const leaf = season.leaf, leafD = shade(season.leaf, 0.74), leafL = mixc(shade(season.leaf, 1.16), 0x98a058, 0.22);
  const sun = norm3([0.55, 0.75, 0.38]);
  const R = mulberry(seed);
  let tintTo = 0;
  // One mass of foliage, lit as a whole. tone and hue vary it from its neighbours (hue above
  // zero toward yellow-green, below toward blue-green), and fruit sets how much of its lit side
  // carries apples.
  const clump = (cx, cy, cz, rr, tone = 1, fruit = 0, hue = 0) => (x, y, z) => {
    const nx = (x - cx) / rr, ny = (y - cy) / rr, nz = (z - cz) / rr;
    const k = hash2(Math.floor(x / 2) * 7 + Math.floor(z / 2) * 13, Math.floor(y / 2), seed) - 0.5;
    const l = nx * sun[0] + ny * sun[1] + nz * sun[2] + k * 0.6;
    if (fruit && l > 0 && hash2(x * 3 + z, y * 5, seed + 1) < fruit) return hash2(x, y + z, seed + 2) < 0.6 ? 0xb8322a : 0xc8782e;
    let c = l > 0.38 ? leafL : l > -0.22 ? leaf : leafD;
    // The underside of a mass, which the sun never reaches.
    if (ny < -0.55) c = shade(leafD, 0.9);
    if (hue) c = mixc(c, hue > 0 ? 0xa0a848 : 0x3a6a4a, Math.abs(hue));
    if (tintTo) c = mixc(c, tintTo, 0.3);
    return tone === 1 ? c : shade(c, tone);
  };
  // Winter: in place of each mass of leaves, a spray of bare twigs, snow lying along some.
  const twigC = (x, y, z) => (hash2(x * 3 + z * 7, y, seed + 4) < 0.16 ? SNOWC : hash2(x + z, y * 3, seed + 5) < 0.5 ? leaf : leafD);
  const twigs = (x, y, z, rr, n) => {
    for (let i = 0; i < n; i++) {
      const a = R() * TAU, up = 0.3 + R() * 0.9, L = rr * (0.8 + R() * 0.5);
      const from = [x, y - rr * 0.5, z], e = [x + Math.cos(a) * L, y + up * L * 0.7, z + Math.sin(a) * L];
      limb(v, from, e, 0.5, 0.5, twigC);
      if (R() < 0.4) {
        const m = [lerp(from[0], e[0], 0.55), lerp(from[1], e[1], 0.55), lerp(from[2], e[2], 0.55)], b = a + (R() < 0.5 ? -0.9 : 0.9);
        limb(v, m, [m[0] + Math.cos(b) * L * 0.45, m[1] + L * 0.4, m[2] + Math.sin(b) * L * 0.45], 0.5, 0.5, twigC);
      }
    }
  };
  const mass = (x, y, z, rr, sy, fruit = 0, toneBase = 1) => {
    if (season.bare) { twigs(x, y, z, rr, 2); return; }
    v.ball(x, y, z, rr, clump(x, y, z, rr, toneBase * (0.94 + R() * 0.12), fruit, (R() - 0.5) * 0.24), sy);
  };
  // Main limbs spread round the trunk, each forking near its end, with a mass of foliage at
  // each tip. reach and rise are in voxels, base the height the limbs leave the trunk.
  const crown = (top, n, base, reach, rise, rL, sy, bk, fruit = 0, toneBase = 1) => {
    const tips = [];
    const a0 = R() * TAU;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU + (R() - 0.5) * 0.7;
      const y0 = base - R() * 2, L = reach * (0.8 + R() * 0.4), up = rise * (0.75 + R() * 0.5);
      const c = Math.cos(a), s = Math.sin(a);
      const from = [top[0], y0, top[2]], tip = [top[0] + c * L, y0 + up, top[2] + s * L];
      limb(v, from, tip, 1.0, 0.5, bk);
      // The fork, splitting off two thirds of the way out and turning aside.
      const m = [lerp(from[0], tip[0], 0.6), lerp(from[1], tip[1], 0.6), lerp(from[2], tip[2], 0.6)];
      const side = R() < 0.5 ? -1 : 1, f = L * 0.45;
      const tip2 = [m[0] + (c * 0.5 - s * side) * f, m[1] + up * 0.35, m[2] + (s * 0.5 + c * side) * f];
      limb(v, m, tip2, 0.5, 0.5, bk);
      tips.push(tip, tip2);
    }
    for (const t of tips) mass(t[0], t[1] + rL * 0.4, t[2], rL * (0.85 + R() * 0.3), sy, fruit, toneBase);
    return tips;
  };
  if (kind === 'oak') {
    // Broad and spreading, wider than it is tall, with a short thick bole and heavy limbs.
    const th = Math.round(5 + 2.5 * size);
    const bk = barkC(0x54402c, seed);
    const top = [(R() - 0.5) * 1.6, th, (R() - 0.5) * 1.6];
    limb(v, [0, 0, 0], top, size > 1.05 ? 1.8 : 1.5, 1.05, bk);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU + R() * 0.8;
      limb(v, [0, 1.2, 0], [Math.cos(a) * 2.6, 0, Math.sin(a) * 2.6], 1.0, 0.5, bk);
    }
    const rL = (2.3 + 0.6 * size) * Math.sqrt(size);
    crown(top, size > 1.1 ? 6 : 5, th, 6.2 * size, 2.6 * size, rL, 0.7, bk);
    // The upper crown over the limbs, in a few lobes of its own so the top stays scalloped.
    limb(v, top, [top[0], th + 4 * size, top[2]], 1.0, 0.6, bk);
    mass(top[0], th + 6 * size, top[2], rL * 1.15, 0.75);
    for (let i = 0; i < 3; i++) {
      const a = R() * TAU, r = 3.2 * size;
      mass(top[0] + Math.cos(a) * r, th + 4.5 * size + R() * 2, top[2] + Math.sin(a) * r, rL * 0.95, 0.75);
    }
  } else if (kind === 'beech') {
    // A tall smooth grey bole, limbs climbing steeply, and a high domed crown.
    const th = 6;
    const bk = (x, y, z) => (hash2(x * 3 + z, Math.floor(y / 2), seed) < 0.18 ? 0x99948a : y < 2 ? 0x6e695f : 0x837d72);
    const top = [(R() - 0.5), th + 2, (R() - 0.5)];
    limb(v, [0, 0, 0], top, 1.5, 1.0, bk);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + R() * 0.6;
      limb(v, [0, 1, 0], [Math.cos(a) * 2, 0, Math.sin(a) * 2], 1.0, 0.5, bk);
    }
    crown(top, 6, th + 1, 4.8, 6, 3.0, 0.85, bk, 0, 1.02);
    limb(v, top, [top[0], th + 9, top[2]], 0.9, 0.5, bk);
    mass(top[0], th + 12, top[2], 3.4, 0.85, 0, 1.04);
    for (let i = 0; i < 3; i++) {
      const a = R() * TAU;
      mass(top[0] + Math.cos(a) * 3, th + 9 + R() * 2, top[2] + Math.sin(a) * 3, 3.0, 0.85, 0, 1.02);
    }
  } else if (kind === 'poplar') {
    // Lombardy poplar: a narrow column, widest a third of the way up and drawn to a point,
    // ragged at the edge where short branches climb close to the stem.
    limb(v, [0, 0, 0], [0, 26, 0], 1.2, 0.5, barkC(0x5a4a34, seed));
    // Bare, the poplar is its stem and the twigs climbing close against it.
    if (season.bare) {
      for (let y = 4; y < 30; y += 1.2) {
        const t = (y - 4) / 26, r = 2.4 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.7) + 0.4, a = R() * TAU;
        limb(v, [0, y, 0], [Math.cos(a) * r, y + 1.5 + r * 0.8, Math.sin(a) * r], 0.5, 0.5, twigC);
      }
      return v;
    }
    for (let y = 4; y < 31; y += 1.5) {
      const t = (y - 4) / 27, r = 3.0 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.7) + 0.4;
      v.ball(0, y, 0, r * 0.75, clump(0, y, 0, r + 1, 0.92), 0.7);
      for (let i = 0; i < 2; i++) {
        const a = R() * TAU, rr = 0.9 + r * 0.45;
        const cx = Math.cos(a) * r * 0.55, cz = Math.sin(a) * r * 0.55;
        v.ball(cx, y + R(), cz, rr, clump(cx, y, cz, rr, 0.9 + R() * 0.1, 0, -0.12 + R() * 0.12), 1.3);
      }
    }
  } else if (kind === 'willow') {
    // Pollarded riverside willow: a short knotted dark-grey bole broadening to a swollen
    // pollard head, from which slender arching withies carry muted silver-sage drooping tufts.
    const bk = barkC(0x4c463c, seed);
    const leanX = (R() - 0.5) * 2.2, leanZ = (R() - 0.5) * 2.2;
    const top = [leanX, 5.5, leanZ];
    limb(v, [0, 0, 0], top, 1.7, 1.35, bk);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU + R() * 0.7;
      limb(v, [0, 1.2, 0], [Math.cos(a) * 2.5, 0, Math.sin(a) * 2.5], 0.95, 0.5, bk);
    }
    // Swollen pollard knuckle at the top of the bole.
    v.ball(top[0], top[1] + 0.4, top[2], 2.0, bk, 0.75);
    tintTo = mixc(season.leaf, 0x90a486, 0.6);
    const nb = 7, a0 = R() * TAU;
    for (let i = 0; i < nb; i++) {
      const a = a0 + (i / nb) * TAU + (R() - 0.5) * 0.45;
      const c = Math.cos(a), s = Math.sin(a);
      const reach = 4.6 + R() * 2.2, rise = 4.6 + R() * 2.0;
      const mid = [top[0] + c * reach * 0.58, top[1] + rise * 0.85, top[2] + s * reach * 0.58];
      const tip = [top[0] + c * reach, top[1] + rise - 1.4, top[2] + s * reach];
      limb(v, top, mid, 0.85, 0.5, bk);
      limb(v, mid, tip, 0.5, 0.5, bk);
      if (season.bare) {
        twigs(mid[0], mid[1] + 1, mid[2], 2.4, 2);
        twigs(tip[0], tip[1] + 0.8, tip[2], 2.0, 2);
      } else {
        const rr = 2.0 + R() * 0.6;
        v.ball(mid[0], mid[1] + 1.0, mid[2], rr, clump(mid[0], mid[1] + 1, mid[2], rr, 1.0 + R() * 0.08, 0, -0.14), 0.9);
        v.ball(tip[0], tip[1] + 0.2, tip[2], rr * 0.9, clump(tip[0], tip[1], tip[2], rr, 0.96 + R() * 0.1, 0, -0.18), 1.35);
        // Trailing willow curtain hanging below the outer bough tip.
        v.ball(tip[0] + c * 0.6, tip[1] - 2.2, tip[2] + s * 0.6, rr * 0.55, clump(tip[0], tip[1] - 2.0, tip[2], rr, 0.9, 0, -0.16), 1.7);
      }
    }
    if (season.bare) {
      twigs(top[0], top[1] + 3.5, top[2], 3.2, 4);
    } else {
      v.ball(top[0], top[1] + 5.6, top[2], 3.0, clump(top[0], top[1] + 5.6, top[2], 3.0, 1.02, 0, -0.12), 0.78);
    }
  } else {
    // Apple: a short trunk leaning and forking low, and a broad, low umbrella of a crown.
    const bk = barkC(0x5e4a36, seed);
    const top = [(R() - 0.5) * 2, 3, (R() - 0.5) * 2];
    limb(v, [0, 0, 0], top, 1.1, 0.95, bk);
    // An orchard's paler green.
    tintTo = mixc(season.leaf, 0x9ab050, 0.22);
    crown(top, 4, 2.8, 4.2, 2.4, 2.4, 0.7, bk, 0.035);
    mass(top[0], 6.8, top[2], 2.8, 0.7, 0.035);
  }
  return v;
}
function bushVox(seed, season) {
  const v = new Vox();
  const R = mulberry(seed * 31);
  const top = mixc(season.hedgeTop, season.hedge, 0.4);
  for (let i = 0; i < 4; i++) {
    const a = R() * TAU, r = i === 0 ? 0 : 1.6 + R();
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r, rr = 1.8 + R() * 0.9;
    v.ball(cx, rr * 0.7, cz, rr, (x, y, z) => qz(y > rr * 0.9 ? top : season.hedge, x, y, z, seed + i, 0.18), 0.8);
  }
  return v;
}
function hayVox() {
  const v = new Vox();
  for (let y = 0; y < 11; y++) {
    const r = 5.5 * Math.sqrt(1 - (y / 11) ** 2) + 0.4;
    v.ball(0, y, 0, r, (x, yy, z) => (SNOWFALL && yy > 5 + hash2(x, z, 3) * 2 ? shade(SNOWC, 0.97) : qz(0xd8b860, x + z, yy, 0, 2, 0.16)), 0.15);
  }
  return v;
}
function stookVox() {
  const v = new Vox();
  for (let y = 0; y < 5; y++) v.ball(0, y, 0, 2.6 - y * 0.42, (x, yy, z) => qz(0xd4b050, x, yy, z, 4, 0.14), 0.2);
  return v;
}
function cartVox() {
  const v = new Vox();
  for (const s of [-1, 1]) {
    for (let a = 0; a < 24; a++) v.set(s * 5, 4 + Math.cos((a / 24) * TAU) * 3.8, Math.sin((a / 24) * TAU) * 3.8, PAL.woodD);
    v.seg([s * 5, 0.4, 0], [s * 5, 7.6, 0], PAL.wood);
    v.seg([s * 5, 4, -3.6], [s * 5, 4, 3.6], PAL.wood);
  }
  v.box(-4, 5, -8, 4, 6, 8, PAL.wood);
  v.box(-4, 7, -8, -4, 8, 8, PAL.woodD); v.box(4, 7, -8, 4, 8, 8, PAL.woodD);
  v.box(-3, 7, -7, 3, 9, 6, 0xd4b860);
  v.seg([-1, 5, 8], [-1, 0, 20], PAL.wood); v.seg([1, 5, 8], [1, 0, 20], PAL.wood);
  return v;
}
function wellVox() {
  const v = new Vox();
  const st = ARID ? 0xc8ae80 : 0x8c887e;
  const water = ARID ? 0x204d5a : 0x1e2a34;
  const roof = ARID ? 0xb48a54 : 0x7a4a30;
  v.ball(0, 0, 0, 5, (x, y, z) => qz(st, x, y, z, 7, 0.14), 0.8);
  v.box(-3, 2, -3, 3, 4, 3, water);
  v.box(-5, 3, 0, -5, 12, 0, PAL.wood); v.box(5, 3, 0, 5, 12, 0, PAL.wood);
  v.box(-6, 12, -3, 6, 12, 3, roof); v.box(-5, 13, -1, 5, 13, 1, shade(roof, 1.08));
  return v;
}
function graveVox() {
  const v = new Vox();
  v.box(-1, 0, 0, 1, 4, 0, 0x9a968c);
  v.box(-2, 3, 0, 2, 3, 0, 0x9a968c);
  return v;
}
function rockVox(seed) {
  const v = new Vox();
  if (ARID) {
    // Stratified desert sandstone outcrop: stepped warm limestone layers with eroded shadow band.
    const c = (x, y, z) => shade(qz(y === 2 ? 0xd2b886 : 0xb89a6a, x, y, z, seed, 0.12), y === 0 ? 0.88 : 1.0);
    v.ball(-1, 1, 0, 3.1, c, 0.65);
    v.ball(2, 0.5, 1, 2.2, c, 0.6);
    v.box(-2, 2, -1, 1, 3, 1, (x, y, z) => qz(0xd8c090, x, y, z, seed + 3, 0.10));
    return v;
  }
  v.ball(0, 1, 0, 3, (x, y, z) => qz(0x85857c, x, y, z, seed, 0.16), 0.7);
  return v;
}
function gatePostVox() {
  const v = new Vox();
  v.box(-1, 0, -1, 1, 7, 1, ARID ? 0xc2a87c : 0x8c887e);
  v.box(-1, 8, -1, 1, 8, 1, SNOWFALL ? SNOWC : ARID ? 0xd8c298 : 0xa8a498);
  return v;
}
// A hanging coaching-inn signboard on a stout oak post with a wrought-iron bracket.
function innSignVox() {
  const v = new Vox();
  const post = 0x4e3926, iron = 0x383a40, frame = 0x463222, board = 0xc6a868;
  v.box(-1, 0, -1, 1, 1, 1, (x, y, z) => qz(0x827d74, x, y, z, 51, 0.1));
  v.box(0, 1, 0, 0, 12, 0, (x, y) => shade(post, y % 3 === 0 ? 0.9 : 1));
  v.set(0, 13, 0, SNOWFALL ? SNOWC : 0x5c4630);
  // Wrought-iron bracket arm and diagonal brace.
  v.box(1, 12, 0, 6, 12, 0, iron);
  v.seg([0, 9, 0], [3, 12, 0], iron);
  v.set(6, 13, 0, iron);
  v.set(2, 11, 0, iron); v.set(5, 11, 0, iron);
  // Framed muted-ochre hanging signboard with a quiet dark star/emblem at its centre.
  v.box(1, 6, 0, 6, 10, 0, (x, y) => (y === 6 || y === 10 ? frame : board));
  v.set(3, 8, 0, 0x864230); v.set(4, 8, 0, 0x864230);
  if (SNOWFALL) {
    for (let x = 1; x <= 5; x++) v.set(x, 13, 0, SNOWC);
    v.set(-1, 2, 0, SNOWC); v.set(1, 2, 0, SNOWC);
  }
  return v;
}
// A weathered granite/limestone wayside cross (calvary) on a two-stepped square plinth.
function calvaryVox() {
  const v = new Vox();
  const base = 0x9c988e, mid = 0xa8a49a, pale = 0xb8b3a8;
  v.box(-3, 0, -3, 3, 1, 3, (x, y, z) => {
    const c = qz(base, x, y, z, 53, 0.1);
    return !SNOWFALL && y === 0 && hash2(x, z, 54) < 0.35 ? mixc(c, 0x66744c, 0.35) : c;
  });
  v.box(-2, 2, -2, 2, 3, 2, (x, y, z) => qz(mid, x, y, z, 55, 0.09));
  v.box(-1, 4, -1, 1, 6, 1, (x, y, z) => qz(pale, x, y, z, 56, 0.08));
  // Tapered stone cross shaft and crossbar with subtle boss so it reads from any angle.
  for (let y = 7; y <= 15; y++) v.set(0, y, 0, y < 9 ? mid : pale);
  v.box(-3, 12, 0, 3, 12, 0, (x) => (Math.abs(x) === 3 ? shade(pale, 0.94) : pale));
  v.set(0, 12, 1, mid); v.set(0, 12, -1, mid);
  if (SNOWFALL) {
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) {
      if ((Math.abs(x) === 3 || Math.abs(z) === 3) && hash2(x, z, 57) > 0.25) v.set(x, 2, z, SNOWC);
      if (Math.abs(x) <= 2 && Math.abs(z) <= 2 && (Math.abs(x) === 2 || Math.abs(z) === 2) && hash2(x, z, 58) > 0.25) v.set(x, 4, z, SNOWC);
    }
    for (let x = -2; x <= 2; x++) if (x !== 0) v.set(x, 13, 0, SNOWC);
  }
  return v;
}
// A low-contrast weathered oak crossroads fingerpost with two pale painted direction boards.
function signpostVox() {
  const v = new Vox();
  const wood = 0x624e38, board = 0xc4beb0, ink = 0x7c766a;
  v.box(-1, 0, -1, 1, 0, 1, 0x7c786e);
  v.box(0, 0, 0, 0, 10, 0, (x, y) => shade(wood, y % 3 === 0 ? 0.9 : 1));
  v.set(0, 11, 0, SNOWFALL ? SNOWC : shade(wood, 0.85));
  // Upper arm along +X, lower arm along +Z so both read cleanly at play zoom.
  v.box(1, 9, 0, 4, 10, 0, (x, y) => (y === 9 && (x === 2 || x === 3) ? ink : board));
  v.set(5, 9, 0, board);
  v.box(0, 7, 1, 0, 8, 4, (x, y, z) => (y === 7 && (z === 2 || z === 3) ? ink : shade(board, 0.96)));
  v.set(0, 8, 5, shade(board, 0.96));
  if (SNOWFALL) {
    for (let x = 1; x <= 4; x++) v.set(x, 11, 0, SNOWC);
    for (let z = 1; z <= 4; z++) v.set(0, 9, z, SNOWC);
  }
  return v;
}
// A rural timber field gate with two weathered oak posts flanking a 4-pace opening, and a
// five-bar gate leaf swung wide open (~72 deg into +Z) so columns pass cleanly through.
function laneGateVox() {
  const v = new Vox();
  const post = 0x5c4832, rail = 0x7a664a, bar = 0x6c583e, iron = 0x36383e;
  // Two stout oak gateposts at x = +-10 (s = 0.22 -> +-2.2 paces, 4.0-pace clear opening).
  for (const sx of [-1, 1]) {
    v.box(sx * 10 - 1, 0, -1, sx * 10 + 1, 7, 1, (x, y, z) => shade(post, y < 2 ? 0.82 : 0.92 + hash2(x + z, y, 61) * 0.16));
    v.box(sx * 10 - 1, 8, -1, sx * 10 + 1, 8, 1, SNOWFALL ? SNOWC : shade(post, 1.12));
  }
  // Swung-open five-bar field gate hinged on the -X post, running from (-9, 1) to (-5, 12).
  for (let k = 0; k <= 11; k++) {
    const x = -9 + Math.round(k * 0.34), z = 1 + k;
    const end = k === 0 || k === 11;
    for (let y = 1; y <= 6; y++) {
      if (end) v.set(x, y, z, y === 2 || y === 5 ? (k === 0 ? iron : post) : post);
      else if (y === 6) v.set(x, y, z, shade(rail, 0.95 + hash2(k, y, 62) * 0.1));
      else if (y === 1 || y === 3 || y === 4) v.set(x, y, z, shade(bar, 0.9 + hash2(k, y, 63) * 0.16));
    }
    if (SNOWFALL && hash2(k, 1, 64) > 0.25) v.set(x, 7, z, SNOWC);
  }
  v.seg([-9, 1, 1], [-5, 6, 12], post);
  return v;
}
// A pair of low white-topped weathered timber marker posts for a ford bank, with a few
// half-sunk grey river cobbles at their feet.
function fordPostsVox() {
  const v = new Vox();
  const wood = ARID ? 0x785c3a : 0x5c4832;
  const damp = ARID ? 0x624a2e : 0x464a38;
  const lime = ARID ? 0xe6dec8 : 0xd2cdc0;
  const cobble = ARID ? 0xc2a878 : 0x7c7a72;
  for (const sx of [-1, 1]) {
    const x0 = sx < 0 ? -10 : 9, x1 = sx < 0 ? -9 : 10;
    v.box(x0, 0, -1, x1, 6, 0, (x, y, z) => {
      if (y >= 5) return hash2(x, y + z, 67) < 0.2 ? shade(lime, 0.92) : lime;
      if (y <= 1) return damp;
      return shade(wood, 0.88 + hash2(x + z, y, 68) * 0.2);
    });
    if (SNOWFALL) v.box(x0, 7, -1, x1, 7, 0, SNOWC);
    // Half-sunk cobbles around each post foot.
    v.set(x0 - sx, 0, 1, cobble); v.set(x1, 0, 1, shade(cobble, 0.9));
    v.set(x0, 0, -2, shade(cobble, 0.88));
  }
  return v;
}
function objectiveFlagVox(c) {
  const v = new Vox();
  v.box(0, 0, 0, 0, 34, 0, PAL.woodD);
  v.box(1, 26, 0, 12, 33, 0, c);
  return v;
}
// A house knocked about by roundshot. Level 1: holes torn through the roof and the odd wall,
// rims blackened, tiles and stone fallen round the foot. Level 2: a burnt-out shell, the roof
// gone but for a few charred rafters, the walls broken off ragged, the gable ends standing
// highest, rubble heaped inside and out. o is the house's plan (w, d, h in voxels).
function ruinVox(src, o, level, seed) {
  const hw = o.w >> 1, hd = o.d >> 1, h = o.h;
  const v = new Vox();
  v.merge(src);
  // Hollow it out, so a hole shows the dark inside and not solid plaster: two voxels of wall.
  const has = (x, y, z) => src.get(x, y, z) !== undefined;
  const inner = [];
  src.each((x, y, z) => {
    if (y < 1 || Math.abs(x) > hw + 1) return;
    if (has(x + 2, y, z) && has(x - 2, y, z) && has(x, y, z + 2) && has(x, y, z - 2) && has(x, y + 1, z)) inner.push([x, y, z]);
  });
  for (const [x, y, z] of inner) v.del(x, y, z);
  const R = mulberry(seed);
  const fallen = [];
  const holes = [];
  const cut = (x, y, z) => { const c = v.get(x, y, z); if (c === undefined) return; fallen.push(c); v.del(x, y, z); };
  if (level === 1) {
    for (let i = 0; i < 4; i++) holes.push([(R() - 0.5) * o.w * 0.8, h + 2 + R() * (hd - 1), (R() - 0.5) * o.d * 0.9, 2.2 + R() * 2]);
    for (let i = 0; i < 2; i++) { const s = R() < 0.5 ? -1 : 1; holes.push([(R() - 0.5) * o.w * 0.7, 3 + R() * (h - 5), s * hd, 1.4 + R() * 1.2]); }
    for (const [cx, cy, cz, r] of holes) {
      const R2 = Math.ceil(r);
      for (let x = -R2; x <= R2; x++) for (let y = -R2; y <= R2; y++) for (let z = -R2; z <= R2; z++) {
        if (x * x + y * y + z * z <= r * r * (0.7 + 0.6 * hash2(x + cx, y * 3 + z, seed))) cut(Math.round(cx + x), Math.round(cy + y), Math.round(cz + z));
      }
    }
  } else {
    // Ragged tops: the side walls broken off between half and full height, the gable ends
    // higher toward the ridge, all in blocks a couple of voxels wide as masonry falls.
    const top = (x, z) => {
      const n = hash2(Math.floor(x / 2) + 40, Math.floor(z / 2) + 40, seed);
      const gable = Math.abs(x) >= hw - 1;
      if (gable) return h + (hd - Math.abs(z)) * (0.3 + n * 0.7) - 1;
      return h * (0.45 + n * 0.5);
    };
    const kill = [];
    v.each((x, y, z) => { if (Math.abs(x) <= hw + 1 && y > top(x, z)) kill.push([x, y, z]); });
    for (const [x, y, z] of kill) cut(x, y, z);
    // A few charred rafters still spanning the walls.
    for (let x = -hw + 3; x < hw - 2; x += 5) {
      if (R() < 0.4) continue;
      const y0 = Math.round(h * 0.8), z0 = -hd + 1, len = Math.round((o.d - 2) * (0.4 + R() * 0.6));
      for (let k = 0; k < len; k++) v.set(x, y0 + Math.round(k * 0.35 * (R() < 0.5 ? 1 : 0.6)), z0 + k, 0x2a2420);
    }
  }
  // Blackened rims round every break.
  const rim = [];
  v.each((x, y, z, c) => {
    if (y < 1) return;
    let open = 0;
    for (const [a, b, d] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]]) if (v.get(x + a, y + b, z + d) === undefined && src.get(x + a, y + b, z + d) !== undefined) open++;
    if (open && hash2(x * 5 + z, y, seed + 2) < 0.4) rim.push([x, y, z, c]);
  });
  for (const [x, y, z, c] of rim) v.set(x, y, z, shade(mixc(c, 0x2a2622, 0.4), 0.88));
  // Inner faces of the walls lie in shadow, and the floor is ash and rubble.
  for (const [x, y, z] of inner) {
    if (y === 1) v.set(x, 0, z, hash2(x, z, seed + 5) < 0.5 ? 0x4a4238 : 0x3a332c);
  }
  // What fell lies about the foot of the walls and inside them.
  const nf = Math.min(fallen.length, level === 2 ? 260 : 70);
  for (let i = 0; i < nf; i++) {
    const c = fallen[(R() * fallen.length) | 0];
    let x, z;
    if (R() < 0.6) { const s = R() < 0.5 ? -1 : 1; x = (R() - 0.5) * (o.w + 6); z = s * (hd + 1 + R() * 3); }
    else { x = (R() - 0.5) * (o.w - 4); z = (R() - 0.5) * (o.d - 4); }
    x = Math.round(x); z = Math.round(z);
    let y = 0;
    while (v.get(x, y, z) !== undefined && y < 3) y++;
    if (y < 3) v.set(x, y, z, shade(mixc(c, 0x5a5048, 0.45), 0.72 + R() * 0.14));
  }
  return v;
}
// A length of wall with a breach knocked through it, the stones lying either side.
function wallBrokenVox(seed) {
  const v = wallVox(seed);
  const R = mulberry(seed + 7);
  const fallen = [];
  v.each((x, y, z, c) => { if (y > Math.abs(x) * 0.9 - 1.2 + hash2(x, z, seed + 9) * 1.4) fallen.push([x, y, z, c]); });
  for (const [x, y, z] of fallen) v.del(x, y, z);
  for (const f of fallen) {
    if (R() < 0.5) continue;
    const x = Math.round((R() - 0.5) * 8), z = (R() < 0.5 ? -1 : 1) * (2 + Math.round(R() * 2));
    v.set(x, R() < 0.3 ? 1 : 0, z, shade(f[3], 0.9));
  }
  return v;
}
// A fence smashed: the middle post gone, rails snapped and hanging.
// A length of hedge that men have pushed through: trodden flat, a mat of crushed green a hand
// high with the broken stems sticking out of it, and a tuft left standing at one end.
function hedgeGapVox(seed, season) {
  const v = new Vox();
  const base = season.hedge;
  for (let x = -5; x <= 5; x++) for (let z = -3; z <= 3; z++) {
    const n = hash2(x * 5 + z, seed, 6);
    if (n < 0.28 || (Math.abs(z) === 3 && n < 0.6)) continue;
    v.set(x, 0, z, shade(base, n < 0.55 ? 0.62 : 0.74));
    if (n > 0.86) v.set(x, 1, z, shade(base, 0.84));
  }
  for (const [x, z, h] of [[-3, 1, 2], [2, -1, 1], [0, 2, 1], [-1, -2, 2], [4, 1, 1]]) for (let y = 0; y <= h; y++) v.set(x, y, z, PAL.woodD);
  const e = seed % 2 ? -5 : 5;
  for (let y = 0; y <= 3; y++) for (let z = -1; z <= 1; z++) if (y < 3 || z === 0) v.set(e, y, z, shade(base, y > 1 ? 1 : 0.84));
  return v;
}
// A trampled Breton talus: the hawthorn crest crushed down to stems and stubs while the low
// earth-and-stone bank slumps beneath it.
function hedgeBankGapVox(seed, season) {
  const v = new Vox();
  const base = season.hedge;
  const earth = SNOWFALL ? 0x8a867e : shade(season.plough[0] || 0x64503a, 0.9);
  for (let x = -5; x <= 5; x++) {
    const bh = Math.abs(x) <= 2 ? 1 : 2;
    for (let y = 0; y <= bh; y++) for (let z = -3; z <= 3; z++) {
      if (y === bh && Math.abs(z) === 3) continue;
      const n = hash2(x * 5 + z, y * 7, seed + 29);
      let c = n < 0.28 ? 0x827e76 : earth;
      if (y === bh && n > 0.62) c = shade(base, 0.72);
      v.set(x, y, z, c);
    }
  }
  for (const [x, z, h] of [[-4, 0, 3], [4, 1, 3], [-2, -1, 2], [2, 1, 2]]) for (let y = 1; y <= h; y++) v.set(x, y, z, PAL.woodD);
  return v;
}
function fenceBrokenVox() {
  const v = new Vox();
  for (const x of [-5, 5]) v.box(x, 0, 0, x, 5, 0, PAL.woodD);
  v.box(0, 0, 0, 0, 1, 0, PAL.woodD);
  v.seg([-5, 4, 0], [-1, 2, 0], PAL.wood); v.seg([-5, 2, 0], [-2, 0, 1], PAL.wood);
  v.seg([5, 4, 0], [2, 1, 0], PAL.wood); v.seg([3, 0, -1], [0, 0, 2], PAL.wood);
  return v;
}
// What a felled tree leaves at its foot: a splintered stump.
function stumpVox(bark, wood, thick) {
  const v = new Vox();
  const w = thick ? 1 : 0;
  v.box(-w, 0, -w, w, 1, w, bark);
  for (let x = -w; x <= w; x++) for (let z = -w; z <= w; z++) if (hash2(x, z, 4) < 0.6) v.set(x, 2, z, hash2(x, z, 5) < 0.5 ? wood : bark);
  v.set(0, thick ? 3 : 2, 0, wood);
  return v;
}
function hayFlatVox() {
  const v = new Vox();
  for (let y = 0; y < 3; y++) v.ball(0, y, 0, 6.5 - y * 1.6, (x, yy, z) => qz(0xd0b058, x + z, yy, 0, 3, 0.18), 0.3);
  for (let i = 0; i < 18; i++) v.set(Math.round(Math.sin(i * 2.3) * (7 + (i % 3))), 0, Math.round(Math.cos(i * 2.3) * (7 + (i % 4))), 0xc8a850);
  return v;
}
function debrisVox() {
  const v = new Vox();
  v.box(-1, 0, -1, 1, 1, 1, 0x4a3a2c);
  return v;
}

// Egyptian / Desert voxel architecture & flora (used on arid desert battlefields).
function mudHouseVox(o) {
  const v = new Vox();
  const hw = o.w >> 1, hd = o.d >> 1, h = o.h, s = o.seed || 7;
  const wall = o.wall || 0xd6be94, trim = o.trim || 0xc4aa7e, beam = 0x6a4b2e, dark = 0x221c18;
  v.box(-hw, 0, -hd, hw, h, hd, (x, y, z) => {
    if (y < 2) return qz(shade(wall, 0.84), x, y, z, s, 0.10);
    if (y === h) return qz(shade(wall, 0.92), x, y, z, s + 2, 0.08);
    const k = hash2(Math.floor((x + z) / 3), Math.floor(y / 2), s);
    return shade(wall, k < 0.18 ? 0.91 : k > 0.85 ? 1.06 : 0.98);
  });
  // Low mudbrick parapet around the flat terrace roof.
  for (const zz of [-hd, hd]) v.box(-hw, h + 1, zz, hw, h + 2, zz, (x, y, z) => qz(trim, x, y, z, s + 5, 0.09));
  for (const xx of [-hw, hw]) v.box(xx, h + 1, -hd, xx, h + 2, hd, (x, y, z) => qz(trim, x, y, z, s + 6, 0.09));
  // Recessed dark interior roof slab.
  v.box(-hw + 1, h, -hd + 1, hw - 1, h, hd - 1, shade(wall, 0.84));
  // Jutting palm-log roof beams beneath the roof cornice.
  for (let x = -hw + 3; x <= hw - 3; x += 4) {
    v.set(x, h - 1, hd + 1, beam); v.set(x, h - 1, -hd - 1, beam);
  }
  // Shaded recessed windows (dark interior automatically catches emissive fire glow when burning!).
  const win = (x, y, z, axis) => {
    if (axis === 'z') {
      v.box(x - 1, y, z, x + 1, y + 2, z, dark);
      v.box(x - 1, y + 3, z, x + 1, y + 3, z, beam);
      v.set(x, y + 1, z, 0x5c442c);
    } else {
      v.box(x, y, z - 1, x, y + 2, z + 1, dark);
      v.box(x, y + 3, z - 1, x, y + 3, z + 1, beam);
      v.set(x, y + 1, z, 0x5c442c);
    }
  };
  for (let x = -hw + 4; x <= hw - 4; x += 7) {
    if (Math.abs(x - (o.door || 0)) > 3) win(x, 4, hd, 'z');
    win(x, 4, -hd, 'z');
    if (h >= 14) { win(x, 10, hd, 'z'); win(x, 10, -hd, 'z'); }
  }
  for (const xx of [-hw, hw]) {
    win(xx, 4, 0, 'x');
    if (h >= 14) win(xx, 10, 0, 'x');
  }
  // Arched wooden doorway on +Z wall.
  const dx = o.door || 0;
  v.box(dx - 2, 0, hd, dx + 2, 6, hd, 0x583e26);
  v.box(dx - 1, 1, hd, dx + 1, 5, hd, 0x3a2818);
  v.box(dx - 2, 7, hd, dx + 2, 7, hd, trim);
  // Optional woven desert shade awning over the doorway.
  if (o.awning) {
    for (let x = dx - 4; x <= dx + 4; x++) {
      const col = (x & 1) ? 0x9e3e28 : 0xe4d2aa;
      v.box(x, 8, hd + 1, x, 8, hd + 3, col);
      v.set(x, 7, hd + 4, col);
    }
  }
  return v;
}
function caravanseraiVox() {
  const o = { w: 38, d: 22, h: 17, wall: 0xd4ba8e, trim: 0xbfa274, door: 0, awning: true, seed: 19 };
  const v = mudHouseVox(o);
  const hw = 19, hd = 11, h = 17, trim = 0xc6ac80;
  // Corner mudbrick buttresses and crenellated rooftop merlons.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    v.box(sx * hw, 0, sz * hd, sx * (hw + 1), h + 3, sz * (hd + 1), trim);
  }
  for (let x = -hw; x <= hw; x += 4) {
    v.box(x, h + 3, hd, x + 1, h + 3, hd, trim);
    v.box(x, h + 3, -hd, x + 1, h + 3, -hd, trim);
  }
  for (let z = -hd; z <= hd; z += 4) {
    v.box(hw, h + 3, z, hw, h + 3, z + 1, trim);
    v.box(-hw, h + 3, z, -hw, h + 3, z + 1, trim);
  }
  return v;
}
function maraboutVox() {
  const v = new Vox();
  const hw = 11, hd = 11, h = 13;
  const white = 0xeee6d4, sand = 0xd2bc92, dark = 0x221d1a;
  // Whitewashed lime-plaster sanctuary cube over a warm sandstone plinth.
  v.box(-hw, 0, -hd, hw, h, hd, (x, y, z) => {
    if (y < 2) return qz(sand, x, y, z, 41, 0.10);
    if (y === h - 1) return sand;
    return qz(white, x, y, z, 43, 0.06);
  });
  // Stepped corner merlons and roof parapet.
  for (const zz of [-hd, hd]) v.box(-hw, h + 1, zz, hw, h + 2, zz, white);
  for (const xx of [-hw, hw]) v.box(xx, h + 1, -hd, xx, h + 2, hd, white);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) v.box(sx * hw, h + 2, sz * hd, sx * hw, h + 3, sz * hd, white);
  // Sculpted ribbed whitewashed voxel dome on an octagonal drum.
  for (let y = 0; y <= 10; y++) {
    const r = y < 2 ? 7.5 : Math.sqrt(Math.max(0, 1 - Math.pow((y - 1.5) / 9.2, 2))) * 7.6;
    const ri = Math.ceil(r);
    for (let x = -ri; x <= ri; x++) for (let z = -ri; z <= ri; z++) {
      if (x * x + z * z <= r * r) {
        const rib = (Math.abs(x) === Math.abs(z) || x === 0 || z === 0) ? 0.96 : 1.0;
        v.set(x, h + 1 + y, z, shade(white, rib * (y < 2 ? 0.94 : 1.0)));
      }
    }
  }
  // Brass crescent/spire finial atop the dome.
  v.box(0, h + 12, 0, 0, h + 14, 0, PAL.brass);
  v.set(-1, h + 14, 0, PAL.brass); v.set(1, h + 14, 0, PAL.brass);
  // Deep recessed arched doorway and shaded lancet windows (glow warmly when alight!).
  v.box(-2, 0, hd, 2, 7, hd, dark);
  v.box(-3, 0, hd + 1, -3, 7, hd + 1, sand); v.box(3, 0, hd + 1, 3, 7, hd + 1, sand);
  v.box(-3, 8, hd + 1, 3, 8, hd + 1, sand);
  for (const zz of [-hd, hd]) for (const xx of [-6, 6]) v.box(xx - 1, 5, zz, xx + 1, 9, zz, dark);
  for (const xx of [-hw, hw]) for (const zz of [-5, 5]) v.box(xx, 5, zz - 1, xx, 9, zz + 1, dark);
  return v;
}
function desertWindows(o, s) {
  const hw = o.w >> 1, hd = o.d >> 1, h = o.h, dx = o.door || 0, out = [];
  for (let x = -hw + 4; x <= hw - 4; x += 7) {
    if (Math.abs(x - dx) > 3) out.push([x * s, 5.5 * s, hd * s, 0, 1]);
    out.push([x * s, 5.5 * s, -hd * s, 0, -1]);
  }
  for (const sx of [-1, 1]) out.push([sx * hw * s, 5.5 * s, 0, sx, 0]);
  return { hw: hw * s, hd: hd * s, eave: h * s, ridge: (h + (o.dome ? 10 : 2)) * s, win: out, chim: null };
}
function palmVox(seed, scale = 1) {
  const v = new Vox();
  const R = mulberry(seed * 29 + 7);
  const H = Math.round((16 + R() * 5) * scale);
  const leanX = (R() - 0.5) * 4.5, leanZ = (R() - 0.5) * 4.5;
  let tx = 0, tz = 0;
  for (let y = 0; y <= H; y++) {
    const f = y / H;
    tx = Math.round(leanX * f * f);
    tz = Math.round(leanZ * f * f);
    const bark = (y & 1) ? 0x7c5d3b : 0x62472b;
    v.set(tx, y, tz, bark);
    if (y < 4) { v.set(tx + 1, y, tz, shade(bark, 0.92)); v.set(tx, y, tz + 1, shade(bark, 0.88)); }
  }
  // Golden date clusters nestled directly beneath the frond rosette.
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + R() * 0.4;
    const dx = tx + Math.round(Math.cos(a) * 1.4), dz = tz + Math.round(Math.sin(a) * 1.4);
    v.set(dx, H - 1, dz, 0xd49636);
    v.set(dx, H - 2, dz, 0xb67824);
  }
  // 8 arching date-palm fronds fanning outward and drooping at their tips.
  const nFronds = 8;
  for (let i = 0; i < nFronds; i++) {
    const a = (i / nFronds) * TAU + (R() - 0.5) * 0.35;
    const len = Math.round((6.5 + R() * 2.5) * scale);
    const ca = Math.cos(a), sa = Math.sin(a);
    const colHi = 0x6f983e, colA = i % 2 === 0 ? 0x547e33 : 0x608b3a, colB = 0x3c6025;
    for (let k = 1; k <= len; k++) {
      const f = k / len;
      const fx = Math.round(tx + ca * k);
      const fz = Math.round(tz + sa * k);
      const fy = Math.round(H + 2.4 * Math.sin(f * Math.PI * 0.85) - 2.6 * f * f);
      v.set(fx, fy, fz, f < 0.35 ? colHi : f < 0.65 ? colA : colB);
      if (k > 1 && k < len) {
        const px = Math.round(-sa * 0.85), pz = Math.round(ca * 0.85);
        v.set(fx + px, fy, fz + pz, colB);
        if (k < len - 1) v.set(fx - px, fy - 1, fz - pz, shade(colA, 0.9));
      }
    }
  }
  return v;
}
function templePylonVox() {
  const v = new Vox();
  // Monumental battered Egyptian temple pylon gate (Karnak / Edfu style) half-buried in sand.
  const tones = [0xd4bb8d, 0xc7ac7c, 0xdec698, 0xbca070];
  const sand = 0xdec68e, dark = 0x201913, teal = 0x3f8888, gold = 0xe0b44a;
  const st = (x, y, z) => tones[Math.floor(hash2(Math.floor((x + 30) / 3), Math.floor((z + 20 + y * 5) / 3), 91) * 4)];
  const H = 20;
  for (let y = 0; y <= H; y++) {
    const bat = Math.floor(y / 6); // Authentic inward-sloping Egyptian batter
    const zd = Math.max(3, 6 - Math.floor(y / 9));
    for (const side of [-1, 1]) {
      const xIn = side < 0 ? -18 + bat : 4;
      const xOut = side < 0 ? -4 : 18 - bat;
      for (let x = xIn; x <= xOut; x++) for (let z = -zd; z <= zd; z++) {
        // Two deep vertical flagpole recesses on the front (+Z) face of each pylon tower.
        const slot = z === zd && y >= 2 && y <= H - 3 && (Math.abs(x) === 8 || Math.abs(x) === 13);
        if (slot) continue;
        // Chipped weathered top edge on one side for ruin character.
        if (y >= H - 1 && side > 0 && x > 13 && hash2(x, y + z, 95) < 0.55) continue;
        let c = st(x, y, z);
        if (y === H - 1) c = shade(c, 0.88); // Torus roll shadow line
        // Wind-drifted golden sand piling around the base of the pylon.
        const dh = 3 + Math.floor(hash2(Math.floor((x + 25) / 3), z + 10, 97) * 3);
        if (y < dh && Math.abs(z) === zd && hash2(x * 5, y * 3 + z, 98) < (dh - y) * 0.25) c = sand;
        v.set(x, y, z, c);
      }
    }
  }
  // Flared cavetto cornice crowning both pylon towers.
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? -16 : 3, x1 = side < 0 ? -3 : 16;
    for (let x = x0; x <= x1; x++) for (let z = -5; z <= 5; z++) {
      if (side > 0 && x > 13 && hash2(x, z, 99) < 0.45) continue;
      const onRim = Math.abs(z) === 5 || x === x0 || x === x1;
      const col = onRim && ((x + z) & 1) ? 0xbaa072 : 0xe2cc9e;
      v.set(x, H + 1, z, col);
    }
  }
  // Central monumental gateway portal with dark sand-choked passage and winged sun-disk lintel.
  v.box(-4, 0, -4, 4, 12, 4, (x, y, z) => {
    if (Math.abs(x) <= 2 && y < 11) return y < 3 && hash2(x, z, 101) < 0.65 ? sand : dark;
    return st(x, y, z);
  });
  // Carved lintel & winged sun-disk relief over the portal.
  v.box(-5, 12, -5, 5, 14, 5, (x, y, z) => {
    if (Math.abs(z) === 5 && y === 13) {
      if (x === 0) return gold;
      if (Math.abs(x) <= 3) return teal;
    }
    return y === 14 ? 0xe4ce9f : st(x, y, z);
  });
  return v;
}
function templeColonnadeVox(variant = 0) {
  const v = new Vox();
  // Half-buried Hypostyle Temple hall: thick papyrus-capital columns & heavy carved architrave.
  const st = 0xd2b88a, stD = 0xbda072, cap = 0xe0c89a, sand = 0xdec68e;
  const teal = 0x458b8b, terra = 0xa8553a;
  // Partially buried ancient stone stylobate slabs peeking through drifted sand.
  v.box(-14, 0, -4, 14, 1, 4, (x, y, z) => (hash2(Math.floor((x + 20) / 3), z + 8, 111 + variant) < 0.55 ? sand : shade(st, 0.92)));
  const cols = variant === 0 ? [[-10, 15], [0, 15], [10, 15]] : [[-10, 15], [0, 15], [10, 7]];
  for (const [cx, ch] of cols) {
    // Column plinth
    v.box(cx - 2, 1, -2, cx + 2, 2, 2, (x, y, z) => qz(stD, x, y, z, 113, 0.08));
    // Thick fluted papyrus column shaft
    for (let y = 3; y <= ch; y++) {
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
        if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
        const band = y % 4 === 0 ? shade(st, 0.91) : qz(st, cx + dx, y, dz, 115, 0.08);
        v.set(cx + dx, y, dz, (y === 12 && (dx === 0 || dz === 0)) ? terra : band);
      }
    }
    // Flared lotus/papyrus bell capital on full-height columns
    if (ch >= 14) {
      v.box(cx - 2, ch + 1, -2, cx + 2, ch + 1, 2, cap);
      v.box(cx - 3, ch + 2, -3, cx + 3, ch + 2, 3, (x, y, z) => ((Math.abs(x - cx) === 3 && Math.abs(z) === 3) ? undefined : cap));
    }
  }
  // Massive carved stone architrave lintel spanning the standing columns.
  const lx1 = variant === 0 ? 12 : 4;
  v.box(-12, 18, -2, lx1, 20, 2, (x, y, z) => {
    if (y === 19 && Math.abs(z) === 2 && Math.abs(x) % 4 === 0) return teal;
    return y === 20 ? cap : qz(st, x, y, z, 119, 0.08);
  });
  // On the ruined variant, add fallen ribbed column drums half-submerged in sand.
  if (variant === 1) {
    v.box(8, 1, 3, 12, 3, 6, (x, y, z) => (x === 10 ? stD : qz(st, x, y, z, 121, 0.09)));
    v.box(5, 1, -5, 8, 2, -3, (x, y, z) => qz(stD, x, y, z, 122, 0.08));
  }
  return v;
}
function sphinxVox() {
  const v = new Vox();
  // Weathered recumbent sandstone sphinx guarding the temple processional approach.
  const st = 0xd2b686, stD = 0xb89a6a, hi = 0xe2ca9a, sand = 0xdec68e, stripe = 0x4b747a;
  // Half-buried rectangular limestone plinth.
  v.box(-8, 0, -4, 9, 1, 4, (x, y, z) => (hash2(x + 12, z + 6, 131) < 0.35 ? sand : shade(stD, 0.94)));
  // Crouching lion body & haunches (-X back, +X front).
  v.box(-7, 2, -3, 3, 6, 3, (x, y, z) => qz(st, x, y, z, 132, 0.09));
  v.box(-6, 7, -2, 2, 7, 2, hi);
  // Outstretched front lion paws resting on the plinth.
  for (const sz of [-2, 2]) {
    v.box(3, 2, sz - 1, 8, 3, sz + 1, (x, y, z) => qz(st, x, y, z, 133, 0.08));
    v.box(8, 2, sz - 1, 9, 2, sz + 1, hi);
  }
  // Upright chest, royal head, and flared Egyptian nemes headdress.
  v.box(1, 6, -2, 5, 10, 2, (x, y, z) => qz(st, x, y, z, 134, 0.08));
  v.box(0, 8, -3, 4, 12, 3, (x, y, z) => {
    if (Math.abs(z) === 3 && (y === 9 || y === 11)) return stripe;
    return qz(y >= 11 ? hi : st, x, y, z, 135, 0.07);
  });
  v.box(1, 13, -2, 3, 13, 2, hi);
  // Weathered facial profile facing +X.
  v.box(5, 9, -1, 5, 11, 1, hi);
  return v;
}
function pigeonTowerVox() {
  const v = new Vox();
  // Iconic Egyptian Nile-Delta mudbrick pigeon tower (Burj al-Hamam) with perches & white cap.
  const mud = 0xcfb284, mudD = 0xb8996c, white = 0xeee5d2, wood = 0x62462a, hole = 0x241d17;
  // Battered square lower mudbrick chamber.
  for (let y = 0; y <= 10; y++) {
    const r = y < 4 ? 6 : y < 8 ? 5 : 4;
    v.box(-r, y, -r, r, y, r, (x, yy, z) => {
      if (yy < 2) return qz(mudD, x, yy, z, 141, 0.10);
      return qz(mud, x, yy, z, 142, 0.09);
    });
  }
  // Small dark entrance arch at the base.
  v.box(-1, 0, 6, 1, 4, 6, hole);
  // Tapered beehive mudbrick turret with pigeon nesting holes and jutting palm-wood perches.
  for (let y = 11; y <= 21; y++) {
    const r = Math.max(1.4, 4.4 - (y - 11) * 0.28);
    const ri = Math.ceil(r);
    for (let x = -ri; x <= ri; x++) for (let z = -ri; z <= ri; z++) {
      if (x * x + z * z > r * r) continue;
      const isWhite = y >= 18;
      const isHole = !isWhite && (y === 13 || y === 16) && (Math.abs(x) === ri - 1 || Math.abs(z) === ri - 1) && ((x + z) & 1) === 0;
      v.set(x, y, z, isHole ? hole : qz(isWhite ? white : mud, x, y, z, 144, 0.07));
    }
    if (y === 12 || y === 15) {
      for (const s of [-1, 1]) {
        v.set(s * (ri + 1), y, 0, wood); v.set(0, y, s * (ri + 1), wood);
      }
    }
  }
  v.box(-1, 22, -1, 1, 22, 1, white);
  v.set(0, 23, 0, white);
  return v;
}
function bazaarStallVox(variant = 0) {
  const v = new Vox();
  // Shaded Egyptian market stall: palm posts, striped canvas awning, clay amphorae & grain sacks.
  const wood = 0x62462a, clothA = variant ? 0x355c7d : 0xa63c28, clothB = 0xe8d7b2;
  const clay = 0xb86b42, sack = 0xcbb07c;
  for (const sx of [-6, 6]) for (const sz of [-4, 4]) {
    v.box(sx, 0, sz, sx, sz > 0 ? 8 : 10, sz, wood);
  }
  // Sloped woven striped canopy.
  for (let z = -4; z <= 4; z++) {
    const y = z < -1 ? 10 : z < 2 ? 9 : 8;
    for (let x = -6; x <= 6; x++) {
      v.set(x, y, z, ((x + 10) % 4 < 2) ? clothA : clothB);
    }
  }
  // Market table, clay water jars & grain sacks beneath.
  v.box(-4, 0, -2, 3, 2, 1, (x, y, z) => (y === 2 ? wood : sack));
  for (const [jx, jz] of [[-4, 2], [-2, 2], [4, 0], [4, 2]]) {
    v.box(jx, 0, jz, jx, 2, jz, clay);
    v.set(jx, 3, jz, shade(clay, 1.12));
  }
  return v;
}
function obeliskVox() {
  const v = new Vox();
  const base = 0xc6ae82, shaft = 0xc9a076, tip = 0xe4c268;
  v.box(-3, 0, -3, 3, 2, 3, (x, y, z) => qz(base, x, y, z, 51, 0.10));
  v.box(-2, 3, -2, 2, 4, 2, (x, y, z) => qz(base, x, y, z, 52, 0.08));
  for (let y = 5; y <= 24; y++) {
    const r = y < 14 ? 2 : 1;
    v.box(-r, y, -r, r, y, r, (x, yy, z) => ((yy % 4 === 0 && (x === 0 || z === 0)) ? 0x9e7a54 : qz(shaft, x, yy, z, 55, 0.08)));
  }
  v.box(-1, 25, -1, 1, 26, 1, tip);
  v.set(0, 27, 0, shade(tip, 1.08));
  return v;
}
function ruinPillarVox(variant = 0) {
  const v = new Vox();
  const st = 0xcbb286, cap = 0xd8c296;
  const h1 = variant ? 10 : 14, h2 = variant ? 13 : 8;
  const col = (cx, h) => {
    v.box(cx - 2, 0, -2, cx + 2, 1, 2, shade(st, 0.92));
    for (let y = 2; y <= h; y++) v.box(cx - 1, y, -1, cx + 1, y, 1, (y % 3 === 0 ? shade(st, 0.9) : qz(st, cx, y, 0, 61, 0.08)));
    if (h >= 12) v.box(cx - 2, h + 1, -2, cx + 2, h + 1, 2, cap);
  };
  col(-5, h1);
  col(5, h2);
  // Broken fallen column drum resting in the sand.
  v.box(0, 0, 3, 2, 1, 6, shade(st, 0.94));
  return v;
}

// Mesh lookup tables filled by buildModels: MAN[kind][pose] is an array of frame ids.
const MAN = {};
const CAV = {};
// Set while the models of a winter or desert field are built.
let SNOWFALL = false;
let ARID = false;
const SNOWC = 0xdde1e3;
const GUN = {};
const STATIC = {};
// fort: also build the models only a fort uses (left out of the main game's fields).
function buildModels(season, fort = true) {
  Meshes.list.length = 0;
  Meshes.byName.clear();
  Meshes.lod.length = 0; Meshes.mid.length = 0; KITS.length = 0; Meshes.kit = -1;
  SNOWFALL = !!season.bare;
  ARID = !!season.arid;
  // Soldiers and horses get far versions three times coarser.
  Meshes.lodK = 3; Meshes.midK = 2; Meshes.plain = true;
  // (The figures are for the picture. A battle run without one, as the dev tools run it, does
  // not bake them: they are most of the three thousand meshes and several seconds of every start.)
  if (typeof document !== 'undefined') {
  for (const kind of ['frLine', 'frGuard', 'frCapote', 'frLeger', 'frArty', 'gbLine', 'gbGuard', 'gb32', 'gb42', 'gb79', 'gbBuff', 'gbRifle', 'gbRifle60', 'gbArty', 'gbRHA']) {
    // (u0 is the dress as specified. Infantry is baked from u, the same dress with the company's
    // colours left as markers: see KITS.)
    const u0 = UNIFORMS[kind];
    let u = u0;
    Meshes.kit = -1;
    if (!u0.gunner) {
      KITS.push(kitRows(kind, u0));
      Meshes.kit = KITS.length - 1;
      u = { ...u0, pom: MARK.pom, epa: MARK.epa, legs: u0.kilt ? u0.legs : MARK.legs };
      if (u0.capote) Object.assign(u, { coat: MARK.coat, collar: MARK.coat, cuff: MARK.coat, turn: MARK.coat });
    }
    const M = (MAN[kind] = {});
    // Far off, a soldier is his coat and his hat: belts, lace and musket drop out.
    Meshes.lodPrefer = new Set([u.coat, PAL.black].concat(u.kilt ? [u.kilt[0]] : [])); Meshes.lodNeed = 4;
    Meshes.midPrefer = new Set([u.coat, PAL.skin, u.legs].concat(u.kilt ? [u.kilt[0]] : u.gunner ? [u.pom, u.epa || u.collar, PAL.wood, 0xc4beb0, 0xc8b890, 0xff9020] : []));
    const poseFn = u.gunner ? gunnerPose : infantryPose;
    const item = u.gunner ? 'none' : 'gun';
    const bake = (name, frames) => {
      M[name] = [];
      for (let f = 0; f < frames; f++) { const p = poseFn(name, f); M[name].push(addMesh(`${kind}.${name}.${f}`, soldier(u, p, item), VS, 0, 0, Meshes.lodK, p.bob ? soldier(u, { ...p, bob: 0 }, item) : null)); }
    };
    bake('stand', u.gunner ? 1 : 2); bake('march', 4); bake('run', 4);
    if (!u.gunner) {
      M.flee = [0, 1, 2, 3].map((f) => addMesh(`${kind}.flee.${f}`, soldier(u, poseFn('flee', f), 'none')));
      M.surrender = [addMesh(`${kind}.surr.0`, soldier(u, poseFn('surrender'), 'none'))];
    }
    if (u.gunner) { bake('ram', 2); bake('carry', 1); bake('charge', 1); bake('crouch', 1); bake('push', 1); bake('heave', 1); bake('sight', 1); bake('vent', 1); }
    else { bake('sideStep', 4); bake('present', 1); bake('aim', 1); bake('fire', 1); bake('load', 5); bake('kneel', 1); bake('kload', 2); bake('kfire', 1); bake('brace', 1); bake('thrust', 2); }
    // A man hit does not tip over like a skittle with his musket at the shoulder: his knees give
    // and his arms go up, he goes over with his limbs loose, and he lies as he fell. (His musket
    // falls beside him as a thing of its own, see Sim.kill.)
    const buckle = soldier(u, { kneel: true, hip: 3, lean: -2, armR: [5, 13, 0], armL: [-4, 12, -1] }, 'none');
    const sprawl = soldier(u, { stride: 0.7, lean: 1, armR: [5, 11, 2], armL: [-4, 6, -2] }, 'none');
    const crumple = soldier(u, { stride: -0.5, lift: 1, lean: -1, armR: [4, 6, -2], armL: [-5, 10, 1] }, 'none');
    M.fall = [addMesh(`${kind}.fall.0`, buckle), addMesh(`${kind}.fall.1`, sprawl.tilted(1.0, -0.1))];
    M.dead = [addMesh(`${kind}.dead.0`, sprawl.tilted(1.5, 0.1)), addMesh(`${kind}.dead.1`, crumple.tilted(-1.5, -0.1)),
      addMesh(`${kind}.dead.2`, crumple.tilted(1.42, 1.3))];
    if (!u.gunner) {
      const officer = { ...u, hat: 'bicorne', pack: null, epa: PAL.brass, cuff: u.cuff, belt: u.collar };
      const swordUp = (p, up) => ({ ...p, armR: up ? [3, 15, 3] : [3, 9, 6], armL: [-3, 7, 1], sword: up ? [[3, 15, 3], [3, 25, 1]] : [[3, 9, 6], [3, 16, 11]], gun: null });
      M.officer = [addMesh(`${kind}.off.s`, soldier(officer, swordUp(infantryPose('stand'), false), 'none'))];
      M.officerMarch = [0, 1, 2, 3].map((f) => addMesh(`${kind}.off.m${f}`, soldier(officer, swordUp(infantryPose('march', f), false), 'none')));
      M.officerWave = [0, 1].map((f) => addMesh(`${kind}.off.w${f}`, soldier(officer, swordUp(infantryPose('stand'), f === 0), 'none')));
      // The colonel rides.
      const rider = { ...officer, shab: shade(u0.coat, 0.8), shabEdge: PAL.brass, fleece: PAL.black };
      const hc = kind.startsWith('fr') ? PAL.horseBlack : PAL.horseBay;
      M.mounted = {
        stand: [addMesh(`${kind}.moff.s`, cavalry(rider, hc, 'stand', 0, 'rest'))],
        walk: [0, 1, 2, 3].map((f) => addMesh(`${kind}.moff.m${f}`, cavalry(rider, hc, 'walk', f, 'rest'))),
        wave: [0, 1].map((f) => addMesh(`${kind}.moff.w${f}`, cavalry(rider, hc, 'stand', 0, f ? 'up' : 'rest'))),
      };
      const drum = (p, f) => ({ ...p, gun: null, armR: [2, 9, 5], armL: [-1, 9, 5], drum: true, sticks: f % 2 ? 2 : 0 });
      M.drum = [addMesh(`${kind}.drum.s`, soldier(u, drum(infantryPose('stand'), 0), 'none'))];
      M.drumMarch = [0, 1, 2, 3].map((f) => addMesh(`${kind}.drum.m${f}`, soldier(u, drum(infantryPose('march', f), f), 'none')));
      const poleKind = kind.startsWith('fr') ? 'fr' : 'gb';
      const bear = (p, marching) => ({
        ...p, gun: null,
        armR: marching ? [4, 11, 2] : [4, 10, 2],
        armL: marching ? [3, 7, 2] : [3, 8, 3],
        pole: poleKind, poleY: marching ? 3 : 0,
      });
      const prevMid = Meshes.midPrefer;
      Meshes.midPrefer = new Set([...prevMid, PAL.wood, PAL.brass]);
      M.bearer = [addMesh(`${kind}.bear.s`, soldier(u, bear(infantryPose('stand'), false), 'none'))];
      M.bearerMarch = [0, 1, 2, 3].map((f) => {
        const p = bear(infantryPose('march', f), true);
        return addMesh(`${kind}.bear.m${f}`, soldier(u, p, 'none'), VS, 0, 0, Meshes.lodK, p.bob ? soldier(u, { ...p, bob: 0 }, 'none') : null);
      });
      Meshes.midPrefer = prevMid;
    }
  }
  Meshes.kit = -1;
  for (const kind of ['frCuir', 'frCuir9', 'gbLD', 'gbHD']) {
    const u = UNIFORMS[kind];
    Meshes.lodPrefer = new Set([u.coat, ...u.horses]); Meshes.midPrefer = null; Meshes.lodNeed = 6;
    CAV[kind] = u.horses.map((col, ci) => {
      const m = {};
      const bake = (name, gait, frames, arm) => {
        m[name] = [];
        for (let f = 0; f < frames; f++) {
          m[name].push(addMesh(`${kind}.${ci}.${name}.${f}`, cavalry(u, col, gait, f, typeof arm === 'function' ? arm(f) : arm)));
        }
      };
      bake('stand', 'stand', 1, 'rest');
      bake('walk', 'walk', 4, 'rest');
      bake('trot', 'trot', 4, 'rest');
      bake('gallop', 'gallop', 4, 'charge');
      bake('slash', 'stand', 2, (f) => (f ? 'down' : 'up'));
      // The cut made at the trot and at the gallop: the horse keeps its gait under the rider's arm.
      m.slashMove = {};
      for (const g of ['trot', 'gallop']) m.slashMove[g] = ['up', 'down'].map((arm) => [0, 1, 2, 3].map((f) => addMesh(`${kind}.${ci}.cut.${g}.${arm}.${f}`, cavalry(u, col, g, f, arm))));
      const base = cavalry(u, col, 'stand', 0, 'rest');
      m.fall = [addMesh(`${kind}.${ci}.fall.0`, base.tilted(0, 0.5)), addMesh(`${kind}.${ci}.fall.1`, base.tilted(0, 1.05))];
      m.dead = [addMesh(`${kind}.${ci}.dead`, base.tilted(0, 1.52))];
      return m;
    });
  }
  }
  Meshes.lodK = 0; Meshes.midK = 0; Meshes.plain = false; Meshes.lodPrefer = null; Meshes.midPrefer = null; Meshes.lodNeed = 0;
  for (const side of [0, 1]) {
    const crew = side === 0 ? UNIFORMS.frArty : UNIFORMS.gbArty, hcol = side === 0 ? PAL.horseBay : PAL.horseChest;
    const gunF = [0, 1, 2, 3].map((f) => addMesh(`gun.${side}.${f}`, gunVox(side, false, (f / 4) * (TAU / 6))));
    const limF = [0, 1, 2, 3].map((f) => addMesh(`limber.${side}.${f}`, limberVox(side, (f / 4) * (TAU / 6))));
    Meshes.plain = true;
    const flagF = [0, 1, 2, 3].map((f) => addMesh(`flag.${side}.${f}`, flagVox(side, f)));
    Meshes.plain = false;
    GUN[side] = {
      gun: gunF[0], gunF, limber: limF[0], limF,
      team: [0, 1, 2, 3].map((f) => addMesh(`team.${side}.${f}`, teamVox(crew, hcol, f))),
      teamTrot: [0, 1, 2, 3].map((f) => addMesh(`team.${side}.t${f}`, teamVox(crew, hcol, f, 'trot'))),
      flag: flagF,
      objective: addMesh(`objflag.${side}`, objectiveFlagVox(side === 0 ? 0x2546a8 : PAL.red), 0.14),
    };
  }
  GUN.frame = addMesh('rocketframe', rocketFrameVox());
  GUN.rocket = addMesh('rocket', rocketVox());
  GUN.objectiveNone = addMesh('objflag.n', objectiveFlagVox(0xd8d2c4), 0.14);
  STATIC.debris = addMesh('debris', debrisVox(), 0.16);
  STATIC.musket = addMesh('litter.musket', litterMusketVox());

  const B = 0.3;
  const reg = (name, vox, hw, hd, s = B, sway = 0, swayY = 0) => {
    STATIC[name] = { id: addMesh(name, vox, s, sway, swayY), hw, hd };
  };
  const house = (name, o, hw, hd, vox) => {
    const src = vox || gableHouse(o);
    reg(name, src, hw, hd);
    STATIC[name].shape = houseWindows(o, B);
    // Knocked about, then a burnt-out shell.
    STATIC[name].dmg = [1, 2].map((k) => addMesh(`${name}.ruin${k}`, ruinVox(src, o, k, (o.seed || 1) * 13 + k), B));
  };
  house('cottage', { w: 28, d: 18, h: 11, wall: 0xdcd4c0, roof: 0xb8974e, thatch: true, seed: 3, door: -3 }, 4.5, 3);
  house('cottage2', { w: 24, d: 16, h: 11, wall: 0xa89e8e, stone: true, roof: 0x8a4630, seed: 4, shutter: 0x4a5a7a }, 3.9, 2.7);
  house('cottage3', { w: 26, d: 18, h: 12, wall: 0xdccdb0, timber: true, roof: 0xa84e30, seed: 5, door: 4 }, 4.2, 3);
  house('farmhouse', { w: 40, d: 20, h: 18, wall: 0xe0d8c8, roof: 0x9c4c32, seed: 6, shutter: 0x38604a, door: 0, chimneys: [-16, 16] }, 6.3, 3.3);
  // Barn walls get loopholes knocked through them where the windows would be.
  house('barn', { w: 34, d: 18, h: 11, door: 0 }, 5.4, 3, barnVox());
  house('stone_barn', { w: 36, d: 18, h: 12, door: 0, chimney: false, seed: 17 }, 5.7, 3, stoneBarnVox());
  house('church', { w: 30, d: 16, h: 16, door: 0 }, 6.6, 2.7, churchVox());
  house('chapel', { w: 28, d: 16, h: 12, door: 0, chimney: false, seed: 29 }, 4.5, 2.7, chapelVox());
  house('watermill', { w: 34, d: 20, h: 17, door: 2, chimneys: [13], seed: 37 }, 5.4, 3.3, watermillVox());
  // Keep muskets out of the -X gable wheel axle wall.
  STATIC.watermill.shape.win = STATIC.watermill.shape.win.filter((w) => w[3] >= 0);
  if (fort) house('blockhouse', { w: 22, d: 22, h: 20, door: -4, chimney: false, seed: 12 }, 3.9, 3.9, blockhouseVox());
  if (ARID) {
    const dHouse = (name, o, hw, hd, vox) => {
      reg(name, vox, hw, hd);
      STATIC[name].shape = desertWindows(o, B);
      STATIC[name].dmg = [1, 2].map((k) => addMesh(`${name}.ruin${k}`, ruinVox(vox, o, k, (o.seed || 7) * 13 + k), B));
    };
    const m1 = { w: 24, d: 18, h: 11, wall: 0xdcc49a, trim: 0xc8ae80, door: -2, awning: true, seed: 7 };
    const m2 = { w: 22, d: 16, h: 14, wall: 0xd0b486, trim: 0xbc9e70, door: 2, awning: false, seed: 11 };
    dHouse('mudhouse', m1, 3.9, 3.0, mudHouseVox(m1));
    dHouse('mudhouse2', m2, 3.6, 2.7, mudHouseVox(m2));
    dHouse('caravanserai', { w: 38, d: 22, h: 17, door: 0, seed: 19 }, 6.0, 3.6, caravanseraiVox());
    dHouse('marabout', { w: 22, d: 22, h: 13, door: 0, dome: true, seed: 41 }, 3.6, 3.6, maraboutVox());
    reg('temple_pylon', templePylonVox(), 6.2, 2.4, 0.34);
    reg('temple_colonnade', templeColonnadeVox(0), 5.0, 1.8, 0.34);
    reg('temple_colonnade2', templeColonnadeVox(1), 5.0, 1.8, 0.34);
    reg('sphinx', sphinxVox(), 2.6, 1.4, 0.28);
    reg('pigeon_tower', pigeonTowerVox(), 2.1, 2.1, 0.32);
    STATIC.bazaar_stall = [0, 1].map((i) => addMesh(`bazaar_stall.${i}`, bazaarStallVox(i), 0.24));
    reg('obelisk', obeliskVox(), 1.1, 1.1, 0.32);
    STATIC.ruin_pillar = [0, 1].map((i) => addMesh(`ruin_pillar.${i}`, ruinPillarVox(i), 0.30));
  }
  STATIC.poke = addMesh('poke', musketPokeVox());
  for (const side of [0, 1]) GUN[side].roofFlag = [0, 1, 2, 3].map((f) => addMesh(`roofflag.${side}.${f}`, roofFlagVox(side, f)));
  reg('millbase', windmillBase(), 2.8, 2.8);
  STATIC.sails = [];
  for (let f = 0; f < 8; f++) STATIC.sails.push(addMesh(`sails.${f}`, windmillSails(f), B));
  STATIC.waterwheel = [];
  for (let f = 0; f < 8; f++) STATIC.waterwheel.push(addMesh(`waterwheel.${f}`, waterwheelVox(f), B));
  reg('dovecote', dovecoteVox(), 1.8, 1.8);
  reg('gatepost', gatePostVox(), 0.3, 0.3, 0.2);
  reg('inn_sign', innSignVox(), 0.5, 0.4, 0.22);
  reg('calvary', calvaryVox(), 0.7, 0.7, 0.22);
  reg('signpost', signpostVox(), 0.4, 0.4, 0.22);
  reg('lane_gate', laneGateVox(), 2.4, 1.4, 0.22);
  reg('ford_posts', fordPostsVox(), 2.1, 0.4, 0.2);
  STATIC.hedge = [0, 1, 2, 3].map((i) => addMesh(`hedge.${i}`, hedgeVox(i + 1, season), 0.22, 0, 0, 2));
  STATIC.hedge_bank = [0, 1, 2].map((i) => addMesh(`hedge_bank.${i}`, hedgeBankVox(i + 1, season), 0.22, 0, 0, 2));
  STATIC.wall = [0, 1, 2].map((i) => addMesh(`wall.${i}`, wallVox(i + 1), 0.22, 0, 0, 2));
  const brookId = addMesh('bridge.brook', bridgeBrookVox(season), BRIDGES.brook.vs, 0, 0, 2);
  STATIC.bridge = { stone: addMesh('bridge', bridgeVox(season), BRIDGES.stone.vs, 0, 0, 2), wood: addMesh('bridge.wood', woodBridgeVox(season), BRIDGES.wood.vs, 0, 0, 2), brook: brookId };
  STATIC.bridge_brook = { id: brookId, ...BRIDGES.brook };
  STATIC.fence = [addMesh('fence', fenceVox(), 0.22)];
  STATIC.wallBroken = [0, 1, 2].map((i) => addMesh(`wall.b${i}`, wallBrokenVox(i + 1), 0.22));
  STATIC.fenceBroken = addMesh('fence.b', fenceBrokenVox(), 0.22);
  STATIC.hedgeGap = [0, 1].map((i) => addMesh(`hedge.g${i}`, hedgeGapVox(i + 1, season), 0.22));
  STATIC.hedge_bankGap = [0, 1].map((i) => addMesh(`hedge_bank.g${i}`, hedgeBankGapVox(i + 1, season), 0.22));
  if (fort) {
    STATIC.palisade = [0, 1, 2].map((i) => addMesh(`pal.${i}`, palisadeVox(i + 1), 0.22, 0, 0, 2));
    STATIC.palisadeBroken = addMesh('pal.b', palisadeBrokenVox(3), 0.22);
    STATIC.palisadeGun = addMesh('pal.gun', palisadeVox(2, true), 0.22, 0, 0, 2);
    STATIC.gate = addMesh('fortgate', gateVox(), 0.22);
    STATIC.palpost = addMesh('palpost', palPostVox(), 0.22);
    STATIC.platform = addMesh('platform', gunPlatformVox(), 0.22);
    STATIC.tent = [0, 1].map((i) => addMesh(`tent.${i}`, tentVox(i), 0.22));
    reg('magazine', magazineVox(), 2.3, 1.7);
    STATIC.stores = [0, 1].map((i) => addMesh(`stores.${i}`, storesVox(i), 0.22));
    STATIC.logpile = addMesh('logpile', logPileVox(), 0.22);
    STATIC.flagpole = [0, 1].map((side) => addMesh(`flagpole.${side}`, flagpoleVox(side), 0.22));
    STATIC.campfire = addMesh('campfire', campfireVox(), 0.22);
  }
  if (ARID) {
    STATIC.palm = [1, 2, 3, 4].map((i) => addMesh(`palm.${i}`, palmVox(i * 7, 0.88 + (i % 3) * 0.14), 0.38, 3, 7, 2));
    STATIC.oak = STATIC.palm;
    STATIC.beech = STATIC.palm;
    STATIC.poplar = STATIC.palm;
    STATIC.apple = STATIC.palm;
    STATIC.willow = STATIC.palm;
  } else {
    STATIC.oak = [[1, 0.8], [2, 1], [3, 1.2], [4, 0.9], [5, 1.35]].map(([i, sz]) => addMesh(`oak.${i}`, treeVox('oak', i * 7, season, sz), 0.4, 3, 8, 2));
    STATIC.beech = [1, 2, 3].map((i) => addMesh(`beech.${i}`, treeVox('beech', i * 11, season), 0.4, 3, 9, 2));
    STATIC.poplar = [1, 2].map((i) => addMesh(`pop.${i}`, treeVox('poplar', i * 5, season), 0.4, 4, 6, 2));
    STATIC.apple = [1, 2, 3].map((i) => addMesh(`apple.${i}`, treeVox('apple', i * 3, season), 0.34, 2, 5, 2));
    STATIC.willow = [1, 2].map((i) => addMesh(`willow.${i}`, treeVox('willow', i * 13, season), 0.38, 3, 5, 2));
  }
  STATIC.bush = [1, 2].map((i) => addMesh(`bush.${i}`, bushVox(i, season), 0.3, 1, 1, 2));
  STATIC.stump = {
    oak: addMesh('stump.oak', stumpVox(0x4e3a28, 0xb89a6a, true), 0.4), beech: addMesh('stump.beech', stumpVox(0x7a7468, 0xc8b088, false), 0.4),
    pop: addMesh('stump.pop', stumpVox(0x54442e, 0xb89a6a, false), 0.4), apple: addMesh('stump.apple', stumpVox(0x5a4632, 0xb89a6a, false), 0.34),
    willow: addMesh('stump.willow', stumpVox(0x4c463c, 0xb8a47c, true), 0.38),
  };
  STATIC.hayFlat = addMesh('hay.flat', hayFlatVox(), 0.3);
  STATIC.rock = [1, 2].map((i) => addMesh(`rock.${i}`, rockVox(i), 0.28));
  reg('hay', hayVox(), 1.5, 1.5);
  STATIC.stook = addMesh('stook', stookVox(), 0.22);
  reg('cart', cartVox(), 1.4, 2.4, 0.22);
  reg('well', wellVox(), 1.2, 1.2, 0.22);
  STATIC.grave = addMesh('grave', graveVox(), 0.22);
}

'use strict';
// Procedural battlefields. A map is a heightfield, a parcel patchwork bounded by hedges,
// walls and fences, plus roads, a river, woods and farm sites. Ground type lives on a
// one-unit grid for the simulation and is baked to a 4-texel-per-unit colour texture.
const G = { GRASS: 0, MEADOW: 1, TALL: 2, WHEAT: 3, PLOUGH: 4, MUD: 5, ROAD: 6, WATER: 7, YARD: 8, WOOD: 9 };
// (ROCK and BUSH are low things a man in open order can use: a rock stops a ball for a man
// kneeling behind it, a bush or a stook only hides him. They stop nobody and shelter no formed line.)
const OB = { NONE: 0, HEDGE: 1, WALL: 2, FENCE: 3, BUILDING: 4, TREE: 5, PALISADE: 6, PARAPET: 7, ROCK: 8, BUSH: 9, GAP: 10 };
const GROUND_NAME = ['Pasture', 'Meadow', 'Tall grass', 'Standing wheat', 'Ploughland', 'Deep mud', 'Road', 'Water', 'Farmyard', 'Woodland'];
const OB_NAME = ['', 'Hedge', 'Stone wall', 'Fence', 'Building', 'Trees', 'Stockade', 'Parapet', 'Rocks', 'Bushes', 'Trampled hedge'];
const TEX = 2;
const WATER_LEVEL = -0.5;

// Palettes keep the tones of each ground type close together: the land should read as a few
// large quiet shapes so that the saturated uniforms carry the contrast.
const SEASONS = {
  summer: {
    grass: [0x6c8040, 0x728644, 0x788c48, 0x7e904c], meadow: [0x788c48, 0x7e924c, 0x869852], tall: [0x62743a, 0x687a3e],
    wheat: [0x938a4c, 0xa8964e, 0xb6a256], plough: [0x6c5238, 0x72583c, 0x7a6042], mud: [0x54422f, 0x5c4a34, 0x645238],
    road: [0x97866a, 0x9e8d70, 0xa59476], yard: [0x8a8476, 0x90897b, 0x968f80], wood: [0x48582e, 0x4e5e32],
    water: 0x4c7484, leaf: 0x4a6e34, hedge: 0x41682f, hedgeTop: 0x568238, tallTip: 0x8a9a52, wheatTip: 0xc4b264,
    sun: [0.42, 0.8, 0.3], sunCol: [1.0, 0.94, 0.8], amb: [0.5, 0.52, 0.58], edge: 0xc8bea0, cloud: 0.42,
  },
  wet: {
    grass: [0x546c3a, 0x5a723e, 0x607842, 0x667e46], meadow: [0x5e7640, 0x647c44, 0x6a8248], tall: [0x4c6230, 0x526834],
    wheat: [0x84794a, 0x94864e, 0xa09052], plough: [0x5c4c3c, 0x625140, 0x685744], mud: [0x5a4c40, 0x605143, 0x665746],
    road: [0x6a5a46, 0x70604a, 0x76664e], yard: [0x6c685e, 0x726e63, 0x787368], wood: [0x344628, 0x3a4c2a],
    water: 0x46606c, leaf: 0x3e6430, hedge: 0x34562b, hedgeTop: 0x476c33, tallTip: 0x7c8a52, wheatTip: 0xb0a260,
    sun: [0.38, 0.82, 0.42], sunCol: [0.62, 0.66, 0.7], amb: [0.62, 0.66, 0.74], edge: 0x98a0a2, cloud: 0.18,
  },
  winter: {
    grass: [0xbfc4c6, 0xc4c9ca, 0xc9cdce, 0xcdd1d1], meadow: [0xb4b9b6, 0xbabfbb, 0xc0c4c0], tall: [0xa4a597, 0xaaab9d],
    wheat: [0xb9b6aa, 0xbfbcb0, 0xc5c2b6], plough: [0xbcc0c1, 0xb6b5b0, 0xb0ada8], mud: [0xa29d96, 0xa9a49d, 0xb0aba3],
    road: [0x948d84, 0x9b948a, 0xa29b90], yard: [0x9e9a92, 0xa4a097, 0xaaa69c], wood: [0xa2a7a4, 0xa8ada9],
    water: 0x9cb2bb, leaf: 0x5d554d, hedge: 0x564c43, hedgeTop: 0xcfd3d4, tallTip: 0x9a8f6c, wheatTip: 0xb0a47a,
    sun: [0.56, 0.5, 0.42], sunCol: [0.92, 0.92, 0.96], amb: [0.6, 0.64, 0.74], edge: 0xb8bcc0, cloud: 0.3, bare: true,
  },
  evening: {
    grass: [0x6c7c3c, 0x748240, 0x7c8844, 0x848e48], meadow: [0x808e46, 0x88944a, 0x909a50], tall: [0x627032, 0x6a7836],
    wheat: [0x8c7e4a, 0x9c8a4e, 0xa89654], plough: [0x6c503a, 0x78583e, 0x806042], mud: [0x564030, 0x5e4834, 0x665038],
    road: [0xa38a68, 0xaa916e, 0xb19874], yard: [0x8e8470, 0x968c76, 0x9e947c], wood: [0x46542c, 0x4e5c30],
    water: 0x6a8084, leaf: 0x587a32, hedge: 0x4a6a2e, hedgeTop: 0x688436, tallTip: 0x9c9c58, wheatTip: 0xbcaa60,
    sun: [0.66, 0.56, 0.5], sunCol: [1.08, 0.86, 0.62], amb: [0.52, 0.48, 0.56], edge: 0xd0b890, cloud: 0.46,
  },
  desert: {
    grass: [0xd6be86, 0xdcc58e, 0xe2cc96, 0xcfb67e], meadow: [0x8d9a4c, 0x97a454, 0x839046], tall: [0x6a8240, 0x768e48],
    wheat: [0xc6ab6a, 0xd0b672, 0xd8c07c], plough: [0xb4945e, 0xbc9c66, 0xc4a46e], mud: [0x8c7650, 0x947e56, 0x9c865e],
    road: [0xc0a472, 0xc8ac7a, 0xd0b482], yard: [0xc8b288, 0xd0ba90, 0xd6c298], wood: [0x7e8c48, 0x889650],
    water: 0x3b8494, leaf: 0x587e34, hedge: 0x948054, hedgeTop: 0xb4a070, tallTip: 0x96aa5a, wheatTip: 0xe2cc86,
    sun: [0.58, 0.76, 0.28], sunCol: [1.08, 0.98, 0.80], amb: [0.56, 0.52, 0.54], edge: 0xe0cda0, cloud: 0.14, arid: true,
  },
};

// The four fields. Each is planned as a place with a story, not a quilt of fields:
//   roads    a list of points, or { pts, lane } where lane is 'hedged' (a sunken lane between
//            hedges, with field gates) or 'avenue' (poplars either side)
//   woods    a round wood { x, z, r } or a long one { x, z, r, x2, z2 }
//   sites    farm (walled yard, orchard on one side, flip puts it on the other), village (a
//            street of houses with gardens behind and a church), hamlet, inn (a house and a barn
//            by the road), chapel (a church in its walled yard), mill
//   zone     heights: 'pasture' turns the crests to grass. Round every settlement the fields are
//            small hedged closes, and by a stream they are water meadows, whatever the map.
//   river    fords: places where the bed is shallow enough to walk across
//   strips   open-field country: long narrow strips instead of square fields
//   tidy     no scraps of wall or hedge: short lengths of a bound are left out
const SCENARIOS = [
  {
    // The outwork. Each army has a place of its own (the inn, the windmill) and the walled farm
    // on the high road between them is the key: whoever holds it holds the valley.
    id: 'ridge', name: 'The Ridge at Saint-Aubert', season: 'summer', seed: 1815,
    blurb: 'A ridge with a hedged lane on its crest and a windmill at its end. Below it, on the high road, a walled farm: the key to the valley.',
    W: 320, H: 256,
    ridges: [{ pts: [[0, 180], [90, 174], [190, 182], [320, 172]], h: 10, w: 30 }, { pts: [[0, 52], [120, 58], [320, 44]], h: 6, w: 34 }],
    roads: [[[160, -6], [156, 60], [162, 124], [158, 190], [166, 262]], { pts: [[-6, 172], [70, 168], [158, 178], [240, 172], [326, 164]], lane: 'hedged' }, [[159, 152], [110, 156], [60, 150], [-6, 156]]],
    river: null,
    woods: [{ x: 24, z: 92, r: 19, x2: 32, z2: 122 }, { x: 298, z: 214, r: 22 }, { x: 292, z: 72, r: 17 }],
    use: { meadow: 1.2, tall: 1.6, wheat: 4, plough: 1.2, mud: 0.2 }, bound: { hedge: 0.2, wall: 0.06, fence: 0.14, none: 0.6 }, minParcel: 48,
    zone: { heights: 'pasture' },
    sites: [{ t: 'farm', x: 128, z: 126, yaw: 0.08, flip: true, name: 'Ferme du Roi' }, { t: 'inn', x: 138, z: 80, yaw: 0.1, name: 'La Belle Etoile' }, { t: 'mill', x: 236, z: 168, name: 'The Windmill' }, { t: 'hamlet', x: 60, z: 150, yaw: 0.05, name: 'Les Quatre Vents' }],
    objectives: [[128, 126], [138, 80], [236, 159]],
  },
  {
    // The crossing. A swollen stream cuts the field in two. The bridge carries the road into
    // the village on the far bank, and the cart track from the farm crosses by a timber one.
    id: 'mud', name: 'The Mud of Vaudrey', season: 'wet', seed: 2207, rain: true,
    blurb: 'Three days of rain. The stream is up and the fields are mud. A stone bridge leads into Vaudrey, and the cart track from La Grange crosses by a timber one.',
    W: 320, H: 256,
    ridges: [{ pts: [[0, 216], [160, 206], [320, 218]], h: 7, w: 34 }, { pts: [[0, 28], [160, 42], [320, 26]], h: 7, w: 30 }],
    roads: [[[140, -6], [150, 70], [166, 126], [156, 190], [160, 262]], { pts: [[90, 102], [88, 116], [87, 134], [87, 150], [100, 162], [146, 176]], bridge: 'wood' }],
    river: { pts: [[-6, 112], [70, 134], [166, 126], [250, 116], [326, 136]], w: 5.5, depth: 3.2 },
    woods: [{ x: 38, z: 66, r: 20 }, { x: 284, z: 190, r: 24 }, { x: 268, z: 78, r: 13, x2: 300, z2: 90 }],
    use: { meadow: 1.2, tall: 1.6, wheat: 0.4, plough: 2.6, mud: 3 }, bound: { hedge: 0.26, wall: 0.06, fence: 0.2, none: 0.48 }, minParcel: 40,
    sites: [{ t: 'village', x: 162, z: 166, yaw: 1.52, name: 'Vaudrey' }, { t: 'farm', x: 84, z: 80, yaw: -0.2, name: 'La Grange' }, { t: 'inn', x: 140, z: 104, yaw: 0.3, name: 'Le Pont' }],
    objectives: [[166, 128, 'The Bridge'], [162, 164], [84, 80]],
  },
  {
    // The bocage. A village round its church where two sunken lanes cross, a manor farm on either
    // hand, and every small field a fortress.
    id: 'hedges', name: 'The Hedges of Kerval', season: 'evening', seed: 4113,
    blurb: 'Close country at dusk. Sunken lanes, hedgerow and stone wall, a village round its church and a manor farm on either hand.',
    W: 320, H: 256,
    ridges: [{ pts: [[60, 0], [150, 120], [120, 256]], h: 6, w: 40 }],
    roads: [{ pts: [[-6, 112], [100, 124], [168, 130], [250, 118], [326, 128]], lane: 'hedged' }, [[176, -6], [168, 130], [150, 262]]],
    river: null,
    woods: [{ x: 262, z: 58, r: 22 }, { x: 54, z: 198, r: 24 }],
    use: { meadow: 3, tall: 2.6, wheat: 1.6, plough: 1.2, mud: 0.4 }, bound: { hedge: 0.62, wall: 0.2, fence: 0.08, none: 0.1 }, minParcel: 26,
    sites: [{ t: 'village', x: 168, z: 130, yaw: 0, name: 'Kerval' }, { t: 'farm', x: 74, z: 106, yaw: 0.5, name: 'Ty Coz' }, { t: 'farm', x: 252, z: 150, yaw: -0.4, flip: true, name: 'Le Moulin Bas' }],
    objectives: [[168, 130], [74, 106], [252, 150]],
  },
  {
    id: 'open', name: 'The Plain of Morvaux', season: 'summer', seed: 6203,
    blurb: 'Open rolling country. No village, no farm, no wood to hold: line against line across the wheat.',
    W: 320, H: 256,
    ridges: [{ pts: [[0, 132], [110, 124], [210, 134], [320, 126]], h: 3.5, w: 30 }, { pts: [[64, 128], [80, 130]], h: 4.5, w: 15 }, { pts: [[240, 126], [256, 124]], h: 4.5, w: 15 }],
    roads: [[[-6, 92], [110, 104], [210, 150], [326, 160]]],
    river: null,
    woods: [],
    use: { meadow: 2.4, tall: 1.4, wheat: 3, plough: 1.2, mud: 0.15 }, bound: { hedge: 0, wall: 0, fence: 0.07, none: 0.93 }, minParcel: 64,
    sites: [], floor: 0.5,
    objectives: [[72, 129, 'The West Knoll'], [160, 128, 'The Rise'], [248, 125, 'The East Knoll']],
  },
  {
    // The drill ground: a small bare field for trying things quickly (hidden: the ?dev address
    // lists it). Two small armies of the same strength, arm for arm and man for man, drawn up
    // sixty-six paces apart across three places, with eight minutes to nightfall. A battle here
    // runs in a few seconds without the picture, so a change can be tried on many seeds at once,
    // and since the armies are equal neither side wins by its numbers.
    id: 'dev', name: 'The Drill Ground', season: 'summer', seed: 4411, hidden: true,
    blurb: 'A small bare field and two equal little armies, for trying things quickly.',
    W: 280, H: 170, limit: 8 * 60,
    ridges: [{ pts: [[0, 86], [140, 84], [280, 86]], h: 2.5, w: 26 }],
    roads: [[[-6, 70], [140, 85], [286, 100]]],
    river: null,
    woods: [],
    use: { meadow: 3, tall: 1, wheat: 1.2, plough: 0.6 }, bound: { hedge: 0.06, wall: 0, fence: 0.06, none: 0.88 }, minParcel: 64,
    sites: [], floor: 0.5,
    objectives: [[70, 85, 'West Post'], [140, 85, 'The Cross'], [210, 85, 'East Post']],
    armies: [
      [['guard', 'frGuard', 'Grenadiers', 36], ['line', 'frLine', '1er Bataillon', 48], ['line', 'frLine', '2e Bataillon', 48], ['line', 'frLine', '3e Bataillon', 48], ['line', 'frLine', '4e Bataillon', 48],
        ['light', 'frLeger', 'Voltigeurs', 24], ['cuir', 'frCuir', 'Cuirassiers', 16], ['foot', 'frArty', 'Batterie', 3]],
      [['guard', 'gbGuard', 'Foot Guards', 36], ['line', 'gbLine', '1st Battalion', 48], ['line', 'gbLine', '2nd Battalion', 48], ['line', 'gbLine', '3rd Battalion', 48], ['line', 'gbLine', '4th Battalion', 48],
        ['light', 'gbRifle', 'Light Bobs', 24], ['cuir', 'gbHD', 'Dragoons', 16], ['foot', 'gbArty', 'Brigade', 3]],
    ],
  },
  {
    // The assault. A square fort of palisades with an arrowhead bastion at each corner, guns in
    // the bastions, a blockhouse in the middle and one gate, at the back. The British garrison
    // holds every place at the start. The French have the numbers and the heavy guns, the day to
    // do it in, and a hundred paces of cleared ground to cross.
    // Not offered on the title screen yet (hidden): the fort is still being built. Open the
    // game with ?dev at the end of its address to have it listed.
    id: 'fort', name: 'The Stockade at Sainte-Barbe', season: 'summer', seed: 7741, hidden: true,
    blurb: 'A star fort: ditch, palisade, guns in the bastions and a blockhouse at its heart. The British hold it. The French must carry it.',
    W: 320, H: 256,
    ridges: [{ pts: [[148, 176], [172, 176]], h: 5, w: 46 }, { pts: [[0, 40], [160, 50], [320, 40]], h: 5, w: 30 }],
    roads: [[[162, 262], [160, 205]], [[150, -6], [158, 50], [160, 96]]],
    river: null,
    woods: [{ x: 36, z: 130, r: 20, x2: 44, z2: 196 }, { x: 288, z: 124, r: 18, x2: 296, z2: 176 }, { x: 58, z: 70, r: 15 }, { x: 266, z: 64, r: 15 }],
    use: { meadow: 2.4, tall: 1.6, wheat: 1.2, plough: 1, mud: 0.2 }, bound: { hedge: 0.2, wall: 0.04, fence: 0.2, none: 0.56 }, minParcel: 46,
    sites: [],
    // The fort: centre, half the side of its square, and who holds it.
    fort: { x: 160, z: 174, a: 27, side: 1 },
    // The garrison, each unit at its post: [type, kind, name, strength, { x, z, dir, form }].
    // emplaced: guns that are never limbered. house: goes into the blockhouse. reserve: kept in
    // hand to meet whoever gets over the wall.
    armies: [null, [
      ['line', 'gbGuard', 'Coldstream Guards', 44, { x: 148, z: 164, dir: Math.PI, form: 'column', reserve: true }],
      ['line', 'gbLine', '79th Foot', 46, { x: 160, z: 197, dir: 0 }],
      ['line', 'gbLine', '52nd Foot', 46, { x: 172, z: 164, dir: Math.PI, form: 'column', reserve: true }],
      ['line', 'gbLine', '28th Foot', 46, { x: 160, z: 151, dir: Math.PI }],
      ['line', 'gbLine', '42nd Foot', 46, { x: 183, z: 174, dir: 1.571 }],
      ['line', 'gbLine', '32nd Foot', 46, { x: 137, z: 174, dir: -1.571 }],
      ['rifles', 'gbRifle', '95th Rifles', 26, { x: 160, z: 164, dir: Math.PI, house: true }],
      ['foot', 'gbArty', 'North-West Bastion', 2, { x: 127, z: 141, dir: -2.356, emplaced: true }],
      ['foot', 'gbArty', 'North-East Bastion', 2, { x: 193, z: 141, dir: 2.356, emplaced: true }],
      ['foot', 'gbArty', 'South-West Bastion', 1, { x: 127, z: 207, dir: -0.785, emplaced: true }],
      ['foot', 'gbArty', 'South-East Bastion', 1, { x: 193, z: 207, dir: 0.785, emplaced: true }],
    ]],
    // One place decides it: the parade before the blockhouse, where the colours fly.
    objectives: [[160, 166, 'The Stockade']],
  },
  {
    // A second plain, laid out the other way about from Morvaux: each army has a low swell of its
    // own to stand on, and the places to take lie in the shallow dip between them, where two roads
    // cross. Whoever goes down into it is under the other's guns from the far crest. On the east a
    // long spur joins the two swells, the one way across that keeps to the high ground.
    id: 'strips', name: 'The Open Fields of Varennes', season: 'evening', seed: 5309,
    blurb: 'Open-field country in the evening sun. Long strips of wheat and plough, a low swell for each army, and between them the crossroads in a shallow dip. On the east a spur joins the two crests.',
    W: 320, H: 256,
    ridges: [{ pts: [[0, 66], [120, 72], [220, 64], [320, 70]], h: 4, w: 34 }, { pts: [[0, 190], [110, 184], [210, 192], [320, 186]], h: 4, w: 34 },
      { pts: [[266, 72], [258, 128], [268, 186]], h: 3.2, w: 30 }],
    roads: [[[150, -6], [156, 70], [160, 128], [168, 190], [164, 262]], [[-6, 112], [80, 120], [160, 128], [250, 138], [326, 150]]],
    river: null,
    woods: [],
    strips: true,
    use: { meadow: 1.4, tall: 1, wheat: 3.2, plough: 2.2, mud: 0.1 }, bound: { hedge: 0, wall: 0, fence: 0.04, none: 0.96 }, minParcel: 60,
    sites: [], floor: 0.5,
    objectives: [[74, 124, 'The West Strips'], [160, 128, 'The Crossroads'], [258, 128, 'The Spur']],
  },
  {
    // Winter. Snow on the fields and more of it falling. A chapel in its walled yard on the
    // west, the hamlet of Brecy on the east, and between them a bare knoll on the road; the
    // British stand on a long low ridge behind, the French come down from the rise opposite.
    id: 'snow', name: 'The Snow at Brecy', season: 'winter', seed: 1207, snow: true, tidy: true,
    blurb: 'Deep winter, and snow still falling. A chapel in its walled yard, the hamlet of Brecy, and a bare knoll on the road between them, under the British ridge.',
    W: 320, H: 256,
    ridges: [{ pts: [[0, 192], [100, 184], [220, 190], [320, 182]], h: 6, w: 32 }, { pts: [[0, 54], [160, 60], [320, 52]], h: 4, w: 30 },
      { pts: [[146, 146], [158, 148]], h: 4, w: 16 }],
    roads: [[[164, -6], [160, 70], [152, 146], [158, 200], [150, 262]], [[-6, 134], [92, 136], [152, 146], [206, 121], [326, 116]]],
    river: null,
    woods: [{ x: 292, z: 160, r: 18, x2: 300, z2: 206 }, { x: 30, z: 80, r: 16 }],
    use: { meadow: 3, tall: 1.2, wheat: 0.6, plough: 2.4, mud: 0.2 }, bound: { hedge: 0.18, wall: 0.12, fence: 0.16, none: 0.54 }, minParcel: 52,
    sites: [{ t: 'chapel', x: 92, z: 114, yaw: 0.1 + Math.PI, name: 'Saint-Roch' }, { t: 'hamlet', x: 206, z: 121, yaw: -0.1, name: 'Brecy' }],
    objectives: [[92, 119], [206, 121], [152, 146, 'The Knoll']],
  },
  {
    // Egypt (1798). Sun-baked golden dunes, a half-buried temple colonnade and sphinxes on the
    // west ridge, a whitewashed marabout along the caravan road, and the palm-lined canal oasis
    // of El-Qantara.
    id: 'egypt', name: 'The Sands of El-Qantara', season: 'desert', seed: 1798, tidy: true,
    blurb: 'Sun-baked dunes and an oasis canal. A half-buried temple and sphinxes crown the west ridge, a whitewashed marabout guards the caravan road, and El-Qantara lies across its Nile canal.',
    W: 320, H: 256,
    ridges: [],
    roads: [],
    river: null,
    woods: [],
    use: { meadow: 1, tall: 0.4, wheat: 0.6, plough: 1, mud: 0 }, bound: { hedge: 0, wall: 0.1, fence: 0, none: 0.9 }, minParcel: 52,
    sites: [],
    objectives: [[76, 128, 'The Buried Temple'], [156, 134, 'The White Marabout'], [218, 128, 'El-Qantara']],
  },
];

function smoothLine(pts, step = 1) {
  const out = [];
  const P = (i) => pts[clamp(i, 0, pts.length - 1)];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2);
    const n = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// Hand-placed field helpers & single asset substitution table.
// When a new asset in js/models.js is registered under STATIC[name], it is used directly;
// otherwise the nearest existing STATIC entry is substituted and logged on map.assetSubstitutions.
const FIELD_ASSET_FALLBACK = {
  stone_barn:   'barn',
  dovecote:     'well',
  chapel:       'church',
  watermill:    'farmhouse',
  waterwheel:   'sails',
  bridge_brook: 'bridge.wood',
  hedge_bank:   'hedge',
  willow:       'beech',
  inn_sign:     'gatepost',
  calvary:      'gatepost',
  mudhouse:          'cottage',
  mudhouse2:         'cottage2',
  caravanserai:      'farmhouse',
  marabout:          'chapel',
  palm:              'poplar',
  temple_pylon:      'stone_barn',
  temple_colonnade:  'rock',
  temple_colonnade2: 'rock',
  sphinx:            'rock',
  pigeon_tower:      'dovecote',
  bazaar_stall:      'cart',
  obelisk:           'calvary',
  ruin_pillar:       'gatepost',
  signpost:     'gatepost',
  lane_gate:    'gatepost',
  ford_posts:   'gatepost',
};
const GROUND_BY_NAME = {
  grass: G.GRASS, meadow: G.MEADOW, tall: G.TALL, wheat: G.WHEAT,
  plough: G.PLOUGH, mud: G.MUD, road: G.ROAD, water: G.WATER, yard: G.YARD, wood: G.WOOD,
};
const ROAD_DEFAULT_HW = { highroad: 2.9, lane: 2.2, sunken: 2.1, track: 1.6 };

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3);
}
function bicubicHeight(grid, step, x, z) {
  const rows = grid.length, cols = grid[0].length;
  const gx = x / step, gz = z / step;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const rowVal = (r) => {
    const row = grid[clamp(r, 0, rows - 1)];
    const c0 = row[clamp(ix - 1, 0, cols - 1)], c1 = row[clamp(ix, 0, cols - 1)];
    const c2 = row[clamp(ix + 1, 0, cols - 1)], c3 = row[clamp(ix + 2, 0, cols - 1)];
    return catmullRom(c0, c1, c2, c3, fx);
  };
  return catmullRom(rowVal(iz - 1), rowVal(iz), rowVal(iz + 1), rowVal(iz + 2), fz);
}
function pointInPoly(x, z, pts) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const ax = pts[i][0], az = pts[i][1], bx = pts[j][0], bz = pts[j][1];
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
  }
  return hit;
}
function polyEdgeDist(x, z, pts) {
  let best = 1e9;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l2, 0, 1) : 0;
    const d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
    if (d < best) best = d;
  }
  return best;
}
function obbOverlap(a, b, pad = 0) {
  const axes = [
    [Math.cos(a.yaw), -Math.sin(a.yaw)], [Math.sin(a.yaw), Math.cos(a.yaw)],
    [Math.cos(b.yaw), -Math.sin(b.yaw)], [Math.sin(b.yaw), Math.cos(b.yaw)],
  ];
  const corners = (r) => {
    const c = Math.cos(r.yaw), s = Math.sin(r.yaw), hw = r.hw + pad * 0.5, hd = r.hd + pad * 0.5;
    return [
      [r.x - hw * c - hd * s, r.z + hw * s - hd * c],
      [r.x + hw * c - hd * s, r.z - hw * s - hd * c],
      [r.x + hw * c + hd * s, r.z - hw * s + hd * c],
      [r.x - hw * c + hd * s, r.z + hw * s + hd * c],
    ];
  };
  const ca = corners(a), cb = corners(b);
  for (const [ax, az] of axes) {
    let aMin = 1e9, aMax = -1e9, bMin = 1e9, bMax = -1e9;
    for (const p of ca) { const v = p[0] * ax + p[1] * az; if (v < aMin) aMin = v; if (v > aMax) aMax = v; }
    for (const p of cb) { const v = p[0] * ax + p[1] * az; if (v < bMin) bMin = v; if (v > bMax) bMax = v; }
    if (aMax < bMin || bMax < aMin) return false;
  }
  return true;
}

class GameMap {
  constructor(cfg) {
    this.cfg = cfg;
    this.W = cfg.W; this.H = cfg.H;
    this.season = SEASONS[cfg.season];
    const W = this.W, H = this.H, n = W * H;
    this.hw = W + 1;
    this.h = new Float32Array((W + 1) * (H + 1));
    this.g = new Uint8Array(n);
    this.ob = new Uint8Array(n);
    this.yard = new Uint8Array(n);
    this.roadD = new Float32Array(n).fill(99);
    this.riverD = new Float32Array(n).fill(99);
    // Cells a bridge passes over or close by, and the bridges themselves.
    this.deck = new Uint8Array(n);
    this.bridges = [];
    this.repX = new Int8Array(n);
    this.repZ = new Int8Array(n);
    this.objs = [];
    this.gatePosts = [];
    this.apples = [];
    // What stands in each cell that a roundshot can knock down: a tree, cart or haystack, or a
    // length of wall, fence or hedge.
    this.propAt = new Map(); this.segAt = new Map();
    this.buildings = [];
    this.windmills = [];
    this.watermills = [];
    this.R = mulberry(cfg.seed);
    this.sd = cfg.seed;
    if (!cfg.hidden && typeof FIELDS !== 'undefined' && FIELDS[cfg.id]) {
      this.loadField(FIELDS[cfg.id]);
      return;
    }
    this.buildLines();
    this.fortTrace();
    this.buildHeight();
    this.shapeFort();
    this.buildParcels();
    this.buildSites();
    this.levelSites();
    this.buildGround();
    // Orchards are grass under the trees.
    for (const [x, z] of this.orchard || []) {
      if (x < 0 || z < 0 || x >= this.W || z >= this.H) continue;
      const i = this.idx(x, z), g = this.g[i];
      if (g !== G.ROAD && g !== G.WATER && !this.yard[i]) this.g[i] = G.MEADOW;
    }
    this.buildBoundaries();
    this.buildApples();
    this.buildWoods();
    this.scatter();
    this.buildGrass();
    this.buildRepulsion();
    this.objectives = cfg.objectives.map(([x, z, nm], i) => ({ x, z, name: nm || (cfg.sites[i] && cfg.sites[i].name) || `Point ${i + 1}`, fixed: !!nm, owner: -1, prog: 0, r: 18 }));
    // A fort is its garrison's from the first.
    if (cfg.fort) for (const o of this.objectives) { o.owner = cfg.fort.side; o.prog = cfg.fort.side ? 1 : -1; }
    const rs = cfg.sites.map((s) => s.name);
    this.objectives.forEach((o) => {
      if (o.fixed) return;
      let best = null, bd = 1e9;
      cfg.sites.forEach((s, i) => { const d = dist2(s.x, s.z, o.x, o.z); if (d < bd) { bd = d; best = rs[i]; } });
      o.name = bd < 900 ? best : (cfg.river ? 'The Bridge' : 'The Crossroads');
    });
  }
  idx(x, z) { return clamp(z | 0, 0, this.H - 1) * this.W + clamp(x | 0, 0, this.W - 1); }
  // The height a man stands at: the ground, or the roadway of a bridge where one passes over.
  height(x, z) {
    x = clamp(x, 0, this.W - 0.01); z = clamp(z, 0, this.H - 0.01);
    const xi = x | 0, zi = z | 0, fx = x - xi, fz = z - zi, w = this.hw, o = zi * w + xi;
    if (this.deck[zi * this.W + xi]) { const y = this.deckY(x, z); if (y > -1e8) return y; }
    const h = this.h;
    return lerp(lerp(h[o], h[o + 1], fx), lerp(h[o + w], h[o + w + 1], fx), fz);
  }
  // The ground itself (under a bridge, the bed of the stream).
  ground(x, z) {
    x = clamp(x, 0, this.W - 0.01); z = clamp(z, 0, this.H - 0.01);
    const xi = x | 0, zi = z | 0, fx = x - xi, fz = z - zi, w = this.hw, o = zi * w + xi;
    const h = this.h;
    return lerp(lerp(h[o], h[o + 1], fx), lerp(h[o + w], h[o + w + 1], fx), fz);
  }
  // The height of a bridge's roadway at a point over it, or -1e9 where there is none.
  deckY(x, z) {
    for (const b of this.bridges) {
      const dx = x - b.x, dz = z - b.z, s = dx * b.ux + dz * b.uz;
      if (Math.abs(s) > b.half || Math.abs(dz * b.ux - dx * b.uz) > b.k.hw) continue;
      return b.E + bridgeDeck(b.k, s);
    }
    return -1e9;
  }
  // The place a man bound for (x, z) makes for instead when that place is on a bridge, close
  // beside one, or just short of either end: the files close in to pass between the parapets,
  // more and more over the last ten paces of the approach. Null when no bridge is near, and for
  // the files so far out that they wade.
  defile(x, z) {
    for (const b of this.bridges) {
      const dx = x - b.x, dz = z - b.z, s = dx * b.ux + dz * b.uz, l = dz * b.ux - dx * b.uz, al = Math.abs(l);
      if (Math.abs(s) > b.half + 10 || al > 10) continue;
      const lim = b.k.walk - 0.75, k = smooth(b.half + 10, b.half + 1.5, Math.abs(s));
      const nl = lerp(l, Math.sign(l) * lim * Math.tanh(al / lim), k);
      return [b.x + b.ux * s - b.uz * nl, b.z + b.uz * s + b.ux * nl];
    }
    return null;
  }
  // A march that uses a bridge goes straight along it: on at one end, off at the other, and no
  // turning point on the bridge or against its parapet. from is where the march starts, pts its
  // turning points. A point that falls on the bridge or close beside it is moved to the middle
  // of the roadway.
  overBridges(from, pts) {
    if (!this.bridges.length) return pts;
    for (const b of this.bridges) {
      const E = b.half + 2.5, L = b.k.hw + 2.2;
      const loc = (p) => { const dx = p[0] - b.x, dz = p[1] - b.z; return [dx * b.ux + dz * b.uz, dz * b.ux - dx * b.uz]; };
      const at = (s) => [b.x + b.ux * s, b.z + b.uz * s];
      const out = [];
      let c = from;
      for (let p of pts) {
        let lp = loc(p);
        const near = Math.abs(lp[0]) < E && Math.abs(lp[1]) < L;
        if (near) { p = at(lp[0]); lp = [lp[0], 0]; }
        const lc = loc(c), on = Math.abs(lc[0]) < E && Math.abs(lc[1]) < b.k.walk;
        // The leg passes from one bank to the other within reach of the bridge.
        let cross = false;
        if (lc[0] * lp[0] < 0) cross = Math.abs(lc[1] + (lp[1] - lc[1]) * (lc[0] / (lc[0] - lp[0]))) < L;
        if (cross || near || on) {
          if (!on) out.push(at((lc[0] || -lp[0]) < 0 ? -E : E));
          if (!near) out.push(at((lp[0] || lc[0]) < 0 ? -E : E));
        }
        out.push(p);
        c = p;
      }
      pts = out;
    }
    return pts;
  }
  // The first hedge, wall or fence on the straight way from (x, z) along (ux, uz), looked for
  // between t0 and t1 paces out: how far out it stands, or -1.
  barAt(x, z, ux, uz, t0, t1) {
    for (let t = t0; t <= t1; t += 0.5) {
      const px = x + ux * t, pz = z + uz * t;
      if (px < 1 || pz < 1 || px > this.W - 1 || pz > this.H - 1) return -1;
      const o = this.ob[this.idx(px, pz)];
      if (o === OB.HEDGE || o === OB.WALL || o === OB.FENCE) return t;
    }
    return -1;
  }
  // The nearest gate, gap or end of the hedge met `hit` paces out on the way from (cx, cz) along
  // (ux, uz). The hedge is followed to either hand for eighteen paces, a pace at a time, by
  // looking for it close to where it was last seen (so a hedge that runs askew is kept to, and
  // the far hedge of a lane is not taken for it). Four paces clear in a row are a gap. Returned:
  // the middle of the gap (x, z), the way through it (ux, uz, square to the hedge), half its
  // width, a point a short of it and b beyond it, and k, how far to the side it lies. Null when
  // there is none.
  gapBy(cx, cz, ux, uz, hit) {
    const nx = -uz, nz = ux, R = 18, MIN = 4;
    let best = null;
    for (const sg of [-1, 1]) {
      let t = hit, slope = 0, run = 0, start = 0, t0 = hit, got = null;
      for (let k = 1; k <= R + 1 && !got; k++) {
        const ox = cx + nx * k * sg, oz = cz + nz * k * sg, te = t + slope;
        const h = k > R ? -1 : this.barAt(ox, oz, ux, uz, Math.max(0, te - 2.5), te + 2.5);
        const shut = h < 0 && k <= R && this.solid(ox + ux * te, oz + uz * te);
        if (h >= 0 || shut) {
          // The hedge again (or a house or a trunk in the way): was that a gap wide enough?
          if (run >= MIN && !shut) got = { kc: (start + k - 1) / 2, tc: (t0 + h) / 2, dk: k - start + 1, dt: h - t0, half: (k - start) / 2 };
          if (h >= 0) { if (!run) slope = clamp(lerp(slope, h - t, 0.5), -1.5, 1.5); t = h; } else t = te;
          run = 0;
        } else {
          if (!run) { start = k; t0 = t; }
          run++; t = te;
          // The hedge ends here: round the end of it, three paces clear.
          if (k > R && run >= MIN) got = { kc: start + 2.5, tc: t0 + slope * 3.5, dk: 1, dt: slope, half: 3 };
        }
      }
      if (!got) continue;
      const gx = cx + nx * got.kc * sg + ux * got.tc, gz = cz + nz * got.kc * sg + uz * got.tc;
      // The hedge's own direction there, and the way through square to it, onward.
      let hx = nx * sg * got.dk + ux * got.dt, hz = nz * sg * got.dk + uz * got.dt;
      const hl = Math.hypot(hx, hz) || 1;
      hx /= hl; hz /= hl;
      let wx = -hz, wz = hx;
      if (wx * ux + wz * uz < 0) { wx = -wx; wz = -wz; }
      const a = [gx - wx * 3.5, gz - wz * 3.5], b = [gx + wx * 3.5, gz + wz * 3.5];
      if (a[0] < 2 || a[1] < 2 || b[0] < 2 || b[1] < 2 || a[0] > this.W - 2 || b[0] > this.W - 2 || a[1] > this.H - 2 || b[1] > this.H - 2) continue;
      if (this.solid(a[0], a[1]) || this.solid(b[0], b[1]) || this.solid(gx, gz) || this.barAt(a[0], a[1], wx, wz, 0, 7) >= 0) continue;
      if (!best || got.kc < best.k) best = { x: gx, z: gz, ux: wx, uz: wz, half: got.half, a, b, k: got.kc };
    }
    return best;
  }
  // A column's march goes by the gates. Where a leg of it would climb a hedge, a wall or a fence
  // and there is a gate, a gap or the end of the hedge within reach, the leg is led through
  // that instead, as long as it lengthens the march by no more than fourteen paces. from is
  // where the head of the column stands, pts the turning points. Returned: the turning points,
  // and the gates used, for the files to close in at (defileGate).
  overGates(from, pts) {
    const out = [], gates = [];
    let c = from;
    for (const p of pts) {
      let t0 = 1.5;
      for (let n = 0; n < 4; n++) {
        const l = Math.hypot(p[0] - c[0], p[1] - c[1]);
        if (l < 8) break;
        const ux = (p[0] - c[0]) / l, uz = (p[1] - c[1]) / l;
        const hit = this.barAt(c[0], c[1], ux, uz, t0, l - 4);
        if (hit < 0) break;
        const g = this.gapBy(c[0], c[1], ux, uz, hit);
        // (No gate near enough: the column climbs where it is, and the leg is looked along
        // further for the next hedge.)
        if (!g || Math.hypot(g.a[0] - c[0], g.a[1] - c[1]) + 7 + Math.hypot(p[0] - g.b[0], p[1] - g.b[1]) - l > 14) { t0 = hit + 3; continue; }
        out.push(g.a, g.b);
        gates.push(g);
        c = g.b; t0 = 1.5;
      }
      out.push(p);
      c = p;
    }
    return { pts: out, gates };
  }
  // The place a man bound for (x, z) makes for instead when his column is passing one of these
  // gates: the files close in over the last paces to it to go between the gateposts, and open
  // out again beyond, as at a bridge. Null when no gate is near.
  defileGate(gates, x, z) {
    for (const g of gates) {
      const dx = x - g.x, dz = z - g.z, s = dx * g.ux + dz * g.uz, l = dz * g.ux - dx * g.uz, al = Math.abs(l);
      if (Math.abs(s) > 9 || al > 9) continue;
      const lim = Math.max(1, g.half - 0.9), k = smooth(9, 2, Math.abs(s));
      const nl = lerp(l, Math.sign(l) * lim * Math.tanh(al / lim), k);
      return [g.x + g.ux * s - g.uz * nl, g.z + g.uz * s + g.ux * nl];
    }
    return null;
  }
  // Where (x, z) lies by a bridge, if within pad of it: s paces along from its middle, l paces
  // off its centre line.
  bridgeBy(x, z, pad = 0) {
    for (const b of this.bridges) {
      const dx = x - b.x, dz = z - b.z, s = dx * b.ux + dz * b.uz, l = dz * b.ux - dx * b.uz;
      if (Math.abs(s) <= b.half + pad && Math.abs(l) <= b.k.hw + pad) return { b, s, l };
    }
    return null;
  }
  // Where a road crosses the stream it goes over by a stone bridge. The road is laid straight
  // across, the bridge is noted for the ground to be shaped to, and the road comes back altered.
  bridgeRoad(road, kind) {
    if (typeof STATIC === 'undefined' || STATIC.bridge === undefined) return road;
    let hit = -1, rj = -1, best = 1e9;
    road.forEach((p, k) => this.river.forEach((q, j) => { const d = dist2(p[0], p[1], q[0], q[1]); if (d < best) { best = d; hit = k; rj = j; } }));
    const k = BRIDGES[kind], K = 22, half = k.len / 2;
    if (best > 2.25 || hit < K || hit > road.length - 1 - K) return road;
    const c = this.river[rj], p = road[hit - 12], q = road[hit + 12];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / l, uz = (q[1] - p[1]) / l;
    const a = [c[0] - ux * half, c[1] - uz * half], b = [c[0] + ux * half, c[1] + uz * half];
    this.bridges.push({ kind, k, x: c[0], z: c[1], ux, uz, half, a, b, len: k.len, yaw: Math.atan2(ux, uz) - Math.PI / 2, E: WATER_LEVEL + 1.5 });
    const { W, H } = this;
    for (let z = Math.max(0, Math.floor(c[1] - half - 6)); z <= Math.min(H - 1, c[1] + half + 6); z++) for (let x = Math.max(0, Math.floor(c[0] - half - 6)); x <= Math.min(W - 1, c[0] + half + 6); x++) {
      if (this.bridgeBy(x + 0.5, z + 0.5, 1.5)) this.deck[z * W + x] = 1;
    }
    const line = (m, n) => {
      const out = [], k = Math.max(1, Math.round(Math.hypot(n[0] - m[0], n[1] - m[1])));
      for (let i = 0; i < k; i++) out.push([lerp(m[0], n[0], i / k), lerp(m[1], n[1], i / k)]);
      return out;
    };
    return [...road.slice(0, hit - K), ...line(road[hit - K], a), ...line(a, b), ...line(b, road[hit + K]), ...road.slice(hit + K)];
  }
  stampLine(line, arr, r) {
    const W = this.W, H = this.H;
    for (const [px, pz] of line) {
      const x0 = Math.max(0, Math.floor(px - r)), x1 = Math.min(W - 1, Math.ceil(px + r));
      const z0 = Math.max(0, Math.floor(pz - r)), z1 = Math.min(H - 1, Math.ceil(pz + r));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const d = Math.hypot(x + 0.5 - px, z + 0.5 - pz);
        const i = z * W + x;
        if (d < arr[i]) arr[i] = d;
      }
    }
  }
  buildLines() {
    // A road is a list of points, or { pts, lane } for a hedged lane or an avenue.
    this.roadDefs = this.cfg.roads.map((r) => (Array.isArray(r) ? { pts: r } : r));
    this.roads = this.roadDefs.map((r) => smoothLine(r.pts, 1));
    if (this.cfg.river) {
      this.river = smoothLine(this.cfg.river.pts, 1);
      this.roads = this.roads.map((r, i) => this.bridgeRoad(r, this.roadDefs[i].bridge || 'stone'));
    }
    for (const r of this.roads) this.stampLine(r, this.roadD, 9);
    if (this.cfg.river) {
      // Stamped well beyond the banks: the fields by the stream are water meadows (zoneUse).
      this.stampLine(this.river, this.riverD, 38);
    }
  }
  buildHeight() {
    const { W, H, sd, cfg } = this;
    const ridgeLines = cfg.ridges.map((r) => ({ ...r, line: smoothLine(r.pts, 5) }));
    this.hMin = 1e9; this.hMax = -1e9;
    for (let z = 0; z <= H; z++) for (let x = 0; x <= W; x++) {
      let h = (fbm(x * 0.011, z * 0.011, 4, sd) - 0.5) * 11 + (fbm(x * 0.05, z * 0.05, 3, sd + 3) - 0.5) * 1.8;
      for (const r of ridgeLines) {
        let best = 1e9;
        for (const p of r.line) { const d = dist2(x, z, p[0], p[1]); if (d < best) best = d; }
        h += r.h * Math.exp(-best / (r.w * r.w));
      }
      h += 2.2;
      const i = Math.min(z, H - 1) * W + Math.min(x, W - 1);
      const rd = this.roadD[i];
      if (rd < 7) h = lerp(h, h - 0.12, smooth(7, 2.4, rd));
      const vd = this.riverD[i];
      const br = this.bridges.length ? this.bridgeBy(x, z, 26) : null;
      if (cfg.river && vd < 34) {
        const rw = cfg.river.w;
        const bank = smooth(34, rw + 1.5, vd);
        h = lerp(h, 0.5, bank * 0.95);
        // A ford: the bed rises to a gravel bar just clear of the water, a few paces wide.
        let fd = 1e9;
        for (const f of cfg.river.fords || []) fd = Math.min(fd, Math.hypot(x - f[0], z - f[1]));
        h -= smooth(rw + 1.5, rw - 2, vd) * cfg.river.depth * smooth(4, 9, fd);
        if (fd < 6.5 && vd < rw + 2) h = Math.max(h, WATER_LEVEL + 0.07);
        if (rd < 5 && !br) h = Math.max(h, lerp(0.7, 0.35, smooth(2.5, 5, rd)));
      }
      // Well-drained country: hollows are softened by default so no stray ponds form,
      // leaving any river or brook channel (and a scenario that sets floor: null) untouched.
      const floor = cfg.floor !== undefined ? cfg.floor : (cfg.hidden ? null : 0.5);
      if (floor !== null && floor !== false && h < floor) {
        const fh = floor + (h - floor) * 0.15;
        h = cfg.river ? lerp(h, fh, smooth(cfg.river.w + 3, cfg.river.w + 8, vd)) : fh;
      }
      // Farms and villages were built on dry ground: lift any hollow under them clear of water.
      for (const s of cfg.sites) {
        const r = this.siteR(s);
        const d = Math.hypot(x - s.x, z - s.z);
        if (d < r + 16) {
          const lift = lerp(WATER_LEVEL + 0.2, WATER_LEVEL + 1.4, smooth(r + 16, r, d));
          const k = cfg.river ? smooth(cfg.river.w + 6, cfg.river.w + 10, vd) : 1;
          if (lift > h) h = lerp(h, lift, k);
        }
      }
      if (br) {
        const as = Math.abs(br.s), al = Math.abs(br.l), half = br.b.half, E = br.b.E, bw = br.b.k.hw;
        // Under the arches the bed is shallow and even, so that the piers all stand alike.
        if (h < WATER_LEVEL) h = lerp(h, Math.max(h, WATER_LEVEL - 1), smooth(8.2, 6.6, as) * smooth(13, 6, al));
        // The road meets each bridge abutment cleanly and blends into the floodplain slope.
        h = lerp(h, E - 0.06, smooth(7, 9.4, as) * smooth(half + 6, half - 1, as) * smooth(bw + 7, bw + 1, al));
        // Nothing stands up through the roadway.
        if (as < half - 0.4 && al < bw + 1.1) h = Math.min(h, E - 0.35);
      }
      this.h[z * this.hw + x] = h;
      if (h < this.hMin) this.hMin = h;
      if (h > this.hMax) this.hMax = h;
    }
  }
  // How much ground a settlement takes up, and how far a point lies outside it.
  siteR(s) { return s.t === 'village' ? 42 : s.t === 'farm' ? 36 : s.t === 'hamlet' ? 26 : s.t === 'inn' ? 20 : s.t === 'chapel' ? 22 : 12; }
  siteD(x, z) {
    let b = 1e9;
    for (const s of this.cfg.sites) if (s.t !== 'mill') b = Math.min(b, Math.hypot(x - s.x, z - s.z) - this.siteR(s) + 10);
    return b;
  }
  // What a field is used for follows from where it lies. Round a farm or village the land is cut
  // into small closes: paddocks, gardens and a little plough. By a stream it is water meadow (and
  // mud, after rain). On the crests, where the map says so, it is pasture. Everything else is the
  // map's own mix of corn, plough and grass.
  zoneUse(cx, cz, pick) {
    const R = this.R, cfg = this.cfg;
    const x = clamp(cx, 0, this.W - 1), z = clamp(cz, 0, this.H - 1);
    if (this.fortClear(x, z)) return G.GRASS;
    if (this.siteD(x, z) < 20) { const r = R(); return r < 0.62 ? G.MEADOW : r < 0.8 ? G.TALL : G.PLOUGH; }
    if (cfg.river && this.riverD[this.idx(x, z)] < 28) { const r = R(); return cfg.rain ? (r < 0.35 ? G.MUD : r < 0.75 ? G.MEADOW : G.TALL) : r < 0.65 ? G.MEADOW : G.TALL; }
    if (cfg.zone && cfg.zone.heights === 'pasture' && (this.height(x, z) - this.hMin) / Math.max(1, this.hMax - this.hMin) > 0.8) return R() < 0.55 ? G.GRASS : G.MEADOW;
    return pick();
  }
  warp(x, z) {
    const sd = this.sd + 40;
    return [x + (fbm(x * 0.021, z * 0.021, 2, sd) - 0.5) * 18, z + (fbm(x * 0.021 + 40, z * 0.021, 2, sd + 9) - 0.5) * 18];
  }
  unwarp(qx, qz) {
    let x = qx, z = qz;
    for (let i = 0; i < 4; i++) {
      const w = this.warp(x, z);
      x += qx - w[0]; z += qz - w[1];
    }
    return [x, z];
  }
  buildParcels() {
    const { R, cfg } = this;
    const segs = [];
    const uses = [['meadow', G.MEADOW], ['tall', G.TALL], ['wheat', G.WHEAT], ['plough', G.PLOUGH], ['mud', G.MUD]];
    const tot = uses.reduce((s, [k]) => s + (cfg.use[k] || 0), 0) + 1.2;
    let id = 0;
    const pick = () => {
      let r = R() * tot;
      for (const [k, g] of uses) { r -= cfg.use[k] || 0; if (r < 0) return g; }
      return G.GRASS;
    };
    const split = (x0, z0, x1, z1, lvl) => {
      const w = x1 - x0, h = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      // Small closes round the settlements, and in open-field country long narrow strips.
      const m = cfg.minParcel * (this.siteD(cx, cz) < 30 ? 0.55 : 1);
      const mw = cfg.strips ? m * 3.2 : m * 1.5, mh = cfg.strips ? m * 0.6 : m * 1.5;
      if ((w < mw && h < mh) || lvl > 8) {
        return { leaf: true, id: id++, use: this.zoneUse(cx, cz, pick), ang: cfg.strips ? (w >= h ? Math.PI / 2 : 0) : R() * Math.PI };
      }
      const horiz = cfg.strips ? w / mw > h / mh : w > h * (0.8 + R() * 0.5);
      if (horiz) {
        const s = x0 + w * (0.36 + R() * 0.28);
        segs.push({ a: [s, z0], b: [s, z1], lvl });
        return { axis: 0, pos: s, a: split(x0, z0, s, z1, lvl + 1), b: split(s, z0, x1, z1, lvl + 1) };
      }
      const s = z0 + h * (0.36 + R() * 0.28);
      segs.push({ a: [x0, s], b: [x1, s], lvl });
      return { axis: 1, pos: s, a: split(x0, z0, x1, s, lvl + 1), b: split(x0, s, x1, z1, lvl + 1) };
    };
    this.tree = split(-20, -20, this.W + 20, this.H + 20, 0);
    this.segs = segs;
  }
  parcel(x, z) {
    if (this.parcelId) return this.parcelObjs[this.parcelId[this.idx(x, z)]];
    const q = this.warp(x, z);
    let n = this.tree;
    while (!n.leaf) n = q[n.axis] < n.pos ? n.a : n.b;
    return n;
  }
  markRect(x, z, yaw, hw, hd, arr, val) {
    const c = Math.cos(yaw), s = Math.sin(yaw), r = Math.hypot(hw, hd) + 1;
    const minRiv = arr === this.yard && this.cfg.river && !this.cfg.hidden ? this.cfg.river.w + 9 : 0;
    for (let j = Math.floor(z - r); j <= z + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) {
      if (i < 0 || j < 0 || i >= this.W || j >= this.H) continue;
      if (minRiv && this.riverD[j * this.W + i] < minRiv) continue;
      const dx = i + 0.5 - x, dz = j + 0.5 - z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) <= hw && Math.abs(lz) <= hd) arr[j * this.W + i] = val;
    }
  }
  // True if any corner, edge midpoint or centre of the footprint falls within minD of a stream.
  tooCloseRiver(x, z, yaw, hw, hd, minD) {
    if (!this.cfg.river) return false;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 0, 1]) {
      const a = sx * hw, b = sz * hd;
      if (this.riverD[this.idx(x + a * c + b * s, z - a * s + b * c)] < minD) return true;
    }
    return false;
  }
  place(name, x, z, yaw) {
    const m = STATIC[name];
    // Nobody builds a barn across the highway: shift it off the road, or leave it out.
    const p = this.offRoad(x, z, yaw, m.hw, m.hd);
    if (!p) return null;
    if (this.cfg.river && !this.cfg.hidden && this.tooCloseRiver(p[0], p[1], yaw, m.hw, m.hd, this.cfg.river.w + 9)) return null;
    x = p[0]; z = p[1];
    const b = { name, x, z, yaw, hw: m.hw, hd: m.hd, garrison: null, dmg: 0, stage: 0 };
    this.buildings.push(b);
    this.markRect(x, z, yaw, m.hw + 0.2, m.hd + 0.2, this.ob, OB.BUILDING);
    b.obj = { mesh: m.id, x, y: this.height(x, z) - 0.3, z, yaw, r: 14 };
    this.objs.push(b.obj);
    return b;
  }
  // Moves a footprint the shortest way off any road. Returns the new centre, or null.
  offRoad(x, z, yaw, hw, hd) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const hits = (px, pz) => {
      for (let a = -hw; a <= hw; a += 1) for (let b = -hd; b <= hd; b += 1) {
        const qx = px + a * c + b * s, qz = pz - a * s + b * c;
        if (this.roadD[this.idx(qx, qz)] < 3.4) return true;
      }
      return false;
    };
    if (!hits(x, z)) return [x, z];
    let best = null, bd = 1e9;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * TAU;
      for (let r = 1; r <= 14; r++) {
        const px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
        if (!hits(px, pz)) { if (r < bd) { bd = r; best = [px, pz]; } break; }
      }
    }
    return best;
  }
  nearMill(x, z, r) {
    return this.cfg.sites.some((s) => s.t === 'mill' && dist2(s.x, s.z, x, z) < r * r);
  }
  // low: OB.ROCK or OB.BUSH for a thing that is no obstacle but that the battle knows is there.
  prop(mesh, x, z, yaw, solid, low = 0) {
    // A tree never stands on the road itself, nor anything on the cleared ground before a fort.
    if (solid && this.roadD[this.idx(x, z)] < 3.2) return;
    if (solid && this.bridges.length) { const q = this.bridgeBy(x, z, 9); if (q && Math.abs(q.l) < q.b.k.hw + 3.5) return; }
    if (solid && this.fortClear(x, z) && !(this.fortIn && this.fortIn[this.idx(x, z)])) return;
    const o = { mesh, x, y: this.height(x, z), z, yaw, r: 5 };
    this.objs.push(o);
    if (!solid && low && !this.ob[this.idx(x, z)] && this.roadD[this.idx(x, z)] > 2.5) this.ob[this.idx(x, z)] = low;
    if (solid) {
      const i = this.idx(x, z);
      this.ob[i] = OB.TREE;
      const n = Meshes.list[mesh].name;
      o.kind = n.startsWith('oak') ? 'oak' : n.startsWith('beech') ? 'beech' : n.startsWith('pop') ? 'pop' : n.startsWith('apple') ? 'apple' : n.startsWith('willow') ? (STATIC.stump && STATIC.stump.willow !== undefined ? 'willow' : 'oak') : n;
      o.cell = i;
      this.propAt.set(i, o);
    }
    return o;
  }
  local(s, lx, lz) {
    const c = Math.cos(s.yaw || 0), n = Math.sin(s.yaw || 0);
    return [s.x + lx * c + lz * n, s.z - lx * n + lz * c];
  }
  wallLine(a, b, kind, skip, meshList) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 2.1));
    const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]) - Math.PI / 2;
    const list = meshList || (kind === OB.HEDGE ? STATIC.hedge : kind === OB.WALL ? STATIC.wall : kind === OB.PALISADE ? STATIC.palisade : STATIC.fence);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = lerp(a[0], b[0], t), z = lerp(a[1], b[1], t);
      if (skip && skip(t, x, z)) continue;
      if (x < 1 || z < 1 || x > this.W - 1 || z > this.H - 1) continue;
      if (this.ob[this.idx(x, z)] === OB.BUILDING) continue;
      if (this.height(x, z) < WATER_LEVEL + 0.1) continue;
      const v = (hash2(i, x | 0, 3) * list.length) | 0;
      const o = { mesh: list[v], x, y: this.height(x, z) - 0.06, z, yaw, r: 4, low: true, kind, v, cells: [] };
      this.objs.push(o);
      for (let k = -1; k <= 1; k++) {
        const px = x + ((b[0] - a[0]) / len) * k * 0.7, pz = z + ((b[1] - a[1]) / len) * k * 0.7;
        const c = this.idx(px, pz);
        if (!this.ob[c]) { this.ob[c] = kind; o.cells.push(c); this.segAt.set(c, o); }
      }
    }
  }
  buildSites() {
    const R = this.R;
    this.orchard = [];
    this.terraces = [];
    this.buildFort();
    for (const s of this.cfg.sites) {
      if (s.t === 'inn') {
        // A roadside inn: the house, its barn across a small yard, a well, a cart, a rick.
        s.hw = 16; s.hd = 11;
        this.terraces.push({ x: s.x, z: s.z, yaw: s.yaw || 0, hw: s.hw, hd: s.hd });
        this.markRect(s.x, s.z, s.yaw, s.hw, s.hd, this.yard, 1);
        const P = (lx, lz) => this.local(s, lx, lz);
        let p = P(-7, -3);
        this.place('cottage3', p[0], p[1], s.yaw);
        p = P(9, -2); this.place('barn', p[0], p[1], s.yaw + Math.PI / 2);
        p = P(-12, 7); this.prop(STATIC.well.id, p[0], p[1], 0, true);
        p = P(1, 7); this.prop(STATIC.cart.id, p[0], p[1], s.yaw + 0.6, true);
        p = P(13, 8); this.prop(STATIC.hay.id, p[0], p[1], 0, true);
      } else if (s.t === 'chapel') {
        s.hw = 16; s.hd = 11;
        this.churchyard((lx, lz) => this.local(s, lx - 8, lz - 19), s.yaw);
      } else if (s.t === 'farm') {
        s.hw = 26; s.hd = 20;
        this.terraces.push({ x: s.x, z: s.z, yaw: s.yaw || 0, hw: s.hw, hd: s.hd });
        this.markRect(s.x, s.z, s.yaw, s.hw, s.hd, this.yard, 1);
        // flip: the same farm with its orchard on the other side.
        const fl = s.flip ? -1 : 1;
        const P = (lx, lz) => this.local(s, lx * fl, lz);
        let p = P(-5, -13);
        this.place('farmhouse', p[0], p[1], s.yaw);
        p = P(-19, 2); this.place('barn', p[0], p[1], s.yaw + fl * Math.PI / 2);
        p = P(14, -13); this.place('cottage2', p[0], p[1], s.yaw);
        p = P(19, 8); this.place('barn', p[0], p[1], s.yaw - fl * Math.PI / 2);
        p = P(2, 3); this.prop(STATIC.well.id, p[0], p[1], 0, true);
        p = P(9, 5); this.prop(STATIC.cart.id, p[0], p[1], s.yaw + 1, true);
        p = P(-8, 12); this.prop(STATIC.hay.id, p[0], p[1], 0, true);
        p = P(-13, 13); this.prop(STATIC.hay.id, p[0], p[1], 0, true);
        const c = [P(-26, -20), P(26, -20), P(26, 20), P(-26, 20)];
        // A road through the yard passes through a gateway, not under the wall.
        const onRoad = (t, x, z) => this.roadD[this.idx(x, z)] < 3.6;
        const gate = (t, x, z) => (t > 0.42 && t < 0.58) || onRoad(t, x, z);
        this.wallLine(c[0], c[1], OB.WALL, onRoad);
        this.wallLine(c[1], c[2], OB.WALL, gate);
        this.wallLine(c[2], c[3], OB.WALL, gate);
        this.wallLine(c[3], c[0], OB.WALL, gate);
        // The orchard: apple trees planted in rows, on grass (placed after boundaries so none stand in a hedge).
        for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) {
          p = P(31 + i * 5.5 + (R() - 0.5) * 0.6, -16 + j * 6 + (R() - 0.5) * 0.6);
          if (p[0] > 3 && p[1] > 3 && p[0] < this.W - 3 && p[1] < this.H - 3) {
            this.apples.push({ mesh: STATIC.apple[(R() * 3) | 0], x: p[0], z: p[1], yaw: R() * TAU, minRoad: 3.6 });
          }
        }
        for (let lx = 28; lx <= 56; lx++) for (let lz = -19; lz <= 3; lz++) { const q = P(lx, lz); this.orchard.push([q[0], q[1]]); }
      } else if (s.t === 'mill') {
        s.hw = 7; s.hd = 7; s.yaw = 0.4;
        const b = this.place('millbase', s.x, s.z, 0);
        // The sails turn on the cap of the mill as it was actually built: a mill shifted off a
        // road stood a pace or two from where its sails were hung.
        if (b) {
          b.mill = true;
          b.obj.yaw = s.yaw;
          this.windmills.push({ x: b.x, y: b.obj.y, z: b.z, yaw: s.yaw });
        }
      } else if (s.t === 'hamlet' || s.t === 'village') {
        const big = s.t === 'village';
        s.hw = big ? 34 : 20; s.hd = big ? 28 : 16;
        const P = (lx, lz) => this.local(s, lx, lz);
        const spots = big
          ? [[-24, -16, 0], [-8, -18, 0], [10, -18, 0], [26, -14, 0], [-26, 15, Math.PI], [-10, 16, Math.PI], [24, 14, Math.PI]]
          : [[-13, -11, 0], [4, -12, 0], [15, 10, Math.PI], [-12, 12, Math.PI]];
        const names = ['cottage', 'cottage2', 'cottage3'];
        // The church and its walled yard sit to one side of the high street, never across it.
        const clearOf = (ox) => {
          for (let lx = -7 + ox; lx <= 25 + ox; lx += 1.5) for (let lz = 11; lz <= 31; lz += 1.5) {
            const q = P(lx, lz);
            if (this.roadD[this.idx(q[0], q[1])] < 3.8) return false;
          }
          return true;
        };
        const ox = big ? [0, 14, -14, 22, -22, 30].find(clearOf) : undefined;
        spots.forEach(([lx, lz, y], i) => {
          const p = P(lx, lz);
          if (this.roadD[this.idx(p[0], p[1])] < 6) return;
          if (ox !== undefined && lx > ox - 15 && lx < ox + 33 && lz > 3) return;
          const name = names[(i + (R() * 3 | 0)) % 3], m = STATIC[name];
          if (this.cfg.river && this.tooCloseRiver(p[0], p[1], s.yaw + y, m.hw, m.hd, this.cfg.river.w + 9)) return;
          this.markRect(p[0], p[1], s.yaw + y, 8, 7, this.yard, 1);
          if (!this.place(name, p[0], p[1], s.yaw + y)) return;
          // Behind each house its garden: a few fruit trees on grass, away from the street.
          const back = lz < 0 ? -1 : 1;
          for (const [gx, gz] of [[-3.5, 11], [3.5, 11], [-3.5, 16.5], [3.5, 16.5]]) {
            if (R() < 0.25) continue;
            const q = P(lx + gx + (R() - 0.5), lz + back * (gz + (R() - 0.5)));
            if (q[0] < 4 || q[1] < 4 || q[0] > this.W - 4 || q[1] > this.H - 4) continue;
            const c = this.idx(q[0], q[1]);
            if (this.ob[c] || this.yard[c] || this.roadD[c] < 6) continue;
            this.apples.push({ mesh: STATIC.apple[(R() * 3) | 0], x: q[0], z: q[1], yaw: R() * TAU, minRoad: 6 });
          }
          for (let a = -7; a <= 7; a++) for (let b = 8; b <= 19; b++) { const q = P(lx + a, lz + back * b); this.orchard.push([q[0], q[1]]); }
        });
        if (big && ox !== undefined) this.churchyard((lx, lz) => P(lx + ox, lz), s.yaw);
      }
    }
  }
  // Ground kept bare round a fort, so its guns have a clear field: no hedge, tree or wood.
  fortClear(x, z) {
    const f = this.cfg.fort;
    return !!f && Math.hypot(x - f.x, z - f.z) < f.a * 1.6 + 40;
  }
  // The point s paces along the stockade (measured round it, wrapping): where a man stands on
  // the firing step there and which way he looks out. Null in the gateway.
  wallAt(s) {
    const f = this.cfg.fort;
    s = ((s % f.perLen) + f.perLen) % f.perLen;
    for (const e of f.per) {
      if (s > e.s0 + e.len) continue;
      const t = (s - e.s0) / e.len;
      if (e.gap && t > e.gap[0] && t < e.gap[1]) return null;
      // Not jammed into the angle where two lengths meet.
      const edge = Math.min(s - e.s0, e.s0 + e.len - s);
      return { x: lerp(e.a[0], e.b[0], t) + e.ix * 0.85, z: lerp(e.a[1], e.b[1], t) + e.iz * 0.85, dir: Math.atan2(-e.ix, -e.iz), ix: e.ix, iz: e.iz, edge };
    }
    return null;
  }
  // The way round the inside of the stockade from s0 to s1 (the shorter way): the points a man
  // walks through, a few paces in from each angle of the wall that lies between.
  wallWalk(s0, s1) {
    const f = this.cfg.fort, P = f.perLen, n = f.per.length;
    let d = (((s1 - s0) % P) + P) % P;
    const fwd = d <= P / 2;
    if (!fwd) d = P - d;
    const out = [];
    const a0 = ((s0 % P) + P) % P;
    for (let k = 0; k < n; k++) {
      const i = fwd ? k : n - 1 - k, e = f.per[i], pe = f.per[(i + n - 1) % n];
      // The angle at the start of length i, measured from a0 the way we are going.
      const ds = fwd ? (((e.s0 - a0) % P) + P) % P : (((a0 - e.s0) % P) + P) % P;
      if (ds <= 0.01 || ds >= d) continue;
      let bx = e.ix + pe.ix, bz = e.iz + pe.iz;
      const bl = Math.hypot(bx, bz) || 1;
      out.push([ds, e.a[0] + (bx / bl) * 3.4, e.a[1] + (bz / bl) * 3.4]);
    }
    return out.sort((p, q) => p[0] - q[0]).map((p) => [p[1], p[2]]);
  }
  // How far along the stockade the point nearest (x, z) lies.
  wallNear(x, z) {
    const f = this.cfg.fort;
    let best = 0, bd = 1e9;
    for (const e of f.per) {
      const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], t = clamp(((x - e.a[0]) * dx + (z - e.a[1]) * dz) / (e.len * e.len), 0, 1);
      const d = Math.hypot(x - e.a[0] - dx * t, z - e.a[1] - dz * t);
      if (d < bd) { bd = d; best = e.s0 + t * e.len; }
    }
    return best;
  }
  // How far the edge of the ditch strays from the line at a point.
  ditchWob(x, z) { return (fbm(x * 0.055, z * 0.055, 2, this.sd + 91) - 0.5) * 3.4; }
  // How far out from the palisade the ditch ends at a point: its outer lip.
  ditchLip(x, z) { return 11.2 + this.ditchWob(x, z); }
  // The fort's trace, laid out before the ground is shaped: the outline of the palisade, which
  // cells lie inside it, how far every cell near it lies from the wall, and the ditch.
  fortTrace() {
    const f = this.cfg.fort, W = this.W, H = this.H;
    this.fortIn = null; this.fortD = null; this.ditch = null;
    if (!f) return;
    const a = f.a;
    // Round the square, clockwise from the north curtain: the way each curtain runs, and its
    // outward side.
    const E = [[[1, 0], [0, -1]], [[0, 1], [1, 0]], [[-1, 0], [0, 1]], [[0, -1], [-1, 0]]];
    const C = [[f.x + a, f.z - a], [f.x + a, f.z + a], [f.x - a, f.z + a], [f.x - a, f.z - a]];
    const poly = [];
    for (let i = 0; i < 4; i++) {
      const [t, n] = E[i], [t2, n2] = E[(i + 1) % 4], c = C[i];
      poly.push([c[0] - 12 * t[0], c[1] - 12 * t[1]], [c[0] - 12 * t[0] + 7 * n[0], c[1] - 12 * t[1] + 7 * n[1]], [c[0] + 20 * (t[0] + n[0]), c[1] + 20 * (t[1] + n[1])],
        [c[0] + 12 * t2[0] + 7 * n2[0], c[1] + 12 * t2[1] + 7 * n2[1]], [c[0] + 12 * t2[0], c[1] + 12 * t2[1]]);
    }
    f.poly = poly;
    f.gate = [f.x, f.z + a];
    // The stockade as one line to walk along, for the troops who man it: each length with where
    // it starts along the whole, and which way is inward. The gate is a gap in the ninth.
    f.per = [];
    let run = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
      f.per.push({ a: p, b: q, len, s0: run, ix: -dz / len, iz: dx / len, gap: i === 9 ? [0.38, 0.62] : null });
      run += len;
    }
    f.perLen = run;
    // Where each emplaced gun stands, and which way it points.
    f.guns = [];
    for (const r of (this.cfg.armies && this.cfg.armies[f.side]) || []) {
      const o = r[4];
      if (!o || !o.emplaced) continue;
      for (let g = 0; g < r[3]; g++) { const lx = (g - (r[3] - 1) / 2) * 11; f.guns.push([o.x + lx * Math.cos(o.dir), o.z - lx * Math.sin(o.dir), o.dir]); }
    }
    const inside = (x, z) => {
      let hit = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const p = poly[i], q = poly[j];
        if ((p[1] > z) !== (q[1] > z) && x < ((q[0] - p[0]) * (z - p[1])) / (q[1] - p[1]) + p[0]) hit = !hit;
      }
      return hit;
    };
    const wallD = (x, z) => {
      let b = 1e9;
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length], dx = q[0] - p[0], dz = q[1] - p[1];
        const t = clamp(((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz), 0, 1);
        b = Math.min(b, Math.hypot(x - p[0] - dx * t, z - p[1] - dz * t));
      }
      return b;
    };
    this.fortIn = new Uint8Array(W * H);
    // Paces from the wall: positive outside it, negative inside, 99 well away.
    this.fortD = new Float32Array(W * H).fill(99);
    this.ditch = new Uint8Array(W * H);
    for (let z = Math.max(0, f.z - a - 44); z < Math.min(H, f.z + a + 44); z++) for (let x = Math.max(0, f.x - a - 44); x < Math.min(W, f.x + a + 44); x++) {
      const i = z * W + x, inn = inside(x + 0.5, z + 0.5), d = wallD(x + 0.5, z + 0.5);
      if (inn) this.fortIn[i] = 1;
      this.fortD[i] = inn ? -d : d;
      // The ditch runs all round, a few paces out from the palisade, except before the gate. It
      // was dug by men with spades, not ruled: its lip wanders a pace or so either way.
      if (!inn && d > 1.3 && d < this.ditchLip(x + 0.5, z + 0.5) - 1 && Math.hypot(x + 0.5 - f.gate[0], z + 0.5 - f.gate[1]) > 9) this.ditch[i] = 1;
    }
  }
  // The fort's earthworks. Field engineers level a site before they build on it: whatever the
  // ground does around it, the inside of the fort and the line of its stockade lie on one flat
  // level (a little above the natural ground, to drain). Against the stockade the garrison has a
  // bank to stand on, and each bastion is filled to carry its guns. Outside, the ditch drops
  // straight from the foot of the stockade: a steep scarp, a flat bottom, a longer slope up the
  // far side to a lip that wanders a little, and beyond it the ground is brought back to the
  // natural slope, with a low swell where the spoil was thrown.
  shapeFort() {
    const f = this.cfg.fort;
    if (!f) return;
    const { W, H, sd } = this, hw = this.hw;
    let sum = 0, n = 0;
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) if (this.fortIn[z * W + x]) { sum += this.h[z * hw + x]; n++; }
    const L = sum / Math.max(1, n) + 0.3, top = L + 0.7;
    f.level = L;
    for (let z = 0; z <= H; z++) for (let x = 0; x <= W; x++) {
      const fd = this.fortD[Math.min(z, H - 1) * W + Math.min(x, W - 1)];
      if (fd > 40) continue;
      const o = z * hw + x, nat = this.h[o];
      let h;
      if (fd <= 0) {
        h = L + 0.7 * smooth(-5, -1.5, fd);
        for (const g of f.guns) { const d = Math.hypot(x - g[0], z - g[1]); if (d < 10) h += 1.25 * smooth(10, 5.5, d); }
      } else {
        const lip = this.ditchLip(x, z), deep = 2.2 + fbm(x * 0.05, z * 0.05, 2, sd + 93) * 0.7;
        const g8 = smooth(8, 11, Math.hypot(x - f.gate[0], z - f.gate[1]));
        // (The far slope is long and easy: dug earth slumps, and a steep lip hid the slope behind
        // it from the eye.)
        h = lerp(top, nat, smooth(lip - 2, lip + 9, fd));
        h -= g8 * deep * smooth(0.7, 2.6, fd) * smooth(lip, lip - 6.2, fd);
        h += g8 * 0.22 * smooth(lip - 0.4, lip + 1.6, fd) * smooth(lip + 8, lip + 2, fd);
        // Heaps of spoil left where the barrows were tipped, here and there beyond the lip.
        h += g8 * 0.45 * smooth(0.6, 0.78, fbm(x * 0.21, z * 0.21, 2, sd + 95)) * smooth(lip + 0.5, lip + 2.5, fd) * smooth(lip + 10, lip + 6, fd);
        h = Math.max(WATER_LEVEL + 0.3, h);
      }
      this.h[o] = h;
    }
  }
  // The fort: a square of palisade with an arrowhead bastion at each corner. Each curtain runs
  // straight between two bastions, whose flanks look along it. The gate is in the middle of
  // the curtain away from the enemy, the blockhouse in the middle of the fort, with the well.
  buildFort() {
    const f = this.cfg.fort;
    if (!f) return;
    const a = f.a, W = this.W, H = this.H, poly = f.poly;
    for (let i = 0; i < W * H; i++) if (this.fortIn[i]) this.yard[i] = 1;
    // The palisade, with the gate left open in the middle of the south curtain.
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const gate = i === 9;
      this.wallLine(p, q, OB.PALISADE, gate ? (t) => t > 0.41 && t < 0.59 : null);
      const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz) - Math.PI / 2;
      if (gate) { const x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2; this.objs.push({ mesh: STATIC.gate, x, y: this.height(x, z), z, yaw, r: 6 }); }
    }
    for (const p of poly) this.objs.push({ mesh: STATIC.palpost, x: p[0], y: this.height(p[0], p[1]) - 0.1, z: p[1], yaw: 0, r: 3 });
    // Each gun on its platform, with an embrasure cut in the stockade where it bears.
    for (const g of f.guns) {
      this.objs.push({ mesh: STATIC.platform, x: g[0], y: this.height(g[0], g[1]) + 0.02, z: g[1], yaw: g[2], r: 5, low: true });
      const fx = Math.sin(g[2]), fz = Math.cos(g[2]);
      // The one length of stockade the gun looks through is sawn down to make its embrasure.
      let best = null, bv = 1e9;
      for (const o of this.objs) {
        if (o.kind !== OB.PALISADE) continue;
        const ax = o.x - g[0], az = o.z - g[1], t = ax * fx + az * fz, off = Math.abs(ax * fz - az * fx);
        if (t > 1 && t < 16 && off + t * 0.05 < bv) { bv = off + t * 0.05; best = o; }
      }
      if (best && bv < 2.6) best.mesh = STATIC.palisadeGun;
      const sx = g[0] - fx * 5.5 - fz * 2.2, sz = g[1] - fz * 5.5 + fx * 2.2;
      this.objs.push({ mesh: STATIC.stores[1], x: sx, y: this.height(sx, sz), z: sz, yaw: g[2], r: 3 });
    }
    const here = (mesh, x, z, yaw, r = 4) => this.objs.push({ mesh, x, y: this.height(x, z), z, yaw, r });
    this.place('blockhouse', f.x, f.z + 3, 0);
    // The magazine beside it, the colours before it, and what a garrison lives among: tents in
    // the corners by the gate, a cooking fire, casks, a stack of cut logs, the well and a cart.
    this.markRect(f.x + 12, f.z + 5, 0, 2.3, 1.7, this.ob, OB.BUILDING);
    here(STATIC.magazine.id, f.x + 12, f.z + 5, 0, 5);
    for (const [lx, lz] of [[-20, 15], [-15.5, 15], [-20, 21], [-15.5, 21], [20, 18], [20, 23.5]]) here(STATIC.tent[Math.abs(lx + lz) & 1], f.x + lx, f.z + lz, Math.PI / 2);
    here(STATIC.campfire, f.x - 15, f.z + 21);
    here(STATIC.stores[0], f.x + 9, f.z + 11, 0.4);
    here(STATIC.logpile, f.x - 9, f.z + 20, 1.2);
    this.prop(STATIC.well.id, f.x - 12, f.z + 13, 0, true);
    this.prop(STATIC.cart.id, f.x + 13, f.z + 14, 0.7, true);
  }
  // A church in its walled yard, with graves behind it and a gate on two sides. Q maps the
  // yard's own coordinates to the map.
  churchyard(Q, yaw) {
    const R = this.R, p = Q(8, 19), tc = Q(9, 21);
    this.terraces.push({ x: tc[0], z: tc[1], yaw, hw: 15, hd: 9 });
    this.markRect(p[0], p[1], yaw, 14, 9, this.yard, 1);
    this.place('church', p[0], p[1], yaw + Math.PI);
    for (let i = 0; i < 8; i++) {
      const q = Q(-3 + R() * 20, 25 + R() * 3);
      this.prop(STATIC.grave, q[0], q[1], yaw, false);
    }
    this.wallLine(Q(-6, 12), Q(24, 12), OB.WALL, (t) => t > 0.45 && t < 0.6);
    this.wallLine(Q(-6, 12), Q(-6, 30), OB.WALL);
    this.wallLine(Q(-6, 30), Q(24, 30), OB.WALL);
    this.wallLine(Q(24, 12), Q(24, 30), OB.WALL, (t) => t > 0.4 && t < 0.6);
  }
  // Levels a flat pad under each building footprint and eases walled farm, church and inn yards
  // toward gentle terraces over short aprons, then reseats everything already placed.
  levelSites() {
    if (this.cfg.hidden || (!this.buildings.length && !this.terraces.length)) return;
    const { W, H, hw, cfg } = this;
    const rw = cfg.river ? cfg.river.w : 0;
    const rivMask = (x, z) => (cfg.river ? smooth(rw + 2, rw + 8, this.riverD[Math.min(z, H - 1) * W + Math.min(x, W - 1)]) : 1);
    const rectDist = (vx, vz, r) => {
      const c = Math.cos(r.yaw || 0), s = Math.sin(r.yaw || 0), dx = vx - r.x, dz = vz - r.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      return Math.hypot(Math.max(0, Math.abs(lx) - r.hw), Math.max(0, Math.abs(lz) - r.hd));
    };
    const meanRect = (r, nx, nz) => {
      const c = Math.cos(r.yaw || 0), s = Math.sin(r.yaw || 0);
      let sum = 0;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const a = lerp(-r.hw, r.hw, nx > 1 ? i / (nx - 1) : 0.5);
        const b = lerp(-r.hd, r.hd, nz > 1 ? j / (nz - 1) : 0.5);
        sum += this.ground(r.x + a * c + b * s, r.z - a * s + b * c);
      }
      return sum / (nx * nz);
    };
    if (this.terraces.length) {
      const apron = 8, strength = 0.58;
      const h0 = new Float32Array(this.h);
      const sumW = new Float32Array(h0.length), sumY = new Float32Array(h0.length), maxW = new Float32Array(h0.length);
      for (const t of this.terraces) {
        const ty = meanRect(t, 7, 5), rad = Math.ceil(Math.hypot(t.hw, t.hd) + apron + 2);
        const x0 = Math.max(0, Math.floor(t.x - rad)), x1 = Math.min(W, Math.ceil(t.x + rad));
        const z0 = Math.max(0, Math.floor(t.z - rad)), z1 = Math.min(H, Math.ceil(t.z + rad));
        for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
          const d = rectDist(x, z, t);
          if (d >= apron) continue;
          const w = smooth(apron, 0, d) * strength * rivMask(x, z);
          if (w <= 0) continue;
          const o = z * hw + x, ww = w * w + 1e-6;
          sumW[o] += ww; sumY[o] += ww * ty;
          if (w > maxW[o]) maxW[o] = w;
        }
      }
      for (let o = 0; o < h0.length; o++) if (maxW[o] > 0) this.h[o] = lerp(h0[o], sumY[o] / sumW[o], maxW[o]);
    }
    if (this.buildings.length) {
      const pad = 1.2, apron = 7.5, reach = pad + apron, strength = 0.85;
      const pads = this.buildings.map((b) => ({
        x: b.x, z: b.z, yaw: b.yaw, hw: b.hw, hd: b.hd,
        y: meanRect(b, 3, 3), rad: Math.ceil(Math.hypot(b.hw, b.hd) + reach + 2),
      }));
      const h0 = new Float32Array(this.h);
      const sumW = new Float32Array(h0.length), sumY = new Float32Array(h0.length), maxW = new Float32Array(h0.length);
      for (const p of pads) {
        const x0 = Math.max(0, Math.floor(p.x - p.rad)), x1 = Math.min(W, Math.ceil(p.x + p.rad));
        const z0 = Math.max(0, Math.floor(p.z - p.rad)), z1 = Math.min(H, Math.ceil(p.z + p.rad));
        for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
          const d = rectDist(x, z, p);
          if (d >= reach) continue;
          const w = smooth(reach, pad, d) * strength * rivMask(x, z);
          if (w <= 0) continue;
          const o = z * hw + x, ww = w * w + 1e-6;
          sumW[o] += ww; sumY[o] += ww * p.y;
          if (w > maxW[o]) maxW[o] = w;
        }
      }
      for (let o = 0; o < h0.length; o++) if (maxW[o] > 0) this.h[o] = lerp(h0[o], sumY[o] / sumW[o], maxW[o]);
    }
    this.hMin = 1e9; this.hMax = -1e9;
    for (let o = 0; o < this.h.length; o++) {
      const v = this.h[o];
      if (v < this.hMin) this.hMin = v;
      if (v > this.hMax) this.hMax = v;
    }
    const bObjs = new Set(this.buildings.map((b) => b.obj));
    for (const o of this.objs) o.y = this.height(o.x, o.z) - (bObjs.has(o) ? 0.3 : o.low ? 0.06 : 0);
    for (const w of this.windmills) w.y = this.height(w.x, w.z) - 0.3;
  }
  buildGround() {
    const { W, H, cfg, sd } = this;
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const i = z * W + x;
      let g = this.parcel(x + 0.5, z + 0.5).use;
      if (this.roadD[i] < 4.6 && g !== G.MUD) g = G.GRASS;
      if (this.yard[i]) g = G.YARD;
      // The bottom of a ditch is bare trampled earth, and so is the berm between it and the
      // stockade: nothing grows where the garrison dug and walks.
      if (this.ditch && this.ditch[i]) g = G.MUD;
      else if (this.fortD && this.fortD[i] > 0 && this.fortD[i] < this.ditchLip(x + 0.5, z + 0.5) + 8 && g !== G.ROAD) g = G.YARD;
      if (this.roadD[i] < 2.5) g = G.ROAD;
      if (cfg.rain && g !== G.ROAD && g !== G.YARD && fbm(x * 0.04, z * 0.04, 3, sd + 70) > 0.6) g = G.MUD;
      if (this.height(x + 0.5, z + 0.5) < WATER_LEVEL) g = G.WATER;
      // The roadway of a bridge is paved from parapet to parapet.
      if (this.deck[i] && this.deckY(x + 0.5, z + 0.5) > -1e8) g = G.ROAD;
      this.g[i] = g;
    }
    for (const w of cfg.woods) {
      const r = w.r, x2 = w.x2 === undefined ? w.x : w.x2, z2 = w.z2 === undefined ? w.z : w.z2;
      const ax = x2 - w.x, az = z2 - w.z, al = ax * ax + az * az;
      for (let z = Math.max(0, Math.min(w.z, z2) - r - 8); z < Math.min(H, Math.max(w.z, z2) + r + 8); z++) for (let x = Math.max(0, Math.min(w.x, x2) - r - 8); x < Math.min(W, Math.max(w.x, x2) + r + 8); x++) {
        // A long wood is everything within r of the line from one end to the other.
        const t = al ? clamp(((x - w.x) * ax + (z - w.z) * az) / al, 0, 1) : 0;
        const d = Math.hypot(x - w.x - ax * t, z - w.z - az * t) + (fbm(x * 0.09, z * 0.09, 2, sd + 5) - 0.5) * 18;
        const i = (z | 0) * W + (x | 0);
        if (d < r && this.g[i] !== G.ROAD && !this.yard[i] && this.g[i] !== G.WATER && !this.fortClear(x, z) &&
            (cfg.hidden || (this.siteD(x, z) >= 25 || (!this.inSite(x, z, 5) && !this.nearYard(x, z, 5))))) this.g[i] = G.WOOD;
      }
    }
    // The bridges, and their parapets: nobody steps off the side of one, or climbs on from the
    // stream.
    for (const b of this.bridges) {
      this.objs.push({ mesh: STATIC.bridge[b.kind], x: b.x, y: b.E - b.k.base, z: b.z, yaw: b.yaw, r: 16 });
      const R = b.half + 6;
      for (let z = Math.max(0, Math.floor(b.z - R)); z <= Math.min(H - 1, b.z + R); z++) for (let x = Math.max(0, Math.floor(b.x - R)); x <= Math.min(W - 1, b.x + R); x++) {
        const dx = x + 0.5 - b.x, dz = z + 0.5 - b.z, l = Math.abs(dz * b.ux - dx * b.uz);
        if (Math.abs(dx * b.ux + dz * b.uz) <= b.half + 0.4 && l > b.k.walk - 0.45 && l <= b.k.walk + 1) this.ob[z * W + x] = OB.PARAPET;
      }
    }
  }
  bakeTexture() {
    const { W, H, sd, season: S } = this;
    const tw = W * TEX, th = H * TEX;
    const data = new Uint8Array(tw * th * 4);
    const pickTone = (arr, n) => arr[clamp(Math.floor(n * arr.length), 0, arr.length - 1)];
    for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
      const x = (tx + 0.5) / TEX, z = (ty + 0.5) / TEX;
      const cell = (z | 0) * W + (x | 0);
      const par = this.parcel(x, z);
      let g = this.g[cell];
      const hgt = this.ground(x, z);
      // Under a bridge the stream runs on.
      if (this.deck[cell] && hgt < WATER_LEVEL) g = G.WATER;
      // Interpolated, because the raw grid would stair-step the ruts and verges.
      const gx = clamp(x - 0.5, 0, W - 1.01), gz = clamp(z - 0.5, 0, H - 1.01), gi = (gz | 0) * W + (gx | 0), fx = gx - (gx | 0), fz = gz - (gz | 0);
      const rd = lerp(lerp(this.roadD[gi], this.roadD[gi + 1], fx), lerp(this.roadD[gi + W], this.roadD[gi + W + 1], fx), fz);
      const rw = this.roadW ? lerp(lerp(this.roadW[gi], this.roadW[gi + 1], fx), lerp(this.roadW[gi + W], this.roadW[gi + W + 1], fx), fz) : 2.5;
      const n1 = fbm(x * 0.028, z * 0.028, 2, sd + 11);
      const n2 = hash2(tx, ty, sd);
      const n3 = vnoise(x * 0.5, z * 0.5, sd + 2);
      let c, a = 255;
      // Tone comes from broad noise only, so each field is a few big patches, not speckle.
      const dn = n1 * 2.1 - 0.55 + (n3 - 0.5) * 0.1;
      switch (g) {
        case G.MEADOW: {
          c = pickTone(S.meadow, dn);
          if (n2 > 0.994 && n1 > 0.52) c = mixc(c, 0xe0d8a8, 0.7);
          break;
        }
        case G.TALL: c = pickTone(S.tall, dn); a = 235; break;
        case G.WHEAT: {
          c = pickTone(S.wheat, dn + (par.ang - 1.5) * 0.08);
          a = 235;
          break;
        }
        case G.PLOUGH: {
          const row = Math.sin((x * Math.cos(par.ang) + z * Math.sin(par.ang)) * 1.15 + n3 * 0.8);
          c = S.plough[row > 0.3 ? 2 : row > -0.5 ? 1 : 0];
          break;
        }
        case G.MUD: {
          c = pickTone(S.mud, dn);
          const pud = fbm(x * 0.2, z * 0.2, 2, sd + 31);
          if (pud > 0.72) c = shade(mixc(c, S.water, 0.3), 0.86);
          else if (pud > 0.69) c = shade(c, 0.92);
          break;
        }
        case G.ROAD: {
          if (S.arid) {
            // Sun-baked sandy caravan track: warm packed ochre with wind-drifted sand encroaching
            // irregularly across the verges and broken camel/wagon ruts instead of dark European rails.
            const drift = fbm(x * 0.12, z * 0.12, 2, sd + 61);
            const sandCol = pickTone(S.grass, dn + Math.sin(x * 0.36 + z * 0.22 + drift * 3.0) * 0.14);
            c = pickTone(S.road, n1 * 1.4 - 0.25 + (n3 - 0.5) * 0.2);
            c = mixc(c, sandCol, 0.24 + clamp((drift - 0.42) * 1.15, 0, 0.46));
            const rutD = this.roadW ? rw * 0.44 : 1.05;
            if (Math.abs(rd - rutD) < 0.30 && drift < 0.62) c = shade(c, 0.90);
            // Soft feathered sand encroachment along road margins so tracks sit naturally in dunes.
            const edgeT = smooth(rw * 0.48, rw * 1.02, rd + (drift - 0.5) * 1.15);
            if (edgeT > 0.02) c = mixc(c, sandCol, edgeT * 0.88);
            // Occasional sun-bleached limestone flagstones / pebbles worn into the caravan way.
            if (rd < rw * 0.72 && n2 > 0.965) c = mixc(c, 0xead8ae, 0.55);
            break;
          }
          c = pickTone(S.road, n1 * 1.6 - 0.3);
          const rain = this.cfg.rain;
          const wet = rain ? fbm(x * 0.08, z * 0.08, 2, sd + 77) : 0;
          if (rain) {
            // Wet roads stay continuous but darken with damp stretches, deeper ruts and puddles.
            c = shade(c, 0.93);
            if (wet > 0.52) c = mixc(c, S.mud[1], clamp((wet - 0.52) * 2.4, 0, 0.42));
          }
          const rutD = this.roadW ? rw * 0.46 : 1.15;
          const vergeCreep = this.roadW ? rw * 0.76 : 1.9;
          if (Math.abs(rd - rutD) < (rain ? 0.38 : 0.34)) {
            // Wheel ruts, and in wet weather the rain lying in them.
            c = shade(c, rain ? 0.8 : 0.84);
            if (rain && fbm(x * 0.28, z * 0.28, 2, sd + 41) > 0.54) c = shade(mixc(c, S.water, 0.32), 0.86);
          } else if (rd < (this.roadW ? rw * 0.24 : 0.6)) c = mixc(c, S.meadow[1], n2 > 0.7 ? 0.36 : 0.14);
          if (rain && wet > 0.6 && fbm(x * 0.24, z * 0.24, 2, sd + 41) > 0.64) c = shade(mixc(c, S.water, 0.28), 0.88);
          // A ragged edge where the verge grass creeps over the road.
          if (rd > vergeCreep && n2 + (rd - vergeCreep) * 0.9 > 0.8) c = mixc(c, S.grass[1], 0.55);
          if (n2 > 0.992) c = shade(c, 1.16);
          break;
        }
        case G.YARD: {
          // Trodden earth and gravel in broad patches, not a checkerboard, with worn grass
          // creeping in at the edges where nobody walks.
          c = pickTone(S.yard, n1 * 1.5 - 0.25 + (n2 - 0.5) * 0.2);
          if (n1 > 0.58) c = mixc(c, S.grass[1], 0.3);
          const xi = x | 0, zi = z | 0;
          let edge = false;
          for (const [ox, oz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
            const k = clamp(zi + oz, 0, H - 1) * W + clamp(xi + ox, 0, W - 1);
            if (this.g[k] !== G.YARD) edge = true;
          }
          if (edge && n2 > 0.3) c = mixc(c, S.grass[1], 0.45 + (n2 - 0.3) * 0.4);
          if (n2 > 0.985) c = shade(c, 1.12);
          break;
        }
        case G.WOOD: c = pickTone(S.wood, dn); break;
        case G.WATER: c = this.deck[cell] && this.deckY(x, z) > -1e8 ? shade(S.water, 0.6) : S.water; a = 0; break;
        default: {
          if (S.arid) {
            // Layered Sahara/Sinai desert floor: broad sunlit dune swells, wind-swept sand ripples,
            // exposed warm ochre limestone pavement patches (hamada), and fertile Nile bank transition.
            const dune = fbm(x * 0.022, z * 0.022, 3, sd + 19);
            const rip = Math.sin(x * 0.36 + z * 0.22 + fbm(x * 0.055, z * 0.055, 2, sd + 23) * 3.8);
            const hamada = fbm(x * 0.048, z * 0.048, 2, sd + 47);
            c = pickTone(S.grass, dn * 0.85 + (dune - 0.5) * 0.65 + rip * 0.16);
            // Warm wind-scoured ochre/pebble desert flats on exposed patches.
            if (hamada > 0.66 && this.riverD[cell] > 26) {
              c = mixc(c, 0xc9ab76, smooth(0.66, 0.78, hamada) * 0.48);
              if (n2 > 0.975) c = shade(c, 0.86);
            }
            // Subtle sunlit golden crest highlight on higher dune ridges.
            if (hgt > 7.6 && rip > 0.35) c = mixc(c, 0xf2dfa6, 0.24);
            // Fertile alluvial green-gold soil transition near the Nile irrigation canal.
            const rv = this.riverD[cell];
            if (rv < 22) {
              const oasisT = smooth(22, 8, rv) * (0.55 + (n1 - 0.3) * 0.6);
              if (oasisT > 0.05) c = mixc(c, S.meadow[1], clamp(oasisT * 0.52, 0, 0.55));
            }
          } else c = pickTone(S.grass, dn);
        }
      }
      // A fort's ground is painted from how far each point lies from the palisade, not cell by
      // cell: trodden earth inside with the way in from the gate worn darker, a bare berm, the
      // ditch darker toward its bottom, and turned earth breaking up into the grass at its lip.
      if (this.fortD) {
        const F = this.fortD, fdv = lerp(lerp(F[gi], F[gi + 1], fx), lerp(F[gi + W], F[gi + W + 1], fx), fz), ft = this.cfg.fort;
        if (fdv < 34) {
          const gd = Math.hypot(x - ft.gate[0], z - ft.gate[1]);
          // Broad soft patches, so the mud lies in pools and stretches, not in speckle.
          const m1 = fbm(x * 0.09, z * 0.09, 2, sd + 97), m2 = fbm(x * 0.23, z * 0.23, 2, sd + 33);
          const lip = this.ditchLip(x, z);
          if (fdv <= 0.2) {
            // Inside: earth trodden by a garrison, browner than a farmyard, with soft places
            // where water lies, the wheel ruts of the carts from the gate, and the foot of the
            // walls kept dark by the firing step.
            c = mixc(pickTone(S.yard, n1 * 1.5 - 0.25 + (n2 - 0.5) * 0.16), S.plough[1], 0.34);
            if (m1 > 0.56) c = mixc(c, S.mud[1], clamp((m1 - 0.56) * 5, 0, 0.6));
            if (m1 > 0.68 && m2 > 0.6) c = shade(mixc(c, S.water, 0.12), 0.84);
            if (z > ft.z + 8 && (Math.abs(Math.abs(x - ft.x) - 1.3) < 0.36)) c = shade(c, 0.8);
            if (fdv > -2.2) c = shade(c, 0.9);
            if (n2 > 0.988) c = shade(c, 1.1);
            a = 255;
          } else if (fdv < lip - 0.9) {
            // The ditch: raw earth on the slopes, wet at the bottom, with water standing in it.
            if (gd > 8.6 - n3) {
              const t = smooth(0.8, 3, fdv) * smooth(lip - 0.9, lip - 5.6, fdv);
              c = mixc(S.plough[1], S.mud[0], 0.3 + t * 0.6);
              if (t > 0.85 && m2 > 0.62) c = shade(mixc(c, S.water, 0.16), 0.84);
              else if (n2 > 0.975) c = shade(c, 1.14);
              a = 255;
            }
          } else {
            // Beyond the ditch: the spoil thrown out of it and the ground the working parties
            // trampled, mud close in and breaking up into the grass in patches further out. More
            // of it toward the gate, where everything that came into the fort went by.
            const out = fdv - lip, e = smooth(17, 0.5, out) * 1.25 + (m1 - 0.5) * 1.8 + smooth(30, 6, gd) * 0.55;
            // (What is not mud out here is grass, though no tufts grow so close to the works.)
            if (g === G.YARD) c = pickTone(S.grass, dn);
            if (e > 0.62) {
              c = mixc(S.mud[1], S.plough[1], clamp(0.35 + (m2 - 0.5) * 1.2, 0, 1));
              // The spoil heaps show as lighter, drier earth.
              if (out > 0.5 && out < 10 && fbm(x * 0.21, z * 0.21, 2, sd + 95) > 0.66) c = mixc(c, S.plough[2], 0.6);
              if (m2 > 0.68 && e > 0.8) c = shade(c, 0.84);
              else if (n2 > 0.97) c = shade(c, 1.12);
              a = 255;
            } else if (e > 0.42) { c = mixc(c, S.mud[1], n2 < (e - 0.42) * 4.2 ? 0.75 : 0.3); a = 255; }
          }
        }
      }
      const vergeLim = this.roadW ? rw + 2.0 : 4.6;
      if (!S.arid && g !== G.ROAD && g !== G.WATER && g !== G.YARD && rd < vergeLim + n3 * 0.8 && !(g === G.MUD && rd < 2.3 + n3 * 0.5)) c = mixc(c, S.meadow[2], 0.55);
      // A headland of grass where two fields meet with no hedge or wall between them.
      if ((g === G.WHEAT || g === G.PLOUGH || g === G.TALL) && !this.ob[cell] && (this.parcel(x + 0.8, z) !== par || this.parcel(x, z + 0.8) !== par)) {
        c = mixc(c, S.meadow[1], 0.55 + (n2 - 0.5) * 0.3);
        a = 255;
      }
      if (this.ford && this.ford[cell] && g !== G.WATER) {
        c = S.arid ? mixc(0xe0c588, 0x4aa8b2, 0.42 + (n3 - 0.5) * 0.14) : mixc(S.road[0], S.water, 0.36 + (n3 - 0.5) * 0.16);
        a = 180;
      } else if (g !== G.WATER && hgt < WATER_LEVEL + 0.55) c = mixc(c, S.mud[1], 0.7);
      const o = (ty * tw + tx) * 4;
      data[o] = (c >> 16) & 255; data[o + 1] = (c >> 8) & 255; data[o + 2] = c & 255; data[o + 3] = a;
    }
    return { data, tw, th };
  }
  buildBoundaries() {
    const { cfg, R } = this;
    const b = cfg.bound;
    for (const s of this.segs) {
      const r = R();
      // The closes round a farm or village are hedged and walled whatever the country beyond.
      const mid = this.unwarp((s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2);
      const bb = this.siteD(clamp(mid[0], 0, this.W - 1), clamp(mid[1], 0, this.H - 1)) < 26 ? { hedge: Math.max(b.hedge, 0.5), wall: Math.max(b.wall, 0.24), fence: 0.1 } : b;
      let kind = 0;
      if (r < bb.hedge) kind = OB.HEDGE;
      else if (r < bb.hedge + bb.wall) kind = OB.WALL;
      else if (r < bb.hedge + bb.wall + bb.fence) kind = OB.FENCE;
      if (!kind) continue;
      const q0 = s.a, q1 = s.b, len = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]);
      const n = Math.floor(len / 2.1);
      const gaps = [];
      for (let i = 0, k = 1 + Math.floor(len / 58); i < k; i++) gaps.push(R());
      const pts = [];
      for (let i = 0; i <= n; i++) pts.push(this.unwarp(lerp(q0[0], q1[0], i / n), lerp(q0[1], q1[1], i / n)));
      // Each length of the bound: 0 not there (a road, a wood, a yard), 1 a field gate, 2 built.
      const st = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / n, a = pts[i], c = pts[i + 1], mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
        if (mx < 2 || mz < 2 || mx > this.W - 2 || mz > this.H - 2) continue;
        const cell = this.idx(mx, mz);
        if (this.roadD[cell] < 4.2 || this.riverD[cell] < 7 || this.yard[cell] || this.fortClear(mx, mz)) continue;
        // No hedge runs through the middle of a wood, across a pond or into the mill.
        if (this.g[cell] === G.WOOD || this.g[cell] === G.WATER || this.nearMill(mx, mz, 11)) continue;
        st[i] = gaps.some((gp) => Math.abs(gp - t) * len < 3.4) ? 1 : 2;
      }
      // A scrap of wall or hedge standing alone encloses nothing. On a map that asks for it
      // (tidy), between two gates, or a gate and the end of the bound, at least five lengths
      // stand, and what the road, the wood or the gates leave of a bound shorter than some
      // seventeen paces is not built at all. (The hedged closes of the older maps keep theirs.)
      for (let i = 0; i < n && cfg.tidy; ) {
        if (st[i] !== 2) { i++; continue; }
        let j = i;
        while (j < n && st[j] === 2) j++;
        if (j - i < 5) st.fill(st[i - 1] === 1 || st[j] === 1 ? 1 : 0, i, j);
        i = j;
      }
      for (let i = 0; i < n && cfg.tidy; ) {
        if (!st[i]) { i++; continue; }
        let j = i, built = 0;
        while (j < n && st[j]) { if (st[j] === 2) built++; j++; }
        if (built < 8) st.fill(0, i, j);
        i = j;
      }
      for (let i = 0; i < n; i++) if (st[i] === 2) this.wallLine(pts[i], pts[i + 1], kind);
      // Each gap gets a pair of posts, which turns a hole in a hedge into a field gate: a post
      // only where the bound goes on beyond it.
      const at = (t) => st[Math.min(n - 1, Math.max(0, Math.floor(t * n)))];
      for (const gp of gaps) {
        for (const off of [-3.4, 3.4]) {
          if (at(gp + (off + Math.sign(off) * 1.6) / len) !== 2) continue;
          const t = clamp(gp + off / len, 0, 1);
          const p = this.unwarp(lerp(q0[0], q1[0], t), lerp(q0[1], q1[1], t));
          if (p[0] < 3 || p[1] < 3 || p[0] > this.W - 3 || p[1] > this.H - 3) continue;
          const c = this.idx(p[0], p[1]);
          if (this.roadD[c] < 5 || this.yard[c] || this.riverD[c] < 7 || this.g[c] === G.WATER || this.g[c] === G.WOOD || this.fortClear(p[0], p[1])) continue;
          this.objs.push({ mesh: STATIC.gatepost.id, x: p[0], y: this.height(p[0], p[1]), z: p[1], yaw: 0, r: 3 });
          this.gatePosts.push([p[0], p[1]]);
        }
      }
    }
    // A hedged lane: a hedge either side of the road for its whole length, broken by a field
    // gate every thirty paces or so (not opposite one another), at crossroads and in the yards.
    // An avenue: poplars either side at even spaces.
    this.roadDefs.forEach((def, ri) => {
      const road = this.roads[ri];
      if (!def.lane) return;
      for (const sg of [-1, 1]) {
        const step = def.lane === 'avenue' ? 14 : 2;
        if (def.lane === 'avenue') {
          for (let i = 6; i + 2 < road.length - 6; i += step) {
            const p = road[i], q = road[i + 2];
            const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * sg, nz = (dx / l) * sg;
            const A = [p[0] + nx * 5.8, p[1] + nz * 5.8];
            if (A[0] < 4 || A[1] < 4 || A[0] > this.W - 4 || A[1] > this.H - 4) continue;
            const cell = this.idx(A[0], A[1]);
            if (this.yard[cell] || this.ob[cell] || this.g[cell] === G.WATER || this.g[cell] === G.WOOD || this.roadD[cell] < 4.9 || this.riverD[cell] < 7) continue;
            const o = this.prop(STATIC.poplar[(i >> 1) & 1], A[0], A[1], R() * TAU, true);
            if (o) o.r = 10;
          }
          continue;
        }
        // Gather each side before stamping any hedge so adjacent lengths do not block each other.
        // State per length: 0 skipped, 1 periodic field gate, 2 hedge to build.
        const segs = [];
        for (let i = 6; i + 2 < road.length - 6; i += step) {
          const p = road[i], q = road[i + 2];
          const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * sg, nz = (dx / l) * sg;
          const A = [p[0] + nx * 5.2, p[1] + nz * 5.2], B = [q[0] + nx * 5.2, q[1] + nz * 5.2];
          const mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2;
          let s = 0;
          if (mx >= 4 && mz >= 4 && mx <= this.W - 4 && mz <= this.H - 4) {
            const cell = this.idx(mx, mz);
            if (!this.yard[cell] && !this.ob[cell] && this.g[cell] !== G.WATER && this.g[cell] !== G.WOOD && this.roadD[cell] >= 4.9 && this.riverD[cell] >= 7) {
              s = (i + (sg > 0 ? 16 : 0)) % 32 < 5 ? 1 : 2;
            }
          }
          segs.push({ A, B, s });
        }
        for (let k = 0; k < segs.length; k++) {
          if (segs[k].s === 2 && (k === 0 || segs[k - 1].s !== 2) && (k + 1 >= segs.length || segs[k + 1].s !== 2)) segs[k].s = 0;
        }
        for (let k = 0; k < segs.length; k++) {
          const g = segs[k];
          if (g.s !== 2) continue;
          this.wallLine(g.A, g.B, OB.HEDGE);
          if (k > 0 && segs[k - 1].s === 1) {
            this.objs.push({ mesh: STATIC.gatepost.id, x: g.A[0], y: this.height(g.A[0], g.A[1]), z: g.A[1], yaw: 0, r: 3 });
            this.gatePosts.push([g.A[0], g.A[1]]);
          }
          if (k + 1 < segs.length && segs[k + 1].s === 1) {
            this.objs.push({ mesh: STATIC.gatepost.id, x: g.B[0], y: this.height(g.B[0], g.B[1]), z: g.B[1], yaw: 0, r: 3 });
            this.gatePosts.push([g.B[0], g.B[1]]);
          }
        }
      }
    });
    // Stretches of post-and-rail along the other roads give the verges an edge.
    for (const road of this.roads.filter((r, ri) => !this.roadDefs[ri].lane)) {
      for (let i = 8; i + 26 < road.length; i += 34) {
        if (R() < 0.45) continue;
        const a = road[i], b = road[i + 24];
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, s = R() < 0.5 ? 5 : -5;
        const nx = (-dz / l) * s, nz = (dx / l) * s;
        // The lengths that can stand, in runs; a run of fewer than five is left out.
        let run = [];
        const flush = () => { if (run.length >= 5) for (const [A, B] of run) this.wallLine(A, B, OB.FENCE); run = []; };
        for (let k = 0; k < 24; k += 2) {
          const p = road[i + k], q = road[i + k + 2];
          const A = [p[0] + nx, p[1] + nz], B = [q[0] + nx, q[1] + nz];
          const cell = this.idx((A[0] + B[0]) / 2, (A[1] + B[1]) / 2), o = this.ob[cell];
          if (this.yard[cell] || (o && o !== OB.FENCE) || this.g[cell] === G.WATER || this.roadD[cell] < 3.6) { flush(); continue; }
          run.push([A, B]);
        }
        flush();
      }
    }
  }
  buildApples() {
    for (const a of this.apples) {
      const c = this.idx(a.x, a.z);
      if (this.ob[c] || this.yard[c] || this.g[c] === G.WATER || this.g[c] === G.WOOD || this.roadD[c] < a.minRoad || this.nearBuilt(a.x, a.z, 2)) continue;
      this.prop(a.mesh, a.x, a.z, a.yaw, true);
    }
  }
  buildWoods() {
    const { W, H, R, cfg } = this;
    for (let z = 3; z < H - 3; z += 4.4) for (let x = 3; x < W - 3; x += 4.4) {
      const px = x + (R() - 0.5) * 3.6, pz = z + (R() - 0.5) * 3.6, i = this.idx(px, pz);
      if (this.g[i] === G.WOOD && !this.ob[i]) {
        // Oak and beech of mixed sizes, with undergrowth between them.
        const list = R() < 0.62 ? STATIC.oak : STATIC.beech;
        const m = list[(R() * list.length) | 0], yaw = R() * TAU;
        if (cfg.hidden || !this.nearBuilt(px, pz, 2)) {
          const o = this.prop(m, px, pz, yaw, true);
          if (o) o.r = 9;
        }
        if (R() < 0.3) {
          const bx = px + (R() - 0.5) * 3, bz = pz + (R() - 0.5) * 3, bc = this.idx(bx, bz);
          const bm = STATIC.bush[(R() * 2) | 0], byaw = R() * TAU;
          if (!this.ob[bc] && (cfg.hidden || (this.roadD[bc] >= 3.6 && !this.nearBuilt(bx, bz, 1)))) this.prop(bm, bx, bz, byaw, false, OB.BUSH);
        }
      }
    }
  }
  scatter() {
    const { W, H, cfg } = this;
    // Own random stream so boundary changes do not reshuffle every tree and rock (hidden scenarios keep legacy stream).
    const R = cfg.hidden ? this.R : mulberry(this.sd + 131);
    const lines = this.roads.filter((r, ri) => !this.roadDefs[ri].lane);
    for (const road of lines) {
      for (let i = 10; i < road.length - 10; i += 14) {
        if (R() < 0.55) continue;
        const a = road[i], b = road[i + 1];
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
        const s = R() < 0.5 ? -1 : 1;
        const px = a[0] - (dz / l) * 5.4 * s, pz = a[1] + (dx / l) * 5.4 * s, c = this.idx(px, pz);
        if (px < 4 || pz < 4 || px > W - 4 || pz > H - 4 || this.ob[c] || this.yard[c] || this.g[c] === G.WATER) continue;
        if (cfg.hidden) {
          if (cfg.tidy && !this.clearRound(px, pz, 1)) continue;
        } else {
          if (this.roadD[c] < 4 || !this.clearRound(px, pz, 2) || this.inSite(px, pz, 8) || this.nearGate(px, pz, 5)) continue;
        }
        const o = this.prop(STATIC.poplar[(R() * 2) | 0], px, pz, R() * TAU, true);
        if (o) o.r = 10;
      }
    }
    const n = cfg.hidden ? 620 : 680;
    for (let i = 0; i < n; i++) {
      const x = 4 + R() * (W - 8), z = 4 + R() * (H - 8), c = this.idx(x, z), g = this.g[c];
      if (this.ob[c] || this.yard[c] || g === G.ROAD || g === G.WATER) continue;
      if (!cfg.hidden && (this.roadD[c] < 3.6 || this.inSite(x, z, 1) || this.nearBuilt(x, z, 1))) continue;
      const r = R();
      if (g === G.WHEAT) { if (r < 0.34 && !this.season.bare) this.prop(STATIC.stook, x, z, R() * TAU, false, OB.BUSH); }
      else if (g === G.MEADOW || g === G.GRASS) {
        if (r < 0.06) { const k = (R() * 3) | 0, y = R() * TAU; if (this.clearRound(x, z, 2) && (cfg.hidden || !this.inSite(x, z, 4))) { const o = this.prop(STATIC.oak[k], x, z, y, true); if (o) o.r = 9; } }
        else if (r < 0.2) this.prop(STATIC.bush[(R() * 2) | 0], x, z, R() * TAU, false, OB.BUSH);
        else if (r < 0.3) this.prop(STATIC.rock[(R() * 2) | 0], x, z, R() * TAU, false, OB.ROCK);
        else if (r < 0.34 && this.clearRound(x, z, 3)) this.prop(STATIC.hay.id, x, z, 0, true);
      } else if (g === G.PLOUGH && r < 0.05) this.prop(STATIC.rock[(R() * 2) | 0], x, z, R() * TAU, false, OB.ROCK);
    }
  }
  // Inside a settlement's footprint (plus pad paces).
  inSite(x, z, pad = 0) {
    for (const s of this.cfg.sites) {
      if (s.t === 'mill' || !s.hw) continue;
      const dx = x - s.x, dz = z - s.z, c = Math.cos(s.yaw || 0), n = Math.sin(s.yaw || 0);
      const lx = dx * c - dz * n, lz = dx * n + dz * c;
      if (Math.abs(lx) <= s.hw + pad && Math.abs(lz) <= s.hd + pad) return true;
    }
    return false;
  }
  // Within r paces of any yard cell, settlement wall or building.
  nearYard(x, z, r) {
    const r2 = r * r;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      if (i * i + j * j > r2) continue;
      const xx = x + i, zz = z + j;
      if (xx < 0 || zz < 0 || xx >= this.W || zz >= this.H) continue;
      const c = (zz | 0) * this.W + (xx | 0);
      if (this.yard[c] || this.ob[c] === OB.WALL || this.ob[c] === OB.BUILDING) return true;
    }
    return false;
  }
  // A wall, hedge, fence, stockade or building within r paces of (x, z).
  nearBuilt(x, z, r) {
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      const xx = x + i, zz = z + j;
      if (xx < 0 || zz < 0 || xx >= this.W || zz >= this.H) continue;
      const o = this.ob[this.idx(xx, zz)];
      if (o === OB.HEDGE || o === OB.WALL || o === OB.FENCE || o === OB.BUILDING || o === OB.PALISADE) return true;
    }
    return false;
  }
  // Within r paces of a field gatepost.
  nearGate(x, z, r) {
    const r2 = r * r;
    for (const p of this.gatePosts) if (dist2(x, z, p[0], p[1]) < r2) return true;
    return false;
  }
  // Nothing built (a bound, a building, a tree) within r of (x, z).
  clearRound(x, z, r) {
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      const xx = x + i, zz = z + j;
      if (xx < 0 || zz < 0 || xx >= this.W || zz >= this.H) continue;
      if (this.ob[this.idx(xx, zz)]) return false;
    }
    return true;
  }
  buildGrass() {
    const { W, H } = this;
    const R = mulberry(this.sd + 99);
    const CH = 32;
    const cw = Math.ceil(W / CH), chunks = Array.from({ length: cw * Math.ceil(H / CH) }, () => []);
    const edgeOf = (x, z) => {
      const id = this.parcel(x, z).id;
      return this.parcel(x + 3, z).id !== id || this.parcel(x - 3, z).id !== id || this.parcel(x, z + 3).id !== id || this.parcel(x, z - 3).id !== id;
    };
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const i = z * W + x, g = this.g[i];
      let d = 0;
      if (g === G.WHEAT || g === G.TALL) {
        // Detail lives at field margins and in scattered clumps; the rest stays flat colour.
        const clump = fbm(x * 0.075, z * 0.075, 2, this.sd + 55);
        d = edgeOf(x + 0.5, z + 0.5) ? (this.season.arid ? 1.1 : 2.6) : clump > 0.6 ? (this.season.arid ? 0.9 : 2.2) : clump > 0.54 ? 0.5 : 0.04;
      } else if (g === G.MEADOW || g === G.GRASS) {
        if (this.season.arid) {
          d = g === G.MEADOW ? (fbm(x * 0.09, z * 0.09, 2, this.sd + 56) > 0.55 ? 0.35 : 0.05) : (fbm(x * 0.11, z * 0.11, 2, this.sd + 56) > 0.72 ? 0.14 : 0);
        } else {
          d = fbm(x * 0.09, z * 0.09, 2, this.sd + 56) > 0.58 ? 0.3 : 0.02;
        }
      }
      if (this.riverD[i] < (this.season.arid ? 6.5 : 8) && g !== G.WATER && g !== G.ROAD) d = Math.max(d, 1.15);
      if (this.ob[i] === OB.BUILDING || this.deck[i] || (this.ford && this.ford[i])) d = 0;
      // Nor in or right against a hedge, wall, fence or tree trunk: a blade is two paces wide and
      // would stand through them.
      else if (d > 0) {
        for (let j = -1; j <= 1 && d > 0; j++) for (let k = -1; k <= 1; k++) {
          const xx = x + k, zz = z + j;
          if (xx < 0 || zz < 0 || xx >= W || zz >= H) continue;
          const o = this.ob[zz * W + xx];
          if (o === OB.HEDGE || o === OB.WALL || o === OB.FENCE || o === OB.TREE) { d = 0; break; }
        }
      }
      let k = Math.floor(d) + (R() < d - Math.floor(d) ? 1 : 0);
      while (k-- > 0) {
        const px = x + R(), pz = z + R();
        const type = g === G.WHEAT ? 1 : g === G.TALL ? 0 : this.riverD[i] < 8 ? 3 : 2;
        let ht = type === 1 ? 1.5 + R() * 0.3 : type === 0 ? 1.5 + R() * 0.5 : type === 3 ? 1.8 + R() * 0.7 : 0.6 + R() * 0.3;
        // In winter the corn is long cut: stubble standing a little out of the snow, the dead
        // grass bowed down by it.
        if (this.season.bare) ht *= type === 1 ? 0.4 : 0.7;
        chunks[((z / CH) | 0) * cw + ((x / CH) | 0)].push(px, this.height(px, pz), pz, ht, type, R());
      }
    }
    this.grassChunks = chunks;
    this.grassCW = cw;
    this.grassCH = CH;
  }
  buildRepulsion() {
    const { W, H } = this;
    const vx = new Float32Array(W * H), vz = new Float32Array(W * H);
    const R = 3;
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const o = this.ob[z * W + x];
      if (o !== OB.BUILDING && o !== OB.TREE) continue;
      for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
        const d = Math.hypot(dx, dz);
        if (d < 0.1 || d > R) continue;
        const w = (R + 0.5 - d) / d;
        vx[nz * W + nx] += dx * w; vz[nz * W + nx] += dz * w;
      }
    }
    for (let i = 0; i < W * H; i++) {
      const l = Math.hypot(vx[i], vz[i]);
      if (l > 0.01) { this.repX[i] = Math.round((vx[i] / l) * 100); this.repZ[i] = Math.round((vz[i] / l) * 100); }
    }
  }
  solid(x, z) {
    if (x < 0 || z < 0 || x >= this.W || z >= this.H) return true;
    const o = this.ob[(z | 0) * this.W + (x | 0)];
    return o === OB.BUILDING || o === OB.TREE || o === OB.PARAPET;
  }
  // Movement multiplier for a category of troop at a point.
  speedAt(x, z, cat) {
    const i = this.idx(x, z), g = this.g[i], o = this.ob[i];
    let s = 1;
    if (this.ford && this.ford[i]) s = cat === 'art' ? 0.55 : 0.72;
    else if (g === G.MUD) s = cat === 'cav' ? 0.45 : cat === 'art' ? 0.32 : 0.58;
    else if (g === G.WATER) s = cat === 'art' ? 0.2 : 0.42;
    else if (g === G.PLOUGH) s = cat === 'art' ? 0.68 : 0.85;
    else if (g === G.TALL) s = 0.88;
    else if (g === G.WHEAT) s = 0.86;
    else if (g === G.WOOD) s = cat === 'cav' ? 0.5 : cat === 'art' ? 0.35 : 0.72;
    else if (g === G.ROAD) s = this.cfg.rain ? 1.14 * 0.95 : 1.14;
    if (o === OB.HEDGE) s *= cat === 'cav' ? 0.22 : cat === 'art' ? 0.12 : 0.34;
    else if (o === OB.WALL) s *= cat === 'cav' ? 0.28 : cat === 'art' ? 0.1 : 0.4;
    else if (o === OB.FENCE) s *= cat === 'cav' ? 0.5 : cat === 'art' ? 0.2 : 0.62;
    else if (o === OB.ROCK) s *= cat === 'art' ? 0.5 : cat === 'cav' ? 0.75 : 0.88;
    else if (o === OB.BUSH) s *= cat === 'art' ? 0.75 : 0.92;
    else if (o === OB.GAP) s *= cat === 'art' ? 0.5 : cat === 'cav' ? 0.8 : 0.85;
    // A stockade is climbed or hacked through, a man at a time: no horse or gun crosses it.
    else if (o === OB.PALISADE) s *= cat === 'inf' ? 0.006 : 0.004;
    // Down into a ditch and up the far side.
    if (this.ditch && this.ditch[i]) s *= cat === 'inf' ? 0.6 : 0.25;
    return s;
  }
  coverAt(x, z) {
    const o = this.ob[this.idx(x, z)];
    return o === OB.HEDGE ? 0.62 : o === OB.WALL ? 0.4 : o === OB.FENCE ? 0.86 : o === OB.PALISADE ? 0.3 : o === OB.GAP ? 0.95 : 1;
  }
  nearestBuilding(x, z, r) {
    let best = null, bd = r * r;
    for (const b of this.buildings) {
      if (b.mill || b.noGarrison) continue;
      const d = dist2(b.x, b.z, x, z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  // Hand-placed field loader --------------------------------------------------
  resolveAsset(name) {
    const lookup = (k) => {
      if (typeof STATIC === 'undefined') return undefined;
      if (k === 'bridge_brook') return STATIC.bridge_brook !== undefined ? STATIC.bridge_brook : (STATIC.bridge && STATIC.bridge.brook);
      if (k === 'bridge.wood') return STATIC.bridge && STATIC.bridge.wood;
      if (k === 'bridge.stone') return STATIC.bridge && STATIC.bridge.stone;
      if (k === 'ford_markers' && STATIC.ford_markers === undefined && STATIC.ford_posts !== undefined) return STATIC.ford_posts;
      return STATIC[k];
    };
    const direct = lookup(name);
    if (direct !== undefined) return { name, entry: direct, substituted: false };
    const key = name === 'ford_markers' ? 'ford_posts' : name;
    const fb = FIELD_ASSET_FALLBACK[key];
    if (!fb) throw new Error(`Unknown field asset '${name}' (not in STATIC or FIELD_ASSET_FALLBACK)`);
    this.assetSubstitutions[name] = fb;
    return { name: fb, entry: lookup(fb), substituted: true };
  }
  assetMeshId(entry, variant = 0) {
    if (typeof entry === 'number') return entry;
    if (Array.isArray(entry)) return entry[((variant | 0) % entry.length + entry.length) % entry.length];
    if (entry && typeof entry.id === 'number') return entry.id;
    return 0;
  }
  rasterPoly(pts, fn) {
    let x0 = this.W, x1 = 0, z0 = this.H, z1 = 0;
    for (const [px, pz] of pts) {
      if (px < x0) x0 = px; if (px > x1) x1 = px;
      if (pz < z0) z0 = pz; if (pz > z1) z1 = pz;
    }
    const ix0 = Math.max(0, Math.floor(x0)), ix1 = Math.min(this.W - 1, Math.ceil(x1));
    const iz0 = Math.max(0, Math.floor(z0)), iz1 = Math.min(this.H - 1, Math.ceil(z1));
    for (let z = iz0; z <= iz1; z++) for (let x = ix0; x <= ix1; x++) {
      if (pointInPoly(x + 0.5, z + 0.5, pts)) fn(x, z, z * this.W + x);
    }
  }
  loadField(field) {
    this.field = field;
    this.assetSubstitutions = {};
    this._fieldGates = [];
    this._barrierCells = new Set();
    this._preLevelSlopes = [];
    this.sd = field.seed || this.cfg.seed;
    this.R = mulberry(this.sd);
    // Pre-stamp yards so heightfield micro-undulation & sunken-lane shaping can mask them cleanly.
    for (const y of field.yards || []) this.rasterPoly(y.pts, (x, z, i) => { this.yard[i] = 1; });
    this.buildFieldLines(field);
    this.buildFieldHeight(field);
    this.buildFieldParcels(field);
    this.buildFieldBuildings(field);
    this.levelFieldSites(field);
    this.buildFieldBarriers(field);
    this.buildFieldFlora(field);
    this.buildFieldProps(field);
    this.buildGrass();
    this.buildRepulsion();
    this.objectives = field.objectives.map((o) => ({ x: o.x, z: o.z, name: o.name, fixed: true, owner: -1, prog: 0, r: o.r || 18 }));
    const isDev = (typeof location === 'undefined') || /[?&]dev\b/.test(location.search);
    if (isDev) this.validateField(field);
  }
  buildFieldLines(field) {
    const { W, H } = this, n = W * H;
    this.roadW = new Float32Array(n).fill(2.5);
    this.sunkenD = new Float32Array(n).fill(99);
    this.nonSunkenRoadD = new Float32Array(n).fill(99);
    this.roadDefs = [];
    this.roads = [];
    this.roadSegs = [];
    const nodes = (field.roads && field.roads.nodes) || {};
    const segs = (field.roads && field.roads.segments) || [];
    for (const seg of segs) {
      const a = nodes[seg.from], b = nodes[seg.to];
      if (!a || !b) continue;
      const raw = [a, ...(seg.via || []), b];
      const line = smoothLine(raw, 1);
      const hw = seg.width || ROAD_DEFAULT_HW[seg.kind] || 2.2;
      const verge = seg.verge !== undefined ? seg.verge : 1.8;
      const sunken = !!(seg.sunken || seg.kind === 'sunken');
      this.roadDefs.push(seg);
      this.roads.push(line);
      this.roadSegs.push({ seg, line, hw, verge, sunken });
      const rad = Math.max(9, hw + verge + 5);
      for (const [px, pz] of line) {
        const x0 = Math.max(0, Math.floor(px - rad)), x1 = Math.min(W - 1, Math.ceil(px + rad));
        const z0 = Math.max(0, Math.floor(pz - rad)), z1 = Math.min(H - 1, Math.ceil(pz + rad));
        for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
          const d = Math.hypot(x + 0.5 - px, z + 0.5 - pz);
          const i = z * W + x;
          if (d < this.roadD[i]) { this.roadD[i] = d; this.roadW[i] = hw; }
          if (sunken) { if (d < this.sunkenD[i]) this.sunkenD[i] = d; }
          else if (d < this.nonSunkenRoadD[i]) this.nonSunkenRoadD[i] = d;
        }
      }
    }
    this.waterways = [];
    if ((field.waterways || []).length) this.waterEdgeD = new Float32Array(n).fill(99);
    for (const ww of field.waterways || []) {
      const line = smoothLine(ww.pts, 1);
      const dist = new Float32Array(n).fill(99);
      const rad = Math.max(38, (ww.meadowWidth || 32) + 8);
      this.stampLine(line, dist, rad);
      for (let i = 0; i < n; i++) {
        if (dist[i] < this.riverD[i]) this.riverD[i] = dist[i];
        const ed = dist[i] - ww.width;
        if (ed < this.waterEdgeD[i]) this.waterEdgeD[i] = ed;
      }
      this.waterways.push({ ww, line, dist });
    }
    // Explicit bridges
    for (const br of field.bridges || []) {
      const kind = br.kind || 'stone';
      const bk = (typeof BRIDGES !== 'undefined' && BRIDGES[kind]) || (typeof BRIDGES !== 'undefined' && BRIDGES.wood);
      if (!bk) continue;
      const half = bk.len / 2;
      let ux = Math.cos(br.yaw || 0), uz = -Math.sin(br.yaw || 0);
      const rs = br.road ? this.roadSegs.find((s) => s.seg.id === br.road) : null;
      if (br.yaw === undefined) {
        let bestSeg = rs, bestI = 0, bestD = 1e9;
        for (const cand of rs ? [rs] : this.roadSegs) {
          cand.line.forEach((p, idx) => { const d = dist2(p[0], p[1], br.x, br.z); if (d < bestD) { bestD = d; bestI = idx; bestSeg = cand; } });
        }
        if (bestSeg && bestSeg.line.length >= 2 && bestD < 36) {
          const p0 = bestSeg.line[Math.max(0, bestI - 4)], p1 = bestSeg.line[Math.min(bestSeg.line.length - 1, bestI + 4)];
          const l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
          ux = (p1[0] - p0[0]) / l; uz = (p1[1] - p0[1]) / l;
        }
      }
      const a = [br.x - ux * half, br.z - uz * half], b = [br.x + ux * half, br.z + uz * half];
      const yaw = Math.atan2(ux, uz) - Math.PI / 2;
      const E = br.E !== undefined ? br.E : (bk.base < 2.5 ? WATER_LEVEL + 1.0 : WATER_LEVEL + 1.5);
      const entry = { kind, k: bk, x: br.x, z: br.z, ux, uz, half, a, b, len: bk.len, yaw, E, waterway: br.waterway, road: br.road };
      this.bridges.push(entry);
      const brHw = rs ? rs.hw : Math.min(bk.walk - 0.4, 2.8);
      for (let z = Math.max(0, Math.floor(br.z - half - 6)); z <= Math.min(H - 1, Math.ceil(br.z + half + 6)); z++) {
        for (let x = Math.max(0, Math.floor(br.x - half - 6)); x <= Math.min(W - 1, Math.ceil(br.x + half + 6)); x++) {
          const dx = x + 0.5 - br.x, dz = z + 0.5 - br.z;
          const s = dx * ux + dz * uz, l = Math.abs(dz * ux - dx * uz);
          if (Math.abs(s) <= half + 1.5 && l <= bk.hw + 1.5) this.deck[z * W + x] = 1;
          if (Math.abs(s) <= half + 1.0 && l < this.roadD[z * W + x]) {
            this.roadD[z * W + x] = l;
            this.roadW[z * W + x] = brHw;
          }
        }
      }
    }
    // Explicit fords (aligned to the waterway so they span bank-to-bank for any stream width)
    this._fords = [];
    if ((field.fords || []).length) {
      this.ford = new Uint8Array(n);
      for (const f of field.fords) {
        const ww = this.waterways.find((w) => w.ww.id === f.waterway);
        let tx = 1, tz = 0;
        if (ww && ww.line.length >= 2) {
          let bi = 0, bd = 1e9;
          ww.line.forEach((p, idx) => { const d = dist2(p[0], p[1], f.x, f.z); if (d < bd) { bd = d; bi = idx; } });
          const p0 = ww.line[Math.max(0, bi - 3)], p1 = ww.line[Math.min(ww.line.length - 1, bi + 3)];
          const l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
          tx = (p1[0] - p0[0]) / l; tz = (p1[1] - p0[1]) / l;
        }
        const nx = -tz, nz = tx;
        const halfW = (f.width || 6.5) * 0.5;
        const span = (ww ? ww.ww.width : 5) + 2.2;
        const yaw = f.yaw !== undefined ? f.yaw : Math.atan2(-tz, tx);
        this._fords.push({ f, ww, waterway: f.waterway, x: f.x, z: f.z, tx, tz, nx, nz, halfW, span, yaw });
        const rad = Math.ceil(Math.hypot(halfW, span) + 2);
        for (let z = Math.max(0, Math.floor(f.z - rad)); z <= Math.min(H - 1, Math.ceil(f.z + rad)); z++) {
          for (let x = Math.max(0, Math.floor(f.x - rad)); x <= Math.min(W - 1, Math.ceil(f.x + rad)); x++) {
            const dx = x + 0.5 - f.x, dz = z + 0.5 - f.z;
            const along = Math.abs(dx * tx + dz * tz), across = Math.abs(dx * nx + dz * nz);
            const i = z * W + x;
            if (along <= halfW && across <= span && (!ww || ww.dist[i] <= ww.ww.width + 2.2)) this.ford[i] = 1;
          }
        }
      }
    }
  }
  buildFieldHeight(field) {
    const { W, H, hw, sd } = this;
    const T = field.terrain;
    const knolls = T.knolls || [];
    const micro = T.micro || 0;
    const fords = field.fords || [];
    this.hMin = 1e9; this.hMax = -1e9;
    for (let z = 0; z <= H; z++) for (let x = 0; x <= W; x++) {
      let h = bicubicHeight(T.grid, T.step || 16, x, z);
      for (const k of knolls) {
        const dx = x - k.x, dz = z - k.z, c = Math.cos(k.yaw || 0), s = Math.sin(k.yaw || 0);
        const lx = dx * c - dz * s, lz = dx * s + dz * c;
        const q = (lx / k.rx) * (lx / k.rx) + (lz / k.rz) * (lz / k.rz);
        if (q < 9) h += k.h * Math.exp(-q);
      }
      const ci = Math.min(z, H - 1) * W + Math.min(x, W - 1);
      const rd = this.roadD[ci], rw = this.roadW[ci], inY = this.yard[ci];
      const wEdge = this.waterEdgeD ? this.waterEdgeD[ci] : 99;
      if (micro > 0 && !inY) {
        const rMask = smooth(rw, rw + 3.5, rd);
        const wMask = this.waterways.length ? smooth(1, 7, wEdge) : 1;
        h += (fbm(x * 0.045, z * 0.045, 3, sd + 19) - 0.5) * 2 * micro * rMask * wMask;
      }
      // Sunken lane trough (-0.65) and subtle flanking banks (+0.35), faded at junctions & yards.
      const skd = this.sunkenD[ci];
      if (skd < 8 && !inY) {
        const jMask = smooth(4.5, 9.0, this.nonSunkenRoadD[ci]);
        h -= 0.65 * smooth(3.5, 1.7, skd) * jMask;
        h += 0.35 * smooth(2.6, 4.3, skd) * smooth(7.4, 5.2, skd) * jMask;
      } else if (rd < rw + 3 && !inY) {
        h -= 0.08 * smooth(rw + 3, rw, rd);
      }
      // Waterways, fords and bridges
      for (const { ww, dist } of this.waterways) {
        const wd = dist[ci], bw = ww.bankWidth || 14, w = ww.width;
        if (wd < bw + w + 6) {
          const bank = smooth(bw + w + 4, w + 1.5, wd);
          h = lerp(h, 0.5, bank * 0.92);
          let fordCut = 1, onFord = false;
          for (const f of this._fords || []) {
            if (f.waterway !== ww.id) continue;
            const dx = x - f.x, dz = z - f.z;
            const along = Math.abs(dx * f.tx + dz * f.tz), across = Math.abs(dx * f.nx + dz * f.nz);
            if (across <= w + 5) {
              fordCut = Math.min(fordCut, smooth(f.halfW - 0.5, f.halfW + 4.5, along));
              if (along <= f.halfW + 0.8 && wd <= w + 2.2) onFord = true;
            }
          }
          const ch = smooth(w + 1.5, Math.max(0.2, w - 1.8), wd);
          const deepH = h - ch * (ww.depth || 2.5);
          if (fordCut < 1) {
            const fordH = lerp(h, WATER_LEVEL + 0.06, ch);
            h = lerp(fordH, deepH, fordCut);
          } else {
            h = deepH;
          }
          if (onFord) h = Math.max(h, WATER_LEVEL + 0.06);
        }
      }
      for (const brb of this.bridges) {
        const dx = x - brb.x, dz = z - brb.z;
        const as = Math.abs(dx * brb.ux + dz * brb.uz), al = Math.abs(dz * brb.ux - dx * brb.uz);
        const half = brb.half, E = brb.E, bw = brb.k.hw;
        if (as > half + 26 || al > bw + 26) continue;
        const bedLo = half >= 10 ? 6.6 : half * 0.54;
        const bedHi = half >= 10 ? 8.2 : half * 0.68;
        const abIn = half >= 10 ? 7.0 : half * 0.56;
        const abOut = half >= 10 ? 9.4 : half * 0.78;
        if (h < WATER_LEVEL) h = lerp(h, Math.max(h, WATER_LEVEL - 1), smooth(bedHi, bedLo, as) * smooth(13, 6, al));
        h = lerp(h, E - 0.06, smooth(abIn, abOut, as) * smooth(half + 6, half - 1, as) * smooth(bw + 7, bw + 1, al));
        if (as < half - 0.4 && al < bw + 1.1) h = Math.min(h, E - 0.35);
      }
      // Enforce drainage floor (>= 0.4) away from waterways so no stray ponds appear.
      if (h < 0.4) {
        const fh = 0.4 + (h - 0.4) * 0.12;
        if (!this.waterways.length) h = fh;
        else h = lerp(h, fh, smooth(3, 8, wEdge));
      }
      this.h[z * hw + x] = h;
      if (h < this.hMin) this.hMin = h;
      if (h > this.hMax) this.hMax = h;
    }
  }
  buildFieldParcels(field) {
    const { W, H } = this, n = W * H;
    this.parcelId = new Uint16Array(n);
    this.parcelAng = new Float32Array(n);
    const defG = GROUND_BY_NAME[field.defaultGround || 'grass'] ?? G.GRASS;
    this.g.fill(defG);
    this.parcelObjs = [{ id: 0, ang: 0 }];
    (field.fields || []).forEach((f, idx) => {
      const pid = idx + 1, ang = f.furrow || 0, use = GROUND_BY_NAME[f.use] ?? G.GRASS;
      this.parcelObjs.push({ id: pid, ang });
      this.rasterPoly(f.pts, (x, z, i) => {
        this.g[i] = use;
        this.parcelId[i] = pid;
        this.parcelAng[i] = ang;
      });
    });
    // Grassy road verges
    for (let i = 0; i < n; i++) {
      if (this.roadD[i] < this.roadW[i] + 1.8 && this.g[i] !== G.MUD) this.g[i] = G.GRASS;
    }
    // Yards
    for (let i = 0; i < n; i++) if (this.yard[i]) this.g[i] = G.YARD;
    // Orchards (G.MEADOW under trees)
    for (const orch of field.orchards || []) {
      this.rasterPoly(orch.pts, (x, z, i) => {
        if (!this.yard[i] && this.roadD[i] >= this.roadW[i]) this.g[i] = G.MEADOW;
      });
    }
    // Woods (respecting roads, yards, water)
    for (const w of field.woods || []) {
      this.rasterPoly(w.pts, (x, z, i) => {
        if (!this.yard[i] && this.roadD[i] >= this.roadW[i] + 1.4) this.g[i] = G.WOOD;
      });
    }
    // Roads, water & bridge decks
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const i = z * W + x;
      if (this.roadD[i] < this.roadW[i]) this.g[i] = G.ROAD;
      if (this.ground(x + 0.5, z + 0.5) < WATER_LEVEL && !(this.ford && this.ford[i])) this.g[i] = G.WATER;
      if (this.deck[i] && this.deckY(x + 0.5, z + 0.5) > -1e8) this.g[i] = G.ROAD;
    }
    // Bridge meshes and parapets
    for (const b of this.bridges) {
      const meshKey = b.kind === 'brook' ? 'bridge_brook' : 'bridge.' + b.kind;
      const res = this.resolveAsset(meshKey);
      this.objs.push({ mesh: this.assetMeshId(res.entry), x: b.x, y: b.E - b.k.base, z: b.z, yaw: b.yaw, r: 16, fixedY: true });
      const R = b.half + 6;
      for (let z = Math.max(0, Math.floor(b.z - R)); z <= Math.min(H - 1, Math.ceil(b.z + R)); z++) {
        for (let x = Math.max(0, Math.floor(b.x - R)); x <= Math.min(W - 1, Math.ceil(b.x + R)); x++) {
          const dx = x + 0.5 - b.x, dz = z + 0.5 - b.z, l = Math.abs(dz * b.ux - dx * b.uz);
          if (Math.abs(dx * b.ux + dz * b.uz) <= b.half + 0.4 && l > b.k.walk - 0.45 && l <= b.k.walk + 1) this.ob[z * W + x] = OB.PARAPET;
        }
      }
    }
  }
  buildingCornerSpan(b) {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    let lo = 1e9, hi = -1e9;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const y = this.ground(b.x + sx * b.hw * c + sz * b.hd * s, b.z - sx * b.hw * s + sz * b.hd * c);
      if (y < lo) lo = y; if (y > hi) hi = y;
    }
    return hi - lo;
  }
  buildFieldBuildings(field) {
    for (const bd of field.buildings || []) {
      const res = this.resolveAsset(bd.type);
      const m = res.entry;
      const yaw = bd.yaw || 0;
      const b = {
        name: res.name, requestedType: bd.type, id: bd.id, place: bd.place || '',
        x: bd.x, z: bd.z, yaw, hw: m.hw, hd: m.hd, garrison: null, dmg: 0, stage: 0,
      };
      if (bd.type === 'millbase' || bd.type === 'dovecote' || bd.type === 'temple_pylon' || bd.type === 'temple_colonnade' || bd.type === 'temple_colonnade2' || bd.type === 'sphinx' || bd.type === 'pigeon_tower' || bd.noGarrison) {
        b.mill = true;
        if (bd.type !== 'millbase') b.noGarrison = true;
      }
      this._preLevelSlopes.push({ b, span: this.buildingCornerSpan(b) });
      this.buildings.push(b);
      if (bd.type === 'church' || res.name === 'church') {
        const cx = b.x - 1.5 * Math.cos(yaw), cz = b.z + 1.5 * Math.sin(yaw);
        this.markRect(cx, cz, yaw, m.hw + 0.2, m.hd + 0.2, this.ob, OB.BUILDING);
      } else {
        this.markRect(b.x, b.z, yaw, m.hw + 0.2, m.hd + 0.2, this.ob, OB.BUILDING);
      }
      b.obj = { mesh: m.id, x: b.x, y: this.height(b.x, b.z) - 0.3, z: b.z, yaw, r: Math.max(14, Math.ceil(Math.hypot(m.hw, m.hd)) + 4) };
      this.objs.push(b.obj);
      if (bd.type === 'millbase') this.windmills.push({ x: b.x, y: b.obj.y, z: b.z, yaw });
      if (bd.type === 'watermill') this.watermills.push({ x: b.x, y: b.obj.y, z: b.z, yaw });
    }
  }
  levelFieldSites(field) {
    const { W, H, hw } = this;
    const hasWater = this.waterways.length > 0;
    const rivMask = (x, z) => (hasWater ? smooth(1, 7, this.waterEdgeD[Math.min(z, H - 1) * W + Math.min(x, W - 1)]) : 1);
    // 1. Yard polygon terraces
    const terraced = (field.yards || []).filter((y) => y.terrace);
    if (terraced.length) {
      const h0 = new Float32Array(this.h);
      const sumW = new Float32Array(h0.length), sumY = new Float32Array(h0.length), maxW = new Float32Array(h0.length);
      for (const y of terraced) {
        const apron = y.apron || 8, strength = 0.65;
        let sx = 0, sz = 0, cnt = 0, sum = 0;
        let x0 = W, x1 = 0, z0 = H, z1 = 0;
        for (const [px, pz] of y.pts) { if (px < x0) x0 = px; if (px > x1) x1 = px; if (pz < z0) z0 = pz; if (pz > z1) z1 = pz; }
        for (let vz = Math.max(0, Math.floor(z0)); vz <= Math.min(H, Math.ceil(z1)); vz += 2) {
          for (let vx = Math.max(0, Math.floor(x0)); vx <= Math.min(W, Math.ceil(x1)); vx += 2) {
            if (pointInPoly(vx, vz, y.pts)) { sum += this.ground(vx, vz); cnt++; }
          }
        }
        const ty = cnt ? sum / cnt : this.ground((x0 + x1) / 2, (z0 + z1) / 2);
        const bx0 = Math.max(0, Math.floor(x0 - apron - 2)), bx1 = Math.min(W, Math.ceil(x1 + apron + 2));
        const bz0 = Math.max(0, Math.floor(z0 - apron - 2)), bz1 = Math.min(H, Math.ceil(z1 + apron + 2));
        for (let z = bz0; z <= bz1; z++) for (let x = bx0; x <= bx1; x++) {
          const d = pointInPoly(x, z, y.pts) ? 0 : polyEdgeDist(x, z, y.pts);
          if (d >= apron) continue;
          const w = smooth(apron, 0, d) * strength * rivMask(x, z);
          if (w <= 0) continue;
          const o = z * hw + x, ww = w * w + 1e-6;
          sumW[o] += ww; sumY[o] += ww * ty;
          if (w > maxW[o]) maxW[o] = w;
        }
        void sx; void sz;
      }
      for (let o = 0; o < h0.length; o++) if (maxW[o] > 0) this.h[o] = lerp(h0[o], sumY[o] / sumW[o], maxW[o]);
    }
    // 2. Flat building pads
    if (this.buildings.length) {
      const pad = 1.4, apron = 7.5, reach = pad + apron, strength = 0.96;
      const rectDist = (vx, vz, r) => {
        const c = Math.cos(r.yaw || 0), s = Math.sin(r.yaw || 0), dx = vx - r.x, dz = vz - r.z;
        const lx = dx * c - dz * s, lz = dx * s + dz * c;
        return Math.hypot(Math.max(0, Math.abs(lx) - r.hw), Math.max(0, Math.abs(lz) - r.hd));
      };
      const meanRect = (r) => {
        const c = Math.cos(r.yaw || 0), s = Math.sin(r.yaw || 0);
        let sum = 0;
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
          const a = lerp(-r.hw, r.hw, i / 2), b = lerp(-r.hd, r.hd, j / 2);
          sum += this.ground(r.x + a * c + b * s, r.z - a * s + b * c);
        }
        return sum / 9;
      };
      const pads = this.buildings.map((b) => ({
        x: b.x, z: b.z, yaw: b.yaw, hw: b.hw, hd: b.hd, mill: b.requestedType === 'watermill',
        y: meanRect(b), rad: Math.ceil(Math.hypot(b.hw, b.hd) + reach + 2),
      }));
      const h0 = new Float32Array(this.h);
      const sumW = new Float32Array(h0.length), sumY = new Float32Array(h0.length), maxW = new Float32Array(h0.length);
      for (const p of pads) {
        const x0 = Math.max(0, Math.floor(p.x - p.rad)), x1 = Math.min(W, Math.ceil(p.x + p.rad));
        const z0 = Math.max(0, Math.floor(p.z - p.rad)), z1 = Math.min(H, Math.ceil(p.z + p.rad));
        for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
          const d = rectDist(x, z, p);
          if (d >= reach) continue;
          const wm = p.mill && hasWater ? smooth(-0.6, 0.1, this.waterEdgeD[Math.min(z, H - 1) * W + Math.min(x, W - 1)]) : rivMask(x, z);
          const w = smooth(reach, pad, d) * strength * wm;
          if (w <= 0) continue;
          const o = z * hw + x, ww = w * w + 1e-6;
          sumW[o] += ww; sumY[o] += ww * p.y;
          if (w > maxW[o]) maxW[o] = w;
        }
      }
      for (let o = 0; o < h0.length; o++) if (maxW[o] > 0) this.h[o] = lerp(h0[o], sumY[o] / sumW[o], maxW[o]);
    }
    this.hMin = 1e9; this.hMax = -1e9;
    for (let o = 0; o < this.h.length; o++) {
      const v = this.h[o];
      if (v < this.hMin) this.hMin = v;
      if (v > this.hMax) this.hMax = v;
    }
    const bObjs = new Set(this.buildings.map((b) => b.obj));
    for (const o of this.objs) if (!o.fixedY) o.y = this.height(o.x, o.z) - (bObjs.has(o) ? 0.3 : o.low ? 0.06 : 0);
    for (const w of this.windmills) w.y = this.height(w.x, w.z) - 0.3;
    for (const w of this.watermills) w.y = this.height(w.x, w.z) - 0.3;
  }
  buildFieldBarriers(field) {
    for (const bar of field.barriers || []) {
      const obKind = bar.kind === 'wall' ? OB.WALL : bar.kind === 'fence' ? OB.FENCE : OB.HEDGE;
      let meshList = null;
      if (bar.kind === 'hedge_bank') {
        const res = this.resolveAsset('hedge_bank');
        meshList = Array.isArray(res.entry) ? res.entry : [this.assetMeshId(res.entry)];
      }
      const gates = bar.gates || [];
      const skip = (t, x, z) => {
        for (const g of gates) {
          if (Math.hypot(x - g.x, z - g.z) < (g.width || 6.0) * 0.5) return true;
        }
        return false;
      };
      for (let k = 0; k + 1 < bar.pts.length; k++) {
        const a = bar.pts[k], b = bar.pts[k + 1];
        const prevLen = this.objs.length;
        this.wallLine(a, b, obKind, skip, meshList);
        // Record every cell touched by newly placed segments for overlap validation.
        for (let oi = prevLen; oi < this.objs.length; oi++) {
          const seg = this.objs[oi];
          // A Breton hedge-bank is a hedge in every rule; only its model, whole and trampled, differs.
          if (bar.kind === 'hedge_bank') seg.bank = true;
          if (seg.cells) for (const c of seg.cells) this._barrierCells.add(c);
          this._barrierCells.add(this.idx(seg.x, seg.z));
        }
      }
      for (const g of gates) {
        const half = (g.width || 6.0) * 0.5;
        this._fieldGates.push({ x: g.x, z: g.z, half });
        const style = g.style || 'posts';
        if (style === 'open') continue;
        // Find polyline tangent at gate center
        let tx = 1, tz = 0, bd = 1e9;
        for (let k = 0; k + 1 < bar.pts.length; k++) {
          const a = bar.pts[k], b = bar.pts[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
          const u = l2 > 0 ? clamp(((g.x - a[0]) * dx + (g.z - a[1]) * dz) / l2, 0, 1) : 0;
          const d = Math.hypot(g.x - a[0] - dx * u, g.z - a[1] - dz * u);
          if (d < bd) { bd = d; const l = Math.sqrt(l2) || 1; tx = dx / l; tz = dz / l; }
        }
        const pL = [g.x - tx * half, g.z - tz * half], pR = [g.x + tx * half, g.z + tz * half];
        if (style === 'lane_gate') {
          const res = this.resolveAsset('lane_gate');
          if (!res.substituted) {
            const yaw = Math.atan2(tx, tz) - Math.PI / 2;
            this.objs.push({ mesh: this.assetMeshId(res.entry), x: g.x, y: this.height(g.x, g.z), z: g.z, yaw, r: 5 });
            this.gatePosts.push([g.x - tx * 2.2, g.z - tz * 2.2], [g.x + tx * 2.2, g.z + tz * 2.2]);
            continue;
          }
        }
        for (const p of [pL, pR]) {
          if (p[0] < 1 || p[1] < 1 || p[0] > this.W - 1 || p[1] > this.H - 1) continue;
          this.objs.push({ mesh: STATIC.gatepost.id, x: p[0], y: this.height(p[0], p[1]), z: p[1], yaw: 0, r: 3 });
          this.gatePosts.push([p[0], p[1]]);
        }
      }
    }
  }
  inAnyBuilding(x, z, pad = 0) {
    for (const b of this.buildings) {
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) <= b.hw + pad && Math.abs(lz) <= b.hd + pad) return true;
    }
    return false;
  }
  nearFieldGate(x, z, pad = 3.5) {
    for (const g of this._fieldGates) if (Math.hypot(x - g.x, z - g.z) < g.half + pad) return true;
    return false;
  }
  buildFieldFlora(field) {
    const { W, H } = this;
    const R = mulberry(this.sd + 73);
    // 1. Aligned orchards
    for (const orch of field.orchards || []) {
      const sx = orch.sx || 5.5, sz = orch.sz || 5.5, yaw = orch.yaw || 0;
      const ox = orch.origin[0], oz = orch.origin[1], c = Math.cos(yaw), s = Math.sin(yaw);
      let x0 = W, x1 = 0, z0 = H, z1 = 0;
      for (const [px, pz] of orch.pts) { if (px < x0) x0 = px; if (px > x1) x1 = px; if (pz < z0) z0 = pz; if (pz > z1) z1 = pz; }
      const span = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / Math.min(sx, sz)) + 2;
      for (let j = -span; j <= span; j++) for (let i = -span; i <= span; i++) {
        const lx = i * sx + (R() - 0.5) * 0.4, lz = j * sz + (R() - 0.5) * 0.4;
        const px = ox + lx * c + lz * s, pz = oz - lx * s + lz * c;
        if (px < 3 || pz < 3 || px > W - 3 || pz > H - 3) continue;
        if (!pointInPoly(px, pz, orch.pts)) continue;
        const ci = this.idx(px, pz);
        if (this.ob[ci] || this.yard[ci] || this.g[ci] === G.WATER || (this.ford && this.ford[ci]) || this.roadD[ci] < this.roadW[ci] + 1.4) continue;
        if (this.inAnyBuilding(px, pz, 2.0) || this.nearBuilt(px, pz, 1) || this.nearFieldGate(px, pz, 3.5)) continue;
        this.prop(STATIC.apple[(R() * STATIC.apple.length) | 0], px, pz, R() * TAU, true);
      }
    }
    // 2. Woods polygons
    for (const w of field.woods || []) {
      const step = w.spacing || 4.6, oakP = w.oak !== undefined ? w.oak : 0.65, bushP = w.bushes !== undefined ? w.bushes : 0.28;
      let x0 = W, x1 = 0, z0 = H, z1 = 0;
      for (const [px, pz] of w.pts) { if (px < x0) x0 = px; if (px > x1) x1 = px; if (pz < z0) z0 = pz; if (pz > z1) z1 = pz; }
      for (let z = Math.max(3, z0 + 1); z < Math.min(H - 3, z1); z += step) {
        for (let x = Math.max(3, x0 + 1); x < Math.min(W - 3, x1); x += step) {
          const px = x + (R() - 0.5) * step * 0.68, pz = z + (R() - 0.5) * step * 0.68;
          if (px < 3 || pz < 3 || px > W - 3 || pz > H - 3) continue;
          if (!pointInPoly(px, pz, w.pts)) continue;
          const ci = this.idx(px, pz);
          if (this.g[ci] !== G.WOOD || this.ob[ci] || this.yard[ci] || (this.ford && this.ford[ci]) || this.roadD[ci] < this.roadW[ci] + 2.5) continue;
          if (this.inAnyBuilding(px, pz, 2.5) || this.nearBuilt(px, pz, 2) || this.nearFieldGate(px, pz, 3.5)) continue;
          const list = R() < oakP ? STATIC.oak : STATIC.beech;
          const o = this.prop(list[(R() * list.length) | 0], px, pz, R() * TAU, true);
          if (o) o.r = 9;
          if (R() < bushP) {
            const bx = px + (R() - 0.5) * 3, bz = pz + (R() - 0.5) * 3, bc = this.idx(bx, bz);
            if (bx > 2 && bz > 2 && bx < W - 2 && bz < H - 2 && !this.ob[bc] && !this.yard[bc] && this.roadD[bc] >= this.roadW[bc] + 2 && !this.inAnyBuilding(bx, bz, 1.5)) {
              this.prop(STATIC.bush[(R() * STATIC.bush.length) | 0], bx, bz, R() * TAU, false, OB.BUSH);
            }
          }
        }
      }
    }
    // 3. Roadside avenues (seg.edges)
    for (const { seg, line } of this.roadSegs) {
      if (!seg.edges) continue;
      for (const [side, sg] of [['left', -1], ['right', 1]]) {
        const ed = seg.edges[side];
        if (!ed) continue;
        const res = this.resolveAsset(ed.kind || 'poplar');
        const spacing = ed.spacing || 18, off = ed.offset || 5.2;
        const pts = resample(line, spacing);
        for (let k = 1; k < pts.length - 1; k++) {
          const p = pts[k], q = pts[k + 1], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1;
          const px = p[0] + (-dz / l) * sg * off, pz = p[1] + (dx / l) * sg * off;
          if (px < 4 || pz < 4 || px > W - 4 || pz > H - 4) continue;
          const ci = this.idx(px, pz);
          if (this.yard[ci] || this.ob[ci] || this.g[ci] === G.WATER || this.g[ci] === G.WOOD || (this.ford && this.ford[ci])) continue;
          if (this.roadD[ci] < this.roadW[ci] + 1.0 || this.inAnyBuilding(px, pz, 2.5) || this.nearBuilt(px, pz, 1) || this.nearFieldGate(px, pz, 4.0)) continue;
          const o = this.prop(this.assetMeshId(res.entry, k), px, pz, R() * TAU, true);
          if (o) o.r = 10;
        }
      }
    }
    // 4. Explicit landmark trees
    for (const t of field.trees || []) {
      const res = this.resolveAsset(t.kind || 'oak');
      const o = this.prop(this.assetMeshId(res.entry, t.variant || 0), t.x, t.z, t.yaw !== undefined ? t.yaw : R() * TAU, true);
      if (o) o.r = 9;
    }
  }
  buildFieldProps(field) {
    const { W, H } = this;
    // 1. Explicit site & roadside props
    for (const p of field.props || []) {
      if (p.kind === 'stook' && this.season.bare) continue;
      const res = this.resolveAsset(p.kind);
      const meshId = this.assetMeshId(res.entry, p.variant || 0);
      const low = p.low !== undefined ? p.low : (p.kind === 'rock' || p.kind === 'calvary' ? OB.ROCK : (p.kind === 'bush' || p.kind === 'stook' ? OB.BUSH : 0));
      this.prop(meshId, p.x, p.z, p.yaw || 0, !!p.solid, p.solid ? 0 : low);
    }
    // Ford marker posts (ford_posts model holds a pair flanking the ford on each bank)
    for (const fd of this._fords || []) {
      const f = fd.f;
      if (!f.markers) continue;
      const res = this.resolveAsset('ford_posts');
      const id = this.assetMeshId(res.entry);
      const bankOff = Math.max(1.8, (fd.ww ? fd.ww.ww.width : 4) - 0.6);
      if (!res.substituted) {
        for (const sg of [-1, 1]) {
          this.prop(id, f.x + fd.nx * bankOff * sg, f.z + fd.nz * bankOff * sg, fd.yaw, false);
        }
      } else {
        const r = fd.halfW * 0.9;
        for (const sg of [-1, 1]) {
          this.prop(id, f.x + fd.tx * r * sg, f.z + fd.tz * r * sg, fd.yaw, false);
        }
      }
    }
    // 2. Deterministic per-parcel stooks, rocks & bushes (micro-cover, B26)
    (field.fields || []).forEach((f, idx) => {
      const nStook = this.season.bare ? 0 : (f.stooks || 0);
      const nRock = f.rocks || 0, nBush = f.bushes || 0;
      if (!nStook && !nRock && !nBush) return;
      let x0 = W, x1 = 0, z0 = H, z1 = 0;
      for (const [px, pz] of f.pts) { if (px < x0) x0 = px; if (px > x1) x1 = px; if (pz < z0) z0 = pz; if (pz > z1) z1 = pz; }
      const R = mulberry(this.sd + (idx + 1) * 97);
      const scatter = (count, kind) => {
        let placed = 0;
        for (let tries = 0; tries < count * 18 && placed < count; tries++) {
          const px = clamp(lerp(x0 + 2, x1 - 2, R()), 4, W - 4);
          const pz = clamp(lerp(z0 + 2, z1 - 2, R()), 4, H - 4);
          if (!pointInPoly(px, pz, f.pts)) continue;
          const ci = this.idx(px, pz);
          if (this.ob[ci] || this.yard[ci] || this.g[ci] === G.WATER || this.g[ci] === G.ROAD || this.g[ci] === G.WOOD || (this.ford && this.ford[ci])) continue;
          if (this.roadD[ci] < this.roadW[ci] + 1.8 || this.inAnyBuilding(px, pz, 2.0)) continue;
          if (kind === 'stook') this.prop(STATIC.stook, px, pz, R() * TAU, false, OB.BUSH);
          else if (kind === 'rock') this.prop(STATIC.rock[(R() * STATIC.rock.length) | 0], px, pz, R() * TAU, false, OB.ROCK);
          else this.prop(STATIC.bush[(R() * STATIC.bush.length) | 0], px, pz, R() * TAU, false, OB.BUSH);
          placed++;
        }
      };
      scatter(nStook, 'stook');
      scatter(nRock, 'rock');
      scatter(nBush, 'bush');
    });
  }
  validateField(field) {
    const { W, H } = this, errors = [];
    // 1. Road network connectivity
    const nodes = (field.roads && field.roads.nodes) || {};
    const segs = (field.roads && field.roads.segments) || [];
    const adj = new Map();
    for (const id of Object.keys(nodes)) adj.set(id, []);
    for (const seg of segs) {
      if (!nodes[seg.from]) errors.push(`Road segment '${seg.id}' references missing from-node '${seg.from}'`);
      if (!nodes[seg.to]) errors.push(`Road segment '${seg.id}' references missing to-node '${seg.to}'`);
      if (nodes[seg.from] && nodes[seg.to]) { adj.get(seg.from).push(seg.to); adj.get(seg.to).push(seg.from); }
    }
    const portals = Object.entries(nodes).filter(([, p]) => p[0] <= 0 || p[0] >= W || p[1] <= 0 || p[1] >= H).map(([id]) => id);
    if (!portals.length) errors.push('Road network has no map-edge portal nodes');
    const seenNode = new Set(portals), nq = portals.slice();
    while (nq.length) {
      const cur = nq.pop();
      for (const nxt of adj.get(cur) || []) if (!seenNode.has(nxt)) { seenNode.add(nxt); nq.push(nxt); }
    }
    for (const id of Object.keys(nodes)) if (!seenNode.has(id)) errors.push(`Road node '${id}' is disconnected from map-edge portals`);

    // Helper for reachability (uses Router when loaded, else 4-pace coarse BFS fallback).
    const router = typeof Router !== 'undefined' ? new Router(this) : null;
    const canRoute = (cat, x0, z0, x1, z1) => {
      if (router) return !!router.route(cat, x0, z0, x1, z1);
      const C = 4, cw = Math.ceil(W / C), ch = Math.ceil(H / C);
      const blocked = (cx, cz) => {
        let sol = 0, cnt = 0;
        for (let zz = cz * C; zz < Math.min(H, (cz + 1) * C); zz++) for (let xx = cx * C; xx < Math.min(W, (cx + 1) * C); xx++) {
          cnt++; const o = this.ob[zz * W + xx];
          if (o === OB.BUILDING || o === OB.TREE || this.g[zz * W + xx] === G.WATER) sol++;
        }
        return sol > cnt * 0.3;
      };
      const sc = clamp((z0 / C) | 0, 0, ch - 1) * cw + clamp((x0 / C) | 0, 0, cw - 1);
      const tc = clamp((z1 / C) | 0, 0, ch - 1) * cw + clamp((x1 / C) | 0, 0, cw - 1);
      const vis = new Uint8Array(cw * ch), q = [sc]; vis[sc] = 1;
      while (q.length) {
        const k = q.pop(); if (k === tc) return true;
        const cx = k % cw, cz = (k / cw) | 0;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, nz = cz + dz;
          if (nx < 0 || nz < 0 || nx >= cw || nz >= ch) continue;
          const nk = nz * cw + nx;
          if (!vis[nk] && !blocked(nx, nz)) { vis[nk] = 1; q.push(nk); }
        }
      }
      return false;
    };

    // 2. Building reachability (door approach point reachable by infantry from both baselines)
    const doorOf = (b, tx, tz) => {
      const a0 = Math.atan2(tx - b.x, tz - b.z), r = Math.max(b.hw, b.hd) + 3;
      for (const da of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
        const x = b.x + Math.sin(a0 + da) * r, z = b.z + Math.cos(a0 + da) * r;
        if (!this.solid(x, z) && !this.solid(x + Math.sin(a0 + da) * 2, z + Math.cos(a0 + da) * 2)) return [x, z];
      }
      return [b.x + Math.sin(a0) * r, b.z + Math.cos(a0) * r];
    };
    for (const b of this.buildings) {
      if (b.mill || b.noGarrison) continue;
      const dFr = doorOf(b, W / 2, 40), dGb = doorOf(b, W / 2, H - 40);
      if (!canRoute('inf', W / 2, 40, dFr[0], dFr[1])) errors.push(`Building '${b.id || b.name}' at (${b.x},${b.z}) unreachable from French side`);
      if (!canRoute('inf', W / 2, H - 40, dGb[0], dGb[1])) errors.push(`Building '${b.id || b.name}' at (${b.x},${b.z}) unreachable from British side`);
    }

    // 3. Zero illegal overlaps
    // 3a. Building vs Building (0.5-pace margin)
    for (let i = 0; i < this.buildings.length; i++) {
      for (let j = i + 1; j < this.buildings.length; j++) {
        const a = this.buildings[i], b = this.buildings[j];
        if (obbOverlap(a, b, 0.5)) errors.push(`Buildings '${a.id || a.name}' and '${b.id || b.name}' overlap (< 0.5p margin)`);
      }
    }
    // 3b. Building vs Road, Water, Barrier
    for (const b of this.buildings) {
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw), rad = Math.ceil(Math.hypot(b.hw, b.hd) + 1);
      let hitRoad = false, hitWater = false, hitBar = false;
      for (let z = Math.max(0, Math.floor(b.z - rad)); z <= Math.min(H - 1, Math.ceil(b.z + rad)); z++) {
        for (let x = Math.max(0, Math.floor(b.x - rad)); x <= Math.min(W - 1, Math.ceil(b.x + rad)); x++) {
          const dx = x + 0.5 - b.x, dz = z + 0.5 - b.z;
          const lx = dx * c - dz * s, lz = dx * s + dz * c;
          if (Math.abs(lx) > b.hw || Math.abs(lz) > b.hd) continue;
          const ci = z * W + x;
          if (this.roadD[ci] < this.roadW[ci] + 0.4) hitRoad = true;
          if (this.g[ci] === G.WATER && b.requestedType !== 'watermill') hitWater = true;
          if (this._barrierCells.has(ci)) hitBar = true;
        }
      }
      if (hitRoad) errors.push(`Building '${b.id || b.name}' at (${b.x},${b.z}) overlaps road carriageway`);
      if (hitWater) errors.push(`Building '${b.id || b.name}' at (${b.x},${b.z}) overlaps water`);
      if (hitBar) errors.push(`Building '${b.id || b.name}' at (${b.x},${b.z}) overlaps a barrier`);
    }
    // 3c. Barrier vs Road / Water
    let barRoad = 0, barWater = 0;
    for (const ci of this._barrierCells) {
      if (this.roadD[ci] < this.roadW[ci] - 0.2) barRoad++;
      if (this.g[ci] === G.WATER) barWater++;
    }
    if (barRoad) errors.push(`${barRoad} barrier cells lie on a road carriageway`);
    if (barWater) errors.push(`${barWater} barrier cells lie in water`);
    // 3d. Solid trees/props (propAt) vs Road / Bridge / Gate / Building
    for (const [, p] of this.propAt) {
      const ci = p.cell;
      if (this.roadD[ci] < this.roadW[ci] + 0.6) errors.push(`Solid prop '${p.kind}' at (${p.x.toFixed(1)},${p.z.toFixed(1)}) on road`);
      if (this.bridges.length && this.bridgeBy(p.x, p.z, 2)) errors.push(`Solid prop '${p.kind}' at (${p.x.toFixed(1)},${p.z.toFixed(1)}) on bridge`);
      if (this.ford && this.ford[ci]) errors.push(`Solid prop '${p.kind}' at (${p.x.toFixed(1)},${p.z.toFixed(1)}) on ford`);
      if (this.nearFieldGate(p.x, p.z, 0.5)) errors.push(`Solid prop '${p.kind}' at (${p.x.toFixed(1)},${p.z.toFixed(1)}) inside gate opening`);
      if (this.inAnyBuilding(p.x, p.z, 0.2)) errors.push(`Solid prop '${p.kind}' at (${p.x.toFixed(1)},${p.z.toFixed(1)}) inside building`);
    }

    // 4. Slope guard under buildings (<= 2.2 before levelling, <= 0.5 after levelling)
    for (const { b, span } of this._preLevelSlopes) {
      if (span > 2.2) errors.push(`Building '${b.id || b.name}' pre-level corner span ${span.toFixed(2)} > 2.2 paces`);
      const post = this.buildingCornerSpan(b);
      if (post > 0.5) errors.push(`Building '${b.id || b.name}' post-level corner span ${post.toFixed(2)} > 0.5 paces`);
    }

    // 5. No sealed enclosures (> 40 cells)
    const lab = new Int32Array(W * H).fill(-1);
    const bar = (i) => { const o = this.ob[i]; return o === OB.BUILDING || o === OB.TREE || o === OB.WALL || o === OB.HEDGE || o === OB.PARAPET || o === OB.PALISADE; };
    const regions = [];
    for (let s = 0; s < W * H; s++) {
      if (lab[s] >= 0 || bar(s) || this.g[s] === G.WATER) continue;
      const rid = regions.length, q = [s]; lab[s] = rid;
      let cnt = 0, sx = 0, sz = 0;
      while (q.length) {
        const c = q.pop(); cnt++;
        const cx = c % W, cz = (c / W) | 0; sx += cx; sz += cz;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = cx + dx, z = cz + dz;
          if (x < 0 || z < 0 || x >= W || z >= H) continue;
          const k = z * W + x;
          if (lab[k] >= 0 || bar(k) || this.g[k] === G.WATER) continue;
          lab[k] = rid; q.push(k);
        }
      }
      regions.push({ cnt, cx: (sx / cnt) | 0, cz: (sz / cnt) | 0 });
    }
    regions.sort((a, b) => b.cnt - a.cnt);
    for (const r of regions.slice(1)) {
      if (r.cnt > 40) errors.push(`Sealed enclosure of ${r.cnt} cells around (${r.cx},${r.cz})`);
    }

    // 6. Objectives clean & reachable by inf, cav, art from both sides
    for (const o of this.objectives) {
      const ci = this.idx(o.x, o.z);
      if (this.solid(o.x, o.z)) errors.push(`Objective '${o.name}' at (${o.x},${o.z}) is on a solid obstacle`);
      if (this.g[ci] === G.WATER) errors.push(`Objective '${o.name}' at (${o.x},${o.z}) is in water`);
      for (const [label, z0] of [['FR', 40], ['GB', H - 40]]) {
        for (const cat of ['inf', 'cav', 'art']) {
          if (!canRoute(cat, W / 2, z0, o.x, o.z)) errors.push(`Objective '${o.name}' unreachable by ${label} ${cat}`);
        }
      }
    }

    // 7. Deployment clearance (exact standard Sim.deploy() anchors & formation footprints)
    const deployChecks = [
      // France (Side 0)
      { name: 'FR Guard', x: 160, z: 13, hw: 5, hd: 5 },
      { name: 'FR L2-W', x: 141, z: 22, hw: 5, hd: 5 }, { name: 'FR L2-E', x: 179, z: 22, hw: 5, hd: 5 },
      { name: 'FR Cav-W', x: 42, z: 32, hw: 10, hd: 4 }, { name: 'FR Cav-E', x: 278, z: 32, hw: 10, hd: 4 },
      { name: 'FR L1-1', x: 84, z: 52, hw: 10, hd: 3 }, { name: 'FR L1-2', x: 122, z: 52, hw: 10, hd: 3 },
      { name: 'FR L1-3', x: 160, z: 52, hw: 10, hd: 3 }, { name: 'FR L1-4', x: 198, z: 52, hw: 10, hd: 3 }, { name: 'FR L1-5', x: 236, z: 52, hw: 10, hd: 3 },
      { name: 'FR Art-W', x: 103, z: 65, hw: 9, hd: 3 }, { name: 'FR Art-E', x: 217, z: 65, hw: 9, hd: 3 },
      { name: 'FR Skirm-W', x: 114, z: 78, hw: 14, hd: 3 }, { name: 'FR Skirm-E', x: 206, z: 78, hw: 14, hd: 3 },
      // Britain (Side 1)
      { name: 'GB Guard', x: 160, z: H - 13, hw: 5, hd: 5 },
      { name: 'GB L2-C', x: 160, z: H - 22, hw: 5, hd: 5 }, { name: 'GB L2-W', x: 122, z: H - 22, hw: 5, hd: 5 },
      { name: 'GB Cav-W', x: 42, z: H - 32, hw: 10, hd: 4 }, { name: 'GB Cav-E', x: 278, z: H - 32, hw: 10, hd: 4 },
      { name: 'GB L1-1', x: 103, z: H - 52, hw: 11, hd: 3 }, { name: 'GB L1-2', x: 141, z: H - 52, hw: 11, hd: 3 },
      { name: 'GB L1-3', x: 179, z: H - 52, hw: 11, hd: 3 }, { name: 'GB L1-4', x: 217, z: H - 52, hw: 11, hd: 3 },
      { name: 'GB Art-W', x: 122, z: H - 65, hw: 9, hd: 3 }, { name: 'GB Art-C', x: 160, z: H - 65, hw: 9, hd: 3 }, { name: 'GB Art-E', x: 198, z: H - 65, hw: 9, hd: 3 },
      { name: 'GB Skirm-W', x: 114, z: H - 78, hw: 14, hd: 3 }, { name: 'GB Skirm-E', x: 206, z: H - 78, hw: 14, hd: 3 },
    ];
    for (const u of deployChecks) {
      const ci = this.idx(u.x, u.z);
      if (this.solid(u.x, u.z) || this.g[ci] === G.WATER || this.g[ci] === G.WOOD) {
        errors.push(`Deployment anchor ${u.name} (${u.x},${u.z}) obstructed`);
        continue;
      }
      let bad = 0;
      for (let z = Math.floor(u.z - u.hd); z <= Math.ceil(u.z + u.hd); z++) {
        for (let x = Math.floor(u.x - u.hw); x <= Math.ceil(u.x + u.hw); x++) {
          if (x < 0 || z < 0 || x >= W || z >= H) continue;
          const k = z * W + x;
          if (this.solid(x + 0.5, z + 0.5) || this.g[k] === G.WATER || this.g[k] === G.WOOD) bad++;
        }
      }
      if (bad) errors.push(`Deployment footprint ${u.name} (${u.x},${u.z}) hits ${bad} solid/wood/water cells`);
    }

    // 8. Waterway & crossing integrity
    if (!this.waterways.length) {
      let wet = 0;
      for (let i = 0; i < W * H; i++) if (this.g[i] === G.WATER) wet++;
      if (wet) errors.push(`${wet} stray water cells found on a dry field`);
    } else {
      for (const b of this.bridges) {
        const ww = this.waterways.find((w) => w.ww.id === b.waterway);
        if (!ww) errors.push(`Bridge at (${b.x},${b.z}) references unknown waterway '${b.waterway}'`);
        else if (ww.dist[this.idx(b.x, b.z)] > ww.ww.width + 3) errors.push(`Bridge at (${b.x},${b.z}) is off waterway '${b.waterway}'`);
        for (const [end, sg] of [[b.a, -1], [b.b, 1]]) {
          for (const ext of [0, 2.5]) {
            const ax = end[0] + b.ux * sg * ext, az = end[1] + b.uz * sg * ext, ai = this.idx(ax, az);
            if (this.g[ai] === G.WATER) errors.push(`Bridge at (${b.x},${b.z}) has wet approach at (${ax.toFixed(1)},${az.toFixed(1)})`);
            if (this.solid(ax, az)) errors.push(`Bridge at (${b.x},${b.z}) has obstructed approach at (${ax.toFixed(1)},${az.toFixed(1)})`);
            if (ext > 0 && this.roadD[ai] > this.roadW[ai] + 1.5) errors.push(`Bridge at (${b.x},${b.z}) approach (${ax.toFixed(1)},${az.toFixed(1)}) misses road`);
          }
        }
        let deckBad = 0, paraL = 0, paraR = 0;
        for (let s = -b.half + 1; s <= b.half - 1; s += 1.5) {
          const px = b.x + b.ux * s, pz = b.z + b.uz * s, pi = this.idx(px, pz);
          if (this.g[pi] !== G.ROAD || this.solid(px, pz)) deckBad++;
          if (this.ob[this.idx(px - b.uz * b.k.walk, pz + b.ux * b.k.walk)] === OB.PARAPET) paraL++;
          if (this.ob[this.idx(px + b.uz * b.k.walk, pz - b.ux * b.k.walk)] === OB.PARAPET) paraR++;
        }
        if (deckBad) errors.push(`Bridge at (${b.x},${b.z}) has ${deckBad} blocked/non-roadway deck samples`);
        if (!paraL || !paraR) errors.push(`Bridge at (${b.x},${b.z}) missing parapet (L=${paraL}, R=${paraR})`);
      }
      for (const fd of this._fords || []) {
        const f = fd.f, ww = fd.ww;
        if (!ww) errors.push(`Ford at (${f.x},${f.z}) references unknown waterway '${f.waterway}'`);
        else if (ww.dist[this.idx(f.x, f.z)] > ww.ww.width + 2) errors.push(`Ford at (${f.x},${f.z}) is off waterway '${f.waterway}'`);
        let fc = 0, wetCross = 0;
        const rad = Math.ceil(Math.hypot(fd.halfW, fd.span) + 2);
        for (let z = Math.max(0, Math.floor(f.z - rad)); z <= Math.min(H - 1, Math.ceil(f.z + rad)); z++) {
          for (let x = Math.max(0, Math.floor(f.x - rad)); x <= Math.min(W - 1, Math.ceil(f.x + rad)); x++) {
            if (this.ford && this.ford[z * W + x]) fc++;
          }
        }
        if (fc < 6) errors.push(`Ford at (${f.x},${f.z}) has too few ford cells (${fc})`);
        for (let t = -fd.span; t <= fd.span; t += 1) {
          const px = f.x + fd.nx * t, pz = f.z + fd.nz * t;
          if (this.g[this.idx(px, pz)] === G.WATER) wetCross++;
        }
        if (wetCross) errors.push(`Ford at (${f.x},${f.z}) has ${wetCross} unforded water cells across channel`);
        const appD = (ww ? ww.ww.width : 5) + 3.5;
        for (const sg of [-1, 1]) {
          const ax = f.x + fd.nx * appD * sg, az = f.z + fd.nz * appD * sg;
          if (this.g[this.idx(ax, az)] === G.WATER || this.solid(ax, az)) errors.push(`Ford at (${f.x},${f.z}) has blocked/wet bank approach at (${ax.toFixed(1)},${az.toFixed(1)})`);
        }
      }
      let stray = 0;
      for (let i = 0; i < W * H; i++) if (this.g[i] === G.WATER && this.waterEdgeD[i] > 3.5) stray++;
      if (stray) errors.push(`${stray} stray water cells outside waterway corridors`);
    }

    if (errors.length) {
      throw new Error(`Field validation failed for '${field.id}' (${errors.length} issues):\n  - ${errors.join('\n  - ')}`);
    }
  }
}

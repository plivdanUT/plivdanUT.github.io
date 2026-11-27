'use strict';
// Hand-authored battlefield: The Sands of El-Qantara ('egypt').
// Napoleon's Egyptian Campaign (1798):
//   - West flank (The Buried Temple): Golden wind-sculpted dunes rising to a half-buried Egyptian
//     temple pylon, papyrus-capital hypostyle colonnades with heavy stone architraves, and
//     weathered recumbent sandstone sphinxes.
//   - Center (The White Marabout): A whitewashed domed shrine inside a walled mudbrick sanctuary
//     beside an ancient obelisk and curving palm-lined Cairo caravan crossroads.
//   - East flank (El-Qantara): A turquoise Nile irrigation canal bordered by lush date-palm groves
//     and reeds, crossed by a sandstone arched bridge and two sandy fords, guarding the mudbrick
//     oasis village, bazaar stalls, and Nile pigeon tower of El-Qantara.
var FIELDS = FIELDS || {};

FIELDS.egypt = {
  id: 'egypt',
  W: 320,
  H: 256,
  season: 'desert',
  seed: 1798,
  rain: false,
  snow: false,
  defaultGround: 'grass',

  terrain: {
    step: 16,
    // 21 cols (x = 0..320 by 16) x 17 rows (z = 0..256 by 16).
    // Row 0 = South (French Army of the Orient), Row 16 = North (British/Allied desert ridge).
    // Western dunes climb toward the Buried Temple (x=48..88, z=112..144, h~8.4..8.8);
    // Eastern oasis basin dips gently toward the Nile canal (x=208..304, z=112..144, h~3.4..4.2).
    grid: [
      /* z=  0 */ [6.6, 6.6, 6.7, 6.9, 7.1, 7.0, 6.8, 6.5, 6.2, 5.9, 5.8, 6.0, 6.2, 6.3, 6.1, 5.8, 5.5, 5.2, 5.0, 4.8, 4.6],
      /* z= 16 */ [6.6, 6.7, 6.8, 7.1, 7.4, 7.3, 7.0, 6.7, 6.4, 6.1, 6.0, 6.2, 6.4, 6.5, 6.3, 6.0, 5.7, 5.4, 5.1, 4.9, 4.7],
      /* z= 32 */ [6.7, 6.9, 7.2, 7.5, 7.7, 7.5, 7.2, 6.9, 6.6, 6.3, 6.2, 6.4, 6.6, 6.7, 6.5, 6.2, 5.8, 5.5, 5.2, 5.0, 4.8],
      /* z= 48 */ [6.6, 6.9, 7.3, 7.5, 7.6, 7.4, 7.0, 6.6, 6.3, 6.0, 5.9, 6.1, 6.3, 6.3, 6.1, 5.8, 5.4, 5.1, 4.9, 4.7, 4.5],
      /* z= 64 */ [6.2, 6.5, 6.8, 7.0, 7.0, 6.8, 6.4, 6.0, 5.6, 5.4, 5.3, 5.4, 5.5, 5.5, 5.3, 5.0, 4.7, 4.5, 4.3, 4.2, 4.1],
      /* z= 80 */ [6.0, 6.4, 6.7, 6.9, 6.8, 6.4, 5.9, 5.4, 5.0, 4.8, 4.7, 4.7, 4.7, 4.6, 4.4, 4.2, 4.0, 3.9, 3.8, 3.8, 3.8],
      /* z= 96 */ [6.5, 7.1, 7.6, 7.9, 7.7, 7.1, 6.2, 5.4, 4.8, 4.6, 4.6, 4.4, 4.3, 4.1, 3.9, 3.8, 3.7, 3.7, 3.7, 3.7, 3.7],
      /* z=112 */ [7.0, 7.8, 8.3, 8.5, 8.2, 7.5, 6.5, 5.5, 4.9, 4.7, 4.7, 4.4, 4.2, 3.9, 3.8, 3.7, 3.6, 3.6, 3.6, 3.6, 3.6],
      /* z=128 */ [7.2, 8.0, 8.5, 8.7, 8.4, 7.6, 6.6, 5.6, 5.0, 4.8, 4.7, 4.5, 4.2, 3.9, 3.8, 3.7, 3.6, 3.6, 3.6, 3.6, 3.6],
      /* z=144 */ [6.8, 7.6, 8.2, 8.4, 8.0, 7.3, 6.3, 5.5, 4.9, 4.8, 4.8, 4.5, 4.3, 4.0, 3.9, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8],
      /* z=160 */ [6.2, 6.7, 7.2, 7.4, 7.2, 6.7, 6.0, 5.5, 5.2, 5.1, 5.0, 4.9, 4.7, 4.6, 4.5, 4.4, 4.3, 4.3, 4.3, 4.3, 4.3],
      /* z=176 */ [6.5, 6.9, 7.4, 7.8, 7.9, 7.6, 7.1, 6.7, 6.4, 6.2, 6.1, 6.2, 6.4, 6.5, 6.4, 6.2, 6.0, 5.8, 5.7, 5.6, 5.5],
      /* z=192 */ [7.8, 8.3, 8.8, 9.2, 9.4, 9.2, 8.8, 8.4, 8.0, 7.6, 7.4, 7.7, 8.1, 8.4, 8.5, 8.3, 8.0, 7.7, 7.4, 7.2, 7.0],
      /* z=208 */ [8.2, 8.6, 9.0, 9.3, 9.5, 9.4, 9.1, 8.8, 8.4, 8.1, 8.0, 8.2, 8.5, 8.8, 8.9, 8.7, 8.4, 8.1, 7.8, 7.6, 7.4],
      /* z=224 */ [7.8, 8.1, 8.4, 8.6, 8.8, 8.7, 8.5, 8.2, 7.9, 7.7, 7.6, 7.8, 8.0, 8.2, 8.3, 8.1, 7.9, 7.6, 7.4, 7.2, 7.0],
      /* z=240 */ [7.4, 7.6, 7.8, 8.0, 8.1, 8.0, 7.9, 7.7, 7.5, 7.3, 7.3, 7.4, 7.6, 7.7, 7.8, 7.7, 7.5, 7.3, 7.1, 7.0, 6.8],
      /* z=256 */ [7.2, 7.4, 7.5, 7.7, 7.8, 7.7, 7.6, 7.4, 7.3, 7.2, 7.1, 7.2, 7.4, 7.5, 7.6, 7.5, 7.3, 7.1, 7.0, 6.9, 6.7],
    ],
    knolls: [
      // Gentle sandy rise under the White Marabout sanctuary
      { x: 142, z: 146, h: 1.5, rx: 19, rz: 16, yaw: 0.15 },
      // Sweeping wind-sculpted Sahara barchan dune swells across the open flanks
      { x: 98,  z: 86,  h: 2.1, rx: 24, rz: 12, yaw: -0.28 },
      { x: 112, z: 164, h: 1.8, rx: 22, rz: 12, yaw: 0.22 },
      { x: 32,  z: 74,  h: 1.7, rx: 20, rz: 11, yaw: -0.20 },
      { x: 192, z: 46,  h: 1.4, rx: 22, rz: 11, yaw: -0.18 },
    ],
    micro: 0.22,
  },

  // Sparkling Nile irrigation canal curving in from the east around El-Qantara oasis
  waterways: [
    {
      id: 'nile_canal',
      kind: 'river',
      pts: [
        [326, 76], [286, 80], [254, 92], [218, 128], [228, 164], [274, 190], [326, 204],
      ],
      width: 4.8,
      depth: 2.9,
      bankWidth: 11,
      meadowWidth: 26,
    },
  ],

  bridges: [
    // Sandstone arched bridge carrying the Oasis Caravan Road over the Nile canal
    { kind: 'stone', x: 218, z: 128, yaw: 0, waterway: 'nile_canal', road: 'oasis_bridge' },
  ],

  fords: [
    // Southern canal ford for flanking cavalry and light troops
    { x: 262, z: 88, width: 8.5, waterway: 'nile_canal', road: 'south_ford_trk', markers: true },
    // Northern canal ford near the British east flank
    { x: 274, z: 190, width: 8.5, waterway: 'nile_canal', road: 'north_ford_trk', markers: true },
  ],

  // Natural curving desert caravan tracks (no rigid 90-degree European road grid)
  roads: {
    nodes: {
      south_gate:      [134, -6],
      caravan_s:       [154, 74],
      marabout_x:      [172, 126],
      ridge_pass:      [152, 192],
      north_gate:      [142, 262],
      west_edge:       [-6, 134],
      temple_sq:       [72, 127],
      marabout_s:      [144, 119],
      oasis_w:         [200, 128],
      oasis_e:         [236, 128],
      qantara_sq:      [256, 130],
      qantara_e:       [284, 127],
      east_edge:       [326, 116],
      s_ford_w:        [252, 72],
      s_ford_e:        [274, 102],
      n_ford_s:        [280, 174],
      n_ford_n:        [272, 210],
    },
    segments: [
      // Sweeping North-South Cairo-Syria Caravan Road curving gently around the dunes & Marabout
      { id: 'cairo_s1', from: 'south_gate', to: 'caravan_s',  via: [[140, 34]], kind: 'highroad', width: 2.6, verge: 1.4 },
      {
        id: 'cairo_s2', from: 'caravan_s',  to: 'marabout_x', via: [[168, 100]], kind: 'highroad', width: 2.6, verge: 1.4,
        edges: {
          left:  { kind: 'palm', spacing: 20, offset: 6.4 },
          right: { kind: 'palm', spacing: 20, offset: 6.4 },
        },
      },
      { id: 'cairo_n1', from: 'marabout_x', to: 'ridge_pass', via: [[168, 160]], kind: 'highroad', width: 2.6, verge: 1.4 },
      { id: 'cairo_n2', from: 'ridge_pass', to: 'north_gate', via: [[145, 226]], kind: 'highroad', width: 2.6, verge: 1.4 },

      // Ancient Processional Way & Oasis Track (Buried Temple -> White Marabout -> Canal Bridge -> El-Qantara)
      { id: 'ew_w1',        from: 'west_edge',  to: 'temple_sq',  via: [[32, 131]],  kind: 'lane', width: 2.1, verge: 1.2 },
      { id: 'ew_w2',        from: 'temple_sq',  to: 'marabout_s', via: [[108, 120]], kind: 'lane', width: 2.1, verge: 1.2 },
      { id: 'ew_w3',        from: 'marabout_s', to: 'marabout_x', via: [[159, 122]], kind: 'lane', width: 2.1, verge: 1.2 },
      { id: 'ew_e1',        from: 'marabout_x', to: 'oasis_w',    via: [[187, 128]], kind: 'lane', width: 2.3, verge: 1.2 },
      { id: 'oasis_bridge', from: 'oasis_w',    to: 'oasis_e',                       kind: 'lane', width: 2.5, verge: 1.1 },
      { id: 'ew_e2',        from: 'oasis_e',    to: 'qantara_sq',                    kind: 'lane', width: 2.1, verge: 1.2 },
      { id: 'ew_e3',        from: 'qantara_sq', to: 'qantara_e',                     kind: 'lane', width: 2.1, verge: 1.2 },
      { id: 'ew_e4',        from: 'qantara_e',  to: 'east_edge',  via: [[306, 122]], kind: 'lane', width: 2.1, verge: 1.2 },

      // Winding Southern & Northern Canal Ford Tracks
      { id: 's_ford_app',     from: 'caravan_s', to: 's_ford_w',  via: [[198, 70]],  kind: 'track', width: 1.7, verge: 0.9 },
      { id: 'south_ford_trk', from: 's_ford_w',  to: 's_ford_e',                     kind: 'track', width: 1.9, verge: 0.9 },
      { id: 's_ford_east',    from: 's_ford_e',  to: 'qantara_e', via: [[284, 108]], kind: 'track', width: 1.7, verge: 0.9 },
      { id: 'n_ford_app',     from: 'qantara_e', to: 'n_ford_s',  via: [[284, 152]], kind: 'track', width: 1.7, verge: 0.9 },
      { id: 'north_ford_trk', from: 'n_ford_s',  to: 'n_ford_n',                     kind: 'track', width: 1.9, verge: 0.9 },
      { id: 'n_ford_west',    from: 'n_ford_n',  to: 'ridge_pass', via: [[212, 204]], kind: 'track', width: 1.7, verge: 0.9 },
    ],
  },

  // Irrigated green Nile-edge meadows & golden barley plots hugging El-Qantara oasis canal
  // (Western & central desert remains pure wind-rippled golden dunes & organic desert pavement)
  fields: [
    { id: 'oasis_sw',    pts: [[194, 92], [238, 92], [216, 124], [190, 122]],   use: 'meadow', furrow: 0.0,  bushes: 5 },
    { id: 'oasis_nw',    pts: [[188, 132], [216, 132], [224, 174], [190, 170]], use: 'meadow', furrow: 0.0,  bushes: 5 },
    { id: 'oasis_se',    pts: [[246, 84], [296, 84], [296, 118], [234, 120]],   use: 'wheat',  furrow: 0.05, bushes: 4 },
    { id: 'oasis_ne',    pts: [[228, 134], [298, 134], [296, 176], [236, 174]], use: 'meadow', furrow: 0.0,  bushes: 5 },
    { id: 'canal_far_e', pts: [[296, 60], [320, 60], [320, 186], [296, 182]],   use: 'wheat',  furrow: 0.02, rocks: 3 },
  ],

  yards: [
    // White Marabout sanctuary courtyard (northwest of the curving crossroads)
    { id: 'marabout_yard', pts: [[128, 134], [156, 134], [156, 160], [128, 160]], terrace: true, apron: 6 },
    // El-Qantara mudbrick oasis village square (east of the sandstone canal bridge)
    { id: 'qantara_yard',  pts: [[238, 110], [278, 110], [278, 152], [238, 152]], terrace: true, apron: 7 },
  ],

  buildings: [
    // West flank landmark: Half-Buried Egyptian Temple Pylon, Hypostyle Colonnades & Avenue of Sphinxes
    { id: 'temple_pylon',     type: 'temple_pylon',      x: 62,  z: 112, yaw: 0.14,    place: 'The Buried Temple', noGarrison: true },
    { id: 'temple_col_w',     type: 'temple_colonnade',  x: 49,  z: 141, yaw: 0.12,    place: 'The Buried Temple', noGarrison: true },
    { id: 'temple_col_e',     type: 'temple_colonnade2', x: 77,  z: 140, yaw: -0.14,   place: 'The Buried Temple', noGarrison: true },
    { id: 'temple_sphinx_e',  type: 'sphinx',            x: 86,  z: 115, yaw: 0.16,    place: 'The Buried Temple', noGarrison: true },
    { id: 'temple_sphinx_w',  type: 'sphinx',            x: 92,  z: 135, yaw: -0.22,   place: 'The Buried Temple', noGarrison: true },

    // Center: The White Marabout shrine inside its walled desert sanctuary
    { id: 'white_marabout',   type: 'marabout',          x: 142, z: 147, yaw: 0.06,    place: 'The White Marabout' },

    // East oasis village: El-Qantara mudbrick caravanserai, homes & Nile pigeon tower
    { id: 'qantara_khan',     type: 'caravanserai',      x: 249, z: 143, yaw: Math.PI, place: 'El-Qantara' },
    { id: 'qantara_pigeon',   type: 'pigeon_tower',      x: 261, z: 145, yaw: 0.25,    place: 'El-Qantara', noGarrison: true },
    { id: 'qantara_house1',   type: 'mudhouse',          x: 245, z: 118, yaw: 0.04,    place: 'El-Qantara' },
    { id: 'qantara_house2',   type: 'mudhouse2',         x: 266, z: 117, yaw: -0.08,   place: 'El-Qantara' },
    { id: 'qantara_house3',   type: 'mudhouse',          x: 271, z: 142, yaw: Math.PI, place: 'El-Qantara' },
  ],

  barriers: [
    // Low mudbrick sanctuary walls around The White Marabout (wide south & east caravan gates)
    { id: 'mar_w_n', kind: 'wall', pts: [[128, 160], [156, 160]], gates: [] },
    { id: 'mar_w_s', kind: 'wall', pts: [[128, 134], [156, 134]], gates: [{ x: 142, z: 134, width: 8.0, style: 'posts' }] },
    { id: 'mar_w_w', kind: 'wall', pts: [[128, 134], [128, 160]], gates: [] },
    { id: 'mar_w_e', kind: 'wall', pts: [[156, 134], [156, 160]], gates: [{ x: 156, z: 146, width: 8.0, style: 'posts' }] },

    // Mudbrick courtyard walls framing El-Qantara village gardens
    { id: 'qan_w_n', kind: 'wall', pts: [[238, 152], [277, 152]], gates: [{ x: 256, z: 152, width: 8.0, style: 'posts' }] },
    { id: 'qan_w_s', kind: 'wall', pts: [[238, 110], [277, 110]], gates: [{ x: 256, z: 110, width: 8.0, style: 'posts' }] },
  ],

  // Lush Date-Palm Groves hugging the Nile irrigation canal (clear of deployment zones)
  woods: [
    { id: 'palm_grove_sw', pts: [[196, 94], [224, 94], [210, 120], [192, 118]], spacing: 5.4, oak: 1.0, bushes: 0.20 },
    { id: 'palm_grove_nw', pts: [[190, 136], [212, 136], [220, 168], [192, 166]], spacing: 5.4, oak: 1.0, bushes: 0.20 },
    { id: 'palm_grove_ne', pts: [[238, 156], [272, 156], [268, 176], [236, 172]], spacing: 5.4, oak: 1.0, bushes: 0.22 },
  ],

  orchards: [],

  // Landmark date palms framing the White Marabout, Oasis Bridge, Village & Buried Temple
  trees: [
    { kind: 'palm', x: 123, z: 154, variant: 0 },
    { kind: 'palm', x: 123, z: 138, variant: 1 },
    { kind: 'palm', x: 160, z: 158, variant: 2 },
    { kind: 'palm', x: 230, z: 136, variant: 0 },
    { kind: 'palm', x: 230, z: 118, variant: 3 },
    { kind: 'palm', x: 290, z: 136, variant: 1 },
    { kind: 'palm', x: 290, z: 117, variant: 2 },
    { kind: 'palm', x: 98,  z: 134, variant: 3 },
    { kind: 'palm', x: 40,  z: 116, variant: 1 },
  ],

  // Ancient obelisk, broken temple pillars, desert bazaar stalls, sandstone outcrops & oasis well
  props: [
    // Tall granite Obelisk standing sentinel beside the Marabout sanctuary & crossroads
    { kind: 'obelisk', x: 162, z: 136, yaw: 0.18, solid: true },
    // Scattered broken temple columns & fallen drums around The Buried Temple & pyramid approach
    { kind: 'ruin_pillar', x: 44, z: 121, yaw: 0.12,  variant: 0, solid: true },
    { kind: 'ruin_pillar', x: 64, z: 148, yaw: -0.30, variant: 1, solid: true },
    { kind: 'ruin_pillar', x: 100, z: 134, yaw: 0.35, variant: 0, solid: true },
    { kind: 'ruin_pillar', x: 30, z: 48,  yaw: 0.22,  variant: 1, solid: true },
    // El-Qantara village well & colorful striped desert bazaar stalls
    { kind: 'well',         x: 256, z: 118, yaw: 0,     solid: true },
    { kind: 'bazaar_stall', x: 256, z: 123, yaw: 0.08,  variant: 0, solid: true },
    { kind: 'bazaar_stall', x: 274, z: 118, yaw: -0.22, variant: 1, solid: true },
    { kind: 'bazaar_stall', x: 158, z: 111, yaw: 0.25,  variant: 1, solid: true },
    // Stratified desert sandstone rock outcrops across the open dunes
    { kind: 'rock', x: 34,  z: 146, variant: 0 },
    { kind: 'rock', x: 94,  z: 108, variant: 1 },
    { kind: 'rock', x: 114, z: 144, variant: 0 },
    { kind: 'rock', x: 184, z: 112, variant: 1 },
    { kind: 'rock', x: 204, z: 184, variant: 0 },
    { kind: 'rock', x: 28,  z: 28,  variant: 1 },
    { kind: 'rock', x: 66,  z: 74,  variant: 0 },
    { kind: 'rock', x: 122, z: 174, variant: 1 },
  ],

  objectives: [
    { x: 72,  z: 127, name: 'The Buried Temple' },
    { x: 146, z: 126, name: 'The White Marabout' },
    { x: 218, z: 128, name: 'El-Qantara' },
  ],
};

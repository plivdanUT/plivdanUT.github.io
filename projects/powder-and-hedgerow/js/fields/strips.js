'use strict';
// Hand-authored battlefield: The Open Fields of Varennes ('strips').
// Plan: dev/MAPS.md §4.5 & dev/maps/strips.svg.
// Open-field strip farming in evening light: no villages, farms, woods or water.
// Two broad opposing swells flank a shallow central dip holding The West Strips
// and The Crossroads; The Spur bridges the two crests on the east with an
// agricultural headland track loop running along its spine.
var FIELDS = FIELDS || {};

FIELDS.strips = {
  id: 'strips',
  W: 320,
  H: 256,
  season: 'evening',
  seed: 5309,
  rain: false,
  snow: false,
  defaultGround: 'grass',

  terrain: {
    step: 16,
    // 21 cols (x = 0..320 by 16) x 17 rows (z = 0..256 by 16).
    // Row 0 = South (French rear), Row 16 = North (British rear).
    // Features matching dev/MAPS.md §4.5 & dev/maps/strips.svg:
    // - South (French) swell (z=48..64, h=8.0..8.6)
    // - North (British) swell (z=192, h=8.2..8.8) with gentle reverse slope behind (z=224..256, h=6.4..7.0)
    // - Central shallow dip (x=0..208, z=112..144, h=2.6..3.2 — ~5.5 paces below both crests)
    // - The Spur (x=240..272, z=64..192, h=7.4..7.7 across the saddle at z=128, dropping east to h=4.2..4.6)
    grid: [
      /* z=  0 */ [6.0, 6.2, 6.4, 6.6, 6.8, 6.9, 6.9, 6.8, 6.7, 6.5, 6.4, 6.5, 6.7, 6.8, 6.8, 6.7, 6.5, 6.3, 6.0, 5.8, 5.6],
      /* z= 16 */ [6.4, 6.7, 7.0, 7.2, 7.4, 7.5, 7.5, 7.4, 7.2, 7.0, 6.9, 7.0, 7.2, 7.4, 7.4, 7.3, 7.1, 6.8, 6.5, 6.2, 6.0],
      /* z= 32 */ [7.0, 7.3, 7.6, 7.8, 8.0, 8.1, 8.1, 8.0, 7.8, 7.6, 7.5, 7.6, 7.8, 8.0, 8.0, 7.9, 7.7, 7.4, 7.0, 6.6, 6.3],
      /* z= 48 */ [7.5, 7.8, 8.1, 8.3, 8.4, 8.5, 8.5, 8.4, 8.2, 8.0, 7.9, 8.0, 8.2, 8.3, 8.4, 8.3, 8.1, 7.8, 7.3, 6.8, 6.4],
      /* z= 64 */ [7.6, 7.9, 8.2, 8.4, 8.5, 8.6, 8.6, 8.5, 8.3, 8.1, 8.0, 8.1, 8.3, 8.4, 8.5, 8.4, 8.2, 7.8, 7.2, 6.6, 6.2],
      /* z= 80 */ [6.0, 6.2, 6.4, 6.5, 6.5, 6.5, 6.5, 6.4, 6.3, 6.2, 6.2, 6.2, 6.4, 6.6, 6.9, 7.5, 7.9, 7.4, 6.5, 5.8, 5.4],
      /* z= 96 */ [4.3, 4.3, 4.4, 4.4, 4.4, 4.3, 4.3, 4.3, 4.3, 4.3, 4.3, 4.4, 4.5, 4.8, 5.4, 6.8, 7.6, 7.1, 5.8, 5.0, 4.6],
      /* z=112 */ [3.2, 3.1, 3.1, 3.0, 3.0, 2.9, 3.0, 3.0, 3.0, 3.1, 3.1, 3.2, 3.3, 3.6, 4.3, 6.2, 7.4, 6.8, 5.2, 4.6, 4.3],
      /* z=128 */ [2.9, 2.8, 2.7, 2.7, 2.7, 2.6, 2.7, 2.7, 2.8, 2.8, 2.9, 3.0, 3.1, 3.4, 4.0, 6.0, 7.4, 6.8, 5.0, 4.4, 4.2],
      /* z=144 */ [3.2, 3.1, 3.1, 3.0, 3.0, 2.9, 3.0, 3.0, 3.0, 3.1, 3.1, 3.2, 3.3, 3.6, 4.3, 6.2, 7.4, 6.8, 5.2, 4.6, 4.3],
      /* z=160 */ [4.4, 4.4, 4.5, 4.5, 4.5, 4.4, 4.4, 4.4, 4.4, 4.4, 4.4, 4.5, 4.6, 4.9, 5.5, 6.9, 7.7, 7.2, 5.9, 5.1, 4.7],
      /* z=176 */ [6.2, 6.4, 6.6, 6.7, 6.7, 6.7, 6.7, 6.6, 6.5, 6.4, 6.4, 6.5, 6.6, 6.8, 7.1, 7.7, 8.1, 7.6, 6.7, 6.0, 5.6],
      /* z=192 */ [7.8, 8.1, 8.4, 8.6, 8.7, 8.8, 8.8, 8.7, 8.5, 8.3, 8.2, 8.3, 8.5, 8.6, 8.6, 8.5, 8.3, 7.9, 7.3, 6.7, 6.3],
      /* z=208 */ [7.2, 7.5, 7.7, 7.9, 8.0, 8.1, 8.1, 8.0, 7.8, 7.7, 7.6, 7.7, 7.8, 7.9, 7.9, 7.8, 7.6, 7.3, 6.8, 6.4, 6.1],
      /* z=224 */ [6.5, 6.7, 6.9, 7.0, 7.0, 7.0, 7.0, 6.9, 6.8, 6.7, 6.6, 6.7, 6.8, 6.9, 6.9, 6.8, 6.7, 6.5, 6.2, 5.9, 5.7],
      /* z=240 */ [6.3, 6.5, 6.6, 6.7, 6.8, 6.8, 6.8, 6.7, 6.6, 6.5, 6.4, 6.5, 6.6, 6.7, 6.7, 6.6, 6.5, 6.3, 6.0, 5.8, 5.6],
      /* z=256 */ [6.2, 6.4, 6.5, 6.6, 6.7, 6.7, 6.7, 6.6, 6.5, 6.4, 6.4, 6.4, 6.5, 6.6, 6.6, 6.5, 6.4, 6.2, 6.0, 5.8, 5.6],
    ],
    knolls: [
      { x: 258, z: 128, h: 0.35, rx: 14, rz: 26, yaw: 0 },
    ],
    micro: 0.16,
  },

  waterways: [],
  bridges: [],
  fords: [],

  roads: {
    nodes: {
      south_gate:     [154, -6],
      south_spur_jct: [157, 60],
      crossroads:     [160, 128],
      north_spur_jct: [163, 194],
      north_gate:     [166, 262],
      west_gate:      [-6, 114],
      west_strips_rd: [74, 122],
      spur_x:         [258, 134],
      east_gate:      [326, 146],
      spur_se:        [260, 62],
      spur_ne:        [260, 194],
    },
    segments: [
      // North-South High Road
      { id: 'highroad_s1', from: 'south_gate',     to: 'south_spur_jct', via: [[155.5, 28]], kind: 'highroad', width: 2.8, verge: 1.8 },
      { id: 'highroad_s2', from: 'south_spur_jct', to: 'crossroads',     via: [[158.5, 94]], kind: 'highroad', width: 2.8, verge: 1.8 },
      { id: 'highroad_n1', from: 'crossroads',     to: 'north_spur_jct', via: [[161.5, 161]], kind: 'highroad', width: 2.8, verge: 1.8 },
      { id: 'highroad_n2', from: 'north_spur_jct', to: 'north_gate',     via: [[164.5, 228]], kind: 'highroad', width: 2.8, verge: 1.8 },

      // East-West Country Road
      { id: 'ew_lane_w1', from: 'west_gate',      to: 'west_strips_rd', via: [[34, 118]],  kind: 'lane', width: 2.1, verge: 1.5 },
      { id: 'ew_lane_w2', from: 'west_strips_rd', to: 'crossroads',     via: [[117, 125]], kind: 'lane', width: 2.1, verge: 1.5 },
      { id: 'ew_lane_e1', from: 'crossroads',     to: 'spur_x',         via: [[209, 131]], kind: 'lane', width: 2.1, verge: 1.5 },
      { id: 'ew_lane_e2', from: 'spur_x',         to: 'east_gate',      via: [[292, 140]], kind: 'lane', width: 2.1, verge: 1.5 },

      // Agricultural Headland Track Loop (Chemins d'Exploitation over The Spur)
      { id: 'headland_s',      from: 'south_spur_jct', to: 'spur_se',        via: [[208, 61]],  kind: 'track', width: 1.5, verge: 1.2 },
      { id: 'headland_spur_s', from: 'spur_se',        to: 'spur_x',         via: [[259, 98], [258, 128]], kind: 'track', width: 1.5, verge: 1.2 },
      { id: 'headland_spur_n', from: 'spur_x',         to: 'spur_ne',        via: [[259, 164]], kind: 'track', width: 1.5, verge: 1.2 },
      { id: 'headland_n',      from: 'spur_ne',        to: 'north_spur_jct', via: [[212, 194]], kind: 'track', width: 1.5, verge: 1.2 },
    ],
  },

  // Four open-field furlongs (quartiers) plus broad outer-swell arable strips.
  // Furrow convention in bakeTexture: sin((x*cos(ang) + z*sin(ang))*1.15)
  //   - E-W strips (furrows running E-W): furrow = Math.PI / 2
  //   - N-S strips (furrows running N-S): furrow = 0
  // 1-pace gaps between strip quads leave unploughed grass balks (defaultGround: 'grass').
  fields: [
    // Broad outer-swell strips on South (French) and North (British) swells (flowing cleanly to map edges)
    { id: 'sw_swell_meadow', pts: [[0, 0],    [148, 0],   [148, 18],  [0, 18]],   use: 'meadow', furrow: Math.PI / 2 },
    { id: 'sw_swell_wheat',  pts: [[0, 19],   [148, 19],  [148, 37],  [0, 37]],   use: 'wheat',  furrow: Math.PI / 2, stooks: 7 },
    { id: 'se_swell_meadow', pts: [[164, 0],  [320, 0],   [320, 19],  [164, 19]], use: 'meadow', furrow: Math.PI / 2 },
    { id: 'se_swell_plough', pts: [[164, 20], [320, 20],  [320, 38],  [164, 38]], use: 'plough', furrow: Math.PI / 2, rocks: 3 },
    { id: 'nw_swell_wheat',  pts: [[0, 222],  [156, 222], [156, 239], [0, 239]],  use: 'wheat',  furrow: Math.PI / 2, stooks: 7 },
    { id: 'nw_swell_meadow', pts: [[0, 240],  [156, 240], [156, 256], [0, 256]],  use: 'meadow', furrow: Math.PI / 2 },
    { id: 'ne_swell_plough', pts: [[172, 221], [320, 221], [320, 238], [172, 238]], use: 'plough', furrow: Math.PI / 2, rocks: 3 },
    { id: 'ne_swell_meadow', pts: [[172, 239], [320, 239], [320, 256], [172, 256]], use: 'meadow', furrow: Math.PI / 2 },

    // FURLONG 1: West Basin Furlong (x=0..150, z=64..191, E-W strips, furrow = PI/2)
    { id: 'w_head_s',  pts: [[0, 64],  [151, 64],  [151, 77],  [0, 77]],  use: 'meadow', furrow: Math.PI / 2, bushes: 2 },
    { id: 'w_strip_1', pts: [[0, 78],  [150, 78],  [150, 89],  [0, 89]],  use: 'meadow', furrow: Math.PI / 2, bushes: 2 },
    { id: 'w_strip_2', pts: [[0, 90],  [150, 90],  [150, 102], [0, 102]], use: 'wheat',  furrow: Math.PI / 2, stooks: 10 },
    { id: 'w_strip_3', pts: [[0, 103], [150, 103], [150, 115], [0, 115]], use: 'plough', furrow: Math.PI / 2, rocks: 4 },
    { id: 'w_strip_4', pts: [[0, 116], [150, 116], [150, 127], [0, 127]], use: 'tall',   furrow: Math.PI / 2, bushes: 3 },
    { id: 'w_strip_5', pts: [[0, 128], [150, 128], [150, 139], [0, 139]], use: 'wheat',  furrow: Math.PI / 2, stooks: 10 },
    { id: 'w_strip_6', pts: [[0, 140], [150, 140], [150, 152], [0, 152]], use: 'meadow', furrow: Math.PI / 2, rocks: 3, bushes: 2 },
    { id: 'w_strip_7', pts: [[0, 153], [150, 153], [150, 164], [0, 164]], use: 'plough', furrow: Math.PI / 2, rocks: 3 },
    { id: 'w_strip_8', pts: [[0, 165], [150, 165], [150, 177], [0, 177]], use: 'wheat',  furrow: Math.PI / 2, stooks: 8 },
    { id: 'w_head_n',  pts: [[0, 178], [151, 178], [151, 191], [0, 191]], use: 'meadow', furrow: Math.PI / 2, bushes: 2 },

    // FURLONG 2: North-Centre Furlong (x=168..242, z=135..191, N-S strips, furrow = 0)
    { id: 'nc_strip_1', pts: [[168, 135], [179, 135], [179, 191], [168, 191]], use: 'wheat',  furrow: 0, stooks: 5 },
    { id: 'nc_strip_2', pts: [[180, 135], [191, 135], [191, 191], [180, 191]], use: 'plough', furrow: 0, rocks: 2 },
    { id: 'nc_strip_3', pts: [[192, 135], [204, 135], [204, 191], [192, 191]], use: 'meadow', furrow: 0, bushes: 2 },
    { id: 'nc_strip_4', pts: [[205, 135], [216, 135], [216, 191], [205, 191]], use: 'wheat',  furrow: 0, stooks: 5 },
    { id: 'nc_strip_5', pts: [[217, 135], [228, 135], [228, 191], [217, 191]], use: 'tall',   furrow: 0, bushes: 2 },
    { id: 'nc_strip_6', pts: [[229, 135], [242, 135], [242, 191], [229, 191]], use: 'plough', furrow: 0, rocks: 2 },

    // FURLONG 3: South-Centre Furlong (x=166..240, z=65..123, N-S strips, furrow = 0)
    { id: 'sc_strip_1', pts: [[166, 65], [177, 65], [177, 123], [166, 123]], use: 'plough', furrow: 0, rocks: 2 },
    { id: 'sc_strip_2', pts: [[178, 65], [189, 65], [189, 123], [178, 123]], use: 'wheat',  furrow: 0, stooks: 5 },
    { id: 'sc_strip_3', pts: [[190, 65], [202, 65], [202, 123], [190, 123]], use: 'tall',   furrow: 0, bushes: 2 },
    { id: 'sc_strip_4', pts: [[203, 65], [214, 65], [214, 123], [203, 123]], use: 'meadow', furrow: 0, bushes: 2 },
    { id: 'sc_strip_5', pts: [[215, 65], [226, 65], [226, 123], [215, 123]], use: 'wheat',  furrow: 0, stooks: 5 },
    { id: 'sc_strip_6', pts: [[227, 65], [240, 65], [240, 123], [227, 123]], use: 'plough', furrow: 0, rocks: 2 },

    // FURLONG 4: East Spur Furlong (x=247..320, z=65..191, N-S contour strips along Spur flanks, furrow = 0)
    { id: 'es_strip_1', pts: [[247, 65], [257, 65], [257, 191], [247, 191]], use: 'meadow', furrow: 0, rocks: 2 },
    { id: 'es_strip_2', pts: [[260, 65], [270, 65], [270, 191], [260, 191]], use: 'wheat',  furrow: 0, stooks: 8 },
    { id: 'es_strip_3', pts: [[271, 65], [282, 65], [282, 191], [271, 191]], use: 'plough', furrow: 0, rocks: 3 },
    { id: 'es_strip_4', pts: [[283, 65], [294, 65], [294, 191], [283, 191]], use: 'meadow', furrow: 0, bushes: 3 },
    { id: 'es_strip_5', pts: [[295, 65], [306, 65], [306, 191], [295, 191]], use: 'wheat',  furrow: 0, stooks: 8 },
    { id: 'es_strip_6', pts: [[307, 65], [320, 65], [320, 191], [307, 191]], use: 'tall',   furrow: 0, bushes: 3 },
  ],

  yards: [],
  buildings: [],

  // Deliberate high-road verge fences only; zero hedges or walls.
  barriers: [
    { id: 'hr_fence_sw', kind: 'fence', pts: [[153.5, 90],  [154.5, 114]], gates: [] },
    { id: 'hr_fence_ne', kind: 'fence', pts: [[165.5, 144], [166.5, 168]], gates: [] },
  ],

  woods: [],
  orchards: [],

  // Solitary landmarks: 2 oaks on the grassy crossroads verges, 1 wind-bent oak on the Spur balk.
  trees: [
    { kind: 'oak', x: 151,   z: 120,   variant: 1 },
    { kind: 'oak', x: 167.2, z: 134.5, variant: 2 },
    { kind: 'oak', x: 270.5, z: 129,   variant: 0 },
  ],

  props: [
    // Crossroads landmarks
    { kind: 'calvary',  x: 153, z: 134, yaw: 0 },
    { kind: 'signpost', x: 166, z: 122, yaw: 0.35 },

    // Clearance-stone heaps along unploughed grass balks (micro-cover)
    { kind: 'rock', x: 48,  z: 127.5 },
    { kind: 'rock', x: 86,  z: 127.5 },
    { kind: 'rock', x: 66,  z: 115.5 },
    { kind: 'rock', x: 108, z: 115.5 },
    { kind: 'rock', x: 112, z: 164.5 },
    { kind: 'rock', x: 128, z: 164.5 },

    // Spur boundary cairn along the unploughed grass balk (x = 270.5)
    { kind: 'rock', x: 270.5, z: 124.5 },
    { kind: 'rock', x: 270.5, z: 122.0 },
    { kind: 'rock', x: 271.5, z: 123.3 },
  ],

  objectives: [
    { x: 74,  z: 127.5, name: 'The West Strips', r: 18 },
    { x: 160, z: 128,   name: 'The Crossroads',  r: 18 },
    { x: 258, z: 128,   name: 'The Spur',        r: 18 },
  ],

  deployment: {
    fr: { zMin: 8,   zMax: 84,  xMin: 24, xMax: 296 },
    gb: { zMin: 172, zMax: 248, xMin: 24, xMax: 296 },
  },
};

'use strict';
// Hand-authored battlefield: The Plain of Morvaux ('open').
// Plan: dev/MAPS.md §4.4 & dev/maps/open.svg.
// Pure open-country Napoleonic manoeuvre on a rolling northern French chalk plateau:
// no villages, farms, walls, hedges or woods; twin knolls flanking a central saddle,
// a post road and chalk track crossing at a calvary and signpost, sweeping unenclosed
// arable blocks, three deliberate verge fences, a dry SE vallon, and brow cover.
var FIELDS = FIELDS || {};

FIELDS.open = {
  id: 'open',
  W: 320,
  H: 256,
  season: 'summer',
  seed: 6203,
  rain: false,
  snow: false,
  defaultGround: 'grass',

  terrain: {
    step: 16,
    // 21 cols (x = 0..320 by 16) x 17 rows (z = 0..256 by 16).
    // Row 0 = South (French rear), Row 16 = North (British rear).
    // Features: broad deployment swells (south z=32..48 h~5.9, north z=208..224 h~6.7),
    // shallow valleys (z=80..96 & z=160..176, h~3.7..4.2), central chalk spine (z=120..140)
    // peaking at The West Knoll (74, 132, h~8.4) and The East Knoll (246, 128, h~8.6)
    // around The Rise saddle (160, 128, h~7.2) with subtle north reverse slopes
    // (z=144..160), and a shallow dry vallon on East Knoll's SE flank (288, 100, h~3.2).
    grid: [
      /* z=  0 */ [4.9, 5.0, 5.1, 5.3, 5.4, 5.5, 5.5, 5.4, 5.3, 5.1, 5.0, 5.1, 5.3, 5.4, 5.5, 5.5, 5.4, 5.3, 5.1, 5.0, 4.9],
      /* z= 16 */ [5.1, 5.3, 5.5, 5.6, 5.7, 5.8, 5.7, 5.6, 5.4, 5.2, 5.1, 5.2, 5.4, 5.6, 5.7, 5.8, 5.7, 5.5, 5.3, 5.1, 5.0],
      /* z= 32 */ [5.2, 5.4, 5.7, 5.9, 6.0, 6.0, 5.9, 5.8, 5.6, 5.4, 5.3, 5.4, 5.6, 5.8, 5.9, 6.0, 5.9, 5.7, 5.5, 5.2, 5.0],
      /* z= 48 */ [5.1, 5.4, 5.7, 5.9, 6.0, 6.0, 5.9, 5.8, 5.6, 5.4, 5.3, 5.4, 5.6, 5.8, 5.9, 5.9, 5.8, 5.6, 5.3, 5.0, 4.8],
      /* z= 64 */ [4.5, 4.7, 4.9, 5.0, 5.1, 5.1, 5.0, 4.9, 4.8, 4.7, 4.6, 4.7, 4.8, 4.9, 4.9, 4.8, 4.7, 4.5, 4.3, 4.2, 4.1],
      /* z= 80 */ [3.8, 3.9, 3.9, 4.0, 4.0, 3.9, 3.8, 3.8, 3.8, 3.8, 3.7, 3.8, 3.8, 3.9, 3.9, 3.8, 3.6, 3.4, 3.3, 3.4, 3.6],
      /* z= 96 */ [3.7, 3.8, 3.9, 4.1, 4.2, 4.2, 4.0, 3.9, 3.9, 4.0, 4.1, 4.0, 3.9, 3.9, 4.1, 4.3, 4.1, 3.4, 3.1, 3.3, 3.6],
      /* z=112 */ [4.3, 4.6, 4.9, 5.3, 5.6, 5.6, 5.3, 5.0, 5.1, 5.5, 5.8, 5.5, 5.1, 5.1, 5.5, 5.9, 5.6, 4.5, 3.7, 3.7, 4.1],
      /* z=128 */ [5.0, 5.4, 5.9, 6.5, 6.9, 6.9, 6.5, 6.1, 6.3, 6.9, 7.2, 6.9, 6.3, 6.1, 6.6, 7.0, 6.9, 6.0, 5.1, 4.8, 4.8],
      /* z=144 */ [4.7, 5.0, 5.4, 5.9, 6.2, 6.2, 5.8, 5.5, 5.5, 5.8, 6.0, 5.8, 5.4, 5.2, 5.6, 6.1, 6.0, 5.4, 4.8, 4.6, 4.5],
      /* z=160 */ [3.8, 3.9, 4.0, 4.1, 4.2, 4.2, 4.0, 3.9, 3.8, 3.9, 4.0, 3.9, 3.8, 3.8, 3.9, 4.0, 4.0, 3.9, 3.8, 3.7, 3.7],
      /* z=176 */ [4.0, 4.1, 4.2, 4.2, 4.2, 4.1, 4.1, 4.0, 4.0, 4.0, 4.0, 4.0, 4.1, 4.1, 4.2, 4.2, 4.2, 4.2, 4.1, 4.1, 4.1],
      /* z=192 */ [5.0, 5.2, 5.5, 5.7, 5.8, 5.8, 5.7, 5.6, 5.5, 5.4, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.7, 5.6, 5.4, 5.2, 5.0],
      /* z=208 */ [5.8, 6.1, 6.4, 6.6, 6.8, 6.8, 6.7, 6.5, 6.3, 6.1, 6.0, 6.1, 6.3, 6.5, 6.7, 6.8, 6.7, 6.4, 6.1, 5.8, 5.6],
      /* z=224 */ [5.8, 6.1, 6.4, 6.6, 6.7, 6.7, 6.6, 6.4, 6.2, 6.0, 5.9, 6.0, 6.2, 6.4, 6.6, 6.7, 6.6, 6.3, 6.1, 5.8, 5.6],
      /* z=240 */ [5.5, 5.7, 5.9, 6.1, 6.2, 6.3, 6.2, 6.1, 5.9, 5.7, 5.6, 5.7, 5.9, 6.1, 6.2, 6.3, 6.2, 6.0, 5.8, 5.6, 5.4],
      /* z=256 */ [5.2, 5.3, 5.5, 5.6, 5.7, 5.8, 5.8, 5.7, 5.6, 5.4, 5.3, 5.4, 5.6, 5.7, 5.8, 5.8, 5.7, 5.6, 5.4, 5.3, 5.2],
    ],
    knolls: [
      { x: 74,  z: 132, h: 1.5, rx: 24, rz: 16, yaw:  0.05 },
      { x: 246, z: 128, h: 1.6, rx: 24, rz: 16, yaw: -0.06 },
    ],
    micro: 0.20,
  },

  waterways: [],
  bridges: [],
  fords: [],

  roads: {
    nodes: {
      post_sw:   [-6,  94],
      saddle_w:  [116, 115],
      rise_x:    [160, 128],
      saddle_e:  [212, 146],
      post_ne:   [326, 160],
      track_s:   [156, -6],
      track_n:   [166, 262],
    },
    segments: [
      // Morvaux Post Road (highroad climbing through the twin saddles across The Rise)
      { id: 'post_w1', from: 'post_sw',  to: 'saddle_w', via: [[54, 105]],  kind: 'highroad', width: 2.8, verge: 1.8 },
      { id: 'post_w2', from: 'saddle_w', to: 'rise_x',                      kind: 'highroad', width: 2.8, verge: 1.8 },
      { id: 'post_e1', from: 'rise_x',   to: 'saddle_e',                    kind: 'highroad', width: 2.8, verge: 1.8 },
      { id: 'post_e2', from: 'saddle_e', to: 'post_ne',  via: [[270, 153]], kind: 'highroad', width: 2.8, verge: 1.8 },

      // North-South Chalk Track crossing the Post Road at The Rise
      { id: 'track_south', from: 'track_s', to: 'rise_x',  via: [[158, 60]],  kind: 'track', width: 1.5, verge: 1.4 },
      { id: 'track_north', from: 'rise_x',  to: 'track_n', via: [[163, 194]], kind: 'track', width: 1.5, verge: 1.4 },
    ],
  },

  // 14 sweeping unenclosed arable blocks (zero walls, hedges, buildings or woods)
  // Deployment zones on both swells stay on firm pasture/meadow so neither side's
  // batteries or flanks are slowed asymmetrically.
  fields: [
    // Far north & south deployment swells (firm open pasture & meadow)
    { id: 'n_pasture_w',  pts: [[0, 184], [164, 186], [166, 256], [0, 256]],   use: 'grass',  furrow: 0.0,  rocks: 2, bushes: 2 },
    { id: 'n_meadow_e',   pts: [[164, 186], [320, 184], [320, 256], [166, 256]], use: 'meadow', furrow: 0.0,  rocks: 2, bushes: 2 },
    { id: 's_pasture_w',  pts: [[0, 0], [106, 0], [106, 94], [0, 94]],         use: 'grass',  furrow: 0.0,  rocks: 2, bushes: 2 },
    { id: 's_meadow_c',   pts: [[106, 0], [222, 0], [222, 72], [106, 70]],     use: 'meadow', furrow: 0.0,  rocks: 2, bushes: 2 },
    { id: 's_pasture_e',  pts: [[222, 0], [320, 0], [320, 72], [222, 72]],     use: 'grass',  furrow: 0.0,  rocks: 2, bushes: 2 },

    // Northern shallow-valley arable blocks (plough & standing wheat; outer flanks open grass)
    { id: 'nw_plough',    pts: [[38, 154], [112, 156], [110, 185], [38, 184]], use: 'plough', furrow: 1.57, rocks: 3 },
    { id: 'nc_w_wheat',   pts: [[112, 156], [160, 154], [162, 186], [110, 185]], use: 'wheat', furrow: 0.04, stooks: 10 },
    { id: 'nc_e_wheat',   pts: [[160, 154], [216, 152], [220, 185], [162, 186]], use: 'wheat', furrow: -0.05, stooks: 10 },
    { id: 'ne_plough',    pts: [[216, 152], [286, 158], [286, 184], [220, 185]], use: 'plough', furrow: 1.33, rocks: 3 },

    // Mid-west wheat & central chalk-spine brows (West Knoll, The Rise, East Knoll)
    { id: 'mid_w_wheat',  pts: [[0, 96], [46, 102], [48, 158], [0, 162]],      use: 'wheat',  furrow: 0.08, stooks: 10 },
    { id: 'w_knoll_brow', pts: [[46, 102], [114, 115], [112, 156], [48, 158]], use: 'grass',  furrow: 0.0,  rocks: 5, bushes: 4 },
    { id: 'rise_meadow',  pts: [[114, 115], [160, 128], [212, 146], [216, 152], [160, 154], [112, 156]], use: 'meadow', furrow: 0.0, rocks: 3, bushes: 2 },
    { id: 'e_knoll_brow', pts: [[212, 146], [218, 108], [276, 114], [278, 156]], use: 'grass', furrow: 0.0,  rocks: 5, bushes: 4 },

    // Southern shallow-valley arable blocks & SE dry vallon
    { id: 'sc_w_wheat',   pts: [[106, 70], [158, 70], [159, 125], [108, 114]], use: 'wheat',  furrow: 0.05, stooks: 12 },
    { id: 'sc_e_plough',  pts: [[161, 70], [220, 74], [218, 120], [161, 121]], use: 'plough', furrow: 1.53, rocks: 4 },
    { id: 'se_vallon',    pts: [[254, 72], [320, 72], [320, 124], [256, 114]], use: 'meadow', furrow: 0.0,  rocks: 2, bushes: 2 },
    { id: 'se_vallon_dip', pts: [[268, 92], [284, 86], [302, 90], [312, 100], [306, 112], [290, 116], [272, 112], [264, 102]], use: 'tall', furrow: 0.0, rocks: 3, bushes: 4 },
  ],

  yards: [],
  buildings: [],

  // Three deliberate long post-and-rail verge fences (zero walls or hedges)
  barriers: [
    { id: 'sw_verge_fence',  kind: 'fence', pts: [[32, 95.0],  [58, 99.5]],  gates: [] },
    { id: 'sheepfold_fence', kind: 'fence', pts: [[96, 106.0], [122, 110.5]], gates: [] },
    { id: 'ne_verge_fence',  kind: 'fence', pts: [[206, 149.8], [234, 154.5]], gates: [] },
  ],

  woods: [],
  orchards: [],

  // Three solitary pasture oaks on outer flanks + sparse edge poplars near SW & NE portals
  trees: [
    { kind: 'oak',    x: 22,  z: 146,   variant: 0 },
    { kind: 'oak',    x: 294, z: 136,   variant: 2 },
    { kind: 'oak',    x: 46,  z: 212,   variant: 1 },

    { kind: 'poplar', x: 10,  z: 102.5, variant: 0 },
    { kind: 'poplar', x: 24,  z: 105.0, variant: 1 },
    { kind: 'poplar', x: 17,  z: 92.5,  variant: 0 },

    { kind: 'poplar', x: 292, z: 161.5, variant: 1 },
    { kind: 'poplar', x: 308, z: 163.5, variant: 0 },
    { kind: 'poplar', x: 300, z: 151.0, variant: 1 },
  ],

  props: [
    // The Rise crossroads landmarks (weathered limestone calvary & oak fingerpost)
    { kind: 'calvary',  x: 154,   z: 133,   yaw: 0 },
    { kind: 'signpost', x: 165.5, z: 124.5, yaw: 0.35 },

    // West Knoll stony brow rocks & gorse (skirmisher micro-cover, B26)
    { kind: 'rock', x: 62, z: 140, variant: 0 },
    { kind: 'rock', x: 85, z: 124, variant: 1 },
    { kind: 'rock', x: 70, z: 121, variant: 0 },
    { kind: 'rock', x: 64, z: 126, variant: 1 },
    { kind: 'rock', x: 84, z: 138, variant: 0 },
    { kind: 'rock', x: 74, z: 143, variant: 1 },
    { kind: 'bush', x: 66, z: 142, variant: 0 },
    { kind: 'bush', x: 82, z: 122, variant: 1 },
    { kind: 'bush', x: 60, z: 136, variant: 1 },
    { kind: 'bush', x: 86, z: 128, variant: 0 },

    // East Knoll stony brow rocks & gorse
    { kind: 'rock', x: 234, z: 134, variant: 1 },
    { kind: 'rock', x: 258, z: 122, variant: 0 },
    { kind: 'rock', x: 252, z: 138, variant: 1 },
    { kind: 'rock', x: 238, z: 122, variant: 0 },
    { kind: 'rock', x: 256, z: 134, variant: 0 },
    { kind: 'rock', x: 245, z: 140, variant: 1 },
    { kind: 'bush', x: 238, z: 137, variant: 1 },
    { kind: 'bush', x: 255, z: 119, variant: 0 },
    { kind: 'bush', x: 232, z: 128, variant: 0 },
    { kind: 'bush', x: 260, z: 126, variant: 1 },

    // SE dry vallon chalk boulders & gorse
    { kind: 'rock', x: 278, z: 104, variant: 0 },
    { kind: 'rock', x: 295, z: 96,  variant: 1 },
    { kind: 'rock', x: 286, z: 108, variant: 0 },
    { kind: 'bush', x: 282, z: 98,  variant: 0 },
    { kind: 'bush', x: 299, z: 102, variant: 1 },
    { kind: 'bush', x: 275, z: 100, variant: 1 },
  ],

  objectives: [
    { x: 74,  z: 132, name: 'The West Knoll', r: 18 },
    { x: 160, z: 128, name: 'The Rise',       r: 18 },
    { x: 246, z: 128, name: 'The East Knoll', r: 18 },
  ],

  deployment: {
    fr: { zMin: 8,   zMax: 84,  xMin: 24, xMax: 296 },
    gb: { zMin: 172, zMax: 248, xMin: 24, xMax: 296 },
  },
};

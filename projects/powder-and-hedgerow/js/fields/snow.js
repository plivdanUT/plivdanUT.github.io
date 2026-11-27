'use strict';
// Hand-authored battlefield: The Snow at Brecy ('snow').
// Plan: dev/MAPS.md §4.6 & dev/maps/snow.svg, with the 2026-11-23 owner decisions:
//   - Saint-Roch uses the small wayside chapel (STATIC.chapel with bell-cote) inside its walled churchyard
//     with its north gate onto the crossroad lane and its objective flag offset east of the chapel so both
//     French (yaw = PI) and British (yaw = 0) default cameras see it clearly.
//   - Saint-Roch and Brecy are shifted slightly north toward the midline so all three objectives are contested.
var FIELDS = FIELDS || {};

FIELDS.snow = {
  id: 'snow',
  W: 320,
  H: 256,
  season: 'winter',
  seed: 1207,
  rain: false,
  snow: true,
  defaultGround: 'grass',

  terrain: {
    step: 16,
    // 21 cols (x = 0..320 by 16) x 17 rows (z = 0..256 by 16).
    // Row 0 = South (French rear), Row 16 = North (British rear).
    // Features: low southern French rise (z=44..62, h~7.2..7.5), quiet drained central snow vale
    // (z=96..152, h=3.2..4.0), commanding northern British ridge (z=186..204, h=10.4..10.6 with a
    // distinct road pass saddle h=8.4 at x=160, z=192), and a calm reverse slope behind (z=216..248, h=7.2..7.8).
    grid: [
      /* z=  0 */ [5.2, 5.4, 5.6, 5.8, 6.0, 6.1, 6.1, 6.0, 5.8, 5.5, 5.2, 5.5, 5.8, 6.0, 6.0, 5.9, 5.8, 5.6, 5.4, 5.2, 5.0],
      /* z= 16 */ [5.5, 5.7, 6.0, 6.2, 6.4, 6.5, 6.6, 6.5, 6.2, 5.8, 5.5, 5.8, 6.1, 6.4, 6.4, 6.3, 6.1, 5.9, 5.7, 5.4, 5.2],
      /* z= 32 */ [5.9, 6.2, 6.5, 6.8, 7.0, 7.2, 7.2, 7.1, 6.8, 6.3, 6.0, 6.3, 6.7, 7.0, 7.0, 6.9, 6.7, 6.5, 6.2, 5.9, 5.6],
      /* z= 48 */ [6.2, 6.5, 6.8, 7.1, 7.4, 7.5, 7.5, 7.4, 7.1, 6.7, 6.4, 6.7, 7.0, 7.2, 7.3, 7.2, 7.0, 6.8, 6.5, 6.2, 5.9],
      /* z= 64 */ [5.8, 6.0, 6.3, 6.6, 6.8, 6.9, 6.8, 6.7, 6.4, 6.1, 5.9, 6.1, 6.4, 6.6, 6.7, 6.6, 6.4, 6.2, 5.9, 5.6, 5.3],
      /* z= 80 */ [4.6, 4.8, 5.0, 5.2, 5.3, 5.3, 5.2, 5.1, 4.9, 4.8, 4.8, 4.9, 5.0, 5.1, 5.2, 5.2, 5.0, 4.8, 4.6, 4.4, 4.2],
      /* z= 96 */ [3.5, 3.6, 3.7, 3.8, 3.9, 4.0, 4.0, 3.9, 3.8, 3.8, 3.9, 3.9, 4.0, 4.0, 4.1, 4.1, 4.0, 3.9, 3.8, 3.6, 3.4],
      /* z=112 */ [3.1, 3.2, 3.3, 3.4, 3.6, 3.8, 3.8, 3.7, 3.6, 3.6, 3.7, 3.7, 3.8, 3.9, 4.0, 4.0, 3.9, 3.8, 3.6, 3.4, 3.2],
      /* z=128 */ [3.1, 3.2, 3.3, 3.4, 3.6, 3.8, 3.8, 3.7, 3.6, 3.7, 3.8, 3.8, 3.8, 3.9, 4.0, 4.0, 3.9, 3.8, 3.6, 3.4, 3.2],
      /* z=144 */ [3.4, 3.5, 3.6, 3.8, 3.9, 4.0, 4.0, 3.9, 3.9, 4.0, 4.1, 4.1, 4.1, 4.2, 4.2, 4.2, 4.1, 4.0, 3.9, 3.7, 3.5],
      /* z=160 */ [4.5, 4.7, 4.9, 5.1, 5.2, 5.2, 5.1, 5.0, 4.9, 4.8, 4.8, 4.9, 5.0, 5.2, 5.3, 5.3, 5.2, 5.0, 4.8, 4.6, 4.4],
      /* z=176 */ [6.6, 7.0, 7.5, 7.9, 8.2, 8.3, 8.2, 7.9, 7.4, 6.9, 6.6, 7.0, 7.5, 8.0, 8.3, 8.4, 8.2, 7.9, 7.4, 7.0, 6.6],
      /* z=192 */ [8.8, 9.4, 9.9, 10.2, 10.4, 10.5, 10.4, 10.0, 9.4, 8.8, 8.4, 8.9, 9.6, 10.2, 10.5, 10.6, 10.4, 10.0, 9.5, 9.0, 8.6],
      /* z=208 */ [8.2, 8.5, 8.8, 9.0, 9.1, 9.1, 9.0, 8.8, 8.5, 8.2, 8.0, 8.3, 8.6, 8.9, 9.1, 9.2, 9.0, 8.8, 8.5, 8.2, 7.9],
      /* z=224 */ [7.4, 7.6, 7.7, 7.8, 7.9, 7.9, 7.8, 7.7, 7.6, 7.5, 7.4, 7.5, 7.6, 7.8, 7.9, 7.9, 7.8, 7.7, 7.5, 7.4, 7.2],
      /* z=240 */ [7.1, 7.2, 7.4, 7.5, 7.5, 7.5, 7.5, 7.4, 7.3, 7.3, 7.2, 7.3, 7.4, 7.5, 7.5, 7.5, 7.5, 7.4, 7.3, 7.2, 7.0],
      /* z=256 */ [7.0, 7.1, 7.2, 7.3, 7.4, 7.4, 7.4, 7.3, 7.2, 7.2, 7.2, 7.2, 7.3, 7.4, 7.4, 7.4, 7.3, 7.3, 7.2, 7.1, 7.0],
    ],
    knolls: [
      // The Knoll: exposed bare winter hillock beside the crossroads under the British ridge (peak h ~ 7.5)
      { x: 150, z: 141, h: 3.5, rx: 21, rz: 14, yaw: 0.06 },
    ],
    micro: 0.20,
  },

  waterways: [],
  bridges: [],
  fords: [],

  roads: {
    nodes: {
      south_gate:      [162, -6],
      highroad_s_ave:  [160, 66],
      knoll_x:         [160, 132],
      ridge_pass:      [158, 192],
      north_gate:      [154, 262],
      west_edge:       [-6, 137],
      chapel_gate:     [95, 137],
      chapel_east_jct: [114, 136],
      chapel_east_app: [114, 121],
      west_ridge_top:  [88, 192],
      brecy_w:         [198, 128],
      brecy_c:         [214, 128],
      brecy_e:         [236, 128],
      east_ridge_top:  [238, 192],
      east_edge:       [326, 124],
    },
    segments: [
      // Brecy High Road (snow-packed main road, bare winter poplar avenue south of the crossroads)
      { id: 'highroad_s1', from: 'south_gate', to: 'highroad_s_ave', via: [[161, 30]], kind: 'highroad', width: 2.8, verge: 1.8 },
      {
        id: 'highroad_s2', from: 'highroad_s_ave', to: 'knoll_x', via: [[160, 100]], kind: 'highroad', width: 2.8, verge: 1.8,
        edges: {
          left:  { kind: 'poplar', spacing: 15, offset: 5.4 },
          right: { kind: 'poplar', spacing: 15, offset: 5.4 },
        },
      },
      { id: 'highroad_n1', from: 'knoll_x',    to: 'ridge_pass', via: [[159, 162]], kind: 'highroad', width: 2.8, verge: 1.8 },
      { id: 'highroad_n2', from: 'ridge_pass', to: 'north_gate', via: [[156, 226]], kind: 'highroad', width: 2.8, verge: 1.8 },

      // Saint-Roch - Brecy Crossroad Lane
      { id: 'lane_w1', from: 'west_edge',       to: 'chapel_gate',     via: [[44, 137]],  kind: 'lane', width: 2.1, verge: 1.6 },
      { id: 'lane_w2', from: 'chapel_gate',     to: 'chapel_east_jct',                    kind: 'lane', width: 2.1, verge: 1.6 },
      { id: 'lane_w3', from: 'chapel_east_jct', to: 'knoll_x',         via: [[138, 134]], kind: 'lane', width: 2.1, verge: 1.6 },
      { id: 'lane_e1', from: 'knoll_x',         to: 'brecy_w',         via: [[179, 130]], kind: 'lane', width: 2.1, verge: 1.6 },
      { id: 'lane_e2', from: 'brecy_w',         to: 'brecy_c',                            kind: 'lane', width: 2.1, verge: 1.6 },
      { id: 'lane_e3', from: 'brecy_c',         to: 'brecy_e',                            kind: 'lane', width: 2.1, verge: 1.6 },
      { id: 'lane_e4', from: 'brecy_e',         to: 'east_edge',       via: [[280, 126]], kind: 'lane', width: 2.1, verge: 1.6 },

      // West Chapel Tracks (from Saint-Roch east gate SE to High Road; from north gate N to British west ridge)
      { id: 'chapel_e_spur', from: 'chapel_east_jct', to: 'chapel_east_app',                    kind: 'track', width: 1.6, verge: 1.2 },
      { id: 'chapel_se_trk', from: 'chapel_east_app', to: 'highroad_s_ave',  via: [[134, 94]],  kind: 'track', width: 1.6, verge: 1.2 },
      { id: 'chapel_n_trk',  from: 'chapel_gate',     to: 'west_ridge_top',  via: [[91, 164]],  kind: 'track', width: 1.6, verge: 1.2 },

      // Brecy North Track (east end of Brecy N up onto the British eastern ridge)
      { id: 'brecy_n_trk',   from: 'brecy_e',         to: 'east_ridge_top',  via: [[237, 160]], kind: 'track', width: 1.6, verge: 1.2 },
    ],
  },

  // 16 tidy winter parcels (snow pasture, meadow, frosted plough, cut winter wheat stubble)
  fields: [
    // South French rise (z=0..68)
    { id: 'fr_rise_w',   pts: [[0, 0], [160, 0], [160, 68], [0, 68]],                  use: 'grass',  furrow: 0.0,  rocks: 3, bushes: 3 },
    { id: 'fr_rise_e',   pts: [[160, 0], [320, 0], [320, 68], [160, 68]],              use: 'meadow', furrow: 0.0,  rocks: 3, bushes: 3 },
    { id: 'fr_rise_plg', pts: [[24, 20], [122, 20], [122, 50], [24, 50]],              use: 'plough', furrow: 0.04, rocks: 2 },

    // Mid-south snow vale parcels (z=68..132)
    { id: 'sw_meadow',   pts: [[38, 68], [72, 68], [72, 134], [38, 134]],              use: 'meadow', furrow: 0.0,  bushes: 4 },
    { id: 'sc_w_stub',   pts: [[72, 68], [158, 68], [158, 130], [108, 130], [72, 106]], use: 'wheat', furrow: 0.06, rocks: 3 },
    { id: 'sc_e_plg',    pts: [[162, 68], [198, 68], [198, 126], [162, 130]],          use: 'plough', furrow: 0.03, rocks: 4 },
    { id: 'se_meadow',   pts: [[198, 68], [278, 68], [278, 124], [198, 114]],          use: 'meadow', furrow: 0.0,  bushes: 4, rocks: 2 },
    { id: 'far_e_stub',  pts: [[278, 68], [320, 68], [320, 124], [278, 124]],          use: 'wheat',  furrow: 0.08, bushes: 3 },

    // Mid-north snow vale parcels (z=128..190)
    { id: 'nw_stub',     pts: [[0, 138], [90, 138], [88, 190], [0, 188]],              use: 'wheat',  furrow: 0.05, rocks: 3, bushes: 3 },
    { id: 'nc_w_mead',   pts: [[90, 138], [158, 134], [158, 190], [88, 190]],          use: 'meadow', furrow: 0.0,  rocks: 5, bushes: 3 },
    { id: 'nc_e_plg',    pts: [[162, 132], [234, 130], [236, 190], [160, 190]],        use: 'plough', furrow: 0.04, rocks: 4 },
    { id: 'ne_stub',     pts: [[236, 128], [284, 126], [284, 190], [236, 190]],        use: 'wheat',  furrow: 0.06, bushes: 3 },

    // North British ridge & reverse slope (z=190..256)
    { id: 'gb_ridge_w',  pts: [[0, 188], [158, 190], [156, 256], [0, 256]],            use: 'grass',  furrow: 0.0,  rocks: 6, bushes: 4 },
    { id: 'gb_ridge_e',  pts: [[158, 190], [320, 192], [320, 256], [156, 256]],        use: 'meadow', furrow: 0.0,  rocks: 6, bushes: 4 },
    { id: 'gb_rev_stub', pts: [[24, 206], [116, 206], [116, 238], [24, 238]],          use: 'wheat',  furrow: 0.03 },
    { id: 'gb_rev_plg',  pts: [[184, 206], [272, 206], [272, 238], [184, 238]],        use: 'plough', furrow: 0.05 },
  ],

  yards: [
    // Saint-Roch walled churchyard
    { id: 'saint_roch_yard', pts: [[72, 108], [106, 108], [106, 132], [72, 132]], terrace: true, apron: 7 },
    // Brecy cobbled street & croft turnout
    { id: 'brecy_yard',      pts: [[197, 112], [234, 112], [234, 141], [197, 141]], terrace: true, apron: 7 },
  ],

  buildings: [
    // Saint-Roch: small wayside stone chapel with bell-cote, facing north onto the lane
    { id: 'saint_roch_chapel', type: 'chapel', x: 84, z: 119, yaw: 0, place: 'Saint-Roch' },

    // Brecy: tidy 5-building street hamlet lining both sides of the East-West lane (z = 128)
    { id: 'brecy_nw',   type: 'cottage',  x: 204, z: 136.5, yaw: Math.PI, place: 'Brecy' },
    { id: 'brecy_ne',   type: 'cottage2', x: 222, z: 136.5, yaw: Math.PI, place: 'Brecy' },
    { id: 'brecy_sw',   type: 'cottage3', x: 202, z: 119.5, yaw: 0,       place: 'Brecy' },
    { id: 'brecy_barn', type: 'barn',     x: 216, z: 119.5, yaw: 0,       place: 'Brecy' },
    { id: 'brecy_se',   type: 'cottage2', x: 229, z: 119.5, yaw: 0,       place: 'Brecy' },
  ],

  barriers: [
    // Saint-Roch rectangular snow-topped stone churchyard wall (north gate onto lane, east gate toward crossroads)
    { id: 'sr_wall_n', kind: 'wall', pts: [[72, 132], [106, 132]], gates: [{ x: 95, z: 132, width: 7.0, style: 'posts' }] },
    { id: 'sr_wall_s', kind: 'wall', pts: [[72, 108], [106, 108]], gates: [] },
    { id: 'sr_wall_w', kind: 'wall', pts: [[72, 108], [72, 132]],  gates: [] },
    { id: 'sr_wall_e', kind: 'wall', pts: [[106, 108], [106, 132]], gates: [{ x: 106, z: 121, width: 7.0, style: 'posts' }] },

    // Brecy tidy back-croft stone walls (open to main street and tracks)
    { id: 'brecy_wall_n', kind: 'wall', pts: [[196, 143], [229, 143]], gates: [{ x: 213, z: 143, width: 6.5, style: 'open' }] },
    { id: 'brecy_wall_w', kind: 'wall', pts: [[196, 134], [196, 143]], gates: [] },
    { id: 'brecy_wall_s', kind: 'wall', pts: [[196, 110], [234, 110]], gates: [{ x: 215, z: 110, width: 7.0, style: 'posts' }] },

    // Long continuous bare winter hedges with explicit lane gates (zero scraps)
    { id: 'hedge_w_lane',  kind: 'hedge', pts: [[14, 131], [66, 131]],   gates: [{ x: 40, z: 131, width: 7.0, style: 'lane_gate' }] },
    { id: 'hedge_mid_e',   kind: 'hedge', pts: [[169, 136.5], [192, 134.5]], gates: [] },
    { id: 'hedge_e_lane',  kind: 'hedge', pts: [[244, 121], [312, 118]], gates: [{ x: 278, z: 119.5, width: 7.0, style: 'lane_gate' }] },
    { id: 'hedge_nw_trk',  kind: 'hedge', pts: [[83, 148], [80, 182]],   gates: [{ x: 81.5, z: 165, width: 7.0, style: 'lane_gate' }] },
    { id: 'hedge_ne_trk',  kind: 'hedge', pts: [[229, 146], [231, 182]], gates: [{ x: 230, z: 164, width: 7.0, style: 'lane_gate' }] },

    // Post-and-rail snow fences
    { id: 'fence_knoll_ne', kind: 'fence', pts: [[167, 144], [186, 148]], gates: [] },
    { id: 'fence_sw_rise',  kind: 'fence', pts: [[42, 70], [88, 70]],    gates: [{ x: 65, z: 70, width: 7.0, style: 'open' }] },
    { id: 'fence_se_rise',  kind: 'fence', pts: [[232, 70], [288, 70]],  gates: [{ x: 260, z: 70, width: 7.0, style: 'open' }] },
  ],

  woods: [
    // Bosquet de Saint-Roch (south-west flank, bare winter oaks & beeches, clear of FR deployment & roads)
    { id: 'bosquet_saint_roch', pts: [[0, 62], [36, 64], [38, 102], [28, 106], [0, 106]], spacing: 4.6, oak: 0.65, bushes: 0.24 },
    // Bois de Brecy (north-east flank, bare winter oaks & beeches, clear of GB deployment & roads)
    { id: 'bois_brecy',         pts: [[284, 148], [320, 148], [320, 198], [290, 196], [284, 174]], spacing: 4.6, oak: 0.62, bushes: 0.24 },
  ],

  orchards: [],

  trees: [
    // Two bare winter oaks flanking the rear of Saint-Roch churchyard (clear of the objective flag sightline)
    { kind: 'oak',   x: 74,  z: 103, variant: 1 },
    { kind: 'oak',   x: 104, z: 103, variant: 3 },
    // Solitary bare beech beside Brecy's east croft & ridge landmark oak
    { kind: 'beech', x: 243, z: 136, variant: 0 },
    { kind: 'oak',   x: 62,  z: 196, variant: 2 },
  ],

  props: [
    // Saint-Roch churchyard graves & roadside calvary outside the north gate
    { kind: 'grave',    x: 76,  z: 121, yaw: 0 },
    { kind: 'grave',    x: 76,  z: 115, yaw: 0.1 },
    { kind: 'grave',    x: 81,  z: 112, yaw: -0.05 },
    { kind: 'grave',    x: 87,  z: 112, yaw: 0.05 },
    { kind: 'calvary',  x: 88,  z: 142, yaw: 0 },

    // Knoll crossroads signpost & frost-covered rocks on The Knoll's stony brow
    { kind: 'signpost', x: 165, z: 136, yaw: 0.35 },
    { kind: 'rock',     x: 143, z: 143 },
    { kind: 'rock',     x: 147, z: 147 },
    { kind: 'rock',     x: 153, z: 147 },
    { kind: 'rock',     x: 141, z: 138 },

    // Brecy street well, cart & snow-capped hay ricks behind the barn
    { kind: 'well',     x: 212, z: 136.5, yaw: 0,    solid: true },
    { kind: 'cart',     x: 229, z: 134,   yaw: 0.35, solid: true },
    { kind: 'hay',      x: 208.5, z: 113.5, yaw: -0.3, solid: true },
    { kind: 'hay',      x: 223.5, z: 113.5, yaw: 0.2,  solid: true },

    // Additional skirmisher micro-cover rocks along ridge brow and vale slopes
    { kind: 'rock',     x: 124, z: 174 },
    { kind: 'rock',     x: 186, z: 174 },
    { kind: 'rock',     x: 130, z: 114 },
  ],

  objectives: [
    // Saint-Roch flag sits in the open east forecourt, clear of the chapel from both FR (yaw=PI) and GB (yaw=0) cameras
    { x: 96,  z: 124, name: 'Saint-Roch', r: 18 },
    { x: 151, z: 140, name: 'The Knoll',  r: 18 },
    { x: 214, z: 128, name: 'Brecy',      r: 18 },
  ],

  deployment: {
    fr: { zMin: 8,   zMax: 84,  xMin: 24, xMax: 296 },
    gb: { zMin: 172, zMax: 248, xMin: 24, xMax: 296 },
  },
};

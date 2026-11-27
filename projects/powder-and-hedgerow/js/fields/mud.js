'use strict';
// Hand-authored battlefield: The Mud of Vaudrey ('mud').
// Plan: dev/MAPS.md §4.2 & dev/maps/mud.svg, with the 2026-11-23 owner overrides:
// - Vaudrey east of centre (x=192) on the north bridgehead of the stone bridge, moved -20 paces south
//   from the plan (z=160 -> z=140) with church, inn and houses facing the high road.
// - La Grange moved +21 paces north from the plan (z=86 -> z=107) with its lanes re-run.
// - The Bridge stays central on the high road (stone bridge, 3.6p walk) with Le Pont on the south bank,
//   Timber Bridge carrying the lane from La Grange, and East Ford for horse and light troops.
// - Wet mud strictly on the low floodplain, banks and worn verges (no random mud blobs).
var FIELDS = FIELDS || {};

FIELDS.mud = {
  id: 'mud',
  W: 320,
  H: 256,
  season: 'wet',
  seed: 2207,
  rain: true,
  snow: false,
  defaultGround: 'grass',

  terrain: {
    step: 16,
    // 21 cols (x = 0..320 by 16) x 17 rows (z = 0..256 by 16).
    // Row 0 = South (French rear), Row 16 = North (British rear).
    // South clay rise (z=24..48, h=7.4..8.2) slopes down to the flat wet Vaudrey floodplain
    // (z=96..152, h=0.9..2.2, with dry low benches under La Grange at (84,107), Le Pont at (148,102)
    // and Vaudrey on the north bridgehead terrace at (192,140)), then climbs to the British north
    // ridge (z=208..224, h=8.0..8.6).
    grid: [
      /* z=  0 */ [6.4, 6.6, 6.8, 7.0, 7.2, 7.4, 7.5, 7.6, 7.5, 7.2, 7.0, 7.2, 7.5, 7.6, 7.5, 7.3, 7.1, 6.9, 6.7, 6.5, 6.3],
      /* z= 16 */ [6.8, 7.1, 7.3, 7.5, 7.7, 7.9, 8.0, 8.1, 8.0, 7.7, 7.5, 7.7, 8.0, 8.1, 8.0, 7.8, 7.6, 7.4, 7.1, 6.9, 6.7],
      /* z= 32 */ [7.0, 7.3, 7.6, 7.9, 8.1, 8.2, 8.3, 8.3, 8.1, 7.8, 7.6, 7.8, 8.1, 8.2, 8.2, 8.0, 7.8, 7.5, 7.2, 7.0, 6.8],
      /* z= 48 */ [6.2, 6.5, 6.8, 7.1, 7.3, 7.5, 7.6, 7.6, 7.4, 7.1, 6.9, 7.1, 7.4, 7.5, 7.5, 7.3, 7.1, 6.8, 6.5, 6.3, 6.0],
      /* z= 64 */ [4.8, 5.0, 5.2, 5.4, 5.6, 5.7, 5.7, 5.6, 5.4, 5.2, 5.0, 5.2, 5.4, 5.6, 5.6, 5.5, 5.3, 5.1, 4.9, 4.7, 4.5],
      /* z= 80 */ [3.2, 3.3, 3.4, 3.5, 3.6, 3.6, 3.5, 3.4, 3.2, 3.1, 3.0, 3.1, 3.2, 3.3, 3.3, 3.2, 3.1, 3.0, 2.9, 2.8, 2.7],
      /* z= 96 */ [2.0, 2.0, 2.1, 2.2, 2.3, 2.4, 2.3, 2.1, 1.9, 2.0, 2.0, 1.8, 1.6, 1.5, 1.5, 1.5, 1.6, 1.7, 1.8, 1.8, 1.9],
      /* z=112 */ [1.3, 1.3, 1.4, 1.6, 1.8, 1.9, 1.8, 1.5, 1.2, 1.3, 1.2, 1.0, 0.9, 0.9, 0.9, 0.9, 1.0, 1.1, 1.2, 1.3, 1.4],
      /* z=128 */ [0.9, 0.9, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.9, 0.9, 0.9, 1.3, 1.6, 1.7, 1.6, 1.4, 1.2, 1.1, 1.0, 1.0, 1.0],
      /* z=144 */ [1.2, 1.2, 1.1, 1.1, 1.1, 1.0, 1.1, 1.2, 1.4, 1.6, 1.8, 2.2, 2.4, 2.4, 2.2, 1.9, 1.7, 1.6, 1.6, 1.7, 1.8],
      /* z=160 */ [2.4, 2.5, 2.6, 2.6, 2.6, 2.6, 2.7, 2.8, 3.0, 3.1, 3.2, 3.2, 3.2, 3.2, 3.2, 3.1, 3.0, 2.9, 2.8, 2.8, 2.8],
      /* z=176 */ [4.4, 4.6, 4.8, 4.9, 5.0, 5.1, 5.1, 5.1, 5.0, 4.9, 4.8, 4.8, 4.9, 5.0, 5.0, 4.9, 4.8, 4.7, 4.6, 4.5, 4.4],
      /* z=192 */ [6.4, 6.7, 6.9, 7.1, 7.3, 7.4, 7.5, 7.5, 7.4, 7.2, 7.0, 7.0, 7.1, 7.3, 7.4, 7.3, 7.2, 7.0, 6.8, 6.6, 6.4],
      /* z=208 */ [7.4, 7.7, 8.0, 8.2, 8.4, 8.5, 8.6, 8.6, 8.5, 8.3, 8.1, 8.0, 8.1, 8.3, 8.4, 8.4, 8.3, 8.1, 7.9, 7.7, 7.5],
      /* z=224 */ [7.4, 7.7, 7.9, 8.1, 8.3, 8.4, 8.5, 8.5, 8.4, 8.2, 8.0, 7.9, 8.0, 8.2, 8.3, 8.3, 8.2, 8.0, 7.8, 7.6, 7.4],
      /* z=240 */ [6.8, 7.0, 7.2, 7.4, 7.6, 7.7, 7.8, 7.8, 7.7, 7.6, 7.4, 7.3, 7.4, 7.5, 7.6, 7.6, 7.5, 7.3, 7.1, 6.9, 6.8],
      /* z=256 */ [6.4, 6.6, 6.8, 7.0, 7.1, 7.2, 7.3, 7.3, 7.2, 7.1, 7.0, 6.9, 7.0, 7.1, 7.2, 7.2, 7.1, 6.9, 6.7, 6.5, 6.4],
    ],
    knolls: [],
    micro: 0.16,
  },

  waterways: [
    {
      id: 'vaudrey',
      kind: 'river',
      pts: [
        [-6, 128], [32, 134], [64, 138], [86.5, 138], [116, 135],
        [142, 126], [162.5, 123], [188, 116], [218, 114], [252, 115],
        [286, 121], [326, 128],
      ],
      width: 5.0,
      depth: 3.0,
      bankWidth: 14,
      meadowWidth: 32,
    },
  ],

  bridges: [
    // Three-arch ashlar stone bridge carrying the Vaudrey High Road (3.6p roadway)
    { kind: 'stone', x: 162.5, z: 123, yaw: -Math.PI / 2, waterway: 'vaudrey', road: 'hr_bridge' },
    // Timber trestle cart bridge carrying the lane north from La Grange
    { kind: 'wood',  x: 86.5,  z: 138, yaw: -Math.PI / 2, waterway: 'vaudrey', road: 'timber_bridge_lane' },
  ],

  fords: [
    // Cobbled East Meadow Ford for cavalry and flanking columns
    { x: 252, z: 115, width: 8.0, waterway: 'vaudrey', road: 'east_ford_cross', markers: true },
  ],

  roads: {
    nodes: {
      south_gate:       [152, -6],
      grange_fork:      [156, 76],
      east_ford_fork:   [158, 92],
      le_pont_jct:      [162.5, 104],
      stone_bridge_n:   [162.5, 138.5],
      vaudrey_w:        [176, 140],
      vaudrey_sq:       [192, 140],
      vaudrey_e:        [228, 142],
      north_gate:       [184, 262],
      grange_e_gate:    [100, 106],
      grange_n_gate:    [86.5, 119],
      timber_bridge_n:  [86.5, 150],
      west_terrace_jct: [88, 156],
      west_exit:        [-6, 154],
      east_ford_s:      [252, 102],
      east_ford_n:      [252, 128],
      east_exit:        [326, 154],
    },
    segments: [
      // Vaudrey High Road (paved high road -> Le Pont -> Stone Bridge -> Vaudrey -> North)
      { id: 'hr_s1',      from: 'south_gate',     to: 'grange_fork',    via: [[154, 34]], kind: 'highroad', width: 2.8, verge: 1.6 },
      { id: 'hr_s2',      from: 'grange_fork',    to: 'east_ford_fork', kind: 'highroad', width: 2.8, verge: 1.6 },
      { id: 'hr_s3',      from: 'east_ford_fork', to: 'le_pont_jct',    kind: 'highroad', width: 2.8, verge: 1.6 },
      { id: 'hr_bridge',  from: 'le_pont_jct',    to: 'stone_bridge_n', via: [[162.5, 112], [162.5, 123], [162.5, 134]], kind: 'highroad', width: 2.8, verge: 1.6 },
      { id: 'hr_v_w',     from: 'stone_bridge_n', to: 'vaudrey_w',      kind: 'highroad', width: 2.8, verge: 1.6 },
      { id: 'hr_v_sq',    from: 'vaudrey_w',      to: 'vaudrey_sq',     kind: 'highroad', width: 2.8, verge: 1.6 },
      { id: 'hr_n',       from: 'vaudrey_sq',     to: 'north_gate',     via: [[192, 174], [189, 218]], kind: 'highroad', width: 2.8, verge: 1.6 },

      // La Grange - Timber Bridge - Vaudrey Lane & West Exit
      { id: 'grange_s_lane',      from: 'grange_fork',      to: 'grange_e_gate',    via: [[128, 92]], kind: 'lane', width: 2.0, verge: 1.4 },
      { id: 'grange_yard_link',   from: 'grange_e_gate',    to: 'grange_n_gate',    via: [[86.5, 107]], kind: 'track', width: 1.6, verge: 1.0 },
      { id: 'timber_bridge_lane', from: 'grange_n_gate',    to: 'timber_bridge_n',  via: [[86.5, 127], [86.5, 138], [86.5, 149]], kind: 'lane', width: 1.9, verge: 1.3 },
      { id: 'north_lane_jct',     from: 'timber_bridge_n',  to: 'west_terrace_jct', kind: 'lane', width: 1.9, verge: 1.3 },
      { id: 'north_lane_w',       from: 'west_terrace_jct', to: 'west_exit',        via: [[42, 155]], kind: 'lane', width: 1.9, verge: 1.3 },
      { id: 'north_lane_e',       from: 'west_terrace_jct', to: 'vaudrey_w',        via: [[126, 154], [154, 148]], kind: 'lane', width: 1.9, verge: 1.3 },

      // East Meadow Ford Track & East Vaudrey Lane
      { id: 'east_track_s',      from: 'east_ford_fork', to: 'east_ford_s', via: [[206, 94], [238, 98]], kind: 'track', width: 1.7, verge: 1.2 },
      { id: 'east_ford_cross',   from: 'east_ford_s',    to: 'east_ford_n', via: [[252, 115]], kind: 'track', width: 1.7, verge: 1.2 },
      { id: 'east_track_n',      from: 'east_ford_n',    to: 'vaudrey_e',   via: [[244, 136]], kind: 'track', width: 1.7, verge: 1.2 },
      { id: 'east_vaudrey_link', from: 'vaudrey_sq',     to: 'vaudrey_e',   kind: 'lane',  width: 1.8, verge: 1.3 },
      { id: 'east_track_exit',   from: 'vaudrey_e',      to: 'east_exit',   via: [[278, 148]], kind: 'track', width: 1.7, verge: 1.2 },
    ],
  },

  // Hydrological agricultural parcels (rasterized in order; mud strictly on floodplain & banks)
  fields: [
    // Upper firm south clay rise (French deployment & battery crest)
    { id: 'fr_rise_w', pts: [[0, 0], [154, 0], [155, 60], [92, 63], [0, 58]], use: 'grass', furrow: 0.0, rocks: 3, bushes: 4 },
    { id: 'fr_rise_e', pts: [[154, 0], [320, 0], [320, 62], [238, 64], [155, 60]], use: 'grass', furrow: 0.0, rocks: 3, bushes: 4 },

    // South mid-slopes: angled rain-heavy plough blocks & damp pasture closes
    { id: 'sw_plough_w', pts: [[28, 59], [92, 63], [96, 94], [30, 97]], use: 'plough', furrow: 0.08, rocks: 3 },
    { id: 'sw_plough_e', pts: [[92, 63], [155, 60], [156, 95], [96, 94]], use: 'plough', furrow: -0.07, rocks: 3 },
    { id: 'se_plough',   pts: [[157, 60], [238, 64], [234, 96], [158, 93]], use: 'plough', furrow: 0.11, rocks: 5 },
    { id: 'se_meadow',   pts: [[238, 64], [288, 60], [286, 104], [234, 100]], use: 'meadow', furrow: 0.0, bushes: 4, rocks: 2 },

    // Floodplain wet meadows & reeds on outer flanks
    { id: 'w_water_meadow', pts: [[0, 98], [66, 96], [68, 158], [0, 155]], use: 'meadow', furrow: 0.0, bushes: 5, rocks: 2 },
    { id: 'e_water_meadow', pts: [[226, 96], [320, 100], [320, 160], [228, 162]], use: 'meadow', furrow: 0.0, bushes: 6, rocks: 3 },

    // Hydrological floodplain MUD corridor along la Vaudrey (broad in the central valley,
    // tapering cleanly along the outer water meadows and East Ford banks)
    {
      id: 'floodplain_mud_c',
      pts: [[44, 120], [102, 118], [156, 106], [226, 98], [232, 130], [170, 138], [126, 154], [46, 156]],
      use: 'mud', furrow: 0.0, rocks: 3, bushes: 4,
    },
    {
      id: 'floodplain_bank_w',
      pts: [[0, 118], [48, 124], [48, 152], [0, 144]],
      use: 'mud', furrow: 0.0,
    },
    {
      id: 'floodplain_bank_e',
      pts: [[224, 104], [252, 106], [320, 118], [320, 138], [252, 126], [224, 126]],
      use: 'mud', furrow: 0.0,
    },

    // Tall riverside reed beds in the low oxbows (away from roads & crossings)
    { id: 'reeds_mid_w', pts: [[102, 122], [140, 114], [140, 148], [102, 148]], use: 'tall', furrow: 0.0, bushes: 4 },
    { id: 'reeds_se',    pts: [[178, 100], [222, 98], [222, 122], [178, 124]], use: 'tall', furrow: 0.0, bushes: 4 },
    { id: 'reeds_nw',    pts: [[8, 138], [46, 140], [46, 154], [8, 152]], use: 'tall', furrow: 0.0, bushes: 3 },

    // Dry north village terrace & angled mid-slope plough blocks flanking Vaudrey
    { id: 'nw_plough_w', pts: [[22, 156], [90, 158], [88, 185], [20, 182]], use: 'plough', furrow: 0.06, rocks: 3 },
    { id: 'nw_plough_e', pts: [[90, 158], [164, 156], [166, 188], [88, 185]], use: 'plough', furrow: -0.09, rocks: 3 },
    { id: 'vaudrey_n_m', pts: [[164, 156], [232, 157], [230, 187], [166, 188]], use: 'meadow', furrow: 0.0, bushes: 4, rocks: 3 },
    { id: 'ne_plough',   pts: [[232, 157], [286, 159], [286, 184], [230, 187]], use: 'plough', furrow: 0.12, rocks: 4 },
    { id: 'far_nw_m',    pts: [[0, 155], [22, 156], [20, 184], [0, 186]], use: 'meadow', furrow: 0.0, bushes: 3 },

    // Upper dry north ridge (British deployment & battery crest)
    { id: 'gb_rise_w', pts: [[0, 186], [88, 185], [166, 188], [188, 187], [188, 256], [0, 256]], use: 'grass', furrow: 0.0, rocks: 5, bushes: 4 },
    { id: 'gb_rise_e', pts: [[188, 187], [230, 187], [286, 184], [320, 186], [320, 256], [188, 256]], use: 'grass', furrow: 0.0, rocks: 5, bushes: 4 },
  ],

  yards: [
    // La Grange walled courtyard (shifted +21 paces north to z=107)
    { id: 'grange_yard',  pts: [[66, 94], [100, 94], [100, 119], [66, 119]], terrace: true, apron: 7 },
    // Le Pont south bridgehead inn yard
    { id: 'lepont_yard',  pts: [[136, 92], [156, 92], [156, 110], [136, 110]], terrace: true, apron: 6 },
    // Vaudrey north bridgehead crossroads street & yards (shifted -20 paces south to z=140)
    { id: 'vaudrey_yard', pts: [[170, 129], [202, 129], [202, 165], [170, 165]], terrace: true, apron: 7 },
    // Vaudrey churchyard east of the square
    { id: 'church_yard',  pts: [[202, 146], [224, 146], [224, 164], [202, 164]], terrace: true, apron: 7 },
    // Vaudrey south-east barn turnout
    { id: 'v_barn_yard',  pts: [[204, 129], [220, 129], [220, 138], [204, 138]], terrace: false },
  ],

  buildings: [
    // La Grange (84, 107) — walled Flemish courtyard farm
    { id: 'grange_house', type: 'farmhouse',  x: 71.5, z: 107,   yaw: Math.PI / 2, place: 'La Grange' },
    { id: 'grange_sbarn', type: 'stone_barn', x: 85,   z: 98.5,  yaw: 0,           place: 'La Grange' },
    { id: 'grange_cot',   type: 'cottage2',   x: 94.5, z: 114.5, yaw: Math.PI,     place: 'La Grange' },
    { id: 'grange_dove',  type: 'dovecote',   x: 70.5, z: 116,   yaw: 0,           place: 'La Grange', noGarrison: true },

    // Le Pont (148, 102) — south bank bridgehead inn facing the High Road
    { id: 'lepont_inn',   type: 'cottage3',   x: 152.5, z: 104,  yaw: Math.PI / 2, place: 'Le Pont' },
    { id: 'lepont_barn',  type: 'barn',       x: 142.5, z: 97,   yaw: 0,           place: 'Le Pont' },

    // Vaudrey (192, 140) — north bridgehead crossroads village, church, inn and houses facing the High Road
    { id: 'vaudrey_church', type: 'church',   x: 213,   z: 155,   yaw: Math.PI,     place: 'Vaudrey' },
    { id: 'vaudrey_inn',    type: 'cottage3', x: 182.5, z: 149,   yaw: Math.PI,     place: 'Vaudrey' },
    { id: 'vaudrey_nw',     type: 'cottage',  x: 182,   z: 160.5, yaw: Math.PI / 2, place: 'Vaudrey' },
    { id: 'vaudrey_sw',     type: 'cottage2', x: 178,   z: 132.5, yaw: 0,           place: 'Vaudrey' },
    { id: 'vaudrey_se',     type: 'cottage',  x: 194,   z: 132.5, yaw: 0,           place: 'Vaudrey' },
    { id: 'vaudrey_barn',   type: 'barn',     x: 212,   z: 133,   yaw: 0,           place: 'Vaudrey' },
    { id: 'vaudrey_w_cot',  type: 'cottage2', x: 166,   z: 152,   yaw: Math.PI,     place: 'Vaudrey' },
  ],

  barriers: [
    // La Grange courtyard stone walls (4 wide gates: north to Timber Bridge, east to High Road, south, west to orchard)
    { id: 'grange_s_wall', kind: 'wall', pts: [[66, 94],  [100, 94]],  gates: [{ x: 75,   z: 94,  width: 6.5, style: 'posts' }] },
    { id: 'grange_n_wall', kind: 'wall', pts: [[66, 119], [100, 119]], gates: [{ x: 86.5, z: 119, width: 7.5, style: 'posts' }] },
    { id: 'grange_w_wall', kind: 'wall', pts: [[66, 94],  [66, 119]],  gates: [{ x: 66,   z: 106, width: 6.0, style: 'lane_gate' }] },
    { id: 'grange_e_wall', kind: 'wall', pts: [[100, 94], [100, 119]], gates: [{ x: 100,  z: 106, width: 7.5, style: 'posts' }] },

    // La Grange western orchard paddock fence (with wide gates)
    { id: 'orch_s_fence', kind: 'fence', pts: [[44, 95],  [64, 95]],  gates: [{ x: 54, z: 95,  width: 6.0, style: 'open' }] },
    { id: 'orch_n_fence', kind: 'fence', pts: [[44, 118], [64, 118]], gates: [{ x: 54, z: 118, width: 6.0, style: 'open' }] },
    { id: 'orch_w_fence', kind: 'fence', pts: [[44, 95],  [44, 118]], gates: [] },

    // Le Pont back yard fence (open onto High Road to the east and bridge approach to the north)
    { id: 'lepont_s_fence', kind: 'fence', pts: [[136, 92], [154, 92]], gates: [] },
    { id: 'lepont_w_fence', kind: 'fence', pts: [[136, 92], [136, 110]], gates: [] },

    // Vaudrey stone churchyard wall (wide south gate onto street & west gate toward High Road)
    { id: 'church_s_wall', kind: 'wall', pts: [[202, 146], [224, 146]], gates: [{ x: 213, z: 146, width: 7.0, style: 'posts' }] },
    { id: 'church_n_wall', kind: 'wall', pts: [[202, 164], [224, 164]], gates: [] },
    { id: 'church_w_wall', kind: 'wall', pts: [[202, 146], [202, 164]], gates: [{ x: 202, z: 155, width: 6.0, style: 'posts' }] },
    { id: 'church_e_wall', kind: 'wall', pts: [[224, 146], [224, 164]], gates: [] },

    // Vaudrey garden hedges behind the north-west cottages
    { id: 'vaudrey_nw_hedge', kind: 'hedge', pts: [[158, 166], [186, 166]], gates: [{ x: 172, z: 166, width: 6.5, style: 'lane_gate' }] },

    // North terrace field hedges overlooking the crossings (with wide lane gates)
    { id: 'north_w_hedge', kind: 'hedge', pts: [[36, 160], [78, 160]],  gates: [{ x: 56,  z: 160, width: 6.5, style: 'lane_gate' }] },
    { id: 'north_c_hedge', kind: 'hedge', pts: [[98, 160], [150, 160]], gates: [{ x: 124, z: 160, width: 7.0, style: 'lane_gate' }] },
    { id: 'north_e_hedge', kind: 'hedge', pts: [[234, 158], [280, 158]], gates: [{ x: 256, z: 158, width: 7.0, style: 'lane_gate' }] },

    // South slope plough-edge hedges (clear of FR skirmishers at z=78 & roads)
    { id: 'south_e_hedge', kind: 'hedge', pts: [[172, 86], [234, 86]], gates: [{ x: 204, z: 86, width: 7.0, style: 'lane_gate' }] },
  ],

  woods: [
    // Western wet flank wood (clear of FR deployment & west lane)
    { id: 'bois_ouest',    pts: [[0, 56],  [30, 58],  [32, 98],  [16, 104], [0, 102]],  spacing: 4.6, oak: 0.62, bushes: 0.28 },
    // South-eastern alder wood (clear of FR Cav-E & East Ford track)
    { id: 'aulnaie_est',   pts: [[286, 58], [320, 58], [320, 102], [290, 100], [284, 80]], spacing: 4.6, oak: 0.58, bushes: 0.30 },
    // North-eastern slope wood (clear of GB Cav-E & east exit track)
    { id: 'bois_nord_est', pts: [[286, 162], [320, 162], [320, 206], [292, 204], [286, 184]], spacing: 4.6, oak: 0.65, bushes: 0.28 },
  ],

  orchards: [
    // La Grange apple orchard immediately west of the walled farm
    { id: 'grange_orch', pts: [[46, 97], [63, 97], [63, 116], [46, 116]], origin: [48.5, 99.5], yaw: 0, sx: 5.5, sz: 5.5 },
  ],

  trees: [
    // Pollarded riverside willows along la Vaudrey (dry bank edges, clear of bridges & East Ford)
    { kind: 'willow', x: 6,   z: 120, variant: 1 },
    { kind: 'willow', x: 18,  z: 140, variant: 0 },
    { kind: 'willow', x: 36,  z: 124, variant: 1 },
    { kind: 'willow', x: 54,  z: 147, variant: 0 },
    { kind: 'willow', x: 64,  z: 128, variant: 1 },
    { kind: 'willow', x: 108, z: 145, variant: 0 },
    { kind: 'willow', x: 118, z: 125, variant: 1 },
    { kind: 'willow', x: 134, z: 138, variant: 0 },
    { kind: 'willow', x: 142, z: 116, variant: 1 },
    { kind: 'willow', x: 184, z: 107, variant: 0 },
    { kind: 'willow', x: 204, z: 124, variant: 1 },
    { kind: 'willow', x: 222, z: 104, variant: 0 },
    { kind: 'willow', x: 234, z: 124, variant: 1 },
    { kind: 'willow', x: 270, z: 109, variant: 0 },
    { kind: 'willow', x: 282, z: 130, variant: 1 },
    { kind: 'willow', x: 304, z: 116, variant: 0 },
    { kind: 'willow', x: 314, z: 137, variant: 1 },

    // Village garden fruit trees & landmark oaks
    { kind: 'apple', x: 174, z: 158, variant: 0 },
    { kind: 'apple', x: 164, z: 162, variant: 2 },
    { kind: 'oak',   x: 138, z: 155, variant: 1 },
    { kind: 'oak',   x: 236, z: 150, variant: 0 },
  ],

  props: [
    // La Grange courtyard props
    { kind: 'well',     x: 80,   z: 108, yaw: 0,   solid: true },
    { kind: 'cart',     x: 80.5, z: 113, yaw: 0.7, solid: true },
    { kind: 'hay',      x: 95,   z: 99,  yaw: 0,   solid: true },
    { kind: 'hay',      x: 95.5, z: 102, yaw: 0.4, solid: true },

    // Le Pont bridgehead inn props
    { kind: 'inn_sign', x: 157.5, z: 105, yaw: Math.PI / 2 },
    { kind: 'well',     x: 144,   z: 106, yaw: 0,   solid: true },
    { kind: 'cart',     x: 140,   z: 103, yaw: 0.5, solid: true },

    // Vaudrey square, inn & churchyard props
    { kind: 'inn_sign', x: 186.5, z: 144.5, yaw: Math.PI },
    { kind: 'calvary',  x: 197.5, z: 144.5, yaw: 0 },
    { kind: 'signpost', x: 173,   z: 136,   yaw: 0.3 },
    { kind: 'well',     x: 175,   z: 149,   yaw: 0,   solid: true },
    { kind: 'cart',     x: 205,   z: 133,   yaw: 1.0, solid: true },
    { kind: 'hay',      x: 218,   z: 132,   yaw: 0.2, solid: true },
    { kind: 'grave',    x: 206,   z: 160.5, yaw: 0 },
    { kind: 'grave',    x: 210,   z: 161,   yaw: 0 },
    { kind: 'grave',    x: 214,   z: 160.5, yaw: 0 },
    { kind: 'grave',    x: 218,   z: 161,   yaw: 0 },
    { kind: 'grave',    x: 208,   z: 162.2, yaw: 0 },
    { kind: 'grave',    x: 216,   z: 162.2, yaw: 0 },

    // East Ford & slope micro-cover rocks/bushes (B26)
    { kind: 'signpost', x: 245, z: 100, yaw: -0.4 },
    { kind: 'rock', x: 128, z: 152 },
    { kind: 'rock', x: 142, z: 152 },
    { kind: 'rock', x: 236, z: 134 },
    { kind: 'rock', x: 240, z: 104 },
    { kind: 'rock', x: 118, z: 100 },
  ],

  objectives: [
    { x: 162.5, z: 123, name: 'The Bridge', r: 18 },
    { x: 192,   z: 140, name: 'Vaudrey',    r: 18 },
    { x: 84,    z: 107, name: 'La Grange',  r: 18 },
  ],

  deployment: {
    fr: { zMin: 8,   zMax: 84,  xMin: 24, xMax: 296 },
    gb: { zMin: 172, zMax: 248, xMin: 24, xMax: 296 },
  },
};

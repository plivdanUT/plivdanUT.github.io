'use strict';
// Hand-authored battlefield: The Ridge at Saint-Aubert ('ridge').
// Plan: dev/MAPS.md §4.1 & dev/maps/ridge.svg, with the 2026-11-23 owner override
// moving La Belle Etoile (+25 paces north) and The Windmill (-26 paces south)
// toward the middle of the field with roads re-run to them.
var FIELDS = FIELDS || {};

FIELDS.ridge = {
  id: 'ridge',
  W: 320,
  H: 256,
  season: 'summer',
  seed: 1815,
  rain: false,
  snow: false,
  defaultGround: 'grass',

  terrain: {
    step: 16,
    // 21 cols (x = 0..320 by 16) x 17 rows (z = 0..256 by 16).
    // Row 0 = South (French rear), Row 16 = North (British rear).
    // Features: French rise (z=48..64, h~8.3), drained central valley (z=112..144, h=2.6..4.8),
    // eastern Windmill spur projecting south to (250, 146, h~11), steep British scarp (z=148..176),
    // high British crest (z=176..192, h=11.6..12.2 with saddle h=9.2 at x=158), and a
    // true reverse slope behind (z=208..248, h=7.4..8.4).
    grid: [
      /* z=  0 */ [5.8, 6.0, 6.2, 6.4, 6.6, 6.8, 6.9, 7.0, 6.8, 6.4, 6.0, 6.4, 6.8, 7.0, 7.0, 6.8, 6.6, 6.4, 6.2, 6.0, 5.8],
      /* z= 16 */ [6.2, 6.4, 6.6, 6.8, 7.0, 7.2, 7.4, 7.5, 7.2, 6.7, 6.3, 6.7, 7.2, 7.5, 7.4, 7.2, 7.0, 6.8, 6.5, 6.2, 6.0],
      /* z= 32 */ [6.6, 6.8, 7.1, 7.4, 7.6, 7.8, 8.0, 8.1, 7.8, 7.2, 6.6, 7.1, 7.7, 8.0, 8.0, 7.8, 7.5, 7.2, 6.8, 6.5, 6.2],
      /* z= 48 */ [6.8, 7.1, 7.5, 7.9, 8.2, 8.4, 8.5, 8.4, 8.0, 7.3, 6.8, 7.3, 7.9, 8.2, 8.3, 8.1, 7.8, 7.4, 7.0, 6.6, 6.3],
      /* z= 64 */ [6.2, 6.5, 7.0, 7.5, 7.8, 8.0, 8.1, 8.0, 7.6, 7.0, 6.5, 7.0, 7.5, 7.8, 7.9, 7.7, 7.4, 7.0, 6.6, 6.2, 5.8],
      /* z= 80 */ [4.8, 5.1, 5.6, 6.0, 6.3, 6.5, 6.5, 6.4, 6.1, 5.8, 5.5, 5.8, 6.1, 6.3, 6.4, 6.4, 6.2, 6.0, 5.6, 5.3, 5.0],
      /* z= 96 */ [3.4, 3.6, 3.9, 4.2, 4.5, 4.7, 4.8, 4.8, 4.7, 4.8, 4.9, 5.0, 5.1, 5.2, 5.4, 5.7, 5.9, 5.8, 5.4, 5.0, 4.6],
      /* z=112 */ [2.6, 2.7, 2.9, 3.1, 3.3, 3.5, 3.7, 3.8, 4.0, 4.3, 4.6, 4.7, 4.8, 4.9, 5.3, 6.1, 6.6, 6.4, 5.7, 5.1, 4.6],
      /* z=128 */ [2.6, 2.7, 2.8, 3.0, 3.2, 3.4, 3.5, 3.6, 3.8, 4.1, 4.4, 4.6, 4.7, 5.0, 6.2, 8.2, 8.6, 8.0, 6.8, 5.8, 5.2],
      /* z=144 */ [3.6, 3.8, 4.0, 4.3, 4.6, 4.7, 4.4, 4.3, 4.4, 4.6, 4.9, 5.1, 5.4, 6.2, 8.0, 10.2, 10.4, 9.6, 8.0, 6.8, 6.0],
      /* z=160 */ [6.4, 6.8, 7.2, 7.6, 7.8, 7.9, 7.8, 7.6, 7.5, 7.4, 7.3, 7.5, 7.9, 8.6, 9.6, 10.6, 10.7, 10.2, 9.2, 8.4, 7.8],
      /* z=176 */ [10.0, 10.6, 11.2, 11.8, 12.1, 12.2, 11.9, 11.4, 10.7, 9.8, 9.2, 9.8, 10.6, 11.2, 11.5, 11.6, 11.6, 11.3, 10.8, 10.2, 9.6],
      /* z=192 */ [9.8, 10.4, 11.0, 11.5, 11.8, 11.8, 11.5, 11.0, 10.4, 9.7, 9.1, 9.6, 10.3, 10.9, 11.2, 11.3, 11.2, 10.9, 10.4, 9.8, 9.2],
      /* z=208 */ [8.0, 8.3, 8.6, 8.8, 8.9, 8.8, 8.6, 8.4, 8.3, 8.1, 8.0, 8.1, 8.3, 8.5, 8.6, 8.6, 8.5, 8.3, 8.1, 7.9, 7.6],
      /* z=224 */ [7.4, 7.6, 7.8, 7.9, 8.0, 7.9, 7.8, 7.7, 7.6, 7.5, 7.4, 7.5, 7.6, 7.7, 7.8, 7.8, 7.7, 7.6, 7.4, 7.2, 7.0],
      /* z=240 */ [7.2, 7.3, 7.5, 7.6, 7.6, 7.6, 7.5, 7.4, 7.3, 7.3, 7.2, 7.3, 7.4, 7.5, 7.5, 7.5, 7.4, 7.3, 7.2, 7.0, 6.8],
      /* z=256 */ [7.2, 7.3, 7.4, 7.5, 7.5, 7.5, 7.4, 7.3, 7.3, 7.2, 7.2, 7.2, 7.3, 7.4, 7.4, 7.4, 7.3, 7.2, 7.1, 7.0, 6.8],
    ],
    knolls: [
      { x: 252, z: 146, h: 0.9, rx: 18, rz: 13, yaw: 0.1 },
    ],
    micro: 0.22,
  },

  waterways: [],
  bridges: [],
  fords: [],

  roads: {
    nodes: {
      south_gate:       [154, -6],
      chaussee_s_ave:   [155, 62],
      belle_etoile_jct: [156, 102],
      ferme_east_jct:   [156, 130],
      ferme_east_gate:  [134, 130],
      ferme_south_gate: [114, 110],
      quatre_vents:     [64, 160],
      west_valley_exit: [-6, 150],
      crest_west:       [-6, 168],
      crest_mid_w:      [114, 168],
      ridge_x:          [158, 173],
      crest_mid_e:      [206, 168],
      crest_spur_jct:   [244, 165],
      crest_east:       [326, 160],
      windmill_fork:    [240, 140],
      east_valley_jct:  [218, 118],
      east_exit:        [326, 110],
      north_gate:       [162, 262],
    },
    segments: [
      // Chaussee de Saint-Aubert (paved high road)
      { id: 'chaussee_s1', from: 'south_gate', to: 'chaussee_s_ave', via: [[154, 28]], kind: 'highroad', width: 2.9, verge: 1.8 },
      {
        id: 'chaussee_s2', from: 'chaussee_s_ave', to: 'belle_etoile_jct', kind: 'highroad', width: 2.9, verge: 1.8,
        edges: {
          left:  { kind: 'poplar', spacing: 14, offset: 5.4 },
          right: { kind: 'poplar', spacing: 14, offset: 5.4 },
        },
      },
      { id: 'chaussee_m1', from: 'belle_etoile_jct', to: 'ferme_east_jct', kind: 'highroad', width: 2.9, verge: 1.8 },
      { id: 'chaussee_m2', from: 'ferme_east_jct', to: 'ridge_x', via: [[157, 152]], kind: 'highroad', width: 2.9, verge: 1.8 },
      { id: 'chaussee_n',  from: 'ridge_x', to: 'north_gate', via: [[160, 218]], kind: 'highroad', width: 2.9, verge: 1.8 },

      // Saint-Aubert Sunken Crest Lane
      { id: 'crest_w1', from: 'crest_west',     to: 'quatre_vents',   via: [[28, 164]], kind: 'sunken', width: 2.1, verge: 1.6, sunken: true },
      { id: 'crest_w2', from: 'quatre_vents',   to: 'crest_mid_w',    kind: 'sunken', width: 2.1, verge: 1.6, sunken: true },
      { id: 'crest_w3', from: 'crest_mid_w',    to: 'ridge_x',        kind: 'sunken', width: 2.1, verge: 1.6, sunken: true },
      { id: 'crest_e1', from: 'ridge_x',        to: 'crest_mid_e',    kind: 'sunken', width: 2.1, verge: 1.6, sunken: true },
      { id: 'crest_e2', from: 'crest_mid_e',    to: 'crest_spur_jct', kind: 'sunken', width: 2.1, verge: 1.6, sunken: true },
      { id: 'crest_e3', from: 'crest_spur_jct', to: 'crest_east',     via: [[284, 162]], kind: 'sunken', width: 2.1, verge: 1.6, sunken: true },

      // West Valley Lane (Chaussee -> Ferme du Roi south gate -> around orchard -> Les Quatre Vents -> West edge)
      { id: 'west_lane_1', from: 'belle_etoile_jct', to: 'ferme_south_gate', via: [[136, 108]], kind: 'lane', width: 2.1, verge: 1.5 },
      { id: 'west_lane_2', from: 'ferme_south_gate', to: 'quatre_vents', via: [[84, 111], [58, 122], [56, 144]], kind: 'lane', width: 2.1, verge: 1.5 },
      { id: 'west_lane_3', from: 'quatre_vents', to: 'west_valley_exit', via: [[28, 155]], kind: 'lane', width: 2.1, verge: 1.5 },

      // Ferme du Roi East Courtyard Drive
      { id: 'ferme_drive', from: 'ferme_east_gate', to: 'ferme_east_jct', kind: 'track', width: 1.8, verge: 1.2 },

      // East Mill Lane & Windmill Spur Road (La Belle Etoile -> East Valley -> Windmill Fork -> Crest Lane)
      { id: 'east_lane_s',     from: 'belle_etoile_jct', to: 'east_valley_jct', via: [[190, 104]], kind: 'lane', width: 2.0, verge: 1.5 },
      { id: 'east_lane_n',     from: 'east_valley_jct',  to: 'windmill_fork',   via: [[230, 128]], kind: 'lane', width: 1.9, verge: 1.4 },
      { id: 'windmill_spur_n', from: 'windmill_fork',    to: 'crest_spur_jct',  kind: 'lane', width: 1.9, verge: 1.4 },
      { id: 'east_lane_exit',  from: 'east_valley_jct',  to: 'east_exit',       via: [[272, 114]], kind: 'track', width: 1.6, verge: 1.2 },
    ],
  },

  // Explicit agricultural parcels (rasterized in order)
  fields: [
    // French rise firm pasture & meadow
    { id: 'fr_rise_w', pts: [[0, 0], [152, 0], [152, 64], [0, 64]], use: 'grass', furrow: 0.0, rocks: 3, bushes: 4 },
    { id: 'fr_rise_e', pts: [[158, 0], [320, 0], [320, 64], [158, 64]], use: 'grass', furrow: 0.0, rocks: 3, bushes: 4 },

    // South-west & south-east lower rise arable
    { id: 'sw_wheat',    pts: [[34, 64], [152, 64], [152, 108], [34, 112]], use: 'wheat', furrow: 0.08, stooks: 14 },
    { id: 'se_wheat',    pts: [[158, 64], [250, 64], [244, 112], [158, 104]], use: 'wheat', furrow: 0.12, stooks: 12 },
    { id: 'se_plough',   pts: [[244, 64], [286, 64], [286, 114], [218, 118], [244, 104]], use: 'plough', furrow: 0.05, rocks: 3 },
    { id: 'far_e_past',  pts: [[286, 94], [320, 94], [320, 160], [274, 162], [274, 114]], use: 'meadow', furrow: 0.0, bushes: 5, rocks: 3 },

    // Central valley arable & meadow closes around Ferme du Roi
    { id: 'w_close',     pts: [[34, 112], [62, 112], [62, 152], [34, 152]], use: 'meadow', furrow: 0.0, bushes: 4 },
    { id: 'ferme_n_wht', pts: [[64, 148], [154, 148], [154, 170], [70, 164]], use: 'wheat', furrow: 0.04, stooks: 10 },
    { id: 'mid_e_plgh',  pts: [[160, 124], [234, 124], [234, 144], [160, 144]], use: 'plough', furrow: 0.02, rocks: 4 },
    { id: 'mid_e_wht',   pts: [[160, 144], [238, 144], [238, 166], [160, 170]], use: 'wheat', furrow: 0.06, stooks: 10 },
    { id: 'spur_grass',  pts: [[234, 126], [286, 126], [286, 166], [234, 166]], use: 'grass', furrow: 0.0, rocks: 5, bushes: 4 },

    // Western flank meadows near Les Quatre Vents
    { id: 'qv_meadow_w', pts: [[0, 136], [56, 136], [56, 170], [0, 170]], use: 'meadow', furrow: 0.0, bushes: 4, rocks: 2 },
    { id: 'sw_tall',     pts: [[0, 64], [34, 64], [34, 86], [0, 86]], use: 'tall', furrow: 0.0, bushes: 3 },

    // British ridge crest pasture & stony brows
    { id: 'gb_crest_w',  pts: [[0, 168], [156, 172], [156, 206], [0, 206]], use: 'grass', furrow: 0.0, rocks: 8, bushes: 5 },
    { id: 'gb_crest_e',  pts: [[162, 172], [320, 160], [320, 206], [162, 206]], use: 'grass', furrow: 0.0, rocks: 8, bushes: 5 },

    // Reverse slope fields behind the British ridge (gently angled parcel boundaries)
    { id: 'gb_rev_w',    pts: [[0, 206], [116, 202], [118, 256], [0, 256]], use: 'meadow', furrow: 0.05, bushes: 3 },
    { id: 'gb_rev_c',    pts: [[116, 202], [198, 204], [196, 256], [118, 256]], use: 'grass', furrow: 0.0 },
    { id: 'gb_rev_e',    pts: [[198, 204], [295, 198], [296, 256], [196, 256]], use: 'plough', furrow: 0.06, rocks: 3 },
  ],

  yards: [
    // Ferme du Roi walled courtyard
    { id: 'ferme_yard', pts: [[94, 116], [134, 116], [134, 148], [94, 148]], terrace: true, apron: 8 },
    // La Belle Etoile coaching inn yard (shifted +25 paces north)
    { id: 'inn_yard',   pts: [[162, 107], [186, 107], [186, 125], [162, 125]], terrace: true, apron: 7 },
    // The Windmill yard & paddock (shifted -26 paces south)
    { id: 'mill_yard',  pts: [[245, 138], [270, 138], [270, 154], [245, 154]], terrace: true, apron: 7 },
    // Les Quatre Vents hamlet street turnouts
    { id: 'qv_yard_n',  pts: [[46, 166], [82, 166], [82, 175], [46, 175]], terrace: false },
    { id: 'qv_yard_se', pts: [[68, 148], [84, 148], [84, 157], [68, 157]], terrace: false },
    { id: 'qv_yard_sw', pts: [[36, 145], [48, 145], [48, 154], [36, 154]], terrace: false },
  ],

  buildings: [
    // Ferme du Roi (114, 132)
    { id: 'ferme_house', type: 'farmhouse',  x: 111,   z: 142.5, yaw: Math.PI,      place: 'Ferme du Roi' },
    { id: 'ferme_sbarn', type: 'stone_barn', x: 99,    z: 130,   yaw: Math.PI / 2,  place: 'Ferme du Roi' },
    { id: 'ferme_ebarn', type: 'barn',       x: 129,   z: 140,   yaw: -Math.PI / 2, place: 'Ferme du Roi' },
    { id: 'ferme_cot',   type: 'cottage2',   x: 126,   z: 121,   yaw: 0,            place: 'Ferme du Roi' },
    { id: 'ferme_dove',  type: 'dovecote',   x: 98.5,  z: 143.5, yaw: 0,            place: 'Ferme du Roi', noGarrison: true },

    // La Belle Etoile (shifted north to z=113)
    { id: 'inn_house',   type: 'cottage3',   x: 168,   z: 120,   yaw: Math.PI,      place: 'La Belle Etoile' },
    { id: 'inn_barn',    type: 'barn',       x: 181,   z: 115,   yaw: -Math.PI / 2, place: 'La Belle Etoile' },

    // The Windmill (shifted south to z=146)
    { id: 'windmill',    type: 'millbase',   x: 251,   z: 146,   yaw: 0.45,         place: 'The Windmill', noGarrison: true },
    { id: 'miller_cot',  type: 'cottage2',   x: 264,   z: 148,   yaw: Math.PI,      place: 'The Windmill' },

    // Les Quatre Vents (64, 160)
    { id: 'qv_nw',       type: 'cottage',    x: 52,    z: 170,   yaw: Math.PI,      place: 'Les Quatre Vents' },
    { id: 'qv_ne',       type: 'cottage2',   x: 76,    z: 170,   yaw: Math.PI,      place: 'Les Quatre Vents' },
    { id: 'qv_sw',       type: 'cottage3',   x: 42,    z: 149,   yaw: 0,            place: 'Les Quatre Vents' },
    { id: 'qv_se',       type: 'barn',       x: 76,    z: 152,   yaw: 0,            place: 'Les Quatre Vents' },
  ],

  barriers: [
    // Ferme du Roi courtyard stone walls with 3 wide gates (south, east, north)
    { id: 'ferme_s_wall', kind: 'wall', pts: [[94, 116], [134, 116]], gates: [{ x: 114, z: 116, width: 7.0, style: 'posts' }] },
    { id: 'ferme_n_wall', kind: 'wall', pts: [[94, 148], [134, 148]], gates: [{ x: 122, z: 148, width: 7.0, style: 'posts' }] },
    { id: 'ferme_w_wall', kind: 'wall', pts: [[94, 116], [94, 148]],  gates: [{ x: 94, z: 121, width: 5.5, style: 'posts' }] },
    { id: 'ferme_e_wall', kind: 'wall', pts: [[134, 116], [134, 148]], gates: [{ x: 134, z: 130, width: 7.0, style: 'posts' }] },

    // Ferme du Roi orchard hedgerow enclosure (west & north edges with wide gates)
    { id: 'orch_w_hedge', kind: 'hedge', pts: [[64, 120], [64, 146]], gates: [{ x: 64, z: 133, width: 6.5, style: 'lane_gate' }] },
    { id: 'orch_n_hedge', kind: 'hedge', pts: [[64, 146], [91, 146]], gates: [{ x: 78, z: 146, width: 6.5, style: 'lane_gate' }] },

    // Saint-Aubert Sunken Crest Lane hedges (hedge_bank with explicit lane_gate openings)
    { id: 'crest_w1_hn', kind: 'hedge_bank', pts: [[6, 172], [38, 168]], gates: [{ x: 22, z: 170, width: 6.5, style: 'lane_gate' }] },
    { id: 'crest_w1_hs', kind: 'hedge_bank', pts: [[6, 162], [34, 159]], gates: [{ x: 20, z: 160.5, width: 6.5, style: 'lane_gate' }] },

    {
      id: 'crest_wc_hn', kind: 'hedge_bank', pts: [[86, 169], [114, 173], [148, 177]],
      gates: [{ x: 114, z: 173, width: 7.0, style: 'lane_gate' }],
    },
    {
      id: 'crest_wc_hs', kind: 'hedge_bank', pts: [[86, 159], [114, 163], [148, 167]],
      gates: [{ x: 104, z: 161.6, width: 6.5, style: 'lane_gate' }, { x: 134, z: 165.4, width: 6.5, style: 'lane_gate' }],
    },

    {
      id: 'crest_ec_hn', kind: 'hedge_bank', pts: [[168, 177], [206, 173], [234, 170]],
      gates: [{ x: 206, z: 173, width: 7.0, style: 'lane_gate' }],
    },
    {
      id: 'crest_ec_hs', kind: 'hedge_bank', pts: [[168, 167], [206, 163], [234, 160]],
      gates: [{ x: 190, z: 164.7, width: 6.5, style: 'lane_gate' }, { x: 220, z: 161.5, width: 6.5, style: 'lane_gate' }],
    },

    { id: 'crest_e3_hn', kind: 'hedge_bank', pts: [[254, 169], [314, 165]], gates: [{ x: 284, z: 167, width: 6.5, style: 'lane_gate' }] },
    { id: 'crest_e3_hs', kind: 'hedge_bank', pts: [[254, 159], [314, 155]], gates: [{ x: 284, z: 157, width: 6.5, style: 'lane_gate' }] },

    // Mid-valley east field hedge (gives skirmisher/line cover between La Belle Etoile & Windmill)
    { id: 'east_mid_hedge', kind: 'hedge', pts: [[166, 138], [226, 138]], gates: [{ x: 196, z: 138, width: 7.0, style: 'lane_gate' }] },

    // La Belle Etoile back yard fence (open onto roads to west & south)
    { id: 'inn_fence_n', kind: 'fence', pts: [[163, 126], [186, 126]], gates: [{ x: 175, z: 126, width: 6.0, style: 'open' }] },
    { id: 'inn_fence_e', kind: 'fence', pts: [[186, 108], [186, 126]], gates: [] },

    // The Windmill paddock fence (open onto Windmill Fork to west)
    { id: 'mill_fence', kind: 'fence', pts: [[250, 137], [272, 137], [272, 154]], gates: [] },

    // Les Quatre Vents garden hedges behind the north cottages
    { id: 'qv_garden_n', kind: 'hedge', pts: [[45, 177], [83, 177]], gates: [{ x: 64, z: 177, width: 6.5, style: 'open' }] },
  ],

  woods: [
    // Bois de l'Ouest (western valley flank, clear of FR deployment & roads)
    { id: 'bois_ouest',       pts: [[0, 84], [32, 86], [34, 128], [22, 136], [0, 136]], spacing: 4.6, oak: 0.65, bushes: 0.28 },
    // Bosquet d'Est (south-eastern flank, clear of FR cav & battery)
    { id: 'bosquet_est',      pts: [[286, 56], [320, 56], [320, 96], [290, 94], [284, 76]], spacing: 4.6, oak: 0.60, bushes: 0.28 },
    // Bois de Saint-Aubert (north-eastern flank, clear of GB cav at x=278)
    { id: 'bois_saint_aubert', pts: [[296, 192], [320, 192], [320, 244], [298, 242], [295, 216]], spacing: 4.6, oak: 0.68, bushes: 0.26 },
  ],

  orchards: [
    // Ferme du Roi apple orchard (aligned 4x5 rows immediately west of the farm)
    { id: 'ferme_orch', pts: [[66, 122], [91, 122], [91, 144], [66, 144]], origin: [69, 125], yaw: 0, sx: 5.5, sz: 5.5 },
  ],

  trees: [
    // Landmark oaks & hamlet garden fruit trees
    { kind: 'oak',   x: 147, z: 136, variant: 2 },
    { kind: 'oak',   x: 243, z: 120, variant: 1 },
    { kind: 'oak',   x: 42,  z: 184, variant: 0 },
    { kind: 'beech', x: 276, z: 172, variant: 1 },
    { kind: 'apple', x: 50,  z: 174.5, variant: 0 },
    { kind: 'apple', x: 78,  z: 174.5, variant: 2 },
    { kind: 'apple', x: 40,  z: 142, variant: 1 },
  ],

  props: [
    // Ferme du Roi courtyard props
    { kind: 'well',     x: 112, z: 127, yaw: 0,   solid: true },
    { kind: 'cart',     x: 121, z: 131, yaw: 0.6, solid: true },
    { kind: 'hay',      x: 106, z: 121, yaw: 0,   solid: true },
    { kind: 'hay',      x: 101, z: 120, yaw: 0.4, solid: true },

    // La Belle Etoile props & roadside landmarks
    { kind: 'well',     x: 174, z: 122, yaw: 0,   solid: true },
    { kind: 'cart',     x: 165, z: 111, yaw: 0.8, solid: true },
    { kind: 'hay',      x: 183, z: 123, yaw: 0.2, solid: true },
    { kind: 'inn_sign', x: 161, z: 112, yaw: Math.PI },
    { kind: 'calvary',  x: 149, z: 106, yaw: 0 },

    // The Windmill & crossroads props
    { kind: 'cart',     x: 258, z: 141, yaw: 1.1, solid: true },
    { kind: 'signpost', x: 235, z: 144, yaw: 0.4 },
    { kind: 'signpost', x: 163, z: 178, yaw: 0.2 },
    { kind: 'signpost', x: 68,  z: 155, yaw: -0.3 },

    // Stony crest & valley micro-cover for skirmishers (B26)
    { kind: 'rock', x: 128, z: 164 },
    { kind: 'rock', x: 135, z: 166 },
    { kind: 'rock', x: 184, z: 164 },
    { kind: 'rock', x: 228, z: 148 },
    { kind: 'rock', x: 232, z: 134 },
    { kind: 'rock', x: 88,  z: 152 },
  ],

  objectives: [
    { x: 114, z: 132, name: 'Ferme du Roi',    r: 18 },
    { x: 172, z: 113, name: 'La Belle Etoile', r: 18 },
    { x: 240, z: 140, name: 'The Windmill',    r: 18 },
  ],

  deployment: {
    fr: { zMin: 8,   zMax: 84,  xMin: 24, xMax: 296 },
    gb: { zMin: 172, zMax: 248, xMin: 24, xMax: 296 },
  },
};

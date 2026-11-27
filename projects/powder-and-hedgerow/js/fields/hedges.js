'use strict';
// Hand-authored battlefield: The Hedges of Kerval ('hedges').
// Plan: dev/MAPS.md §4.3 & dev/maps/hedges.svg, with Breton hedge_bank talus lines,
// sunken lanes skirting AROUND Ty Coz's walled yard, the parish village of Kerval round
// its church and crossroads, and the owner's north-south brook, turning watermill,
// single-arch brook bridge, two fords and riverside willows at Le Moulin Bas.
var FIELDS = FIELDS || {};

FIELDS.hedges = {
  id: 'hedges',
  W: 320,
  H: 256,
  season: 'evening',
  seed: 4113,
  rain: false,
  snow: false,
  defaultGround: 'grass',

  terrain: {
    step: 16,
    // 21 cols (x = 0..320 by 16) x 17 rows (z = 0..256 by 16).
    // Row 0 = South (French rear), Row 16 = North (British rear).
    // Western & central Breton bocage plateau (h=6.4..8.8) crowning gently under Ty Coz
    // (75, 108, h~8.4) and Kerval (162, 132, h~8.7), sloping cleanly east into the
    // Ruisseau de Kerval millstream valley (x=240..256), which runs downhill north to south
    // (valley floor 3.2 -> 1.1) before rising to a modest eastern bench (x=288..320, h=5.0..6.8).
    grid: [
      /* z=  0 */ [5.8, 6.0, 6.2, 6.3, 6.4, 6.5, 6.5, 6.4, 6.3, 6.2, 6.1, 5.8, 5.2, 4.2, 2.8, 1.4, 1.1, 2.6, 4.4, 5.0, 5.2],
      /* z= 16 */ [6.0, 6.2, 6.4, 6.5, 6.6, 6.7, 6.7, 6.6, 6.5, 6.4, 6.3, 6.0, 5.4, 4.3, 2.9, 1.5, 1.2, 2.7, 4.5, 5.1, 5.3],
      /* z= 32 */ [6.2, 6.4, 6.6, 6.8, 6.9, 7.0, 7.0, 6.9, 6.8, 6.7, 6.6, 6.3, 5.6, 4.5, 3.0, 1.6, 1.2, 2.8, 4.6, 5.3, 5.5],
      /* z= 48 */ [6.4, 6.6, 6.9, 7.1, 7.2, 7.3, 7.3, 7.2, 7.1, 7.0, 6.9, 6.6, 5.9, 4.7, 3.1, 1.7, 1.3, 2.9, 4.7, 5.4, 5.6],
      /* z= 64 */ [6.6, 6.9, 7.2, 7.4, 7.6, 7.6, 7.6, 7.5, 7.4, 7.3, 7.2, 6.9, 6.1, 4.8, 3.2, 1.8, 1.4, 3.0, 4.8, 5.6, 5.8],
      /* z= 80 */ [6.8, 7.1, 7.5, 7.8, 8.0, 8.0, 7.9, 7.8, 7.7, 7.7, 7.6, 7.2, 6.3, 4.9, 3.3, 1.8, 1.4, 3.1, 4.9, 5.7, 5.9],
      /* z= 96 */ [7.0, 7.3, 7.7, 8.1, 8.3, 8.3, 8.2, 8.0, 8.0, 8.0, 8.0, 7.5, 6.5, 5.0, 3.3, 1.7, 1.4, 3.0, 4.9, 5.8, 6.0],
      /* z=112 */ [7.1, 7.4, 7.8, 8.2, 8.4, 8.4, 8.2, 8.1, 8.2, 8.3, 8.4, 7.8, 6.7, 5.0, 3.2, 1.6, 1.4, 2.8, 4.8, 5.8, 6.1],
      /* z=128 */ [7.1, 7.4, 7.7, 8.0, 8.2, 8.2, 8.1, 8.1, 8.3, 8.6, 8.7, 8.1, 6.9, 5.0, 3.1, 1.3, 0.9, 1.6, 4.0, 5.6, 6.1],
      /* z=144 */ [7.0, 7.3, 7.6, 7.9, 8.0, 8.0, 8.0, 8.1, 8.4, 8.7, 8.7, 8.1, 6.9, 5.1, 3.2, 1.3, 0.9, 1.6, 4.1, 5.7, 6.2],
      /* z=160 */ [6.9, 7.2, 7.5, 7.7, 7.9, 7.9, 7.9, 8.0, 8.2, 8.4, 8.4, 7.9, 6.8, 5.2, 3.4, 1.5, 1.1, 1.9, 4.4, 5.8, 6.3],
      /* z=176 */ [6.8, 7.0, 7.3, 7.5, 7.7, 7.7, 7.7, 7.8, 7.9, 8.0, 8.0, 7.6, 6.7, 5.3, 3.6, 2.1, 2.0, 3.4, 5.2, 6.1, 6.4],
      /* z=192 */ [6.6, 6.8, 7.1, 7.3, 7.4, 7.5, 7.5, 7.5, 7.6, 7.6, 7.6, 7.3, 6.5, 5.3, 3.8, 2.4, 2.3, 3.8, 5.4, 6.3, 6.6],
      /* z=208 */ [6.4, 6.6, 6.9, 7.1, 7.2, 7.3, 7.3, 7.3, 7.3, 7.3, 7.3, 7.0, 6.4, 5.3, 4.0, 2.7, 2.6, 4.1, 5.6, 6.4, 6.7],
      /* z=224 */ [6.3, 6.5, 6.7, 6.9, 7.0, 7.1, 7.1, 7.1, 7.1, 7.1, 7.1, 6.8, 6.3, 5.3, 4.2, 2.9, 2.8, 4.3, 5.8, 6.5, 6.8],
      /* z=240 */ [6.2, 6.4, 6.6, 6.8, 6.9, 7.0, 7.0, 7.0, 7.0, 7.0, 7.0, 6.7, 6.2, 5.4, 4.3, 3.1, 3.0, 4.5, 5.9, 6.6, 6.9],
      /* z=256 */ [6.2, 6.4, 6.6, 6.7, 6.8, 6.9, 6.9, 6.9, 6.9, 6.9, 6.9, 6.6, 6.2, 5.4, 4.4, 3.3, 3.2, 4.6, 6.0, 6.7, 7.0],
    ],
    knolls: [],
    micro: 0.16,
  },

  waterways: [
    {
      // Ruisseau de Kerval: small wadeable Breton brook running downhill north-south
      // cleanly between both armies' infantry lines and eastern cavalry wings.
      id: 'kerval_brook',
      kind: 'brook',
      pts: [
        [255, 262], [254, 228], [253, 194], [250, 168],
        [248.2, 152], [248.2, 141], [246, 130],
        [247.5, 112], [251, 86], [255, 52], [256, -6],
      ],
      width: 2.4,
      depth: 1.7,
      bankWidth: 8,
      meadowWidth: 22,
    },
  ],

  bridges: [
    // Compact single-arch humped granite brook bridge beside Le Moulin Bas
    { kind: 'brook', x: 246, z: 130, yaw: 0, waterway: 'kerval_brook', road: 'ew_bridge' },
  ],

  fords: [
    // Shallow gravel brook fords north and south of Le Moulin Bas
    { x: 251, z: 86,  width: 7.5, waterway: 'kerval_brook', road: 'mill_s_ford', markers: true },
    { x: 253, z: 194, width: 7.5, waterway: 'kerval_brook', road: 'mill_n_ford', markers: true },
  ],

  roads: {
    nodes: {
      // Map-edge portals
      west_portal:     [-6, 120],
      east_portal:     [326, 136],
      south_portal:    [168, -6],
      north_portal:    [154, 262],
      ne_portal:       [326, 184],

      // East-West Sunken Lane (skirts AROUND the north side of Ty Coz's walled yard)
      ty_coz_nw:       [54, 129],
      ty_coz_n:        [81.5, 129.5],
      kerval_x:        [162, 132],
      brook_bridge_w:  [232, 130],
      moulin_jct:      [264, 130],
      moulin_e_jct:    [279, 132],

      // North-South Sunken Lane
      ns_south_jct:    [165, 68],
      ns_north_jct:    [158, 196],

      // Ty Coz South & North Farm Lanes (never entering or cutting through the walled courtyard)
      ty_coz_s:        [75, 89],
      ty_coz_sw_bend:  [25, 95],
      ty_coz_ngate:    [81.5, 123],
      ty_coz_sgate:    [75, 93],

      // Mill Valley Track & Fords
      s_ford_w:        [242, 86],
      s_ford_e:        [260, 86],
      n_ford_e:        [263, 194],
      n_ford_w:        [243, 194],
    },
    segments: [
      // Chemin de Kerval (East-West Sunken Lane)
      { id: 'ew_w1',      from: 'west_portal',    to: 'ty_coz_nw',      via: [[24, 124]], kind: 'sunken', width: 2.1, verge: 1.5, sunken: true },
      { id: 'ew_w2',      from: 'ty_coz_nw',      to: 'ty_coz_n',       kind: 'sunken', width: 2.1, verge: 1.5, sunken: true },
      { id: 'ew_wc',      from: 'ty_coz_n',       to: 'kerval_x',       via: [[120, 130]], kind: 'sunken', width: 2.1, verge: 1.5, sunken: true },
      { id: 'ew_ec',      from: 'kerval_x',       to: 'brook_bridge_w', via: [[202, 131]], kind: 'sunken', width: 2.1, verge: 1.5, sunken: true },
      // Straight level lane over the brook bridge & past Le Moulin Bas south gate
      { id: 'ew_bridge',  from: 'brook_bridge_w', to: 'moulin_jct',     via: [[240, 130], [246, 130], [252, 130]], kind: 'lane', width: 2.0, verge: 1.4 },
      { id: 'ew_e1',      from: 'moulin_jct',     to: 'moulin_e_jct',   kind: 'lane',   width: 2.0, verge: 1.4 },
      { id: 'ew_e2',      from: 'moulin_e_jct',   to: 'east_portal',    via: [[304, 134]], kind: 'sunken', width: 2.0, verge: 1.4, sunken: true },

      // North-South Sunken Lane
      { id: 'ns_s1',      from: 'south_portal',   to: 'ns_south_jct',   via: [[167, 32]], kind: 'sunken', width: 2.1, verge: 1.5, sunken: true },
      { id: 'ns_s2',      from: 'ns_south_jct',   to: 'kerval_x',       via: [[164, 100]], kind: 'sunken', width: 2.1, verge: 1.5, sunken: true },
      { id: 'ns_n1',      from: 'kerval_x',       to: 'ns_north_jct',   via: [[160, 164]], kind: 'sunken', width: 2.1, verge: 1.5, sunken: true },
      { id: 'ns_n2',      from: 'ns_north_jct',   to: 'north_portal',   via: [[156, 228]], kind: 'sunken', width: 2.1, verge: 1.5, sunken: true },

      // Ty Coz Farm Lanes & short gate drives (going AROUND Ty Coz, never through its yard)
      { id: 'ty_s_lane',  from: 'ns_south_jct',   to: 'ty_coz_s',       via: [[118, 79]], kind: 'lane', width: 1.8, verge: 1.3 },
      { id: 'ty_sw_loop', from: 'ty_coz_s',       to: 'ty_coz_sw_bend', via: [[52, 92]], kind: 'track', width: 1.6, verge: 1.1 },
      { id: 'ty_w_loop',  from: 'ty_coz_sw_bend', to: 'ty_coz_nw',      via: [[24, 118], [30, 127]], kind: 'track', width: 1.6, verge: 1.1 },
      { id: 'ty_n_drive', from: 'ty_coz_n',       to: 'ty_coz_ngate',   kind: 'track', width: 1.6, verge: 1.0 },
      { id: 'ty_s_drive', from: 'ty_coz_s',       to: 'ty_coz_sgate',   kind: 'track', width: 1.6, verge: 1.0 },
      { id: 'ty_n_lane',  from: 'ty_coz_nw',      to: 'ns_north_jct',   via: [[74, 164], [116, 184]], kind: 'lane', width: 1.8, verge: 1.3 },

      // Mill Valley Track (with South & North Fords, skirting east of Le Moulin Bas yard)
      { id: 'mill_s_w',   from: 'ns_south_jct',   to: 's_ford_w',       via: [[208, 75]], kind: 'track', width: 1.6, verge: 1.1 },
      { id: 'mill_s_ford', from: 's_ford_w',      to: 's_ford_e',       via: [[251, 86]], kind: 'track', width: 1.6, verge: 1.1 },
      { id: 'mill_e_s',   from: 's_ford_e',       to: 'moulin_jct',     via: [[264, 108]], kind: 'track', width: 1.6, verge: 1.1 },
      { id: 'mill_e_n',   from: 'moulin_e_jct',   to: 'n_ford_e',       via: [[279, 164]], kind: 'track', width: 1.6, verge: 1.1 },
      { id: 'mill_n_ford', from: 'n_ford_e',      to: 'n_ford_w',       via: [[253, 194]], kind: 'track', width: 1.6, verge: 1.1 },
      { id: 'mill_n_w',   from: 'n_ford_w',       to: 'ns_north_jct',   via: [[202, 195]], kind: 'track', width: 1.6, verge: 1.1 },
      { id: 'mill_ne_ex', from: 'n_ford_e',       to: 'ne_portal',      via: [[294, 188]], kind: 'track', width: 1.6, verge: 1.1 },
    ],
  },

  // 24 hand-made irregular Breton bocage closes (z = 58..198) + open deployment pastures
  // and eastern water meadows along Ruisseau de Kerval.
  fields: [
    // Southern (French) deployment pastures (wide, clean ground)
    { id: 'fr_past_w',  pts: [[0, 0],   [167, 0],  [166, 59], [0, 59]],  use: 'grass',  furrow: 0.0, rocks: 3, bushes: 4 },
    { id: 'fr_past_e',  pts: [[167, 0], [244, 0],  [240, 59], [166, 59]], use: 'meadow', furrow: 0.0, rocks: 3, bushes: 4 },
    { id: 'fr_far_e',   pts: [[266, 0], [320, 0],  [320, 58], [264, 58]], use: 'grass',  furrow: 0.0, rocks: 2, bushes: 3 },

    // Southern bocage band (z = 59..88): 6 irregular closes
    { id: 'c_sw_1',     pts: [[0, 59],   [42, 59],  [42, 92],  [0, 92]],   use: 'tall',   furrow: 0.0,  bushes: 4 },
    { id: 'c_sw_2',     pts: [[42, 59],  [86, 59],  [86, 88],  [42, 88]],  use: 'wheat',  furrow: 0.06, stooks: 8 },
    { id: 'c_sw_3',     pts: [[86, 59],  [134, 59], [134, 88], [86, 88]],  use: 'plough', furrow: 0.04, rocks: 4 },
    { id: 'c_sc_4',     pts: [[134, 59], [165, 59], [164, 92], [134, 92]], use: 'meadow', furrow: 0.0,  bushes: 3 },
    { id: 'c_se_5',     pts: [[166, 59], [206, 59], [206, 94], [164, 94]], use: 'wheat',  furrow: 0.10, stooks: 8 },
    { id: 'c_se_6',     pts: [[206, 59], [238, 59], [236, 94], [206, 94]], use: 'tall',   furrow: 0.0,  bushes: 4 },

    // Mid-south bocage band (z = 88..129): 5 closes flanking Ty Coz & south of Kerval
    { id: 'c_mw_1',     pts: [[0, 92],   [32, 92],  [32, 125], [0, 125]],   use: 'meadow', furrow: 0.0,  bushes: 3, rocks: 2 },
    { id: 'c_mc_2',     pts: [[94, 88],  [134, 88], [134, 128], [94, 128]], use: 'tall',   furrow: 0.0,  bushes: 4, rocks: 3 },
    { id: 'c_mc_3',     pts: [[134, 92], [163, 92], [162, 122], [134, 122]], use: 'wheat', furrow: 0.05, stooks: 6 },
    { id: 'c_me_4',     pts: [[165, 94], [204, 94], [204, 129], [165, 129]], use: 'plough', furrow: 0.08, rocks: 4 },
    { id: 'c_me_5',     pts: [[204, 94], [236, 94], [234, 128], [204, 128]], use: 'meadow', furrow: 0.0,  bushes: 4 },

    // Mid-north bocage band (z = 131..168): 6 closes between sunken lane and north closes
    { id: 'c_nw_1',     pts: [[0, 126],  [44, 128], [44, 166], [0, 166]],   use: 'wheat',  furrow: 0.05, stooks: 8 },
    { id: 'c_nw_2',     pts: [[44, 130], [88, 131], [88, 168], [44, 168]],  use: 'plough', furrow: 0.03, rocks: 4 },
    { id: 'c_nc_3',     pts: [[88, 131], [134, 132], [134, 168], [88, 168]], use: 'tall',  furrow: 0.0,  bushes: 5, rocks: 2 },
    { id: 'c_nc_4',     pts: [[134, 156], [160, 156], [160, 168], [134, 168]], use: 'meadow', furrow: 0.0, bushes: 2 },
    { id: 'c_ne_5',     pts: [[176, 132], [206, 132], [206, 168], [176, 168]], use: 'wheat', furrow: 0.09, stooks: 8 },
    { id: 'c_ne_6',     pts: [[206, 132], [236, 132], [238, 168], [206, 168]], use: 'meadow', furrow: 0.0, bushes: 4 },

    // Northern bocage band (z = 168..198): 5 closes (cleanly framing British skirmishers & guns)
    { id: 'c_nnw_1',    pts: [[40, 168], [88, 168],  [88, 198], [40, 198]],  use: 'meadow', furrow: 0.0,  bushes: 4 },
    { id: 'c_nnc_2',    pts: [[88, 168], [134, 168], [134, 198], [88, 198]], use: 'wheat',  furrow: 0.04, stooks: 8 },
    { id: 'c_nnc_3',    pts: [[134, 168], [159, 168], [158, 198], [134, 198]], use: 'plough', furrow: 0.06, rocks: 3 },
    { id: 'c_nne_4',    pts: [[161, 168], [206, 168], [206, 198], [160, 198]], use: 'tall',   furrow: 0.0,  bushes: 4 },
    { id: 'c_nne_5',    pts: [[206, 168], [240, 168], [240, 198], [206, 198]], use: 'meadow', furrow: 0.0,  bushes: 4 },

    // Ruisseau de Kerval water meadows & eastern bank closes (aligned cleanly along tracks & hedges)
    { id: 'brook_mead', pts: [[238, 0],  [274, 0],  [274, 132], [279, 132], [279, 194], [268, 256], [240, 256]], use: 'meadow', furrow: 0.0,  bushes: 6, rocks: 3 },
    { id: 'east_c_1',   pts: [[274, 96], [320, 96], [320, 134], [274, 134]], use: 'wheat',  furrow: 0.06, stooks: 9 },
    { id: 'east_c_2',   pts: [[279, 158], [320, 158], [320, 196], [279, 196]], use: 'plough', furrow: 0.05, rocks: 4 },

    // Northern (British) deployment pastures (wide, clean ground)
    { id: 'gb_past_w',  pts: [[0, 198],   [157, 198], [154, 256], [0, 256]],   use: 'grass',  furrow: 0.0, rocks: 3, bushes: 4 },
    { id: 'gb_past_e',  pts: [[157, 198], [242, 198], [244, 256], [154, 256]], use: 'meadow', furrow: 0.0, rocks: 3, bushes: 4 },
    { id: 'gb_far_e',   pts: [[268, 196], [320, 196], [320, 256], [268, 256]], use: 'grass',  furrow: 0.0, rocks: 2, bushes: 3 },

    // Worn gravel/earth threshold apron spilling north from Le Moulin Bas north gate (260, 159)
    // Placed over brook_mead (meadow -> yard: identical speedAt=1.0, zero height/collision/pathfinding change).
    { id: 'mb_ngate_apron', pts: [[256.5, 159], [263.5, 159], [264.5, 162.5], [262.5, 164.5], [257.5, 164.5], [255.5, 162.5]], use: 'yard', furrow: 0.0 },
  ],

  yards: [
    // Ty Coz granite-walled courtyard (clear of the East-West sunken lane to its north!)
    { id: 'ty_coz_yard',    pts: [[58, 94],   [92, 94],   [92, 122],  [58, 122]],  terrace: true, apron: 7 },
    // Kerval parish churchyard (NW quadrant of the crossroads)
    { id: 'kerval_churchy', pts: [[136, 138], [157, 138], [157, 156], [136, 156]], terrace: true, apron: 6 },
    // Kerval crossroads street & cottage yards (fades sunken lane cut in the village centre)
    { id: 'kerval_square',  pts: [[134, 119], [181, 119], [181, 158], [157, 158], [157, 138], [134, 138]], terrace: true, apron: 6 },
    // Le Moulin Bas cobbled mill yard (east bank of Ruisseau de Kerval)
    { id: 'moulin_yard',    pts: [[251, 134], [275, 134], [275, 159], [251, 159]], terrace: true, apron: 6 },
  ],

  buildings: [
    // Ty Coz (75, 108) — granite-walled Breton manor farm
    { id: 'ty_house',    type: 'farmhouse',  x: 71,    z: 117,   yaw: Math.PI,      place: 'Ty Coz' },
    { id: 'ty_sbarn',    type: 'stone_barn', x: 62.5,  z: 106,   yaw: Math.PI / 2,  place: 'Ty Coz' },
    { id: 'ty_cot',      type: 'cottage2',   x: 87.5,  z: 103.5, yaw: -Math.PI / 2, place: 'Ty Coz' },
    { id: 'ty_dove',     type: 'dovecote',   x: 88,    z: 117.5, yaw: 0,            place: 'Ty Coz', noGarrison: true },

    // Kerval (162, 132) — parish church and five cottages round the crossroads
    { id: 'kv_church',   type: 'church',     x: 146.5, z: 147,   yaw: Math.PI,      place: 'Kerval' },
    { id: 'kv_ne1',      type: 'cottage2',   x: 174.5, z: 139.5, yaw: Math.PI,      place: 'Kerval' },
    { id: 'kv_ne2',      type: 'cottage',    x: 171,   z: 153.5, yaw: -Math.PI / 2, place: 'Kerval' },
    { id: 'kv_se',       type: 'cottage3',   x: 174,   z: 123,   yaw: 0,            place: 'Kerval' },
    { id: 'kv_sw',       type: 'cottage',    x: 151,   z: 123,   yaw: 0,            place: 'Kerval' },
    { id: 'kv_w',        type: 'cottage2',   x: 139,   z: 123.5, yaw: 0,            place: 'Kerval' },

    // Le Moulin Bas (264, 145) — turning watermill on the brook beside its stone barn & cottage
    // Watermill yaw=0 puts its -X wheel gable directly on the west (brook) side and door north into the mill yard.
    { id: 'mb_mill',     type: 'watermill',  x: 255.8, z: 146.5, yaw: 0,            place: 'Le Moulin Bas' },
    { id: 'mb_barn',     type: 'stone_barn', x: 270.5, z: 142.5, yaw: -Math.PI / 2, place: 'Le Moulin Bas' },
    { id: 'mb_cot',      type: 'cottage2',   x: 266.5, z: 154.5, yaw: Math.PI,      place: 'Le Moulin Bas' },
  ],

  barriers: [
    // === Settlement granite walls (every courtyard has >= 2 wide gates) ===
    // Ty Coz manor walls
    { id: 'ty_s_wall',   kind: 'wall', pts: [[58, 94],  [92, 94]],  gates: [{ x: 75,   z: 94,    width: 7.0, style: 'posts' }] },
    { id: 'ty_n_wall',   kind: 'wall', pts: [[58, 122], [92, 122]], gates: [{ x: 81.5, z: 122,   width: 7.0, style: 'posts' }] },
    { id: 'ty_w_wall',   kind: 'wall', pts: [[58, 94],  [58, 122]], gates: [{ x: 58,   z: 116,   width: 5.5, style: 'lane_gate' }] },
    { id: 'ty_e_wall',   kind: 'wall', pts: [[92, 94],  [92, 122]], gates: [{ x: 92,   z: 112.5, width: 6.5, style: 'posts' }] },

    // Ty Coz western apple orchard enclosure
    { id: 'ty_orch_w',   kind: 'hedge_bank', pts: [[34, 98],  [34, 120]], gates: [{ x: 34, z: 109, width: 6.5, style: 'lane_gate' }] },
    { id: 'ty_orch_n',   kind: 'hedge_bank', pts: [[34, 120], [56, 120]], gates: [{ x: 45, z: 120, width: 6.5, style: 'lane_gate' }] },
    { id: 'ty_orch_s',   kind: 'hedge_bank', pts: [[34, 98],  [56, 98]],  gates: [{ x: 45, z: 98,  width: 6.5, style: 'lane_gate' }] },

    // Kerval parish churchyard granite walls
    { id: 'kv_ch_s',     kind: 'wall', pts: [[136, 138], [157, 138]], gates: [{ x: 147, z: 138, width: 6.5, style: 'posts' }] },
    { id: 'kv_ch_n',     kind: 'wall', pts: [[136, 156], [157, 156]], gates: [] },
    { id: 'kv_ch_w',     kind: 'wall', pts: [[136, 138], [136, 156]], gates: [] },
    { id: 'kv_ch_e',     kind: 'wall', pts: [[157, 138], [157, 156]], gates: [{ x: 157, z: 144, width: 5.5, style: 'posts' }] },

    // Kerval garden walls & hedges behind the cottages
    { id: 'kv_gard_s',   kind: 'wall',       pts: [[136, 117], [157, 117]], gates: [{ x: 147, z: 117, width: 6.5, style: 'open' }] },
    { id: 'kv_gard_se',  kind: 'wall',       pts: [[169, 117], [182, 117]], gates: [] },
    { id: 'kv_gard_ne',  kind: 'hedge_bank', pts: [[182, 137], [182, 158]], gates: [{ x: 182, z: 148, width: 6.0, style: 'lane_gate' }] },

    // Le Moulin Bas granite yard walls (open west onto brook/watermill, gates south, north & east)
    { id: 'mb_n_wall',   kind: 'wall', pts: [[253, 159], [275, 159]], gates: [{ x: 260, z: 159, width: 6.5, style: 'posts' }] },
    { id: 'mb_e_wall',   kind: 'wall', pts: [[275, 134], [275, 159]], gates: [{ x: 275, z: 151, width: 6.0, style: 'lane_gate' }] },
    { id: 'mb_s_wall',   kind: 'wall', pts: [[255, 134], [275, 134]], gates: [{ x: 264, z: 134, width: 7.5, style: 'posts' }] },

    // === East-West Sunken Lane Breton hedge-banks (flanking both sides with explicit lane_gates) ===
    { id: 'ew_w1_hn',    kind: 'hedge_bank', pts: [[6, 127],  [46, 133]],  gates: [{ x: 26, z: 130, width: 6.5, style: 'lane_gate' }] },
    { id: 'ew_w1_hs',    kind: 'hedge_bank', pts: [[6, 117],  [20, 119]],  gates: [] },
    { id: 'ew_wc_hn',    kind: 'hedge_bank', pts: [[64, 135], [132, 136]], gates: [{ x: 98, z: 135.5, width: 7.0, style: 'lane_gate' }] },
    { id: 'ew_wc_hs',    kind: 'hedge_bank', pts: [[94, 125], [132, 126]], gates: [{ x: 113, z: 125.5, width: 6.5, style: 'lane_gate' }] },
    { id: 'ew_ec_hn',    kind: 'hedge_bank', pts: [[184, 136], [234, 135]], gates: [{ x: 209, z: 135.5, width: 7.0, style: 'lane_gate' }] },
    { id: 'ew_ec_hs',    kind: 'hedge_bank', pts: [[184, 126], [234, 125]], gates: [{ x: 209, z: 125.5, width: 7.0, style: 'lane_gate' }] },
    { id: 'ew_e2_hn',    kind: 'hedge_bank', pts: [[286, 137], [316, 140]], gates: [{ x: 301, z: 138.5, width: 6.5, style: 'lane_gate' }] },
    { id: 'ew_e2_hs',    kind: 'hedge_bank', pts: [[286, 127], [316, 130]], gates: [{ x: 301, z: 128.5, width: 6.5, style: 'lane_gate' }] },

    // === North-South Sunken Lane Breton hedge-banks ===
    { id: 'ns_s2_hw',    kind: 'hedge_bank', pts: [[159, 76],  [158, 114]], gates: [{ x: 158.5, z: 95,  width: 6.5, style: 'lane_gate' }] },
    { id: 'ns_s2_he',    kind: 'hedge_bank', pts: [[170, 76],  [169, 114]], gates: [{ x: 169.5, z: 95,  width: 6.5, style: 'lane_gate' }] },
    { id: 'ns_n1_hw',    kind: 'hedge_bank', pts: [[155, 160], [154, 188]], gates: [{ x: 154.5, z: 174, width: 6.5, style: 'lane_gate' }] },
    { id: 'ns_n1_he',    kind: 'hedge_bank', pts: [[166, 160], [165, 188]], gates: [{ x: 165.5, z: 174, width: 6.5, style: 'lane_gate' }] },

    // === Horizontal bocage close lines (z=59, z=88/94, z=168, z=198) ===
    // Southern outer line (z=59, ahead of French L1 at z=52)
    { id: 'hb_s0_w1',    kind: 'hedge_bank', pts: [[8, 59],   [82, 59]],   gates: [{ x: 42, z: 59, width: 7.0, style: 'lane_gate' }] },
    { id: 'hb_s0_w2',    kind: 'hedge_bank', pts: [[90, 59],  [158, 59]],  gates: [{ x: 124, z: 59, width: 7.0, style: 'lane_gate' }] },
    { id: 'hb_s0_e1',    kind: 'hedge_bank', pts: [[174, 59], [238, 59]],  gates: [{ x: 206, z: 59, width: 7.0, style: 'lane_gate' }] },

    // South-mid bocage line (z=85..94, right ahead of French skirmishers at z=78)
    { id: 'hb_s1_w1',    kind: 'hedge_bank', pts: [[6, 90],   [20, 90]],   gates: [] },
    { id: 'hb_s1_w2',    kind: 'hedge_bank', pts: [[30, 85],  [66, 85]],   gates: [{ x: 48, z: 85, width: 6.5, style: 'lane_gate' }] },
    { id: 'hb_s1_w3',    kind: 'wall',       pts: [[94, 88],  [134, 88]],  gates: [{ x: 114, z: 88, width: 7.0, style: 'lane_gate' }] },
    { id: 'hb_s1_c',     kind: 'hedge_bank', pts: [[134, 92], [156, 92]],  gates: [{ x: 145, z: 92, width: 6.0, style: 'lane_gate' }] },
    { id: 'hb_s1_e1',    kind: 'hedge_bank', pts: [[172, 94], [236, 94]],  gates: [{ x: 192, z: 94, width: 7.0, style: 'lane_gate' }, { x: 222, z: 94, width: 6.5, style: 'lane_gate' }] },

    // North-mid bocage line (z=168, right ahead of British skirmishers at z=178)
    { id: 'hb_n1_w1',    kind: 'hedge_bank', pts: [[42, 168], [66, 168]],  gates: [{ x: 54, z: 168, width: 6.0, style: 'lane_gate' }] },
    { id: 'hb_n1_w2',    kind: 'wall',       pts: [[88, 168], [151, 168]], gates: [{ x: 114, z: 168, width: 7.0, style: 'lane_gate' }, { x: 142, z: 168, width: 6.5, style: 'lane_gate' }] },
    { id: 'hb_n1_e1',    kind: 'hedge_bank', pts: [[169, 168], [238, 168]], gates: [{ x: 192, z: 168, width: 7.0, style: 'lane_gate' }, { x: 222, z: 168, width: 6.5, style: 'lane_gate' }] },

    // Northern outer line (z=198, south of British L1 at z=204)
    { id: 'hb_n2_w1',    kind: 'hedge_bank', pts: [[44, 198], [148, 198]], gates: [{ x: 74, z: 198, width: 7.0, style: 'lane_gate' }, { x: 118, z: 198, width: 7.0, style: 'lane_gate' }] },
    { id: 'hb_n2_e1',    kind: 'hedge_bank', pts: [[168, 200], [238, 200]], gates: [{ x: 204, z: 200, width: 7.0, style: 'lane_gate' }] },

    // === Vertical bocage close dividers (aligned between deployment footprints, every close gated) ===
    // West sector dividers (x=42, x=86/88, x=134)
    { id: 'vb_w_s1',     kind: 'hedge_bank', pts: [[42, 62],  [42, 85]],   gates: [{ x: 42, z: 73.5, width: 6.5, style: 'lane_gate' }] },
    { id: 'vb_w_s2',     kind: 'hedge_bank', pts: [[86, 62],  [86, 82]],   gates: [{ x: 86, z: 72,   width: 6.0, style: 'lane_gate' }] },
    { id: 'vb_w_s3',     kind: 'hedge_bank', pts: [[134, 62], [134, 71]],  gates: [] },
    { id: 'vb_w_m1',     kind: 'hedge_bank', pts: [[134, 83], [134, 122]], gates: [{ x: 134, z: 103, width: 7.0, style: 'lane_gate' }] },

    { id: 'vb_w_mn1',    kind: 'hedge_bank', pts: [[44, 136], [44, 165]],  gates: [{ x: 44, z: 150,  width: 6.5, style: 'lane_gate' }] },
    { id: 'vb_w_mn2',    kind: 'hedge_bank', pts: [[88, 138], [88, 165]],  gates: [{ x: 88, z: 151,  width: 6.5, style: 'lane_gate' }] },
    { id: 'vb_w_mn3',    kind: 'wall',       pts: [[134, 138], [134, 165]], gates: [{ x: 134, z: 151, width: 6.5, style: 'lane_gate' }] },

    { id: 'vb_w_n1',     kind: 'hedge_bank', pts: [[44, 171], [44, 195]],  gates: [{ x: 44, z: 183,  width: 6.5, style: 'lane_gate' }] },
    { id: 'vb_w_n2',     kind: 'hedge_bank', pts: [[88, 179], [88, 195]],  gates: [] },
    { id: 'vb_w_n3',     kind: 'hedge_bank', pts: [[134, 171], [134, 184]], gates: [] },

    // East plateau dividers (x=186, x=206, x=236 — framing eastern closes above the brook valley)
    { id: 'vb_e_s1',     kind: 'hedge_bank', pts: [[186, 78], [186, 92]],  gates: [] },
    { id: 'vb_e_s2',     kind: 'hedge_bank', pts: [[206, 84], [206, 92]],  gates: [] },
    { id: 'vb_e_m1',     kind: 'hedge_bank', pts: [[204, 97], [204, 122]], gates: [{ x: 204, z: 109, width: 6.5, style: 'lane_gate' }] },
    { id: 'vb_e_m2',     kind: 'hedge_bank', pts: [[236, 97], [236, 122]], gates: [{ x: 236, z: 109, width: 6.5, style: 'lane_gate' }] },
    { id: 'vb_e_mn1',    kind: 'hedge_bank', pts: [[206, 138], [206, 165]], gates: [{ x: 206, z: 151, width: 6.5, style: 'lane_gate' }] },
    { id: 'vb_e_mn2',    kind: 'hedge_bank', pts: [[236, 138], [236, 165]], gates: [{ x: 236, z: 151, width: 6.5, style: 'lane_gate' }] },
    { id: 'vb_e_n1',     kind: 'hedge_bank', pts: [[184, 171], [184, 191]], gates: [{ x: 184, z: 181, width: 6.0, style: 'lane_gate' }] },
    { id: 'vb_e_n2',     kind: 'hedge_bank', pts: [[236, 171], [236, 190]], gates: [{ x: 236, z: 180, width: 6.0, style: 'lane_gate' }] },

    // Far-east bank closes (east of the brook & Mill Valley Track)
    { id: 'hb_fe_s',     kind: 'hedge_bank', pts: [[274, 96],  [316, 96]],  gates: [{ x: 295, z: 96,  width: 7.0, style: 'lane_gate' }] },
    { id: 'hb_fe_m',     kind: 'hedge_bank', pts: [[284, 158], [316, 158]], gates: [{ x: 300, z: 158, width: 6.5, style: 'lane_gate' }] },
    { id: 'hb_fe_n',     kind: 'hedge_bank', pts: [[274, 198], [316, 198]], gates: [{ x: 295, z: 198, width: 7.0, style: 'lane_gate' }] },
    { id: 'vb_fe_1',     kind: 'hedge_bank', pts: [[274, 100], [274, 126]], gates: [{ x: 274, z: 113, width: 6.5, style: 'lane_gate' }] },
    { id: 'vb_fe_2',     kind: 'fence',      pts: [[284, 138], [284, 156]], gates: [{ x: 284, z: 147, width: 6.0, style: 'open' }] },
  ],

  woods: [
    // North-west Breton flank copse (irregular silhouette, clear of GB Cav-W at (42,224) & roads)
    { id: 'bois_nord_ouest', pts: [[0, 167], [22, 168], [35, 173], [38, 188], [32, 204], [14, 206], [0, 204]], spacing: 4.6, oak: 0.68, bushes: 0.28 },
    // South-east valley flank wood (clear of FR Cav-E at (278,32) & South Ford)
    { id: 'bois_sud_est',    pts: [[286, 54], [320, 54],  [320, 94], [288, 94], [284, 74]], spacing: 4.6, oak: 0.62, bushes: 0.28 },
  ],

  orchards: [
    // Ty Coz cider-apple orchard immediately west of the manor farm
    { id: 'ty_coz_orch', pts: [[36, 101], [55, 101], [55, 119], [36, 119]], origin: [39, 104], yaw: 0, sx: 5.5, sz: 5.5 },
    // Le Moulin Bas apple orchard east of the mill track
    { id: 'moulin_orch', pts: [[286, 139], [306, 139], [306, 156], [286, 156]], origin: [289, 142], yaw: 0, sx: 5.5, sz: 5.5 },
  ],

  trees: [
    // Pollarded riverside willows along Ruisseau de Kerval (dry bank edges, clear of bridge, fords, watermill & deployment)
    { kind: 'willow', x: 249, z: 242, variant: 0 },
    { kind: 'willow', x: 260, z: 230, variant: 1 },
    { kind: 'willow', x: 248, z: 214, variant: 0 },
    { kind: 'willow', x: 259, z: 206, variant: 1 },
    { kind: 'willow', x: 245, z: 180, variant: 0 },
    { kind: 'willow', x: 257, z: 174, variant: 1 },
    { kind: 'willow', x: 243, z: 160, variant: 0 },
    { kind: 'willow', x: 242, z: 146, variant: 1 },
    { kind: 'willow', x: 241, z: 118, variant: 0 },
    { kind: 'willow', x: 253, z: 114, variant: 1 },
    { kind: 'willow', x: 243, z: 102, variant: 0 },
    { kind: 'willow', x: 256, z: 98,  variant: 1 },
    { kind: 'willow', x: 247, z: 72,  variant: 0 },
    { kind: 'willow', x: 259, z: 68,  variant: 1 },
    { kind: 'willow', x: 249, z: 38,  variant: 0 },
    { kind: 'willow', x: 261, z: 22,  variant: 1 },

    // Landmark hedgerow oaks & village garden fruit trees
    { kind: 'oak',   x: 100, z: 142, variant: 1 },
    { kind: 'oak',   x: 196, z: 116, variant: 2 },
    { kind: 'oak',   x: 122, z: 161, variant: 0 },
    { kind: 'beech', x: 226, z: 148, variant: 1 },
    { kind: 'apple', x: 144, z: 113, variant: 0 },
    { kind: 'apple', x: 178, z: 145, variant: 2 },
    { kind: 'apple', x: 177, z: 153, variant: 1 },
  ],

  props: [
    // Ty Coz courtyard props
    { kind: 'well',     x: 74,    z: 105,   yaw: 0,   solid: true },
    { kind: 'cart',     x: 79,    z: 109,   yaw: 0.6, solid: true },
    { kind: 'hay',      x: 68,    z: 98,    yaw: 0,   solid: true },
    { kind: 'hay',      x: 63,    z: 97.5,  yaw: 0.4, solid: true },

    // Kerval crossroads, churchyard & cottage props
    { kind: 'calvary',  x: 166.5, z: 136.5, yaw: 0 },
    { kind: 'signpost', x: 157.5, z: 127.5, yaw: 0.3 },
    { kind: 'well',     x: 166.5, z: 145.5, yaw: 0,   solid: true },
    { kind: 'cart',     x: 180,   z: 121,   yaw: 0.8, solid: true },
    { kind: 'hay',      x: 178.5, z: 146.5, yaw: 0.2, solid: true },
    { kind: 'grave',    x: 140,   z: 152,   yaw: 0 },
    { kind: 'grave',    x: 144,   z: 152.5, yaw: 0 },
    { kind: 'grave',    x: 148,   z: 152,   yaw: 0 },
    { kind: 'grave',    x: 152,   z: 152.5, yaw: 0 },
    { kind: 'grave',    x: 142,   z: 154,   yaw: 0 },
    { kind: 'grave',    x: 150,   z: 154,   yaw: 0 },

    // Le Moulin Bas yard & brook-bridge roadside props
    { kind: 'well',     x: 263,   z: 149,   yaw: 0,   solid: true },
    { kind: 'cart',     x: 263,   z: 139,   yaw: 0.9, solid: true },
    { kind: 'hay',      x: 271.5, z: 151.5, yaw: 0.2, solid: true },
    { kind: 'signpost', x: 256,   z: 126.5, yaw: -0.3 },
    { kind: 'calvary',  x: 236,   z: 134,   yaw: 0 },
    // Subtle outer edge cues flanking Le Moulin Bas north gate (260, 159) outside the 6.5p opening (low: 0 -> no collision/pathing change)
    { kind: 'rock',     x: 255.4, z: 160.4, yaw: 0.4,  low: 0 },
    { kind: 'rock',     x: 264.6, z: 160.4, yaw: -0.6, low: 0 },
    { kind: 'bush',     x: 253.8, z: 160.8, yaw: 0.2,  low: 0 },
    { kind: 'bush',     x: 266.2, z: 160.8, yaw: 1.9,  low: 0 },

    // Bocage granite boulders & lane micro-cover (B26)
    { kind: 'rock', x: 108, z: 108 },
    { kind: 'rock', x: 118, z: 148 },
    { kind: 'rock', x: 190, z: 150 },
    { kind: 'rock', x: 218, z: 112 },
    { kind: 'rock', x: 64,  z: 148 },
    { kind: 'rock', x: 226, z: 178 },
  ],

  objectives: [
    { x: 162, z: 132, name: 'Kerval',        r: 18 },
    { x: 75,  z: 108, name: 'Ty Coz',        r: 18 },
    { x: 264, z: 145, name: 'Le Moulin Bas', r: 18 },
  ],

  deployment: {
    fr: { zMin: 8,   zMax: 84,  xMin: 24, xMax: 296 },
    gb: { zMin: 172, zMax: 248, xMin: 24, xMax: 296 },
  },
};

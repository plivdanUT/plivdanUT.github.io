'use strict';
// Low-resolution WebGL2 renderer. Pass order: sun shadow map, cel-lit terrain and voxel
// meshes, depth-based silhouette outline, grass and smoke on top of the outlined image,
// then an ordered-dither posterize straight to the small canvas, which CSS scales up.
const GLSL_COMMON = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform mat4 uVP;
uniform mat4 uLVP;
uniform vec3 uSun;
uniform vec3 uSunCol;
uniform vec3 uAmb;
uniform float uTime;
uniform float uCloudAmt;
uniform sampler2D uShadow;
uniform sampler2D uCloud;
uniform vec2 uMapSize;
uniform sampler2D uWear;
// Where men and horses are pushing through the grass right now (see press).
uniform sampler2D uPress;
// Debug view: 0 the game, 1 depth, 2 normals, 3 object classes, 4 light, 5 shadow, 6 height.
uniform int uDbg;
// A map layer painted on the ground (the AI's inputs), with grass hidden while it shows.
uniform float uOverOn;
uniform sampler2D uOver;
// Dynamic world firelight & muzzle flash lights: xyz = world pos, w = radius; col = rgb, a = intensity.
uniform vec4 uLights[12];
uniform vec4 uLightCol[12];
uniform int uLightN;
float bayerLight(ivec2 p) {
  int x = (p.x >> 1) & 3, y = (p.y >> 1) & 3;
  int b[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);
  return (float(b[y * 4 + x]) + 0.5) / 16.0;
}
vec3 fireLight(vec3 wp, vec3 n, float bands) {
  vec3 acc = vec3(0.0);
  // World-locked 2x2 Bayer dither so firelight pools never swim while panning.
  float dith = (bayerLight(ivec2(floor(wp.xz * 3.0 + vec2(wp.y * 2.0)))) - 0.5) * 0.78;
  for (int i = 0; i < 12; i++) {
    if (i >= uLightN) break;
    vec3 d = uLights[i].xyz - wp;
    float r = uLights[i].w;
    float d2 = dot(d, d);
    if (d2 >= r * r) continue;
    float dist = sqrt(d2);
    float att = 1.0 - dist / r;
    att = att * att * (1.0 - smoothstep(0.72, 1.0, dist / r));
    att = clamp(floor(att * bands + 0.32 + dith) / bands, 0.0, 1.0);
    float ndl = max(0.32, dot(n, d / max(dist, 0.001)) * 0.65 + 0.35);
    acc += uLightCol[i].rgb * (uLightCol[i].a * att * ndl);
  }
  return acc;
}
float shadowAt(vec3 wp) {
  vec4 p = uLVP * vec4(wp, 1.0);
  vec3 c = p.xyz * 0.5 + 0.5;
  if (c.x < 0.0 || c.y < 0.0 || c.x > 1.0 || c.y > 1.0) return 1.0;
  const float T = 0.0010;
  float z = c.z - 0.0009, s = 0.0;
  s += z > texture(uShadow, c.xy + vec2(T, T * 0.4)).r ? 0.0 : 1.0;
  s += z > texture(uShadow, c.xy + vec2(-T, -T * 0.4)).r ? 0.0 : 1.0;
  s += z > texture(uShadow, c.xy + vec2(T * 0.4, -T)).r ? 0.0 : 1.0;
  s += z > texture(uShadow, c.xy + vec2(-T * 0.4, T)).r ? 0.0 : 1.0;
  return floor(s * 0.5 + 0.5) * 0.5;
}
float cloudAt(vec3 wp) {
  float n = texture(uCloud, wp.xz * 0.0031 + vec2(uTime * 0.0035, uTime * 0.0012)).r;
  return 1.0 - uCloudAmt * smoothstep(0.5, 0.6, n);
}
// Shadows are looked up a little way out from the surface along its normal, so that a rounded
// voxel crown does not shadow itself in stripes (shadow acne).
// Terrain only: gentle hill slopes are boosted along the sun's horizontal direction so knolls
// and swells read in every season without shifting the brightness of level ground, and smooth
// slope light is blended with the cel bands so gentle faces do not flatten into one band.
vec3 lit(vec3 alb, vec3 n, vec3 wp, float bands) {
  vec2 shz = normalize(uSun.xz + vec2(1e-5));
  float sl = dot(n.xz, shz);
  float s = (2.1 * sl) / (1.0 + 2.2 * abs(sl));
  float l = clamp(uSun.y + s, 0.0, 1.0);
  l = mix(l, floor(l * bands + 0.45) / bands, 0.35);
  float sh = mix(0.55, 1.0, shadowAt(wp + n * 0.16));
  vec3 c = alb * (uAmb + uSunCol * l * sh * cloudAt(wp) * 0.76 + fireLight(wp, n, 4.0));
  float cool = min(sh, clamp(1.0 + sl * 3.0, 0.35, 1.0));
  return c * mix(vec3(0.9, 0.95, 1.03), vec3(1.0), cool);
}
// Houses, walls and props: a narrower range of light than the ground gets, about two to one
// from the sunny top to the shaded side, with the shade cooled and the light warmed a touch, as
// a pixel artist's ramp runs, rather than harsh faces going toward grey.
vec3 litVox(vec3 alb, vec3 n, vec3 wp) {
  float l = max(dot(n, uSun), 0.0);
  l = floor(l * 2.0 + 0.45) / 2.0;
  float k = l * mix(0.6, 1.0, shadowAt(wp + n * 0.16)) * cloudAt(wp);
  vec3 c = alb * (uAmb * 1.24 + uSunCol * k * 0.58 + fireLight(wp, n, 3.0) * 1.15);
  return c * mix(vec3(0.92, 0.96, 1.05), vec3(1.03, 1.0, 0.95), clamp(k, 0.0, 1.0));
}
// Saturation is set material by material, not over the whole picture: the fields and woods
// stay quiet and close in colour, what is built is left as painted, and the uniforms and
// colours are the strongest accents on the field.
vec3 satur(vec3 c, float k) { return mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, k); }
// Directional relief fades in once the side of a figure spans several pixels.
uniform float uFigureRelief;
vec3 litFigure(vec3 alb, vec3 n, vec3 wp) {
  float l = n.y > 0.5 ? 1.0 : n.y < -0.5 ? 0.48 : 0.78;
  l += uFigureRelief * dot(n.xz, uSun.xz) * (1.0 - abs(n.y));
  float sh = mix(0.62, 1.0, shadowAt(wp + n * 0.12));
  return alb * (uAmb * 1.08 + uSunCol * l * sh * cloudAt(wp) * 0.74 + fireLight(wp, n, 3.0) * 0.85);
}
`;

const VS_VOX = GLSL_COMMON + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aCol;
layout(location=2) in vec4 aInst;
layout(location=3) in float aTint;
// Per instance: lean, the bearing it leans toward, and height (a man taller or shorter than the next).
layout(location=4) in vec3 aPose;
// Company colours (KITS in models.js): a row of the table for this mesh's kind of infantry, or -1.
uniform sampler2D uKit;
uniform int uKitRow;
out vec3 vW; out vec3 vC; out vec3 vN; flat out float vT; flat out float vSoft;
const vec3 NRM[6] = vec3[6](vec3(-1,0,0),vec3(1,0,0),vec3(0,-1,0),vec3(0,1,0),vec3(0,0,-1),vec3(0,0,1));
// Leans an instance over by t radians toward the bearing ph, about its foot: a tree felled
// by a roundshot, a cart knocked over.
vec3 tiltV(vec3 w, float t, float ph) {
  vec2 f = vec2(sin(ph), cos(ph));
  float a = dot(w.xz, f), c = cos(t), s = sin(t);
  w.xz += f * (a * c + w.y * s - a);
  w.y = -a * s + w.y * c;
  return w;
}
void main() {
  int bits = int(aCol.a + 0.5);
  float sway = float(bits >> 3);
  vec3 p = aPos * vec3(mix(1.0, aPose.z, 0.5), aPose.z, mix(1.0, aPose.z, 0.5));
  float c = cos(aInst.w), s = sin(aInst.w);
  vec3 w = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  vec3 n = NRM[bits & 7];
  vN = vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c);
  if (sway > 0.0) {
    // A tree going over does not also sway in the wind.
    float ph = uTime * 1.3 + aInst.x * 0.31 + aInst.z * 0.23, k = 1.0 - min(1.0, abs(aPose.x) * 4.0);
    w.x += sin(ph + p.y * 0.4) * 0.018 * sway * p.y * 0.35 * k;
    w.z += cos(ph * 0.8) * 0.012 * sway * p.y * 0.35 * k;
  }
  if (aPose.x != 0.0) { w = tiltV(w, aPose.x, aPose.y); vN = tiltV(vN, aPose.x, aPose.y); }
  w += aInst.xyz;
  // The company rides on the tint in sixteens. A vertex in one of the four marker colours takes
  // its company's colour for that part (plume, shoulder strap, trousers, greatcoat).
  float coy = floor(aTint / 16.0 + 0.001);
  vec3 col = aCol.rgb;
  if (uKitRow >= 0) {
    int ch = col.r > 253.5 && col.g < 0.5 && col.b > 253.5 ? 0 : col.r < 0.5 && col.g > 253.5 && col.b > 253.5 ? 1
      : col.r > 253.5 && col.g > 253.5 && col.b < 0.5 ? 2 : col.r > 253.5 && col.g > 126.5 && col.g < 127.5 && col.b < 0.5 ? 3 : -1;
    if (ch >= 0) col = texelFetch(uKit, ivec2(int(coy) * 4 + ch, uKitRow), 0).rgb * 255.0;
  }
  vW = w; vC = col / 255.0; vT = aTint - 16.0 * coy; vSoft = sway > 0.0 ? 1.0 : 0.0;
  gl_Position = uVP * vec4(w, 1.0);
}`;
const FS_VOX = GLSL_COMMON + `
in vec3 vW; in vec3 vC; in vec3 vN; flat in float vT; flat in float vSoft;
uniform vec3 uClass;
// Troops on screen, for seeing them through leaves: screen x, y, depth and radius in pixels.
uniform vec4 uPeek[96];
uniform int uPeekN;
// Burning, smouldering and ruined buildings for voxel-native emissive windows, pixel-stepped
// charring, burned-through roof breaches, and slow-pulsing ruin embers.
uniform vec4 uBurnA[6]; // x, gy, z, yaw
uniform vec4 uBurnB[6]; // hw, hd, eave, ridge
uniform vec4 uBurnC[6]; // burnAmt, ruinAmt, charReach, seed
uniform int uBurnN;
out vec4 o;
float bayer4(ivec2 p) {
  int x = p.x & 3, y = p.y & 3;
  int b[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);
  return (float(b[y * 4 + x]) + 0.5) / 16.0;
}
float voxHash(vec3 p) {
  return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
}
void main() {
  if (uDbg == 2) { o = vec4(normalize(vN) * 0.5 + 0.5, 1.0); return; }
  if (uDbg == 3) { o = vec4(uClass, 1.0); return; }
  if (uDbg == 5) { o = vec4(vec3(shadowAt(vW)), 1.0); return; }
  if (uDbg == 6) { o = vec4(vec3(0.85, 0.3, 0.3), 1.0); return; }
  if (vT >= 2.0) { o = vec4(satur(litFigure(vC, vN, vW), 1.22) * (vT - 2.0), 0.7); return; }
  if (vSoft > 0.5) {
    // Foliage: a voxel crown is a staircase of top and side faces, and lighting them by facing
    // paints it in stripes. Leaves are lit almost evenly instead, and the crown's form comes
    // from the clumps baked into its colours.
    // Leaves standing in front of troops are punched through in a regular dither, so men in a
    // wood or behind a bush can be seen while the crown still reads.
    // Only trees flagged as having troops near them (tint 1.5) look for them, which keeps the
    // cost off every other leaf on screen.
    float hide = 0.0;
    bool near = vT > 1.4 && vT < 1.6;
    for (int i = 0; i < 96; i++) {
      if (!near || i >= uPeekN) break;
      vec4 q = uPeek[i];
      if (gl_FragCoord.z >= q.z) continue;
      hide = max(hide, 1.0 - smoothstep(0.65, 1.0, length(gl_FragCoord.xy - q.xy) / q.w));
    }
    if (hide > 0.0 && uDbg == 0 && bayer4(ivec2(gl_FragCoord.xy)) < hide * 0.62) discard;
    // Alpha below one marks foliage for the outline pass, which then leaves the edges between
    // one clump of leaves and the next nearly unlined (0.2 where it is dithered: unlined).
    float l = vN.y > 0.5 ? 0.95 : vN.y < -0.5 ? 0.62 : 0.87;
    float sh = mix(0.62, 1.0, shadowAt(vW + vN * 0.16));
    o = vec4(vC * (uAmb * 1.08 + uSunCol * l * sh * cloudAt(vW) * 0.7 + fireLight(vW, vN, 3.0) * 0.9) * (near ? 1.0 : vT), hide > 0.0 ? 0.2 : 0.4);
    return;
  }
  vec3 alb = vC;
  vec3 emissive = vec3(0.0);
  if (uBurnN > 0) {
    for (int bi = 0; bi < 6; bi++) {
      if (bi >= uBurnN) break;
      vec4 ba = uBurnA[bi], bb = uBurnB[bi], bc = uBurnC[bi];
      float dx = vW.x - ba.x, dz = vW.z - ba.z;
      float ly = vW.y - ba.y;
      if (ly < -0.1 || ly > bb.w + 0.9) continue;
      float ca = cos(ba.w), sa = sin(ba.w);
      float lx = dx * ca - dz * sa;
      float lz = dx * sa + dz * ca;
      if (abs(lx) > bb.x || abs(lz) > bb.y) continue;
      float eave = bb.z, ridge = bb.w;
      float burnAmt = bc.x, ruinAmt = bc.y, charReach = bc.z, bseed = bc.w;
      vec3 vcell = floor(vec3(lx, ly, lz) * 5.0);
      float vh = voxHash(vcell + vec3(bseed));
      float wd = bayer4(ivec2(floor(vec2(lx + lz, ly) * 4.0)));
      // 1. Emissive window & loophole recesses glowing from within behind glazing bars.
      float maxC = max(alb.r, max(alb.g, alb.b));
      bool isWall = abs(vN.y) < 0.5;
      bool isOpening = isWall && maxC < 0.27 && ly > 0.55 && ly < eave + 0.18;
      if (isOpening) {
        if (burnAmt > 0.05) {
          float t12 = floor(uTime * 12.0 + vh * 7.0 + floor(lx * 0.6) * 2.3) / 12.0;
          float flk = fract(sin(t12 * 19.7 + floor(lx * 0.7) * 5.1 + floor(lz * 0.7) * 3.7) * 43758.5453);
          // 2-step glowing interior ramp: bright amber at bottom of pane, deep burning red at top.
          float paneH = fract(ly * 0.72 + 0.12 * flk);
          vec3 winCol = paneH < 0.56 ? vec3(0.98, 0.55, 0.12) : vec3(0.55, 0.12, 0.04);
          if (paneH < 0.22 && flk > 0.58) winCol = vec3(1.00, 0.82, 0.30);
          emissive = max(emissive, winCol * mix(0.65, 1.05, burnAmt));
        } else if (ruinAmt > 0.45) {
          float t4 = floor(uTime * 3.5 + vh * 9.0) / 3.5;
          float pulse = 0.55 + 0.45 * sin(t4 * 4.2 + vh * 6.28);
          emissive = max(emissive, vec3(0.45, 0.09, 0.03) * pulse * ruinAmt);
        }
        break;
      }
      // 2. World-locked pixel-stepped charring spreading across roof tiles, eaves and upper walls.
      float nx = abs(lx) / max(bb.x, 0.5), nz = abs(lz) / max(bb.y, 0.5);
      float roofZone = smoothstep(eave * 0.72, eave + 0.20, ly);
      float centerProx = 1.0 - smoothstep(0.18, 1.02, length(vec2(nx * 0.88, nz * 0.95)));
      float coarse = voxHash(floor(vec3(lx, ly, lz) * 1.4) + vec3(bseed * 3.0));
      // Char spreads across the roof and tightly beneath the eaves (keeping far lower plaster clean).
      float wallScorch = (1.0 - roofZone) * 0.34 * smoothstep(eave * 0.74, eave, ly) * (0.55 + 0.45 * centerProx);
      float charField = clamp((roofZone * (0.68 + 0.52 * centerProx) + wallScorch) * charReach + (coarse - 0.5) * mix(0.14, 0.28, roofZone), 0.0, 1.0);
      bool charred = charField > wd * 0.85 + 0.10;
      if (charred) {
        vec3 charCol = vec3(0.16, 0.12, 0.10) * (0.85 + 0.30 * vh);
        alb = mix(alb, charCol, charField > wd * 0.65 + 0.28 ? 0.92 : 0.62);
      }
      // 3. Burned-through roof breaches revealing glowing interior fire or blackened cavity.
      if (ly > eave + 0.12 && charReach > 0.50) {
        float hNoise = voxHash(floor(vec3(lx * 0.75, ly * 0.6, lz * 0.75)) + vec3(bseed * 7.0));
        float holeField = centerProx * smoothstep(eave, ridge, ly + 0.6) * charReach + (hNoise - 0.42) * 0.55;
        if (holeField > 0.74 && wd < 0.78) {
          alb = vec3(0.06, 0.05, 0.05);
          if (burnAmt > 0.08) {
            float t12 = floor(uTime * 12.0 + vh * 6.0) / 12.0;
            float hf = 0.5 + 0.5 * sin(t12 * 13.0 + vh * 6.28);
            emissive = max(emissive, (holeField > 0.88 && hf > 0.45 ? vec3(0.98, 0.56, 0.12) : vec3(0.58, 0.13, 0.04)) * burnAmt);
          }
        } else if (holeField > 0.62 && burnAmt > 0.10 && vh > 0.48) {
          // Glowing charred rafter rim around the breach.
          emissive = max(emissive, vec3(0.62, 0.16, 0.04) * burnAmt);
        }
      }
      // 4. Slow 3-4 fps pulsing embers scattered (~4%) across charred roof and ruin voxels.
      if (charred && (ruinAmt > 0.30 || burnAmt > 0.15) && vh > 0.955) {
        float t4 = floor(uTime * 3.5 + vh * 41.0) / 3.5;
        float p = 0.5 + 0.5 * sin(t4 * 5.0 + vh * 31.0);
        vec3 emb = mix(vec3(0.45, 0.08, 0.03), vec3(0.95, 0.40, 0.08), p);
        emissive = max(emissive, emb * max(ruinAmt, burnAmt * 0.85));
      }
      break;
    }
  }
  vec3 c = litVox(alb, vN, vW);
  c *= 1.0 + (vN.y > 0.5 ? 0.06 : 0.0);
  vec3 finalCol = max(satur(c, 1.06) * (vT > 1.4 && vT < 1.6 ? 1.0 : vT), emissive);
  o = vec4(finalCol, 1.0);
}`;
const VS_SHADOW = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=2) in vec4 aInst;
layout(location=4) in vec3 aPose;
uniform mat4 uLVP;
// Leans an instance over by t radians toward the bearing ph, about its foot: a tree felled
// by a roundshot, a cart knocked over.
vec3 tiltV(vec3 w, float t, float ph) {
  vec2 f = vec2(sin(ph), cos(ph));
  float a = dot(w.xz, f), c = cos(t), s = sin(t);
  w.xz += f * (a * c + w.y * s - a);
  w.y = -a * s + w.y * c;
  return w;
}
void main() {
  float c = cos(aInst.w), s = sin(aInst.w);
  vec3 p = aPos * vec3(1.0, aPose.z, 1.0);
  vec3 w = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  if (aPose.x != 0.0) w = tiltV(w, aPose.x, aPose.y);
  w += aInst.xyz;
  gl_Position = uLVP * vec4(w, 1.0);
}`;
const FS_SHADOW = `#version 300 es
precision lowp float;
out vec4 o;
void main() { o = vec4(1.0); }`;

const VS_TER = GLSL_COMMON + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in float aAO;
out vec3 vW; out vec3 vN; out float vAO;
void main() { vW = aPos; vN = aNrm; vAO = aAO; gl_Position = uVP * vec4(aPos, 1.0); }`;
const FS_TER = GLSL_COMMON + `
in vec3 vW; in vec3 vN; in float vAO;
uniform sampler2D uGround;
uniform vec3 uEdge;
uniform vec3 uMud;
uniform sampler2D uGClass;
uniform vec3 uGPal[10];
out vec4 o;
// Sin-free hash for per-cell hand-drawn water strokes.
vec3 waterHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}
// Manual bilinear lookup of uGClass (which stays GL_NEAREST for debug class IDs in R)
// plus depth gradient pointing away from banks and fords.
vec4 sampleWater(vec2 uv, out vec2 depthGrad) {
  vec2 gPos = uv * uMapSize - 0.5;
  vec2 gBase = floor(gPos);
  vec2 gf = fract(gPos);
  vec2 invM = 1.0 / uMapSize;
  vec4 w00 = texture(uGClass, (gBase + vec2(0.5, 0.5)) * invM);
  vec4 w10 = texture(uGClass, (gBase + vec2(1.5, 0.5)) * invM);
  vec4 w01 = texture(uGClass, (gBase + vec2(0.5, 1.5)) * invM);
  vec4 w11 = texture(uGClass, (gBase + vec2(1.5, 1.5)) * invM);
  depthGrad = vec2(mix(w10.a - w00.a, w11.a - w01.a, gf.y),
                   mix(w01.a - w00.a, w11.a - w10.a, gf.x));
  return mix(mix(w00, w10, gf.x), mix(w01, w11, gf.x), gf.y);
}
// Stylized pixel-art directional current dashes aligned to local channel bends.
// Evaluated on a crisp world-locked sub-voxel grid with stepped 7 fps animation so strokes
// read as deliberate hand-pixelled isometric water marks rather than blurry ovals.
// Returns vec2(paleStroke, darkStroke) in [0, 1].
vec2 waterStrokes(vec2 p, vec2 dWdx, vec2 dWdy, float time) {
  const float CELL = 3.2;
  float tStep = floor(time * 7.0) / 7.0;
  vec2 base = floor(p / CELL);
  vec2 invM = 1.0 / uMapSize;
  float lightAcc = 0.0;
  float darkAcc = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cid = base + vec2(float(i), float(j));
      vec3 h = waterHash(cid);
      if (h.z < 0.24) continue;
      vec2 anchor = (cid + 0.20 + 0.60 * h.xy) * CELL;
      vec4 aw = texture(uGClass, anchor * invM);
      if (aw.a < 0.04) continue;
      vec2 aflow = (aw.gb * 255.0 - 128.0) / 127.0;
      float aspd = length(aflow);
      if (aspd < 0.14) continue;
      vec2 T = aflow / aspd;
      vec2 N = vec2(-T.y, T.x);
      float rate = 0.14 + 0.05 * h.z;
      float ph = fract(tStep * rate + fract(h.x * 3.7 + h.y * 5.3));
      float life = smoothstep(0.0, 0.18, ph) * (1.0 - smoothstep(0.78, 1.0, ph));
      if (life < 0.05) continue;
      vec2 center = anchor + T * ((ph - 0.5) * 2.5 * min(aspd, 1.0));
      vec2 rel = p - center;
      float u = dot(rel, T);
      float v = dot(rel, N);
      float halfLen = mix(1.35, 2.35, h.x) * mix(0.72, 1.0, smoothstep(0.18, 0.62, aw.a));
      if (abs(u) > halfLen + 0.45) continue;
      // Subtle stylized wave arch along the current dash.
      float wobble = 0.15 * sin(u * 1.4 + h.y * 6.283);
      float va = abs(v - wobble);
      float un = clamp(u / halfLen, -1.0, 1.0);
      float taper = 1.0 - 0.55 * un * un;
      // Crisp hard-edged pixel-art stroke thickness (no soft blur halo).
      float pxAcross = length(vec2(dot(dWdx, N), dot(dWdy, N)));
      float hw = max(mix(0.16, 0.24, h.y) * taper, pxAcross * 0.48);
      if (va > hw) continue;
      if (abs(u) > halfLen) continue;
      // Deliberate broken dash gap so longer marks read as hand-drawn 2-part strokes.
      float gapCenter = (h.y - 0.44) * 0.62 * halfLen;
      float gapHalf = mix(0.24, 0.42, h.x);
      if (h.z > 0.42 && abs(u - gapCenter) < gapHalf) continue;
      float strength = life > 0.35 ? 1.0 : 0.55;
      if (h.z > 0.48) lightAcc = max(lightAcc, strength);
      else darkAcc = max(darkAcc, strength);
    }
  }
  return vec2(lightAcc, darkAcc);
}
float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 uv = vW.xz / uMapSize;
  vec2 dWdx = dFdx(vW.xz), dWdy = dFdy(vW.xz);
  if (uDbg == 2) { o = vec4(normalize(vN) * 0.5 + 0.5, 1.0); return; }
  if (uDbg == 3) { o = vec4(uGPal[int(texture(uGClass, uv).r * 255.0 + 0.5)], 1.0); return; }
  if (uDbg == 5) { o = vec4(vec3(shadowAt(vW)), 1.0); return; }
  if (uDbg == 6) {
    // Height in bands of one unit, a darker contour every two, shaded by slope.
    float band = floor(vW.y) / 24.0, ln = fract(vW.y * 0.5) < 0.08 ? 0.45 : 1.0;
    o = vec4(vec3(0.2 + band, 0.35 + band * 0.8, 0.25) * ln * (0.55 + 0.45 * normalize(vN).y), 1.0);
    return;
  }
  vec4 t = texture(uGround, uv);
  vec3 n = normalize(vN);
  vec3 alb = t.rgb;
  if (t.a < 0.1) {
    // Crisp world-locked sub-voxel grid so water bands, shoreline contours and strokes share
    // the exact hand-pixelled look of the voxel bridges, buildings and terrain.
    vec2 wGrid = (floor(vW.xz * 3.0) + 0.5) / 3.0;
    vec2 wUv = wGrid / uMapSize;
    vec2 depthGrad;
    vec4 water = sampleWater(wUv, depthGrad);
    vec2 flow = (water.gb * 255.0 - 128.0) / 127.0;
    float current = clamp(length(flow), 0.0, 1.0);
    float depth = water.a;
    float t6 = floor(uTime * 6.0) / 6.0;
    float bDith = bayerLight(ivec2(floor(vW.xz * 3.0))) - 0.5;
    // Hue-shifted 4-band stylized palette derived from each season's base water tone:
    // warm jade-teal sunlit shallows -> crisp cerulean -> slate-blue mid -> deep indigo-teal channel.
    vec3 colShelf   = mix(alb * vec3(1.16, 1.25, 1.15), uMud * 1.12, 0.16);
    vec3 colShallow = alb * vec3(0.98, 1.12, 1.16);
    vec3 colMid     = alb * vec3(0.79, 0.94, 1.07);
    vec3 colDeep    = alb * vec3(0.56, 0.71, 0.90);
    float broad = texture(uCloud, wGrid * 0.028 + vec2(t6 * 0.002, 0.0)).r - 0.5;
    float med   = texture(uCloud, wGrid * 0.085 - flow * t6 * 0.012).r - 0.5;
    float dBand = depth + broad * 0.11 + med * 0.05 + bDith * 0.095;
    // Crisp stepped pixel-art contour bands (ordered-dithered at band borders, never blurry).
    vec3 c = dBand < 0.15 ? colShelf
           : dBand < 0.34 ? colShallow
           : dBand < 0.62 ? colMid
           : colDeep;
    // Subtle stylized mid-channel ripple patch for gentle tonal variation.
    float patchN = texture(uCloud, wGrid * 0.042 - flow * t6 * 0.016 + vec2(0.31, 0.17)).r;
    if (dBand >= 0.34 && patchN + bDith * 0.14 > 0.59) c = mix(c, colShallow, 0.28);
    // Crisp dark cool-indigo bank undercut hugging the sunward shoreline and bridge piers.
    float gradLen = length(depthGrad);
    vec2 inDir = gradLen > 1e-4 ? depthGrad / gradLen : vec2(0.0);
    vec2 sunXZ = normalize(uSun.xz + vec2(1e-5));
    float bankShade = clamp(dot(inDir, -sunXZ), 0.0, 1.0);
    if (depth + med * 0.04 < 0.14 && bankShade > 0.24 && gradLen > 0.025) {
      c *= vec3(0.68, 0.74, 0.84);
    }
    // Cast shadows (bridges, trees, banks) and cloud cover, quantized cleanly into cel steps.
    float sh = shadowAt(vW);
    float cl = cloudAt(vW);
    float sun = sh * cl;
    c *= mix(vec3(0.70, 0.77, 0.88), vec3(1.04, 1.03, 1.00), 0.32 * cl + 0.68 * sun);
    // Crisp broken hand-pixelled shoreline foam contour hugging banks, piers and ford edges.
    float shoreNoise = texture(uCloud, wGrid * 0.11 + vec2(0.0, t6 * 0.015)).r;
    float shoreBreath = 0.018 * sin(t6 * 1.4 + shoreNoise * 12.56);
    bool inShoreRim = depth > 0.015 && depth < (0.125 + shoreBreath);
    bool shoreBreak = shoreNoise + 0.06 * sin(t6 * 1.1 + broad * 8.0) > 0.44;
    // Secondary crisp shallow contour dash just offshore on sunlit sides.
    bool inOuterRim = depth > 0.175 && depth < 0.225 && shoreNoise > 0.60 && bankShade < 0.45;
    float shoreAmt = (inShoreRim && shoreBreak) ? (bankShade > 0.45 ? 0.55 : 0.92)
                   : inOuterRim ? 0.45 : 0.0;
    // Crisp stylized directional current dashes inside moving channels; calm horizontal bars on still water.
    float interior = depth > 0.11 ? 1.0 : 0.0;
    vec2 strokes = current > 0.08 ? waterStrokes(wGrid, dWdx, dWdy, uTime) * interior : vec2(0.0);
    float stillAmt = 0.0;
    if (current < 0.85 && interior > 0.5) {
      float sBar = texture(uCloud, vec2(wGrid.x * 0.036, wGrid.y * 0.165) + vec2(0.0, t6 * 0.005)).r;
      float sPulse = 0.05 * sin(t6 * 0.9 + wGrid.x * 0.25 + wGrid.y * 0.4);
      if (sBar + sPulse > 0.71) stillAmt = 0.72 * (1.0 - smoothstep(0.10, 0.85, current));
    }
    // Warm sunlit sky/foam highlight palette: golden-cream at dusk, crisp silver-ivory in overcast/summer.
    vec3 skyCol = min(mix(alb * 1.52 + vec3(0.14, 0.16, 0.16), uSunCol * 0.62 + uAmb * 0.48, 0.52), vec3(0.96, 0.96, 0.94));
    vec3 foamCol = mix(skyCol, vec3(0.95, 0.96, 0.94), 0.38);
    // Dark trough companion dashes give stylized pixel-art relief beside pale current streaks.
    if (strokes.y > 0.1) c = mix(c, colDeep * vec3(0.68, 0.74, 0.84), 0.58 * strokes.y);
    float litStroke = strokes.x * (0.35 + 0.65 * sh) * (0.68 + 0.32 * cl);
    if (litStroke > 0.1) c = mix(c, skyCol, 0.48 * litStroke);
    if (stillAmt > 0.1) c = mix(c, skyCol, 0.28 * stillAmt * (0.4 + 0.6 * sun));
    if (shoreAmt > 0.1) c = mix(c, foamCol, 0.42 * shoreAmt * (0.42 + 0.58 * sh));
    // Sparse, restrained sunlit 1-pixel water glints twinkling calmly on open sunlit water.
    float t5 = floor(uTime * 5.0) / 5.0;
    float glH = h21(floor(vW.xz * 2.5));
    if (interior > 0.5 && sh > 0.55 && glH > 0.980 && sin(t5 * 4.5 + glH * 62.8) > 0.72) {
      c = mix(c, mix(vec3(1.0, 0.99, 0.94), uSunCol, 0.45), 0.58);
    }
    c += fireLight(vW, vec3(0.0, 1.0, 0.0), 3.0) * (0.30 + 0.55 * max(litStroke, shoreAmt));
    if (uOverOn > 0.5) { vec4 ov = texture(uOver, uv); c = mix(c, ov.rgb, ov.a); }
    o = vec4(c, 1.0);
    return;
  }
  vec2 cell = floor(vW.xz * 2.0);
  vec2 wr = texture(uWear, uv).rg;
  float r = h21(cell);
  bool crop = t.a > 0.9 && t.a < 0.97;
  if (wr.r > 0.1 + r * 0.5) alb = crop ? mix(alb, vec3(0.62, 0.56, 0.36), 0.62) : mix(alb, uMud, 0.66);
  if (wr.g > 0.14 + r * 0.5) alb = mix(alb, uMud, 0.8);
  vec3 c = lit(alb, n, vW, 8.0) * (1.0 - vAO);
  if (t.a < 0.85) {
    // Shallow gravel fords: crisp stepped directional shallow ripples & pale foam glints.
    vec2 fGrid = (floor(vW.xz * 3.0) + 0.5) / 3.0;
    vec2 fGrad;
    vec4 fw = sampleWater(fGrid / uMapSize, fGrad);
    vec2 fflow = (fw.gb * 255.0 - 128.0) / 127.0;
    float ft = floor(uTime * 6.0) / 6.0;
    float fph = fract(ft * 0.24);
    vec2 fd = fflow * 1.4;
    float r0 = texture(uCloud, (fGrid - fd * fph) * 0.085).r;
    float r1 = texture(uCloud, (fGrid - fd * fract(fph + 0.5)) * 0.085).r;
    float rVal = mix(r0, r1, abs(2.0 * fph - 1.0));
    float bD = bayerLight(ivec2(floor(vW.xz * 3.0))) - 0.5;
    vec3 fordCol = mix(uAmb * 0.95 + vec3(0.04, 0.10, 0.14), uSunCol, 0.42);
    if (rVal + bD * 0.10 > 0.58) c = mix(c, min(fordCol * 1.18, vec3(0.94)), 0.46);
    else if (rVal + bD * 0.10 > 0.46) c = mix(c, fordCol * 0.86, 0.24);
  }
  if (uOverOn > 0.5) { vec4 ov = texture(uOver, uv); c = mix(c, ov.rgb, ov.a); }
  vec2 e = min(vW.xz, uMapSize - vW.xz);
  float edge = min(e.x, e.y);
  float fade = smoothstep(14.0, 0.0, edge + (r - 0.5) * 6.0);
  o = vec4(mix(c, uEdge, floor(fade * 4.0) / 4.0), 1.0);
}`;

const VS_GRASS = GLSL_COMMON + `
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aA;
layout(location=2) in vec3 aB;
uniform vec3 uRight;
out vec2 vUV; out vec3 vW; flat out float vType; flat out float vSeed; flat out float vHill;
void main() {
  vec2 uv = aCorner;
  float wear = texture(uWear, aA.xz / uMapSize).r;
  // Men wading through tall grass or standing corn push it down and aside, and it springs
  // back up behind them: the blades lean away from wherever the pressure is.
  vec2 cuv = aA.xz / uMapSize, qx = vec2(1.0 / uMapSize.x, 0.0), qz = vec2(0.0, 1.0 / uMapSize.y);
  float pr = texture(uPress, cuv).r;
  vec2 grad = vec2(texture(uPress, cuv + qx).r - texture(uPress, cuv - qx).r, texture(uPress, cuv + qz).r - texture(uPress, cuv - qz).r);
  float h = aA.w * (1.0 - 0.8 * smoothstep(0.1, 0.6, wear)) * (1.0 - 0.45 * pr);
  float w = h * 0.95 + 0.5;
  float gust = texture(uCloud, aA.xz * 0.012 + vec2(uTime * 0.05, uTime * 0.02)).r;
  float sway = (sin(uTime * 2.1 + aA.x * 0.33 + aA.z * 0.21 + aB.y * 5.0) * 0.1 + (gust - 0.5) * 0.7) * uv.y * h;
  vec3 p = aA.xyz + uRight * ((uv.x - 0.5) * w + sway) + vec3(0.0, uv.y * h, 0.0) - vec3(grad.x, 0.0, grad.y) * uv.y * h * 0.9;
  vUV = uv; vW = aA.xyz + vec3(0.0, 0.2, 0.0); vType = aB.x; vSeed = aB.y; vHill = aB.z;
  gl_Position = uVP * vec4(p, 1.0);
}`;
const FS_GRASS = GLSL_COMMON + `
in vec2 vUV; in vec3 vW; flat in float vType; flat in float vSeed; flat in float vHill;
uniform vec3 uTall[2]; uniform vec3 uWheat[2];
uniform vec3 uClass;
out vec4 o;
float h11(float p) { return fract(sin(p * 91.345) * 47453.5453); }
void main() {
  if (uDbg == 6 || uOverOn > 0.5) discard;
  float blades = 3.0;
  float k = floor(vUV.x * blades);
  float top = 0.5 + 0.5 * h11(k + vSeed * 37.0);
  if (vUV.y > top) discard;
  float wid = mix(0.95, 0.28, vUV.y / top);
  float f = fract(vUV.x * blades);
  if (abs(f - 0.5) * 2.0 > wid) discard;
  float t = floor((vUV.y / top) * 3.0) / 2.0;
  vec3 a = vType > 0.5 && vType < 1.5 ? uWheat[0] : uTall[0];
  vec3 b = vType > 0.5 && vType < 1.5 ? uWheat[1] : uTall[1];
  vec3 c = mix(a, b, t);
  if (vType > 1.5 && vType < 2.5) c = mix(a, b, t * 0.3);
  if (vType > 2.5) c = mix(a * 0.94, vec3(0.46, 0.5, 0.26), t);
  // Blade to blade the colour varies by a tenth either way, so a meadow is not combed fur.
  c *= 0.9 + 0.2 * h11(vSeed + k);
  float l = shadowAt(vW) * cloudAt(vW);
  o = vec4(c * (uAmb + uSunCol * l * 0.58 + fireLight(vW, vec3(0.0, 1.0, 0.0), 3.0) * 1.05) * vHill, 1.0);
  if (uDbg == 2) o = vec4(0.5, 1.0, 0.5, 1.0);
  if (uDbg == 3) o = vec4(uClass, 1.0);
  if (uDbg == 5) o = vec4(vec3(shadowAt(vW)), 1.0);
}`;

const VS_PART = GLSL_COMMON + `
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aP;
layout(location=2) in vec4 aC;
layout(location=3) in float aId;
uniform vec3 uRight; uniform vec3 uUp; uniform float uPPU;
uniform int uFireMode; // 0 = main particle pass (skips rising flames), 1 = GL_MAX fire-field heat pass (rising flames only)
flat out float vRadius; flat out float vPPU; flat out float vShadow; flat out float vHeat;
out vec2 vUV; out vec4 vC; out vec3 vW; flat out float vSunLit; flat out float vKind; flat out float vSeed; flat out float vPix;
void main() {
  vec2 q = aCorner - 0.5;
  float s = abs(aP.w);
  bool negId = aId < 0.0;
  float fracId = fract(abs(aId));
  bool ember = negId && aP.w < 0.0;
  bool flash = negId && !ember && fracId > 0.25 && fracId < 0.75;
  bool dirFlash = flash && aC.b < 0.0;
  bool flame = negId && !ember && !flash;
  if ((uFireMode == 1 && !flame) || (uFireMode == 0 && flame)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  bool chip = !negId && aP.w < 0.0;
  // Smoke carries a 0.5 (standard) or 0.75 (fire/flash-lit) fractional marker after its integer seed.
  bool smoke = !chip && !negId && fracId > 0.25;
  float heat = (smoke && fracId > 0.625) || (ember && fracId > 0.25) || dirFlash ? 1.0 : 0.0;
  float old = chip || flame || flash || ember ? 0.0 : 1.0 - clamp(aC.a, 0.0, 1.0);
  float wScale = ember ? (heat > 0.5 ? 0.95 : 1.05)
               : flash ? 1.32
               : flame ? 1.18
               : 1.0 + old * (smoke ? 0.52 : 0.38);
  float hScale = ember ? (heat > 0.5 ? 1.35 : 1.65)
               : flash ? 1.22
               : flame ? 2.05
               : 1.0 - old * (smoke ? 0.13 : 0.08);
  vec3 lift = flame ? uUp * (s * (0.34 + 0.18 * (1.0 - clamp(aC.a, 0.0, 1.0)))) : vec3(0.0);
  vec3 p;
  if (dirFlash) {
    // Project barrel / exhaust world vector onto camera plane for a true directional flame lance.
    vec3 dirW = normalize(vec3(aC.r, 0.06, aC.g));
    vec2 d2 = vec2(dot(dirW, uRight), dot(dirW, uUp));
    float dLen = length(d2);
    vec2 fwd = dLen > 0.04 ? d2 / dLen : vec2(1.0, 0.0);
    vec2 side = vec2(-fwd.y, fwd.x);
    float fore = clamp(dLen, 0.45, 1.0);
    float coneLen = s * (2.30 * fore + 0.52);
    float coneWid = s * (0.98 + 0.30 * (1.0 - fore));
    p = aP.xyz
      + (uRight * fwd.x + uUp * fwd.y) * (aCorner.x * coneLen - s * 0.12)
      + (uRight * side.x + uUp * side.y) * (q.y * coneWid);
  } else {
    p = aP.xyz + lift + uRight * q.x * s * wScale + uUp * q.y * s * hScale;
  }
  float sh = chip || negId ? 1.0 : shadowAt(aP.xyz);
  vUV = aCorner; vC = aC; vW = aP.xyz; vShadow = sh; vHeat = heat;
  vSunLit = chip || negId ? 1.0 : mix(0.50, 1.0, sh) * cloudAt(aP.xyz);
  vKind = ember ? 3.0 : flash ? 2.5 : flame ? 2.0 : chip ? 1.0 : smoke ? -1.0 : 0.0;
  vSeed = fract(floor(abs(aId)) * 0.6180339) * 97.0;
  vPix = s * uPPU;
  vPPU = uPPU;
  vRadius = 0.5 * s;
  gl_Position = uVP * vec4(p, 1.0);
}`;
const FS_PART = GLSL_COMMON + `
in vec2 vUV; in vec4 vC; in vec3 vW; flat in float vSunLit; flat in float vKind; flat in float vSeed; flat in float vPix;
flat in float vRadius; flat in float vPPU; flat in float vShadow; flat in float vHeat;
uniform sampler2D uSceneDepth;
uniform float uDepthSpan;
uniform vec3 uSunV;
uniform vec2 uWind;
uniform vec3 uClass;
uniform vec3 uClass2;
out vec4 o;
float bayer(ivec2 p) {
  int x = p.x & 3, y = p.y & 3;
  int b[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);
  return (float(b[y * 4 + x]) + 0.5) / 16.0;
}
// Evaluates one rounded sub-lobe of a grouped smoke billow, tracking the frontmost dome
// and the second-highest dome so inter-lobe creases shade cleanly.
void billow(vec2 p, vec2 c, float rad, inout float z1, inout float z2, inout vec2 dBest) {
  vec2 d = (p - c) / rad;
  float q = dot(d, d);
  if (q < 1.0) {
    float z = sqrt(1.0 - q);
    if (z > z1) { z2 = z1; z1 = z; dBest = d; }
    else if (z > z2) { z2 = z; }
  }
}
// Crisp pixel-art smoke shared by powder, rockets, chimneys and burning buildings:
// cauliflower sub-billows, 2x2 pixel-locked ordered dither, stepped cel lighting and fire underglow.
void drawSmoke() {
  float age = clamp(vC.a, 0.0, 1.0);
  float seed = fract(vSeed * 3.17);
  float s1 = fract(vSeed * 2.13), s2 = fract(vSeed * 5.47);
  float dirSign = fract(vSeed * 1.91) > 0.5 ? 1.0 : -1.0;
  // Snap puff-local coordinates slightly toward the puff's own pixel grid so billows and
  // shadow bands keep crisp pixel-art edges that drift steadily with the cloud.
  float grid = max(6.0, floor(vPix * 0.5) * 2.0);
  vec2 uvSnap = (floor(vUV * grid) + 0.5) / grid;
  vec2 p = mix(vUV, uvSnap, 0.65) * 2.0 - 1.0;
  // Gentle billow churn as the puff expands and drifts downwind.
  float roll = (1.0 - age) * 0.72 * dirSign;
  float ang = atan(p.y, p.x);
  float lobes = 0.78 + 0.13 * sin(ang * 3.0 + seed * 6.283 + roll)
              + 0.08 * sin(ang * 5.0 - seed * 12.0 - roll * 0.65);
  float r = length(p) / lobes;
  if (r > 1.0) discard;
  // Three clustered pixel-art cauliflower sub-lobes give sculptural crown and valley depth.
  float a = seed * 6.28318 + roll * 0.85;
  float z1 = 0.0, z2 = 0.0;
  vec2 dBest = vec2(0.0);
  billow(p, vec2(0.12 * cos(a), 0.18 + 0.08 * sin(a)), 0.58 + 0.06 * s1, z1, z2, dBest);
  billow(p, vec2(0.38 * cos(a + 2.1), 0.24 * sin(a + 2.1) - 0.04), 0.50 + 0.05 * s2, z1, z2, dBest);
  billow(p, vec2(0.36 * cos(a + 4.2), 0.22 * sin(a + 4.2) - 0.12), 0.48 + 0.05 * (1.0 - s1), z1, z2, dBest);
  float envZ = sqrt(max(0.0, 1.0 - min(0.98, r * r)));
  float domeZ = mix(envZ, max(z1, envZ * 0.6), 0.65);
  float crease = (1.0 - smoothstep(0.0, 0.34, z1 - z2)) * smoothstep(0.06, 0.40, z2);
  // Subtle rounded depth bias so puffs hug muzzles and roofs cleanly without harsh slicing.
  float halfChord = min(0.55, max(0.001, vRadius * domeZ * 0.38));
  gl_FragDepth = max(0.0, gl_FragCoord.z - halfChord / uDepthSpan);
  // Dense core thinning into crisp ragged pixel-art patches via 2x2 Bayer+hash dither.
  float isSoot = 1.0 - smoothstep(0.42, 0.72, vC.r);
  float bill = 0.64 + 0.70 * domeZ - 0.15 * crease
             + 0.14 * sin(p.x * 4.2 + seed * 7.0 + roll) * sin(p.y * 3.8 - seed * 3.0);
  float dens = (1.0 - smoothstep(0.24, 1.0, r)) * mix(mix(0.42, 0.52, isSoot), 1.16, pow(max(age, 0.0001), 0.68)) * bill;
  if (dens < mix(0.28, 0.36, isSoot)) discard;
  ivec2 cell = ivec2(floor(vUV * max(vPix, 2.0))) / 2;
  float hn = fract(sin(float(cell.x) * 12.9898 + float(cell.y) * 78.233 + seed * 37.0) * 43758.5453);
  float bVal = bayer(cell);
  // Dark fire soot uses lower random hash weight so puffs stay clumped on bright snow
  // instead of breaking into salt-and-pepper noise.
  if (dens < mix(bVal, hn, mix(0.50, 0.24, isSoot))) discard;
  if (uDbg == 6) discard;
  if (uDbg == 3) { o = vec4(uClass, 1.0); return; }
  if (uDbg == 2 || uDbg == 5) { o = vec4(vec3(uDbg == 5 ? vShadow : 0.5), 1.0); return; }
  // Stepped 4-band pixel-art billow shading with subtle 2x2 Bayer dither at band borders.
  vec3 nMacro = vec3(p * 0.9, envZ);
  vec3 nLobe = vec3(dBest, max(0.08, z1));
  vec3 n = normalize(mix(nMacro, nLobe, z1 > 0.01 ? 0.56 : 0.0));
  float l = dot(n, uSunV) - crease * 0.42
          + 0.12 * sin(p.x * 4.5 + seed * 9.0) * sin(p.y * 4.2 - seed * 5.0);
  float ld = l + (vSunLit - 0.85) * 0.42 + (bVal - 0.5) * mix(0.13, 0.07, isSoot);
  vec3 hi = vec3(1.00, 1.00, 0.99);
  vec3 warm = vec3(0.89, 0.90, 0.92);
  vec3 mid = vec3(0.69, 0.73, 0.80);
  vec3 cool = vec3(0.45, 0.51, 0.63);
  // For dark fire soot, restrict shading to two neighbouring dark-soot tones to prevent
  // harsh salt-and-pepper contrast against bright snow while preserving sculpted billows.
  vec3 c = isSoot > 0.5
    ? (ld > 0.14 ? vec3(0.86, 0.85, 0.86) : vec3(0.64, 0.65, 0.70))
    : (ld > 0.50 ? hi : ld > 0.14 ? warm : ld > -0.20 ? mid : cool);
  // Older smoke cools and softens toward battle-haze grey.
  c = mix(c, mix(cool, mid, 0.48), smoothstep(0.64, 1.0, r) * 0.28 + (1.0 - age) * 0.26);
  // Crisp darker underside rim lifts clouds above the ground and snow, with a subtle
  // pixel-art shadow-edge accent echoing the voxel silhouette pass.
  if (p.y < -0.26 && (r > 0.62 || domeZ < 0.45)) c = mix(c, cool * 0.70, mix(0.72, 0.38, isSoot));
  if (r > 0.82 && ld < 0.06) c = mix(c, cool * 0.60, mix(0.56, 0.25, isSoot));
  vec3 lit = uAmb * 0.58 + uSunCol * (0.34 + 0.34 * vSunLit);
  // Dynamic world firelight warms smoke banks drifting near fires, cannons and explosions.
  vec3 fl = fireLight(vW, vec3(0.0, -0.7, 0.0), 3.0);
  float flMask = mix(0.45, 1.15, smoothstep(0.35, -0.65, p.y));
  vec3 col = c * vC.rgb * lit + (0.32 + 0.68 * vC.rgb) * fl * flMask * mix(0.72, 0.42, isSoot);
  // Crisp pixel-art fire/flash underglow on hot smoke (building fires, explosions, fresh blast core).
  if (vHeat > 0.5) {
    float soot = 1.0 - smoothstep(0.50, 0.84, vC.r);
    if (soot > 0.1) {
      // Subtle ember glow along the underside right above the flames; upper smoke stays dark soot.
      float under = smoothstep(0.06, -0.82, p.y) * smoothstep(0.58, 0.96, age);
      float glow = under * (0.62 + 0.38 * (1.0 - domeZ) + 0.22 * crease) * soot;
      float gd = glow + (bVal - 0.5) * 0.12;
      if (gd > 0.56) col = mix(col, vec3(0.95, 0.44, 0.10), 0.68);
      else if (gd > 0.30) col = mix(col, vec3(0.64, 0.16, 0.04), 0.52);
    } else {
      // Very brief incandescent flash-kiss on short-lived muzzle/rocket core puffs only.
      float coreFlash = smoothstep(0.72, 0.98, age) * smoothstep(0.88, 0.0, r);
      float gd = coreFlash + (bVal - 0.5) * 0.15;
      if (gd > 0.54) col = mix(col, vec3(1.0, 0.88, 0.56), 0.62);
      else if (gd > 0.28) col = mix(col, vec3(0.98, 0.64, 0.26), 0.34);
    }
  }
  o = vec4(col, 1.0);
}
void main() {
  gl_FragDepth = gl_FragCoord.z;
  if (vKind < -0.5) { drawSmoke(); return; }
  ivec2 ip = ivec2(gl_FragCoord.xy);
  if (vKind > 2.75) {
    // Crisp pixel-art glowing embers and fast powder sparks.
    if (uDbg == 6) discard;
    float life = clamp(vC.a, 0.0, 1.0);
    float pix = clamp(vPix, 3.0, 14.0);
    vec2 uv = (floor(vUV * pix) + 0.5) / pix;
    vec2 q = uv * 2.0 - 1.0;
    float sway = vHeat > 0.5 ? sin(uTime * 10.0 + vSeed * 4.0) * 0.24 : sin(vSeed + 2.0 * life) * 0.28;
    q.x -= q.y * sway;
    float stroke = abs(q.x) + abs(q.y) * (vHeat > 0.5 ? 0.92 : 0.72);
    float twinkle = vHeat > 0.5 ? 0.74 + 0.26 * sin(uTime * 19.0 + vSeed * 7.0) : 1.0;
    float rad = mix(0.45, 0.98, pow(max(life, 0.001), 0.45)) * twinkle;
    if (stroke > rad) discard;
    if (uDbg == 3) { o = vec4(uClass2, 1.0); return; }
    if (uDbg == 2 || uDbg == 5) { o = vec4(vec3(0.5), 1.0); return; }
    float heat = clamp(life * 1.15 - 0.35 * (stroke / max(rad, 0.01)), 0.0, 1.0);
    vec3 col = heat > 0.68 ? vec3(1.0, 0.96, 0.68)
             : heat > 0.36 ? vec3(1.0, 0.62, 0.16)
             : vec3(0.78, 0.18, 0.05);
    o = vec4(col, 1.0); return;
  }
  if (vKind > 2.25) {
    // Directional muzzle/rocket flame lance (vHeat > 0.5) or radial explosion starburst.
    if (uDbg == 6) discard;
    float life = clamp(vC.a, 0.0, 1.0);
    ivec2 cell = ivec2(floor(vUV * max(vPix, 2.0))) / 2;
    float bVal = bayer(cell);
    if (vHeat > 0.5) {
      float pix = clamp(vPix * 1.35, 6.0, 26.0);
      vec2 uv = (floor(vUV * pix) + 0.5) / pix;
      float envLen = mix(0.34, 1.0, pow(max(life, 0.001), 0.38));
      float u = uv.x / max(envLen, 0.01);
      if (u > 1.0) discard;
      float ly = uv.y * 2.0 - 1.0;
      // Flush bore throat at muzzle lip, flaring side gas collar, tapering to jagged supersonic tongue.
      float body = mix(0.44, 0.92, smoothstep(0.0, 0.20, u)) * (1.0 - smoothstep(0.22, 1.0, u));
      float collar = exp(-pow((u - 0.11) / 0.10, 2.0)) * 0.46 * life;
      float jag = 0.18 * sin(u * 13.0 + vSeed * 5.0 + uTime * 22.0) * smoothstep(0.08, 0.75, u);
      float lim = max(body + jag, collar);
      float nd = abs(ly) / max(lim, 0.001);
      if (nd > 1.0) discard;
      if (life < 0.35 && (u > life * 2.6 + (bVal - 0.5) * 0.3 || nd > 0.85)) discard;
      float surfaceDepth = texelFetch(uSceneDepth, ip, 0).r;
      float clearance = (surfaceDepth - gl_FragCoord.z) * uDepthSpan;
      float flashRad = max(0.001, vRadius * 0.85);
      if (clearance < -flashRad * 1.4) discard;
      gl_FragDepth = max(0.0, gl_FragCoord.z - flashRad * 0.9 / uDepthSpan);
      if (uDbg == 3) { o = vec4(uClass2, 1.0); return; }
      if (uDbg == 2 || uDbg == 5) { o = vec4(vec3(0.5), 1.0); return; }
      float intensity = clamp(-vC.b, 0.25, 1.0);
      float heat = clamp((1.0 - u * 0.72) * (1.0 - nd * 0.55) * mix(0.65, 1.25, life) * intensity + (bVal - 0.5) * 0.12, 0.0, 1.0);
      vec3 col = heat > 0.64 ? vec3(1.0, 0.99, 0.84)
               : heat > 0.40 ? vec3(1.0, 0.80, 0.24)
               : heat > 0.18 ? vec3(0.98, 0.44, 0.08)
               : vec3(0.80, 0.18, 0.04);
      o = vec4(col, 1.0); return;
    }
    float pix = clamp(vPix, 5.0, 22.0);
    vec2 uv = (floor(vUV * pix) + 0.5) / pix;
    vec2 q = uv * 2.0 - 1.0;
    float ang = atan(q.y, q.x) + vSeed * 6.283;
    float spikes = 0.62 + 0.28 * abs(sin(ang * 2.5 + vSeed * 3.1))
                 + 0.14 * sin(ang * 5.0 - vSeed * 7.0 + uTime * 18.0);
    float env = mix(0.32, 1.04, pow(max(life, 0.001), 0.42));
    float d = length(q) / (spikes * env);
    if (d > 1.0) discard;
    if (life < 0.38 && d > life * 2.3 + (bVal - 0.5) * 0.35) discard;
    float surfaceDepth = texelFetch(uSceneDepth, ip, 0).r;
    float clearance = (surfaceDepth - gl_FragCoord.z) * uDepthSpan;
    float flashRad = max(0.001, vRadius * 0.75 * sqrt(max(0.0, 1.0 - d * d)));
    if (clearance < -flashRad * 1.2) discard;
    gl_FragDepth = max(0.0, gl_FragCoord.z - flashRad * 0.85 / uDepthSpan);
    if (uDbg == 3) { o = vec4(uClass2, 1.0); return; }
    if (uDbg == 2 || uDbg == 5) { o = vec4(vec3(0.5), 1.0); return; }
    float heat = clamp((1.0 - d) * mix(0.55, 1.22, life) + (bVal - 0.5) * 0.12, 0.0, 1.0);
    vec3 rimCol = vec3(0.86, 0.22, 0.05) * mix(vec3(1.0), vC.rgb, 0.35);
    vec3 midCol = mix(vec3(1.0, 0.54, 0.10), vC.rgb * vec3(1.0, 0.85, 0.45), 0.45);
    vec3 hotCol = vec3(1.0, 0.97, 0.78);
    vec3 col = heat > 0.62 ? hotCol : heat > 0.28 ? midCol : rimCol;
    o = vec4(col, 1.0); return;
  }
  if (vKind > 1.5) {
    // Rising fire tongues write scalar heat into the GL_MAX fire-field buffer so overlapping
    // flames merge into a single seamless blaze with one shared outer contour.
    if (uDbg == 6) discard;
    float life = clamp(vC.a, 0.0, 1.0);
    float ignite = smoothstep(0.72, 1.0, life);
    // 12 fps stepped animation with per-seed phase offset so tongues snap independently.
    float t12 = floor(uTime * 12.0 + vSeed * 7.0) / 12.0;
    float rise = vUV.y;
    float ph = vSeed * 3.1 + t12 * 10.5 + (1.0 - life) * 4.6;
    float windLean = clamp(uWind.x * 0.24, -0.44, 0.44) * smoothstep(0.06, 0.94, rise);
    float wave = (0.18 * sin(ph + 5.6 * rise) + 0.08 * cos(ph * 1.7 - 8.4 * rise)) * smoothstep(0.08, 0.92, rise);
    float fx = (vUV.x * 2.0 - 1.0) - windLean - wave;
    // Sleeker, taller tongue tapering to a crisp 1-2px forked tip at the crest.
    float taper = mix(0.82, 0.09, smoothstep(0.05, 0.94, rise));
    vec2 qt = vec2(fx / taper, (rise - 0.34) / 0.52);
    float dMain = length(qt);
    float sideSign = fract(vSeed * 1.73) > 0.5 ? 1.0 : -1.0;
    float secH = 0.54 + 0.18 * fract(vSeed * 2.91);
    vec2 qs = vec2((fx - sideSign * (0.24 + 0.11 * rise)) / mix(0.32, 0.12, rise), (rise - secH * 0.62) / (0.34 * secH));
    float dSec = length(qs);
    float k = 0.20;
    float h = clamp(0.5 + 0.5 * (dSec - dMain) / k, 0.0, 1.0);
    float d = mix(dSec, dMain, h) - k * h * (1.0 - h);
    float tiny = clamp((3.4 - vPix) / 2.2, 0.0, 1.0);
    float env = mix(0.48, 1.02, pow(max(life, 0.0001), 0.50)) + 0.14 * tiny;
    float nd = d / max(env, 0.001);
    if (nd > 1.0) discard;
    // Crisp flame fork cut near the upper tongue.
    float notch = smoothstep(0.46, 0.86, rise) * (1.0 - smoothstep(0.015, 0.09, abs(fx - sideSign * 0.10)));
    if (notch > 0.55) discard;
    float surfaceDepth = texelFetch(uSceneDepth, ip, 0).r;
    float clearance = (surfaceDepth - gl_FragCoord.z) * uDepthSpan;
    float flameRad = max(0.001, vRadius * 0.78 * sqrt(max(0.0, 1.0 - nd * nd)));
    if (clearance < -flameRad * 1.35) discard;
    // Output smooth heat field [0..1] for GL_MAX merging; hot white heart stays concentrated near the base.
    float coreDist = length(vec2(fx / 0.38, (rise - 0.22) / 0.28));
    float baseHeat = mix(1.0 - nd, max(0.0, 1.0 - coreDist), 0.42);
    float heat = clamp(
      baseHeat * mix(0.45, 1.08, pow(max(life, 0.0001), 0.52))
      + 0.10 * ignite + 0.12 * tiny - 0.36 * smoothstep(0.42, 0.94, rise),
      0.0, 1.0
    );
    o = vec4(heat, 0.0, 0.0, 1.0);
    return;
  }
  if (vKind > 0.5) { if (uDbg == 6) discard; o = vec4(uDbg == 3 ? uClass2 : vC.rgb, 1.0); return; }
  if (uDbg == 6) discard;
  vec2 p = vUV * 2.0 - 1.0;
  float seed = fract(vSeed * 3.17);
  float age = clamp(vC.a, 0.0, 1.0);
  float fresh = smoothstep(0.08, 0.85, age);
  float burst = smoothstep(0.74, 0.98, age);
  // Distinguish chromatic impact/hoof dust from achromatic powder smoke and dark fire soot.
  float cMax = max(vC.r, max(vC.g, vC.b));
  float cMin = min(vC.r, min(vC.g, vC.b));
  float isDust = smoothstep(0.03, 0.09, cMax - cMin);
  float soot = (1.0 - isDust) * (1.0 - smoothstep(0.40, 0.78, cMin));
  // Four overlapping rounded sub-lobes form a grouped illustrated cauliflower billow.
  float opening = smoothstep(0.02, 0.78, 1.0 - age);
  float roll = mix(opening * 1.32, (1.0 - age) * 0.35, isDust)
             * (fract(vSeed * 1.91) > 0.5 ? 1.0 : -1.0);
  float a = seed * 6.28318 + roll;
  // Bend the lower skirt back into the rising crown. The bend belongs to the
  // puff, so its silhouette follows the smoke through camera pans.
  float brush = (1.0 - isDust) * smoothstep(3.0, 9.0, vPix);
  p.x += brush * (0.09 + 0.10 * opening) * sin(3.5 * p.y + a);
  float s1 = fract(vSeed * 2.13), s2 = fract(vSeed * 5.47);
  vec2 dustStretch = vec2(1.0 + 0.08 * isDust, 1.0 - 0.10 * isDust);
  float dustRad = mix(1.0, 0.88, isDust);
  float z1 = 0.0, z2 = 0.0;
  vec2 dBest = vec2(0.0);
  billow(p, vec2(0.14 * cos(a), 0.19 + 0.09 * sin(a)) * dustStretch, (0.50 + 0.05 * s1) * dustRad, z1, z2, dBest);
  billow(p, vec2(0.45 * cos(a + 2.08), 0.30 * sin(a + 2.08) + 0.04) * dustStretch, (0.43 + 0.04 * s2) * dustRad, z1, z2, dBest);
  billow(p, vec2(0.46 * cos(a + 4.18), 0.28 * sin(a + 4.18) - 0.08) * dustStretch, (0.41 + 0.04 * (1.0 - s1)) * dustRad, z1, z2, dBest);
  billow(p, vec2(0.30 * cos(a + 5.45), -0.28 + 0.11 * sin(a + 5.45)) * dustStretch, (0.37 + 0.04 * (1.0 - s2)) * dustRad, z1, z2, dBest);
  if (z1 <= 0.0) discard;
  float rEnv = clamp(length(p) / 0.88, 0.0, 1.0);
  float sphereZ = mix(sqrt(max(0.0, 1.0 - rEnv * rEnv)), z1, 0.62);
  float crease = (1.0 - smoothstep(0.0, 0.34, z1 - z2)) * smoothstep(0.06, 0.42, z2);
  // Grouped billow dome normal + crease valley darkening (computed before density so sunlit
  // billow crowns hold sculptural form while skirts and banks open gracefully).
  vec3 nLobe = vec3(dBest, max(0.05, z1));
  vec3 nMacro = vec3(p * 0.88, sqrt(max(0.02, 1.0 - min(0.96, dot(p * 0.88, p * 0.88)))));
  float lobeWeight = mix(0.38, 0.74, fresh) * smoothstep(2.5, 7.5, vPix);
  vec3 n = normalize(mix(nMacro, nLobe, lobeWeight));
  float l = dot(n, uSunV) - crease * mix(0.12, 0.34, fresh);
  // Dome-profiled density: billow crowns stay readable as grouped clumps while skirts feather
  // smoothly. The colour pass composites these domes as translucent paint shapes.
  float dome = smoothstep(0.0, 0.78, z1) * (1.0 - 0.34 * smoothstep(0.42, 1.0, rEnv));
  float crestBoost = 0.15 * smoothstep(0.10, 0.58, l);
  float coreAmp = mix(mix(0.44, 0.78, smoothstep(0.06, 0.75, age)), 1.08, burst);
  coreAmp += 0.18 * soot * fresh;
  coreAmp = mix(coreAmp, mix(0.48, 1.02, pow(max(age, 0.0001), 0.65)), isDust);
  float dens = (dome * coreAmp + crestBoost * dome * fresh) * (1.0 - 0.14 * crease);
  // Depth-aware rounded volume clearance + scene silhouette preservation through banks.
  float halfChord = max(0.001, vRadius * sphereZ);
  float surfaceDepth = texelFetch(uSceneDepth, ip, 0).r;
  float clearance = (surfaceDepth - gl_FragCoord.z) * uDepthSpan;
  dens *= clamp(0.5 + clearance / (2.0 * halfChord), 0.0, 1.0);
  gl_FragDepth = max(0.0, gl_FragCoord.z - halfChord / uDepthSpan);
  if (dens < 0.04) discard;
  ivec2 dMax = textureSize(uSceneDepth, 0) - ivec2(1);
  float dL = texelFetch(uSceneDepth, clamp(ip + ivec2(-1, 0), ivec2(0), dMax), 0).r;
  float dR = texelFetch(uSceneDepth, clamp(ip + ivec2( 1, 0), ivec2(0), dMax), 0).r;
  float dD = texelFetch(uSceneDepth, clamp(ip + ivec2( 0,-1), ivec2(0), dMax), 0).r;
  float dU = texelFetch(uSceneDepth, clamp(ip + ivec2( 0, 1), ivec2(0), dMax), 0).r;
  float edgeJump = max(max(abs(surfaceDepth - dL), abs(surfaceDepth - dR)), max(abs(surfaceDepth - dD), abs(surfaceDepth - dU))) * uDepthSpan;
  float silThresh = max(0.85, 2.6 / max(vPPU, 1.0));
  float sil = smoothstep(silThresh, silThresh * 2.2, edgeJump);
  dens *= 1.0 - 0.42 * sil * (1.0 - 0.48 * burst);
  if (sil > 0.15) dens = min(dens, mix(0.54, 0.88, burst));
  // Erode between lobes as smoke clears. These broad openings travel with the puff.
  float hollow = 0.5 + 0.5 * sin(p.x * 4.8 + seed * 6.28 + opening)
                            * cos(p.y * 4.1 - seed * 4.0);
  float cut = (1.0 - fresh) * (0.11 + 0.25 * hollow);
  float edge = smoothstep(cut, cut + 0.12, z1);
  float opacity = edge * dens * mix(0.08, 0.94, age * age);
  if (opacity < (uDbg == 0 || uDbg == 4 ? 0.009 : 0.06)) discard;
  if (uDbg == 3) { o = vec4(uClass, 1.0); return; }
  if (uDbg == 2) { o = vec4(vec3(0.5), 1.0); return; }
  if (uDbg == 5) { o = vec4(vec3(vShadow), 1.0); return; }
  float sunLit = vSunLit;
  // Powder smoke uses a warm-lit to cool-slate ramp; impact dust keeps a warm earth-neutral
  // ramp so soil, mud and masonry dust stay distinctly pigmented rather than turning blue-grey.
  vec3 warm = mix(vec3(1.0, 0.98, 0.93), vec3(1.03, 0.99, 0.91), isDust);
  vec3 mid = mix(vec3(0.83, 0.85, 0.88), vec3(0.90, 0.88, 0.83), isDust);
  vec3 cool = mix(vec3(0.52, 0.58, 0.68), vec3(0.65, 0.60, 0.54), isDust);
  vec3 litHi = mix(mid, warm, smoothstep(0.38, 0.86, sunLit));
  float bHi = smoothstep(0.24, 0.36, l);
  float bMid = smoothstep(-0.10, 0.04, l);
  vec3 c = mix(mix(cool, mid, bMid), litHi, bHi);
  // Lay in a connected lavender-grey fold where two lobes turn under one
  // another, with a short ivory stroke on the shoulder turned to the sun.
  vec2 lightSide = uSunV.xy / max(0.25, length(uSunV.xy));
  float facing = dot(dBest, lightSide);
  float fold = smoothstep(0.28, 0.78, crease) * (1.0 - smoothstep(0.26, 0.70, facing));
  float crown = smoothstep(0.32, 0.54, facing) * (1.0 - smoothstep(0.62, 0.83, facing))
              * smoothstep(0.50, 0.74, z1) * (1.0 - crease);
  float paint = brush * fresh;
  c = mix(c, vec3(0.51, 0.50, 0.59), 0.58 * paint * fold);
  c = mix(c, vec3(1.04, 0.98, 0.86), 0.50 * paint * crown * sunLit);
  // Sculpt dark fire soot billows with stronger crest/trough contrast so plumes read cleanly.
  c = mix(c, c * vec3(1.16, 1.09, 1.00), 0.40 * soot * bHi);
  c = mix(c, c * vec3(0.72, 0.75, 0.82), 0.40 * soot * (1.0 - bMid));
  vec3 haze = mix(cool, mid, 0.38 * sunLit);
  c = mix(c, haze, smoothstep(0.66, 1.0, rEnv) * 0.24 + (1.0 - age) * mix(0.40, 0.22, isDust));
  // Darker lower rim lifts billows off the ground and separates pale smoke on winter snow.
  float rimUnder = smoothstep(-0.06, -0.56, p.y) * smoothstep(0.64, 0.14, z1);
  float rimShade = smoothstep(0.10, -0.26, l) * smoothstep(0.44, 0.12, z1);
  c = mix(c, cool * 0.76, (0.54 * rimUnder + 0.24 * rimShade) * mix(0.35, 1.0, fresh));
  // Backlit sun scatter through thin powder smoke (dust and dark soot absorb more light).
  float thickness = sphereZ * mix(0.65, 1.0, fresh);
  float transmission = exp2(-1.6 * thickness);
  float powder = (1.0 - isDust) * smoothstep(0.55, 0.92, cMin);
  float rim = smoothstep(0.15, 0.9, -uSunV.z) * transmission * powder;
  vec3 direct = c * (0.44 + 0.14 * transmission) + vec3(0.20, 0.16, 0.10) * rim;
  vec3 col = vC.rgb * (c * uAmb * 0.68 + direct * uSunCol * sunLit);
  // Faint ember underglow kisses only the lower belly of fresh heavy building-fire soot.
  float fireGlow = smoothstep(0.70, 1.0, soot) * smoothstep(0.55, 1.0, age) * smoothstep(0.12, -0.70, p.y);
  col += vec3(0.15, 0.045, 0.012) * fireGlow;
  o = vec4(col, min(opacity, 1.0));
}`;

const VS_BLOB = GLSL_COMMON + `
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aB;
out vec2 vP;
flat out float vSoft;
void main() {
  vP = aCorner * 2.0 - 1.0;
  vSoft = aB.w < 0.0 ? 1.0 : 0.0;
  float r = abs(aB.w);
  gl_Position = uVP * vec4(aB.x + vP.x * r, aB.y, aB.z + vP.y * r, 1.0);
}`;
const FS_BLOB = `#version 300 es
precision highp float;
in vec2 vP;
flat in float vSoft;
uniform vec3 uTint;
out vec4 o;
void main() {
  float r = dot(vP, vP);
  if (r > 1.0) discard;
  float a = vSoft > 0.5 ? (r < 0.36 ? 0.15 : r < 0.72 ? 0.095 : 0.045) : (r < 0.42 ? 0.52 : 0.26);
  o = vec4(uTint, a);
}`;

const VS_FULL = `#version 300 es
out vec2 vUV;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUV = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const FS_OUTLINE = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uCol;
uniform sampler2D uDep;
uniform float uThresh;
uniform float uDark;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 cc = texelFetch(uCol, p, 0);
  vec3 c = cc.rgb;
  float d = texelFetch(uDep, p, 0).r;
  // The nearest of all eight neighbours, so that stepped and rounded edges (a wall's coping, a
  // crown) are outlined all the way round, not only where an edge runs square to the pixels.
  float near = 1e9;
  ivec2 q = ivec2(0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    if (i == 0 && j == 0) continue;
    float v = texelFetch(uDep, p + ivec2(i, j), 0).r;
    // Diagonal neighbours count for a little less, so a corner is not doubled.
    if (i != 0 && j != 0) v += uThresh * 0.5;
    if (v < near) { near = v; q = ivec2(i, j); }
  }
  float fa = texelFetch(uCol, p + q, 0).a;
  bool leafFront = fa < 0.6, leafBack = cc.a < 0.6, figBack = cc.a > 0.6 && cc.a < 0.85;
  // The ground just behind a figure's edge: darkened into an outline on light ground, but on
  // dark ground (mud, ploughland, shade) a dark outline vanishes, so there it is lightened into
  // a thin rim instead.
  if (d - near > uThresh) {
    float l = dot(c, vec3(0.3, 0.59, 0.11));
    // Inside a tree's crown (leaves in front of leaves): barely a line, a little more between
    // one tree and the next. Elsewhere a darker, cooler shade of what lies behind, as a pixel
    // artist outlines, not a black line.
    if (leafFront && fa < 0.3) {}
    else if (leafFront && leafBack) c *= mix(1.0, d - near > uThresh * 6.0 ? 0.8 : 0.92, uDark);
    else if (!figBack && l < 0.3 && uDark > 0.0) c = c * (1.0 + 0.55 * uDark) + 0.035 * uDark;
    else {
      // Selective outlining: the line is a darker, cooler shade of the thing outlined, not of
      // the ground behind it, so a tree has a dark green line, a wall a dark grey one.
      vec3 obj = texelFetch(uCol, p + q, 0).rgb;
      vec3 ink = obj * vec3(0.4, 0.42, 0.5);
      c = mix(c, ink, 0.85 * uDark);
    }
  }
  o = vec4(c, 1.0);
}`;
const FS_FIRE_COMP = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uFire;
uniform int uDbg;
uniform vec3 uClass2;
out vec4 o;
float bayer(ivec2 p) {
  int x = p.x & 3, y = p.y & 3;
  int b[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);
  return (float(b[y * 4 + x]) + 0.5) / 16.0;
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float heat = texelFetch(uFire, p, 0).r;
  if (heat < 0.14) discard;
  if (uDbg == 6) discard;
  if (uDbg == 3) { o = vec4(uClass2, 1.0); return; }
  if (uDbg == 2 || uDbg == 5) { o = vec4(vec3(0.5), 1.0); return; }
  float b = (bayer(p / 2) - 0.5) * 0.09;
  float hd = heat + b;
  // Unified 4-band pixel-art fire ramp + deep maroon ONLY on the single outer perimeter.
  // White-yellow heart stays compact (~10% of blaze area) at the hottest base.
  vec3 col = hd > 0.85 ? vec3(1.00, 0.96, 0.76)
           : hd > 0.62 ? vec3(1.00, 0.72, 0.16)
           : hd > 0.36 ? vec3(0.95, 0.35, 0.06)
           : hd > 0.21 ? vec3(0.62, 0.11, 0.04)
           : vec3(0.32, 0.06, 0.03);
  o = vec4(col, 1.0);
}`;
const FS_FINAL = `#version 300 es
precision highp float;
uniform sampler2D uCol;
uniform sampler2D uDep;
uniform float uFade;
uniform vec3 uGrade;
uniform vec2 uRes;
uniform int uDbg;
uniform vec3 uDR;
uniform int uScale;
out vec4 o;
float bayer(ivec2 p) {
  int x = p.x & 3, y = p.y & 3;
  int b[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);
  return (float(b[y * 4 + x]) + 0.5) / 16.0 - 0.5;
}
void main() {
  // The scene's own pixel, so that a scene drawn at half size is doubled exactly, dither and all.
  ivec2 p = ivec2(gl_FragCoord.xy) / uScale;
  vec3 c = texelFetch(uCol, p, 0).rgb;
  if (uDbg == 1) {
    // Distance from the eye, white near and black far, over the range uDR (near, far, depth scale).
    float dist = texelFetch(uDep, p, 0).r * uDR.z;
    o = vec4(vec3(1.0 - clamp((dist - uDR.x) / (uDR.y - uDR.x), 0.0, 1.0)), 1.0);
    return;
  }
  if (uDbg == 4) { o = vec4(vec3(dot(c, vec3(0.3, 0.59, 0.11))), 1.0); return; }
  if (uDbg > 0) { o = vec4(c, 1.0); return; }
  c *= uGrade;
  vec2 q = vec2(p) / uRes - 0.5;
  c *= 1.0 - dot(q, q) * 0.36;
  float lv = 26.0;
  c = floor(c * lv + 0.5 + bayer(p / 2) * 0.32) / lv;
  o = vec4(c * uFade, 1.0);
}`;

function compile(gl, vs, fs, name) {
  const mk = (t, s) => {
    const sh = gl.createShader(t);
    gl.shaderSource(sh, s);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(name + ': ' + gl.getShaderInfoLog(sh));
    return sh;
  };
  const p = gl.createProgram();
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ': ' + gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    const nm = info.name.replace('[0]', '');
    u[nm] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

class Camera {
  constructor() {
    this.x = 160; this.z = 128; this.yaw = 0; this.pitch = 0.58;
    this.ppu = 4; this.ty = 4;
    this.w = 640; this.h = 360;
    // How many of the overlay's pixels each pixel of the drawn scene covers (1, or 2 at the
    // closest zoom of the pixel look, where the scene is drawn at half size and doubled).
    this.scale = 1;
  }
  update() {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), D = 400;
    this.fwd = [-Math.sin(this.yaw) * cp, -sp, -Math.cos(this.yaw) * cp];
    this.right = [Math.cos(this.yaw), 0, -Math.sin(this.yaw)];
    this.up = cross3(this.right, this.fwd);
    const t = [this.x, this.ty, this.z];
    const eye = [t[0] - this.fwd[0] * D, t[1] - this.fwd[1] * D, t[2] - this.fwd[2] * D];
    const view = mat4Look(eye, t, [0, 1, 0]);
    // Snapping the view to the pixel grid keeps static pixels stable while panning.
    const sn = this.ppu / this.scale;
    view[12] = Math.round(view[12] * sn) / sn;
    view[13] = Math.round(view[13] * sn) / sn;
    const hw = this.w / (2 * this.ppu), hh = this.h / (2 * this.ppu);
    this.hw = hw; this.hh = hh;
    // For the test of what is in view (inView in scene.js).
    this.cyaw = Math.cos(this.yaw); this.syaw = Math.sin(this.yaw); this.vh = hh / sp;
    this.near = 1; this.far = 900;
    this.proj = mat4Ortho(-hw, hw, -hh, hh, this.near, this.far);
    this.vp = mat4Mul(this.proj, view);
  }
  project(x, y, z) {
    const m = this.vp;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    return [(cx * 0.5 + 0.5) * this.w, (0.5 - cy * 0.5) * this.h];
  }
  // Intersects the view ray through a low-res screen point with the terrain.
  unproject(sx, sy, map) {
    const dx = (sx / this.w - 0.5) * 2 * this.hw, dy = (0.5 - sy / this.h) * 2 * this.hh;
    const f = this.fwd, r = this.right, u = this.up;
    const ox = this.x + r[0] * dx + u[0] * dy, oy = this.ty + r[1] * dx + u[1] * dy, oz = this.z + r[2] * dx + u[2] * dy;
    let y = this.ty;
    let x = ox, z = oz;
    for (let i = 0; i < 6; i++) {
      const t = (y - oy) / f[1];
      x = ox + f[0] * t; z = oz + f[2] * t;
      y = map.height(x, z);
    }
    return [x, z];
  }
}

class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, depth: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    // A browser with its graphics acceleration turned off draws WebGL on the processor, and the
    // game runs at a fraction of its speed. The menu says so (see drawMenu).
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const name = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
      this.soft = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
    } catch (e) { this.soft = false; }
    this.pVox = compile(gl, VS_VOX, FS_VOX, 'vox');
    this.pShadow = compile(gl, VS_SHADOW, FS_SHADOW, 'shadow');
    this.pTer = compile(gl, VS_TER, FS_TER, 'terrain');
    this.pGrass = compile(gl, VS_GRASS, FS_GRASS, 'grass');
    this.pPart = compile(gl, VS_PART, FS_PART, 'part');
    this.pBlob = compile(gl, VS_BLOB, FS_BLOB, 'blob');
    this.pOutline = compile(gl, VS_FULL, FS_OUTLINE, 'outline');
    this.pFireComp = compile(gl, VS_FULL, FS_FIRE_COMP, 'firecomp');
    this.pFinal = compile(gl, VS_FULL, FS_FINAL, 'final');
    this.SH = 2048;
    this.shadowTex = this.depthTex(this.SH, this.SH);
    this.shadowFB = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFB);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    this.colorDummy = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.colorDummy);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, this.SH, this.SH);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.colorDummy, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.cloudTex = this.makeCloud();
    this.vaoEmpty = gl.createVertexArray();
    this.instBuf = gl.createBuffer();
    this.instData = new Float32Array(8 * 40000);
    this.quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]), gl.STATIC_DRAW);
    this.partBuf = gl.createBuffer();
    this.vaoPart = gl.createVertexArray();
    gl.bindVertexArray(this.vaoPart);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 36, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 36, 16); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 36, 32); gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);
    this.blobBuf = gl.createBuffer();
    this.blobData = new Float32Array(4 * 4096);
    this.blobN = 0;
    this.vaoBlob = gl.createVertexArray();
    gl.bindVertexArray(this.vaoBlob);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.blobBuf);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null);
    this.batches = [];
    this.vaoVox = null;
    this.sunV = [0, 0, 1];
    this.fade = 1;
    this.grade = [1, 1, 1];
    this.debug = 0;
    this.peek = new Float32Array(96 * 4); this.peekN = 0;
    this.lights = new Float32Array(12 * 4);
    this.lightCol = new Float32Array(12 * 4);
    this.lightN = 0;
    this.burnA = new Float32Array(6 * 4);
    this.burnB = new Float32Array(6 * 4);
    this.burnC = new Float32Array(6 * 4);
    this.burnN = 0;
    this.scale = 1;
  }
  depthTex(w, h) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  colorTex(w, h) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  }
  makeCloud() {
    const gl = this.gl, N = 128, d = new Uint8Array(N * N);
    const wrapNoise = (x, y, p, s) => {
      const xi = Math.floor(x), yi = Math.floor(y);
      let fx = x - xi, fy = y - yi;
      fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      const h = (i, j) => hash2(((i % p) + p) % p, ((j % p) + p) % p, s);
      return lerp(lerp(h(xi, yi), h(xi + 1, yi), fx), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), fx), fy);
    };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let v = 0, a = 0.5, t = 0, p = 4;
      for (let o = 0; o < 5; o++) {
        v += a * wrapNoise((x / N) * p, (y / N) * p, p, 7 + o);
        t += a; a *= 0.55; p *= 2;
      }
      d[y * N + x] = clamp(((v / t - 0.5) * 1.7 + 0.5) * 255, 0, 255);
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, N, N, 0, gl.RED, gl.UNSIGNED_BYTE, d);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return tex;
  }
  uploadMeshes() {
    const gl = this.gl;
    let total = 0;
    for (const m of Meshes.list) { m.first = total / 16; total += m.bytes.length; m.cls = meshClass(m.name); }
    // The company colours as a small texture: a row a kind, eight companies of four colours.
    const kh = Math.max(1, KITS.length), kd = new Uint8Array(32 * kh * 4);
    KITS.forEach((rows, y) => rows.forEach((r, c) => r.forEach((col, ch) => { const o = (y * 32 + c * 4 + ch) * 4; kd[o] = (col >> 16) & 255; kd[o + 1] = (col >> 8) & 255; kd[o + 2] = col & 255; kd[o + 3] = 255; })));
    if (!this.kitTex) this.kitTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.kitTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 32, kh, 0, gl.RGBA, gl.UNSIGNED_BYTE, kd);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const all = new Uint8Array(total);
    let o = 0;
    for (const m of Meshes.list) { all.set(m.bytes, o); o += m.bytes.length; }
    if (this.meshBuf) gl.deleteBuffer(this.meshBuf);
    this.meshBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.meshBuf);
    gl.bufferData(gl.ARRAY_BUFFER, all, gl.STATIC_DRAW);
    if (!this.vaoVox) this.vaoVox = gl.createVertexArray();
    gl.bindVertexArray(this.vaoVox);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.meshBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, false, 16, 12);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
    gl.enableVertexAttribArray(2); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4); gl.vertexAttribDivisor(4, 1);
    gl.bindVertexArray(null);
    this.batches = Meshes.list.map(() => ({ n: 0, d: new Float32Array(8 * 16) }));
  }
  setMap(map) {
    const gl = this.gl;
    this.map = map;
    const { W, H } = map, hw = W + 1, hh = H + 1;
    const v = new Float32Array(hw * hh * 7);
    const hAt = (x, z) => map.h[clamp(z, 0, H) * hw + clamp(x, 0, W)];
    // Sample rings at local, knoll and swell scales (precomputed integer offsets and weights).
    const rings = [];
    for (const [k, wt] of [[6, 0.25 / 8], [18, 0.35 / 8], [38, 0.4 / 8]]) {
      for (let a = 0; a < 8; a++) rings.push([Math.round(Math.sin(a * 0.785) * k), Math.round(Math.cos(a * 0.785) * k), wt]);
    }
    for (let z = 0; z < hh; z++) for (let x = 0; x < hw; x++) {
      const i = (z * hw + x) * 7, c = map.h[z * hw + x];
      const l = map.h[z * hw + Math.max(0, x - 1)], r = map.h[z * hw + Math.min(W, x + 1)];
      const u = map.h[Math.max(0, z - 1) * hw + x], d = map.h[Math.min(H, z + 1) * hw + x];
      const n = norm3([l - r, 2, u - d]);
      // How far the ground around stands above this point, at local and hill scale: hollows
      // sit slightly darker, knolls and crests slightly lighter.
      let m = 0;
      for (let j = 0; j < rings.length; j++) m += hAt(x + rings[j][0], z + rings[j][1]) * rings[j][2];
      const ao = clamp((m - c) * 0.06, -0.12, 0.14);
      v[i] = x; v[i + 1] = c; v[i + 2] = z; v[i + 3] = n[0]; v[i + 4] = n[1]; v[i + 5] = n[2]; v[i + 6] = ao;
    }
    const idx = new Uint32Array(W * H * 6);
    let o = 0;
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const a = z * hw + x, b = a + 1, c = a + hw, d = c + 1;
      idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = d;
    }
    this.terCount = o;
    if (this.vaoTer) gl.deleteVertexArray(this.vaoTer);
    this.vaoTer = gl.createVertexArray();
    gl.bindVertexArray(this.vaoTer);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    if (this.gclassTex) gl.deleteTexture(this.gclassTex);
    this.gclassTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.gclassTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    // Ground class in red; smoothed channel tangent in green/blue and shore-aware depth in alpha.
    const groundInfo = new Uint8Array(W * H * 4);
    const shoreDist = new Float32Array(W * H);
    const bedDepth = new Float32Array(W * H);
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const i = z * W + x;
      groundInfo[4*i] = map.g[i];
      groundInfo[4*i+1] = groundInfo[4*i+2] = 128;
      const depth = WATER_LEVEL - map.ground(x + 0.5, z + 0.5);
      const wet = map.g[i] === G.WATER || (map.deck[i] && depth > 0);
      if (wet) {
        bedDepth[i] = Math.max(0, depth);
        shoreDist[i] = 1e4;
      }
    }
    // Two-pass chamfer distance to dry banks and fords (map borders stay open).
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const i = z * W + x;
      let d = shoreDist[i];
      if (!d) continue;
      if (x > 0) d = Math.min(d, shoreDist[i - 1] + 1);
      if (z > 0) d = Math.min(d, shoreDist[i - W] + 1);
      if (x > 0 && z > 0) d = Math.min(d, shoreDist[i - W - 1] + 1.414);
      if (x + 1 < W && z > 0) d = Math.min(d, shoreDist[i - W + 1] + 1.414);
      shoreDist[i] = d;
    }
    for (let z = H - 1; z >= 0; z--) for (let x = W - 1; x >= 0; x--) {
      const i = z * W + x;
      let d = shoreDist[i];
      if (!d) continue;
      if (x + 1 < W) d = Math.min(d, shoreDist[i + 1] + 1);
      if (z + 1 < H) d = Math.min(d, shoreDist[i + W] + 1);
      if (x + 1 < W && z + 1 < H) d = Math.min(d, shoreDist[i + W + 1] + 1.414);
      if (x > 0 && z + 1 < H) d = Math.min(d, shoreDist[i + W - 1] + 1.414);
      shoreDist[i] = d;
    }
    for (let i = 0; i < W * H; i++) {
      if (!shoreDist[i]) continue;
      const shoreT = clamp((shoreDist[i] - 0.35) / 2.5, 0, 1);
      const depthT = clamp(bedDepth[i] / 2.3, 0, 1);
      // Under bridges the pier footing is raised, so follow bank distance instead of bed depth.
      const val = map.deck[i] ? shoreT : shoreT * (0.25 + 0.75 * depthT);
      groundInfo[4*i+3] = Math.max(12, Math.round(255 * val));
    }
    const nearest = new Float32Array(W * H).fill(Infinity);
    const channels = map.waterways || (map.river ? [{ line: map.river, ww: { width: map.cfg.river.w } }] : []);
    for (const { line, ww } of channels) {
      if (!line || line.length < 2 || ww.still || ww.kind === 'pond' || ww.kind === 'lake') continue;
      const tx = new Float32Array(line.length), tz = new Float32Array(line.length);
      for (let j = 0; j < line.length; j++) {
        const p0 = line[Math.max(0, j - 3)], p1 = line[Math.min(line.length - 1, j + 3)];
        const dx = p1[0] - p0[0], dz = p1[1] - p0[1], l = Math.hypot(dx, dz) || 1;
        tx[j] = dx / l; tz[j] = dz / l;
      }
      const reach = (ww.width || 5) + 3;
      for (let j = 1; j < line.length; j++) {
        const [ax, az] = line[j-1], [bx, bz] = line[j];
        const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
        if (!length) continue;
        const z0 = Math.max(0, Math.floor(Math.min(az, bz) - reach)), z1 = Math.min(H, Math.ceil(Math.max(az, bz) + reach));
        const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - reach)), x1 = Math.min(W, Math.ceil(Math.max(ax, bx) + reach));
        for (let z = z0; z < z1; z++) {
          for (let x = x0; x < x1; x++) {
            const i = z * W + x;
            // Write tangents on water, ford crossings, and a 1-cell (8-neighbor) bank apron for clean bilinear lookup.
            let nearWet = shoreDist[i] > 0 || (map.ford && map.ford[i]);
            if (!nearWet) {
              for (let oz = -1; oz <= 1 && !nearWet; oz++) {
                const nz = z + oz;
                if (nz < 0 || nz >= H) continue;
                for (let ox = -1; ox <= 1; ox++) {
                  const nx = x + ox;
                  if (nx >= 0 && nx < W && shoreDist[nz * W + nx] > 0) { nearWet = true; break; }
                }
              }
            }
            if (!nearWet) continue;
            const t = clamp(((x + 0.5 - ax) * dx + (z + 0.5 - az) * dz) / (length * length), 0, 1);
            const d = dist2(x + 0.5, z + 0.5, ax + t * dx, az + t * dz);
            if (d > reach * reach || d >= nearest[i]) continue;
            nearest[i] = d;
            const vx = tx[j-1] + (tx[j] - tx[j-1]) * t, vz = tz[j-1] + (tz[j] - tz[j-1]) * t;
            const vl = Math.hypot(vx, vz) || 1;
            groundInfo[4*i+1] = 128 + Math.round(127 * vx / vl);
            groundInfo[4*i+2] = 128 + Math.round(127 * vz / vl);
          }
        }
      }
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, groundInfo);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.gpal = new Float32Array(30);
    for (let i = 0; i < 10; i++) this.gpal.set(debugColor(i), i * 3);
    const { data, tw, th } = map.bakeTexture();
    if (this.groundTex) gl.deleteTexture(this.groundTex);
    this.groundTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.groundTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // Two pressure textures, written in turn, so an upload never waits on a frame still
    // reading the other.
    this.pressData = new Uint8Array(W * H); this.pressHot = [];
    for (const t of this.pressTexs || []) gl.deleteTexture(t);
    this.pressTexs = [0, 1].map(() => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, W, H, 0, gl.RED, gl.UNSIGNED_BYTE, this.pressData);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    });
    this.pressTex = this.pressTexs[0];
    this.wearData = new Uint8Array(W * H * 2);
    if (this.wearTex) gl.deleteTexture(this.wearTex);
    this.wearTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.wearTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, W, H, 0, gl.RG, gl.UNSIGNED_BYTE, this.wearData);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const S = map.season;
    this.sun = norm3(S.sun);
    const shl = Math.hypot(this.sun[0], this.sun[2]) || 1, sx = this.sun[0] / shl, sz = this.sun[2] / shl;
    // Grass instances, packed per chunk so that only chunks in view are drawn, with each tuft's
    // terrain slope and crest shading folded in so standing crops follow the hills beneath them.
    let total = 0;
    for (const c of map.grassChunks) total += (c.length / 6) * 7;
    const gd = new Float32Array(total);
    this.grassRanges = [];
    let go = 0;
    map.grassChunks.forEach((c, i) => {
      const n = c.length / 6;
      for (let j = 0; j < n; j++) {
        const s = j * 6, d = go + j * 7;
        gd[d] = c[s]; gd[d + 1] = c[s + 1]; gd[d + 2] = c[s + 2]; gd[d + 3] = c[s + 3];
        gd[d + 4] = c[s + 4]; gd[d + 5] = c[s + 5];
        const vi = (clamp(Math.round(c[s + 2]), 0, H) * hw + clamp(Math.round(c[s]), 0, W)) * 7;
        const sl = v[vi + 3] * sx + v[vi + 5] * sz;
        const sh = (2.1 * sl) / (1 + 2.2 * Math.abs(sl));
        gd[d + 6] = clamp(1 + sh * 0.35 - v[vi + 6] * 0.65, 0.86, 1.12);
      }
      this.grassRanges.push({ off: go * 4, n, cx: ((i % map.grassCW) + 0.5) * map.grassCH, cz: (Math.floor(i / map.grassCW) + 0.5) * map.grassCH });
      go += n * 7;
    });
    if (this.vaoGrass) gl.deleteVertexArray(this.vaoGrass);
    this.vaoGrass = gl.createVertexArray();
    gl.bindVertexArray(this.vaoGrass);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.grassBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.grassBuf);
    gl.bufferData(gl.ARRAY_BUFFER, gd, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
    const f = (c) => rgb(c).map((x) => x / 255);
    this.uni = { edge: f(S.edge), mud: f(S.mud[1]), tall: [...f(S.tall[0]), ...f(S.tallTip)], wheat: [...f(S.wheat[1]), ...f(S.wheatTip)] };
  }
  // The scene is drawn into buffers 1/scale the canvas's size and enlarged onto it.
  setScale(s) { if (s !== this.scale) { this.scale = s; if (this.w) this.resize(this.w, this.h, true); } }
  resize(w, h, force = false) {
    const gl = this.gl;
    if (this.w === w && this.h === h && !force) return;
    this.w = w; this.h = h;
    this.canvas.width = w; this.canvas.height = h;
    w = Math.ceil(w / this.scale); h = Math.ceil(h / this.scale);
    this.sw = w; this.sh = h;
    for (const k of ['tA', 'tB', 'tD', 'tFire', 'particleSceneDepth']) if (this[k]) gl.deleteTexture(this[k]);
    for (const k of ['fA', 'fB', 'fC', 'fFire', 'particleDepthFB']) if (this[k]) gl.deleteFramebuffer(this[k]);
    this.tA = this.colorTex(w, h); this.tB = this.colorTex(w, h); this.tD = this.depthTex(w, h);
    this.tFire = this.colorTex(w, h);
    const fb = (col, dep) => {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, col, 0);
      if (dep) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dep, 0);
      return f;
    };
    this.fA = fb(this.tA, this.tD);
    this.fB = fb(this.tB, null);
    this.fC = fb(this.tB, this.tD);
    this.fFire = fb(this.tFire, this.tD);
    this.particleSceneDepth = this.depthTex(w, h);
    this.particleDepthFB = fb(null, this.particleSceneDepth);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  clearBatches() { for (const b of this.batches) b.n = 0; this.blobN = 0; this.lightN = 0; this.burnN = 0; }
  addBurn(x, gy, z, yaw, hw, hd, eave, ridge, burnAmt, ruinAmt, charReach, seed) {
    if (this.burnN >= 6) return;
    const o = this.burnN * 4;
    this.burnA[o] = x; this.burnA[o + 1] = gy; this.burnA[o + 2] = z; this.burnA[o + 3] = yaw;
    this.burnB[o] = hw; this.burnB[o + 1] = hd; this.burnB[o + 2] = eave; this.burnB[o + 3] = ridge;
    this.burnC[o] = burnAmt; this.burnC[o + 1] = ruinAmt; this.burnC[o + 2] = charReach; this.burnC[o + 3] = seed;
    this.burnN++;
  }
  addLight(x, y, z, rad, r, g, b, inten) {
    if (this.lightN >= 12 || inten <= 0.01 || rad <= 0.5) return;
    const o = this.lightN * 4;
    this.lights[o] = x; this.lights[o + 1] = y; this.lights[o + 2] = z; this.lights[o + 3] = rad;
    this.lightCol[o] = r; this.lightCol[o + 1] = g; this.lightCol[o + 2] = b; this.lightCol[o + 3] = inten;
    this.lightN++;
  }
  // Stamps a cannon/explosion shockwave into the grass-pressure map so wheat and tall grass
  // visibly flatten and ripple outward from the blast.
  blastGrass(x, z, dir, radius = 5.5) {
    if (!this.pressData || !this.map) return;
    const d = this.pressData, W = this.map.W, H = this.map.H, hot = this.pressHot;
    const dx = Math.sin(dir), dz = Math.cos(dir);
    const r = Math.ceil(radius);
    const cx = Math.round(x), cz = Math.round(z);
    for (let j = -r; j <= r; j++) {
      const gz = cz + j;
      if (gz < 0 || gz >= H) continue;
      for (let i = -r; i <= r; i++) {
        const gx = cx + i;
        if (gx < 0 || gx >= W) continue;
        const dist = Math.hypot(i, j);
        if (dist > radius) continue;
        // Favor the forward blast fan when a direction is supplied.
        const align = dist > 0.2 ? (i * dx + j * dz) / dist : 1;
        if (align < -0.35) continue;
        const fall = (1 - dist / radius) * (0.65 + 0.35 * Math.max(0, align));
        const v = Math.min(255, Math.round(255 * Math.pow(fall, 0.65)));
        if (v < 40) continue;
        const c = gz * W + gx;
        if (d[c] === 0) hot.push(c);
        if (d[c] < v) d[c] = v;
      }
    }
    this.pressDirty = true;
    this.pressIdle = false;
  }
  blob(x, y, z, r) {
    if ((this.blobN + 1) * 4 > this.blobData.length) {
      const nd = new Float32Array(this.blobData.length * 2);
      nd.set(this.blobData);
      this.blobData = nd;
    }
    const o = this.blobN * 4;
    this.blobData[o] = x; this.blobData[o + 1] = y; this.blobData[o + 2] = z; this.blobData[o + 3] = r;
    this.blobN++;
  }
  // An instance: position, heading and tint, and optionally a lean toward a bearing and a height.
  add(mesh, x, y, z, yaw, tint = 1, tilt = 0, tdir = 0, scale = 1) {
    const b = this.batches[mesh];
    if ((b.n + 1) * 8 > b.d.length) {
      const nd = new Float32Array(b.d.length * 2);
      nd.set(b.d);
      b.d = nd;
    }
    const o = b.n * 8, d = b.d;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = yaw; d[o + 4] = tint;
    d[o + 5] = tilt; d[o + 6] = tdir; d[o + 7] = scale;
    b.n++;
  }
  // Stamps every man and horse into the grass-pressure map, which springs back to nothing over
  // a couple of seconds once they have passed, and uploads it.
  press(sim, dt) {
    if (!this.pressData || !this.map) return;
    const d = this.pressData, W = this.map.W, H = this.map.H, hot = this.pressHot;
    const fall = Math.max(1, Math.round(dt * 100));
    for (let k = hot.length - 1; k >= 0; k--) {
      const i = hot[k], v = d[i] - fall;
      if (v > 0) { d[i] = v; continue; }
      d[i] = 0; hot[k] = hot[hot.length - 1]; hot.pop();
    }
    if (sim) for (const m of sim.men) {
      if (!m.alive || m.inside) continue;
      const cx = m.x | 0, cz = m.z | 0, r = m.u.cat === 'cav' ? 2 : 1;
      if (cx < r || cz < r || cx >= W - r || cz >= H - r) continue;
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        const c = (cz + j) * W + cx + i, v = !i && !j ? 255 : Math.abs(i) + Math.abs(j) > 2 ? 110 : 165;
        if (d[c] === 0) hot.push(c);
        if (d[c] < v) d[c] = v;
      }
    }
    // Uploaded every other frame, or immediately after a blast shockwave.
    this.pressF = (this.pressF || 0) + 1;
    if (!this.pressDirty && ((this.pressF & 1) || (!hot.length && this.pressIdle))) return;
    this.pressDirty = false;
    this.pressIdle = !hot.length;
    this.uploadPress();
  }
  uploadPress() {
    if (!this.pressData || !this.map) return;
    const gl = this.gl;
    this.pressTex = this.pressTexs[this.pressTex === this.pressTexs[0] ? 1 : 0];
    gl.bindTexture(gl.TEXTURE_2D, this.pressTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.map.W, this.map.H, gl.RED, gl.UNSIGNED_BYTE, this.pressData);
  }
  updateWear() {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.wearTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.map.W, this.map.H, gl.RG, gl.UNSIGNED_BYTE, this.wearData);
  }
  common(p, cam, time, lvp) {
    const gl = this.gl, u = p.u;
    gl.useProgram(p.p);
    if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, cam.vp);
    if (u.uLVP) gl.uniformMatrix4fv(u.uLVP, false, lvp);
    if (u.uSun) gl.uniform3fv(u.uSun, this.sun);
    const S = this.map.season;
    if (u.uSunCol) gl.uniform3fv(u.uSunCol, S.sunCol);
    if (u.uAmb) gl.uniform3fv(u.uAmb, S.amb);
    if (u.uTime) gl.uniform1f(u.uTime, time);
    // Lighter cloud shadows on terrain and grass so passing clouds do not drown out hill relief.
    if (u.uCloudAmt) gl.uniform1f(u.uCloudAmt, p === this.pTer || p === this.pGrass ? S.cloud * 0.4 : S.cloud);
    if (u.uMapSize) gl.uniform2f(u.uMapSize, this.map.W, this.map.H);
    if (u.uDbg) gl.uniform1i(u.uDbg, this.debug | 0);
    if (u.uOverOn) gl.uniform1f(u.uOverOn, this.overTex && this.overOn ? 1 : 0);
    if (u.uPeek) { gl.uniform4fv(u.uPeek, this.peek); gl.uniform1i(u.uPeekN, this.peekN | 0); }
    if (u.uLights) { gl.uniform4fv(u.uLights, this.lights); gl.uniform4fv(u.uLightCol, this.lightCol); gl.uniform1i(u.uLightN, this.lightN | 0); }
    if (u.uBurnN) {
      gl.uniform4fv(u.uBurnA, this.burnA);
      gl.uniform4fv(u.uBurnB, this.burnB);
      gl.uniform4fv(u.uBurnC, this.burnC);
      gl.uniform1i(u.uBurnN, this.burnN | 0);
    }
    if (u.uOver && this.overTex) { gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.overTex); gl.uniform1i(u.uOver, 5); }
    if (u.uShadow) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex); gl.uniform1i(u.uShadow, 1); }
    if (u.uCloud) { gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.cloudTex); gl.uniform1i(u.uCloud, 2); }
    if (u.uWear) { gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.wearTex); gl.uniform1i(u.uWear, 3); }
    if (u.uPress && this.pressTex) { gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, this.pressTex); gl.uniform1i(u.uPress, 6); }
    gl.activeTexture(gl.TEXTURE0);
  }
  drawVox(cls, kit = null) {
    const gl = this.gl;
    gl.bindVertexArray(this.vaoVox);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
    for (const r of this.ranges) {
      if (cls) gl.uniform3fv(cls, debugColor(r.cls));
      if (kit) gl.uniform1i(kit, r.kit);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, r.off);
      gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 32, r.off + 16);
      gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 32, r.off + 20);
      gl.drawArraysInstanced(gl.TRIANGLES, r.first, r.count, r.n);
    }
    gl.bindVertexArray(null);
  }
  // Keep particle storage in emitter order. Sort only the upload used for translucency.
  transparentParticles(particles, forward) {
    const { n, data } = particles;
    if (!this.particleOrder || this.particleOrder.length < n) {
      const capacity = Math.max(n, 2 * (this.particleOrder?.length || 128));
      this.particleOrder = new Uint32Array(capacity);
      this.particleDistance = new Float32Array(capacity);
      this.particleUpload = new Float32Array(capacity * 9);
    }
    const order = this.particleOrder.subarray(0, n), depth = this.particleDistance;
    for (let i = 0; i < n; i++) {
      const j = 9 * i;
      depth[i] = data[j] * forward[0] + data[j + 1] * forward[1] + data[j + 2] * forward[2];
      order[i] = i;
    }
    order.sort((a, b) => depth[b] - depth[a]);
    for (let i = 0; i < n; i++) {
      const src = 9 * order[i], dst = 9 * i;
      for (let k = 0; k < 9; k++) this.particleUpload[dst + k] = data[src + k];
    }
    return this.particleUpload.subarray(0, n * 9);
  }
  render(cam, time, particles) {
    const gl = this.gl;
    if (this.pressDirty) { this.pressDirty = false; this.uploadPress(); }
    // Merge transient muzzle/explosion lights from particles (prioritizing closest/brightest).
    const baseLights = this.lightN;
    if (particles && particles.lights && particles.lights.length && this.lightN < 12) {
      for (let i = 0; i < particles.lights.length && this.lightN < 12; i++) {
        const L = particles.lights[i];
        const fade = Math.max(0, 1 - L.age / L.life);
        const inten = L.inten * fade * fade;
        if (inten > 0.03) this.addLight(L.x, L.y, L.z, L.rad, L.r, L.g, L.b, inten);
      }
    }
    // Project soft sun-offset ground shadows beneath thick smoke banks and fire columns.
    const baseBlobs = this.blobN;
    if (particles && particles.n && this.map && !this.debug) {
      const pd = particles.data, pn = particles.n, sun = this.sun;
      const sy = Math.max(0.38, sun[1]), sxk = sun[0] / sy, szk = sun[2] / sy;
      const seen = new Set();
      let added = 0;
      for (let i = 0; i < pn && added < 140; i++) {
        const j = i * 9;
        const size = pd[j + 3], id = pd[j + 8], alpha = pd[j + 7];
        if (id < 0 || size < 1.55 || alpha < 0.32) continue;
        const frac = id - Math.floor(id);
        if (frac < 0.25) continue;
        const px = pd[j], py = pd[j + 1], pz = pd[j + 2];
        const gy = this.map.height(px, pz);
        const h = Math.max(0, py - gy);
        if (h > 20) continue;
        const gx = px - sxk * h, gz = pz - szk * h;
        const key = (Math.round(gx * 0.45) << 12) ^ Math.round(gz * 0.45);
        if (seen.has(key)) continue;
        seen.add(key);
        const sgy = this.map.height(gx, gz);
        // Darker soot columns cast slightly bolder shadows than pale powder puffs.
        const sootBoost = pd[j + 4] < 0.55 ? 1.18 : 0.92;
        const sr = Math.min(4.8, size * (0.58 + 0.03 * h) * sootBoost);
        this.blob(gx, sgy + 0.04, gz, -sr);
        added++;
      }
    }
    let total = 0;
    for (const b of this.batches) total += b.n;
    if (total * 8 > this.instData.length) this.instData = new Float32Array(total * 8 * 2);
    this.ranges = [];
    let o = 0;
    this.batches.forEach((b, i) => {
      if (!b.n) return;
      this.instData.set(b.d.subarray(0, b.n * 8), o);
      const m = Meshes.list[i];
      this.ranges.push({ off: o * 4, first: m.first, count: m.count, n: b.n, cls: m.cls, kit: m.kit === undefined ? -1 : m.kit });
      o += b.n * 8;
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.instData.subarray(0, o), gl.DYNAMIC_DRAW);

    // Sun shadow map, fitted around the view and snapped to its own texels.
    const rad = Math.hypot(cam.hw, cam.hh / Math.sin(cam.pitch)) + 30;
    const sun = this.sun;
    const lr = norm3(cross3([0, 1, 0], sun)), lu = cross3(sun, lr);
    const tex = (rad * 2) / this.SH;
    const sx = Math.round(dot3([cam.x, 0, cam.z], lr) / tex) * tex;
    const sy = Math.round(dot3([cam.x, 0, cam.z], lu) / tex) * tex;
    const ctr = [lr[0] * sx + lu[0] * sy + sun[0] * 60, cam.ty + lr[1] * sx + lu[1] * sy + sun[1] * 60, lr[2] * sx + lu[2] * sy + sun[2] * 60];
    const lview = mat4Look([ctr[0] + sun[0] * 200, ctr[1] + sun[1] * 200, ctr[2] + sun[2] * 200], ctr, [0, 1, 0]);
    const lvp = mat4Mul(mat4Ortho(-rad, rad, -rad, rad, 1, 500), lview);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFB);
    gl.viewport(0, 0, this.SH, this.SH);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.colorMask(false, false, false, false);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.pShadow.p);
    gl.uniformMatrix4fv(this.pShadow.u.uLVP, false, lvp);
    this.drawVox();
    gl.colorMask(true, true, true, true);

    // Opaque scene.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fA);
    gl.viewport(0, 0, this.sw, this.sh);
    const E = this.uni.edge;
    gl.clearColor(E[0], E[1], E[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.common(this.pTer, cam, time, lvp);
    gl.uniform1i(this.pTer.u.uGround, 0);
    if (this.pTer.u.uGClass) {
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.gclassTex); gl.uniform1i(this.pTer.u.uGClass, 4);
      gl.uniform3fv(this.pTer.u.uGPal, this.gpal);
      gl.activeTexture(gl.TEXTURE0);
    }
    gl.uniform3fv(this.pTer.u.uEdge, this.uni.edge);
    gl.uniform3fv(this.pTer.u.uMud, this.uni.mud);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.groundTex);
    gl.bindVertexArray(this.vaoTer);
    gl.drawElements(gl.TRIANGLES, this.terCount, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
    if (this.blobN && !this.debug) {
      // Contact shadows go down straight after the ground, before anything stands on them.
      gl.useProgram(this.pBlob.p);
      gl.uniformMatrix4fv(this.pBlob.u.uVP, false, cam.vp);
      gl.uniform3f(this.pBlob.u.uTint, 0.13, 0.15, 0.13);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.blobBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.blobData.subarray(0, this.blobN * 4), gl.DYNAMIC_DRAW);
      gl.bindVertexArray(this.vaoBlob);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.blobN);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
    }
    this.common(this.pVox, cam, time, lvp);
    gl.uniform1f(this.pVox.u.uFigureRelief, 0.22 * clamp((cam.ppu / this.scale - 3) / 2, 0, 1));
    if (this.pVox.u.uKit) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.kitTex); gl.uniform1i(this.pVox.u.uKit, 7); gl.activeTexture(gl.TEXTURE0); }
    this.drawVox(this.debug === 3 ? this.pVox.u.uClass : null, this.pVox.u.uKitRow || null);

    // Silhouette outline into the second colour target.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fB);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.pOutline.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tA);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.tD);
    gl.uniform1i(this.pOutline.u.uCol, 0);
    gl.uniform1i(this.pOutline.u.uDep, 1);
    // (In the scene's own pixels: at the doubled zoom a scene pixel is two of the overlay's.)
    const bppu = cam.ppu / this.scale;
    gl.uniform1f(this.pOutline.u.uThresh, Math.max(0.8, 2.6 / bppu) / (cam.far - cam.near));
    gl.uniform1f(this.pOutline.u.uDark, this.debug && this.debug !== 4 ? 0 : bppu >= 6 ? 0.8 : bppu >= 3.2 ? 0.55 : 0.3);
    gl.bindVertexArray(this.vaoEmpty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);

    // Grass and smoke sit above the outline so that blades do not get black borders.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fC);
    gl.enable(gl.DEPTH_TEST);
    this.common(this.pGrass, cam, time, lvp);
    gl.uniform3fv(this.pGrass.u.uRight, cam.right);
    gl.uniform3fv(this.pGrass.u.uTall, this.uni.tall);
    gl.uniform3fv(this.pGrass.u.uWheat, this.uni.wheat);
    if (this.pGrass.u.uClass) gl.uniform3fv(this.pGrass.u.uClass, debugColor(DBG.GRASS));
    gl.bindVertexArray(this.vaoGrass);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.grassBuf);
    const reach = Math.hypot(cam.hw, cam.hh / Math.sin(cam.pitch)) + 26;
    for (const r of this.grassRanges) {
      if (!r.n || Math.hypot(r.cx - cam.x, r.cz - cam.z) > reach) continue;
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, r.off);
      gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 28, r.off + 16);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, r.n);
    }
    gl.bindVertexArray(null);
    if (particles && particles.n) {
      // Freeze scene depth after the grass pass so overlapping puffs all see the same solids.
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.particleDepthFB);
      gl.blitFramebuffer(0, 0, this.sw, this.sh, 0, 0, this.sw, this.sh, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fC);
      this.common(this.pPart, cam, time, lvp);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, this.particleSceneDepth);
      gl.uniform1i(this.pPart.u.uSceneDepth, 4);
      gl.uniform1f(this.pPart.u.uDepthSpan, cam.far - cam.near);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform3fv(this.pPart.u.uRight, cam.right);
      gl.uniform3fv(this.pPart.u.uUp, cam.up);
      const sv = [dot3(sun, cam.right), dot3(sun, cam.up), -dot3(sun, cam.fwd)];
      gl.uniform3fv(this.pPart.u.uSunV, sv);
      if (this.pPart.u.uWind) {
        const w = typeof WIND !== 'undefined' ? WIND : [0, 0];
        gl.uniform2f(this.pPart.u.uWind, w[0] * cam.right[0] + w[1] * cam.right[2], w[0] * cam.up[0] + w[1] * cam.up[2]);
      }
      gl.uniform1f(this.pPart.u.uPPU, cam.ppu / this.scale);
      if (this.pPart.u.uFireMode) gl.uniform1i(this.pPart.u.uFireMode, 0);
      if (this.pPart.u.uClass) gl.uniform3fv(this.pPart.u.uClass, debugColor(DBG.SMOKE));
      if (this.pPart.u.uClass2) gl.uniform3fv(this.pPart.u.uClass2, debugColor(DBG.SPARK));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf);
      const blend = !this.debug || this.debug === 4;
      const upload = blend ? this.transparentParticles(particles, cam.fwd) : particles.data.subarray(0, particles.n * 9);
      gl.bufferData(gl.ARRAY_BUFFER, upload, gl.DYNAMIC_DRAW);
      if (blend) {
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        gl.depthMask(false);
      }
      gl.bindVertexArray(this.vaoPart);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, particles.n);
      if (particles.hasFlames && this.fFire) {
        // Unified GL_MAX fire-field pass: overlapping flame tongues merge into one continuous
        // heat contour without internal crimson seams, depth-tested against solid architecture.
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fFire);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(false);
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.MAX);
        gl.blendFunc(gl.ONE, gl.ONE);
        if (this.pPart.u.uFireMode) gl.uniform1i(this.pPart.u.uFireMode, 1);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, particles.n);
        gl.blendEquation(gl.FUNC_ADD);
        // Posterize merged fire heat in a single crisp pixel-art pass onto the scene.
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fC);
        gl.disable(gl.DEPTH_TEST);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        gl.useProgram(this.pFireComp.p);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.tFire);
        gl.uniform1i(this.pFireComp.u.uFire, 0);
        gl.uniform1i(this.pFireComp.u.uDbg, this.debug | 0);
        if (this.pFireComp.u.uClass2) gl.uniform3fv(this.pFireComp.u.uClass2, debugColor(DBG.SPARK));
        gl.bindVertexArray(this.vaoEmpty);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.enable(gl.DEPTH_TEST);
      }
      if (blend || particles.hasFlames) { gl.depthMask(true); gl.disable(gl.BLEND); }
      gl.bindVertexArray(null);
    }

    // Final dither to the canvas.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.pFinal.p);
    gl.uniform1i(this.pFinal.u.uScale, this.scale);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tB);
    gl.uniform1i(this.pFinal.u.uCol, 0);
    gl.uniform1f(this.pFinal.u.uFade, this.fade);
    gl.uniform3fv(this.pFinal.u.uGrade, this.grade);
    gl.uniform2f(this.pFinal.u.uRes, this.sw, this.sh);
    gl.uniform1i(this.pFinal.u.uDbg, this.debug | 0);
    if (this.pFinal.u.uDep) {
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.tD); gl.uniform1i(this.pFinal.u.uDep, 1);
      gl.uniform3f(this.pFinal.u.uDR, 400 - 75, 400 + 75, cam.far - cam.near);
      gl.activeTexture(gl.TEXTURE0);
    }
    gl.bindVertexArray(this.vaoEmpty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
    this.lightN = baseLights;
    this.blobN = baseBlobs;
  }
  // Paints an RGBA grid over the whole map, or takes it away (null).
  setOverlay(rgba, w, h) {
    const gl = this.gl;
    this.overOn = !!rgba;
    if (!rgba) return;
    if (!this.overTex || this.overW !== w || this.overH !== h) {
      if (this.overTex) gl.deleteTexture(this.overTex);
      this.overTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.overTex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.overW = w; this.overH = h;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.overTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
  }
  // The pixels of the frame just drawn, bottom row first. Call straight after render().
  read() {
    const gl = this.gl, px = new Uint8Array(this.w * this.h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, this.w, this.h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return px;
  }
}

// Object classes for the debug views. The red channel carries the class number exactly
// (id * 12), so a readback decodes it. Green and blue only make the classes easy to tell apart.
const DBG = { INF: 10, CAV: 11, ART: 12, BUILDING: 13, TREE: 14, BARRIER: 15, PROP: 16, GRASS: 17, SMOKE: 18, SPARK: 19, FLAG: 20, BODY: 21 };
const DBG_NAME = ['pasture', 'meadow', 'tall grass', 'wheat', 'plough', 'mud', 'road', 'water', 'yard', 'wood floor',
  'infantry', 'cavalry', 'artillery', 'building', 'tree', 'hedge/wall', 'prop', 'grass blades', 'smoke', 'flash', 'flag', 'body'];
const DBG_CHAR = ',.;:=%+~_wICABTHp"S*Fx';
const DBG_GB = [[150, 60], [190, 90], [120, 40], [200, 30], [110, 70], [80, 50], [170, 150], [90, 230], [140, 120], [70, 40],
  [255, 255], [40, 255], [255, 40], [120, 200], [255, 120], [220, 220], [60, 160], [230, 120], [250, 250], [255, 0], [0, 255], [30, 30]];
function debugColor(id) { const gb = DBG_GB[id] || [0, 0]; return [(id * 12) / 255, gb[0] / 255, gb[1] / 255]; }
function meshClass(name) {
  const k = name.split('.')[0];
  if (/\.(fall|dead)/.test(name)) return DBG.BODY;
  if (/^(fr|gb)(Cuir|LD|HD)$/.test(k)) return DBG.CAV;
  if (/^(fr|gb)/.test(k)) return DBG.INF;
  if (/^(gun|limber|team|rocketframe|rocket|poke)$/.test(k)) return DBG.ART;
  if (/^(flag|objflag|roofflag)$/.test(k)) return DBG.FLAG;
  if (/^(cottage|cottage2|cottage3|farmhouse|barn|stone_barn|church|chapel|watermill|waterwheel|dovecote|blockhouse|magazine|millbase|sails)$/.test(k)) return DBG.BUILDING;
  if (/^(oak|beech|pop|apple|willow|bush)$/.test(k)) return DBG.TREE;
  if (/^(hedge|hedge_bank|wall|fence|pal|palpost|fortgate|gatepost|lane_gate)$/.test(k)) return DBG.BARRIER;
  return DBG.PROP;
}

'use strict';
// Particles and procedural sound. Sim events arrive here and become smoke, dust, sparks
// and noise. All smoke shares one wind, so a battle's clouds drift the same way.
const WIND = [1.25, 0.42];
// The wind veers slowly and gusts over a battle, so smoke drifts one way, then another.
function windAt(t) {
  const a = 0.32 + 0.45 * Math.sin(t * 0.011) + 0.18 * Math.sin(t * 0.037 + 1.3);
  const s = 1.2 + 0.4 * Math.sin(t * 0.023) + 0.25 * Math.sin(t * 0.11);
  WIND[0] = Math.cos(a) * s; WIND[1] = Math.sin(a) * s;
}

// Seasonal material ramps for impacts, splashes and debris. Solid particles render unlit, so
// multi-tone palettes carry their material identity and contrast against each season's ground.
const FX_PALETTES = {
  summer: {
    bare: false,
    water: { core: [0.34, 0.54, 0.62], mid: [0.62, 0.77, 0.84], foam: [0.92, 0.96, 0.98], mist: [0.84, 0.91, 0.95] },
    mud: { dark: [0.23, 0.17, 0.12], mid: [0.35, 0.27, 0.19], fleck: [0.43, 0.34, 0.24], mist: [0.44, 0.36, 0.27] },
    earth: { dust: [0.74, 0.64, 0.46], clodA: [0.34, 0.26, 0.18], clodB: [0.48, 0.38, 0.26], roadDust: [0.80, 0.74, 0.61], roadGrit: [0.62, 0.56, 0.46], grass: [0.38, 0.48, 0.23] },
    stone: { dust: [0.84, 0.81, 0.74], light: [0.78, 0.75, 0.68], mid: [0.61, 0.58, 0.53], dark: [0.45, 0.43, 0.40], tileA: [0.60, 0.34, 0.25], tileB: [0.48, 0.29, 0.23] },
    wood: { pale: [0.80, 0.66, 0.43], oak: [0.56, 0.42, 0.25], bark: [0.34, 0.25, 0.17], sawdust: [0.75, 0.66, 0.49] },
    leaf: { tones: [[0.24, 0.39, 0.17], [0.33, 0.49, 0.22], [0.43, 0.57, 0.26]], twig: [0.36, 0.27, 0.18], puff: [0.44, 0.54, 0.30] },
    hay: { tones: [[0.86, 0.76, 0.40], [0.76, 0.64, 0.31], [0.93, 0.85, 0.55]], chaff: [0.85, 0.77, 0.50] },
  },
  wet: {
    bare: false,
    water: { core: [0.30, 0.43, 0.50], mid: [0.54, 0.66, 0.72], foam: [0.84, 0.89, 0.92], mist: [0.76, 0.83, 0.87] },
    mud: { dark: [0.19, 0.16, 0.13], mid: [0.30, 0.25, 0.20], fleck: [0.38, 0.32, 0.26], mist: [0.39, 0.34, 0.29] },
    earth: { dust: [0.54, 0.47, 0.38], clodA: [0.25, 0.20, 0.16], clodB: [0.36, 0.30, 0.24], roadDust: [0.58, 0.52, 0.44], roadGrit: [0.46, 0.41, 0.35], grass: [0.30, 0.41, 0.22] },
    stone: { dust: [0.73, 0.72, 0.69], light: [0.66, 0.65, 0.62], mid: [0.52, 0.51, 0.49], dark: [0.38, 0.38, 0.37], tileA: [0.50, 0.30, 0.24], tileB: [0.40, 0.26, 0.22] },
    wood: { pale: [0.68, 0.55, 0.37], oak: [0.45, 0.34, 0.22], bark: [0.28, 0.21, 0.15], sawdust: [0.64, 0.55, 0.41] },
    leaf: { tones: [[0.20, 0.34, 0.16], [0.27, 0.42, 0.20], [0.35, 0.48, 0.24]], twig: [0.30, 0.23, 0.16], puff: [0.37, 0.46, 0.28] },
    hay: { tones: [[0.75, 0.66, 0.38], [0.63, 0.54, 0.30], [0.83, 0.75, 0.49]], chaff: [0.74, 0.67, 0.46] },
  },
  winter: {
    bare: true,
    water: { core: [0.44, 0.59, 0.68], mid: [0.70, 0.81, 0.87], foam: [0.93, 0.96, 0.99], mist: [0.86, 0.91, 0.95] },
    mud: { dark: [0.28, 0.25, 0.22], mid: [0.42, 0.39, 0.35], fleck: [0.74, 0.76, 0.78], mist: [0.62, 0.61, 0.59] },
    earth: { dust: [0.84, 0.87, 0.90], clodA: [0.34, 0.31, 0.28], clodB: [0.88, 0.91, 0.94], roadDust: [0.78, 0.77, 0.74], roadGrit: [0.54, 0.51, 0.48], grass: [0.62, 0.58, 0.44] },
    stone: { dust: [0.81, 0.82, 0.83], light: [0.74, 0.75, 0.76], mid: [0.58, 0.59, 0.60], dark: [0.43, 0.44, 0.46], tileA: [0.56, 0.36, 0.30], tileB: [0.78, 0.81, 0.84] },
    wood: { pale: [0.73, 0.63, 0.49], oak: [0.49, 0.40, 0.30], bark: [0.33, 0.28, 0.24], sawdust: [0.74, 0.71, 0.63] },
    leaf: { tones: [[0.88, 0.91, 0.94], [0.80, 0.84, 0.88], [0.48, 0.41, 0.33]], twig: [0.35, 0.31, 0.27], puff: [0.86, 0.89, 0.93] },
    hay: { tones: [[0.78, 0.73, 0.55], [0.66, 0.60, 0.43], [0.88, 0.89, 0.86]], chaff: [0.81, 0.78, 0.68] },
  },
  evening: {
    bare: false,
    water: { core: [0.39, 0.51, 0.54], mid: [0.66, 0.75, 0.76], foam: [0.95, 0.91, 0.84], mist: [0.86, 0.86, 0.83] },
    mud: { dark: [0.24, 0.16, 0.11], mid: [0.37, 0.26, 0.18], fleck: [0.46, 0.34, 0.23], mist: [0.48, 0.38, 0.28] },
    earth: { dust: [0.80, 0.67, 0.47], clodA: [0.36, 0.25, 0.16], clodB: [0.52, 0.39, 0.25], roadDust: [0.84, 0.73, 0.56], roadGrit: [0.66, 0.55, 0.42], grass: [0.46, 0.52, 0.23] },
    stone: { dust: [0.86, 0.79, 0.68], light: [0.80, 0.73, 0.62], mid: [0.64, 0.57, 0.49], dark: [0.47, 0.42, 0.37], tileA: [0.64, 0.34, 0.23], tileB: [0.51, 0.29, 0.21] },
    wood: { pale: [0.83, 0.65, 0.41], oak: [0.59, 0.41, 0.23], bark: [0.36, 0.24, 0.15], sawdust: [0.79, 0.66, 0.46] },
    leaf: { tones: [[0.27, 0.40, 0.17], [0.38, 0.50, 0.21], [0.52, 0.58, 0.26]], twig: [0.38, 0.26, 0.17], puff: [0.50, 0.56, 0.30] },
    hay: { tones: [[0.89, 0.74, 0.37], [0.77, 0.60, 0.28], [0.95, 0.84, 0.51]], chaff: [0.88, 0.75, 0.46] },
  },
  desert: {
    bare: false,
    water: { core: [0.22, 0.52, 0.58], mid: [0.48, 0.76, 0.82], foam: [0.94, 0.96, 0.94], mist: [0.78, 0.90, 0.92] },
    mud: { dark: [0.42, 0.34, 0.22], mid: [0.56, 0.46, 0.31], fleck: [0.68, 0.58, 0.40], mist: [0.70, 0.60, 0.42] },
    earth: { dust: [0.88, 0.77, 0.54], clodA: [0.64, 0.51, 0.32], clodB: [0.78, 0.66, 0.45], roadDust: [0.90, 0.80, 0.58], roadGrit: [0.74, 0.62, 0.43], grass: [0.52, 0.62, 0.30] },
    stone: { dust: [0.88, 0.80, 0.64], light: [0.84, 0.75, 0.58], mid: [0.72, 0.62, 0.46], dark: [0.56, 0.47, 0.34], tileA: [0.78, 0.64, 0.44], tileB: [0.66, 0.54, 0.38] },
    wood: { pale: [0.78, 0.64, 0.42], oak: [0.54, 0.40, 0.24], bark: [0.38, 0.28, 0.18], sawdust: [0.80, 0.70, 0.50] },
    leaf: { tones: [[0.30, 0.48, 0.19], [0.40, 0.58, 0.24], [0.52, 0.66, 0.28]], twig: [0.48, 0.36, 0.22], puff: [0.52, 0.62, 0.32] },
    hay: { tones: [[0.88, 0.76, 0.42], [0.78, 0.66, 0.34], [0.94, 0.86, 0.56]], chaff: [0.88, 0.78, 0.50] },
  },
};

class Particles {
  constructor(cap = 14000) {
    this.cap = cap;
    this.p = new Float32Array(cap * 14);
    this.flame = new Uint8Array(cap);
    this.nozzle = new Uint8Array(cap);
    this.isSmoke = new Uint8Array(cap);
    this.hot = new Uint8Array(cap);
    // Per-slot physics modifiers: gravity (solid) or vertical buoyancy/settle (puff),
    // ground bounce (< 0 vanishes on surface hit), solid air drag, and airborne leaf/straw flutter.
    this.grav = new Float32Array(cap);
    this.bounce = new Float32Array(cap);
    this.ad = new Float32Array(cap);
    this.flutter = new Float32Array(cap);
    this.head = 0;
    this.data = new Float32Array(cap * 9);
    this.n = 0;
    this.lights = [];
  }
  // Registers a brief dynamic point light (muzzle flash, explosion, volley glare).
  // Nearby rapid flashes coalesce so a battalion volley becomes one rich glow along the line.
  addLight(x, y, z, rad, r, g, b, inten, life) {
    for (let i = 0; i < this.lights.length; i++) {
      const L = this.lights[i];
      if ((L.x - x) * (L.x - x) + (L.z - z) * (L.z - z) < 20) {
        L.x = (L.x + x) * 0.5; L.y = (L.y + y) * 0.5; L.z = (L.z + z) * 0.5;
        L.rad = Math.max(L.rad, rad);
        L.inten = Math.min(1.5, Math.max(L.inten, inten) + inten * 0.2);
        L.age = 0; L.life = Math.max(L.life, life);
        return;
      }
    }
    if (this.lights.length >= 16) this.lights.shift();
    this.lights.push({ x, y, z, rad, r, g, b, inten, age: 0, life });
  }
  // Smoke and flame tongues drift with the air. Only solid particles fall with gravity.
  add(x, y, z, vx, vy, vz, size, grow, life, r, g, b, kind, drag = 1.6, opts = null) {
    const slot = this.head, o = slot * 14, p = this.p;
    // flame: 1 = rising fire tongue / blast spark, 2 = directional/radial blast flash or rising coal ember.
    this.flame[slot] = opts && opts.flash ? 2 : (kind === 2 || (opts && opts.ember) ? (opts && opts.coal ? 2 : 1) : 0);
    this.nozzle[slot] = !!(opts && opts.nozzle);
    this.isSmoke[slot] = !!(opts && opts.smoke);
    this.hot[slot] = !!(opts && opts.hot);
    p[o] = x; p[o + 1] = y; p[o + 2] = z; p[o + 3] = vx; p[o + 4] = vy; p[o + 5] = vz;
    p[o + 6] = size; p[o + 7] = grow; p[o + 8] = opts && opts.delay > 0 ? -opts.delay : 0; p[o + 9] = life;
    p[o + 10] = r; p[o + 11] = g; p[o + 12] = b; p[o + 13] = kind === 1 ? -drag - 1 : drag;
    this.grav[slot] = kind === 1
      ? (opts && opts.grav !== undefined ? opts.grav : 16)
      : (opts && opts.rise !== undefined ? opts.rise : 0.3);
    this.bounce[slot] = kind === 1 && opts && opts.bounce !== undefined ? opts.bounce : 0;
    this.ad[slot] = kind === 1 && opts && opts.ad !== undefined ? opts.ad : 0;
    this.flutter[slot] = kind === 1 && opts && opts.flutter !== undefined ? opts.flutter : 0;
    this.head = (slot + 1) % this.cap;
  }
  update(dt, map) {
    const p = this.p, d = this.data;
    this.t = (this.t || 0) + dt;
    windAt(this.t);
    for (let i = this.lights.length - 1; i >= 0; i--) {
      const L = this.lights[i];
      L.age += dt;
      if (L.age >= L.life) this.lights.splice(i, 1);
    }
    let n = 0, hasFlames = false;
    for (let i = 0; i < this.cap; i++) {
      const o = i * 14;
      if (p[o + 9] <= 0) continue;
      p[o + 8] += dt;
      if (p[o + 8] < 0) continue;
      const t = p[o + 8] / p[o + 9];
      if (t >= 1) { p[o + 9] = 0; continue; }
      const stepDt = p[o + 8] < dt ? p[o + 8] : dt;
      const kind = p[o + 13] < 0 ? 1 : 0, drag = p[o + 13];
      if (kind === 0) {
        const k = Math.exp(-drag * stepDt);
        const rise = this.grav[i] * Math.pow(1 - t, 1.3);
        let wx = WIND[0], wz = WIND[1];
        if (this.isSmoke[i]) {
          // Gentle spatial eddies shear and curl smoke banks instead of sliding rigidly.
          const ph = this.t * 0.9 + p[o] * 0.085 + p[o + 2] * 0.085 + (i & 31) * 0.39;
          const eddy = (0.32 + 0.68 * t) * 0.68;
          wx += Math.sin(ph) * eddy;
          wz += Math.cos(ph * 0.83 + 1.4) * eddy;
        }
        p[o + 3] = p[o + 3] * k + wx * (1 - k);
        p[o + 5] = p[o + 5] * k + wz * (1 - k);
        p[o + 4] = p[o + 4] * k + rise * (1 - k);
        p[o + 6] = Math.max(0.05, p[o + 6] + p[o + 7] * stepDt * (1 - t * 0.58));
      } else {
        const ad = this.ad[i], fl = this.flutter[i];
        p[o + 4] -= this.grav[i] * stepDt;
        if (ad > 0) {
          const k = Math.exp(-ad * stepDt);
          if (fl > 0) {
            p[o + 3] = p[o + 3] * k + WIND[0] * 0.72 * (1 - k);
            p[o + 5] = p[o + 5] * k + WIND[1] * 0.72 * (1 - k);
            const term = -Math.max(1.2, this.grav[i] * 0.55);
            if (this.grav[i] > 0 && p[o + 4] < term) p[o + 4] = term + (p[o + 4] - term) * k;
            const ph = p[o + 8] * (5.2 + (i % 5) * 0.6) + i * 2.17;
            p[o + 3] += Math.cos(ph) * fl * stepDt;
            p[o + 5] += Math.sin(ph * 0.83) * fl * stepDt;
          } else {
            p[o + 3] *= k;
            p[o + 5] *= k;
          }
        }
        if (p[o + 7] !== 0) p[o + 6] = Math.max(0.04, p[o + 6] + p[o + 7] * stepDt);
      }
      p[o] += p[o + 3] * stepDt; p[o + 1] += p[o + 4] * stepDt; p[o + 2] += p[o + 5] * stepDt;
      if (kind === 1 && map) {
        const gy = map.height(p[o], p[o + 2]);
        if (p[o + 1] < gy) {
          const b = this.bounce[i];
          if (b < 0) { p[o + 9] = 0; continue; }
          p[o + 1] = gy;
          if (b > 0 && p[o + 4] < -1.1) {
            p[o + 4] = -p[o + 4] * b;
            p[o + 3] *= 0.62;
            p[o + 5] *= 0.62;
          } else {
            const fr = this.flutter[i] > 0 ? 0.2 : (b === 0 && this.grav[i] >= 19 ? 0.14 : 0.4);
            p[o + 3] *= fr;
            p[o + 5] *= fr;
            p[o + 4] = 0;
            if (this.flutter[i] > 0) this.flutter[i] = 0;
          }
        }
      }
      const q = n * 9;
      d[q] = p[o]; d[q + 1] = p[o + 1]; d[q + 2] = p[o + 2];
      const bloom = this.nozzle[i] ? 0.28 + 0.72 * smooth(0, 0.34, p[o + 8]) : 1;
      d[q + 3] = kind ? -p[o + 6] : p[o + 6] * bloom;
      d[q + 4] = p[o + 10]; d[q + 5] = p[o + 11]; d[q + 6] = p[o + 12];
      // A puff thins from early in its life, not only at the end: smoke clears.
      d[q + 7] = kind ? (this.flame[i] ? 1 - t : 1) : (t < 0.1 ? 1 : Math.pow(1 - (t - 0.1) / 0.9, 1.38));
      // Fractional IDs select shader sub-kinds while preserving the integer slot as deterministic seed:
      // negative: -1-i (rising flame / fast spark), -1.5-i (blast flash / twinkling fire coal).
      // non-negative: i (dust/chip), i+0.5 (pixel-art smoke), i+0.75 (fire/flash-lit smoke).
      if (!kind && this.flame[i] === 1) hasFlames = true;
      d[q + 8] = this.flame[i]
        ? -(this.flame[i] === 2 ? 1.5 : 1) - i
        : i + (this.isSmoke[i] ? (this.hot[i] ? 0.75 : 0.5) : 0);
      n++;
    }
    this.n = n;
    this.hasFlames = hasFlames;
  }
}

class Sound {
  constructor() { this.ctx = null; this.muted = false; this.last = {}; this.vol = 0.85; this.step = 0; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    const sr = c.sampleRate;

    // Warm analog-style mastering chain: dry + outdoor reverb -> gentle warm EQ tilt ->
    // soft tanh saturation (tames harsh peaks) -> glue compressor -> master gain.
    this.dry = c.createGain();
    this.dry.gain.value = 1.0;

    this.wetSend = c.createGain();
    this.wetSend.gain.value = 0.42;
    const conv = c.createConvolver();
    conv.buffer = this.buildFieldIR(c, 2.2);
    const wetLP = c.createBiquadFilter();
    wetLP.type = 'lowpass'; wetLP.frequency.value = 2100; wetLP.Q.value = 0.5;
    this.wetSend.connect(conv);
    conv.connect(wetLP);

    const lowShelf = c.createBiquadFilter();
    lowShelf.type = 'lowshelf'; lowShelf.frequency.value = 145; lowShelf.gain.value = 2.0;
    const highShelf = c.createBiquadFilter();
    highShelf.type = 'highshelf'; highShelf.frequency.value = 4600; highShelf.gain.value = -3.2;

    const shaper = c.createWaveShaper();
    shaper.curve = this.softClipCurve(1.45);
    shaper.oversample = '2x';

    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -13; comp.knee.value = 18; comp.ratio.value = 4;
    comp.attack.value = 0.008; comp.release.value = 0.18;

    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : this.vol;

    this.dry.connect(lowShelf);
    wetLP.connect(lowShelf);
    lowShelf.connect(highShelf);
    highShelf.connect(shaper);
    shaper.connect(comp);
    comp.connect(this.master);
    this.master.connect(c.destination);

    // Three pre-baked 3s noise palettes: white (brief cracks), pink (natural acoustic body),
    // and brown/red (deep black-powder cannon roar & rolling valley thunder).
    const len = sr * 3;
    this.noise = c.createBuffer(1, len, sr);
    this.pink = c.createBuffer(1, len, sr);
    this.brown = c.createBuffer(1, len, sr);
    const dw = this.noise.getChannelData(0);
    const dp = this.pink.getChannelData(0);
    const db = this.brown.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, lastB = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      dw[i] = w;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      dp[i] = clamp((b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.14, -1, 1);
      b6 = w * 0.115926;
      lastB = (lastB + 0.032 * w) / 1.032;
      db[i] = clamp(lastB * 3.1, -1, 1);
    }
    this.satCurve = this.softClipCurve(2.6);
  }
  softClipCurve(drive = 1.5) {
    const n = 2048, curve = new Float32Array(n);
    const norm = Math.tanh(drive);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / (n - 1) - 1;
      curve[i] = Math.tanh(x * drive) / norm;
    }
    return curve;
  }
  // Procedural stereo outdoor battlefield impulse response: sparse terrain/building early
  // reflections followed by a warm, progressively low-passed rolling countryside tail.
  buildFieldIR(c, dur) {
    const sr = c.sampleRate, len = Math.floor(sr * dur);
    const ir = c.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const out = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr, u = t / dur;
        // Progressive air-absorption smoothing: bright early reflections, dark rolling tail.
        const alpha = 0.04 + 0.24 * Math.pow(1 - u, 2.2);
        const raw = Math.random() * 2 - 1;
        lp += alpha * (raw - lp);
        const env = (t < 0.018 ? t / 0.018 : Math.exp(-t * 2.15)) * (1 - u);
        out[i] = lp * env * 0.55;
      }
      // Subtle discrete hillside / farmhouse echoes (45..210 ms), slightly different L/R for width.
      const taps = ch === 0 ? [[0.048, 0.28], [0.115, 0.20], [0.195, 0.13]] : [[0.062, 0.26], [0.138, 0.18], [0.225, 0.12]];
      for (const [dt, amp] of taps) {
        const idx = Math.floor(dt * sr);
        for (let k = 0; k < 240 && idx + k < len; k++) {
          out[idx + k] += (Math.random() * 2 - 1) * amp * Math.exp(-k / 75);
        }
      }
    }
    return ir;
  }
  toggle() { this.muted = !this.muted; if (this.master) this.master.gain.value = this.muted ? 0 : this.vol; return this.muted; }
  gate(key, gap) {
    const now = this.ctx.currentTime;
    const prev = this.last[key];
    if (prev !== undefined && prev + gap > now) return false;
    this.last[key] = now;
    return true;
  }
  // Routes a finished sound node into stereo panner, dry bus, and outdoor reverb bus.
  route(node, pan = 0, wet = 0.22) {
    const c = this.ctx;
    let out = node;
    if (c.createStereoPanner && Math.abs(pan) > 0.01) {
      const p = c.createStereoPanner();
      p.pan.value = clamp(pan, -0.88, 0.88);
      node.connect(p);
      out = p;
    }
    out.connect(this.dry);
    if (wet > 0.01) {
      const wg = c.createGain();
      wg.gain.value = wet;
      out.connect(wg);
      wg.connect(this.wetSend);
    }
  }
  // Shaped noise burst with selectable color ('white'|'pink'|'brown'), optional frequency sweep,
  // attack time, saturation, stereo pan, and reverb send.
  noiseBurst(color, type, f0, f1, q, dur, gain, opt = null) {
    const c = this.ctx, o = opt || {};
    const t = c.currentTime + (o.delay || 0);
    const atk = o.atk !== undefined ? o.atk : 0.004;
    const s = c.createBufferSource();
    s.buffer = color === 'brown' ? this.brown : color === 'pink' ? this.pink : this.noise;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(clamp(f0, 28, 16000), t);
    if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(clamp(f1, 28, 16000), t + dur);
    f.Q.value = q;
    const g = c.createGain();
    const pk = Math.max(0.0005, gain);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(pk, t + Math.max(0.001, atk));
    g.gain.exponentialRampToValueAtTime(0.0004, t + Math.max(atk + 0.01, dur));
    let tail = f;
    if (o.lp) {
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = clamp(o.lp, 80, 16000); lp.Q.value = 0.5;
      f.connect(lp); tail = lp;
    }
    if (o.sat) {
      const sh = c.createWaveShaper();
      sh.curve = this.satCurve;
      tail.connect(sh); tail = sh;
    }
    s.connect(f); tail.connect(g);
    this.route(g, o.pan || 0, o.wet !== undefined ? o.wet : 0.22);
    s.start(t, Math.random() * 2.2);
    s.stop(t + dur + 0.06);
  }
  // Shaped oscillator tone with optional lowpass filter, pitch sweep, attack, pan, and reverb.
  tone(type, f0, f1, dur, gain, opt = null) {
    const c = this.ctx, o = typeof opt === 'number' ? { delay: opt } : (opt || {});
    const t = c.currentTime + (o.delay || 0);
    const atk = o.atk !== undefined ? o.atk : 0.008;
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(clamp(f0, 18, 14000), t);
    if (f1 && f1 !== f0) osc.frequency.exponentialRampToValueAtTime(clamp(f1, 18, 14000), t + dur);
    const g = c.createGain();
    const pk = Math.max(0.0005, gain);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(pk, t + Math.max(0.001, atk));
    g.gain.exponentialRampToValueAtTime(0.0004, t + Math.max(atk + 0.01, dur));
    let tail = osc;
    if (o.lp) {
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(clamp(o.lp, 60, 16000), t);
      if (o.lp1) lp.frequency.exponentialRampToValueAtTime(clamp(o.lp1, 60, 16000), t + dur);
      lp.Q.value = o.lq || 0.7;
      osc.connect(lp); tail = lp;
    }
    tail.connect(g);
    this.route(g, o.pan || 0, o.wet !== undefined ? o.wet : 0.15);
    osc.start(t); osc.stop(t + dur + 0.06);
  }
  // Authentic Napoleonic brass bugle note: dual detuned sawtooth through dynamic brass formant filter + lip vibrato.
  brassNote(freq, dur, gain, delay, pan, wet) {
    const c = this.ctx, t = c.currentTime + delay;
    const o1 = c.createOscillator(), o2 = c.createOscillator();
    o1.type = 'sawtooth'; o2.type = 'sawtooth';
    o1.frequency.setValueAtTime(freq * 0.992, t);
    o1.frequency.exponentialRampToValueAtTime(freq, t + 0.032);
    o2.frequency.setValueAtTime(freq * 1.004, t);
    o2.frequency.exponentialRampToValueAtTime(freq * 1.0028, t + 0.032);
    // Gentle lip vibrato settling in after attack.
    const lfo = c.createOscillator(), lfoG = c.createGain();
    lfo.frequency.value = 5.4;
    lfoG.gain.setValueAtTime(0.01, t);
    lfoG.gain.linearRampToValueAtTime(freq * 0.0055, t + Math.min(0.11, dur * 0.5));
    lfo.connect(lfoG); lfoG.connect(o1.frequency); lfoG.connect(o2.frequency);
    // Brass bell formant: swells open on breath attack, warms on sustain.
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 1.7;
    lp.frequency.setValueAtTime(480, t);
    lp.frequency.exponentialRampToValueAtTime(Math.min(2400, freq * 3.4), t + 0.045);
    lp.frequency.exponentialRampToValueAtTime(Math.min(1650, freq * 2.4), t + dur);
    const body = c.createBiquadFilter();
    body.type = 'peaking'; body.frequency.value = 780; body.Q.value = 1.4; body.gain.value = 3.2;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.028);
    g.gain.setValueAtTime(gain * 0.92, t + Math.max(0.035, dur - 0.045));
    g.gain.exponentialRampToValueAtTime(0.0004, t + dur + 0.04);
    o1.connect(lp); o2.connect(lp); lp.connect(body); body.connect(g);
    this.route(g, pan, wet);
    o1.start(t); o2.start(t); lfo.start(t);
    o1.stop(t + dur + 0.08); o2.stop(t + dur + 0.08); lfo.stop(t + dur + 0.08);
  }
  play(name, v = 1, opt = null) {
    if (!this.ctx || this.muted || v < 0.02) return;
    const o = opt || {};
    const pan = o.pan || 0;
    const dist = clamp(o.dist || 0, 0, 1);
    // Physical air absorption: distant outdoor sounds lose high frequencies and gain valley reverb.
    const air = 1 - dist * 0.62;
    const wetBase = 0.18 + dist * 0.42;
    const jit = 0.9 + Math.random() * 0.2;

    switch (name) {
      case 'musket': {
        if (!this.gate('musket', 0.042)) return;
        // 1. Dry flintlock powder crack (crisp 800-2400 Hz snap, air-damped, never tinny hiss).
        this.noiseBurst('pink', 'bandpass', 1650 * air * jit, 760 * air, 0.72, 0.058, 0.62 * v, { atk: 0.001, sat: true, lp: 3800 * air, pan, wet: wetBase * 0.75 });
        // 2. Warm chest/muzzle punch.
        this.tone('triangle', 175 * jit, 58, 0.068, 0.21 * v, { atk: 0.002, lp: 460 * air, pan, wet: 0.1 });
        // 3. Rolling black-powder body & outdoor reflection.
        this.noiseBurst('brown', 'lowpass', 480 * air * jit, 175, 0.6, 0.22, 0.21 * v, { atk: 0.005, pan, wet: wetBase * 1.15 });
        break;
      }
      case 'volley': {
        if (!this.gate('volley', 0.22)) return;
        // Suppress individual musket cracks emitted on the same volley tick so the staggered sheet reads cleanly.
        this.last.musket = this.ctx.currentTime + 0.14;
        const n = clamp(o.n || 6, 3, 14);
        const cracks = Math.min(6, Math.max(3, Math.round(n * 0.45)));
        // Ripping sheet of staggered flintlock reports across the battalion front.
        for (let i = 0; i < cracks; i++) {
          const dl = i * 0.017 + Math.random() * 0.022;
          const j = 0.85 + Math.random() * 0.3;
          const sp = clamp(pan + (Math.random() - 0.5) * 0.18, -0.85, 0.85);
          this.noiseBurst('pink', 'bandpass', 1550 * air * j, 640 * air, 0.72, 0.078, (0.44 + 0.03 * cracks) * v,
            { delay: dl, atk: 0.002, sat: true, lp: 3600 * air, pan: sp, wet: wetBase * 0.9 });
        }
        // Collective deep musketry roar that rolls across the countryside.
        this.tone('sine', 128, 44, 0.20, 0.22 * v, { atk: 0.008, pan, wet: 0.15 });
        this.noiseBurst('brown', 'lowpass', 460 * air, 150, 0.65, 0.50, 0.38 * v, { atk: 0.012, sat: true, pan, wet: wetBase * 1.35 });
        break;
      }
      case 'cannon': {
        if (!this.gate('cannon', 0.085)) return;
        const big = !!o.big, wt = big ? 1.16 : 1.0, pS = big ? 0.86 : 1.0;
        // 1. Earth-shaking sub-bass bore shockwave.
        this.tone('sine', 86 * pS * jit, 23 * pS, big ? 0.95 : 0.78, 0.78 * wt * v, { atk: 0.004, pan, wet: 0.18 });
        this.tone('triangle', 142 * pS * jit, 42 * pS, 0.24, 0.34 * wt * v, { atk: 0.003, lp: 340 * air, pan, wet: 0.12 });
        // 2. Thick saturated black-powder blast sweeping downward in frequency.
        this.noiseBurst('brown', 'lowpass', 440 * air * jit, 95, 0.7, big ? 1.25 : 1.05, 0.84 * wt * v,
          { atk: 0.005, sat: true, pan, wet: 0.52 + dist * 0.35 });
        // 3. Authoritative mid-band muzzle bark (cuts through on small speakers, zero harsh fizz).
        this.noiseBurst('pink', 'bandpass', 780 * air * jit, 280, 0.68, 0.15, 0.64 * wt * v,
          { atk: 0.002, sat: true, lp: 2800 * air, pan, wet: 0.38 });
        // 4. Rolling valley thunder tail.
        this.noiseBurst('brown', 'lowpass', 210 * air, 75, 0.5, 1.35, 0.34 * wt * v,
          { delay: 0.18, atk: 0.08, pan: pan * 0.6, wet: 0.75 });
        break;
      }
      case 'rocket': {
        if (!this.gate('rocket', 0.18)) return;
        // Congreve rocket: roaring solid-fuel black-powder jet + combustion throat + flutter (no cartoon laser!).
        this.noiseBurst('pink', 'bandpass', 880 * air * jit, 1950 * air, 0.85, 0.40, 0.56 * v,
          { atk: 0.025, lp: 3600 * air, pan, wet: wetBase });
        this.noiseBurst('pink', 'bandpass', 1800 * air * jit, 960 * air, 0.95, 0.68, 0.44 * v,
          { delay: 0.22, atk: 0.06, lp: 3400 * air, pan, wet: wetBase * 1.2 });
        this.noiseBurst('brown', 'lowpass', 360 * air, 150, 0.75, 0.90, 0.28 * v,
          { atk: 0.03, sat: true, pan, wet: wetBase });
        // Rocket-stick ignition hiss pulse.
        this.noiseBurst('pink', 'bandpass', 2250 * air, 1300 * air, 1.4, 0.18, 0.22 * v,
          { delay: 0.06, atk: 0.01, lp: 3800 * air, pan, wet: 0.2 });
        break;
      }
      case 'boom': {
        if (!this.gate('boom', 0.095)) return;
        this.tone('sine', 78 * jit, 22, 0.62, 0.64 * v, { atk: 0.004, pan, wet: 0.22 });
        this.noiseBurst('brown', 'lowpass', 620 * air * jit, 105, 0.65, 0.82, 0.70 * v,
          { atk: 0.005, sat: true, pan, wet: 0.48 + dist * 0.32 });
        this.noiseBurst('pink', 'bandpass', 940 * air, 320, 0.72, 0.26, 0.48 * v,
          { delay: 0.015, atk: 0.005, lp: 2800 * air, pan, wet: wetBase });
        break;
      }
      case 'thud': {
        if (!this.gate('thud', 0.065)) return;
        // Heavy roundshot / mud earth impact: deep turf thump + muffled clod heave.
        this.tone('sine', 88 * jit, 32, 0.17, 0.36 * v, { atk: 0.003, pan, wet: 0.12 });
        this.noiseBurst('brown', 'lowpass', 250 * air * jit, 95, 0.75, 0.24, 0.42 * v, { atk: 0.004, pan, wet: wetBase * 0.7 });
        break;
      }
      case 'masonry': {
        if (!this.gate('masonry', 0.075)) return;
        // Stone wall / farmhouse hit: dry brittle fracture + low structural thud + cascading rubble.
        this.tone('triangle', 124 * jit, 46, 0.13, 0.24 * v, { atk: 0.003, lp: 320, pan, wet: 0.15 });
        this.noiseBurst('pink', 'bandpass', 1280 * air * jit, 540 * air, 0.85, 0.065, 0.52 * v, { atk: 0.002, lp: 3500 * air, pan, wet: wetBase });
        this.noiseBurst('pink', 'bandpass', 880 * air, 440, 0.85, 0.18, 0.28 * v, { delay: 0.045, atk: 0.01, lp: 2800 * air, pan, wet: wetBase });
        this.noiseBurst('pink', 'bandpass', 1120 * air, 560, 1.0, 0.14, 0.20 * v, { delay: 0.11, atk: 0.01, lp: 2800 * air, pan, wet: wetBase });
        break;
      }
      case 'splinter': {
        if (!this.gate('splinter', 0.07)) return;
        // Timber / carriage / fence splinter: woody resonant crack.
        this.tone('triangle', 240 * jit, 102, 0.06, 0.18 * v, { atk: 0.002, lp: 720 * air, pan, wet: 0.12 });
        this.noiseBurst('pink', 'bandpass', 1020 * air * jit, 580 * air, 1.15, 0.075, 0.48 * v, { atk: 0.002, lp: 3400 * air, pan, wet: wetBase * 0.8 });
        this.noiseBurst('white', 'bandpass', 1650 * air * jit, 920 * air, 1.1, 0.032, 0.26 * v, { atk: 0.001, lp: 3600 * air, pan, wet: 0.15 });
        break;
      }
      case 'collapse': {
        if (!this.gate('collapse', 0.18)) return;
        // Roof / wall cave-in: deep rumbling masonry & timber crash.
        this.tone('sine', 68, 22, 0.65, 0.48 * v, { atk: 0.01, pan, wet: 0.25 });
        this.noiseBurst('brown', 'lowpass', 300 * air, 85, 0.6, 1.25, 0.66 * v, { atk: 0.02, sat: true, pan, wet: 0.55 });
        for (let i = 0; i < 4; i++) {
          const dl = 0.04 + i * 0.095 + Math.random() * 0.04;
          this.noiseBurst('pink', 'bandpass', (1050 - i * 120) * air, 380, 0.82, 0.22, (0.44 - i * 0.06) * v,
            { delay: dl, atk: 0.008, lp: 3000 * air, pan: clamp(pan + (Math.random() - 0.5) * 0.16, -0.85, 0.85), wet: 0.42 });
        }
        break;
      }
      case 'splash': {
        if (!this.gate('splash', 0.085)) return;
        // Weighted water plunge + foamy spray cascade (wet, never dry white hiss).
        this.tone('sine', 155 * jit, 56, 0.15, 0.22 * v, { atk: 0.004, pan, wet: 0.14 });
        this.noiseBurst('pink', 'bandpass', 620 * air * jit, 1650 * air, 0.78, 0.17, 0.44 * v, { atk: 0.01, lp: 3400 * air, pan, wet: wetBase });
        this.noiseBurst('pink', 'bandpass', 1350 * air, 520 * air, 0.75, 0.34, 0.36 * v, { delay: 0.08, atk: 0.025, lp: 3000 * air, pan, wet: wetBase });
        this.noiseBurst('brown', 'lowpass', 300 * air, 130, 0.7, 0.26, 0.18 * v, { atk: 0.006, pan, wet: 0.2 });
        break;
      }
      case 'fireStart': {
        if (!this.gate('fireStart', 0.35)) return;
        this.noiseBurst('brown', 'lowpass', 340 * air, 150, 0.7, 0.52, 0.32 * v, { atk: 0.04, pan, wet: 0.3 });
        this.noiseBurst('pink', 'bandpass', 1350 * air, 720 * air, 0.95, 0.20, 0.26 * v, { delay: 0.05, atk: 0.015, lp: 3000 * air, pan, wet: 0.22 });
        break;
      }
      case 'clash': {
        if (!this.gate('clash', 0.075)) return;
        // Physical steel-on-steel bayonet/sabre clash: inharmonic damped partials + muted wooden/leather knock.
        const f0 = (920 + Math.random() * 520) * (0.7 + 0.3 * air);
        this.tone('sine', f0, f0 * 0.97, 0.10, 0.085 * v, { atk: 0.001, lp: 3800 * air, pan, wet: wetBase * 0.8 });
        this.tone('triangle', f0 * 2.34, f0 * 2.28, 0.065, 0.050 * v, { atk: 0.001, lp: 4000 * air, pan, wet: wetBase * 0.7 });
        this.tone('sine', f0 * 3.81, f0 * 3.74, 0.042, 0.026 * v, { atk: 0.001, lp: 4200 * air, pan, wet: wetBase * 0.5 });
        this.noiseBurst('pink', 'bandpass', 2200 * air, 1200 * air, 1.4, 0.024, 0.13 * v, { atk: 0.001, lp: 3800 * air, pan, wet: 0.12 });
        this.tone('triangle', 175 * jit, 88, 0.045, 0.11 * v, { atk: 0.002, lp: 360, pan, wet: 0.08 });
        break;
      }
      case 'drum': {
        if (!this.gate('drum', 0.11)) return;
        // Rope-tensioned wooden Napoleonic field snare drum: alternating cadence + occasional flam.
        const beat = this.step++ & 3;
        const acc = beat === 0 ? 1.15 : beat === 2 ? 0.95 : 0.76;
        const hit = (dl, a) => {
          this.tone('triangle', 154 * jit, 108, 0.09, 0.22 * a * v, { delay: dl, atk: 0.002, lp: 420 * air, pan, wet: wetBase * 0.85 });
          this.noiseBurst('pink', 'bandpass', 1380 * air * jit, 860 * air, 0.68, 0.088, 0.44 * a * v,
            { delay: dl, atk: 0.002, lp: 3400 * air, pan, wet: wetBase * 0.95 });
        };
        if (beat === 0) hit(0, 0.42); // Crisp military grace-note flam on beat 1!
        hit(beat === 0 ? 0.024 : 0, acc);
        break;
      }
      case 'bugle': {
        if (!this.gate('bugle', 1.8)) return;
        // Classic Napoleonic cavalry/infantry charge motif (G4 - C5 - E5 - G5) on warm copper brass.
        const notes = [[392, 0.14, 0], [523.25, 0.14, 0.15], [659.25, 0.16, 0.30], [783.99, 0.42, 0.47]];
        for (const [f, d, dl] of notes) this.brassNote(f, d, 0.105 * v, dl, pan, Math.max(0.45, wetBase));
        break;
      }
      case 'click': {
        // Warm wooden/mechanical UI click (zero 8-bit square chirp).
        this.tone('triangle', 420, 175, 0.026, 0.11, { atk: 0.001, lp: 1500, wet: 0 });
        this.noiseBurst('pink', 'bandpass', 1450, 900, 1.1, 0.016, 0.085, { atk: 0.001, lp: 2800, wet: 0 });
        break;
      }
      default:
    }
  }
}

// Converts sim events into particles and sound. Muskets throw several overlapping puffs of
// different sizes along the line of fire, so a volley builds an irregular bank of smoke.
class Effects {
  constructor(particles, sound, game) { this.P = particles; this.S = sound; this.game = game; }
  volumeAt(x, z) {
    if (!this.game || !this.game.cam) return 1;
    const c = this.game.cam;
    const d = Math.hypot(x - c.x, z - c.z) / (40 + c.hw * 1.3);
    return clamp(1.15 - d, 0, 1) * clamp(c.ppu / 5, 0.5, 1.1);
  }
  // Spatial audio parameters: distance attenuation, stereo pan from camera right axis, and
  // normalized distance (0..1) for physical outdoor air-absorption & reverb mix.
  spatial(x, z, scale = 1, extra = null) {
    if (!this.game || !this.game.cam) return { v: scale, opt: extra };
    const c = this.game.cam, dx = x - c.x, dz = z - c.z;
    const span = 42 + c.hw * 1.32;
    const rawD = Math.hypot(dx, dz) / span;
    const v = clamp(1.15 - rawD, 0, 1) * clamp(c.ppu / 5, 0.5, 1.1) * scale;
    const rx = c.right ? c.right[0] : 1, rz = c.right ? c.right[2] : 0;
    const pan = clamp((dx * rx + dz * rz) / Math.max(18, c.hw * 1.15), -0.82, 0.82);
    const dist = clamp(rawD * 0.85, 0, 1);
    const opt = extra ? { ...extra, pan, dist } : { pan, dist };
    return { v, opt };
  }
  playAt(name, x, z, scale = 1, extra = null) {
    const sp = this.spatial(x, z, scale, extra);
    this.S.play(name, sp.v, sp.opt);
  }
  smoke(x, y, z, vx, vy, vz, size, life, grow = 1.2, tone = 1, drag = 1.6, delay = 0, nozzle = false, opts = null) {
    this.P.add(x, y, z, vx, vy, vz, size, grow, life, tone, tone, tone, 0, drag,
      opts ? { delay, nozzle, smoke: true, rise: opts.rise, hot: opts.hot } : { delay, nozzle, smoke: true });
  }
  flame(x, y, z, vx, vy, vz, size, life, r, g, b, opts = null) {
    this.P.add(x, y, z, vx, vy, vz, size, opts && opts.grow ? opts.grow : 0, life, r, g, b, 2, opts && opts.drag ? opts.drag : 1.6, opts);
  }
  flash(x, y, z, vx, vy, vz, size, life, r = 1, g = 0.84, b = 0.40, opts = null) {
    this.P.add(x, y, z, vx, vy, vz, size, opts && opts.grow ? opts.grow : 0, life, r, g, b, 2, opts && opts.drag ? opts.drag : 3.0,
      opts ? { ...opts, flash: true } : { flash: true });
  }
  // Directional muzzle / rocket exhaust flame cone oriented along world heading `dir`.
  // Packs (sin(dir), cos(dir), -heat) into RGB so VS_PART projects the lance along the bore.
  jet(x, y, z, dir, vx, vy, vz, size, life, heat = 0.92, opts = null) {
    this.P.add(x, y, z, vx, vy, vz, size, opts && opts.grow ? opts.grow : 0, life,
      Math.sin(dir), Math.cos(dir), -clamp(heat, 0.25, 1), 2, opts && opts.drag ? opts.drag : 3.2,
      opts ? { ...opts, flash: true } : { flash: true });
  }
  // Fluttering dark burnt ash flake drifting downwind from burning roofs and ruins.
  ash(x, y, z, vx, vy, vz, size, life) {
    const t = 0.12 + Math.random() * 0.14;
    this.P.add(x, y, z, vx, vy, vz, size, 0, life, t, t * 0.95, t * 0.92, 1, 1.6,
      { grav: 0.65, ad: 1.7, flutter: 2.3, bounce: -1 });
  }
  ember(x, y, z, vx, vy, vz, size, life, opts = null) {
    this.P.add(x, y, z, vx, vy, vz, size, 0, life, 1, 0.65, 0.22, 1, 1.6,
      opts ? { ember: true, grav: 5, ad: 1.1, bounce: -1, ...opts } : { ember: true, grav: 5, ad: 1.1, bounce: -1 });
  }
  spark(x, y, z, vx, vy, vz, size, life, r, g, b) { this.P.add(x, y, z, vx, vy, vz, size, 0, life, r, g, b, 1); }
  dust(x, y, z, n, r, g, b, up = 4, size = 0.9) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, s = Math.random() * up * 0.7;
      this.P.add(x, y + 0.1, z, Math.cos(a) * s, Math.random() * up, Math.sin(a) * s, size + Math.random() * 0.8, 0.7, 0.8 + Math.random() * 1.1, r, g, b, 0, 2.4);
    }
  }
  chips(x, y, z, n, r, g, b, up = 6) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, s = 1 + Math.random() * 3.2;
      this.spark(x, y + 0.2, z, Math.cos(a) * s, 2 + Math.random() * up, Math.sin(a) * s, 0.18 + Math.random() * 0.16, 0.6 + Math.random() * 0.5, r, g, b);
    }
  }
  mapOf(sim) { return (sim && sim.map) || (this.game && this.game.map) || null; }
  palette(sim) {
    const map = this.mapOf(sim);
    const name = map && map.cfg && map.cfg.season;
    return FX_PALETTES[name] || FX_PALETTES.summer;
  }
  cellAt(map, x, z) {
    if (!map || !map.idx || !(x >= 0 && z >= 0 && x < map.W && z < map.H)) return -1;
    return map.idx(x, z);
  }
  groundAt(sim, x, z) {
    const map = this.mapOf(sim), ci = this.cellAt(map, x, z);
    return ci >= 0 && map.g ? map.g[ci] : -1;
  }
  puff(x, y, z, vx, vy, vz, size, life, col, grow = 0.7, drag = 2.4, opts = null) {
    const j = (Math.random() - 0.5) * 0.06;
    this.P.add(x, y, z, vx, vy, vz, size, grow, life, clamp(col[0] + j, 0, 1), clamp(col[1] + j, 0, 1), clamp(col[2] + j, 0, 1), 0, drag, opts);
  }
  bit(x, y, z, vx, vy, vz, size, life, col, opts = null) {
    const j = (Math.random() - 0.5) * 0.07;
    this.P.add(x, y, z, vx, vy, vz, size, opts && opts.grow ? opts.grow : 0, life, clamp(col[0] + j, 0, 1), clamp(col[1] + j, 0, 1), clamp(col[2] + j, 0, 1), 1, 1.6, opts);
  }
  // Tall frothy plume: narrow rising water column, foaming mist crest, and a delayed outer droplet crown.
  emitWaterspout(e, pal) {
    const W = pal.water;
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * TAU, r = Math.random() * 0.35, sp = 0.4 + Math.random() * 1.2;
      const col = i < 3 ? W.core : i < 6 ? W.mid : W.foam;
      this.bit(e.x + Math.cos(a) * r, e.y + 0.1 + Math.random() * 0.35, e.z + Math.sin(a) * r,
        Math.cos(a) * sp, 8.5 + Math.random() * 6.0, Math.sin(a) * sp,
        0.24 + Math.random() * 0.12, 0.75 + Math.random() * 0.4, col,
        { delay: i * 0.005, grav: 20, bounce: -1, grow: -0.12 });
    }
    this.puff(e.x, e.y + 0.18, e.z, (Math.random() - 0.5) * 0.8, 1.6, (Math.random() - 0.5) * 0.8,
      0.95, 0.55 + Math.random() * 0.2, W.mist, 1.2, 3.2, { delay: 0.02, rise: -0.3 });
    for (let i = 0; i < 2; i++) {
      const a = Math.random() * TAU, sp = 0.6 + Math.random() * 0.9;
      this.puff(e.x + Math.cos(a) * 0.25, e.y + 0.7 + i * 0.45, e.z + Math.sin(a) * 0.25,
        Math.cos(a) * sp, 4.4 + Math.random() * 1.8, Math.sin(a) * sp,
        0.65 + Math.random() * 0.25, 0.65 + Math.random() * 0.28, W.foam, 1.0, 2.8,
        { delay: 0.04 + i * 0.04, rise: -0.9 });
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + (Math.random() - 0.5) * 0.38, sp = 2.2 + Math.random() * 2.4;
      const col = i % 2 === 0 ? W.foam : W.mid;
      this.bit(e.x + Math.cos(a) * 0.45, e.y + 0.25, e.z + Math.sin(a) * 0.45,
        Math.cos(a) * sp, 4.0 + Math.random() * 3.6, Math.sin(a) * sp,
        0.13 + Math.random() * 0.09, 0.5 + Math.random() * 0.35, col,
        { delay: 0.06 + (i % 4) * 0.02, grav: 18, ad: 0.7, bounce: -1, grow: -0.07 });
    }
    this.playAt('splash', e.x, e.z);
  }
  // Heavy, stocky mud heave: chunky dark clods that thud and stick, low slumping mist, secondary splatter.
  emitMudspout(e, pal) {
    const M = pal.mud;
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * TAU, r = Math.random() * 0.4, sp = 0.7 + Math.random() * 1.6;
      const col = i < 4 ? M.dark : M.mid;
      this.bit(e.x + Math.cos(a) * r, e.y + 0.15, e.z + Math.sin(a) * r,
        Math.cos(a) * sp, 5.2 + Math.random() * 3.8, Math.sin(a) * sp,
        0.25 + Math.random() * 0.13, 0.75 + Math.random() * 0.4, col,
        { delay: i * 0.004, grav: 21, bounce: 0 });
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.random() * 0.6, sp = 0.9 + Math.random() * 1.4;
      this.puff(e.x + Math.cos(a) * 0.35, e.y + 0.12, e.z + Math.sin(a) * 0.35,
        Math.cos(a) * sp, 1.3 + Math.random() * 1.5, Math.sin(a) * sp,
        0.65 + Math.random() * 0.38, 0.55 + Math.random() * 0.35, M.mist, 0.55, 3.4,
        { delay: i * 0.015, rise: -0.7 });
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + (Math.random() - 0.5) * 0.45, sp = 1.8 + Math.random() * 2.0;
      const col = i % 3 === 0 ? M.fleck : i % 2 === 0 ? M.dark : M.mid;
      this.bit(e.x + Math.cos(a) * 0.4, e.y + 0.18, e.z + Math.sin(a) * 0.4,
        Math.cos(a) * sp, 2.8 + Math.random() * 2.6, Math.sin(a) * sp,
        0.14 + Math.random() * 0.1, 0.55 + Math.random() * 0.35, col,
        { delay: 0.05 + (i % 3) * 0.02, grav: 20, bounce: 0 });
    }
    this.playAt('thud', e.x, e.z, 1.1);
  }
  // Foot / hoof wade: deliberately tiny, low and brief so marching ranks read cleanly under big impacts.
  emitFootSplash(e, pal) {
    if (e.mud) {
      const M = pal.mud;
      for (let i = 0; i < 2; i++) {
        const a = Math.random() * TAU, sp = 0.45 + Math.random() * 0.75;
        this.bit(e.x + Math.cos(a) * 0.14, e.y + 0.06, e.z + Math.sin(a) * 0.14,
          Math.cos(a) * sp, 0.9 + Math.random() * 0.8, Math.sin(a) * sp,
          0.08 + Math.random() * 0.05, 0.20 + Math.random() * 0.14, i ? M.mid : M.dark,
          { grav: 20, bounce: 0 });
      }
      return;
    }
    const W = pal.water;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + Math.random() * 0.9, sp = 0.55 + Math.random() * 0.9;
      this.bit(e.x + Math.cos(a) * 0.16, e.y + 0.07, e.z + Math.sin(a) * 0.16,
        Math.cos(a) * sp, 1.1 + Math.random() * 1.0, Math.sin(a) * sp,
        0.08 + Math.random() * 0.06, 0.22 + Math.random() * 0.16, i === 0 ? W.foam : W.mid,
        { grav: 18, bounce: -1, grow: -0.05 });
    }
  }
  // Stone/wall hit: lingering chalky lime-mortar cloud plus sharp bouncing shards and heavier rubble.
  emitMasonry(e, pal) {
    const St = pal.stone;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + (Math.random() - 0.5) * 0.5, sp = 2.2 + Math.random() * 3.0;
      const col = i % 3 === 0 ? St.light : i % 3 === 1 ? St.mid : St.dark;
      this.bit(e.x + Math.cos(a) * 0.25, e.y + 0.15, e.z + Math.sin(a) * 0.25,
        Math.cos(a) * sp, 2.4 + Math.random() * 3.8, Math.sin(a) * sp,
        0.16 + Math.random() * 0.12, 0.65 + Math.random() * 0.4, col,
        { delay: (i % 2) * 0.015, grav: 18, bounce: 0.4 });
    }
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * TAU, sp = 1.0 + Math.random() * 1.8;
      const col = i % 2 === 0 ? St.mid : St.dark;
      this.bit(e.x + Math.cos(a) * 0.3, e.y + 0.2, e.z + Math.sin(a) * 0.3,
        Math.cos(a) * sp, 1.8 + Math.random() * 2.6, Math.sin(a) * sp,
        0.24 + Math.random() * 0.12, 0.8 + Math.random() * 0.45, col,
        { delay: 0.03 + (i % 3) * 0.02, grav: 20, bounce: 0.28 });
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + Math.random() * 0.4;
      const outer = i >= 3, sp = outer ? 1.6 + Math.random() * 1.8 : 0.4 + Math.random() * 0.9;
      this.puff(e.x + Math.cos(a) * (outer ? 0.5 : 0.2), e.y + 0.2 + Math.random() * 0.35, e.z + Math.sin(a) * (outer ? 0.5 : 0.2),
        Math.cos(a) * sp, outer ? 0.8 + Math.random() * 1.8 : 1.2 + Math.random() * 1.4, Math.sin(a) * sp,
        outer ? 0.65 + Math.random() * 0.35 : 0.8 + Math.random() * 0.35,
        outer ? 1.1 + Math.random() * 0.7 : 1.3 + Math.random() * 0.8,
        St.dust, 0.85, 2.2, { delay: outer ? 0.04 + (i - 3) * 0.02 : i * 0.01, rise: 0.15 });
    }
    this.playAt('masonry', e.x, e.z);
  }
  // Roof/shell collapse: mortar dust blowing outward from every wall, shower of tiles, stone and timber.
  emitCollapse(e, pal) {
    const St = pal.stone, Wd = pal.wood;
    const hw = e.hw || 4, hd = e.hd || 4;
    const dustN = e.big ? 18 : 10, tileN = e.big ? 22 : 12, blockN = e.big ? 26 : 14;
    for (let i = 0; i < dustN; i++) {
      const lx = (Math.random() - 0.5) * hw * 1.8, lz = (Math.random() - 0.5) * hd * 1.8;
      const d = Math.hypot(lx, lz) || 1, out = 1.6 + Math.random() * (e.big ? 3.2 : 2.2);
      this.puff(e.x + lx, e.y + Math.random() * 0.8, e.z + lz,
        (lx / d) * out, 1.0 + Math.random() * (e.big ? 3.2 : 2.2), (lz / d) * out,
        (e.big ? 1.35 : 1.15) + Math.random() * 0.65, 2.0 + Math.random() * 1.5,
        St.dust, 0.95, 2.0, { delay: (i % 6) * 0.028, rise: 0.18 });
    }
    for (let i = 0; i < tileN; i++) {
      const a = (i / tileN) * TAU + (Math.random() - 0.5) * 0.35, sp = 1.8 + Math.random() * 3.0;
      const lx = (Math.random() - 0.5) * hw * 1.2, lz = (Math.random() - 0.5) * hd * 1.2;
      this.bit(e.x + lx, e.y + 1.8 + Math.random() * 0.8, e.z + lz,
        Math.cos(a) * sp, 2.8 + Math.random() * 4.4, Math.sin(a) * sp,
        0.20 + Math.random() * 0.14, 0.9 + Math.random() * 0.55, i % 3 === 0 ? St.tileB : St.tileA,
        { delay: 0.02 + (i % 5) * 0.025, grav: 18, bounce: 0.34 });
    }
    for (let i = 0; i < blockN; i++) {
      const a = Math.random() * TAU, wood = i % 4 === 0;
      const sp = wood ? 2.2 + Math.random() * 3.2 : 1.0 + Math.random() * 2.4;
      const col = wood ? (i % 8 === 0 ? Wd.pale : Wd.oak) : (i % 2 === 0 ? St.light : St.mid);
      this.bit(e.x + (Math.random() - 0.5) * hw * 1.3, e.y + 1.4 + Math.random() * 0.9, e.z + (Math.random() - 0.5) * hd * 1.3,
        Math.cos(a) * sp, 2.0 + Math.random() * 3.8, Math.sin(a) * sp,
        wood ? 0.18 + Math.random() * 0.12 : 0.24 + Math.random() * 0.14, 0.95 + Math.random() * 0.55, col,
        { delay: 0.05 + (i % 5) * 0.026, grav: wood ? 17 : 20, bounce: wood ? 0.42 : 0.26 });
    }
    this.playAt('collapse', e.x, e.z, e.big ? 1.05 : 0.85);
  }
  // Wood impact: fast, lively pale-heartwood & dark-bark splinters with springy bounce + tight sawdust puff.
  emitSplinter(e, pal) {
    const Wd = pal.wood;
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * TAU + (Math.random() - 0.5) * 0.45, sp = 2.6 + Math.random() * 3.8;
      const col = i % 3 === 0 ? Wd.bark : i % 3 === 1 ? Wd.oak : Wd.pale;
      this.bit(e.x + Math.cos(a) * 0.2, e.y + 0.15 + Math.random() * 0.3, e.z + Math.sin(a) * 0.2,
        Math.cos(a) * sp, 2.6 + Math.random() * 4.2, Math.sin(a) * sp,
        0.16 + Math.random() * 0.14, 0.65 + Math.random() * 0.45, col,
        { delay: (i % 3) * 0.012, grav: 17, bounce: 0.48 });
    }
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * TAU, sp = 1.2 + Math.random() * 2.0;
      this.bit(e.x, e.y + 0.2, e.z, Math.cos(a) * sp, 1.8 + Math.random() * 2.4, Math.sin(a) * sp,
        0.22 + Math.random() * 0.1, 0.75 + Math.random() * 0.4, i % 2 === 0 ? Wd.oak : Wd.bark,
        { delay: 0.03 + i * 0.01, grav: 18, bounce: 0.36 });
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + Math.random() * 0.8, sp = 0.8 + Math.random() * 1.4;
      this.puff(e.x + Math.cos(a) * 0.2, e.y + 0.1, e.z + Math.sin(a) * 0.2,
        Math.cos(a) * sp, 0.7 + Math.random() * 1.2, Math.sin(a) * sp,
        0.48 + Math.random() * 0.24, 0.55 + Math.random() * 0.4, Wd.sawdust, 0.5, 2.8,
        { delay: i * 0.015, rise: 0.08 });
    }
    this.playAt('splinter', e.x, e.z);
  }
  // Shot through canopy/hedgerow: slow-falling, wind-drifting fluttering seasonal foliage (or winter snow/twigs).
  emitLeaves(e, pal) {
    const Lf = pal.leaf;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + (Math.random() - 0.5) * 0.5, r = Math.random() * 0.7, sp = 0.9 + Math.random() * 1.7;
      this.bit(e.x + Math.cos(a) * r, e.y + Math.random() * 0.7, e.z + Math.sin(a) * r,
        Math.cos(a) * sp, 1.2 + Math.random() * 2.4, Math.sin(a) * sp,
        0.16 + Math.random() * 0.1, 1.1 + Math.random() * 0.8, Lf.tones[i % Lf.tones.length],
        { delay: (i % 4) * 0.025, grav: 3.4, ad: 2.2, flutter: 1.8 });
    }
    for (let i = 0; i < 2; i++) {
      const a = Math.random() * TAU, sp = 1.4 + Math.random() * 1.6;
      this.bit(e.x, e.y + 0.1, e.z, Math.cos(a) * sp, 1.6 + Math.random() * 1.8, Math.sin(a) * sp,
        0.13 + Math.random() * 0.06, 0.65 + Math.random() * 0.3, Lf.twig,
        { delay: i * 0.02, grav: 14, bounce: 0.25 });
    }
    if (pal.bare) {
      for (let i = 0; i < 2; i++) {
        const a = Math.random() * TAU;
        this.puff(e.x + Math.cos(a) * 0.35, e.y + 0.25, e.z + Math.sin(a) * 0.35,
          Math.cos(a) * 1.1, 0.6 + Math.random() * 1.0, Math.sin(a) * 1.1,
          0.55 + Math.random() * 0.3, 0.55 + Math.random() * 0.3, Lf.puff, 0.6, 2.8,
          { delay: i * 0.03, rise: -0.8 });
      }
    }
  }
  // Haystack burst: buoyant golden straw starburst that stalls in air and drifts down with warm chaff haze.
  emitHay(e, pal) {
    const Hy = pal.hay;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.random() * 0.6, sp = 1.0 + Math.random() * 1.8;
      this.puff(e.x + Math.cos(a) * 0.35, e.y + 0.2, e.z + Math.sin(a) * 0.35,
        Math.cos(a) * sp, 1.4 + Math.random() * 1.8, Math.sin(a) * sp,
        0.85 + Math.random() * 0.45, 1.0 + Math.random() * 0.6, Hy.chaff, 0.9, 2.4,
        { delay: i * 0.015, rise: 0.15 });
    }
    for (let i = 0; i < 17; i++) {
      const a = (i / 17) * TAU + (Math.random() - 0.5) * 0.4, sp = 2.2 + Math.random() * 3.2;
      this.bit(e.x + Math.cos(a) * 0.4, e.y + Math.random() * 0.6, e.z + Math.sin(a) * 0.4,
        Math.cos(a) * sp, 2.2 + Math.random() * 2.6, Math.sin(a) * sp,
        0.14 + Math.random() * 0.11, 1.1 + Math.random() * 0.8, Hy.tones[i % Hy.tones.length],
        { delay: (i % 5) * 0.02, grav: 4.2, ad: 2.6, flutter: 1.5 });
    }
  }
  // Fallen tree impact: ground-slam dust/snow ring, snapping boughs, and a wide fluttering canopy shower.
  emitTreefall(e, pal) {
    const Lf = pal.leaf, Er = pal.earth, Wd = pal.wood;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + Math.random() * 0.4, r = 0.5 + Math.random() * 1.3, sp = 1.8 + Math.random() * 2.2;
      this.puff(e.x + Math.cos(a) * r, e.y - 0.45, e.z + Math.sin(a) * r,
        Math.cos(a) * sp, 0.6 + Math.random() * 1.6, Math.sin(a) * sp,
        1.0 + Math.random() * 0.65, 1.2 + Math.random() * 0.8, pal.bare ? Lf.puff : Er.dust, 0.85, 2.4,
        { delay: (i % 3) * 0.02, rise: pal.bare ? -0.3 : 0.05 });
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + Math.random() * 0.5, sp = 1.8 + Math.random() * 2.4;
      this.bit(e.x + Math.cos(a) * 0.8, e.y + 0.1, e.z + Math.sin(a) * 0.8,
        Math.cos(a) * sp, 2.0 + Math.random() * 2.8, Math.sin(a) * sp,
        0.16 + Math.random() * 0.12, 0.7 + Math.random() * 0.4, i % 2 === 0 ? Wd.bark : Wd.oak,
        { delay: (i % 3) * 0.015, grav: 16, bounce: 0.32 });
    }
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU + (Math.random() - 0.5) * 0.45, r = Math.random() * 2.1, sp = 1.0 + Math.random() * 2.2;
      this.bit(e.x + Math.cos(a) * r, e.y + 0.4 + Math.random() * 1.4, e.z + Math.sin(a) * r,
        Math.cos(a) * sp, 1.6 + Math.random() * 2.8, Math.sin(a) * sp,
        0.18 + Math.random() * 0.12, 1.3 + Math.random() * 0.9, Lf.tones[i % Lf.tones.length],
        { delay: 0.04 + (i % 6) * 0.024, grav: 3.6, ad: 2.0, flutter: 1.9 });
    }
    this.playAt('thud', e.x, e.z, 0.95);
  }
  // Roundshot ground graze: turf/road/crop/snow-aware dust plume and clod kick.
  emitGraze(e, pal, ground) {
    const Er = pal.earth, Hy = pal.hay;
    const isRoad = typeof G !== 'undefined' && (ground === G.ROAD || ground === G.YARD);
    const isCrop = typeof G !== 'undefined' && (ground === G.WHEAT || ground === G.TALL);
    const isPlough = typeof G !== 'undefined' && ground === G.PLOUGH;
    const dustCol = isRoad ? Er.roadDust : isPlough && !pal.bare ? pal.mud.mist : Er.dust;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.random() * 0.7, sp = 1.0 + Math.random() * 2.0;
      this.puff(e.x + Math.cos(a) * 0.25, e.y + 0.12, e.z + Math.sin(a) * 0.25,
        Math.cos(a) * sp, 1.6 + Math.random() * 2.4, Math.sin(a) * sp,
        0.8 + Math.random() * 0.55, 0.9 + Math.random() * 0.7, dustCol, 0.75, 2.5,
        { delay: i * 0.015, rise: pal.bare ? -0.35 : 0.12 });
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + (Math.random() - 0.5) * 0.5, sp = 1.4 + Math.random() * 2.4;
      const col = isRoad ? (i % 2 === 0 ? Er.roadGrit : pal.stone.dark) : (i % 2 === 0 ? Er.clodA : Er.clodB);
      this.bit(e.x + Math.cos(a) * 0.2, e.y + 0.15, e.z + Math.sin(a) * 0.2,
        Math.cos(a) * sp, 3.2 + Math.random() * 3.4, Math.sin(a) * sp,
        0.16 + Math.random() * 0.12, 0.55 + Math.random() * 0.4, col,
        { delay: (i % 2) * 0.012, grav: 18, bounce: isRoad ? 0.36 : isPlough ? 0 : 0.14 });
    }
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * TAU, sp = 1.2 + Math.random() * 2.0;
      const col = isCrop ? Hy.tones[i % Hy.tones.length] : (pal.bare ? Er.clodB : Er.grass);
      this.bit(e.x, e.y + 0.2, e.z, Math.cos(a) * sp, 2.2 + Math.random() * 2.4, Math.sin(a) * sp,
        0.14 + Math.random() * 0.08, isCrop ? 0.9 + Math.random() * 0.5 : 0.5 + Math.random() * 0.3, col,
        isCrop ? { delay: 0.02 + i * 0.018, grav: 4.5, ad: 2.2, flutter: 1.4 } : { delay: 0.02, grav: 15, bounce: 0 });
    }
    this.playAt('thud', e.x, e.z);
  }
  // Small bullet/canister ground puff: lean (2 particles) and season/ground-matched.
  emitDirt(e, pal, ground) {
    const Er = pal.earth;
    const isRoad = typeof G !== 'undefined' && (ground === G.ROAD || ground === G.YARD);
    const isMud = typeof G !== 'undefined' && (ground === G.MUD || ground === G.PLOUGH);
    const dustCol = isRoad ? Er.roadDust : isMud && !pal.bare ? pal.mud.mist : Er.dust;
    const a = Math.random() * TAU, sp = 0.5 + Math.random() * 1.1;
    this.puff(e.x, e.y + 0.08, e.z, Math.cos(a) * sp, 0.9 + Math.random() * 1.2, Math.sin(a) * sp,
      0.55 + Math.random() * 0.38, 0.55 + Math.random() * 0.4, dustCol, 0.55, 2.8,
      { rise: pal.bare ? -0.35 : 0.1 });
    const b = a + Math.PI * (0.4 + Math.random() * 1.2), bs = 0.9 + Math.random() * 1.6;
    this.bit(e.x, e.y + 0.1, e.z, Math.cos(b) * bs, 1.8 + Math.random() * 1.6, Math.sin(b) * bs,
      0.11 + Math.random() * 0.06, 0.30 + Math.random() * 0.18, isRoad ? Er.roadGrit : Er.clodA,
      { grav: 18, bounce: isRoad ? 0.3 : 0 });
  }
  handle(sim, e) {
    const S = this.S;
    switch (e.t) {
      case 'musket': {
        const dx = Math.sin(e.dir), dz = Math.cos(e.dir);
        const { x, y, z } = e;
        // Directional muzzle flame lance + brief volley flash light + occasional lock-pan spark.
        this.jet(x, y, z, e.dir, dx * 2.2, 0.05, dz * 2.2, 0.68, 0.08, 0.96);
        this.P.addLight(x + dx * 0.8, y + 0.3, z + dz * 0.8, 7.5, 1.0, 0.72, 0.28, 0.52, 0.10);
        if (Math.random() < 0.42) {
          this.flash(x - dx * 0.55, y - 0.08, z - dz * 0.55, (Math.random() - 0.5) * 1.2, 0.7, (Math.random() - 0.5) * 1.2, 0.32, 0.06, 1, 0.80, 0.34);
          this.smoke(x - dx * 0.55, y - 0.04, z - dz * 0.55, (Math.random() - 0.5) * 1.4, 0.85, (Math.random() - 0.5) * 1.4, 0.55, 3.8 + Math.random() * 2, 0.45, 0.94, 2.5, 0.02, false, { rise: 0.65 });
        }
        if (Math.random() < 0.40) {
          const sp = 7 + Math.random() * 6, lat = (Math.random() - 0.5) * 3.0;
          this.ember(x + dx * 0.2, y, z + dz * 0.2, dx * sp + dz * lat, 0.5 + Math.random() * 1.4, dz * sp - dx * lat, 0.24, 0.16 + Math.random() * 0.12, { grav: 8, ad: 2.0 });
        }
        this.smoke(x, y, z, dx * 8.4 + (Math.random() - 0.5) * 1.4, 0.44 + Math.random() * 0.24, dz * 8.4 + (Math.random() - 0.5) * 1.4,
          1.72, 6.2 + Math.random() * 3.4, 0.86, 0.97, 1.62, 0, true, { rise: 0.38 + Math.random() * 0.22 });
        this.smoke(x, y, z, dx * 4.8 + (Math.random() - 0.5) * 1.5, 0.40 + Math.random() * 0.24, dz * 4.8 + (Math.random() - 0.5) * 1.5,
          1.26, 6.0 + Math.random() * 3.2, 0.74, 0.90, 1.82, 0.032, true, { rise: 0.32 + Math.random() * 0.20 });
        if (Math.random() < 0.65) {
          this.smoke(x, y, z, dx * 1.9, 0.55, dz * 1.9, 0.82, 5.2 + Math.random() * 2.4, 0.58, 0.84, 2.2, 0.068, true, { rise: 0.45 });
        }
        // Occasional low lingering battle haze along sustained volley lines.
        if (Math.random() < 0.16) {
          this.smoke(x + dx * 2.2, y - 0.25, z + dz * 2.2, dx * 2.5, 0.1, dz * 2.5,
            2.3 + Math.random() * 0.8, 10 + Math.random() * 4, 0.55, 0.84, 1.15, 0.12, false, { rise: 0.08 });
        }
        this.playAt('musket', e.x, e.z);
        break;
      }
      case 'volley': {
        if (e.u) this.playAt('volley', e.u.x, e.u.z, 1.0, { n: e.n || 6 });
        break;
      }
      case 'cannon': {
        const dx = Math.sin(e.dir), dz = Math.cos(e.dir), k = e.big ? 1.25 : 1;
        // Sharp directional muzzle flame lance seated flush on the bore rim + dynamic flash light.
        this.jet(e.x - dx * 0.28, e.y, e.z - dz * 0.28, e.dir, dx * 1.4, 0.06, dz * 1.4, 1.38 * k, 0.105, 1.0, { grow: 2.0 });
        this.jet(e.x + dx * 0.18, e.y + 0.04, e.z + dz * 0.18, e.dir + (Math.random() - 0.5) * 0.12, dx * 6, 0.10, dz * 6, 1.02 * k, 0.115, 0.78, { delay: 0.015 });
        this.flash(e.x - dx * 0.06, e.y, e.z - dz * 0.06, dx * 2, 0.08, dz * 2, 0.76 * k, 0.075, 1, 0.96, 0.66);
        this.P.addLight(e.x + dx * 2.0, e.y + 0.6, e.z + dz * 2.0, 16 * k, 1.0, 0.68, 0.22, 1.25, 0.19);
        // Muzzle shockwave flattens wheat & tall grass right in front of the barrel.
        if (this.game && this.game.R && this.game.R.blastGrass) {
          this.game.R.blastGrass(e.x + dx * 2.6, e.z + dz * 2.6, e.dir, e.big ? 6.5 : 5.2);
        }
        // Short-lived flash-illuminated smoke heart right at the muzzle that cools within 0.25s.
        this.smoke(e.x + dx * 0.5, e.y, e.z + dz * 0.5, dx * 14, 0.4, dz * 14, 1.75 * k, 0.34, 1.8, 0.98, 2.4, 0, true, { rise: 0.5, hot: true });
        // Vent / touchhole flash and narrow upward wisp at the breech.
        const vx = e.x - dx * 1.55, vz = e.z - dz * 1.55;
        this.flash(vx, e.y + 0.24, vz, -dx * 0.5, 2.0, -dz * 0.5, 0.34 * k, 0.065, 1, 0.86, 0.42);
        this.smoke(vx, e.y + 0.32, vz, (Math.random() - 0.5) * 0.8, 2.6, (Math.random() - 0.5) * 0.8,
          0.62 * k, 4.2 + Math.random() * 2, 0.45, 0.94, 2.1, 0.02, false, { rise: 0.95 });
        // Spray of incandescent black-powder sparks jetting out of the bore.
        for (let i = 0; i < 7; i++) {
          const sp = (11 + Math.random() * 14) * k, lat = (Math.random() - 0.5) * 6.5;
          this.ember(e.x + dx * 0.35, e.y + (Math.random() - 0.5) * 0.25, e.z + dz * 0.35,
            dx * sp + dz * lat, 0.6 + Math.random() * 2.8, dz * sp - dx * lat,
            0.28 + Math.random() * 0.14, 0.22 + Math.random() * 0.24, { grav: 7.5, ad: 1.6 });
        }
        // A fast leading blast cap pulls away from a turbulent curling body and darker clinging bore tail.
        for (let i = 0; i < 15; i++) {
          const tail = i / 14, delay = tail * 0.18;
          const recoil = gunRecoil(Math.max(0, 1 - delay * 1.1));
          const speed = (22.5 - 19.5 * tail) * (0.9 + 0.2 * Math.random());
          const lateral = (Math.random() - 0.5) * 4.4 * (1 - tail * 0.82);
          const tone = i < 3 ? 0.98 : i < 10 ? 0.88 + Math.random() * 0.09 : 0.74 + Math.random() * 0.10;
          const rise = 0.45 + (1 - tail) * 0.45 + Math.random() * 0.25;
          this.smoke(e.x - dx * recoil, e.y, e.z - dz * recoil,
            dx * speed + dz * lateral, 0.40 + Math.random() * 1.25, dz * speed - dx * lateral,
            (3.25 - 1.75 * tail) * k, 7.2 + Math.random() * 4.2, 0.82, tone, 1.88, delay, true, { rise });
        }
        // Low-lying lingering battle haze drifting gently above the wheat.
        this.smoke(e.x + dx * 4.5, e.y - 0.2, e.z + dz * 4.5, dx * 4.5, 0.15, dz * 4.5,
          3.1 * k, 12 + Math.random() * 4, 0.62, 0.85, 1.15, 0.22, false, { rise: 0.09 });
        // Seasonal ground-blast dust swept forward under the muzzle.
        const Er = this.palette(sim).earth;
        const gnd = this.groundAt(sim, e.x + dx * 1.8, e.z + dz * 1.8);
        const dCol = typeof G !== 'undefined' && (gnd === G.ROAD || gnd === G.YARD) ? Er.roadDust
          : typeof G !== 'undefined' && (gnd === G.MUD || gnd === G.PLOUGH) && !this.palette(sim).bare ? this.palette(sim).mud.mist
          : Er.dust;
        for (let i = 0; i < 4; i++) {
          const lat = (Math.random() - 0.5) * 4.5, fwd = 2.5 + Math.random() * 3.5;
          this.puff(e.x + dx * (1.2 + Math.random() * 1.6), e.y - 1.1, e.z + dz * (1.2 + Math.random() * 1.6),
            dx * fwd + dz * lat, 0.9 + Math.random() * 1.5, dz * fwd - dx * lat,
            1.0 + Math.random() * 0.7, 0.9 + Math.random() * 0.9, dCol, 0.75, 2.5, { rise: 0.12 });
        }
        this.playAt('cannon', e.x, e.z, 1.0, { big: !!e.big });
        break;
      }
      case 'graze':
        this.emitGraze(e, this.palette(sim), this.groundAt(sim, e.x, e.z));
        break;
      case 'mudspout':
        this.emitMudspout(e, this.palette(sim));
        break;
      case 'waterspout':
        this.emitWaterspout(e, this.palette(sim));
        break;
      case 'masonry':
        this.emitMasonry(e, this.palette(sim));
        break;
      case 'leaves':
        this.emitLeaves(e, this.palette(sim));
        break;
      case 'splinter':
        this.emitSplinter(e, this.palette(sim));
        break;
      case 'hay':
        this.emitHay(e, this.palette(sim));
        break;
      case 'treefall':
        this.emitTreefall(e, this.palette(sim));
        break;
      case 'collapse':
        this.emitCollapse(e, this.palette(sim));
        break;
      case 'fireStart':
        this.P.addLight(e.x, e.y + 1.5, e.z, 18, 1.0, 0.48, 0.12, 1.15, 0.65);
        for (let i = 0; i < 12; i++) {
          const ox = (Math.random() - 0.5) * 4.5, oz = (Math.random() - 0.5) * 4.5;
          this.flame(e.x + ox, e.y + 0.8 + Math.random() * 1.8, e.z + oz,
            (Math.random() - 0.5) * 1.4, 2.8 + Math.random() * 3.2, (Math.random() - 0.5) * 1.4,
            1.1 + Math.random() * 0.8, 0.5 + Math.random() * 0.4, 1, 0.55 + Math.random() * 0.25, 0.14);
        }
        for (let i = 0; i < 6; i++) {
          this.smoke(e.x + (Math.random() - 0.5) * 3.2, e.y + 1.5, e.z + (Math.random() - 0.5) * 3.2,
            (Math.random() - 0.5) * 2.0, 3.0 + Math.random() * 1.8, (Math.random() - 0.5) * 2.0,
            1.7 + Math.random() * 0.8, 7 + Math.random() * 4, 1.15, 0.28 + Math.random() * 0.16, 0.9, i * 0.04, false,
            { rise: 2.2 + Math.random() * 0.9, hot: true });
        }
        for (let i = 0; i < 10; i++) {
          const a = Math.random() * TAU, sp = 1.2 + Math.random() * 3.0;
          this.ember(e.x + (Math.random() - 0.5) * 3.5, e.y + 1.2, e.z + (Math.random() - 0.5) * 3.5,
            Math.cos(a) * sp, 4.5 + Math.random() * 4.0, Math.sin(a) * sp,
            0.34 + Math.random() * 0.14, 0.9 + Math.random() * 0.8, { coal: true, grav: 0.9, ad: 1.3, flutter: 1.8 });
        }
        this.playAt('fireStart', e.x, e.z);
        break;
      case 'dirt':
        this.emitDirt(e, this.palette(sim), this.groundAt(sim, e.x, e.z));
        break;
      case 'splash':
        this.emitFootSplash(e, this.palette(sim));
        break;
      case 'die':
        if (e.cat === 'cav') {
          const Er = this.palette(sim).earth;
          this.dust(e.x, e.y, e.z, 2, Er.dust[0], Er.dust[1], Er.dust[2], 2);
        }
        break;
      case 'rocketLaunch': {
        const dx = Math.sin(e.dir), dz = Math.cos(e.dir);
        this.jet(e.x - dx * 0.2, e.y, e.z - dz * 0.2, e.dir + Math.PI, -dx * 5, -0.3, -dz * 5, 1.35, 0.15, 0.95, { grow: 1.6 });
        this.flash(e.x - dx * 0.35, e.y, e.z - dz * 0.35, -dx * 4, -0.3, -dz * 4, 0.95, 0.12, 1, 0.78, 0.28);
        this.P.addLight(e.x - dx * 0.6, e.y + 0.5, e.z - dz * 0.6, 12, 1.0, 0.62, 0.18, 0.95, 0.20);
        for (let i = 0; i < 8; i++) {
          const back = 6 + Math.random() * 12, spread = (Math.random() - 0.5) * 5.5;
          this.ember(e.x - dx * 0.5, e.y, e.z - dz * 0.5, -dx * back + dz * spread, 0.6 + Math.random() * 2.5,
            -dz * back - dx * spread, 0.30 + Math.random() * 0.14, 0.25 + Math.random() * 0.25, { grav: 6, ad: 1.4 });
        }
        for (let i = 0; i < 7; i++) {
          const back = 3 + i * 1.8, spread = (Math.random() - 0.5) * 3.6;
          this.smoke(e.x, e.y, e.z, -dx * back + dz * spread, 0.35 + Math.random() * 1.1,
            -dz * back - dx * spread, 1.45, 3.6 + Math.random() * 2.2, 0.85, i < 2 ? 0.95 : 0.84, 2.2, i * 0.012, true,
            { rise: 0.65 });
        }
        this.smoke(e.x - dx * 0.6, e.y, e.z - dz * 0.6, -dx * 5, 0.2, -dz * 5, 1.2, 0.30, 1.4, 0.96, 2.5, 0, true, { rise: 0.4, hot: true });
        this.playAt('rocket', e.x, e.z);
        break;
      }
      case 'explosion': {
        const Er = this.palette(sim).earth;
        this.P.addLight(e.x, e.y + 1.4, e.z, 22, 1.0, 0.58, 0.16, 1.45, 0.42);
        if (this.game && this.game.R && this.game.R.blastGrass) {
          this.game.R.blastGrass(e.x, e.z, 0, 5.5);
        }
        // Blinding central burst + expanding roiling fireball cluster (replaces floating vertical candles).
        this.flash(e.x, e.y + 0.85, e.z, 0, 1.8, 0, 2.25, 0.15, 1, 0.95, 0.60, { grow: 3.2 });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + (Math.random() - 0.5) * 0.45, s = 2.8 + Math.random() * 4.5;
          this.flash(e.x + Math.cos(a) * 0.4, e.y + 0.65 + Math.random() * 0.5, e.z + Math.sin(a) * 0.4,
            Math.cos(a) * s, 2.8 + Math.random() * 4.2, Math.sin(a) * s,
            1.15 + Math.random() * 0.65, 0.20 + Math.random() * 0.16, 1, 0.60 + Math.random() * 0.22, 0.16,
            { delay: 0.015 + i * 0.008, grow: 1.8, drag: 2.8 });
        }
        // Arcing incandescent sparks & hot coals.
        for (let i = 0; i < 11; i++) {
          const a = Math.random() * TAU, s = 4.5 + Math.random() * 11;
          this.ember(e.x, e.y + 0.6, e.z, Math.cos(a) * s, 5.5 + Math.random() * 6.5, Math.sin(a) * s,
            0.34 + Math.random() * 0.16, 0.45 + Math.random() * 0.45, { coal: i % 2 === 0, grav: 8.5, ad: 1.2 });
        }
        // Layered pixel-art blast plume: dark fire-lit rising soot core + pale outer blast collar.
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU + Math.random() * 0.6, s = 0.8 + Math.random() * 2.8;
          this.smoke(e.x, e.y + 0.85, e.z, Math.cos(a) * s, 3.0 + Math.random() * 2.4, Math.sin(a) * s,
            1.95 + Math.random() * 1.1, 4.8 + Math.random() * 3.0, 1.15, 0.32 + Math.random() * 0.16, 1.45, 0.02 + i * 0.014, false,
            { rise: 2.1 + Math.random() * 0.9, hot: true });
        }
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + Math.random() * 0.5, s = 3.5 + Math.random() * 4.8;
          this.smoke(e.x, e.y + 0.55, e.z, Math.cos(a) * s, 1.1 + Math.random() * 1.8, Math.sin(a) * s,
            1.65 + Math.random() * 1.2, 3.8 + Math.random() * 2.8, 0.95, 0.74 + Math.random() * 0.14, 1.9, 0.015, false,
            { rise: 0.75 + Math.random() * 0.4 });
        }
        // Seasonal ground dust shockwave + flung earth clods.
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU + Math.random() * 0.7, s = 3.2 + Math.random() * 3.0;
          this.puff(e.x, e.y + 0.18, e.z, Math.cos(a) * s, 1.0 + Math.random() * 1.4, Math.sin(a) * s,
            1.15 + Math.random() * 0.55, 1.0 + Math.random() * 0.7, Er.dust, 0.9, 2.4, { rise: 0.1 });
        }
        for (let i = 0; i < 8; i++) {
          const a = Math.random() * TAU, s = 1.4 + Math.random() * 3.6;
          this.bit(e.x, e.y + 0.2, e.z, Math.cos(a) * s, 2.5 + Math.random() * 8.5, Math.sin(a) * s,
            0.18 + Math.random() * 0.16, 0.65 + Math.random() * 0.5, i % 3 === 0 ? Er.clodB : Er.clodA,
            { grav: 18, bounce: 0.15 });
        }
        this.playAt('boom', e.x, e.z);
        break;
      }
      case 'clash':
        this.playAt('clash', e.x, e.z, 0.78);
        if (Math.random() < 0.15) this.ember(e.x, e.y, e.z, 0, 3, 0, 0.34, 0.20);
        break;
      case 'charge':
        if (e.u) this.playAt('bugle', e.u.x, e.u.z, 0.85);
        else S.play('bugle', 0.8);
        this.game.note(e.u, `${e.u.name} charges!`);
        break;
      case 'rout':
        this.game.note(e.u, `${e.u.name} breaks and runs`);
        break;
      case 'rally':
        this.game.note(e.u, `${e.u.name} has rallied`);
        break;
      case 'recoil':
        this.game.note(e.u, `${e.u.name} recoils from the square`);
        break;
      case 'giveground':
        this.game.note(e.u, `${e.u.name} gives ground`);
        break;
      case 'pursue':
        this.game.note(e.u, `${e.u.name} gallop on after the fugitives`);
        break;
      case 'officer':
        if (e.u.side === this.game.player || this.game.player === 2) this.game.note(e.u, `${e.u.name}: the colonel is down`);
        break;
      default:
    }
  }
}

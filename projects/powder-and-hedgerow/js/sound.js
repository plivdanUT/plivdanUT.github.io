'use strict';
// Procedural Napoleonic sample-bank DSP and Web Audio mixing engine.
// All sounds are rendered mathematically into PCM buffers once at init() using pure JS
// (Friedlander blast waves, circular drum membrane modes, coupled gut snares, additive brass,
// formant crowds, van-den-Doel water bubbles, Pareto fire crackle). No external audio files,
// and no calls to sim.rand (audio uses its own deterministic ARng so replays stay bit-exact).

const ARng = (seed) => {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
};

// Pure-JS DSP primitives (also runnable directly in Node for automated acoustic verification).
const AudioDSP = (() => {
  const PI2 = Math.PI * 2;
  const cl = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  function biquad(type, f, q, sr) {
    const fc = cl(f, 15, sr * 0.45);
    const w = PI2 * fc / sr, cs = Math.cos(w), sn = Math.sin(w);
    const al = sn / (2 * Math.max(0.15, q));
    let b0, b1, b2;
    const a0 = 1 + al, a1 = -2 * cs, a2 = 1 - al;
    if (type === 'lp') { b1 = 1 - cs; b0 = b2 = b1 * 0.5; }
    else if (type === 'hp') { b1 = -(1 + cs); b0 = b2 = (1 + cs) * 0.5; }
    else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; }
    else { // gentle peak/shelf fallback -> lp
      b1 = 1 - cs; b0 = b2 = b1 * 0.5;
    }
    return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
  }

  function filt(x, c, from = 0, to = x.length) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    const { b0, b1, b2, a1, a2 } = c;
    for (let i = from; i < to; i++) {
      const xi = x[i];
      const y = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = xi; y2 = y1; y1 = y;
      x[i] = y;
    }
    return x;
  }

  function filtSweep(x, type, fAt, q, sr, block = 32) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    let c = biquad(type, fAt(0), q, sr);
    for (let i = 0; i < x.length; i++) {
      if ((i & (block - 1)) === 0) c = biquad(type, fAt(i / sr), q, sr);
      const xi = x[i];
      const y = c.b0 * xi + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
      x2 = x1; x1 = xi; y2 = y1; y1 = y;
      x[i] = y;
    }
    return x;
  }

  function white(n, rng) {
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = rng() * 2 - 1;
    return x;
  }

  function pink(n, rng) {
    const x = new Float32Array(n);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < n; i++) {
      const w = rng() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      x[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.14;
      b6 = w * 0.115926;
    }
    return x;
  }

  function brown(n, rng) {
    const x = new Float32Array(n);
    let last = 0;
    for (let i = 0; i < n; i++) {
      last = (last + 0.028 * (rng() * 2 - 1)) / 1.028;
      x[i] = last * 3.2;
    }
    return x;
  }

  // Friedlander blast pressure wave: p(t) = P * (1 - t/t+) * exp(-b * t/t+),
  // with a 2-sample onset ramp to prevent Nyquist aliasing while keeping a true sub-ms crack.
  function friedlander(out, i0, sr, P, tPos, b = 1.8) {
    const sp = Math.max(2, tPos * sr);
    const n = Math.min(out.length - i0, Math.ceil(sp * 7));
    for (let k = 0; k < n; k++) {
      const idx = i0 + k;
      if (idx < 0) continue;
      const ramp = k < 2 ? (k + 1) * 0.5 : 1;
      const u = k / sp;
      out[idx] += ramp * P * (1 - u) * Math.exp(-b * u);
    }
  }

  // Modal bank: [[freq, amp, tau, phase], ...] with optional strike tension pitch-drop.
  function modes(out, i0, sr, list, pitchDrop = 0, dropT = 0.012) {
    for (let m = 0; m < list.length; m++) {
      const [f, a, tau, ph0] = list[m];
      if (f >= sr * 0.45 || a === 0) continue;
      let p = ph0 || 0;
      const n = Math.min(out.length - i0, Math.ceil(tau * sr * 7));
      const invSr = 1 / sr, invTau = 1 / tau, invDrop = 1 / Math.max(0.001, dropT);
      for (let k = 0; k < n; k++) {
        const idx = i0 + k;
        if (idx < 0) continue;
        const t = k * invSr;
        const fi = pitchDrop ? f * (1 + pitchDrop * Math.exp(-t * invDrop)) : f;
        p += PI2 * fi * invSr;
        out[idx] += a * Math.exp(-t * invTau) * Math.sin(p);
      }
    }
  }

  function addScaled(dst, src, gain = 1, offset = 0) {
    const n = Math.min(src.length, dst.length - offset);
    for (let i = Math.max(0, -offset); i < n; i++) dst[i + offset] += src[i] * gain;
  }

  function tanhSat(x, drive, from = 0, to = x.length) {
    const norm = Math.tanh(drive);
    const end = Math.min(x.length, to);
    for (let i = Math.max(0, from); i < end; i++) x[i] = Math.tanh(x[i] * drive) / norm;
    return x;
  }

  function fadeOut(x, sr, ms = 12) {
    const n = Math.min(x.length, Math.floor(sr * ms * 0.001));
    for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n;
    return x;
  }

  // DC removal (16 Hz HP + mean subtraction) and peak normalization.
  function normalize(x, peak = 0.86, sr = 44100) {
    filt(x, biquad('hp', 16, 0.707, sr));
    let sum = 0;
    for (let i = 0; i < x.length; i++) {
      if (!Number.isFinite(x[i])) x[i] = 0;
      sum += x[i];
    }
    const mean = sum / Math.max(1, x.length);
    let mx = 0;
    for (let i = 0; i < x.length; i++) {
      x[i] -= mean;
      const a = Math.abs(x[i]);
      if (a > mx) mx = a;
    }
    if (mx > 1e-6) {
      const s = peak / mx;
      for (let i = 0; i < x.length; i++) x[i] *= s;
    }
    return x;
  }

  function normalizeStereo(L, R, peak = 0.86, sr = 44100) {
    filt(L, biquad('hp', 16, 0.707, sr));
    filt(R, biquad('hp', 16, 0.707, sr));
    let sL = 0, sR = 0;
    for (let i = 0; i < L.length; i++) {
      if (!Number.isFinite(L[i])) L[i] = 0;
      if (!Number.isFinite(R[i])) R[i] = 0;
      sL += L[i]; sR += R[i];
    }
    const mL = sL / Math.max(1, L.length), mR = sR / Math.max(1, R.length);
    let mx = 0;
    for (let i = 0; i < L.length; i++) {
      L[i] -= mL; R[i] -= mR;
      const a = Math.max(Math.abs(L[i]), Math.abs(R[i]));
      if (a > mx) mx = a;
    }
    if (mx > 1e-6) {
      const s = peak / mx;
      for (let i = 0; i < L.length; i++) { L[i] *= s; R[i] *= s; }
    }
    return [L, R];
  }

  // Equal-power loop crossfade: folds tail into head so loop wraps with zero discontinuity.
  // Normalizes first (so the 16 Hz HP filter never breaks the seam), then crossfades & pins endpoints.
  function loopXfade(x, sr, ms = 80, peak = 0.80) {
    normalize(x, peak, sr);
    const xf = Math.min(Math.floor(x.length * 0.25), Math.max(32, Math.floor(sr * ms * 0.001)));
    const len = x.length - xf;
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) out[i] = x[i];
    for (let i = 0; i < xf; i++) {
      const u = i / xf;
      const gHead = Math.sin(u * Math.PI * 0.5);
      const gTail = Math.cos(u * Math.PI * 0.5);
      out[i] = x[i] * gHead + x[len + i] * gTail;
    }
    // Remove tiny residual mean & clamp peak without filtering the seam
    let sum = 0, mx = 0;
    for (let i = 0; i < len; i++) sum += out[i];
    const mean = sum / len;
    for (let i = 0; i < len; i++) { out[i] -= mean; const a = Math.abs(out[i]); if (a > mx) mx = a; }
    if (mx > peak) { const s = peak / mx; for (let i = 0; i < len; i++) out[i] *= s; }
    // Smooth 8-sample seam reconciliation so |out[0] - out[len-1]| < 0.001
    const mid = 0.5 * (out[0] + out[len - 1]);
    for (let k = 0; k < 8 && k < len; k++) {
      const w = k / 8;
      out[k] = mid * (1 - w) + out[k] * w;
      out[len - 1 - k] = mid * (1 - w) + out[len - 1 - k] * w;
    }
    return out;
  }

  // Low-frequency smoothed random contour (for rolling thunder, wind gusts, crowd swell).
  function smoothNoise(n, sr, hz, rng) {
    const out = new Float32Array(n);
    const a = cl(PI2 * hz / sr, 0.0001, 0.5);
    let y = 0;
    for (let i = 0; i < n; i++) {
      y += a * ((rng() * 2 - 1) - y);
      out[i] = y;
    }
    let mx = 0;
    for (let i = 0; i < n; i++) if (Math.abs(out[i]) > mx) mx = Math.abs(out[i]);
    if (mx > 1e-6) for (let i = 0; i < n; i++) out[i] /= mx;
    return out;
  }

  return {
    cl, biquad, filt, filtSweep, white, pink, brown, friedlander, modes,
    addScaled, tanhSat, fadeOut, normalize, normalizeStereo, loopXfade, smoothNoise,
  };
})();

// ============================================================================
// Procedural Sample Bank Recipes (Pure JS -> Float32Array mono or [L, R] stereo)
// ============================================================================
const SoundRecipes = (() => {
  const D = AudioDSP;
  const PI2 = Math.PI * 2;
  const gauss = (rng) => {
    const u1 = Math.max(1e-6, rng()), u2 = rng();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(PI2 * u2);
  };

  // --- 2.1 Flintlock Musket (near: with frizzen strike + pan flash + pre-roll; far: outdoor crack) ---
  function musketNear(sr, rng, hangFire = false) {
    const lockDelay = hangFire ? (0.125 + rng() * 0.11) : (0.032 + rng() * 0.034);
    const bangIdx = Math.floor(lockDelay * sr);
    const dur = lockDelay + 0.42;
    const out = new Float32Array(Math.floor(dur * sr));

    // 1. Frizzen steel strike (t = 0, quiet -22 dB)
    const fzLen = Math.floor(0.024 * sr);
    const fz = D.white(fzLen, rng);
    for (let i = 0; i < fzLen; i++) fz[i] *= Math.exp(-i / (0.0018 * sr));
    D.filt(fz, D.biquad('hp', 3100, 0.8, sr));
    D.addScaled(out, fz, 0.085, 0);
    D.modes(out, 0, sr, [
      [3100 + rng() * 260, 0.032, 0.008, rng() * PI2],
      [5400 + rng() * 420, 0.022, 0.006, rng() * PI2],
      [7900 + rng() * 500, 0.014, 0.005, rng() * PI2],
    ]);

    // 2. Pan flash ("fff" 8 ms after frizzen)
    const panIdx = Math.floor(0.008 * sr);
    const panDur = 0.024 + rng() * 0.018;
    const panN = Math.floor(panDur * sr);
    const pan = D.white(panN, rng);
    for (let i = 0; i < panN; i++) {
      const u = i / panN;
      pan[i] *= Math.sin(u * Math.PI) * Math.exp(-u * 1.4);
    }
    D.filt(pan, D.biquad('bp', 3000 + rng() * 900, 0.7, sr));
    D.addScaled(out, pan, 0.065, panIdx);

    // 3. Main charge blast: Friedlander crack + outdoor head-height ground bounce (comb)
    const tPos = 0.00095 + rng() * 0.00045;
    D.friedlander(out, bangIdx, sr, 1.0, tPos, 1.75 + rng() * 0.25);
    const bounceIdx = bangIdx + Math.floor((0.0016 + rng() * 0.0009) * sr);
    D.friedlander(out, bounceIdx, sr, 0.56, tPos * 1.15, 1.9);

    // 4. Black-powder body (180-600 Hz) + low gas whump (LP 220)
    const tailLen = out.length - bangIdx;
    const body = D.white(tailLen, rng);
    for (let i = 0; i < tailLen; i++) body[i] *= Math.exp(-i / (0.044 * sr));
    D.filt(body, D.biquad('lp', 620 + rng() * 140, 0.75, sr));
    D.filt(body, D.biquad('hp', 145, 0.7, sr));
    D.addScaled(out, body, 0.58, bangIdx);

    const whump = D.white(tailLen, rng);
    for (let i = 0; i < tailLen; i++) whump[i] *= Math.exp(-i / (0.068 * sr));
    D.filt(whump, D.biquad('lp', 220, 0.9, sr));
    D.addScaled(out, whump, 0.52, bangIdx);

    // 5. Lingering powder burn roar
    const burn = D.pink(tailLen, rng);
    for (let i = 0; i < tailLen; i++) burn[i] *= Math.exp(-i / (0.125 * sr));
    D.filt(burn, D.biquad('lp', 1350, 0.65, sr));
    D.addScaled(out, burn, 0.24, bangIdx);

    // 6. Saturate only the first 6 ms of the blast, then natural LP 10.5 kHz
    D.tanhSat(out, 3.2, bangIdx, bangIdx + Math.floor(0.006 * sr));
    D.filt(out, D.biquad('lp', 10500, 0.6, sr));
    D.fadeOut(out, sr, 18);
    D.normalize(out, 0.88, sr);
    return { pcm: out, bangAt: bangIdx / sr };
  }

  function musketFar(sr, rng) {
    const out = new Float32Array(Math.floor(0.45 * sr));
    const tPos = 0.0024 + rng() * 0.0011;
    D.friedlander(out, 0, sr, 0.85, tPos, 1.8);
    D.friedlander(out, Math.floor(0.0022 * sr), sr, 0.48, tPos * 1.2, 2.0);
    const body = D.pink(out.length, rng);
    for (let i = 0; i < out.length; i++) body[i] *= Math.exp(-i / (0.062 * sr));
    D.filt(body, D.biquad('lp', 780, 0.7, sr));
    D.addScaled(out, body, 0.55, 0);
    const tail = D.brown(out.length, rng);
    for (let i = 0; i < out.length; i++) tail[i] *= Math.exp(-i / (0.16 * sr));
    D.filt(tail, D.biquad('lp', 420, 0.6, sr));
    D.addScaled(out, tail, 0.34, 0);
    D.tanhSat(out, 2.2, 0, Math.floor(0.008 * sr));
    D.filt(out, D.biquad('lp', 3200, 0.65, sr));
    D.fadeOut(out, sr, 24);
    D.normalize(out, 0.84, sr);
    return { pcm: out, bangAt: 0 };
  }

  // --- 2.2 Stereo Volley Sheet (front rank + rear rank +90 ms + stragglers + powder roar) ---
  function volleySheet(sr, rng, count, farPool) {
    const dur = 1.65;
    const len = Math.floor(dur * sr);
    const L = new Float32Array(len), R = new Float32Array(len);
    const front = Math.ceil(count * 0.55);
    for (let i = 0; i < count; i++) {
      const isRear = i >= front;
      const straggler = rng() < 0.06;
      let dt = (isRear ? 0.088 : 0.018) + gauss(rng) * (isRear ? 0.068 : 0.048);
      if (straggler) dt += 0.14 + rng() * 0.24;
      dt = D.cl(dt, 0, dur - 0.45);
      const pos = (rng() * 2 - 1); // -1..+1 along line
      const gL = Math.cos((pos + 1) * Math.PI * 0.25);
      const gR = Math.sin((pos + 1) * Math.PI * 0.25);
      const amp = Math.exp(gauss(rng) * 0.32) / Math.sqrt(count * 0.55);
      const src = farPool[Math.floor(rng() * farPool.length)].pcm;
      const idx = Math.floor(dt * sr);
      // Slight per-shot brightness variation via 1-pole LP
      const lpA = 0.28 + rng() * 0.52;
      let lp = 0;
      const n = Math.min(src.length, len - idx);
      for (let k = 0; k < n; k++) {
        lp += lpA * (src[k] - lp);
        L[idx + k] += lp * gL * amp;
        R[idx + k] += lp * gR * amp;
      }
    }
    // Collective low rolling black-powder roar across both channels
    const rL = D.brown(len, rng), rR = D.brown(len, rng);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = (t < 0.08 ? t / 0.08 : 1) * Math.exp(-Math.max(0, t - 0.08) / 0.34);
      rL[i] *= env; rR[i] *= env;
    }
    D.filt(rL, D.biquad('lp', 420, 0.7, sr));
    D.filt(rR, D.biquad('lp', 420, 0.7, sr));
    D.addScaled(L, rL, 0.48, 0);
    D.addScaled(R, rR, 0.48, 0);
    D.fadeOut(L, sr, 40); D.fadeOut(R, sr, 40);
    D.normalizeStereo(L, R, 0.87, sr);
    return { pcm: [L, R], stereo: true };
  }

  // --- 2.3 Cannon (6-pdr & 12-pdr, near & far; NO 808 sine sweeps!) ---
  function cannon(sr, rng, big, near) {
    const dur = big ? 2.55 : 2.25;
    const len = Math.floor(dur * sr);
    const out = new Float32Array(len);

    // 1. Sub-ms Friedlander shockwave + ground bounce
    const tPos = (big ? 0.0058 : 0.0040) * (0.9 + rng() * 0.2);
    D.friedlander(out, 0, sr, near ? 1.0 : 0.82, near ? tPos : tPos * 1.45, 1.65);
    D.friedlander(out, Math.floor((0.0026 + rng() * 0.001) * sr), sr, 0.68, tPos * 1.2, 1.8);

    // 2. Random-phase resonant low-frequency air-moving thump (40/48 Hz, Q 1.6)
    const sub = D.white(len, rng);
    const subTau = big ? 0.25 : 0.20;
    for (let i = 0; i < len; i++) sub[i] *= Math.exp(-i / (subTau * sr));
    D.filt(sub, D.biquad('lp', big ? 42 : 50, 1.65, sr));
    D.addScaled(out, sub, big ? 2.4 : 2.0, 0);

    // 3. Mid bark (350 Hz, Q 0.8) + crisp close crack (HP 2.5 kHz)
    const bark = D.white(len, rng);
    for (let i = 0; i < len; i++) bark[i] *= Math.exp(-i / (0.072 * sr));
    D.filt(bark, D.biquad('bp', big ? 290 : 370, 0.8, sr));
    D.addScaled(out, bark, 0.85, 0);

    if (near) {
      const crack = D.white(Math.floor(0.05 * sr), rng);
      for (let i = 0; i < crack.length; i++) crack[i] *= Math.exp(-i / (0.008 * sr));
      D.filt(crack, D.biquad('hp', 2400, 0.7, sr));
      D.addScaled(out, crack, 0.34, 0);
    }

    // 4. Rolling valley thunder: discrete hill echoes + bumpy modulated brown rumble
    const bodySnap = out.slice(0, Math.floor(0.32 * sr));
    D.filt(bodySnap, D.biquad('lp', 820, 0.6, sr));
    const taps = 9;
    for (let k = 0; k < taps; k++) {
      const tTap = 0.17 + k * 0.165 + rng() * 0.07;
      if (tTap >= dur - 0.35) break;
      const tapBuf = bodySnap.slice();
      D.filt(tapBuf, D.biquad('lp', Math.max(150, 780 * Math.pow(0.68, k * 0.55)), 0.6, sr));
      const gTap = 0.42 * Math.exp(-tTap / 0.75) * (0.75 + rng() * 0.4);
      D.addScaled(out, tapBuf, gTap, Math.floor(tTap * sr));
    }

    const roll = D.brown(len, rng);
    const bumps = D.smoothNoise(len, sr, 4.5 + rng() * 2.5, rng);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = (t < 0.04 ? t / 0.04 : 1) * Math.exp(-t / (big ? 0.95 : 0.78));
      roll[i] *= env * (0.65 + 0.45 * Math.abs(bumps[i]));
    }
    D.filt(roll, D.biquad('lp', big ? 210 : 250, 0.65, sr));
    D.addScaled(out, roll, 0.78, 0);

    // 5. Carriage recoil (near only: wooden trail clunk + ground scrape at +100..150 ms)
    if (near) {
      const rIdx = Math.floor((0.095 + rng() * 0.05) * sr);
      D.modes(out, rIdx, sr, [
        [178 + rng() * 20, 0.16, 0.032, rng() * PI2],
        [312 + rng() * 30, 0.12, 0.026, rng() * PI2],
        [520 + rng() * 45, 0.07, 0.020, rng() * PI2],
      ]);
      const scLen = Math.floor(0.24 * sr);
      const sc = D.pink(scLen, rng);
      for (let i = 0; i < scLen; i++) sc[i] *= Math.exp(-i / (0.11 * sr));
      D.filt(sc, D.biquad('bp', 560, 0.8, sr));
      D.addScaled(out, sc, 0.14, rIdx + Math.floor(0.015 * sr));
    }

    // 6. Saturate first 25 ms only so tail stays clean and airy
    D.tanhSat(out, 2.4, 0, Math.floor(0.025 * sr));
    if (!near) D.filt(out, D.biquad('lp', 2200, 0.65, sr));
    D.fadeOut(out, sr, 60);
    D.normalize(out, 0.89, sr);
    return { pcm: out };
  }

  // --- 2.4 Explosion (with surface-specific Poisson debris rain) & Congreve Rocket ---
  function explosion(sr, rng, surf) {
    const dur = 1.9;
    const len = Math.floor(dur * sr);
    const out = new Float32Array(len);
    D.friedlander(out, 0, sr, 1.0, 0.0075, 1.5);
    const sub = D.white(len, rng);
    for (let i = 0; i < len; i++) sub[i] *= Math.exp(-i / (0.28 * sr));
    D.filt(sub, D.biquad('lp', 40, 1.6, sr));
    D.addScaled(out, sub, 2.3, 0);
    const roar = D.brown(len, rng);
    for (let i = 0; i < len; i++) roar[i] *= Math.exp(-i / (0.55 * sr));
    D.filt(roar, D.biquad('lp', 340, 0.7, sr));
    D.addScaled(out, roar, 0.9, 0);

    // Debris rain: 55-95 Poisson grains over 1.2 s, colored by ground surface
    const nGrains = surf === 'snow' ? 40 : 75;
    for (let g = 0; g < nGrains; g++) {
      const t = 0.05 + (-Math.log(Math.max(1e-4, rng())) * 0.34);
      if (t > dur - 0.12) continue;
      const gLen = Math.floor((0.005 + rng() * 0.012) * sr);
      const gr = D.white(gLen, rng);
      for (let i = 0; i < gLen; i++) gr[i] *= Math.exp(-i / (gLen * 0.35));
      if (surf === 'road') D.filt(gr, D.biquad('hp', 1500 + rng() * 1400, 0.9, sr));
      else if (surf === 'mud') D.filt(gr, D.biquad('lp', 850 + rng() * 300, 1.2, sr));
      else if (surf === 'snow') D.filt(gr, D.biquad('lp', 550, 0.7, sr));
      else if (surf === 'sand') D.filt(gr, D.biquad('hp', 2800, 0.8, sr));
      else D.filt(gr, D.biquad('bp', 700 + rng() * 1100, 0.9, sr));
      const amp = (surf === 'snow' ? 0.10 : surf === 'sand' ? 0.12 : 0.22) * Math.exp(-t * 1.2) * (0.4 + rng() * 0.8);
      D.addScaled(out, gr, amp, Math.floor(t * sr));
    }
    D.tanhSat(out, 2.5, 0, Math.floor(0.03 * sr));
    D.fadeOut(out, sr, 50);
    D.normalize(out, 0.88, sr);
    return { pcm: out };
  }

  function rocketLaunch(sr, rng) {
    const dur = 0.65, len = Math.floor(dur * sr);
    const out = D.pink(len, rng);
    D.filtSweep(out, 'bp', (t) => 900 + 2100 * Math.min(1, t / 0.14) - 900 * Math.max(0, t - 0.14), 1.0, sr);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      out[i] *= (t < 0.035 ? t / 0.035 : Math.exp(-(t - 0.035) / 0.22));
    }
    const throat = D.brown(len, rng);
    for (let i = 0; i < len; i++) throat[i] *= Math.exp(-i / (0.28 * sr));
    D.filt(throat, D.biquad('lp', 340, 0.8, sr));
    D.addScaled(out, throat, 0.65, 0);
    D.fadeOut(out, sr, 30);
    D.normalize(out, 0.84, sr);
    return { pcm: out };
  }

  function rocketLoop(sr, rng) {
    const dur = 2.6, rawLen = Math.floor((dur + 0.12) * sr);
    const raw = D.white(rawLen, rng);
    // Sample-and-hold random jet centre 15-30 Hz over 700-2400 Hz
    let hold = 0, fc = 1200, am = 0.8;
    const out = new Float32Array(rawLen);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    let c = D.biquad('bp', fc, 1.2, sr);
    for (let i = 0; i < rawLen; i++) {
      if (hold-- <= 0) {
        hold = Math.floor(sr / (16 + rng() * 14));
        fc = 720 + rng() * 1650;
        am = 0.55 + rng() * 0.55;
        c = D.biquad('bp', fc, 1.2, sr);
      }
      const xi = raw[i];
      const y = c.b0 * xi + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
      x2 = x1; x1 = xi; y2 = y1; y1 = y;
      out[i] = y * am;
    }
    // Sputter crackle grains + combustion throat
    const throat = D.brown(rawLen, rng);
    D.filt(throat, D.biquad('lp', 360, 0.7, sr));
    D.addScaled(out, throat, 0.42, 0);
    for (let k = 0; k < 55; k++) {
      const idx = Math.floor(rng() * (rawLen - 300));
      const gLen = Math.floor((0.002 + rng() * 0.004) * sr);
      const gr = D.white(gLen, rng);
      D.filt(gr, D.biquad('bp', 2400 + rng() * 1800, 1.6, sr));
      D.addScaled(out, gr, 0.25, idx);
    }
    const looped = D.loopXfade(out, sr, 90, 0.80);
    return { pcm: looped, loop: true };
  }

  function roundshotLoop(sr, rng) {
    const dur = 1.6, rawLen = Math.floor((dur + 0.1) * sr);
    const out = D.pink(rawLen, rng);
    D.filt(out, D.biquad('bp', 205, 3.6, sr));
    for (let i = 0; i < rawLen; i++) {
      const t = i / sr;
      out[i] *= 0.65 + 0.35 * Math.sin(PI2 * 24 * t);
    }
    const looped = D.loopXfade(out, sr, 80, 0.72);
    return { pcm: looped, loop: true };
  }

  // --- 2.5 Napoleonic Rope-Tension Field Drum (circular membrane modes + coupled gut snares) ---
  function drumStroke(sr, rng, f0, vel, kind) {
    const dur = kind === 'grace' ? 0.24 : 0.42;
    const len = Math.floor(dur * sr);
    const head = new Float32Array(len);
    const ratios = [1, 1.594, 2.136, 2.296, 2.653, 2.918, 3.156, 3.501];
    const amps = [1.0, 0.75, 0.55, 0.50, 0.36, 0.30, 0.22, 0.18];
    const taus = [0.19, 0.145, 0.115, 0.105, 0.088, 0.076, 0.066, 0.056];
    const tScale = kind === 'grace' ? 0.62 : kind === 'tap' ? 0.86 : 1.0;
    const fBase = f0 * (0.95 + rng() * 0.10) * (kind === 'grace' ? 1.05 : 1.0);
    const list = ratios.map((r, i) => [fBase * r, amps[i] * vel, taus[i] * tScale, rng() * PI2]);
    D.modes(head, 0, sr, list, 0.052 * vel, 0.012);

    // Coupled gut snares: rectified head envelope (1 ms smoothing, 0.8 ms air delay) × white noise!
    const snare = new Float32Array(len);
    const delaySamp = Math.floor(0.0008 * sr);
    const aEnv = 1 - Math.exp(-1 / (0.0012 * sr));
    let env = 0;
    const snareTau = (kind === 'grace' ? 0.085 : 0.135) * sr;
    for (let i = 0; i < len; i++) {
      const h = i >= delaySamp ? Math.abs(head[i - delaySamp]) : 0;
      env += aEnv * (h - env);
      snare[i] = (rng() * 2 - 1) * env * Math.exp(-i / snareTau);
    }
    D.filt(snare, D.biquad('bp', 2150, 0.72, sr));
    D.filt(snare, D.biquad('lp', 4400, 0.7, sr));

    // Combine head + snares (+2 dB -> 1.26x) + wooden rope-drum shell + crisp stick attack
    const out = new Float32Array(len);
    D.addScaled(out, head, 0.95, 0);
    D.addScaled(out, snare, kind === 'rim' ? 0.85 : 1.35, 0);
    D.modes(out, 0, sr, [
      [410 + rng() * 24, (kind === 'rim' ? 0.55 : 0.20) * vel, 0.025, rng() * PI2],
      [690 + rng() * 40, (kind === 'rim' ? 0.42 : 0.14) * vel, 0.020, rng() * PI2],
    ]);
    const stLen = Math.floor(0.003 * sr);
    const st = D.white(stLen, rng);
    for (let i = 0; i < stLen; i++) st[i] *= Math.exp(-i / (0.00045 * sr));
    D.filt(st, D.biquad('hp', 1600, 0.7, sr));
    D.addScaled(out, st, (kind === 'rim' ? 0.65 : 0.34) * vel, 0);

    D.fadeOut(out, sr, 20);
    D.normalize(out, 0.86 * (0.45 + 0.55 * vel), sr);
    return { pcm: out };
  }

  // Ensemble drum stroke: 3 drummers with ±8 ms timing & ±4% pitch spread (1 runtime voice!)
  function drumEnsemble(sr, rng, f0, vel, kind) {
    const dur = kind === 'grace' ? 0.28 : 0.46;
    const out = new Float32Array(Math.floor(dur * sr));
    for (let d = 0; d < 3; d++) {
      const s = drumStroke(sr, rng, f0 * (0.96 + rng() * 0.08), vel * (0.85 + rng() * 0.25), kind).pcm;
      const off = d === 0 ? 0 : Math.floor((0.003 + rng() * 0.013) * sr);
      D.addScaled(out, s, 0.58, off);
    }
    D.fadeOut(out, sr, 20);
    D.normalize(out, 0.86 * (0.45 + 0.55 * vel), sr);
    return { pcm: out };
  }

  // Seamless 2 s buzz-roll loop (26-30 Hz strokes with velocity jitter)
  function drumRollLoop(sr, rng, f0) {
    const dur = 1.9, rawLen = Math.floor((dur + 0.15) * sr);
    const out = new Float32Array(rawLen);
    const tapA = drumStroke(sr, rng, f0, 0.48, 'grace').pcm;
    const tapB = drumStroke(sr, rng, f0 * 1.03, 0.55, 'grace').pcm;
    let t = 0, idx = 0;
    while (t < dur + 0.05) {
      const src = (idx++ & 1) ? tapA : tapB;
      D.addScaled(out, src, 0.55 + rng() * 0.25, Math.floor(t * sr));
      t += 1 / (26 + rng() * 4.5);
    }
    const looped = D.loopXfade(out, sr, 100, 0.80);
    return { pcm: looped, loop: true };
  }

  // --- 2.6 British Fife (original D-major / mixolydian 2-bar phrases, chiff + breath + odd harmonics) ---
  function fifePhrase(sr, rng, pattern) {
    // D5..D7 scale degrees (D5=587.33)
    const scale = [587.33, 659.25, 739.99, 783.99, 880.00, 987.77, 1046.50, 1174.66, 1318.51, 1479.98];
    const stepDur = 0.18;
    let total = 0.22;
    for (const [, beats] of pattern) total += beats * stepDur;
    const len = Math.floor(total * sr);
    const out = new Float32Array(len);
    let t0 = 0.02, ph = 0;
    for (const [deg, beats] of pattern) {
      const nd = beats * stepDur;
      if (deg >= 0) {
        const f = scale[deg % scale.length];
        const i0 = Math.floor(t0 * sr), n = Math.min(len - i0, Math.floor(nd * sr));
        // Onset breath chiff (30 ms HP 2 kHz)
        const cLen = Math.min(n, Math.floor(0.03 * sr));
        const chiff = D.white(cLen, rng);
        for (let k = 0; k < cLen; k++) chiff[k] *= Math.sin((k / cLen) * Math.PI);
        D.filt(chiff, D.biquad('hp', 2200, 0.7, sr));
        D.addScaled(out, chiff, 0.14, i0);
        // Breathiness around fundamental
        const br = D.white(n, rng);
        D.filt(br, D.biquad('bp', f, 16, sr));
        const drift = 1 + (rng() - 0.5) * 0.004;
        for (let k = 0; k < n; k++) {
          const t = k / sr;
          const scoop = Math.pow(2, (-25 / 1200) * Math.exp(-t / 0.028));
          const env = (t < 0.02 ? t / 0.02 : 1) * (t > nd - 0.025 ? Math.max(0, (nd - t) / 0.025) : 1);
          ph += PI2 * f * scoop * drift / sr;
          const tone = Math.sin(ph) + 0.20 * Math.sin(ph * 2) + 0.31 * Math.sin(ph * 3);
          out[i0 + k] += (tone * 0.72 + br[k] * 0.14) * env;
        }
      }
      t0 += nd;
    }
    D.filt(out, D.biquad('lp', 6500, 0.7, sr));
    D.fadeOut(out, sr, 25);
    D.normalize(out, 0.76, sr);
    return { pcm: out };
  }

  // --- 2.7 Additive Cavalry Trumpet / Bugle (brightness swells with envelope, harmonic lag, tonguing) ---
  function trumpetCall(sr, rng, notes) {
    let total = 0.25;
    for (const [, d, dl] of notes) total = Math.max(total, dl + d + 0.18);
    const len = Math.floor(total * sr);
    const out = new Float32Array(len);
    for (let ni = 0; ni < notes.length; ni++) {
      const [freq, dur, delay, vibrato] = notes[ni];
      const i0 = Math.floor(delay * sr), n = Math.min(len - i0, Math.floor((dur + 0.08) * sr));
      // Tonguing puff (6 ms BP 1.5 kHz)
      const tgLen = Math.min(n, Math.floor(0.009 * sr));
      const tg = D.white(tgLen, rng);
      for (let k = 0; k < tgLen; k++) tg[k] *= Math.exp(-k / (0.0025 * sr));
      D.filt(tg, D.biquad('bp', 1500, 1.1, sr));
      D.addScaled(out, tg, 0.24, i0);

      let ph = 0;
      const maxH = Math.min(12, Math.floor((sr * 0.42) / freq));
      for (let k = 0; k < n; k++) {
        const t = k / sr;
        const atk = Math.min(1, t / 0.032);
        const rel = t > dur ? Math.exp(-(t - dur) / 0.025) : 1;
        const env = atk * rel;
        const scoop = Math.pow(2, (-75 / 1200) * Math.exp(-t / 0.020));
        const vib = vibrato && t > 0.14 ? Math.pow(2, (10 / 1200) * Math.min(1, (t - 0.14) / 0.12) * Math.sin(PI2 * 5.2 * t)) : 1;
        ph += PI2 * freq * scoop * vib / sr;
        const kExp = 2.4 - 1.3 * env; // brightness opens dynamically with breath!
        let s = 0;
        for (let h = 1; h <= maxH; h++) {
          const hLag = h * 0.0006;
          if (t < hLag) continue;
          const hAtk = Math.min(1, (t - hLag) / 0.015);
          s += Math.pow(1 / h, kExp) * hAtk * Math.sin(ph * h);
        }
        out[i0 + k] += s * env;
      }
    }
    D.filt(out, D.biquad('lp', 5200, 0.85, sr));
    D.fadeOut(out, sr, 35);
    D.normalize(out, 0.82, sr);
    return { pcm: out };
  }

  // --- 2.8 Impacts (thud, graze, masonry, splinter, collapse, waterspout, mudspout, leaves, hay, treefall, splash, dirt) ---
  function impact(sr, rng, kind) {
    if (kind === 'thud' || kind === 'graze') {
      const dur = kind === 'graze' ? 0.36 : 0.28, len = Math.floor(dur * sr);
      const out = D.white(len, rng);
      for (let i = 0; i < len; i++) out[i] *= Math.exp(-i / (0.048 * sr));
      D.filt(out, D.biquad('lp', 180, 1.5, sr));
      if (kind === 'graze') {
        const dirt = D.pink(len, rng);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          dirt[i] *= (t < 0.02 ? t / 0.02 : Math.exp(-(t - 0.02) / 0.09));
        }
        D.filt(dirt, D.biquad('bp', 950, 0.8, sr));
        D.addScaled(out, dirt, 0.55, Math.floor(0.015 * sr));
      }
      D.fadeOut(out, sr, 20); D.normalize(out, 0.84, sr); return { pcm: out };
    }
    if (kind === 'masonry') {
      const len = Math.floor(0.45 * sr), out = new Float32Array(len);
      D.friedlander(out, 0, sr, 0.7, 0.0014, 2.2);
      D.modes(out, 0, sr, [[190 + rng() * 35, 0.35, 0.04, 0], [430 + rng() * 80, 0.22, 0.028, 1], [1150 + rng() * 250, 0.16, 0.018, 2]]);
      for (let k = 0; k < 18; k++) {
        const dt = 0.02 + rng() * 0.30, gLen = Math.floor((0.004 + rng() * 0.012) * sr);
        const gr = D.white(gLen, rng);
        for (let i = 0; i < gLen; i++) gr[i] *= Math.exp(-i / (gLen * 0.35));
        D.filt(gr, D.biquad('bp', 1100 + rng() * 2400, 1.3, sr));
        D.addScaled(out, gr, 0.26 * Math.exp(-dt * 4), Math.floor(dt * sr));
      }
      D.fadeOut(out, sr, 25); D.normalize(out, 0.84, sr); return { pcm: out };
    }
    if (kind === 'splinter') {
      const len = Math.floor(0.28 * sr), out = new Float32Array(len);
      D.friedlander(out, 0, sr, 0.85, 0.0007, 2.4);
      D.modes(out, 0, sr, [
        [290 + rng() * 50, 0.38, 0.032, rng() * PI2],
        [620 + rng() * 110, 0.32, 0.024, rng() * PI2],
        [1340 + rng() * 260, 0.24, 0.014, rng() * PI2],
      ]);
      const snap = D.white(Math.floor(0.05 * sr), rng);
      for (let i = 0; i < snap.length; i++) snap[i] *= Math.exp(-i / (0.012 * sr));
      D.filt(snap, D.biquad('bp', 1750, 1.1, sr));
      D.addScaled(out, snap, 0.55, Math.floor(0.008 * sr));
      D.fadeOut(out, sr, 20); D.normalize(out, 0.84, sr); return { pcm: out };
    }
    if (kind === 'collapse' || kind === 'treefall') {
      const isTree = kind === 'treefall';
      const dur = isTree ? 1.35 : 1.55, len = Math.floor(dur * sr);
      const out = new Float32Array(len);
      if (isTree) {
        // Wood creak & crack before heavy foliage/trunk crash
        D.modes(out, 0, sr, [[240, 0.3, 0.14, 0], [520, 0.25, 0.09, 1], [1180, 0.22, 0.04, 2]]);
        const cr = D.white(Math.floor(0.24 * sr), rng);
        for (let i = 0; i < cr.length; i++) cr[i] *= Math.sin((i / cr.length) * Math.PI);
        D.filt(cr, D.biquad('bp', 1400, 1.4, sr));
        D.addScaled(out, cr, 0.45, Math.floor(0.05 * sr));
      }
      const crashAt = isTree ? Math.floor(0.32 * sr) : 0;
      const rLen = len - crashAt;
      const rumble = D.brown(rLen, rng);
      for (let i = 0; i < rLen; i++) rumble[i] *= Math.exp(-i / (0.42 * sr));
      D.filt(rumble, D.biquad('lp', isTree ? 220 : 280, 0.8, sr));
      D.addScaled(out, rumble, 1.0, crashAt);
      for (let k = 0; k < 42; k++) {
        const dt = (isTree ? 0.34 : 0.02) + rng() * 0.85;
        if (dt > dur - 0.1) continue;
        const gLen = Math.floor((0.008 + rng() * 0.022) * sr);
        const gr = D.pink(gLen, rng);
        for (let i = 0; i < gLen; i++) gr[i] *= Math.exp(-i / (gLen * 0.4));
        D.filt(gr, D.biquad('bp', isTree ? (800 + rng() * 2400) : (600 + rng() * 1800), 1.0, sr));
        D.addScaled(out, gr, 0.32 * Math.exp(-(dt - (isTree ? 0.32 : 0)) * 2.2), Math.floor(dt * sr));
      }
      D.fadeOut(out, sr, 50); D.normalize(out, 0.87, sr); return { pcm: out };
    }
    if (kind === 'waterspout' || kind === 'splash') {
      const big = kind === 'waterspout';
      const dur = big ? 0.72 : 0.30, len = Math.floor(dur * sr);
      const out = new Float32Array(len);
      // Plunge low thump
      const pl = D.white(Math.floor(0.14 * sr), rng);
      for (let i = 0; i < pl.length; i++) pl[i] *= Math.exp(-i / (0.035 * sr));
      D.filt(pl, D.biquad('bp', big ? 130 : 220, 1.4, sr));
      D.addScaled(out, pl, 0.75, 0);
      // Rising-then-falling foamy spray + van-den-Doel bubbles
      const spray = D.pink(len, rng);
      D.filtSweep(spray, 'bp', (t) => (big ? 550 + 1700 * Math.sin(Math.min(1, t / 0.25) * Math.PI * 0.7) : 900 + 1200 * (1 - t / dur)), 0.9, sr);
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        spray[i] *= (t < 0.025 ? t / 0.025 : Math.exp(-(t - 0.025) / (big ? 0.22 : 0.09)));
      }
      D.addScaled(out, spray, 0.85, 0);
      const nBub = big ? 28 : 10;
      for (let b = 0; b < nBub; b++) {
        const dt = 0.02 + rng() * (dur - 0.08);
        const f0 = 420 + rng() * 1900, tau = 0.008 + rng() * 0.018;
        const nB = Math.min(len - Math.floor(dt * sr), Math.floor(tau * sr * 5));
        let ph = 0;
        for (let k = 0; k < nB; k++) {
          const t = k / sr;
          ph += PI2 * f0 * (1 + 0.35 * (t / (tau * 4))) / sr;
          out[Math.floor(dt * sr) + k] += 0.14 * Math.exp(-t / tau) * Math.sin(ph);
        }
      }
      D.fadeOut(out, sr, 25); D.normalize(out, 0.82, sr); return { pcm: out };
    }
    if (kind === 'mudspout') {
      const len = Math.floor(0.42 * sr), out = D.white(len, rng);
      for (let i = 0; i < len; i++) out[i] *= Math.exp(-i / (0.075 * sr));
      D.filt(out, D.biquad('lp', 240, 1.2, sr));
      const splat = D.pink(len, rng);
      D.filtSweep(splat, 'bp', (t) => 380 + 520 * Math.sin(Math.min(1, t / 0.15) * Math.PI), 1.4, sr);
      for (let i = 0; i < len; i++) splat[i] *= Math.exp(-i / (0.095 * sr));
      D.addScaled(out, splat, 0.72, Math.floor(0.018 * sr));
      D.fadeOut(out, sr, 25); D.normalize(out, 0.84, sr); return { pcm: out };
    }
    if (kind === 'leaves' || kind === 'hay') {
      const len = Math.floor(0.32 * sr), out = D.pink(len, rng);
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        out[i] *= (t < 0.015 ? t / 0.015 : Math.exp(-(t - 0.015) / 0.085));
      }
      D.filt(out, D.biquad('bp', kind === 'leaves' ? 2800 : 1850, 0.8, sr));
      if (kind === 'hay') {
        const th = D.white(Math.floor(0.1 * sr), rng);
        for (let i = 0; i < th.length; i++) th[i] *= Math.exp(-i / (0.025 * sr));
        D.filt(th, D.biquad('lp', 220, 0.9, sr));
        D.addScaled(out, th, 0.7, 0);
      }
      D.fadeOut(out, sr, 20); D.normalize(out, 0.76, sr); return { pcm: out };
    }
    // dirt / fireStart / limber / musketDrop
    if (kind === 'fire_start') {
      const len = Math.floor(0.65 * sr), out = D.brown(len, rng);
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        out[i] *= (t < 0.08 ? t / 0.08 : Math.exp(-(t - 0.08) / 0.24));
      }
      D.filt(out, D.biquad('lp', 420, 0.7, sr));
      for (let k = 0; k < 14; k++) {
        const dt = 0.04 + rng() * 0.45, gLen = Math.floor(0.004 * sr);
        const gr = D.white(gLen, rng);
        D.filt(gr, D.biquad('bp', 1800 + rng() * 3500, 1.8, sr));
        D.addScaled(out, gr, 0.28, Math.floor(dt * sr));
      }
      D.fadeOut(out, sr, 30); D.normalize(out, 0.80, sr); return { pcm: out };
    }
    if (kind === 'limber' || kind === 'musket_drop') {
      const len = Math.floor(0.45 * sr), out = new Float32Array(len);
      // Chain clatter / dropped weapon wood & steel grains
      const nCl = kind === 'limber' ? 8 : 4;
      for (let k = 0; k < nCl; k++) {
        const i0 = Math.floor((k * 0.038 + rng() * 0.03) * sr);
        const f1 = (kind === 'limber' ? 1400 : 950) + rng() * 1400;
        D.modes(out, i0, sr, [[f1, 0.25, 0.025, 0], [f1 * 2.4, 0.16, 0.016, 1]]);
      }
      D.modes(out, Math.floor(0.06 * sr), sr, [[185, 0.42, 0.045, 0], [380, 0.24, 0.028, 1]]);
      D.fadeOut(out, sr, 25); D.normalize(out, 0.80, sr); return { pcm: out };
    }
    // dirt puff
    const len = Math.floor(0.16 * sr), out = D.pink(len, rng);
    for (let i = 0; i < len; i++) out[i] *= Math.exp(-i / (0.04 * sr));
    D.filt(out, D.biquad('bp', 680, 0.8, sr));
    D.fadeOut(out, sr, 15); D.normalize(out, 0.72, sr); return { pcm: out };
  }

  // --- 2.10 Melee Clash (free-free steel beam ratios, hand-damped), Wood Parry, Body Blow, Grunt ---
  function meleeGrain(sr, rng, kind) {
    if (kind === 'steel') {
      const len = Math.floor(0.26 * sr), out = new Float32Array(len);
      const f1 = 760 + rng() * 580;
      D.modes(out, 0, sr, [
        [f1, 0.55, 0.075 + rng() * 0.035, rng() * PI2],
        [f1 * 2.756, 0.42, 0.048 + rng() * 0.025, rng() * PI2],
        [f1 * 5.404, 0.22, 0.028 + rng() * 0.014, rng() * PI2],
        [f1 * 8.933, 0.10, 0.016, rng() * PI2],
      ]);
      const click = D.white(Math.floor(0.003 * sr), rng);
      for (let i = 0; i < click.length; i++) click[i] *= Math.exp(-i / (0.0008 * sr));
      D.addScaled(out, click, 0.65, 0);
      D.filt(out, D.biquad('lp', 7500, 0.7, sr));
      D.fadeOut(out, sr, 18); D.normalize(out, 0.82, sr); return { pcm: out };
    }
    if (kind === 'wood') {
      const len = Math.floor(0.16 * sr), out = new Float32Array(len);
      D.modes(out, 0, sr, [
        [310 + rng() * 90, 0.65, 0.026, rng() * PI2],
        [620 + rng() * 140, 0.45, 0.020, rng() * PI2],
        [1180 + rng() * 200, 0.20, 0.012, rng() * PI2],
      ]);
      D.fadeOut(out, sr, 15); D.normalize(out, 0.82, sr); return { pcm: out };
    }
    // body thud
    const len = Math.floor(0.18 * sr), out = D.white(len, rng);
    for (let i = 0; i < len; i++) out[i] *= Math.exp(-i / (0.032 * sr));
    D.filt(out, D.biquad('lp', 280, 1.1, sr));
    D.fadeOut(out, sr, 15); D.normalize(out, 0.80, sr); return { pcm: out };
  }

  // --- Formant Crowd Voices (offline only, 18-26 stacked voices, never solo/uncanny) ---
  function formantVoice(sr, rng, dur, f0Start, f0End, formantsA, formantsB, asp = 0.08) {
    const len = Math.floor(dur * sr);
    const src = new Float32Array(len);
    const jit = D.smoothNoise(len, sr, 24, rng);
    const shim = D.smoothNoise(len, sr, 18, rng);
    let ph = rng() * PI2;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const f0 = (f0Start + (f0End - f0Start) * u) * (1 + 0.014 * jit[i]);
      ph += PI2 * f0 / sr;
      // Band-limited glottal-like saw (sum of harmonics 1..14 with 1/n^1.7 roll-off)
      let g = 0;
      for (let h = 1; h <= 14; h++) {
        if (f0 * h > 3600) break;
        g += Math.sin(ph * h) / Math.pow(h, 1.65);
      }
      const env = (u < 0.08 ? u / 0.08 : 1) * (u > 0.72 ? Math.max(0, (1 - u) / 0.28) : 1);
      src[i] = (g + (rng() * 2 - 1) * asp) * env * (1 + 0.10 * shim[i]);
    }
    // 3 parallel sweeping formant BPs scaled by vocal-tract length ±8%
    const vtl = 0.92 + rng() * 0.16;
    const out = new Float32Array(len);
    const qs = [6.5, 8.0, 9.5], gs = [1.0, 0.65, 0.35];
    for (let k = 0; k < 3; k++) {
      const fa = formantsA[k] * vtl, fb = formantsB[k] * vtl;
      const b = src.slice();
      D.filtSweep(b, 'bp', (t) => fa + (fb - fa) * Math.min(1, t / dur), qs[k], sr, 64);
      D.addScaled(out, b, gs[k], 0);
    }
    return out;
  }

  function crowd(sr, rng, kind) {
    // Vowels: /a/ [820,1150,2450], /o/ [620,880,2400], /u/ [350,870,2240], /e/ [560,1850,2480]
    const V = { a: [820, 1180, 2460], o: [620, 900, 2400], u: [350, 880, 2240], e: [560, 1840, 2480] };
    if (kind === 'din') {
      const dur = 5.5, rawLen = Math.floor((dur + 0.3) * sr);
      const out = new Float32Array(rawLen);
      const keys = ['a', 'o', 'u', 'e'];
      for (let v = 0; v < 42; v++) {
        const vDur = 0.28 + rng() * 0.65;
        const f0 = 140 + rng() * 120;
        const kA = V[keys[Math.floor(rng() * 4)]], kB = V[keys[Math.floor(rng() * 4)]];
        const voice = formantVoice(sr, rng, vDur, f0, f0 * (0.85 + rng() * 0.25), kA, kB, 0.12);
        const off = Math.floor(rng() * (rawLen - voice.length - 1));
        D.addScaled(out, voice, 0.35 + rng() * 0.45, off);
      }
      D.filt(out, D.biquad('lp', 2400, 0.7, sr));
      const looped = D.loopXfade(out, sr, 180, 0.78);
      return { pcm: looped, loop: true };
    }
    if (kind === 'officer') {
      // Short multi-layered command bark (5 voices tight so it never sounds robotic)
      const len = Math.floor(0.42 * sr), out = new Float32Array(len);
      for (let v = 0; v < 5; v++) {
        const f0 = 170 + rng() * 65;
        const voice = formantVoice(sr, rng, 0.28 + rng() * 0.08, f0 * 1.1, f0 * 0.82, V.a, V.o, 0.14);
        D.addScaled(out, voice, 0.45, Math.floor(rng() * 0.04 * sr));
      }
      D.filt(out, D.biquad('lp', 2800, 0.7, sr));
      D.fadeOut(out, sr, 30); D.normalize(out, 0.78, sr); return { pcm: out };
    }
    const dur = kind === 'panic' ? 1.85 : 1.55;
    const len = Math.floor(dur * sr), out = new Float32Array(len);
    const nVoices = 20;
    for (let v = 0; v < nVoices; v++) {
      const f0 = (kind === 'panic' ? 200 : 175) + rng() * 100;
      const vDur = kind === 'panic' ? (0.35 + rng() * 0.55) : (0.75 + rng() * 0.55);
      const off = Math.floor((kind === 'panic' ? rng() * 0.95 : rng() * 0.26) * sr);
      const fEnd = kind === 'hurrah' ? f0 * 0.88 : kind === 'panic' ? f0 * 1.18 : f0 * 0.95;
      const vA = kind === 'hurrah' ? V.u : kind === 'cheer' ? V.a : V.e;
      const vB = kind === 'hurrah' ? V.a : kind === 'cheer' ? V.o : V.a;
      const voice = formantVoice(sr, rng, vDur, f0, fEnd, vA, vB, 0.10);
      D.addScaled(out, voice, 0.4 + rng() * 0.4, off);
    }
    D.filt(out, D.biquad('lp', 3100, 0.7, sr));
    D.fadeOut(out, sr, 60); D.normalize(out, 0.82, sr); return { pcm: out };
  }

  // --- 2.9 Infantry Tramp (footfall-locked by surface & size) + Footfall Loop for 3-4x ---
  function tramp(sr, rng, surf, large) {
    const dur = 0.26, len = Math.floor(dur * sr);
    const out = new Float32Array(len);
    const men = large ? 22 : 10;
    const spread = large ? 0.042 : 0.026;
    for (let m = 0; m < men; m++) {
      const i0 = Math.floor(D.cl(0.015 + gauss(rng) * spread * 0.5, 0, 0.09) * sr);
      // Boot thud (LP 240)
      const thLen = Math.floor(0.04 * sr);
      const th = D.white(thLen, rng);
      for (let i = 0; i < thLen; i++) th[i] *= Math.exp(-i / (0.015 * sr));
      D.filt(th, D.biquad('lp', surf === 'road' ? 340 : 220, 0.9, sr));
      D.addScaled(out, th, 0.42, i0);

      // Surface texture
      if (surf === 'grass' || surf === 'tall' || surf === 'sand') {
        const sLen = Math.floor((surf === 'tall' ? 0.095 : 0.065) * sr);
        const sw = D.white(sLen, rng);
        for (let i = 0; i < sLen; i++) sw[i] *= Math.sin((i / sLen) * Math.PI);
        D.filt(sw, D.biquad('bp', surf === 'sand' ? 1800 : 3200, 0.7, sr));
        D.addScaled(out, sw, surf === 'tall' ? 0.34 : 0.20, i0);
      } else if (surf === 'road' || surf === 'snow' || surf === 'wood') {
        const cLen = Math.floor(0.036 * sr);
        const cr = D.white(cLen, rng);
        for (let i = 0; i < cLen; i++) cr[i] *= (rng() < 0.25 ? 1 : 0.25) * Math.exp(-i / (0.014 * sr));
        D.filt(cr, D.biquad('bp', surf === 'snow' ? 2400 : surf === 'wood' ? 1600 : 2800, 0.9, sr));
        D.addScaled(out, cr, 0.28, i0);
      } else if (surf === 'mud' || surf === 'water') {
        const sqLen = Math.floor(0.08 * sr);
        const sq = D.pink(sqLen, rng);
        D.filtSweep(sq, 'bp', (t) => (surf === 'water' ? 950 + 900 * t / 0.08 : 340 + 480 * Math.sin(t / 0.08 * Math.PI)), 1.3, sr);
        for (let i = 0; i < sqLen; i++) sq[i] *= Math.exp(-i / (0.035 * sr));
        D.addScaled(out, sq, 0.36, i0 + Math.floor(0.015 * sr));
      }

      // Occasional kit rattle (cartridge box knock / bayonet scabbard tink)
      if (rng() < 0.28) {
        D.modes(out, i0 + Math.floor(rng() * 0.02 * sr), sr, [
          [420 + rng() * 240, 0.06, 0.014, 0],
          [2600 + rng() * 2200, 0.03, 0.018, 1],
        ]);
      }
    }
    D.fadeOut(out, sr, 20);
    D.normalize(out, 0.80, sr);
    return { pcm: out };
  }

  function trampLoop(sr, rng, singleBuf) {
    const dur = 1.6, rawLen = Math.floor((dur + 0.2) * sr);
    const out = new Float32Array(rawLen);
    const step = 0.50;
    for (let t = 0; t < dur + 0.1; t += step) {
      D.addScaled(out, singleBuf, 0.8 + rng() * 0.25, Math.floor(t * sr));
    }
    const looped = D.loopXfade(out, sr, 100, 0.78);
    return { pcm: looped, loop: true };
  }

  // --- 2.8 Cavalry Hooves (3 mixable surface layers per gait) + Charge Rumble + Tack + Gun Wheels ---
  function hoofLayer(sr, rng, gait, layer) {
    // Stride durations: walk 1.1s (4 even), trot 0.72s (2 diag), canter 0.60s (3+susp), gallop 0.45s (4+susp)
    const patterns = {
      walk: { stride: 1.08, beats: [0, 0.25, 0.50, 0.75] },
      trot: { stride: 0.72, beats: [0, 0.50] },
      canter: { stride: 0.60, beats: [0, 0.22, 0.44] },
      gallop: { stride: 0.45, beats: [0, 0.17, 0.34, 0.52] },
    };
    const p = patterns[gait] || patterns.trot;
    const dur = p.stride * 3, rawLen = Math.floor((dur + 0.16) * sr);
    const out = new Float32Array(rawLen);
    const horses = gait === 'gallop' ? 9 : 6;
    for (let h = 0; h < horses; h++) {
      const hOff = rng() * p.stride;
      const hAmp = 0.6 + rng() * 0.5;
      for (let cyc = 0; cyc < 4; cyc++) {
        for (const b of p.beats) {
          const t = hOff + (cyc + b) * p.stride + (rng() - 0.5) * 0.025;
          if (t < 0 || t > dur + 0.06) continue;
          const i0 = Math.floor(t * sr);
          if (layer === 'thud') {
            const n = Math.floor(0.055 * sr);
            const x = D.white(n, rng);
            for (let i = 0; i < n; i++) x[i] *= Math.exp(-i / (0.018 * sr));
            D.filt(x, D.biquad('lp', 240 + rng() * 80, 1.35, sr));
            D.addScaled(out, x, hAmp, i0);
          } else if (layer === 'clack') {
            D.modes(out, i0, sr, [
              [2250 + rng() * 420, 0.32 * hAmp, 0.006, rng() * PI2],
              [3650 + rng() * 520, 0.24 * hAmp, 0.005, rng() * PI2],
              [5100 + rng() * 650, 0.14 * hAmp, 0.004, rng() * PI2],
            ]);
          } else { // slosh
            const n = Math.floor(0.085 * sr);
            const x = D.pink(n, rng);
            D.filtSweep(x, 'bp', (tt) => 340 + 480 * Math.sin(Math.min(1, tt / 0.085) * Math.PI), 1.3, sr);
            for (let i = 0; i < n; i++) x[i] *= Math.exp(-i / (0.04 * sr));
            D.addScaled(out, x, 0.65 * hAmp, i0 + Math.floor(0.02 * sr));
          }
        }
      }
    }
    const looped = D.loopXfade(out, sr, 100, 0.80);
    return { pcm: looped, loop: true };
  }

  function cavRumbleLoop(sr, rng) {
    const dur = 2.4, rawLen = Math.floor((dur + 0.15) * sr);
    const out = D.brown(rawLen, rng);
    const mod = D.smoothNoise(rawLen, sr, 5.5, rng);
    for (let i = 0; i < rawLen; i++) out[i] *= 0.65 + 0.35 * Math.abs(mod[i]);
    D.filt(out, D.biquad('lp', 76, 1.1, sr));
    const looped = D.loopXfade(out, sr, 110, 0.82);
    return { pcm: looped, loop: true };
  }

  function tackGrain(sr, rng, kind) {
    if (kind === 'snort') {
      const len = Math.floor(0.30 * sr), out = D.pink(len, rng);
      for (let i = 0; i < len; i++) {
        const u = i / len;
        out[i] *= Math.sin(u * Math.PI) * (0.7 + 0.3 * Math.sin(PI2 * 22 * i / sr));
      }
      D.filt(out, D.biquad('bp', 680 + rng() * 220, 1.3, sr));
      D.fadeOut(out, sr, 20); D.normalize(out, 0.74, sr); return { pcm: out };
    }
    // jingle or cuirass armour rattle
    const cuir = kind === 'cuirass';
    const len = Math.floor(0.22 * sr), out = new Float32Array(len);
    const n = cuir ? 5 : 3;
    for (let k = 0; k < n; k++) {
      const i0 = Math.floor(rng() * 0.10 * sr);
      const f = cuir ? (1850 + rng() * 1900) : (3200 + rng() * 3400);
      D.modes(out, i0, sr, [[f, 0.4, 0.025 + rng() * 0.025, 0], [f * 1.62, 0.24, 0.018, 1]]);
    }
    D.fadeOut(out, sr, 20); D.normalize(out, 0.74, sr); return { pcm: out };
  }

  function wheelLoop(sr, rng, kind) {
    const dur = 2.0, rawLen = Math.floor((dur + 0.14) * sr);
    let out;
    if (kind === 'rumble') {
      out = D.brown(rawLen, rng);
      for (let i = 0; i < rawLen; i++) out[i] *= 0.7 + 0.3 * Math.sin(PI2 * 2.6 * i / sr);
      D.filt(out, D.biquad('lp', 180, 0.9, sr));
    } else if (kind === 'grind') {
      out = D.pink(rawLen, rng);
      for (let i = 0; i < rawLen; i++) out[i] *= (rng() < 0.12 ? 1.4 : 0.45);
      D.filt(out, D.biquad('bp', 1450, 0.9, sr));
    } else { // wood/iron axle squeal
      out = D.pink(rawLen, rng);
      D.filtSweep(out, 'bp', (t) => 1050 + 260 * Math.sin(PI2 * 0.65 * t), 11, sr, 64);
      for (let i = 0; i < rawLen; i++) out[i] *= Math.max(0, Math.sin(PI2 * 0.5 * i / sr));
    }
    const looped = D.loopXfade(out, sr, 95, 0.78);
    return { pcm: looped, loop: true };
  }

  // --- 2.11 Fire, Water (van den Doel bubbles), Wind, Rain, Calm Birds/Crickets & Distant Din ---
  function fireLoop(sr, rng, stage, smoulder = false) {
    const dur = 4.2, rawLen = Math.floor((dur + 0.2) * sr);
    const out = new Float32Array(rawLen);
    if (!smoulder) {
      const roar = D.brown(rawLen, rng);
      const gust = D.smoothNoise(rawLen, sr, 0.65, rng);
      for (let i = 0; i < rawLen; i++) roar[i] *= 0.65 + 0.35 * Math.abs(gust[i]);
      D.filt(roar, D.biquad('lp', 300 + stage * 95, 0.7, sr));
      D.addScaled(out, roar, 0.85, 0);
    }
    // Pareto-distributed crackle pops (heavy tail = authentic sharp wood snaps!)
    const rate = smoulder ? 10 : (14 + stage * 12);
    const totalClicks = Math.floor(rate * dur);
    for (let k = 0; k < totalClicks; k++) {
      const idx = Math.floor(rng() * (rawLen - 256));
      const amp = Math.min(1.6, 0.12 / Math.pow(Math.max(0.02, rng()), 0.55));
      const gLen = Math.floor((0.002 + rng() * 0.005) * sr);
      const gr = D.white(gLen, rng);
      for (let i = 0; i < gLen; i++) gr[i] *= Math.exp(-i / (gLen * 0.3));
      D.filt(gr, D.biquad('bp', 1700 + rng() * 4800, 1.9, sr));
      D.addScaled(out, gr, amp * 0.32, idx);
    }
    const looped = D.loopXfade(out, sr, 140, 0.80);
    return { pcm: looped, loop: true };
  }

  function waterLoop(sr, rng, swollen = false) {
    const dur = 4.8, rawLen = Math.floor((dur + 0.2) * sr);
    const out = D.pink(rawLen, rng);
    D.filt(out, D.biquad('bp', swollen ? 320 : 420, 0.7, sr));
    const flowMod = D.smoothNoise(rawLen, sr, 0.8, rng);
    for (let i = 0; i < rawLen; i++) out[i] *= 0.55 * (0.75 + 0.25 * flowMod[i]);

    // van den Doel bubble model: 60-140 bubbles/s chirping upward ~30%
    const nBub = Math.floor((swollen ? 130 : 75) * dur);
    for (let b = 0; b < nBub; b++) {
      const i0 = Math.floor(rng() * (rawLen - 1600));
      const f0 = Math.exp(Math.log(swollen ? 340 : 480) + rng() * Math.log(5.5));
      const tau = 0.008 + rng() * 0.020;
      const n = Math.min(rawLen - i0, Math.floor(tau * sr * 4.5));
      let ph = 0;
      const amp = 0.07 + rng() * 0.10;
      for (let k = 0; k < n; k++) {
        const t = k / sr;
        ph += PI2 * f0 * (1 + 0.30 * (t / (tau * 4))) / sr;
        out[i0 + k] += amp * Math.exp(-t / tau) * Math.sin(ph);
      }
    }
    const looped = D.loopXfade(out, sr, 160, 0.76);
    return { pcm: looped, loop: true };
  }

  function windLoop(sr, rng, whistle = false) {
    const dur = 4.5, rawLen = Math.floor((dur + 0.2) * sr);
    const out = D.pink(rawLen, rng);
    if (whistle) {
      D.filtSweep(out, 'bp', (t) => 780 + 360 * Math.sin(PI2 * 0.22 * t) + 140 * Math.sin(PI2 * 0.61 * t), 7.5, sr, 64);
    } else {
      D.filt(out, D.biquad('bp', 240, 0.65, sr));
    }
    const looped = D.loopXfade(out, sr, 180, 0.74);
    return { pcm: looped, loop: true };
  }

  function rainLoop(sr, rng) {
    const dur = 3.8, rawLen = Math.floor((dur + 0.18) * sr);
    const out = D.pink(rawLen, rng);
    D.filt(out, D.biquad('hp', 950, 0.6, sr));
    D.filt(out, D.biquad('lp', 6800, 0.6, sr));
    for (let d = 0; d < 180; d++) {
      const i0 = Math.floor(rng() * (rawLen - 120));
      const f = 1400 + rng() * 3200;
      D.modes(out, i0, sr, [[f, 0.14, 0.005, 0]]);
    }
    const looped = D.loopXfade(out, sr, 140, 0.76);
    return { pcm: looped, loop: true };
  }

  // Distant battle din loops (musketry crackling rain + distant rolling cannonade)
  function dinMusketLoop(sr, rng, farPool) {
    const dur = 4.6, rawLen = Math.floor((dur + 0.25) * sr);
    const L = new Float32Array(rawLen), R = new Float32Array(rawLen);
    for (let k = 0; k < 210; k++) {
      const src = farPool[Math.floor(rng() * farPool.length)].pcm;
      const idx = Math.floor(rng() * (rawLen - src.length));
      const pan = rng() * 2 - 1;
      const gL = Math.cos((pan + 1) * Math.PI * 0.25), gR = Math.sin((pan + 1) * Math.PI * 0.25);
      const a = 0.08 + rng() * 0.16;
      D.addScaled(L, src, gL * a, idx);
      D.addScaled(R, src, gR * a, idx);
    }
    D.filt(L, D.biquad('lp', 1800, 0.65, sr));
    D.filt(R, D.biquad('lp', 1800, 0.65, sr));
    const lL = D.loopXfade(L, sr, 180, 0.78), lR = D.loopXfade(R, sr, 180, 0.78);
    return { pcm: [lL, lR], stereo: true, loop: true };
  }

  function dinCannonLoop(sr, rng, farCanonPool) {
    const dur = 6.2, rawLen = Math.floor((dur + 0.3) * sr);
    const L = new Float32Array(rawLen), R = new Float32Array(rawLen);
    for (let k = 0; k < 8; k++) {
      const src = farCanonPool[Math.floor(rng() * farCanonPool.length)].pcm;
      const idx = Math.floor((k * 0.72 + rng() * 0.5) * sr) % (rawLen - Math.floor(0.5 * sr));
      const pan = rng() * 2 - 1;
      const gL = Math.cos((pan + 1) * Math.PI * 0.25), gR = Math.sin((pan + 1) * Math.PI * 0.25);
      const a = 0.35 + rng() * 0.35;
      D.addScaled(L, src, gL * a, idx);
      D.addScaled(R, src, gR * a, idx);
    }
    D.filt(L, D.biquad('lp', 650, 0.65, sr));
    D.filt(R, D.biquad('lp', 650, 0.65, sr));
    const lL = D.loopXfade(L, sr, 240, 0.80), lR = D.loopXfade(R, sr, 240, 0.80);
    return { pcm: [lL, lR], stereo: true, loop: true };
  }

  function calmNature(sr, rng, kind) {
    if (kind === 'cricket') {
      const len = Math.floor(0.32 * sr), out = new Float32Array(len);
      for (let p = 0; p < 3; p++) {
        const i0 = Math.floor(p * 0.042 * sr), n = Math.floor(0.022 * sr);
        for (let k = 0; k < n; k++) {
          const u = k / n;
          out[i0 + k] += Math.sin(u * Math.PI) * Math.sin(PI2 * 4550 * (k / sr));
        }
      }
      D.normalize(out, 0.68, sr); return { pcm: out };
    }
    // lark trill (FM chirp 3.2-5.4 kHz)
    const len = Math.floor(0.58 * sr), out = new Float32Array(len);
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr, u = t / 0.58;
      const env = Math.sin(u * Math.PI) * (0.5 + 0.5 * Math.sin(PI2 * 14 * t));
      const f = 3600 + 950 * Math.sin(PI2 * 9.5 * t) + 450 * u;
      ph += PI2 * f / sr;
      out[i] = Math.sin(ph) * env;
    }
    D.normalize(out, 0.68, sr); return { pcm: out };
  }

  function uiClick(sr, rng) {
    const len = Math.floor(0.042 * sr), out = new Float32Array(len);
    D.modes(out, 0, sr, [
      [1120, 0.72, 0.006, rng() * PI2],
      [2340, 0.44, 0.005, rng() * PI2],
      [420, 0.30, 0.008, rng() * PI2],
    ]);
    D.fadeOut(out, sr, 6); D.normalize(out, 0.78, sr); return { pcm: out };
  }

  // Three-band stereo impulse responses (bright early reflections vs dark rolling valley tail)
  function buildIR(sr, rng, dur, isValley) {
    const len = Math.floor(dur * sr);
    const L = new Float32Array(len), R = new Float32Array(len);
    const pre = isValley ? Math.floor(0.078 * sr) : 0;
    for (let ch = 0; ch < 2; ch++) {
      const out = ch === 0 ? L : R;
      const raw = D.white(len, rng);
      const lo = raw.slice(), mid = raw.slice(), hi = raw.slice();
      D.filt(lo, D.biquad('lp', 420, 0.65, sr));
      D.filt(mid, D.biquad('bp', 1400, 0.6, sr));
      D.filt(hi, D.biquad('hp', 3000, 0.65, sr));
      const tLo = isValley ? 1.05 : 0.14;
      const tMid = isValley ? 0.66 : 0.10;
      const tHi = isValley ? 0.28 : 0.06;
      for (let i = pre; i < len; i++) {
        const t = (i - pre) / sr;
        const atk = t < 0.014 ? t / 0.014 : 1;
        out[i] = atk * (
          lo[i] * Math.exp(-t / tLo) * (isValley ? 0.62 : 0.35) +
          mid[i] * Math.exp(-t / tMid) * (isValley ? 0.42 : 0.55) +
          hi[i] * Math.exp(-t / tHi) * (isValley ? 0.22 : 0.45)
        );
      }
      if (!isValley) {
        // Ground & nearby terrain early reflection taps
        const taps = ch === 0 ? [[0.006, 0.45], [0.024, 0.28], [0.052, 0.18]] : [[0.009, 0.42], [0.031, 0.25], [0.064, 0.16]];
        for (const [dt, amp] of taps) {
          const idx = Math.floor(dt * sr);
          for (let k = 0; k < 48 && idx + k < len; k++) out[idx + k] += (rng() * 2 - 1) * amp * Math.exp(-k / 16);
        }
      }
      D.fadeOut(out, sr, 40);
    }
    D.normalizeStereo(L, R, isValley ? 0.34 : 0.42, sr);
    return [L, R];
  }

  return {
    musketNear, musketFar, volleySheet, cannon, explosion, rocketLaunch, rocketLoop, roundshotLoop,
    drumStroke, drumEnsemble, drumRollLoop, fifePhrase, trumpetCall, impact, meleeGrain, crowd,
    tramp, trampLoop, hoofLayer, cavRumbleLoop, tackGrain, wheelLoop, fireLoop, waterLoop,
    windLoop, rainLoop, dinMusketLoop, dinCannonLoop, calmNature, uiClick, buildIR,
  };
})();

// ============================================================================
// SoundBank: prioritized synchronous core + chunked async render queue
// ============================================================================
class SoundBank {
  constructor(ctx, sr) {
    this.ctx = ctx;
    this.sr = sr || (ctx ? ctx.sampleRate : 44100);
    this.srLo = Math.max(16000, Math.floor(this.sr / 2));
    this.rng = ARng(18150618);
    this.items = Object.create(null);
    this.lastPick = Object.create(null);
    this.rawFarMuskets = [];
    this.rawFarCannons = [];
    this.queue = [];
    this.ready = false;
  }
  toBuffer(res, sr) {
    if (!this.ctx) return { ...res, sr }; // pure-Node test mode
    const ch = res.stereo ? 2 : 1;
    const len = res.stereo ? res.pcm[0].length : res.pcm.length;
    const ab = this.ctx.createBuffer(ch, len, sr);
    if (res.stereo) {
      ab.getChannelData(0).set(res.pcm[0]);
      ab.getChannelData(1).set(res.pcm[1]);
    } else {
      ab.getChannelData(0).set(res.pcm);
    }
    return { buf: ab, bangAt: res.bangAt || 0, stereo: !!res.stereo, loop: !!res.loop };
  }
  put(key, res, sr = this.sr) {
    if (!this.items[key]) this.items[key] = [];
    this.items[key].push(this.toBuffer(res, sr));
  }
  has(key) { return !!(this.items[key] && this.items[key].length); }
  get(key) {
    const arr = this.items[key];
    if (!arr || !arr.length) return null;
    if (arr.length === 1) return arr[0];
    let idx = Math.floor(Math.random() * arr.length);
    if (idx === this.lastPick[key]) idx = (idx + 1) % arr.length;
    this.lastPick[key] = idx;
    return arr[idx];
  }
  // Core sounds needed immediately on first click/start (< 160 ms total).
  buildCore() {
    const R = SoundRecipes, sr = this.sr, rng = this.rng;
    this.put('click', R.uiClick(sr, rng));
    for (let i = 0; i < 3; i++) {
      const m = R.musketFar(sr, rng);
      this.rawFarMuskets.push(m);
      this.put('musket_far', m);
    }
    for (let i = 0; i < 3; i++) this.put('musket_near', R.musketNear(sr, rng, false));
    this.put('volley_16', R.volleySheet(sr, rng, 16, this.rawFarMuskets));

    this.put('cannon_near', R.cannon(sr, rng, false, true));
    const c6 = R.cannon(sr, rng, false, false);
    this.rawFarCannons.push(c6);
    this.put('cannon_far', c6);
    this.put('cannon_big_near', R.cannon(sr, rng, true, true));
    const c12 = R.cannon(sr, rng, true, false);
    this.rawFarCannons.push(c12);
    this.put('cannon_big_far', c12);

    // Napoleonic field drums: French (140 Hz deep) & British (155 Hz crisp)
    for (const [tag, f0] of [['fr', 140], ['gb', 155]]) {
      this.put(`drum_${tag}_A`, R.drumEnsemble(sr, rng, f0, 1.0, 'accent'));
      this.put(`drum_${tag}_t`, R.drumEnsemble(sr, rng, f0, 0.56, 'tap'));
      this.put(`drum_${tag}_g`, R.drumStroke(sr, rng, f0, 0.28, 'grace'));
    }
    this.put('ui_inf', R.drumStroke(sr, rng, 152, 0.7, 'tap'));
    this.put('ui_art', R.impact(sr, rng, 'limber'));
  }

  // Secondary bank jobs executed asynchronously (1-2 recipes per tick, zero frame hitch).
  enqueueRest(onDone) {
    const R = SoundRecipes, sr = this.sr, srLo = this.srLo, rng = this.rng;
    this.queue = [
      () => {
        // Extra core variants (muskets, cannons, drum rolls, volley sheets)
        for (let i = 0; i < 3; i++) this.put('musket_near', R.musketNear(sr, rng, false));
        this.put('musket_near', R.musketNear(sr, rng, true)); // occasional hang-fire
        this.put('cannon_near', R.cannon(sr, rng, false, true));
        this.put('cannon_big_near', R.cannon(sr, rng, true, true));
        for (const [tag, f0] of [['fr', 140], ['gb', 155]]) {
          this.put(`drum_${tag}_A`, R.drumEnsemble(sr, rng, f0, 1.0, 'accent'));
          this.put(`drum_${tag}_t`, R.drumEnsemble(sr, rng, f0, 0.56, 'tap'));
          this.put(`drum_${tag}_roll`, R.drumRollLoop(srLo, rng, f0), srLo);
        }
      },
      () => {
        // Extra volley sheets + additive cavalry trumpets
        this.put('volley_8', R.volleySheet(sr, rng, 8, this.rawFarMuskets));
        this.put('volley_16', R.volleySheet(sr, rng, 16, this.rawFarMuskets));
        this.put('volley_32', R.volleySheet(sr, rng, 32, this.rawFarMuskets));
        // Natural C harmonic series: C4=261.6, G4=392, C5=523.25, E5=659.25, G5=784, C6=1046.5
        this.put('trumpet_charge', R.trumpetCall(sr, rng, [
          [523.25, 0.11, 0, false], [783.99, 0.10, 0.12, false], [783.99, 0.10, 0.23, false],
          [1046.5, 0.11, 0.34, false], [783.99, 0.10, 0.46, false], [1046.5, 0.52, 0.58, true],
        ]));
        this.put('trumpet_advance', R.trumpetCall(sr, rng, [
          [392.0, 0.14, 0, false], [523.25, 0.14, 0.16, false], [659.25, 0.16, 0.32, false], [783.99, 0.42, 0.50, true],
        ]));
        this.put('trumpet_rally', R.trumpetCall(sr, rng, [
          [783.99, 0.14, 0, false], [659.25, 0.13, 0.15, false], [523.25, 0.15, 0.30, false],
          [659.25, 0.14, 0.46, false], [783.99, 0.44, 0.62, true],
        ]));
        this.put('ui_cav', R.trumpetCall(sr, rng, [[659.25, 0.14, 0, false]]));
      },
      () => {
        // Explosions by surface + rockets + roundshot whirr
        for (const s of ['earth', 'mud', 'snow', 'sand', 'road']) this.put(`boom_${s}`, R.explosion(sr, rng, s));
        this.put('rocket_launch', R.rocketLaunch(sr, rng));
        this.put('rocket_loop', R.rocketLoop(srLo, rng), srLo);
        this.put('roundshot_loop', R.roundshotLoop(srLo, rng), srLo);
      },
      () => {
        // Material impacts
        for (const k of ['thud', 'graze', 'masonry', 'splinter', 'collapse', 'treefall', 'waterspout', 'mudspout', 'leaves', 'hay', 'splash', 'dirt', 'fire_start', 'limber', 'musket_drop']) {
          const count = (k === 'thud' || k === 'masonry' || k === 'splinter' || k === 'splash') ? 2 : 1;
          for (let i = 0; i < count; i++) this.put(`imp_${k}`, R.impact(sr, rng, k));
        }
      },
      () => {
        // Melee grains
        for (let i = 0; i < 4; i++) this.put('clash_steel', R.meleeGrain(sr, rng, 'steel'));
        for (let i = 0; i < 3; i++) this.put('clash_wood', R.meleeGrain(sr, rng, 'wood'));
        for (let i = 0; i < 2; i++) this.put('clash_thud', R.meleeGrain(sr, rng, 'thud'));
      },
      () => {
        // Infantry tramp by surface & size + high-speed tramp loop
        const surfs = ['grass', 'tall', 'road', 'mud', 'water', 'wood', 'snow', 'sand'];
        for (const s of surfs) {
          this.put(`tramp_${s}_s`, R.tramp(sr, rng, s, false));
          this.put(`tramp_${s}_l`, R.tramp(sr, rng, s, true));
        }
        const base = R.tramp(srLo, rng, 'grass', true).pcm;
        this.put('tramp_loop', R.trampLoop(srLo, rng, base), srLo);
      },
      () => {
        // Cavalry gait loops (thud / clack / slosh) + rumble + tack + artillery wheels
        for (const g of ['walk', 'trot', 'canter', 'gallop']) {
          this.put(`hoof_${g}_thud`, R.hoofLayer(srLo, rng, g, 'thud'), srLo);
          this.put(`hoof_${g}_clack`, R.hoofLayer(sr, rng, g, 'clack'));
          this.put(`hoof_${g}_slosh`, R.hoofLayer(srLo, rng, g, 'slosh'), srLo);
        }
        this.put('cav_rumble', R.cavRumbleLoop(srLo, rng), srLo);
        this.put('tack_jingle', R.tackGrain(sr, rng, 'jingle'));
        this.put('tack_cuirass', R.tackGrain(sr, rng, 'cuirass'));
        this.put('tack_snort', R.tackGrain(sr, rng, 'snort'));
        this.put('wheel_rumble', R.wheelLoop(srLo, rng, 'rumble'), srLo);
        this.put('wheel_grind', R.wheelLoop(srLo, rng, 'grind'), srLo);
        this.put('wheel_squeal', R.wheelLoop(srLo, rng, 'squeal'), srLo);
      },
      () => {
        // Formant crowds (British hurrah, French cheer, rout panic, near-zoom officer bark, melee din)
        this.put('crowd_hurrah', R.crowd(srLo, rng, 'hurrah'), srLo);
        this.put('crowd_cheer', R.crowd(srLo, rng, 'cheer'), srLo);
        this.put('crowd_panic', R.crowd(srLo, rng, 'panic'), srLo);
        this.put('crowd_officer', R.crowd(srLo, rng, 'officer'), srLo);
        this.put('din_crowd', R.crowd(srLo, rng, 'din'), srLo);
      },
      () => {
        // British marching fife (original 2-bar D-major / mixolydian military phrases)
        const phrases = [
          [[0,1],[2,1],[4,1],[7,1],[6,1],[4,1],[2,2],[4,1],[2,1],[0,1],[2,1],[4,2],[0,2]],
          [[4,1],[4,1],[5,1],[4,1],[2,1],[0,1],[2,2],[4,1],[7,1],[6,1],[4,1],[5,2],[4,2]],
          [[0,1],[1,1],[2,1],[4,1],[5,1],[4,1],[2,1],[0,1],[4,1],[5,1],[7,1],[5,1],[4,2],[2,2]],
          [[7,1],[6,1],[4,1],[5,1],[4,1],[2,1],[0,2],[2,1],[4,1],[5,1],[4,1],[2,1],[1,1],[0,2]],
        ];
        for (const p of phrases) this.put('fife', R.fifePhrase(sr, rng, p));
      },
      () => {
        // Fire loops, water loops, wind, rain, distant din loops, calm larks/crickets
        this.put('fire_0', R.fireLoop(srLo, rng, 0, false), srLo);
        this.put('fire_1', R.fireLoop(srLo, rng, 1, false), srLo);
        this.put('fire_2', R.fireLoop(srLo, rng, 2, false), srLo);
        this.put('fire_smoulder', R.fireLoop(srLo, rng, 0, true), srLo);
        this.put('water_brook', R.waterLoop(srLo, rng, false), srLo);
        this.put('water_swollen', R.waterLoop(srLo, rng, true), srLo);
        this.put('wind_body', R.windLoop(srLo, rng, false), srLo);
        this.put('wind_whistle', R.windLoop(srLo, rng, true), srLo);
        this.put('rain_loop', R.rainLoop(srLo, rng), srLo);
        this.put('din_musket', R.dinMusketLoop(sr, rng, this.rawFarMuskets));
        this.put('din_cannon', R.dinCannonLoop(sr, rng, this.rawFarCannons));
        this.put('calm_lark', R.calmNature(sr, rng, 'lark'));
        this.put('calm_cricket', R.calmNature(sr, rng, 'cricket'));
      },
    ];
    if (!this.ctx) {
      // Synchronous in Node tests
      for (const job of this.queue) job();
      this.queue.length = 0;
      this.ready = true;
      if (onDone) onDone();
      return;
    }
    const pump = () => {
      if (!this.queue.length) { this.ready = true; if (onDone) onDone(); return; }
      const job = this.queue.shift();
      try { job(); } catch (e) { /* keep audio resilient */ }
      setTimeout(pump, 0);
    };
    setTimeout(pump, 0);
  }
}

// ============================================================================
// Sound Engine: 4-Zone Perspective Router, 3-Band Convolvers, Polyphony & Beds
// ============================================================================
const SOUND_CAPS = {
  cannon: 8, volley: 6, musket: 10, impact: 8, clash: 8, foley: 10, music: 10, voice: 4, ui: 2,
};

class Sound {
  constructor() {
    this.ctx = null;
    this.bank = null;
    this.muted = false;
    this.musicMuted = false;
    this.hold = false;
    this.vol = 0.88;
    this.voices = [];
    this.frameNew = 0;
    this.slots = Object.create(null);
    this.mode = 'menu';
    this.paused = false;
    this._visBound = false;
    this._muteTimer = null;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !this.muted) this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    let c;
    try { c = new AC({ latencyHint: 'interactive' }); } catch (e) { c = new AC(); }
    this.ctx = c;
    const sr = c.sampleRate;

    // --- Clean Master Chain (NO master waveshaper! Saturation lives inside samples) ---
    this.masterHP = c.createBiquadFilter();
    this.masterHP.type = 'highpass'; this.masterHP.frequency.value = 28; this.masterHP.Q.value = 0.7;

    this.masterLP = c.createBiquadFilter();
    this.masterLP.type = 'lowpass'; this.masterLP.frequency.value = 20000; this.masterLP.Q.value = 0.7;

    this.glue = c.createDynamicsCompressor();
    this.glue.threshold.value = -18; this.glue.knee.value = 14; this.glue.ratio.value = 2.5;
    this.glue.attack.value = 0.015; this.glue.release.value = 0.25;

    this.limiter = c.createDynamicsCompressor();
    this.limiter.threshold.value = -2; this.limiter.knee.value = 0; this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.001; this.limiter.release.value = 0.1;

    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : this.vol;

    this.masterHP.connect(this.masterLP);
    this.masterLP.connect(this.glue);
    this.glue.connect(this.limiter);
    this.limiter.connect(this.master);
    this.master.connect(c.destination);

    // --- Group Buses ---
    this.battleBus = c.createGain();
    this.battleBus.gain.value = this.mode === 'menu' ? 0.26 : 1.0;
    this.battleBus.connect(this.masterHP);

    this.bedBus = c.createGain();
    this.bedBus.gain.value = 1.0;
    this.bedBus.connect(this.battleBus);

    this.musicBus = c.createGain();
    this.musicBus.gain.value = this.musicMuted ? 0 : 1.0;
    this.musicBus.connect(this.battleBus);

    this.ambBus = c.createGain();
    this.ambBus.gain.value = 1.0;
    this.ambBus.connect(this.masterHP);

    this.uiBus = c.createGain();
    this.uiBus.gain.value = 1.0;
    this.uiBus.connect(this.masterHP);

    // --- Reverb & Echo Buses (3-band ER + 3-band Valley + Village Slap + Cannon Valley Echo) ---
    const irRng = ARng(181501);
    const mkIRBuf = (pair) => {
      const ab = c.createBuffer(2, pair[0].length, sr);
      ab.getChannelData(0).set(pair[0]);
      ab.getChannelData(1).set(pair[1]);
      return ab;
    };

    this.erSend = c.createGain(); this.erSend.gain.value = 1.0;
    const erConv = c.createConvolver();
    erConv.buffer = mkIRBuf(SoundRecipes.buildIR(sr, irRng, 0.35, false));
    this.erOut = c.createGain(); this.erOut.gain.value = 1.0;
    this.erSend.connect(erConv); erConv.connect(this.erOut); this.erOut.connect(this.battleBus);

    // Village slap-tap delays (raised when buildings are near the camera)
    this.villageSend = c.createGain(); this.villageSend.gain.value = 0.0;
    const vHP = c.createBiquadFilter(); vHP.type = 'highpass'; vHP.frequency.value = 300;
    const vLP = c.createBiquadFilter(); vLP.type = 'lowpass'; vLP.frequency.value = 4000;
    this.erSend.connect(this.villageSend);
    this.villageSend.connect(vHP); vHP.connect(vLP);
    for (const [dt, g] of [[0.035, 0.32], [0.058, 0.24], [0.090, 0.16]]) {
      const dl = c.createDelay(0.15); dl.delayTime.value = dt;
      const gn = c.createGain(); gn.gain.value = g;
      vLP.connect(dl); dl.connect(gn); gn.connect(this.battleBus);
    }

    this.valleySend = c.createGain(); this.valleySend.gain.value = 1.0;
    const valConv = c.createConvolver();
    valConv.buffer = mkIRBuf(SoundRecipes.buildIR(sr, irRng, 3.1, true));
    this.valleyLP = c.createBiquadFilter();
    this.valleyLP.type = 'lowpass'; this.valleyLP.frequency.value = 16000;
    this.valleyOut = c.createGain(); this.valleyOut.gain.value = 1.0;
    this.valleySend.connect(valConv); valConv.connect(this.valleyLP);
    this.valleyLP.connect(this.valleyOut); this.valleyOut.connect(this.battleBus);

    // Cannon/Boom/Volley long valley echoes (0.37 / 0.61 / 0.93 s, LP 600 Hz, feedback 0.26)
    this.echoSend = c.createGain(); this.echoSend.gain.value = 0.28;
    const eLP = c.createBiquadFilter(); eLP.type = 'lowpass'; eLP.frequency.value = 600;
    this.echoSend.connect(eLP);
    for (const [dt, g] of [[0.37, 0.30], [0.61, 0.22], [0.93, 0.14]]) {
      const dl = c.createDelay(1.2); dl.delayTime.value = dt;
      const gn = c.createGain(); gn.gain.value = g;
      const fb = c.createGain(); fb.gain.value = 0.24;
      eLP.connect(dl); dl.connect(fb); fb.connect(dl);
      dl.connect(gn); gn.connect(this.battleBus);
    }

    // --- Four Distance Zones (0=near, 1=mid, 2=far, 3=very far) ---
    const zSpecs = [
      { lp: 20000, hs: 0, dry: 1.00, er: 0.18, val: 0.06 },
      { lp: 7200,  hs: 0, dry: 1.00, er: 0.22, val: 0.18 },
      { lp: 3200,  hs: -3, dry: 0.80, er: 0.12, val: 0.42 },
      { lp: 1450,  hs: -4, dry: 0.60, er: 0.05, val: 0.70 },
    ];
    this.zones = zSpecs.map((z) => {
      const inp = c.createGain();
      let tail = inp;
      if (z.lp < 19000) {
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = z.lp; lp.Q.value = 0.65;
        tail.connect(lp); tail = lp;
      }
      if (z.hs) {
        const hs = c.createBiquadFilter(); hs.type = 'highshelf'; hs.frequency.value = 2200; hs.gain.value = z.hs;
        tail.connect(hs); tail = hs;
      }
      const dryG = c.createGain(); dryG.gain.value = z.dry;
      const erG = c.createGain(); erG.gain.value = z.er;
      const valG = c.createGain(); valG.gain.value = z.val;
      tail.connect(dryG); dryG.connect(this.battleBus);
      tail.connect(erG); erG.connect(this.erSend);
      tail.connect(valG); valG.connect(this.valleySend);
      return inp;
    });

    // Build synchronous core sample bank now, then chunked async secondary bank.
    this.bank = new SoundBank(c, sr);
    this.bank.buildCore();
    this.bank.enqueueRest(() => this.attachPendingSlots());

    if (!this._visBound && typeof document !== 'undefined') {
      this._visBound = true;
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) {
          if (this.ctx.state === 'running') this.ctx.suspend();
        } else if (!this.muted) {
          if (this.ctx.state === 'suspended') this.ctx.resume();
        }
      });
    }
  }

  beginFrame() { this.frameNew = 0; }

  // Plays one pre-rendered AudioBuffer with 3 nodes (BufferSource -> Gain -> StereoPanner -> bus),
  // honoring per-category voice caps, priority stealing, and a 56-voice global budget.
  playBuf(entry, opts = null) {
    if (!this.ctx || this.muted || this.hold || !entry || !entry.buf) return null;
    const o = opts || {};
    const gain = o.gain !== undefined ? o.gain : 0.6;
    if (gain < 0.008) return null; // -42 dB admission floor BEFORE allocating nodes!
    if (this.frameNew >= 24 && o.cat !== 'ui') return null;

    const c = this.ctx, now = c.currentTime;
    const cat = o.cat || 'foley';
    const prio = o.prio !== undefined ? o.prio : gain;
    const cap = SOUND_CAPS[cat] || 8;

    // Prune finished voices
    for (let i = this.voices.length - 1; i >= 0; i--) {
      if (this.voices[i].end <= now) this.voices.splice(i, 1);
    }

    // Category cap & 3 dB priority stealing
    let catN = 0, worst = null, worstIdx = -1;
    for (let i = 0; i < this.voices.length; i++) {
      const v = this.voices[i];
      if (v.cat === cat) {
        catN++;
        if (!worst || v.prio < worst.prio) { worst = v; worstIdx = i; }
      }
    }
    if (catN >= cap) {
      if (!worst || prio < worst.prio * 1.41) return null;
      this.steal(worst, worstIdx, now);
    } else if (this.voices.length >= 56) {
      let gWorst = null, gIdx = -1;
      for (let i = 0; i < this.voices.length; i++) {
        const v = this.voices[i];
        if (v.cat === 'ui') continue;
        if (!gWorst || v.prio < gWorst.prio) { gWorst = v; gIdx = i; }
      }
      if (!gWorst || prio < gWorst.prio * 1.41) return null;
      this.steal(gWorst, gIdx, now);
    }

    const src = c.createBufferSource();
    src.buffer = entry.buf;
    const rate = o.rate || 1;
    if (rate !== 1) src.playbackRate.value = rate;
    const gNode = c.createGain();
    gNode.gain.value = gain;

    let dest = this.zones[Math.max(0, Math.min(3, o.zone || 0))];
    if (o.bus === 'ui') dest = this.uiBus;
    else if (o.bus === 'music') dest = this.musicBus;
    else if (o.bus === 'amb') dest = this.ambBus;

    let tail = gNode;
    let panNode = null;
    if (c.createStereoPanner && o.pan && Math.abs(o.pan) > 0.01) {
      panNode = c.createStereoPanner();
      panNode.pan.value = Math.max(-0.88, Math.min(0.88, o.pan));
      gNode.connect(panNode);
      tail = panNode;
    }
    src.connect(gNode);
    tail.connect(dest);

    // Optional cannon/volley valley echo feed
    if (o.echo && o.echo > 0.02) {
      const eg = c.createGain();
      eg.gain.value = o.echo;
      tail.connect(eg);
      eg.connect(this.echoSend);
    }

    // Optional music-bus gating on spatialized music (drums, fife, bugle)
    if (cat === 'music' && this.musicMuted) gNode.gain.value = 0;

    let startT = Math.max(now, o.t !== undefined ? o.t : now);
    let off = o.offset || 0;
    if (entry.bangAt && o.alignBang) {
      // Pre-roll flintlock lock sound so the main bang lands right on the visual flash!
      const ideal = startT - entry.bangAt / rate;
      if (ideal >= now) { startT = ideal; off = 0; }
      else { off = Math.min(entry.bangAt, (now - ideal) * rate); startT = now; }
    }

    const dur = Math.max(0.02, (entry.buf.duration - off) / rate);
    const rec = { src, gNode, panNode, cat, prio, end: startT + dur + 0.05 };
    this.voices.push(rec);
    this.frameNew++;
    src.onended = () => {
      try { src.disconnect(); gNode.disconnect(); if (panNode) panNode.disconnect(); } catch (e) { /* noop */ }
      const idx = this.voices.indexOf(rec);
      if (idx >= 0) this.voices.splice(idx, 1);
    };
    try { src.start(startT, off); } catch (e) { /* ignore invalid offset */ }
    return rec;
  }

  steal(v, idx, now) {
    try {
      v.gNode.gain.cancelScheduledValues(now);
      v.gNode.gain.setTargetAtTime(0, now, 0.008);
      v.src.stop(now + 0.04);
    } catch (e) { /* already stopped */ }
    if (idx >= 0) this.voices.splice(idx, 1);
  }

  // Persistent looping bed slot (created once, automated smoothly via setTargetAtTime — zero node churn).
  ensureSlot(id, bankKey, busName = 'bed', withPan = true, withLP = true) {
    if (!this.ctx) return null;
    let s = this.slots[id];
    if (!s) {
      const c = this.ctx;
      const g = c.createGain(); g.gain.value = 0;
      let tail = g;
      let lp = null, pan = null;
      if (withLP) {
        lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 16000; lp.Q.value = 0.65;
        tail.connect(lp); tail = lp;
      }
      if (withPan && c.createStereoPanner) {
        pan = c.createStereoPanner(); pan.pan.value = 0;
        tail.connect(pan); tail = pan;
      }
      const dest = busName === 'amb' ? this.ambBus : busName === 'music' ? this.musicBus : this.bedBus;
      tail.connect(dest);
      s = this.slots[id] = { id, bankKey, busName, src: null, g, lp, pan, started: false };
    }
    if (!s.started && this.bank && this.bank.has(s.bankKey)) {
      this._startSlotSource(s);
    }
    return s;
  }

  _startSlotSource(s) {
    const entry = this.bank.get(s.bankKey);
    if (!entry || !entry.buf || !this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = entry.buf;
    src.loop = true;
    src.connect(s.g);
    src.start(this.ctx.currentTime, Math.random() * Math.max(0.05, entry.buf.duration * 0.8));
    s.src = src;
    s.started = true;
  }

  attachPendingSlots() {
    for (const id in this.slots) {
      const s = this.slots[id];
      if (!s.started && this.bank && this.bank.has(s.bankKey)) this._startSlotSource(s);
    }
  }

  setSlot(id, gain, pan = 0, lpHz = 16000, rate = 1, tau = 0.14) {
    const s = this.slots[id];
    if (!s || !this.ctx) return;
    const now = this.ctx.currentTime;
    s.g.gain.setTargetAtTime(Math.max(0, gain), now, tau);
    if (s.pan) s.pan.pan.setTargetAtTime(Math.max(-0.88, Math.min(0.88, pan)), now, tau);
    if (s.lp) s.lp.frequency.setTargetAtTime(Math.max(80, Math.min(18000, lpHz)), now, tau);
    if (s.src && rate > 0.4 && rate < 2.2) s.src.playbackRate.setTargetAtTime(rate, now, tau);
  }

  // Cinematic duck on bedBus when a very close cannon or shell detonates
  duckBeds(dB = -6, dur = 0.35) {
    if (!this.ctx || !this.bedBus) return;
    const now = this.ctx.currentTime;
    const lin = Math.pow(10, dB / 20);
    this.bedBus.gain.cancelScheduledValues(now);
    this.bedBus.gain.setTargetAtTime(lin, now, 0.04);
    this.bedBus.gain.setTargetAtTime(1.0, now + dur, 0.38);
  }

  // Optional subtle concussion dip on very close explosion (r < 15, no ringing/tinnitus)
  concussion() {
    if (!this.ctx || !this.masterLP || this.paused) return;
    const now = this.ctx.currentTime;
    this.masterLP.frequency.cancelScheduledValues(now);
    this.masterLP.frequency.setTargetAtTime(950, now, 0.03);
    this.masterLP.frequency.setTargetAtTime(20000, now + 0.18, 0.42);
  }

  setEnvironment({ village = 0, erGain = 1, valleyGain = 1, valleyLP = 16000 }) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.villageSend.gain.setTargetAtTime(village, now, 0.45);
    this.erOut.gain.setTargetAtTime(erGain, now, 0.45);
    this.valleyOut.gain.setTargetAtTime(valleyGain, now, 0.45);
    this.valleyLP.frequency.setTargetAtTime(valleyLP, now, 0.45);
  }

  setPaused(paused) {
    this.paused = !!paused;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterLP.frequency.setTargetAtTime(this.paused ? 6000 : 20000, now, 0.25);
  }

  setMode(mode) {
    this.mode = mode;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (mode === 'menu') {
      this.battleBus.gain.setTargetAtTime(0.25, now, 0.4);
      this.ambBus.gain.setTargetAtTime(0.85, now, 0.4);
    } else if (mode === 'end') {
      this.battleBus.gain.setTargetAtTime(0.0, now, 1.1);
      this.ambBus.gain.setTargetAtTime(0.85, now, 0.6);
    } else {
      this.battleBus.gain.setTargetAtTime(1.0, now, 0.25);
      this.ambBus.gain.setTargetAtTime(1.0, now, 0.25);
    }
  }

  // Click-free mute toggle with delayed AudioContext suspend.
  toggle() {
    this.muted = !this.muted;
    if (!this.ctx) return this.muted;
    const now = this.ctx.currentTime;
    if (this._muteTimer) { clearTimeout(this._muteTimer); this._muteTimer = null; }
    if (this.muted) {
      this.master.gain.setTargetAtTime(0, now, 0.015);
      this._muteTimer = setTimeout(() => {
        if (this.muted && this.ctx && this.ctx.state === 'running') this.ctx.suspend();
      }, 200);
    } else {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.master.gain.setTargetAtTime(this.vol, now, 0.02);
    }
    return this.muted;
  }

  toggleMusic() {
    this.musicMuted = !this.musicMuted;
    if (this.ctx && this.musicBus) {
      this.musicBus.gain.setTargetAtTime(this.musicMuted ? 0 : 1, this.ctx.currentTime, 0.08);
    }
    return this.musicMuted;
  }

  // Backwards-compatible shim (used by ui.js play('click') and direct tests).
  play(name, v = 1, opt = null) {
    if (!this.ctx || this.muted || this.hold || v < 0.02 || !this.bank) return;
    const o = opt || {};
    const pan = o.pan || 0;
    const dist = o.dist || 0;
    const zone = dist < 0.25 ? 0 : dist < 0.55 ? 1 : dist < 0.8 ? 2 : 3;
    if (name === 'click') {
      this.playBuf(this.bank.get('click'), { gain: 0.24 * v, bus: 'ui', cat: 'ui', prio: 99 });
      return;
    }
    const map = {
      musket: zone === 0 ? 'musket_near' : 'musket_far',
      volley: 'volley_16',
      cannon: o.big ? (zone <= 1 ? 'cannon_big_near' : 'cannon_big_far') : (zone <= 1 ? 'cannon_near' : 'cannon_far'),
      rocket: 'rocket_launch',
      boom: 'boom_earth',
      thud: 'imp_thud',
      masonry: 'imp_masonry',
      splinter: 'imp_splinter',
      collapse: 'imp_collapse',
      splash: 'imp_waterspout',
      fireStart: 'imp_fire_start',
      clash: 'clash_steel',
      drum: 'drum_fr_A',
      bugle: 'trumpet_charge',
    };
    const key = map[name] || name;
    const entry = this.bank.get(key);
    if (!entry) return;
    const cat = name === 'cannon' || name === 'boom' ? 'cannon'
      : name === 'volley' ? 'volley'
      : name === 'musket' ? 'musket'
      : name === 'clash' ? 'clash'
      : name === 'drum' || name === 'bugle' ? 'music' : 'impact';
    this.playBuf(entry, {
      gain: 0.65 * v, pan, zone, cat, prio: v,
      rate: name === 'musket' ? (0.94 + Math.random() * 0.12) : 1,
      alignBang: key === 'musket_near',
      echo: (cat === 'cannon' || cat === 'volley') ? 0.35 : 0,
    });
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ARng, AudioDSP, SoundRecipes, SoundBank, Sound };
}

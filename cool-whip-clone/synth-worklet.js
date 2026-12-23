// cool-whip-clone DSP: TEXTURE engine (string / wavetable / FM), LINES engine (dual-osc VA),
// string phaser, ensemble, multi-FX, shimmer reverb, arpeggiator and step sequencer.
'use strict';

const SR = sampleRate;
const TAU = Math.PI * 2;
const TS = 2048;            // wavetable length
const NMIP = 10;            // mip levels: 512, 256, ... 1 harmonics
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
let A4 = 440;                 // master tune, set from P.tune (cents)
const mtof = (n) => A4 * Math.pow(2, (n - 69) / 12);

// ---------------------------------------------------------------- tables
function fft(re, im, inv) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (inv ? 2 : -2) * Math.PI / len;
    const wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr;
      }
    }
  }
}

const _re = new Float64Array(TS), _im = new Float64Array(TS);
function frameFromCoeffs(cre, cim) {
  const mips = [];
  for (let m = 0; m < NMIP; m++) {
    const nh = 512 >> m;
    _re.fill(0); _im.fill(0);
    for (let h = 1; h <= nh; h++) {
      _re[h] = cre[h]; _im[h] = cim[h]; _re[TS - h] = cre[h]; _im[TS - h] = -cim[h];
    }
    fft(_re, _im, true);
    const t = new Float32Array(TS + 1);
    for (let i = 0; i < TS; i++) t[i] = _re[i];
    t[TS] = t[0];
    mips.push(t);
  }
  let pk = 1e-9;
  for (let i = 0; i < TS; i++) pk = Math.max(pk, Math.abs(mips[0][i]));
  const g = 0.9 / pk;
  for (const t of mips) for (let i = 0; i <= TS; i++) t[i] *= g;
  return mips;
}
function frameFromHarm(fn) {
  const cre = new Float64Array(1024), cim = new Float64Array(1024);
  for (let h = 1; h < 1024; h++) { const a = fn(h); if (a) cim[h] = -a / 2; }
  return frameFromCoeffs(cre, cim);
}
function frameFromWave(fn) {
  const re = new Float64Array(TS), im = new Float64Array(TS);
  for (let i = 0; i < TS; i++) re[i] = fn(i / TS);
  fft(re, im, false);
  const cre = new Float64Array(1024), cim = new Float64Array(1024);
  for (let h = 1; h < 1024; h++) { cre[h] = re[h] / TS; cim[h] = im[h] / TS; }
  return frameFromCoeffs(cre, cim);
}
const gauss = (x, c, w) => Math.exp(-((x - c) / w) * ((x - c) / w));
const odd = (h) => h & 1;

// String (divide-down) shapes: the variation knob crossfades through them.
const STR_FRAMES = [
  (h) => (1 / h) * (1 + 1.6 * gauss(h, 5, 3)),                                // violin
  (h) => (1 / Math.pow(h, 1.15)) * (1 + 1.2 * gauss(h, 3.5, 2.5)),            // viola
  (h) => (1 / Math.pow(h, 1.4)) * (1 + 1.3 * gauss(h, 2, 1.5)),               // cello
  (h) => (h <= 8 ? 1 / Math.pow(h, 0.6) : Math.pow(8, -0.6) * Math.pow(8 / h, 2.6)), // brass
  (h) => ({ 1: 1, 2: 0.8, 3: 0.6, 4: 0.5, 6: 0.35, 8: 0.3, 10: 0.12, 12: 0.1, 16: 0.08 })[h] || 0, // organ
  (h) => (1 / h) * (0.25 + gauss(h * 220, 650, 220) + 0.8 * gauss(h * 220, 1100, 300) + 0.35 * gauss(h * 220, 2600, 450)), // choir
].map(frameFromHarm);

// Wavetables, 8 frames each.
function morphHarm(shapes, t) {
  const s = t * (shapes.length - 1), i = Math.min(Math.floor(s), shapes.length - 2), f = s - i;
  return (h) => (1 - f) * shapes[i](h) + f * shapes[i + 1](h);
}
const H_SINE = (h) => (h === 1 ? 1 : 0);
const H_TRI = (h) => (odd(h) ? (8 / (Math.PI * Math.PI)) * ((((h - 1) / 2) & 1) ? -1 : 1) / (h * h) : 0);
const H_SAW = (h) => 2 / (Math.PI * h);
const H_SQR = (h) => (odd(h) ? 4 / (Math.PI * h) : 0);
const H_PUL = (w) => (h) => (4 / (Math.PI * h)) * Math.sin(Math.PI * h * w);
const VOWELS = [[800, 1150, 2900], [400, 1700, 2600], [280, 2250, 2900], [450, 800, 2830], [325, 700, 2530], [800, 1150, 2900]];
const fr8 = (fn) => Array.from({ length: 8 }, (_, k) => fn(k / 7));
// deterministic pseudo-random for table design
const hrand = (h, k) => { const x = Math.sin(h * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
const WT = [
  fr8((t) => { const c = 2 + t * t * 38; return frameFromHarm((h) => (1 / h) * (1 + 2.2 * gauss(h, c, 1 + c * 0.3))); }), // Poly Saw
  fr8((t) => frameFromHarm(morphHarm([H_SINE, H_TRI, H_SAW, H_SQR, H_PUL(0.12)], t))), // Analog
  fr8((t) => {                                                                          // Vocal
    const s = t * (VOWELS.length - 1), i = Math.min(Math.floor(s), VOWELS.length - 2), f = s - i;
    const F = VOWELS[i].map((v, j) => v * (1 - f) + VOWELS[i + 1][j] * f);
    return frameFromHarm((h) => { const x = h * 130; return (1 / Math.sqrt(h)) * (0.04 + gauss(x, F[0], 120) + 0.7 * gauss(x, F[1], 160) + 0.3 * gauss(x, F[2], 220)); });
  }),
  fr8((t) => { const r = 1 + t * 5.5; return frameFromWave((x) => 2 * ((x * r) % 1) - 1); }), // Sync
  fr8((t) => frameFromHarm(H_PUL(0.5 - t * 0.46))),                                     // PWM
  fr8((t) => { const nm = Math.round(1 + t * t * 40); return frameFromHarm((h) => (h <= nm ? 1 / Math.sqrt(h) : 0)); }), // Harmonic
  fr8((t) => { const c = 2 + t * 22; return frameFromHarm((h) => 0.7 * H_SINE(h) + gauss(h, c, 1.4) + 0.5 * gauss(h, c * 1.5, 1.2)); }), // Glass
  fr8((t) => { const g = (Math.PI / 2) * (1 + t * 6); return frameFromWave((x) => Math.sin(g * Math.sin(TAU * x))); }), // Fold
  fr8((t) => { const q = Math.max(1, Math.round(10 - t * 9)); return frameFromWave((x) => Math.round((Math.sin(TAU * x) + t * 0.6 * Math.sin(TAU * 5 * x)) * q) / q); }), // Digital
  fr8((t) => frameFromHarm((h) => (odd(h) ? 1 / h : t * 0.9 / h) * (1 + (0.5 + 2 * t) * gauss(h, 3 + t * 9, 2)))), // Reed
  fr8((t) => frameFromHarm((h) => Math.pow(h, -(1.6 - 1.1 * t)))),                                  // Bright
  fr8((t) => { const c = 6 + t * 50; return frameFromHarm((h) => 0.5 * H_SINE(h) + (0.15 + 0.85 * hrand(h, 3)) * gauss(h, c, 4 + c * 0.35) / Math.sqrt(h)); }), // Air
  fr8((t) => frameFromHarm((h) => (h === 1 ? 1 : h === 4 ? 0.55 * (1 - t) + 0.1 : h === 10 ? 0.3 * (1 - t) * (1 - t) : h === 3 ? 0.12 * t : 0))), // Vibes
];

const SINN = 4096;
const SINT = new Float32Array(SINN + 1);
for (let i = 0; i <= SINN; i++) SINT[i] = Math.sin((TAU * i) / SINN);
function sinc(x) { // sine of x cycles
  x -= Math.floor(x);
  const f = x * SINN, i = f | 0;
  return SINT[i] + (f - i) * (SINT[i + 1] - SINT[i]);
}

// texture types
const WT0 = 2, FM0 = 15;
const KINDS = Array.from({ length: 24 }, (_, i) => (i < WT0 ? 'str' : i < FM0 ? 'wt' : 'fm'));
// FM: op1..op4 ratios and levels (carrier gain or modulation index in radians); alg:
// 0 stack 4>3>2>1, 1 pairs 2>1 + 4>3, 2 all parallel, 3 (2+3+4)>1
const FM = [
  { alg: 1, r: [1, 3.5, 2.76, 5.4], l: [1, 2.4, 0.45, 1.6] },   // Bell
  { alg: 1, r: [1, 1, 1, 14], l: [1, 1.1, 0.35, 1.3] },         // E.Piano
  { alg: 0, r: [1, 1, 1, 1], l: [1, 1.8, 0.9, 0.7] },           // Brass
  { alg: 3, r: [1, 0.5, 1, 3], l: [1, 1.5, 1.0, 0.35] },        // Bass
  { alg: 2, r: [0.5, 1, 2, 3], l: [0.5, 1, 0.6, 0.4] },         // Organ
  { alg: 0, r: [1, 1.414, 3.17, 0.5], l: [1, 2.0, 1.3, 0.7] },  // Metal
  { alg: 0, r: [1, 1, 3, 1], l: [1, 1.6, 1.2, 0.6] },           // Clav
  { alg: 1, r: [1, 4, 1, 10], l: [1, 1.5, 0.4, 0.8] },          // Marimba
  { alg: 3, r: [1, 2, 1.003, 0.5], l: [1, 0.6, 0.5, 0.4] },     // Soft pad
];

const PATTERNS = [
  'xxxxxxxxxxxxxxxx', 'x.x.x.x.x.x.x.x.', 'xx.xxx.xxx.xxx.x', 'x..x..x.x..x..x.',
  'xxx.xxx.xxx.xxx.', 'x.xxx.xxx.xxx.xx', 'x..xx..xx..xx..x', 'xx.x.xx.xx.x.xx.',
  'x...x.x.x...x.x.', 'x.x..x.xx.x..x.x', 'xxx.xx.xxxx.xx.x', 'x..x.x..x..x.x..',
  'x.xx.x.xx.xx.x.x', 'xx..xx..xx..xx..', 'x.....x.....x...', 'x.x.xx.x.xxx..x.',
].map((s) => Array.from(s, (c) => c === 'x'));
// 1/4, 1/4., 1/4T, 1/8, 1/8., 1/8T, 1/16, 1/16., 1/16T, 1/32 (in beats)
const RATES = [1, 1.5, 2 / 3, 0.5, 0.75, 1 / 3, 0.25, 0.375, 1 / 6, 0.125];
const SCALES = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 8, 10], [0, 2, 3, 5, 7, 9, 10],
  [0, 2, 4, 5, 7, 9, 10], [0, 2, 4, 7, 9], [0, 3, 5, 7, 10], [0, 2, 3, 5, 7, 8, 11],
  [0, 2, 4, 6, 7, 9, 10], [0, 2, 4, 6, 7, 9, 11], [0, 1, 3, 5, 7, 8, 10],   // Lydian dominant, Lydian, Phrygian
];

// ---------------------------------------------------------------- building blocks
function envCoef(a, d, s, r, rate) {
  return {
    ai: 1 / (Math.max(a, 0.001) * rate),
    dc: 1 - Math.exp(-4.6 / (Math.max(d, 0.002) * rate)),
    s,
    rc: 1 - Math.exp(-6.9 / (Math.max(r, 0.003) * rate)),
  };
}
class Env {
  constructor() { this.v = 0; this.st = 0; }
  on() { this.st = 1; }
  off() { if (this.st) this.st = 4; }
  kill() { this.st = 0; this.v = 0; }
  tick(c) {
    switch (this.st) {
      case 1: this.v += c.ai; if (this.v >= 1) { this.v = 1; this.st = 2; } break;
      case 2: this.v += (c.s - this.v) * c.dc; if (Math.abs(this.v - c.s) < 1e-4) this.st = 3; break;
      case 3: this.v += (c.s - this.v) * 0.01; break;
      case 4: this.v -= this.v * c.rc; if (this.v < 1e-5) { this.v = 0; this.st = 0; } break;
    }
    return this.v;
  }
}

class DL {
  constructor(n) {
    let s = 1; while (s < n + 4) s <<= 1;
    this.b = new Float32Array(s); this.m = s - 1; this.w = 0;
  }
  write(x) { this.b[this.w] = x; this.w = (this.w + 1) & this.m; }
  read(d) { // d >= 1 samples ago, fractional
    const p = this.w - d, i = Math.floor(p), f = p - i, b = this.b, m = this.m;
    const a = b[i & m]; return a + f * (b[(i + 1) & m] - a);
  }
  clear() { this.b.fill(0); }
}

// TPT state-variable filter, coefficients set per block
class SVF {
  constructor() { this.ic1 = 0; this.ic2 = 0; }
  static coef(fc, res, o) {
    const g = Math.tan(Math.PI * clamp(fc, 10, SR * 0.45) / SR);
    const k = 2 - 1.96 * clamp(res, 0, 1);
    o.a1 = 1 / (1 + g * (g + k)); o.a2 = g * o.a1; o.a3 = g * o.a2; o.k = k;
    return o;
  }
  lp(x, c) {
    const v3 = x - this.ic2, v1 = c.a1 * this.ic1 + c.a2 * v3, v2 = this.ic2 + c.a2 * this.ic1 + c.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1; this.ic2 = 2 * v2 - this.ic2;
    return v2;
  }
  bp(x, c) {
    const v3 = x - this.ic2, v1 = c.a1 * this.ic1 + c.a2 * v3, v2 = this.ic2 + c.a2 * this.ic1 + c.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1; this.ic2 = 2 * v2 - this.ic2;
    return v1;
  }
  reset() { this.ic1 = this.ic2 = 0; }
}

function lfoShape(ph, shape, v) { // ph in cycles; shapes: sine, triangle, square, saw up, saw down, S&H
  const x = ph - Math.floor(ph);
  switch (shape) {
    case 0: return Math.sin(TAU * x);
    case 1: return 1 - 4 * Math.abs(x - 0.5);
    case 2: return x < 0.5 ? 1 : -1;
    case 3: return 2 * x - 1;
    case 4: return 1 - 2 * x;
    default: return v;
  }
}
const src3 = (sel, G) => (sel === 1 ? G.mw : sel === 2 ? G.at : 1);   // Fixed, mod wheel, aftertouch
// velocity sensitivity: 0 = every note at full level, 1 = full range with a harder curve
const velCurve = (vel, sens) => 1 - sens + sens * Math.pow(vel, 1 + sens);

function blep(t, dt) {
  if (t < dt) { const x = t / dt; return x + x - x * x - 1; }
  if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1; }
  return 0;
}
const sawB = (t, dt) => 2 * t - 1 - blep(t, dt);
function pulseB(t, dt, w) {
  let y = (t < w ? 1 : -1) + 1 - 2 * w; // zero-mean
  y += blep(t, dt);
  let t2 = t - w; if (t2 < 0) t2 += 1;
  y -= blep(t2, dt);
  return y;
}

// ---------------------------------------------------------------- TEXTURE engine
class TexVoice {
  constructor(i) {
    this.i = i; this.note = -1; this.vel = 0; this.active = false; this.gate = false; this.age = 0;
    this.ph = 0; this.op = new Float64Array(4); this.fb1 = 0; this.fb2 = 0; this.ch = 0;
    this.ea = new Env(); this.e2 = new Env(); this.e3 = new Env();
    this.f = new SVF(); this.fc = {}; this.det = 0; this.varOff = 0; this.pan = 0;
  }
}
class Texture {
  constructor() {
    this.v = Array.from({ length: 48 }, (_, i) => new TexVoice(i));
    this.age = 0; this.kind = 'str';
    this.animPh = 0; this.animSH = 0; this.vibPh = 0; this.lfoPh = 0; this.lfoSH = 0;
  }
  sync(type) { const k = KINDS[type | 0]; if (k !== this.kind) { this.kill(); this.kind = k; } }
  maxVoices() { return this.kind === 'str' ? 48 : 12; }
  noteOn(note, vel, flavor, ch = 0) {
    const max = this.maxVoices();
    let v = null;
    for (let i = 0; i < max; i++) if (this.v[i].active && this.v[i].note === note) { v = this.v[i]; break; }
    if (!v) for (let i = 0; i < max; i++) if (!this.v[i].active) { v = this.v[i]; break; }
    if (!v) { // steal oldest released, else oldest
      let best = null;
      for (let i = 0; i < max; i++) { const c = this.v[i]; if (!c.gate && (!best || c.age < best.age)) best = c; }
      if (!best) for (let i = 0; i < max; i++) { const c = this.v[i]; if (!best || c.age < best.age) best = c; }
      v = best;
    }
    const fresh = !v.active;
    v.note = note; v.vel = vel; v.ch = ch; v.active = true; v.gate = true; v.age = ++this.age;
    v.det = (Math.random() * 2 - 1) * flavor * 14;
    v.varOff = (Math.random() * 2 - 1) * flavor * 0.12;
    v.pan = ((v.i % 5) / 4 - 0.5) * 0.5 + (Math.random() - 0.5) * flavor * 0.4;
    if (fresh) {
      v.ph = Math.random(); v.op.fill(0); v.fb1 = v.fb2 = 0; v.f.reset(); v.ea.kill();
      if (this.kind === 'fm') v.ph = 0;
    }
    v.ea.on(); v.e2.on(); v.e3.on();
  }
  noteOff(note) {
    for (const v of this.v) if (v.active && v.gate && v.note === note) {
      v.gate = false; v.ea.off(); v.e2.off(); v.e3.off();
    }
  }
  kill() { for (const v of this.v) { v.active = false; v.gate = false; v.ea.kill(); v.e2.kill(); v.e3.kill(); } }

  render(L, R, n, P, G) {
    const type = P.tType | 0;
    this.sync(type);
    const kind = this.kind;
    const bs = n / SR;
    // shared modulators (block rate)
    const cg = { mw: P.tMwOn ? G.mw : 0, at: P.tAtOn ? G.at : 0 };
    const aPrev = this.animPh; this.animPh += (0.05 * Math.pow(800, P.tAnimRate)) * bs;   // 0.05 .. 40 Hz
    if (Math.floor(this.animPh) !== Math.floor(aPrev)) this.animSH = Math.random() * 2 - 1;
    const anim = lfoShape(this.animPh, P.tAnimWave | 0, this.animSH) * P.tAnimDepth * src3(P.tAnimSrc | 0, cg) * 0.5;
    this.vibPh += (0.05 * Math.pow(800, P.tVibRate)) * bs;
    const vib = Math.sin(TAU * this.vibPh) * P.tVib * src3(P.tVibSrc | 0, cg) * 0.6; // semitones
    const lfoRate = 0.05 * Math.pow(2, P.tLfoRate * 8);
    const prevPh = this.lfoPh; this.lfoPh += lfoRate * bs;
    if (Math.floor(this.lfoPh) !== Math.floor(prevPh)) this.lfoSH = Math.random() * 2 - 1;
    const lsrc = src3(P.tLfoSrc | 0, cg);
    const flfo = lfoShape(this.lfoPh, P.tLfoShape | 0, this.lfoSH) * P.tLfoDepth * lsrc;

    const ca = envCoef(P.tA, P.tD, P.tS, P.tR, SR);
    const blockRate = SR / n;
    const c2 = envCoef(P.e2A, P.e2D, P.e2S, P.e2R, blockRate);
    const c3 = envCoef(P.e3A, P.e3D, P.e3S, P.e3R, blockRate);
    const so = P.tStrOct | 0;   // Strings: 0 base, 1 base + 8va, 2 8va
    const pitchOff = (P.tPbOn ? G.pb * P.tBend : 0) + P.tTr + (kind === 'str' ? (so === 2 ? 12 : 0) : P.tPitch) + vib;
    const mpe = G.mpe, chb = G.chBend;
    const max = this.maxVoices();
    const gainBase = (kind === 'str' ? 0.26 : kind === 'fm' ? 0.16 : 0.34);

    // filter cutoff mapping: 0..70 sweeps 40 Hz..20 kHz, above 70 the filter is open and adds gain
    const cut = P.tCut;
    const cutOct = Math.min(cut, 70) / 70 * 9;
    const fDrive = cut > 70 ? 1 + (cut - 70) / 30 * 2.5 : 1;

    for (let vi = 0; vi < max; vi++) {
      const v = this.v[vi];
      if (!v.active) continue;
      const e2 = v.e2.tick(c2), e3 = v.e3.tick(c3);
      const varEff = clamp(P.tVar + anim + v.varOff, 0, 1);
      const freq = mtof(v.note + pitchOff + v.det / 100 + (mpe && v.ch >= 0 ? chb[v.ch] * 48 : 0));
      const dt = freq / SR;
      const velG = gainBase * velCurve(v.vel, P.tVel);
      const gL = velG * (1 - Math.max(0, v.pan)), gR = velG * (1 + Math.min(0, v.pan));
      const ea = v.ea;

      if (kind === 'str' || kind === 'wt') {
        let frames, pos;
        if (kind === 'str') { frames = STR_FRAMES; pos = varEff; }
        else { frames = WT[type - WT0]; pos = clamp(varEff + e2 * P.e2Depth, 0, 1); }
        const fp = pos * (frames.length - 1), f0 = Math.min(fp | 0, frames.length - 2), ff = fp - f0;
        const nh = (SR * 0.45) / freq;
        const mip = clamp(9 - Math.floor(Math.log2(Math.max(nh, 1))), 0, NMIP - 1);
        const ta = frames[f0][mip], tb = frames[f0 + 1][mip];
        const feet = type === 1 || (kind === 'str' && so === 1);
        const mip2 = Math.min(mip + 1, NMIP - 1);
        const ta2 = frames[f0][mip2], tb2 = frames[f0 + 1][mip2];
        const useF = kind === 'wt';
        if (useF) {
          const oct = cutOct + e3 * P.e3Depth * 6 + flfo * 2 + (v.note - 60) / 24;
          SVF.coef(40 * Math.pow(2, oct), P.tRes * 0.97, v.fc);
        }
        let ph = v.ph;
        for (let i = 0; i < n; i++) {
          ph += dt; if (ph >= 1) ph -= 1;
          let x = ph * TS, xi = x | 0, xf = x - xi;
          let a = ta[xi] + xf * (ta[xi + 1] - ta[xi]);
          let b = tb[xi] + xf * (tb[xi + 1] - tb[xi]);
          let s = a + ff * (b - a);
          if (feet) {
            let p2 = ph * 2; if (p2 >= 1) p2 -= 1;
            x = p2 * TS; xi = x | 0; xf = x - xi;
            a = ta2[xi] + xf * (ta2[xi + 1] - ta2[xi]);
            b = tb2[xi] + xf * (tb2[xi + 1] - tb2[xi]);
            s = s * 0.75 + 0.55 * (a + ff * (b - a));
          }
          if (useF) { s = v.f.lp(s * fDrive, v.fc); if (fDrive > 1) s = Math.tanh(s); }
          const amp = ea.tick(ca);
          L[i] += s * amp * gL; R[i] += s * amp * gR;
        }
        v.ph = ph;
      } else { // FM
        const d = FM[type - FM0];
        const idxMul = (0.2 + varEff * 2.3) * (1 - P.e2Depth + 2 * P.e2Depth * e2);
        const inh = varEff * varEff * 0.025;
        const r0 = d.r[0], r1 = d.r[1] * (1 + inh), r2 = d.r[2] * (d.alg === 1 ? 1 : 1 + 2 * inh), r3 = d.r[3] * (1 + 3 * inh);
        const k1 = d.l[1] * idxMul / TAU, k2 = d.l[2] * idxMul / TAU, k3 = d.l[3] * idxMul / TAU;
        const fbk = P.tFmFb * 0.22;
        const op = v.op, alg = d.alg;
        let p0 = op[0], p1 = op[1], p2 = op[2], p3 = op[3], fb1 = v.fb1, fb2 = v.fb2;
        const d0 = dt * r0, d1 = dt * r1, d2 = dt * r2, d3 = dt * r3;
        const l0 = d.l[0], l1 = d.l[1], l2 = d.l[2], l3 = d.l[3];
        for (let i = 0; i < n; i++) {
          p0 += d0; p1 += d1; p2 += d2; p3 += d3;
          const o4 = sinc(p3 + fbk * (fb1 + fb2)); fb2 = fb1; fb1 = o4;
          let s;
          if (alg === 0) { const o3 = sinc(p2 + k3 * o4), o2 = sinc(p1 + k2 * o3); s = sinc(p0 + k1 * o2); }
          else if (alg === 1) { const o2 = sinc(p1), o3 = sinc(p2 + k3 * o4); s = l0 * sinc(p0 + k1 * o2) + l2 * 1.4 * o3; }
          else if (alg === 2) { s = (l0 * sinc(p0) + l1 * sinc(p1 + varEff * 0.05 * o4) + l2 * sinc(p2) + l3 * o4) * 0.6; }
          else { const o2 = sinc(p1), o3 = sinc(p2); s = sinc(p0 + k1 * o2 + k2 * o3 + k3 * o4); }
          const amp = ea.tick(ca);
          L[i] += s * amp * gL; R[i] += s * amp * gR;
        }
        op[0] = p0 % 1; op[1] = p1 % 1; op[2] = p2 % 1; op[3] = p3 % 1; v.fb1 = fb1; v.fb2 = fb2;
      }
      if (ea.st === 0) { v.active = false; v.gate = false; }
    }
  }
}

// ---------------------------------------------------------------- LINES engine
class LineVoice {
  constructor() {
    this.note = -1; this.vel = 0; this.active = false; this.gate = false; this.age = 0;
    this.p1 = 0; this.p2 = 0; this.pitch = 60; this.target = 60; this.env = new Env();
    this.fa = new SVF(); this.fb = new SVF(); this.fc = {}; this.det = 0; this.ch = 0;
  }
}
class Lines {
  constructor() {
    this.v = Array.from({ length: 8 }, () => new LineVoice());
    this.age = 0; this.stack = []; this.pwmPh = 0; this.vibPh = 0; this.tremPh = 0;
  }
  trigger(v, note, vel, flavor, retrig, glide, ch) {
    if (!v.active || !glide) v.pitch = note;
    v.target = note; v.note = note; v.vel = vel; v.ch = ch; v.gate = true; v.age = ++this.age;
    v.det = (Math.random() * 2 - 1) * flavor * 10;
    if (!v.active) { v.p1 = Math.random(); v.p2 = Math.random(); v.fa.reset(); v.fb.reset(); }
    v.active = true;
    if (retrig) v.env.on();
  }
  noteOn(note, vel, P, flavor, ch = 0) {
    const mode = P.lMode | 0, gm = P.lGlideMode | 0;   // glide: 0 off, 1 on, 2 legato only
    if (mode === 0) {
      let v = this.v.find((x) => x.active && x.note === note) || this.v.find((x) => !x.active);
      if (!v) v = this.v.filter((x) => !x.gate).sort((a, b) => a.age - b.age)[0] || this.v.slice().sort((a, b) => a.age - b.age)[0];
      // poly glide starts from the last note played
      const from = this.last;
      this.trigger(v, note, vel, flavor, true, false, ch);
      if (gm === 1 && from !== undefined && P.lGlide > 0) v.pitch = from;
      this.last = note;
      return;
    }
    const v = this.v[0];
    const held = this.stack.length > 0 && v.gate;
    this.stack = this.stack.filter((s) => s.note !== note);
    this.stack.push({ note, vel });
    const legato = mode === 2 && held;
    const glide = P.lGlide > 0 && (gm === 1 ? v.active : gm === 2 ? held : false);
    this.trigger(v, note, vel, flavor, !legato, glide, ch);
  }
  noteOff(note, P) {
    const mode = P.lMode | 0;
    if (mode === 0) {
      for (const v of this.v) if (v.active && v.gate && v.note === note) { v.gate = false; v.env.off(); }
      return;
    }
    const wasTop = this.stack.length && this.stack[this.stack.length - 1].note === note;
    this.stack = this.stack.filter((s) => s.note !== note);
    const v = this.v[0];
    if (!wasTop) return;
    if (this.stack.length) {
      const s = this.stack[this.stack.length - 1];
      v.target = s.note; v.note = s.note;
      if (P.lGlide <= 0 || (P.lGlideMode | 0) === 0) v.pitch = s.note;
      if (mode === 1) v.env.on();
    } else if (v.gate) { v.gate = false; v.env.off(); }
  }
  kill() { for (const v of this.v) { v.active = false; v.gate = false; v.env.kill(); } this.stack = []; }

  render(L, R, n, P, G) {
    const bs = n / SR;
    const asr = (P.lEnvMode | 0) === 1;
    const ce = envCoef(P.lAtk, P.lDec, asr ? 1 : 0, P.lDec, SR);
    this.pwmPh += 0.45 * bs;
    const pwmL = Math.sin(TAU * this.pwmPh) * P.lPwm;
    this.vibPh += 5.5 * bs;
    const cg = { mw: P.lMwOn ? G.mw : 0, at: P.lAtOn ? G.at : 0 };
    const vib = Math.sin(TAU * this.vibPh) * P.lVib * src3(P.lVibSrc | 0, cg) * 0.5;
    // detune knob: 0..0.5 detunes up to 30 cents, then steps through intervals
    const dk = P.lDetune;
    let iv = 0, cents = 0;
    if (dk < 0.5) cents = (dk / 0.5) * 30;
    else { iv = [12, 7, 19, 24][Math.min(3, Math.floor((dk - 0.5) / 0.125))]; cents = 4; }
    const wave = P.lWave | 0, sh = P.lShape;
    // shape: first half crossfades sub-octave into the base octave, second half morphs timbre
    const subMix = sh < 0.5 ? 1 - sh / 0.5 : 0;
    const morph = sh >= 0.5 ? (sh - 0.5) / 0.5 : 0;
    let pw = sh < 0.5 ? 0.5 - 0.42 * (sh / 0.5) : 0.08 + 0.42 * morph;
    pw = clamp(pw + pwmL * 0.38, 0.03, 0.97);
    const glideC = P.lGlide > 0 ? 1 - Math.exp(-1 / (P.lGlide * P.lGlide * 1.5 * SR + 1)) : 1;
    const gainBase = 0.3;

    for (const v of this.v) {
      if (!v.active) continue;
      const envB = v.env.v;
      const kt = (v.note - 60) * 0.5;
      const fcHz = 90 * Math.pow(2, P.lTone * 7.5 + envB * 2.8 + kt / 12);
      SVF.coef(fcHz, P.lRes * 0.6, v.fc);
      const velG = gainBase * velCurve(v.vel, P.lVel);
      const base = P.lOct * 12 + P.lTr + (P.lPbOn ? G.pb * P.lBend : 0) + vib + v.det / 100 + (G.mpe && v.ch >= 0 ? G.chBend[v.ch] * 48 : 0);
      let p1 = v.p1, p2 = v.p2, pitch = v.pitch;
      // glide in pitch domain, block-wise with per-sample smoothing approximated by sub-steps
      for (let i = 0; i < n; i++) {
        if (pitch !== v.target) { pitch += (v.target - pitch) * glideC; if (Math.abs(v.target - pitch) < 1e-3) pitch = v.target; }
        if ((i & 15) === 0 || i === 0) {
          // pitch changes are slow; recompute increments every 16 samples
          var f1 = mtof(pitch + base - cents / 200) / SR;
          var f2 = mtof(pitch + base + iv + cents / 200) / SR;
        }
        // phases run at half frequency so the sub-octave is available
        p1 += f1 * 0.5; if (p1 >= 1) p1 -= 1;
        p2 += f2 * 0.5; if (p2 >= 1) p2 -= 1;
        const s = this.osc(p1, f1, wave, subMix, morph, pw) + this.osc(p2, f2, wave, subMix, morph, pw);
        let y = v.fa.lp(s * 0.5, v.fc); y = v.fb.lp(y, v.fc);
        const amp = v.env.tick(ce) * velG;
        L[i] += y * amp; R[i] += y * amp;
      }
      v.p1 = p1; v.p2 = p2; v.pitch = pitch;
      if (v.env.st === 0) { v.active = false; v.gate = false; }
    }
    // stereo tremolo
    if (P.lTrem > 0) {
      this.tremPh += 4.2 * bs;
      const t0 = this.tremPh - 4.2 * bs, d = P.lTrem;
      for (let i = 0; i < n; i++) {
        const s = Math.sin(TAU * (t0 + (4.2 * i) / SR));
        L[i] *= 1 - d * (0.5 + 0.5 * s); R[i] *= 1 - d * (0.5 - 0.5 * s);
      }
    }
  }
  osc(ph, dt, wave, subMix, morph, pw) {
    let t = ph * 2; if (t >= 1) t -= 1; // base octave phase
    const dS = dt * 0.5;
    if (wave === 0) {
      let s = sawB(t, dt);
      if (morph > 0) { let t2 = t + 0.25 + 0.25 * morph; if (t2 >= 1) t2 -= 1; s = (s + morph * sawB(t2, dt)) / (1 + morph * 0.6); }
      if (subMix > 0) s = s * (1 - subMix) + subMix * sawB(ph, dS);
      return s;
    }
    let s = pulseB(t, dt, pw);
    if (subMix > 0) s = s * (1 - subMix) + subMix * pulseB(ph, dS, pw);
    return s * 0.8;
  }
}

// ---------------------------------------------------------------- texture effects
class Phaser {
  constructor() { this.zL = new Float64Array(6); this.zR = new Float64Array(6); this.ph = 0; this.fL = 0; this.fR = 0; }
  process(L, R, n, amt) {
    if (amt <= 0) return;
    const rate = 0.06 + amt * 0.7, fbk = 0.25 + 0.5 * amt;
    this.ph += rate * n / SR;
    const sweep = (p) => { const f = 250 * Math.pow(2, (0.5 + 0.5 * Math.sin(TAU * p)) * 3.6 * (0.4 + 0.6 * amt)); const t = Math.tan(Math.PI * f / SR); return (t - 1) / (t + 1); };
    const aL = sweep(this.ph), aR = sweep(this.ph + 0.25);
    const zL = this.zL, zR = this.zR;
    for (let i = 0; i < n; i++) {
      let x = L[i] + this.fL * fbk;
      for (let k = 0; k < 6; k++) { const y = aL * x + zL[k]; zL[k] = x - aL * y; x = y; }
      this.fL = x; L[i] = 0.6 * (L[i] + x);
      x = R[i] + this.fR * fbk;
      for (let k = 0; k < 6; k++) { const y = aR * x + zR[k]; zR[k] = x - aR * y; x = y; }
      this.fR = x; R[i] = 0.6 * (R[i] + x);
    }
  }
}

class Ensemble {
  constructor() {
    this.d = new DL(Math.ceil(SR * 0.05)); this.c = new DL(Math.ceil(SR * 0.05));
    this.ps = 0; this.pf = 0; this.pc = 0; this.t3 = new Float64Array(3);
  }
  process(L, R, n, type, depth) {
    if (type === 0 || depth <= 0) return;
    const ms = SR / 1000;
    const strings = type === 1 || type === 2, chorus = type === 1 || type === 3;
    for (let i = 0; i < n; i++) {
      let l = L[i], r = R[i];
      if (strings) {
        this.ps += 0.63 / SR; this.pf += 6.1 / SR;
        const m = (l + r) * 0.5; this.d.write(m);
        const t = this.t3;
        for (let k = 0; k < 3; k++) {
          const off = k / 3;
          const dly = (5.5 + depth * (1.9 * Math.sin(TAU * (this.ps + off)) + 0.32 * Math.sin(TAU * (this.pf + off)))) * ms;
          t[k] = this.d.read(dly);
        }
        const wl = t[0] + 0.6 * t[1] - 0.25 * t[2], wr = t[2] + 0.6 * t[1] - 0.25 * t[0];
        const w = 0.35 + 0.45 * depth;
        l = l * (1 - w) + wl * w * 0.9; r = r * (1 - w) + wr * w * 0.9;
      }
      if (chorus) {
        this.pc += 0.37 / SR;
        const m = (l + r) * 0.5; this.c.write(m);
        const a = this.c.read((11 + 4 * depth * Math.sin(TAU * this.pc)) * ms);
        const b = this.c.read((13 + 4 * depth * Math.sin(TAU * (this.pc + 0.5))) * ms);
        l = l * 0.75 + a * 0.45; r = r * 0.75 + b * 0.45;
      }
      L[i] = l; R[i] = r;
    }
  }
}

// ---------------------------------------------------------------- effect slot (insert: returns the mixed signal)
// types: 0 bypass, 1-3 chorus, 4-6 flanger, 7-9 phaser, 10 tremolo, 11 drive, 12-14 delay.
// P.fxMix = Amount, P.fxP1 = Control, P.fxFb = Control 2, P.fxP2 = Amount 2.
const DRIVE_CURVES = [
  (x) => (x > 0 ? Math.tanh(x) : Math.tanh(0.6 * x) / 0.6 * 0.8),                     // transistor
  (x) => Math.tanh(x + 0.25) - 0.2449,                                                // tube (asymmetric)
  (x) => { const y = x / (1 + Math.abs(x)); return y + 0.35 * y * y - 0.1; },         // pickup
  (x) => (Math.abs(x) < 0.6 ? x : Math.sign(x) * (0.6 + 0.4 * Math.tanh((Math.abs(x) - 0.6) * 2.5))), // diode
  (x) => Math.sin(x),                                                                 // crunch (sine shaper)
];
class MultiFX {
  constructor() {
    const n = Math.ceil(SR * 1.6);
    this.dL = new DL(n); this.dR = new DL(n);
    this.ph = 0; this.lpL = 0; this.lpR = 0; this.fbL = 0; this.fbR = 0; this.dcL = 0; this.dcR = 0;
    this.apL = new Float64Array(12); this.apR = new Float64Array(12);
    this.time = 0.3 * SR; this.slew = 0; this.last = -1;
  }
  reset() { this.dL.clear(); this.dR.clear(); this.apL.fill(0); this.apR.fill(0); this.fbL = this.fbR = this.lpL = this.lpR = 0; }
  process(iL, iR, oL, oR, n, P) {
    const type = P.fxType | 0, amt = P.fxMix, ctl = P.fxP1, ctl2 = P.fxFb, amt2 = P.fxP2, ms = SR / 1000;
    if (type !== this.last) { this.reset(); this.last = type; }
    if (type === 0) { oL.set(iL); oR.set(iR); return; }
    const dry = 1 - amt;
    if (type <= 6) { // chorus 1-3, flanger 1-3
      const fl = type >= 4, v = (type - 1) % 3;
      const rate = (fl ? 0.03 : 0.05) * Math.pow(2, ctl * 7);
      const base = fl ? [0.6, 1.2, 2.4][v] : [12, 18, 8][v];
      const dep = amt2 * (fl ? [3, 5, 8][v] : [7, 10, 5][v]);
      const g = fl ? ctl2 * 0.95 * (v === 2 ? -1 : 1) : ctl2 * 0.7;
      const third = !fl && v === 2;
      for (let i = 0; i < n; i++) {
        this.ph += rate / SR;
        const lfo = (o) => (v === 1 && !fl ? 1 - 2 * Math.abs(((this.ph + o) % 1) - 0.5) : 0.5 + 0.5 * Math.sin(TAU * (this.ph + o)));
        let a = this.dL.read((base + dep * lfo(0)) * ms + 1);
        let b = this.dR.read((base + dep * lfo(0.25)) * ms + 1);
        if (third) { const c = this.dL.read((base * 1.7 + dep * lfo(0.5)) * ms + 1); a = 0.7 * (a + c); b = 0.7 * (b + c); }
        this.dL.write(iL[i] + a * g); this.dR.write(iR[i] + b * g);
        oL[i] = iL[i] * dry + a * amt; oR[i] = iR[i] * dry + b * amt;
      }
      return;
    }
    if (type <= 9) { // phaser 1-3 (4, 8, 12 stages)
      const st = [4, 8, 12][type - 7];
      this.ph += 0.03 * Math.pow(2, ctl * 7) * n / SR;
      const sw = (p) => { const f = 200 * Math.pow(2, (0.5 + 0.5 * Math.sin(TAU * p)) * 5 * (0.15 + 0.85 * amt2)); const t = Math.tan(Math.PI * f / SR); return (t - 1) / (t + 1); };
      const aL = sw(this.ph), aR = sw(this.ph + 0.3), g = ctl2 * 0.9;
      for (let i = 0; i < n; i++) {
        let x = iL[i] + this.fbL * g;
        for (let k = 0; k < st; k++) { const y = aL * x + this.apL[k]; this.apL[k] = x - aL * y; x = y; }
        this.fbL = x; oL[i] = iL[i] * dry + x * amt;
        x = iR[i] + this.fbR * g;
        for (let k = 0; k < st; k++) { const y = aR * x + this.apR[k]; this.apR[k] = x - aR * y; x = y; }
        this.fbR = x; oR[i] = iR[i] * dry + x * amt;
      }
      return;
    }
    if (type === 10) { // tremolo: Amount = depth, Control = speed, Control 2 = wave, Amount 2 = slew
      const rate = 0.3 * Math.pow(2, ctl * 5.6), wave = Math.min(4, Math.floor(ctl2 * 5));
      const sc = 1 - Math.exp(-1 / ((0.0005 + amt2 * amt2 * 0.05) * SR));
      for (let i = 0; i < n; i++) {
        this.ph += rate / SR;
        this.slew += (lfoShape(this.ph, wave, 0) - this.slew) * sc;
        const gn = 1 - amt * (0.5 + 0.5 * this.slew);
        oL[i] = iL[i] * gn; oR[i] = iR[i] * gn;
      }
      return;
    }
    if (type === 11) { // drive: Control = saturation, Control 2 = curve, Amount 2 = output level
      const curve = DRIVE_CURVES[Math.min(4, Math.floor(ctl2 * 5))];
      const gain = 1 + ctl * ctl * 40, lvl = 0.04 + amt2 * 0.5;
      const lpc = 1 - Math.exp(-TAU * 9000 / SR);
      for (let i = 0; i < n; i++) {
        let l = curve(iL[i] * gain), r = curve(iR[i] * gain);
        this.dcL += (l - this.dcL) * 0.0015; this.dcR += (r - this.dcR) * 0.0015;   // remove the bias of asymmetric curves
        this.lpL += (l - this.dcL - this.lpL) * lpc; this.lpR += (r - this.dcR - this.lpR) * lpc;
        oL[i] = iL[i] * dry + this.lpL * lvl * amt; oR[i] = iR[i] * dry + this.lpR * lvl * amt;
      }
      return;
    }
    // delay 1 stereo, 2 ping-pong, 3 tape: Control = feedback, Control 2 = time (left tap), Amount 2 = damping
    const v = type - 12, target = (0.02 + ctl2 * ctl2 * 1.48) * SR, g = ctl * (v === 2 ? 0.9 : 0.95);
    const lpc = 1 - Math.exp(-TAU * (18000 * Math.pow(2, -amt2 * 5.5)) / SR);
    for (let i = 0; i < n; i++) {
      this.time += (target - this.time) * 0.0004;
      let t = this.time;
      if (v === 2) { this.ph += 0.9 / SR; t *= 1 + 0.006 * Math.sin(TAU * this.ph) + 0.0015 * Math.sin(TAU * this.ph * 7.3); }
      const a = this.dL.read(t), b = this.dR.read(v === 0 ? t * 0.75 : t);
      this.lpL += (a - this.lpL) * lpc; this.lpR += (b - this.lpR) * lpc;
      let wl = this.lpL, wr = this.lpR;
      if (v === 2) { wl = Math.tanh(wl * 1.3); wr = Math.tanh(wr * 1.3); }
      if (v === 1) { this.dL.write((iL[i] + iR[i]) * 0.5 + wr * g); this.dR.write(wl * g); }
      else { this.dL.write(iL[i] + wl * g); this.dR.write(iR[i] + wr * g); }
      oL[i] = iL[i] * dry + wl * amt; oR[i] = iR[i] * dry + wr * amt;
    }
  }
}

// ---------------------------------------------------------------- shimmer reverb (FDN 8)
class PitchShift {
  constructor() { this.b = new Float32Array(8192); this.w = 0; this.ph = 0; this.W = Math.round(SR * 0.05); }
  process(x, ratio) {
    const b = this.b; b[this.w] = x; this.w = (this.w + 1) & 8191;
    this.ph += (1 - ratio) / this.W; this.ph -= Math.floor(this.ph);
    let p2 = this.ph + 0.5; if (p2 >= 1) p2 -= 1;
    const rd = (ph) => { const p = this.w - (ph * this.W + 2), i = Math.floor(p), f = p - i; const a = b[i & 8191]; return a + f * (b[(i + 1) & 8191] - a); };
    const g1 = Math.sin(Math.PI * this.ph), g2 = Math.sin(Math.PI * p2);
    return rd(this.ph) * g1 * g1 + rd(p2) * g2 * g2;
  }
}
class Reverb {
  constructor() {
    const s = SR / 48000;
    this.len = [1031, 1327, 1523, 1801, 2053, 2399, 2707, 3089].map((x) => x * s * 1.25);
    this.dl = this.len.map((l) => new DL(Math.ceil(l + 64 * s + 8)));
    this.lp = new Float64Array(8); this.o = new Float64Array(8);
    this.pre = new DL(Math.ceil(SR * 0.05)); this.ph = 0;
    this.ps1 = new PitchShift(); this.ps2 = new PitchShift(); this.ps3 = new PitchShift(); this.sh = 0;
    this.cl = 0; this.ch = 0; this.dcL = 0;
  }
  process(iL, iR, oL, oR, n, P) {
    const decay = 0.3 * Math.pow(2, P.rvDecay * 6.2);
    const g = this.len.map((l) => Math.exp(-6.9078 * l / (decay * SR)));
    const damp = 1 - Math.exp(-TAU * (1500 * Math.pow(2, P.rvTone * 3.7)) / SR);
    const col = P.rvColor; // 0 dark .. 1 bright input tilt
    const lpIn = 1 - Math.exp(-TAU * (900 * Math.pow(2, col * 4.5)) / SR);
    const q = (x) => ((P.rvStep | 0) === 1 ? Math.round(x) : x);
    const st1 = q(P.rvPitch), st2 = q(P.rvPitch2), mode = P.rvShMode | 0;   // 0 single, 1 mirror, 2 double
    const r1 = Math.pow(2, st1 / 12), rm = Math.pow(2, -st1 / 12);
    const r2 = Math.abs(st2) > 0.05 ? Math.pow(2, st2 / 12) : 0;
    const shim = P.rvShimmer * 0.62;
    const modD = P.rvMod * 40 * (SR / 48000);
    const o = this.o, lp = this.lp, len = this.len, dl = this.dl;
    for (let i = 0; i < n; i++) {
      this.ph += 0.31 / SR;
      let x = (iL[i] + iR[i]) * 0.5;
      this.cl += (x - this.cl) * lpIn;               // colour: lowpass the input...
      x = this.cl + (x - this.cl) * col * 0.6;        // ...and add back some top end when bright
      this.pre.write(x);
      const inp = this.pre.read(SR * 0.018) + this.sh;
      const m1 = modD * Math.sin(TAU * this.ph), m2 = modD * Math.sin(TAU * (this.ph * 1.37 + 0.3));
      let sum = 0;
      for (let k = 0; k < 8; k++) {
        const d = len[k] + (k === 0 ? m1 : k === 5 ? m2 : k === 3 ? -m1 * 0.6 : 0) + 64;
        const y = dl[k].read(d);
        lp[k] += (y - lp[k]) * damp;
        o[k] = lp[k]; sum += lp[k];
      }
      sum *= 0.25;
      for (let k = 0; k < 8; k++) dl[k].write((o[k] - sum) * g[k] + inp * ((k & 1) ? -0.35 : 0.35));
      const l = (o[0] + o[2] + o[4] + o[6]) * 0.3, r = (o[1] + o[3] + o[5] + o[7]) * 0.3;
      oL[i] = l; oR[i] = r;
      if (shim > 0) {
        const m = (l + r) * 0.5;
        let s = this.ps1.process(m, r1);
        if (mode === 1) s = 0.6 * (s + this.ps3.process(m, rm));                 // up and down in parallel
        else if (mode === 2) s = this.ps3.process(0.5 * (s + m), r1);            // two shifters in series: smoother swell
        if (r2) s = 0.6 * (s + this.ps2.process(m, r2));
        this.dcL += (s - this.dcL) * 0.002;
        this.sh = Math.tanh((s - this.dcL) * shim * 1.6) * 0.62;
      } else this.sh = 0;
    }
  }
}

// ---------------------------------------------------------------- processor
const DEFAULTS = {
  tType: 0, tVar: 0.3, tAnimDepth: 0.2, tAnimRate: 0.35, tAnimSrc: 0, tAnimWave: 0, tLevel: 0.8, tPan: 0, tPitch: 0, tStrOct: 0,
  tVib: 0.0, tVibRate: 0.69, tVibSrc: 1, tEnsType: 1, tEnsDepth: 0.7, tPhaser: 0,
  tA: 0.3, tD: 0.5, tS: 0.8, tR: 0.9,
  e2A: 0.2, e2D: 0.8, e2S: 0.3, e2R: 0.8, e2Depth: 0,
  e3A: 0.05, e3D: 0.6, e3S: 0.4, e3R: 0.7, e3Depth: 0,
  tCut: 70, tRes: 0.1, tLfoRate: 0.4, tLfoDepth: 0, tLfoShape: 0, tLfoSrc: 0, tFmFb: 0,
  tRoute: 0, tVel: 0.6, tBend: 2, tLo: 0, tHi: 127, tTr: 0, tPbOn: 1, tMwOn: 1, tAtOn: 1, tSusOn: 1, tAs: 1,
  lWave: 0, lShape: 0.5, lDetune: 0.2, lPwm: 0, lTrem: 0, lVib: 0, lVibSrc: 1, lLevel: 0, lPan: 0,
  lEnvMode: 0, lAtk: 0.005, lDec: 0.5, lTone: 0.5, lRes: 0.4, lMode: 0, lGlideMode: 0, lGlide: 0, lOct: 0,
  lRoute: 0, lVel: 0.6, lBend: 2, lLo: 0, lHi: 127, lTr: 0, lPbOn: 1, lMwOn: 1, lAtOn: 1, lSusOn: 1, lAs: 1,
  fxType: 12, fxMix: 0.3, fxFb: 0.45, fxP1: 0.4, fxP2: 0.3, fxRouting: 0,
  rvMix: 0.35, rvDecay: 0.6, rvShimmer: 0, rvPitch: 12, rvPitch2: 0, rvStep: 1, rvShMode: 0, rvColor: 0.5, rvTone: 0.5, rvMod: 0.4,
  master: 0.7, pGain: 0, flavor: 0, bpm: 120, kbMode: 0, splitNote: 60,
  asMode: 0, asRate: 6, asGate: 0.5, asSwing: 50, asPattern: 0, asReset: 0,
  arpDir: 0, arpOct: 1, seqDir: 0, seqReset: 0, seqScale: 0, seqRoot: 0, seqLen: 16,
  // settings (not stored in presets)
  tCh: 0, lCh: 0, tune: 0, asOut: 0,
};

// index orders for arp and sequencer directions
function order(N, dir) {
  const up = Array.from({ length: N }, (_, i) => i), dn = up.slice().reverse();
  switch (dir) {
    case 1: return dn;
    case 2: return N > 2 ? up.concat(dn.slice(1, -1)) : up;     // up-down
    case 3: return up.concat(dn);                                // up|down: end notes repeat
    case 4: return N > 2 ? dn.concat(up.slice(1, -1)) : dn;      // down-up
    case 5: return dn.concat(up);                                // down|up
    default: return up;
  }
}

class CoolWhipProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.P = { ...DEFAULTS };
    this.G = { mw: 0, at: 0, pb: 0, mpe: false, chBend: new Float32Array(16) };
    this.tex = new Texture(); this.lines = new Lines();
    this.phaser = new Phaser(); this.ens = new Ensemble();
    this.mfx = new MultiFX(); this.rev = new Reverb();
    const B = () => new Float32Array(128);
    this.b = { tL: B(), tR: B(), lL: B(), lR: B(), mL: B(), mR: B(), xL: B(), xR: B(), rL: B(), rR: B(), vL: B(), vR: B() };
    this.held = [];       // {note, ch, d: direct mask, a: arp/seq mask}
    this.sus = false; this.susHeld = [];
    this.as = { held: [], clk: 0, step: 0, pos: 0, seqPos: 0, cur: null, gate: 0, done: false };
    this.seq = Array.from({ length: 32 }, (_, i) => ({ on: true, off: [0, 12, 7, 3, 0, 10, 7, 5][i % 8], vel: 0.8 }));
    this.port.onmessage = (e) => this.msg(e.data);
    this.port.postMessage({ type: 'ready' });
  }
  msg(m) {
    switch (m.type) {
      case 'params': Object.assign(this.P, m.values); break;
      case 'param': {
        const old = this.P[m.id]; this.P[m.id] = m.value;
        if (['asMode', 'tAs', 'lAs', 'kbMode', 'lMode'].includes(m.id) && old !== m.value) this.panic();
        break;
      }
      case 'on': this.noteOn(m.note, m.vel, m.ch | 0, m.direct, m.any, m.only | 0); break;
      case 'off': this.noteOff(m.note, m.ch | 0); break;
      case 'mw': this.G.mw = m.value; break;
      case 'at': this.G.at = m.value; break;
      case 'pb': this.G.pb = m.value; break;            // -1 .. 1, scaled by each engine's bend range
      case 'cpb': this.G.chBend[m.ch & 15] = m.value; break;
      case 'mpe': this.G.mpe = !!m.on; this.G.chBend.fill(0); break;
      case 'sus': this.sustain(!!m.on); break;
      case 'seq': this.seq = m.steps; break;
      case 'panic': this.panic(); break;
    }
  }
  panic() {
    this.held = []; this.susHeld = []; this.as.held = [];
    if (this.as.cur) this.out(false, this.as.cur);
    this.as.cur = null;
    this.tex.kill(); this.lines.kill();
  }
  out(on, ev) { if (this.P.asOut) this.port.postMessage({ type: 'nout', on, note: ev.note, vel: ev.vel }); }
  sustain(on) {
    this.sus = on;
    if (!on) { for (const h of this.susHeld) this.release(h.mask, h.note); this.susHeld = []; }
  }
  layers(note, ch, any, only) {
    const P = this.P, split = (P.kbMode | 0) === 1;
    const chOk = (c) => any || ch < 0 || c === 0 || c - 1 === ch;
    let m = 0;
    if (chOk(P.tCh | 0) && note >= P.tLo && note <= P.tHi && (!split || note < P.splitNote)) m |= 1;
    if (chOk(P.lCh | 0) && note >= P.lLo && note <= P.lHi && (!split || note >= P.splitNote)) m |= 2;
    return only ? m & only : m;
  }
  targetMask() { return (this.P.tAs ? 1 : 0) | (this.P.lAs ? 2 : 0); }
  fire(mask, note, vel, ch = 0) {
    const P = this.P;
    if (mask & 1) { this.tex.sync(P.tType); this.tex.noteOn(clamp(note + 0, 0, 127), vel, P.flavor, ch); }
    if (mask & 2) this.lines.noteOn(note, vel, P, P.flavor, ch);
  }
  release(mask, note) {
    if (mask & 1) this.tex.noteOff(note);
    if (mask & 2) this.lines.noteOff(note, this.P);
  }
  noteOn(note, vel, ch, direct, any, only) {
    this.noteOff(note, ch);
    this.susHeld = this.susHeld.filter((h) => h.note !== note);
    const mask = this.layers(note, ch, any, only);
    let asMask = 0, dMask = mask;
    if (!direct && (this.P.asMode | 0) > 0) { asMask = mask & this.targetMask(); dMask = mask & ~asMask; }
    this.held.push({ note, ch, d: dMask, a: asMask });
    if (dMask) this.fire(dMask, note, vel, ch);
    if (asMask) {
      const A = this.as, P = this.P;
      if (!A.held.length) {
        A.clk = 0; A.step = 0; A.pos = 0; A.done = false;
        const r = P.seqReset | 0, L = clamp(P.seqLen | 0, 1, 32);
        if (r === 0) A.seqPos = 0; else if (r === 2) A.seqPos = Math.floor(Math.random() * L);
      }
      A.held.push({ note, vel, mask: asMask, ch });
    }
  }
  noteOff(note, ch) {
    const i = this.held.findIndex((h) => h.note === note && h.ch === ch);
    if (i < 0) return;
    const h = this.held[i]; this.held.splice(i, 1);
    if (h.d) {
      const sm = this.sus ? h.d & ((this.P.tSusOn ? 1 : 0) | (this.P.lSusOn ? 2 : 0)) : 0;
      if (h.d & ~sm) this.release(h.d & ~sm, note);
      if (sm) this.susHeld.push({ note, mask: sm });
    }
    if (h.a) {
      const A = this.as;
      A.held = A.held.filter((x) => x.note !== note);
      if (!A.held.length && A.cur) { this.release(A.cur.mask, A.cur.note); this.out(false, A.cur); A.cur = null; }
    }
  }
  stepLen(step) {
    const P = this.P;
    const base = RATES[P.asRate | 0] * 60 / P.bpm * SR;
    const sw = clamp(P.asSwing, 25, 95) / 100;   // 50 = straight
    return base * 2 * ((step & 1) ? 1 - sw : sw);
  }
  arpNotes() {
    const P = this.P, A = this.as;
    const list = A.held.slice();
    if ((P.arpDir | 0) !== 7) list.sort((a, b) => a.note - b.note);
    const out = [];
    for (let o = 0; o < (P.arpOct | 0); o++) for (const x of list) out.push({ note: x.note + 12 * o, vel: x.vel, mask: x.mask });
    return out;
  }
  doStep() {
    const P = this.P, A = this.as;
    if (P.asReset > 0 && A.step >= P.asReset) { A.step = 0; A.pos = 0; }
    const on = PATTERNS[P.asPattern | 0][A.step % 16];
    const len = this.stepLen(A.step);
    A.step++;
    if (!on) return len;
    if (A.cur) { this.release(A.cur.mask, A.cur.note); this.out(false, A.cur); A.cur = null; }
    let ev = null;
    if ((P.asMode | 0) === 1) {
      const notes = this.arpNotes(), N = notes.length;
      if (!N) return len;
      const dir = P.arpDir | 0;
      let idx;
      if (dir === 6) idx = Math.floor(Math.random() * N);
      else { const o = order(N, dir === 7 ? 0 : dir); idx = o[A.pos % o.length]; }
      A.pos++;
      ev = notes[idx];
    } else {
      if (A.done) return len;
      const L = clamp(P.seqLen | 0, 1, 32), dir = P.seqDir | 0;
      let idx;
      if (dir === 5) idx = Math.floor(Math.random() * L);
      else {
        // 0 forward, 1 backward, 2 ping-pong, 3 ping-pong with end steps repeated, 4 one-shot
        const o = order(L, dir === 0 || dir === 4 ? 0 : dir === 1 ? 1 : dir === 2 ? 2 : 3);
        if (dir === 4 && A.seqPos >= L) { A.done = true; return len; }
        idx = o[A.seqPos % o.length];
      }
      A.seqPos++;
      this.port.postMessage({ type: 'step', idx });
      const st = this.seq[idx];
      if (!st || !st.on) return len;
      const root = A.held[A.held.length - 1];
      let mask = 0; for (const x of A.held) mask |= x.mask;
      ev = { note: this.quant(root.note + st.off, P.seqScale | 0, P.seqRoot | 0), vel: st.vel, mask };
    }
    if (ev) {
      ev = { note: clamp(ev.note, 0, 127), vel: ev.vel, mask: ev.mask };
      this.fire(ev.mask, ev.note, ev.vel); this.out(true, ev);
      A.cur = ev; A.gate = len * clamp(P.asGate, 0.05, 1) * (P.asGate >= 1 ? 1.02 : 1);
    }
    return len;
  }
  // move a note up to the next note of the scale (Chromatic leaves it alone)
  quant(note, sc, root) {
    if (!sc) return note;
    const s = SCALES[sc] || SCALES[0];
    const rel = note - root, o = Math.floor(rel / 12), d = rel - o * 12;
    for (const x of s) if (x >= d) return root + o * 12 + x;
    return root + (o + 1) * 12 + s[0];
  }
  clock(n) {
    const A = this.as;
    if (!A.held.length || (this.P.asMode | 0) === 0) return;
    if (A.cur) { A.gate -= n; if (A.gate <= 0) { this.release(A.cur.mask, A.cur.note); this.out(false, A.cur); A.cur = null; } }
    A.clk -= n;
    let guard = 0;
    while (A.clk <= 0 && guard++ < 8) A.clk += this.doStep();
  }
  process(inputs, outputs) {
    const out = outputs[0], oL = out[0], oR = out[1] || out[0], n = oL.length, P = this.P, b = this.b;
    A4 = 440 * Math.pow(2, P.tune / 1200);
    this.clock(n);
    for (const k in b) b[k].fill(0);
    this.tex.render(b.tL, b.tR, n, P, this.G);
    if (KINDS[P.tType | 0] === 'str') this.phaser.process(b.tL, b.tR, n, P.tPhaser);
    this.ens.process(b.tL, b.tR, n, P.tEnsType | 0, P.tEnsDepth);
    this.lines.render(b.lL, b.lR, n, P, this.G);
    // level and pan
    const tl = P.tLevel * P.tLevel, ll = P.lLevel * P.lLevel;
    const tpl = tl * Math.min(1, 1 - P.tPan), tpr = tl * Math.min(1, 1 + P.tPan);
    const lpl = ll * Math.min(1, 1 - P.lPan), lpr = ll * Math.min(1, 1 + P.lPan);
    // routing: 0 = FX1 (then FX2 in series), 1 = FX2 only, 2 = direct
    const tr = P.tRoute | 0, lr = P.lRoute | 0, series = (P.fxRouting | 0) === 0;
    for (let i = 0; i < n; i++) {
      const tL = b.tL[i] * tpl, tR = b.tR[i] * tpr, lL = b.lL[i] * lpl, lR = b.lR[i] * lpr;
      b.mL[i] = (tr === 0 ? tL : 0) + (lr === 0 ? lL : 0); b.mR[i] = (tr === 0 ? tR : 0) + (lr === 0 ? lR : 0);
      b.rL[i] = (tr === 1 ? tL : 0) + (lr === 1 ? lL : 0); b.rR[i] = (tr === 1 ? tR : 0) + (lr === 1 ? lR : 0);
      b.vL[i] = (tr === 2 ? tL : 0) + (lr === 2 ? lL : 0); b.vR[i] = (tr === 2 ? tR : 0) + (lr === 2 ? lR : 0);
    }
    this.mfx.process(b.mL, b.mR, b.xL, b.xR, n, P);
    // dry path: direct + FX2 group + FX1 output; the reverb input adds FX1's output in series mode
    for (let i = 0; i < n; i++) {
      b.vL[i] += b.rL[i] + b.xL[i]; b.vR[i] += b.rR[i] + b.xR[i];
      if (series) { b.rL[i] += b.xL[i]; b.rR[i] += b.xR[i]; }
    }
    this.rev.process(b.rL, b.rR, b.mL, b.mR, n, P);
    const m = P.master * P.master * 1.4 * Math.pow(10, P.pGain / 20), rm = P.rvMix * 1.3;
    for (let i = 0; i < n; i++) {
      oL[i] = Math.tanh((b.vL[i] + b.mL[i] * rm) * m);
      if (oR !== oL) oR[i] = Math.tanh((b.vR[i] + b.mR[i] * rm) * m);
    }
    return true;
  }
}
registerProcessor('cool-whip', CoolWhipProcessor);

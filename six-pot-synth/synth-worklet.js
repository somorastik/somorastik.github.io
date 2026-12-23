/* Six-Pot Synth: a circuit model of the hardware synth, run per sample.
 *
 * Every number below comes from the hardware project (schematic, ngspice simulation and the first-board test sheet):
 *   LFO      LM358 triangle, RATE 0/20/50/80/100 % = 0.73/1.56/2.76/5.26/10.91 Hz, swing ±2.34 V around VREF.
 *            LFO DEPTH is a divider from VREF to the triangle, giving LFO_MOD.
 *   VCO      CD4046, f = 99.7 Hz + 3021 Hz * VCO_IN / VA (the simulation's behavioural model).
 *            PITCH is RV1 from GND to VA, its wiper loaded by about 16.7k (fitted to TP16: 0.26 / 2.52 / 11.55 V at 0 / 50 / 100 %).
 *            LFO_MOD reaches VCO_IN through R11 220k: about ±0.19 V at full depth.
 *            OCTAVE puts C26 across C10, halving the frequency (10.03 / 20.03).
 *   CV       CUTOFF is RV4 from GND to VA (through R46 47k when RANGE is LOW), wiper loaded by R13 10k,
 *            mixed with LFO_MOD by R12 33k and R14 100k. Solved as the real two-node network.
 *   VCF      XL13700 two-integrator state-variable filter. Cutoff = 850 Hz/V * (VCF_CV - 1.235 V), fitted to
 *            200 Hz / 1416 Hz / 7.6 kHz at CUTOFF 0 / 50 / 100 % (FULL) and 1.6 kHz at 100 % LOW.
 *            RESONANCE follows the small-signal peak simulated at every 10 % (CUTOFF 50 %), for two circuits:
 *              Rev A:    RV5 + R21 6.8k into the '-' input (R19 100R, R20 10k): 0 to 19.8 dB, most of it in the first 30 %.
 *              Even:     R19 330R, R20 33k, R21 22k, plus R52 68k from BP to the '+' input: 0 to 17.7 dB at
 *                        1.3-2.3 dB per 10 %. Proposed, not on the board yet. The OTAs saturate like tanh, and the
 *            buffers limit near ±2.7 V around VREF (LP can't fall below about 3.2 V).
 *   AMP      LP/BP select, C16, R27 47k into VOLUME (R28 10k across it), NE5532 clean gain 16. DRIVE swaps
 *            R45 for the BAV99 diode strings: gain 23, clipping near 0.95 V. AMP_OUT clips about ±4.1 V.
 *   OUTPUT   C18 22 µF into 330 Ω + 32 Ω earpieces: a 41 Hz high-pass, and 32/362 of HP_OUT reaches the ear.
 *            0.40 V at the earpiece is digital full scale, as in the simulation renders.
 */
'use strict';

const VA = 11.83, VREF = 5.91;
const LFO_SWING = 2.34;
const RATE_PTS = [[0, 0.73], [0.2, 1.56], [0.5, 2.76], [0.8, 5.26], [1, 10.91]];
// RESONANCE peak in dB at 0, 10 ... 100 %, from ngspice on the Rev A netlist and on the proposed change.
const RES_REVA = [0, 4.8, 8.6, 11.1, 13.0, 14.6, 16.0, 17.1, 18.1, 19.0, 19.8];
const RES_EVEN = [0, 2.0, 4.4, 6.5, 8.4, 10.1, 11.7, 13.2, 14.8, 16.3, 17.7];
const RES_PTS = RES_EVEN.map((db, i) => [i / 10, db]);
const RES_PTS_REVA = RES_REVA.map((db, i) => [i / 10, db]);
const resPeakDb = (x, revA) => interp(revA ? RES_PTS_REVA : RES_PTS, x, false);
// Q of a two-pole low-pass whose peak is `db` above its DC gain (0 dB means Q 0.707, no peak).
function qFromPeakDb(db) {
  const p2 = Math.pow(10, db / 10);
  return db <= 0 ? Math.SQRT1_2 : Math.sqrt((p2 + Math.sqrt(p2 * p2 - p2)) / 2);
}

function interp(pts, x, logY) {
  x = Math.min(1, Math.max(0, x));
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i][0]) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], t = (x - x0) / (x1 - x0);
      return logY ? y0 * Math.pow(y1 / y0, t) : y0 + (y1 - y0) * t;
    }
  }
  return pts[pts.length - 1][1];
}

// PITCH: RV1 wiper loaded by about 16.7k, scaled to TP16's 0.26-11.55 V.
function pitchVolts(x) {
  const RL = 16.7, rth = 100 * x * (1 - x);
  return 0.26 + (11.55 - 0.26) * (x * RL / (RL + rth));
}

// VCF_CV from the CUTOFF network, for the knob position x, RANGE low (bool) and LFO_MOD (V).
function cutoffCV(x, low, mod) {
  const rTop = Math.max(100e3 * (1 - x) + (low ? 47e3 : 0), 1), rBot = Math.max(100e3 * x, 1);
  const g13 = 1 / 10e3, g12 = 1 / 33e3, g14 = 1 / 100e3;
  const a = g12 / (g12 + g14), b = g14 / (g12 + g14);          // C = a*W + b*mod (op-amp input draws nothing)
  const w = (VA / rTop + g12 * b * mod) / (1 / rTop + 1 / rBot + g13 + g12 * (1 - a));
  return a * w + b * mod;
}

const cutoffHz = (cv) => Math.max(20, 850 * (cv - 1.235));
const vcoHz = (vin, octDown) => (octDown ? 10.03 / 20.03 : 1) * (99.7 + 3021 * Math.max(0, vin) / VA);

const DEFAULTS = { pitch: 0.5, cutoff: 0.5, res: 0, rate: 0.5, depth: 0, volume: 0.5,
                   power: 1, bp: 0, drive: 0, low: 0, octDown: 0, resRevA: 0 };

class SixPotCore {
  constructor(sampleRate) {
    this.fs = sampleRate;
    this.OS = 4;                           // filter oversampling
    this.p = Object.assign({}, DEFAULTS);
    this.s = {};                           // smoothed knob values (pots move continuously)
    for (const k of ['pitch', 'cutoff', 'res', 'rate', 'depth', 'volume']) this.s[k] = this.p[k];
    this.smooth = 1 - Math.exp(-1 / (0.012 * sampleRate));
    this.lfoPh = 0.25;                     // triangle phase 0..1 (0.25 = at VREF, rising)
    this.vcoPh = 0;
    this.s1 = 0; this.s2 = 0;              // filter integrator states, volts relative to VREF
    this.hpIn = 0; this.hpInX = 0;         // C16 coupling (about 3 Hz)
    this.hpOut = 0; this.hpOutX = 0;       // C18 into the earpieces (about 41 Hz)
    this.pwr = this.p.power;               // power ramp, so switching on or off doesn't click hard
    this.peak = 0;
    this.monitor = { lfo: 0, f: 0, fc: 0 };
  }

  set(name, v) { if (name in this.p) this.p[name] = +v; }

  // Band-limited square, ±VA/2 after C13's coupling (PolyBLEP).
  square(dt) {
    const blep = (t) => {
      if (t < dt) { t /= dt; return t + t - t * t - 1; }
      if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; }
      return 0;
    };
    const ph = this.vcoPh;
    let y = ph < 0.5 ? 1 : -1;
    y += blep(ph);
    y -= blep((ph + 0.5) % 1);
    this.vcoPh = (ph + dt) % 1;
    return y * (VA / 2);
  }

  render(out, n) {
    const p = this.p, s = this.s, a = this.smooth, fs = this.fs, OS = this.OS;
    const fsOS = fs * OS;
    for (let i = 0; i < n; i++) {
      for (const k in s) s[k] += (p[k] - s[k]) * a;
      this.pwr += ((p.power ? 1 : 0) - this.pwr) * 0.0015;

      // LFO: triangle around VREF, LFO_MOD from the DEPTH divider.
      const lfoHz = interp(RATE_PTS, s.rate, true);
      this.lfoPh = (this.lfoPh + lfoHz / fs) % 1;
      const tri = 4 * Math.abs(this.lfoPh - 0.5) - 1;          // -1..1
      const mod = VREF + s.depth * LFO_SWING * tri;

      // VCO
      const vin = pitchVolts(s.pitch) + 0.079 * (mod - VREF);   // R11 220k
      const f = vcoHz(vin, p.octDown);
      const sq = this.square(f / fs);

      // VCF control
      const fc = Math.min(cutoffHz(cutoffCV(s.cutoff, p.low, mod)), fs * 0.45);
      const q = qFromPeakDb(resPeakDb(s.res, p.resRevA));
      const g = Math.tan(Math.PI * fc / fsOS);
      const k = 1 / q;

      // Input gain into the filter: R17 150k against R18 100R, with LP fed back 100:1 (R20 : R19), so LP's DC gain is
      // 1/15. With it, levels match ngspice's resonance_walk renders within about 1 dB for both RESONANCE circuits.
      const x = sq / 15;
      let s1 = this.s1, s2 = this.s2, lpO = 0, bpO = 0;   // integrator states (trapezoidal)
      const S = 5.2;                         // OTA tanh knee referred to the output (2 Vt across 100 Ω : 10k)
      for (let o = 0; o < OS; o++) {
        // Trapezoidal SVF with the OTA nonlinearity on each integrator's input (one-step estimate).
        const hp = (x - s2 - (k + g) * s1) / (1 + g * k + g * g);
        const v1 = g * S * Math.tanh(hp / S);
        bpO = v1 + s1; s1 = bpO + v1;
        const v2 = g * S * Math.tanh(bpO / S);
        lpO = v2 + s2; s2 = lpO + v2;
        // Buffer swing: LP and BP can't go much more than about 2.7 V from VREF.
        if (s1 > 2.9 || s1 < -2.9) s1 = 2.9 * Math.tanh(s1 / 2.9);
        if (s2 > 2.7 || s2 < -2.7) s2 = 2.7 * Math.tanh(s2 / 2.7);
      }
      this.s1 = s1; this.s2 = s2;
      const lpOut = 2.7 * Math.tanh(lpO / 2.7), bpOut = 2.9 * Math.tanh(bpO / 2.9);
      this.lpV = lpOut; this.bpV = bpOut;

      // Headphone amp: LP/BP select, C16 coupling, R27 into the VOLUME pot (R28 10k across it).
      const sel = p.bp ? bpOut : lpOut;
      const cIn = 1 - (2 * Math.PI * 3.4) / fs;
      const hpIn = cIn * (this.hpIn + sel - this.hpInX); this.hpInX = sel; this.hpIn = hpIn;
      const rp = 1 / (1 / 10e3 + 1 / 100e3);
      const vAmpIn = hpIn * (rp / (47e3 + rp)) * s.volume;
      let amp;
      if (p.drive) {
        // R42 22k with the BAV99 strings across it: the drop across the feedback leg is limited near 0.95 V.
        const leg = 22 * vAmpIn;
        amp = vAmpIn + 0.95 * Math.tanh(leg / 0.95) * (1 + 0.04 * Math.abs(leg) / (1 + Math.abs(leg)));
      } else {
        amp = 16 * vAmpIn;
      }
      amp = amp > 3.6 || amp < -3.6 ? Math.sign(amp) * (3.6 + 0.5 * Math.tanh((Math.abs(amp) - 3.6) / 0.5)) : amp;

      // C18 and the earpieces.
      const cOut = 1 - (2 * Math.PI * 41) / fs;
      const hpOut = cOut * (this.hpOut + amp - this.hpOutX); this.hpOutX = amp; this.hpOut = hpOut;
      const ear = hpOut * (32 / 362);
      const y = (ear / 0.40) * this.pwr;
      out[i] = y;
      const ay = Math.abs(y); if (ay > this.peak) this.peak = ay;
      if (i === n - 1) { this.monitor.lfo = tri; this.monitor.f = f; this.monitor.fc = fc; this.monitor.lp = lpOut; }
    }
  }
}

if (typeof registerProcessor === 'function') {
  class SixPotProcessor extends AudioWorkletProcessor {
    constructor() {
      super();
      this.core = new SixPotCore(sampleRate);
      this.frames = 0;
      this.port.onmessage = (e) => {
        const d = e.data;
        if (d && d.set) for (const k in d.set) this.core.set(k, d.set[k]);
      };
    }
    process(inputs, outputs) {
      const out = outputs[0];
      const ch0 = out[0];
      if (!ch0) return true;
      this.core.render(ch0, ch0.length);
      for (let c = 1; c < out.length; c++) out[c].set(ch0);
      this.frames += ch0.length;
      if (this.frames >= sampleRate / 30) {          // about 30 status messages a second for the LEDs and scope
        this.frames = 0;
        const m = this.core.monitor;
        this.port.postMessage({ lfo: m.lfo, f: m.f, fc: m.fc, peak: this.core.peak });
        this.core.peak = 0;
      }
      return true;
    }
  }
  registerProcessor('six-pot-synth', SixPotProcessor);
} else if (typeof module === 'object') {
  module.exports = { SixPotCore, pitchVolts, cutoffCV, cutoffHz, vcoHz, interp, RATE_PTS, RES_PTS, resPeakDb, qFromPeakDb };
}

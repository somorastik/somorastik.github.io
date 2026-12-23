'use strict';
// cool-whip-clone UI: parameters, knobs, presets, keyboard, MIDI, sequencer editing.

const TYPE_GROUPS = [
  ['String', [[0, 'Strings'], [1, "Strings 4'"]]],
  ['Wave', [[2, 'Analog'], [3, 'Vocal'], [4, 'Sync'], [5, 'PWM'], [6, 'Harmonic'], [7, 'Glass'], [8, 'Fold'], [9, 'Digital']]],
  ['FM', [[10, 'Bell'], [11, 'E.Piano'], [12, 'Brass'], [13, 'Bass'], [14, 'Organ'], [15, 'Metal']]],
];
const KIND = (t) => (t < 2 ? 'str' : t < 10 ? 'wt' : 'fm');
const FX = [
  ['Chorus', 'Feedback', 'Rate', 'Depth'], ['Flanger', 'Feedback', 'Rate', 'Depth'], ['Phaser', 'Feedback', 'Rate', 'Depth'],
  ['Delay', 'Feedback', 'Time', 'Tone'], ['Ping-pong', 'Feedback', 'Time', 'Tone'], ['Tape delay', 'Feedback', 'Time', 'Wow'],
  ['Drive', 'Drive', 'Tone', 'Level'], ['Fuzz', 'Gain', 'Tone', 'Octave'], ['Crusher', 'Bits', 'Rate', 'Tone'],
  ['Tremolo', 'Depth', 'Rate', 'Shape'], ['Auto-pan', 'Depth', 'Rate', 'Shape'], ['Ring mod', 'Shape', 'Freq', 'Wobble'],
  ['Auto-wah', 'Resonance', 'Sense', 'Range'], ['Resonator', 'Feedback', 'Pitch', 'Damp'],
];
const SHIFTS = [-24, -12, -7, -5, 0, 5, 7, 12, 19, 24];
const sgn = (x) => (x > 0 ? '+' + x : '' + x);
const NOTE = (n) => ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1);
const pct = (v) => Math.round(v * 100) + '';
const sec = (v) => (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(v < 10 ? 2 : 1) + ' s');
const bip = (v) => (v > 0 ? '+' : '') + Math.round(v * 100);
const hz = (v) => (v < 10 ? v.toFixed(2) : v.toFixed(1)) + ' Hz';

// id: label, min, max, def, curve, step, fmt — choices use c: [...]
const PD = {
  tType: { min: 0, max: 15, step: 1, def: 0 },
  tVar: { l: 'Variation', def: 0.3 }, tAnimDepth: { l: 'Animate', def: 0.2 }, tLevel: { l: 'Level', def: 0.8 },
  tVib: { l: 'Vibrato', def: 0 }, tPhaser: { l: 'Phaser', def: 0 }, tEnsDepth: { l: 'Ensemble', def: 0.7 },
  tAnimRate: { l: 'Animate rate', def: 0.3, fmt: (v) => hz(0.03 * 2 ** (v * 8)) },
  tVibRate: { l: 'Vib rate', def: 0.5, fmt: (v) => hz(2 + v * 6) },
  tOct: { l: 'Octave', min: -1, max: 1, step: 1, def: 0, fmt: sgn },
  tVibSrc: { c: ['Fixed', 'Mod wheel', 'Aftertouch'], def: 1 },
  tEnsType: { c: ['Off', 'Str + chorus', 'Strings', 'Chorus'], def: 1 },
  tA: { l: 'Attack', min: 0.001, max: 8, curve: 'exp', def: 0.3, fmt: sec },
  tD: { l: 'Decay', min: 0.005, max: 10, curve: 'exp', def: 0.5, fmt: sec },
  tS: { l: 'Sustain', def: 0.8 },
  tR: { l: 'Release', min: 0.005, max: 12, curve: 'exp', def: 0.9, fmt: sec },
  e2A: { l: 'Attack', min: 0.001, max: 8, curve: 'exp', def: 0.2, fmt: sec },
  e2D: { l: 'Decay', min: 0.005, max: 10, curve: 'exp', def: 0.8, fmt: sec },
  e2S: { l: 'Sustain', def: 0.3 },
  e2R: { l: 'Release', min: 0.005, max: 12, curve: 'exp', def: 0.8, fmt: sec },
  e2Depth: { l: 'Depth', min: -1, max: 1, def: 0, fmt: bip },
  e3A: { l: 'Attack', min: 0.001, max: 8, curve: 'exp', def: 0.05, fmt: sec },
  e3D: { l: 'Decay', min: 0.005, max: 10, curve: 'exp', def: 0.6, fmt: sec },
  e3S: { l: 'Sustain', def: 0.4 },
  e3R: { l: 'Release', min: 0.005, max: 12, curve: 'exp', def: 0.7, fmt: sec },
  e3Depth: { l: 'Depth', min: -1, max: 1, def: 0, fmt: bip },
  tCut: { l: 'Cutoff', min: 0, max: 100, def: 70, fmt: (v) => Math.round(v) + (v > 70 ? ' +drv' : '') },
  tRes: { l: 'Resonance', def: 0.1 },
  tLfoRate: { l: 'Filt LFO rate', def: 0.4, fmt: (v) => hz(0.05 * 2 ** (v * 8)) },
  tLfoDepth: { l: 'Filt LFO depth', def: 0 },
  tLfoShape: { c: ['Sine', 'Tri', 'Saw', 'Square', 'S&H'], def: 0 },
  tLfoSrc: { c: ['Fixed', 'Mod wheel', 'Aftertouch'], def: 0 },
  tFmFb: { l: 'Feedback', def: 0 },

  lWave: { c: ['Saw', 'Pulse'], def: 0 },
  lShape: { l: 'Shape', def: 0.5 },
  lDetune: { l: 'Detune', def: 0.2, fmt: (v) => (v < 0.5 ? Math.round((v / 0.5) * 30) + ' ct' : '+' + [12, 7, 19, 24][Math.min(3, Math.floor((v - 0.5) / 0.125))] + ' st') },
  lPwm: { l: 'PWM', def: 0 }, lTrem: { l: 'Tremolo', def: 0 }, lVib: { l: 'Vibrato', def: 0 },
  lVibSrc: { c: ['Fixed', 'Mod wheel', 'Aftertouch'], def: 1 },
  lLevel: { l: 'Level', def: 0 },
  lEnvMode: { c: ['AD', 'ASR'], def: 0 },
  lAtk: { l: 'Attack', min: 0.001, max: 3, curve: 'exp', def: 0.005, fmt: sec },
  lDec: { l: 'Decay', min: 0.02, max: 6, curve: 'exp', def: 0.5, fmt: sec },
  lTone: { l: 'Tone', def: 0.5 }, lRes: { l: 'Resonance', def: 0.4 },
  lMode: { c: ['Poly', 'Mono', 'Legato'], def: 0 },
  lGlide: { l: 'Glide', def: 0 },
  lOct: { l: 'Octave', min: -2, max: 1, step: 1, def: 0, fmt: sgn },

  fxType: { c: FX.map((f) => f[0]), def: 3 },
  fxMix: { l: 'Mix', def: 0.3 }, fxFb: { l: 'Feedback', def: 0.4 }, fxP1: { l: 'P1', def: 0.45 }, fxP2: { l: 'P2', def: 0.5 },
  fxRouting: { c: ['Series', 'Parallel'], def: 0 },
  rvMix: { l: 'Mix', def: 0.35 },
  rvDecay: { l: 'Decay', def: 0.6, fmt: (v) => sec(0.3 * 2 ** (v * 6.2)) },
  rvShimmer: { l: 'Shimmer', def: 0 },
  rvPitch: { c: SHIFTS.map(sgn), def: 7 },
  rvPitch2: { c: ['Off', ...SHIFTS.map(sgn)], def: 0 },
  rvColor: { l: 'Color', def: 0.5 }, rvTone: { l: 'Tone', def: 0.5 }, rvMod: { l: 'Mod', def: 0.4 },
  tSendFx: { l: 'Tex → FX', def: 0.5 }, tSendRv: { l: 'Tex → Rev', def: 0.7 },
  lSendFx: { l: 'Lines → FX', def: 0.5 }, lSendRv: { l: 'Lines → Rev', def: 0.5 },

  master: { l: 'Volume', def: 0.7 },
  flavor: { l: 'Flavor', def: 0 },
  bpm: { l: 'Tempo', min: 40, max: 240, step: 1, def: 110, fmt: (v) => Math.round(v) + ' bpm' },
  kbMode: { c: ['Layer', 'Split', 'Multi-ch'], def: 0 },
  splitNote: { l: 'Split', min: 24, max: 96, step: 1, def: 54, fmt: NOTE },
  asMode: { c: ['Off', 'Arp', 'Seq'], def: 0 },
  asTarget: { c: ['Texture', 'Lines', 'Both'], def: 2 },
  asRate: { c: ['1/4', '1/8', '1/8T', '1/16', '1/16T', '1/32'], def: 3 },
  asGate: { l: 'Gate', min: 0.05, max: 1, def: 0.5 },
  asSwing: { l: 'Swing', def: 0 },
  asPattern: { l: 'Pattern', min: 0, max: 15, step: 1, def: 0, fmt: (v) => '' + (v + 1) },
  arpDir: { c: ['Up', 'Down', 'Up/Down', 'Down/Up', 'Random', 'As played'], def: 0 },
  arpOct: { l: 'Octaves', min: 1, max: 4, step: 1, def: 1, fmt: (v) => '' + v },
  seqDir: { c: ['Forward', 'Backward', 'Ping-pong', 'Random'], def: 0 },
  seqScale: { c: ['Chromatic', 'Major', 'Minor', 'Dorian', 'Mixolydian', 'Pent. major', 'Pent. minor', 'Harm. minor'], def: 0 },
  seqLen: { l: 'Length', min: 1, max: 32, step: 1, def: 16, fmt: (v) => '' + v },
};
for (const k in PD) { const d = PD[k]; if (!d.c) { d.min ??= 0; d.max ??= 1; } else { d.min = 0; d.max = d.c.length - 1; d.step = 1; } }

const PATTERNS = [
  'xxxxxxxxxxxxxxxx', 'x.x.x.x.x.x.x.x.', 'xx.xxx.xxx.xxx.x', 'x..x..x.x..x..x.',
  'xxx.xxx.xxx.xxx.', 'x.xxx.xxx.xxx.xx', 'x..xx..xx..xx..x', 'xx.x.xx.xx.x.xx.',
  'x...x.x.x...x.x.', 'x.x..x.xx.x..x.x', 'xxx.xx.xxxx.xx.x', 'x..x.x..x..x.x..',
  'x.xx.x.xx.xx.x.x', 'xx..xx..xx..xx..', 'x.....x.....x...', 'x.x.xx.x.xxx..x.',
];
const defSteps = () => Array.from({ length: 32 }, (_, i) => ({ on: true, off: [0, 12, 7, 3, 0, 10, 7, 5][i % 8], vel: 0.8 }));

// ---------------------------------------------------------------- factory presets
const FACTORY = [
  ['Velvet Strings', { tType: 0, tVar: 0.12, tAnimDepth: 0.25, tAnimRate: 0.25, tEnsType: 1, tEnsDepth: 0.85, tA: 0.45, tR: 1.4, rvMix: 0.35, rvDecay: 0.65, fxMix: 0, tVib: 0.15, tVibSrc: 0 }],
  ['Phase Choir', { tType: 0, tVar: 0.95, tAnimDepth: 0.1, tPhaser: 0.55, tEnsType: 2, tEnsDepth: 0.7, tA: 0.6, tR: 1.8, rvMix: 0.45, rvDecay: 0.75, rvShimmer: 0.3, fxMix: 0 }],
  ["Organ 4'", { tType: 1, tVar: 0.75, tAnimDepth: 0, tEnsType: 3, tEnsDepth: 0.6, tA: 0.008, tD: 0.3, tS: 1, tR: 0.15, rvMix: 0.2, fxType: 10, fxMix: 0.5, fxFb: 0.5, fxP1: 0.55, tSendFx: 1 }],
  ['Glass Shimmer', { tType: 7, tVar: 0.35, tAnimDepth: 0.5, tAnimRate: 0.2, e2Depth: 0.3, e2A: 1.5, e2D: 3, tCut: 62, tRes: 0.25, tEnsType: 3, tA: 0.8, tR: 3, rvMix: 0.55, rvDecay: 0.85, rvShimmer: 0.7, rvPitch: 7, rvPitch2: 9, fxMix: 0 }],
  ['Vowel Pad', { tType: 3, tVar: 0.2, tAnimDepth: 0.7, tAnimRate: 0.18, tEnsType: 1, tEnsDepth: 0.6, tA: 0.5, tR: 1.6, tCut: 70, rvMix: 0.4, fxMix: 0, flavor: 0.4 }],
  ['Sync Sweep', { tType: 4, tVar: 0.1, e2Depth: 0.7, e2A: 0.002, e2D: 1.2, e2S: 0.1, tCut: 58, tRes: 0.35, e3Depth: 0.3, e3D: 0.8, tA: 0.003, tD: 1, tS: 0.6, tR: 0.4, tEnsType: 0, fxType: 4, fxMix: 0.35, fxFb: 0.45, fxP1: 0.55, rvMix: 0.2 }],
  ['Fold Drone', { tType: 8, tVar: 0.2, tAnimDepth: 0.8, tAnimRate: 0.08, tCut: 45, tRes: 0.5, tLfoDepth: 0.4, tLfoRate: 0.15, tLfoShape: 1, tA: 2, tR: 4, tEnsType: 1, rvMix: 0.5, rvDecay: 0.9, fxType: 5, fxMix: 0.3, fxP2: 0.6 }],
  ['FM Bells', { tType: 10, tVar: 0.4, e2Depth: 0.6, e2A: 0.001, e2D: 1.5, e2S: 0, tA: 0.001, tD: 3, tS: 0, tR: 2.5, tEnsType: 0, fxType: 4, fxMix: 0.3, fxFb: 0.5, fxP1: 0.5, rvMix: 0.4, rvDecay: 0.75 }],
  ['Tine Piano', { tType: 11, tVar: 0.3, e2Depth: 0.7, e2A: 0.001, e2D: 0.9, e2S: 0.15, tA: 0.001, tD: 2.2, tS: 0.25, tR: 0.5, tEnsType: 3, tEnsDepth: 0.5, fxType: 10, fxMix: 0.5, fxFb: 0.4, fxP1: 0.45, tSendFx: 1, rvMix: 0.25 }],
  ['Brass Section', { tType: 12, tVar: 0.45, e2Depth: 0.5, e2A: 0.12, e2D: 0.6, e2S: 0.4, tA: 0.06, tD: 0.5, tS: 0.85, tR: 0.35, tEnsType: 2, tEnsDepth: 0.5, tFmFb: 0.2, rvMix: 0.3 }],
  ['Metal Arp', { tType: 15, tVar: 0.55, e2Depth: 0.6, e2A: 0.001, e2D: 0.4, e2S: 0, tA: 0.001, tD: 0.6, tS: 0, tR: 0.5, asMode: 1, asTarget: 0, arpDir: 2, arpOct: 2, asRate: 3, asGate: 0.6, fxType: 4, fxMix: 0.4, fxFb: 0.5, fxP1: 0.42, rvMix: 0.4, rvShimmer: 0.4 }],
  ['Seq Bass + Pad', { tType: 0, tVar: 0.3, tEnsType: 1, tA: 0.6, tR: 1.5, tLevel: 0.6, lLevel: 0.85, lWave: 1, lShape: 0.15, lDetune: 0.15, lEnvMode: 0, lDec: 0.25, lTone: 0.35, lRes: 0.6, lOct: -1, asMode: 2, asTarget: 1, asRate: 3, asGate: 0.5, seqScale: 2, rvMix: 0.3, lSendRv: 0.2 }],
  ['Split Bass | Strings', { kbMode: 1, splitNote: 52, tType: 0, tVar: 0.2, tEnsType: 1, tA: 0.4, tR: 1.2, lLevel: 0.85, lWave: 0, lShape: 0.3, lDetune: 0.1, lEnvMode: 1, lAtk: 0.005, lDec: 0.2, lTone: 0.35, lRes: 0.5, lMode: 2, lGlide: 0.25, lSendRv: 0.1 }],
  ['Fuzz Lead', { tLevel: 0, lLevel: 0.85, lWave: 0, lShape: 0.75, lDetune: 0.62, lVib: 0.4, lVibSrc: 0, lEnvMode: 1, lAtk: 0.01, lDec: 0.4, lTone: 0.6, lMode: 2, lGlide: 0.3, fxType: 7, fxMix: 0.7, fxFb: 0.5, fxP1: 0.5, fxP2: 0.3, lSendFx: 1, rvMix: 0.3 }],
  ['PWM Duo', { tType: 5, tVar: 0.2, tAnimDepth: 0.6, tAnimRate: 0.35, tCut: 55, e3Depth: 0.35, e3A: 0.4, tA: 0.2, tR: 0.8, tEnsType: 1, lLevel: 0.6, lWave: 1, lShape: 0.6, lPwm: 0.6, lTrem: 0.3, lEnvMode: 1, lAtk: 0.1, lDec: 0.8, tLevel: 0.65, rvMix: 0.35 }],
  ['Crushed Digital', { tType: 9, tVar: 0.5, tAnimDepth: 0.4, tA: 0.01, tD: 0.8, tS: 0.5, tR: 0.6, tEnsType: 0, tCut: 75, fxType: 8, fxMix: 0.8, fxFb: 0.6, fxP1: 0.3, fxP2: 0.6, tSendFx: 1, rvMix: 0.2 }],
];

// ---------------------------------------------------------------- state
const S = {};
let steps = defSteps();
for (const k in PD) S[k] = PD[k].def;
let ctx = null, node = null, analyser = null;
const ui = {};            // id -> {set(v)}
const LS = 'cwc-state-v1', LSU = 'cwc-user-presets-v1', LSM = 'cwc-midimap-v1';
let midiMap = JSON.parse(localStorage.getItem(LSM) || '{}');
let learning = null;

function send(msg) { if (node) node.port.postMessage(msg); }
function setParam(id, v, from) {
  const d = PD[id]; if (!d) return;
  v = Math.min(d.max, Math.max(d.min, +v));
  if (d.step) v = Math.round(v / d.step) * d.step;
  S[id] = v;
  if (ui[id] && from !== ui[id]) ui[id].set(v);
  send({ type: 'param', id, value: v });
  onParamChanged(id);
  saveSoon();
}

// ---------------------------------------------------------------- widgets
function norm(d, v) { return d.curve === 'exp' ? Math.log(v / d.min) / Math.log(d.max / d.min) : (v - d.min) / (d.max - d.min); }
function denorm(d, k) { k = Math.min(1, Math.max(0, k)); return d.curve === 'exp' ? d.min * (d.max / d.min) ** k : d.min + k * (d.max - d.min); }
const arcPath = (a0, a1) => {
  const r = 18, p = (a) => [24 + r * Math.sin(a), 24 - r * Math.cos(a)];
  const [x0, y0] = p(a0), [x1, y1] = p(a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
};
const A0 = -0.75 * Math.PI, A1 = 0.75 * Math.PI;

function knob(id, host) {
  const d = PD[id];
  const el = document.createElement('div');
  el.className = 'knob'; el.tabIndex = 0; el.setAttribute('role', 'slider');
  el.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true"><path class="track" d="${arcPath(A0, A1)}"/><path class="arc"/><circle class="cap" cx="24" cy="24" r="12"/><line class="ptr" x1="24" y1="24" x2="24" y2="14"/></svg><span class="kl"></span><span class="kv"></span><span class="cc"></span>`;
  const arc = el.querySelector('.arc'), ptr = el.querySelector('.ptr'), kl = el.querySelector('.kl'), kv = el.querySelector('.kv'), cc = el.querySelector('.cc');
  const w = {
    el,
    label(t) { kl.textContent = t; el.setAttribute('aria-label', t); },
    set(v) {
      const k = norm(d, v), a = A0 + k * (A1 - A0);
      const zero = d.min < 0 ? A0 + norm(d, 0) * (A1 - A0) : A0;
      arc.setAttribute('d', Math.abs(a - zero) < 0.01 ? '' : arcPath(Math.min(zero, a), Math.max(zero, a)));
      ptr.setAttribute('transform', `rotate(${(a * 180) / Math.PI} 24 24)`);
      const txt = d.fmt ? d.fmt(v) : pct(v);
      kv.textContent = txt; el.setAttribute('aria-valuetext', txt);
    },
    showCC() { const c = Object.keys(midiMap).find((x) => midiMap[x] === id); cc.textContent = c ? 'CC' + c : ''; },
  };
  w.label(d.l || id);
  const change = (k) => setParam(id, denorm(d, k), w);
  let startY = 0, startK = 0;
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    el.setPointerCapture(e.pointerId); startY = e.clientY; startK = norm(d, S[id]); el.focus();
  });
  el.addEventListener('pointermove', (e) => {
    if (!el.hasPointerCapture(e.pointerId)) return;
    const k = startK + (startY - e.clientY) / (e.shiftKey ? 800 : 160);
    change(k); w.set(S[id]);
  });
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    const st = d.step ? d.step / (d.max - d.min) : (e.shiftKey ? 0.002 : 0.02);
    change(norm(d, S[id]) - Math.sign(e.deltaY) * st); w.set(S[id]);
  }, { passive: false });
  el.addEventListener('dblclick', () => { setParam(id, d.def); w.set(S[id]); });
  el.addEventListener('keydown', (e) => {
    const st = d.step ? d.step / (d.max - d.min) : e.shiftKey ? 0.005 : 0.02;
    const k = norm(d, S[id]);
    const m = { ArrowUp: st, ArrowRight: st, ArrowDown: -st, ArrowLeft: -st, PageUp: 0.1, PageDown: -0.1 }[e.key];
    if (m !== undefined) { change(k + m); w.set(S[id]); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === 'Home') { change(0); w.set(S[id]); e.preventDefault(); }
    else if (e.key === 'End') { change(1); w.set(S[id]); e.preventDefault(); }
  });
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    document.querySelectorAll('.knob.learn').forEach((x) => x.classList.remove('learn'));
    if (learning === id) { learning = null; return; }
    learning = id; el.classList.add('learn');
  });
  if (host.dataset.kinds) el.dataset.kinds = host.dataset.kinds;
  host.replaceWith(el);
  w.set(S[id]); w.showCC();
  return w;
}

function segmented(id, host) {
  const d = PD[id], el = document.createElement('div');
  el.className = 'seg'; el.setAttribute('role', 'group');
  const btns = d.c.map((t, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = t;
    b.addEventListener('click', () => setParam(id, i));
    el.appendChild(b); return b;
  });
  if (host.dataset.kinds) el.dataset.kinds = host.dataset.kinds;
  host.replaceWith(el);
  const w = { el, set(v) { btns.forEach((b, i) => b.setAttribute('aria-pressed', i === v)); } };
  w.set(S[id]); return w;
}
function selectW(id, host) {
  const d = PD[id], el = document.createElement('select');
  el.setAttribute('aria-label', id);
  d.c.forEach((t, i) => el.add(new Option(t, i)));
  el.addEventListener('change', () => setParam(id, +el.value, w));
  if (host.dataset.kinds) el.dataset.kinds = host.dataset.kinds;
  host.replaceWith(el);
  const w = { el, set(v) { el.value = v; } };
  w.set(S[id]); return w;
}

// texture type picker
function typePicker() {
  const host = document.getElementById('types'), btns = [];
  for (const [g, list] of TYPE_GROUPS) {
    const row = document.createElement('div'); row.className = 'grp';
    row.innerHTML = `<b>${g}</b>`;
    for (const [i, name] of list) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = name;
      b.addEventListener('click', () => setParam('tType', i));
      row.appendChild(b); btns[i] = b;
    }
    host.appendChild(row);
  }
  ui.tType = { set(v) { btns.forEach((b, i) => b.setAttribute('aria-pressed', i === v)); } };
  ui.tType.set(S.tType);
}

// envelope editor: one set of stage knobs, retargeted by the tabs
let envSel = 0;
const ENV_IDS = [['tA', 'tD', 'tS', 'tR'], ['e2A', 'e2D', 'e2S', 'e2R', 'e2Depth'], ['e3A', 'e3D', 'e3S', 'e3R', 'e3Depth']];
function buildEnv() {
  const tabs = document.getElementById('envtabs'), box = document.getElementById('envknobs');
  tabs.innerHTML = ''; box.innerHTML = '';
  for (const k of [...ENV_IDS[0], ...ENV_IDS[1], ...ENV_IDS[2]]) delete ui[k];
  const kind = KIND(S.tType);
  const names = ['Amp', kind === 'fm' ? 'Mod depth' : 'Wave', 'Filter'];
  const avail = kind === 'str' ? [0] : kind === 'fm' ? [0, 1] : [0, 1, 2];
  if (!avail.includes(envSel)) envSel = 0;
  for (const i of avail) {
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab');
    b.textContent = names[i] + ' env'; b.setAttribute('aria-selected', i === envSel);
    b.addEventListener('click', () => { envSel = i; buildEnv(); });
    tabs.appendChild(b);
  }
  for (const id of ENV_IDS[envSel]) {
    const h = document.createElement('div'); box.appendChild(h);
    ui[id] = knob(id, h);
  }
}

function fxLabels() {
  const f = FX[S.fxType];
  ui.fxFb?.label(f[1]); ui.fxP1?.label(f[2]); ui.fxP2?.label(f[3]);
}
function onParamChanged(id) {
  if (id === 'tType') { applyKind(); buildEnv(); }
  if (id === 'fxType') fxLabels();
  if (id === 'asMode') applyAs();
  if (id === 'asPattern') drawPattern();
  if (id === 'seqLen') drawSteps();
  if (id === 'splitNote' || id === 'kbMode') markSplit();
}
function applyKind() {
  const kind = KIND(S.tType);
  document.querySelectorAll('[data-kinds]').forEach((el) => el.classList.toggle('hidden', !el.dataset.kinds.split(' ').includes(kind)));
}
function applyAs() {
  document.querySelectorAll('[data-as]').forEach((el) => el.classList.toggle('hidden', +el.dataset.as !== S.asMode));
}
function drawPattern() {
  const el = document.getElementById('pattern');
  el.innerHTML = Array.from(PATTERNS[S.asPattern], (c) => `<i class="${c === 'x' ? 'on' : ''}"></i>`).join('');
}

// ---------------------------------------------------------------- sequencer steps
let selStep = 0, nowStep = -1, rec = { on: false, pos: 0, root: null };
function drawSteps() {
  const host = document.getElementById('steps');
  if (!host.children.length) {
    for (let i = 0; i < 32; i++) {
      const b = document.createElement('button'); b.type = 'button';
      b.innerHTML = '<div class="bar"></div><span></span>';
      b.addEventListener('click', () => { selStep = i; drawSteps(); });
      b.addEventListener('dblclick', () => { steps[i].on = !steps[i].on; stepsChanged(); });
      b.addEventListener('wheel', (e) => { e.preventDefault(); selStep = i; nudge(-Math.sign(e.deltaY)); }, { passive: false });
      host.appendChild(b);
    }
  }
  [...host.children].forEach((b, i) => {
    const s = steps[i];
    b.querySelector('span').textContent = s.on ? sgn(s.off) : '–';
    b.querySelector('.bar').style.height = s.on ? Math.round(s.vel * 100) + '%' : '0';
    b.className = (s.on ? '' : 'rest ') + (i >= S.seqLen ? 'off ' : '') + (i === selStep ? 'sel ' : '') + (i === nowStep ? 'now' : '');
    b.setAttribute('aria-label', `Step ${i + 1}: ${s.on ? sgn(s.off) + ' semitones' : 'rest'}`);
  });
  document.getElementById('stepinfo').textContent = `Step ${selStep + 1}`;
  document.getElementById('svel').value = steps[selStep].vel;
}
function stepsChanged() { send({ type: 'seq', steps }); drawSteps(); saveSoon(); }
function nudge(d) { const s = steps[selStep]; s.on = true; s.off = Math.max(-24, Math.min(36, s.off + d)); stepsChanged(); }

// ---------------------------------------------------------------- notes
const down = new Map();   // source key -> note
let sustain = false; const sustained = new Set();
let splitArm = false;
function noteOn(note, vel = 0.8, ch = 0) {
  if (splitArm) { splitArm = false; document.getElementById('setsplit').classList.remove('armed'); setParam('splitNote', note); if (S.kbMode !== 1) setParam('kbMode', 1); return; }
  if (!node) return;
  sustained.delete(note + ':' + ch);
  let direct = false;
  if (rec.on) {
    if (rec.root === null) rec.root = note;
    steps[rec.pos] = { on: true, off: Math.max(-24, Math.min(36, note - rec.root)), vel };
    selStep = rec.pos; rec.pos++;
    if (rec.pos >= S.seqLen) setRec(false);
    stepsChanged(); direct = true;
  }
  send({ type: 'on', note, vel, ch, direct });
  keyVis(note, true);
}
function noteOff(note, ch = 0) {
  if (sustain) { sustained.add(note + ':' + ch); keyVis(note, false); return; }
  send({ type: 'off', note, ch }); keyVis(note, false);
}
function setRec(on) {
  rec = { on, pos: on ? 0 : rec.pos, root: null };
  const b = document.getElementById('srec'); b.setAttribute('aria-pressed', on);
}

// on-screen keyboard
let baseOct = 4; // C4 at the left of the computer keys
const KEYS_LO = 36, KEYS_HI = 96;
const keyEls = {};
function buildKeys() {
  const host = document.getElementById('keys');
  const whites = []; for (let n = KEYS_LO; n <= KEYS_HI; n++) if (![1, 3, 6, 8, 10].includes(n % 12)) whites.push(n);
  const ww = 100 / whites.length;
  whites.forEach((n, i) => {
    const k = document.createElement('div'); k.className = 'w'; k.dataset.note = n;
    k.style.left = i * ww + '%'; k.style.width = ww + '%';
    if (n % 12 === 0) k.innerHTML = `<span class="lbl">C${n / 12 - 1}</span>`;
    host.appendChild(k); keyEls[n] = k;
    if ([0, 2, 5, 7, 9].includes(n % 12) && n + 1 <= KEYS_HI) {
      const b = document.createElement('div'); b.className = 'b'; b.dataset.note = n + 1;
      b.style.left = (i + 0.68) * ww + '%'; b.style.width = ww * 0.64 + '%';
      host.appendChild(b); keyEls[n + 1] = b;
    }
  });
  const ptr = new Map();
  const at = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY); return el && el.dataset && el.dataset.note ? +el.dataset.note : null; };
  host.addEventListener('pointerdown', (e) => {
    host.setPointerCapture(e.pointerId);
    const n = at(e); if (n === null) return;
    const r = e.target.getBoundingClientRect();
    const vel = Math.min(1, 0.35 + 0.75 * ((e.clientY - r.top) / r.height));
    ptr.set(e.pointerId, n); noteOn(n, vel);
  });
  host.addEventListener('pointermove', (e) => {
    if (!ptr.has(e.pointerId)) return;
    const n = at(e), old = ptr.get(e.pointerId);
    if (n !== null && n !== old) { noteOff(old); ptr.set(e.pointerId, n); noteOn(n, 0.75); }
  });
  const up = (e) => { if (ptr.has(e.pointerId)) { noteOff(ptr.get(e.pointerId)); ptr.delete(e.pointerId); } };
  host.addEventListener('pointerup', up); host.addEventListener('pointercancel', up);
}
function keyVis(n, on) { keyEls[n]?.classList.toggle('down', on); }
function markSplit() {
  for (const n in keyEls) keyEls[n].classList.toggle('split', S.kbMode === 1 && +n === S.splitNote);
}

const KMAP = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ';': 16, "'": 17 };
function octLabel() { document.getElementById('octlbl').textContent = 'C' + (baseOct - 1); }
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  const key = e.key.toLowerCase();
  if (key === 'z' || key === 'x') { baseOct = Math.max(1, Math.min(7, baseOct + (key === 'z' ? -1 : 1))); octLabel(); return; }
  if (!(key in KMAP) || e.repeat) return;
  if (down.has(key)) return;
  const n = baseOct * 12 + KMAP[key];
  down.set(key, n); noteOn(n, 0.8); e.preventDefault();
});
window.addEventListener('keyup', (e) => {
  const key = e.key.toLowerCase();
  if (down.has(key)) { noteOff(down.get(key)); down.delete(key); }
});
window.addEventListener('blur', () => { for (const [k, n] of down) noteOff(n); down.clear(); });

// ---------------------------------------------------------------- MIDI
function midiMsg(e) {
  const [st, d1, d2] = e.data, t = st & 0xf0, ch = st & 0x0f;
  if (t === 0x90 && d2 > 0) noteOn(d1, d2 / 127, ch);
  else if (t === 0x80 || (t === 0x90 && d2 === 0)) noteOff(d1, ch);
  else if (t === 0xb0) {
    if (d1 === 1) { send({ type: 'mw', value: d2 / 127 }); document.getElementById('mw').value = d2 / 127; }
    else if (d1 === 64) {
      sustain = d2 >= 64;
      if (!sustain) { for (const k of sustained) { const [n, c] = k.split(':'); send({ type: 'off', note: +n, ch: +c }); } sustained.clear(); }
    } else if (d1 === 123) send({ type: 'panic' });
    else if (learning) {
      for (const c in midiMap) if (midiMap[c] === learning) delete midiMap[c];
      midiMap[d1] = learning; localStorage.setItem(LSM, JSON.stringify(midiMap));
      document.querySelectorAll('.knob.learn').forEach((x) => x.classList.remove('learn'));
      ui[learning]?.showCC?.(); learning = null;
    } else if (midiMap[d1]) { const id = midiMap[d1], d = PD[id]; setParam(id, denorm(d, d2 / 127)); }
  } else if (t === 0xd0) send({ type: 'at', value: d1 / 127 });
  else if (t === 0xe0) { const v = ((d2 << 7) | d1) / 8192 - 1; send({ type: 'pb', value: v * 2 }); }
}
async function initMidi() {
  const lbl = document.getElementById('midi');
  if (!navigator.requestMIDIAccess) { lbl.textContent = 'MIDI: not supported'; return; }
  try {
    const acc = await navigator.requestMIDIAccess();
    const hook = () => {
      let n = 0; for (const i of acc.inputs.values()) { i.onmidimessage = midiMsg; n++; }
      lbl.textContent = n ? `MIDI: ${n} input${n > 1 ? 's' : ''}` : 'MIDI: no inputs';
    };
    hook(); acc.onstatechange = hook;
  } catch { lbl.textContent = 'MIDI: blocked'; }
}

// ---------------------------------------------------------------- presets & storage
const userPresets = () => JSON.parse(localStorage.getItem(LSU) || '[]');
let current = 'f:0';
function presetValues(p) { const v = {}; for (const k in PD) v[k] = PD[k].def; return Object.assign(v, p); }
function fillPresets() {
  const sel = document.getElementById('preset'); sel.innerHTML = '';
  const g1 = document.createElement('optgroup'); g1.label = 'Factory';
  FACTORY.forEach(([n], i) => g1.appendChild(new Option(n, 'f:' + i)));
  sel.appendChild(g1);
  const up = userPresets();
  if (up.length) { const g2 = document.createElement('optgroup'); g2.label = 'User'; up.forEach((p, i) => g2.appendChild(new Option(p.name, 'u:' + i))); sel.appendChild(g2); }
  sel.value = current;
}
function loadPreset(key) {
  const [k, i] = key.split(':');
  let vals, st = null;
  if (k === 'f') vals = FACTORY[+i]?.[1];
  else { const p = userPresets()[+i]; if (!p) return; vals = p.params; st = p.steps; }
  if (!vals) return;
  current = key;
  applyAll(presetValues(vals), st || defSteps());
  document.getElementById('preset').value = key;
}
function applyAll(vals, st) {
  send({ type: 'panic' });
  for (const k in PD) if (k in vals) { const d = PD[k]; S[k] = Math.min(d.max, Math.max(d.min, +vals[k])); }
  if (Array.isArray(st) && st.length === 32) steps = st.map((s) => ({ on: !!s.on, off: +s.off || 0, vel: +s.vel || 0.8 }));
  send({ type: 'params', values: { ...S } }); send({ type: 'seq', steps });
  for (const k in ui) if (k in S) ui[k].set(S[k]);
  applyKind(); buildEnv(); fxLabels(); applyAs(); drawPattern(); drawSteps(); markSplit();
  saveSoon();
}
let saveT = 0;
function saveSoon() { clearTimeout(saveT); saveT = setTimeout(() => localStorage.setItem(LS, JSON.stringify({ params: S, steps, current })), 300); }

function wirePresetBar() {
  const sel = document.getElementById('preset');
  sel.addEventListener('change', () => loadPreset(sel.value));
  const step = (d) => { const o = [...sel.options], i = o.findIndex((x) => x.value === sel.value); const n = o[(i + d + o.length) % o.length]; loadPreset(n.value); };
  document.getElementById('prev').onclick = () => step(-1);
  document.getElementById('next').onclick = () => step(1);
  document.getElementById('save').onclick = () => {
    const name = prompt('Preset name', sel.options[sel.selectedIndex]?.text || 'My preset');
    if (!name) return;
    const up = userPresets(); const at = up.findIndex((p) => p.name === name);
    const p = { name, params: { ...S }, steps };
    if (at >= 0) up[at] = p; else up.push(p);
    localStorage.setItem(LSU, JSON.stringify(up));
    current = 'u:' + (at >= 0 ? at : up.length - 1); fillPresets();
  };
  document.getElementById('del').onclick = () => {
    if (!current.startsWith('u:')) { alert('Factory presets cannot be deleted.'); return; }
    const up = userPresets(), i = +current.slice(2);
    if (!confirm(`Delete "${up[i].name}"?`)) return;
    up.splice(i, 1); localStorage.setItem(LSU, JSON.stringify(up)); current = 'f:0'; fillPresets();
  };
  document.getElementById('export').onclick = () => {
    const name = sel.options[sel.selectedIndex]?.text || 'preset';
    const blob = new Blob([JSON.stringify({ name, params: S, steps }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name.replace(/[^\w-]+/g, '_') + '.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  document.getElementById('import').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const p = JSON.parse(await f.text());
      if (!p.params) throw new Error('no params');
      const up = userPresets(); up.push({ name: String(p.name || f.name).slice(0, 60), params: p.params, steps: p.steps });
      localStorage.setItem(LSU, JSON.stringify(up)); current = 'u:' + (up.length - 1); fillPresets(); loadPreset(current);
    } catch (err) { alert('Could not read that preset file: ' + err.message); }
    e.target.value = '';
  };
}

// ---------------------------------------------------------------- audio
async function start() {
  const btn = document.getElementById('power');
  if (ctx) {
    if (ctx.state === 'running') { send({ type: 'panic' }); await ctx.suspend(); btn.setAttribute('aria-pressed', 'false'); btn.lastChild.textContent = 'Start audio'; }
    else { await ctx.resume(); btn.setAttribute('aria-pressed', 'true'); btn.lastChild.textContent = 'Audio on'; }
    return;
  }
  ctx = new AudioContext({ latencyHint: 'interactive' });
  await ctx.audioWorklet.addModule('synth-worklet.js');
  node = new AudioWorkletNode(ctx, 'cool-whip', { numberOfInputs: 0, outputChannelCount: [2] });
  analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
  node.connect(analyser); analyser.connect(ctx.destination);
  node.port.onmessage = (e) => {
    if (e.data.type === 'step') { nowStep = e.data.idx; if (S.asMode === 2) drawSteps(); }
  };
  send({ type: 'params', values: { ...S } }); send({ type: 'seq', steps });
  send({ type: 'mw', value: +document.getElementById('mw').value });
  await ctx.resume();
  btn.setAttribute('aria-pressed', 'true'); btn.lastChild.textContent = 'Audio on';
  initMidi(); scope();
}
function scope() {
  const c = document.getElementById('scope'), g = c.getContext('2d'), buf = new Float32Array(analyser.fftSize);
  const draw = () => {
    analyser.getFloatTimeDomainData(buf);
    let s = 0; for (let i = 1; i < 1024; i++) if (buf[i - 1] < 0 && buf[i] >= 0) { s = i; break; }
    g.fillStyle = '#2b241f'; g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = '#f7c9d6'; g.lineWidth = 2; g.beginPath();
    for (let x = 0; x < c.width; x++) { const v = buf[s + x * 2] || 0, y = c.height / 2 - v * c.height * 0.45; x ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
    requestAnimationFrame(draw);
  };
  draw();
}

// ---------------------------------------------------------------- boot
function boot() {
  try {
    const saved = JSON.parse(localStorage.getItem(LS) || 'null');
    if (saved?.params) { for (const k in PD) if (k in saved.params) S[k] = saved.params[k]; if (saved.steps?.length === 32) steps = saved.steps; current = saved.current || 'f:0'; }
    else Object.assign(S, presetValues(FACTORY[0][1]));
  } catch { /* fresh start */ }
  typePicker();
  document.querySelectorAll('[data-k]').forEach((h) => { ui[h.dataset.k] = knob(h.dataset.k, h); });
  document.querySelectorAll('[data-c]').forEach((h) => { ui[h.dataset.c] = segmented(h.dataset.c, h); });
  document.querySelectorAll('[data-s]').forEach((h) => { ui[h.dataset.s] = selectW(h.dataset.s, h); });
  buildEnv(); applyKind(); fxLabels(); applyAs(); drawPattern(); drawSteps(); buildKeys(); markSplit(); octLabel();
  fillPresets(); wirePresetBar();
  document.getElementById('power').addEventListener('click', start);
  document.getElementById('octdn').onclick = () => { baseOct = Math.max(1, baseOct - 1); octLabel(); };
  document.getElementById('octup').onclick = () => { baseOct = Math.min(7, baseOct + 1); octLabel(); };
  document.getElementById('setsplit').onclick = (e) => { splitArm = !splitArm; e.currentTarget.classList.toggle('armed', splitArm); };
  const mw = document.getElementById('mw'), pb = document.getElementById('pb');
  mw.oninput = () => send({ type: 'mw', value: +mw.value });
  pb.oninput = () => send({ type: 'pb', value: +pb.value * 2 });
  pb.onchange = () => { pb.value = 0; send({ type: 'pb', value: 0 }); };
  document.getElementById('sup').onclick = () => nudge(1);
  document.getElementById('sdown').onclick = () => nudge(-1);
  document.getElementById('srest').onclick = () => {
    if (rec.on) { steps[rec.pos] = { ...steps[rec.pos], on: false }; selStep = rec.pos; rec.pos++; if (rec.pos >= S.seqLen) setRec(false); }
    else steps[selStep].on = !steps[selStep].on;
    stepsChanged();
  };
  document.getElementById('svel').oninput = (e) => { steps[selStep].vel = +e.target.value; stepsChanged(); };
  document.getElementById('srec').onclick = () => setRec(!rec.on);
  document.getElementById('sclear').onclick = () => { steps = steps.map(() => ({ on: true, off: 0, vel: 0.8 })); stepsChanged(); };
}
boot();

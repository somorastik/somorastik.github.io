// Disclosure web synth: UI on the main thread, sound from the fixed-point Rust core
// (disclosure.wasm) inside an AudioWorklet. A second wasm instance on the main thread is used
// only for parameter metadata and unit conversion, so the UI and the engine agree exactly.

const $ = (s) => document.querySelector(s);
const clamp01 = (v) => Math.min(1, Math.max(0, v));

const state = {
  conv: null,          // wasm exports used for conversions
  wasmBytes: null,
  params: [],          // [{id, name, unit, min, max, default, curve}]
  idx: {},             // id -> index
  base: [],            // normalized values set by presets, controls, mutation
  energy: 1,           // XY pad Y: scales PM depths and feedback (0..2)
  ramps: [],           // [{i, a, b, seconds}] from the preset, played back and forth
  rampT0: 0,
  glides: [],          // [{i, from, to, t0, ms}] mutation transitions
  presets: [],
  presetIndex: -1,
  selected: 'o1',
  ctx: null, node: null, gain: null, analyser: null,
  running: false,
  recording: false, recChunks: [], recStart: 0,
  dirty: new Set(),
};

const ENERGY_PARAMS = ['pm_2_1', 'pm_3_1', 'pm_3_2', 'fb_3'];
const MUTABLE = ['o1_ratio', 'o2_ratio', 'o3_ratio', 'o1_wave', 'o2_wave', 'o3_wave', 'o1_level', 'o2_level', 'o3_level',
  'pm_2_1', 'pm_3_1', 'pm_3_2', 'fb_3', 'ring', 'sync_2', 'sub_level', 'sub_div'];
const WAVES = ['sin', 'tri', 'saw', 'sqr'];

// ---------- parameters ----------

function real(i, n = state.base[i]) { return state.conv.dz_norm_to_real(i, n); }
function norm(i, v) { return state.conv.dz_real_to_norm(i, v); }

function fmt(i, n = state.base[i]) {
  const p = state.params[i];
  const v = real(i, n);
  if (p.curve === 'toggle') return v >= 0.5 ? 'on' : 'off';
  if (p.id.endsWith('_wave')) return WAVES[Math.round(v)];
  if (p.id === 'sub_div') return '1/' + Math.round(v);
  if (p.unit === 'Hz') return v >= 1000 ? (v / 1000).toFixed(2) + ' kHz' : v.toFixed(1) + ' Hz';
  if (p.unit === 'x') return '×' + v.toFixed(3);
  if (p.unit === 'cycles') return v.toFixed(2) + ' cyc';
  return v.toFixed(2);
}

/// Value actually sent to the engine: base, with the pad's energy applied to PM and feedback.
function effective(i) {
  const id = state.params[i].id;
  return ENERGY_PARAMS.includes(id) ? clamp01(state.base[i] * state.energy) : state.base[i];
}

function setBase(id, n, { keepRamp = false } = {}) {
  const i = state.idx[id];
  state.base[i] = clamp01(n);
  if (!keepRamp) state.ramps = state.ramps.filter((r) => r.i !== i);
  state.glides = state.glides.filter((g) => g.i !== i);
  state.dirty.add(i);
}

function flush() {
  if (!state.dirty.size) return;
  const list = [...state.dirty].map((i) => [i, effective(i)]);
  state.dirty.clear();
  if (state.node) state.node.port.postMessage({ norm: list });
  refreshUI();
}

function markAll() { state.params.forEach((_, i) => state.dirty.add(i)); }

// ---------- presets ----------

function applyPreset(k) {
  const pr = state.presets[k];
  if (!pr) return;
  state.presetIndex = k;
  state.params.forEach((p, i) => { state.base[i] = norm(i, p.default); });
  for (const [id, v] of Object.entries(pr.params || {})) state.base[state.idx[id]] = norm(state.idx[id], v);
  state.ramps = Object.entries(pr.ramps || {}).map(([id, [a, b]]) => {
    const i = state.idx[id];
    return { i, a: norm(i, a), b: norm(i, b), seconds: pr.seconds || 8 };
  });
  state.rampT0 = performance.now();
  for (const r of state.ramps) state.base[r.i] = r.a;
  state.glides = [];
  state.energy = 1;
  if (state.node) state.node.port.postMessage({ reset: true });
  markAll();
  placePadDot();
  renderPresetList();
  flush();
}

function renderPresetList() {
  const list = $('#preset-list');
  list.innerHTML = '';
  state.presets.forEach((p, k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'preset';
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', String(k === state.presetIndex));
    b.title = (p.description || '') + `  (key ${k + 1})`;
    b.innerHTML = `<span></span><i></i>`;
    b.firstChild.textContent = p.name;
    b.lastChild.textContent = p.category || '';
    b.addEventListener('click', () => applyPreset(k));
    list.appendChild(b);
  });
}

// ---------- mutation ----------

function mutate() {
  const amt = parseFloat($('#mut-amount').value);
  const now = performance.now();
  state.ramps = [];
  for (const id of MUTABLE) {
    const i = state.idx[id];
    const p = state.params[i];
    const cur = state.base[i];
    let next = cur;
    if (p.curve === 'stepped') {
      if (Math.random() < amt * 0.6) next = Math.random();
    } else if (p.curve === 'toggle') {
      if (Math.random() < amt * 0.3) next = cur >= 0.5 ? 0 : 1;
    } else {
      next = clamp01(cur + amt * (Math.random() * 2 - 1) * (id.endsWith('_ratio') ? 0.5 : 0.8));
    }
    if (p.curve === 'linear' || p.curve.startsWith('exp2')) {
      state.glides = state.glides.filter((g) => g.i !== i);
      state.glides.push({ i, from: cur, to: next, t0: now, ms: 450 });
    } else {
      state.base[i] = next;
      state.dirty.add(i);
    }
  }
  // Keep something audible.
  const audible = ['o1_level', 'o2_level', 'o3_level', 'ring', 'sub_level'].map((id) => state.glides.find((g) => g.i === state.idx[id])?.to ?? state.base[state.idx[id]]);
  if (audible.every((v) => v < 0.15)) {
    const i = state.idx.o1_level;
    state.glides = state.glides.filter((g) => g.i !== i);
    state.glides.push({ i, from: state.base[i], to: 0.8, t0: now, ms: 450 });
  }
  const b = $('#mutate');
  b.classList.add('flash');
  setTimeout(() => b.classList.remove('flash'), 300);
  state.presetIndex = -1;
  renderPresetList();
}

// ---------- animation of ramps and glides ----------

function tickModulation(now) {
  if ($('#evolve').checked) {
    for (const r of state.ramps) {
      const ph = ((now - state.rampT0) / 1000 / r.seconds) % 2;
      const tri = ph < 1 ? ph : 2 - ph;
      state.base[r.i] = r.a + (r.b - r.a) * tri;
      state.dirty.add(r.i);
    }
  }
  state.glides = state.glides.filter((g) => {
    const t = Math.min(1, (now - g.t0) / g.ms);
    const e = t * t * (3 - 2 * t);
    state.base[g.i] = g.from + (g.to - g.from) * e;
    state.dirty.add(g.i);
    return t < 1;
  });
}

// ---------- controls panel ----------

const SELECT = {
  o1: { title: 'osc 1 · carrier', ids: ['o1_ratio', 'o1_wave', 'o1_level'] },
  o2: { title: 'osc 2', ids: ['o2_ratio', 'o2_wave', 'o2_level'] },
  o3: { title: 'osc 3 · feedback', ids: ['o3_ratio', 'o3_wave', 'o3_level', 'fb_3'] },
  sub: { title: 'subharmonic', ids: ['sub_level', 'sub_div'] },
  ring: { title: 'ring modulator · 1 × 2', ids: ['ring'] },
  out: { title: 'output', ids: ['master'] },
};
const LABELS = { ratio: 'ratio', wave: 'wave', level: 'level', fb_3: 'feedback', sub_level: 'level', sub_div: 'divide', ring: 'level', master: 'master', pitch: 'pitch' };
const label = (id) => LABELS[id] || LABELS[id.split('_')[1]] || id;

function control(id) {
  const i = state.idx[id];
  const p = state.params[i];
  const el = document.createElement('div');
  el.className = 'ctl';
  el.dataset.i = i;
  const lab = document.createElement('label');
  lab.textContent = label(id);
  const out = document.createElement('output');
  el.append(lab, out);
  if (p.curve === 'stepped') {
    const seg = document.createElement('div');
    seg.className = 'seg';
    const steps = Math.round(p.max - p.min);
    for (let s = 0; s <= steps; s++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = id.endsWith('_wave') ? WAVES[s] : '1/' + (p.min + s);
      b.addEventListener('click', () => { setBase(id, steps ? s / steps : 0); flush(); });
      seg.appendChild(b);
    }
    el.appendChild(seg);
  } else {
    const r = document.createElement('input');
    r.type = 'range'; r.min = 0; r.max = 1; r.step = 0.0005;
    r.setAttribute('aria-label', `${SELECT[state.selected]?.title || ''} ${label(id)}`);
    r.addEventListener('input', () => { setBase(id, parseFloat(r.value)); flush(); });
    el.appendChild(r);
    lab.htmlFor = r.id = 'ctl-' + id;
  }
  return el;
}

function buildControls() {
  const sel = SELECT[state.selected];
  $('#sel-title').textContent = sel.title;
  const box = $('#sel-controls');
  box.innerHTML = '';
  sel.ids.forEach((id) => box.appendChild(control(id)));
  const g = $('#global-controls');
  if (!g.childElementCount) ['pitch', 'master'].forEach((id) => g.appendChild(control(id)));
  refreshUI();
}

function refreshUI() {
  document.querySelectorAll('.ctl').forEach((el) => {
    const i = +el.dataset.i;
    const p = state.params[i];
    el.querySelector('output').textContent = fmt(i);
    const r = el.querySelector('input[type="range"]');
    if (r && document.activeElement !== r) r.value = state.base[i];
    const seg = el.querySelector('.seg');
    if (seg) {
      const s = Math.round(real(i) - p.min);
      [...seg.children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === s)));
    }
  });
  drawPatch();
  $('#pad-read').textContent = `${fmt(state.idx.pitch)} · energy ${state.energy.toFixed(2)}`;
}

// ---------- patch view (SVG) ----------

const NODES = {
  o3: { x: 62, y: 48, label: 'OSC 3' },
  o2: { x: 62, y: 152, label: 'OSC 2' },
  o1: { x: 210, y: 100, label: 'OSC 1' },
  ring: { x: 210, y: 212, label: 'RING' },
  sub: { x: 318, y: 212, label: 'SUB' },
  out: { x: 362, y: 100, label: 'OUT' },
};
// kind: 'mod' (phase modulation / feedback, violet), 'audio' (level into OUT, phosphor), 'sync'
const CABLES = [
  { id: 'fb_3', kind: 'mod', d: 'M40 30 C 10 -6, 114 -6, 84 30', lx: 62, ly: 8 },
  { id: 'pm_3_2', kind: 'mod', d: 'M62 66 L 62 134', lx: 98, ly: 104 },
  { id: 'pm_3_1', kind: 'mod', d: 'M100 48 C 150 48, 160 80, 172 92', lx: 150, ly: 46 },
  { id: 'pm_2_1', kind: 'mod', d: 'M100 152 C 150 152, 160 120, 172 108', lx: 150, ly: 140 },
  { id: 'sync_2', kind: 'sync', d: 'M196 118 C 190 176, 130 182, 100 166', lx: 150, ly: 190 },
  { id: 'o1_level', kind: 'audio', d: 'M248 100 L 324 100', lx: 286, ly: 92 },
  { id: 'o3_level', kind: 'audio', d: 'M100 40 C 250 8, 350 30, 362 82', lx: 250, ly: 24 },
  { id: 'o2_level', kind: 'audio', d: 'M62 170 C 70 272, 404 272, 376 118', lx: 300, ly: 258 },
  { id: 'ring', kind: 'audio', d: 'M248 206 C 290 180, 310 140, 340 118', lx: 282, ly: 158 },
  { id: 'sub_level', kind: 'audio', d: 'M330 194 C 340 160, 352 140, 356 118', lx: 372, ly: 166 },
];
// Fixed signal paths (not adjustable): what feeds the ring modulator and the subharmonic.
const WIRES = ['M210 118 L 210 194', 'M100 158 C 140 176, 160 196, 172 204', 'M248 108 C 290 130, 306 170, 312 194'];

function drawPatch() {
  const svg = $('#patch');
  if (!svg.dataset.built) buildPatch(svg);
  for (const c of CABLES) {
    const i = state.idx[c.id];
    const n = c.id === 'sync_2' ? (state.base[i] >= 0.5 ? 1 : 0) : effective(i);
    const path = svg.querySelector(`[data-cable="${c.id}"]`);
    const color = c.kind === 'mod' ? 'var(--violet)' : c.kind === 'sync' ? 'var(--amber)' : 'var(--phos)';
    path.style.stroke = color;
    path.style.strokeWidth = c.kind === 'sync' ? 2 : 1 + n * 6;
    path.style.opacity = 0.18 + 0.82 * n;
    path.style.strokeDasharray = c.kind === 'sync' ? '5 5' : '';
    svg.querySelector(`[data-label="${c.id}"]`).textContent = c.id === 'sync_2' ? 'sync ' + fmt(i) : fmt(i, n);
  }
  svg.querySelectorAll('.node').forEach((g) => g.classList.toggle('sel', g.dataset.node === state.selected));
}

function buildPatch(svg) {
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  for (const d of WIRES) svg.appendChild(mk('path', { d, fill: 'none', stroke: '#24433e', 'stroke-width': 1.2, 'stroke-dasharray': '2 4' }));
  for (const c of CABLES) {
    svg.appendChild(mk('path', { d: c.d, class: 'cable', 'data-cable': c.id }));
    const hit = mk('path', { d: c.d, class: 'cable-hit', tabindex: 0, role: 'slider', 'aria-label': state.params[state.idx[c.id]].name });
    svg.appendChild(hit);
    attachCableDrag(hit, c.id);
    svg.appendChild(mk('text', { x: c.lx, y: c.ly, class: 'cable-label', 'data-label': c.id }));
  }
  for (const [key, nd] of Object.entries(NODES)) {
    const g = mk('g', { class: 'node' + (key === 'out' ? ' out' : ''), 'data-node': key, tabindex: 0, role: 'button', 'aria-label': 'Select ' + nd.label });
    g.appendChild(mk('rect', { x: nd.x - 38, y: nd.y - 18, width: 76, height: 36, rx: 8 }));
    const t = mk('text', { x: nd.x, y: nd.y });
    t.textContent = nd.label;
    g.appendChild(t);
    const pick = () => { state.selected = key; buildControls(); };
    g.addEventListener('click', pick);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    svg.appendChild(g);
  }
  svg.dataset.built = '1';
}

function attachCableDrag(el, id) {
  const i = state.idx[id];
  if (id === 'sync_2') {
    const flip = () => { setBase(id, state.base[i] >= 0.5 ? 0 : 1); flush(); };
    el.addEventListener('click', flip);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
    return;
  }
  let y0 = 0, v0 = 0;
  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture(e.pointerId);
    y0 = e.clientY; v0 = state.base[i];
    e.preventDefault();
  });
  el.addEventListener('pointermove', (e) => {
    if (!el.hasPointerCapture(e.pointerId)) return;
    setBase(id, v0 + (y0 - e.clientY) / 160);
    flush();
  });
  el.addEventListener('wheel', (e) => { e.preventDefault(); setBase(id, state.base[i] - Math.sign(e.deltaY) * 0.02); flush(); }, { passive: false });
  el.addEventListener('keydown', (e) => {
    const step = { ArrowUp: 0.02, ArrowRight: 0.02, ArrowDown: -0.02, ArrowLeft: -0.02 }[e.key];
    if (step) { e.preventDefault(); setBase(id, state.base[i] + step); flush(); }
  });
}

// ---------- XY pad ----------

function placePadDot() {
  const x = state.base[state.idx.pitch];
  const y = state.energy / 2;
  const dot = $('#pad-dot');
  dot.style.left = (x * 100) + '%';
  dot.style.top = ((1 - y) * 100) + '%';
}

function padSet(x, y) {
  setBase('pitch', x, { keepRamp: false });
  state.energy = clamp01(y) * 2;
  ENERGY_PARAMS.forEach((id) => state.dirty.add(state.idx[id]));
  placePadDot();
  flush();
}

function initPad() {
  const pad = $('#pad');
  const at = (e) => {
    const r = pad.getBoundingClientRect();
    padSet(clamp01((e.clientX - r.left) / r.width), 1 - clamp01((e.clientY - r.top) / r.height));
  };
  pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); at(e); });
  pad.addEventListener('pointermove', (e) => { if (pad.hasPointerCapture(e.pointerId)) at(e); });
  pad.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, 0.02], ArrowDown: [0, -0.02] }[e.key];
    if (d) { e.preventDefault(); padSet(clamp01(state.base[state.idx.pitch] + d[0]), clamp01(state.energy / 2 + d[1])); }
  });
}

// ---------- audio ----------

async function start() {
  if (!state.ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !('audioWorklet' in AC.prototype)) throw new Error('This browser has no AudioWorklet support.');
    state.ctx = new AC({ latencyHint: 'interactive' });
    await state.ctx.audioWorklet.addModule('worklet.js');
    state.node = new AudioWorkletNode(state.ctx, 'disclosure', { numberOfInputs: 0, outputChannelCount: [2] });
    const ready = new Promise((res) => {
      state.node.port.onmessage = (e) => {
        if (e.data.ready) res();
        if (e.data.rec) state.recChunks.push(e.data.rec);
      };
    });
    state.node.port.postMessage({ wasm: state.wasmBytes.slice(0) });
    state.gain = state.ctx.createGain();
    state.gain.gain.value = 0;
    state.analyser = state.ctx.createAnalyser();
    state.analyser.fftSize = 4096;
    state.analyser.smoothingTimeConstant = 0;
    state.node.connect(state.gain).connect(state.ctx.destination);
    state.node.connect(state.analyser);
    await ready;
    markAll();
    flush();
  }
  if (state.ctx.state !== 'running') await state.ctx.resume();
  const t = state.ctx.currentTime;
  state.gain.gain.cancelScheduledValues(t);
  state.gain.gain.setTargetAtTime(0.9, t, 0.02);
  state.running = true;
  $('#power').setAttribute('aria-pressed', 'true');
  $('#power').lastChild.textContent = 'Stop';
  $('#hint').hidden = true;
  setStatus(`running · ${state.ctx.sampleRate / 1000} kHz · fixed-point core in WebAssembly`);
}

async function stop() {
  if (!state.ctx) return;
  if (state.recording) stopRecording();
  const t = state.ctx.currentTime;
  state.gain.gain.setTargetAtTime(0, t, 0.02);
  state.running = false;
  $('#power').setAttribute('aria-pressed', 'false');
  $('#power').lastChild.textContent = 'Start';
  setTimeout(() => { if (!state.running) state.ctx.suspend(); }, 150);
  setStatus('stopped');
}

function setStatus(s, err = false) {
  const el = $('#status');
  el.textContent = s;
  el.classList.toggle('err', err);
}

// ---------- recording to WAV ----------

function startRecording() {
  if (!state.running) return;
  state.recChunks = [];
  state.recording = true;
  state.recStart = performance.now();
  state.node.port.postMessage({ record: true });
  $('#record').setAttribute('aria-pressed', 'true');
  $('#record').textContent = 'Stop rec';
}

function stopRecording() {
  state.recording = false;
  state.node.port.postMessage({ record: false });
  $('#record').setAttribute('aria-pressed', 'false');
  $('#record').textContent = 'Record';
  // The worklet flushes its last chunk on the next message turn.
  setTimeout(saveWav, 120);
}

function saveWav() {
  const len = state.recChunks.reduce((a, c) => a + c.length, 0);
  if (!len) return;
  const sr = state.ctx.sampleRate;
  const buf = new ArrayBuffer(44 + len * 2);
  const v = new DataView(buf);
  const str = (o, s) => [...s].forEach((ch, k) => v.setUint8(o + k, ch.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + len * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, len * 2, true);
  let o = 44;
  for (const c of state.recChunks) for (const s of c) { v.setInt16(o, Math.max(-32767, Math.min(32767, Math.round(s * 32768))), true); o += 2; }
  const name = (state.presets[state.presetIndex]?.name || 'mutation').toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  a.download = `disclosure_${name}.wav`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  setStatus(`saved ${a.download} · ${(len / sr).toFixed(1)} s`);
}

// ---------- visualizers ----------

const viz = { spec: null, scope: null, phase: null, time: null, freq: null };

function fitCanvas(c) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const r = c.getBoundingClientRect();
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (c.width !== w || c.height !== h) {
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = '#050d0c';
    g.fillRect(0, 0, w, h);
  }
}

function initViz() {
  viz.spec = $('#spectro'); viz.scope = $('#scope'); viz.phase = $('#phase');
  const ro = new ResizeObserver(() => [viz.spec, viz.scope, viz.phase].forEach(fitCanvas));
  [viz.spec, viz.scope, viz.phase].forEach((c) => ro.observe(c));
}

function heat(v) { // 0..1 -> dark teal, phosphor, white
  const r = Math.round(255 * Math.max(0, v * 2.2 - 1.2));
  const g = Math.round(255 * Math.min(1, v * 1.25));
  const b = Math.round(255 * Math.min(1, 0.18 + v * 0.7));
  return `rgb(${Math.min(255, r + 10)},${g},${Math.round(b * 0.85)})`;
}

function drawViz() {
  const an = state.analyser;
  if (!an || !state.running) return;
  if (!viz.time) { viz.time = new Float32Array(an.fftSize); viz.freq = new Float32Array(an.frequencyBinCount); }
  an.getFloatTimeDomainData(viz.time);
  an.getFloatFrequencyData(viz.freq);
  const sr = state.ctx.sampleRate;

  // Spectrogram: scroll left, new column on the right, log frequency 20 Hz – 20 kHz.
  {
    const c = viz.spec, g = c.getContext('2d'), w = c.width, h = c.height, step = 2;
    g.drawImage(c, step, 0, w - step, h, 0, 0, w - step, h);
    const bins = viz.freq.length, lo = Math.log(20), hi = Math.log(Math.min(20000, sr / 2));
    for (let y = 0; y < h; y += 2) {
      const f = Math.exp(hi - (y / h) * (hi - lo));
      const b = Math.min(bins - 1, Math.round(f / (sr / 2) * bins));
      const db = viz.freq[b];
      g.fillStyle = heat(clamp01((db + 115) / 100));
      g.fillRect(w - step, y, step, 2);
    }
  }
  // Oscilloscope with a rising zero-crossing trigger.
  {
    const c = viz.scope, g = c.getContext('2d'), w = c.width, h = c.height, x = viz.time;
    g.fillStyle = '#050d0c'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#12302b'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    let t0 = 0;
    for (let k = 1; k < x.length / 2; k++) if (x[k - 1] < 0 && x[k] >= 0) { t0 = k; break; }
    const span = Math.min(x.length - t0, Math.round(sr * 0.02));
    g.strokeStyle = '#7dffc4'; g.lineWidth = Math.max(1, w / 400); g.shadowColor = '#7dffc4'; g.shadowBlur = 6;
    g.beginPath();
    for (let k = 0; k < span; k++) {
      const px = (k / span) * w, py = h / 2 - x[t0 + k] * h * 0.45;
      k ? g.lineTo(px, py) : g.moveTo(px, py);
    }
    g.stroke(); g.shadowBlur = 0;
  }
  // Phase portrait: x[n] against x[n − d], d = a quarter of the pitch period, fading trails.
  {
    const c = viz.phase, g = c.getContext('2d'), w = c.width, h = c.height, x = viz.time;
    g.fillStyle = 'rgba(5,13,12,0.25)'; g.fillRect(0, 0, w, h);
    const hz = Math.max(16, real(state.idx.pitch));
    const d = Math.max(1, Math.min(x.length >> 2, Math.round(sr / hz / 4)));
    const s = Math.min(w, h) * 0.42;
    g.strokeStyle = 'rgba(199,155,255,0.35)'; g.lineWidth = Math.max(1, w / 500);
    g.beginPath();
    const end = Math.min(x.length, d + Math.round(sr * 0.05));
    for (let k = d; k < end; k++) {
      const px = w / 2 + x[k] * s, py = h / 2 - x[k - d] * s;
      k === d ? g.moveTo(px, py) : g.lineTo(px, py);
    }
    g.stroke();
  }
}

// ---------- main loop and wiring ----------

function frame(now) {
  tickModulation(now);
  flush();
  drawViz();
  if (state.recording && now - state.recStart > 60000) stopRecording();
  requestAnimationFrame(frame);
}

function wire() {
  $('#power').addEventListener('click', async () => {
    try { state.running ? await stop() : await start(); } catch (err) { setStatus(err.message, true); }
  });
  $('#mutate').addEventListener('click', mutate);
  $('#record').addEventListener('click', () => (state.recording ? stopRecording() : startRecording()));
  $('#evolve').addEventListener('change', () => { state.rampT0 = performance.now(); });
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, button, [role="slider"], .node') && e.key !== 'm' && e.key !== 'M') {
      if (e.key === ' ' || e.key.startsWith('Arrow') || e.key === 'Enter') return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ') { e.preventDefault(); $('#power').click(); }
    else if (e.key === 'm' || e.key === 'M') mutate();
    else if (e.key === 'r' || e.key === 'R') $('#record').click();
    else if (/^[1-9]$/.test(e.key)) applyPreset(+e.key - 1);
  });
}

async function boot() {
  try {
    const [wasm, idx] = await Promise.all([
      fetch('disclosure.wasm').then((r) => { if (!r.ok) throw new Error('disclosure.wasm not found'); return r.arrayBuffer(); }),
      fetch('presets/index.json').then((r) => r.json()),
    ]);
    state.wasmBytes = wasm;
    const { instance } = await WebAssembly.instantiate(wasm, {});
    state.conv = instance.exports;
    state.conv.dz_init(48000);
    const n = state.conv.dz_params_json();
    state.params = JSON.parse(new TextDecoder().decode(new Uint8Array(state.conv.memory.buffer, state.conv.dz_params_json_ptr(), n)));
    state.params.forEach((p, i) => { state.idx[p.id] = i; state.base[i] = norm(i, p.default); });
    state.presets = await Promise.all(idx.map((f) => fetch('presets/' + f).then((r) => r.json())));
    wire();
    initPad();
    initViz();
    buildControls();
    applyPreset(0);
    setStatus(`ready · ${state.params.length} parameters · ${state.presets.length} presets`);
    requestAnimationFrame(frame);
  } catch (err) {
    setStatus('could not load: ' + err.message, true);
    throw err;
  }
}

// Read-only handle for automated tests (tools/test_web.mjs).
window.__disclosure = state;

boot();

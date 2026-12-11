/* Six-Pot Synth: board drawing, controls and audio set-up.
 * The DSP and the circuit formulas are in synth-worklet.js, loaded before this file so the readouts use the same maths. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const $ = (s) => document.querySelector(s);
  const svg = $('#board');

  /* ---------- state ---------- */
  const DEF = { pitch: 0.5, cutoff: 0.5, res: 0.25, rate: 0.5, depth: 0.2, volume: 0.4,
                power: 0, bp: 0, drive: 0, low: 0, octDown: 0, resRevA: 0 };
  const KEY = 'six-pot-synth.v1';
  const state = Object.assign({}, DEF);
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    for (const k in DEF) if (typeof saved[k] === 'number' && isFinite(saved[k])) state[k] = Math.min(1, Math.max(0, saved[k]));
  } catch (e) { /* private mode */ }
  state.power = 0;   // audio needs a click first; never start already on
  let saveT = 0;
  const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }, 300); };

  /* ---------- geometry (mm, origin at the centre mounting hole H1, y down, from the KiCad board) ---------- */
  const POTS = {
    pitch:  { ref: 'RV1', name: 'PITCH',     x: 21.35,  y: -36.98 },
    cutoff: { ref: 'RV4', name: 'CUTOFF',    x: -21.35, y: -36.98 },
    res:    { ref: 'RV5', name: 'RESONANCE', x: -42.7,  y: 0 },
    volume: { ref: 'RV6', name: 'VOLUME',    x: -21.35, y: 36.98 },
    rate:   { ref: 'RV2', name: 'LFO RATE',  x: 21.35,  y: 36.98 },
    depth:  { ref: 'RV3', name: 'LFO DEPTH', x: 42.7,   y: 0 },
  };
  // Slide switches: pushed toward pot `a` selects aLabel (param = aVal), toward `b` selects bLabel.
  const SWITCHES = [
    { ref: 'SW4', name: 'RANGE',  x: 0,      y: -41.45, param: 'low',     a: 'pitch',  aLabel: 'FULL',  aVal: 0, b: 'cutoff', bLabel: 'LOW',    bVal: 1 },
    { ref: 'SW2', name: 'LP/BP',  x: -35.85, y: -20.7,  param: 'bp',      a: 'cutoff', aLabel: 'LP',    aVal: 0, b: 'res',    bLabel: 'BP',     bVal: 1 },
    { ref: 'SW3', name: 'DRIVE',  x: -35.85, y: 20.7,   param: 'drive',   a: 'res',    aLabel: 'CLEAN', aVal: 0, b: 'volume', bLabel: 'DRIVE',  bVal: 1 },
    { ref: 'SW1', name: 'POWER',  x: 35.85,  y: 20.7,   param: 'power',   a: 'rate',   aLabel: 'ON',    aVal: 1, b: 'depth',  bLabel: 'OFF',    bVal: 0 },
    { ref: 'SW5', name: 'OCTAVE', x: 35.85,  y: -20.7,  param: 'octDown', a: 'depth',  aLabel: 'OCT DN', aVal: 1, b: 'pitch', bLabel: 'NORM',   bVal: 0 },
  ];

  const el = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  const text = (str, x, y, size, rot, parent, cls) => {
    const t = el('text', { x, y, 'font-size': size, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: cls || 'silk' }, parent);
    if (rot) t.setAttribute('transform', `rotate(${rot} ${x} ${y})`);
    t.textContent = str;
    return t;
  };
  const upright = (deg) => { let d = ((deg % 360) + 540) % 360 - 180; if (d > 90) d -= 180; if (d <= -90) d += 180; return d; };

  /* ---------- board ---------- */
  const defs = el('defs', {}, svg);
  defs.innerHTML = `
    <radialGradient id="mask" cx="40%" cy="35%" r="75%">
      <stop offset="0" stop-color="#5b3590"/><stop offset=".65" stop-color="#43246f"/><stop offset="1" stop-color="#341b58"/>
    </radialGradient>
    <radialGradient id="wheelG" cx="45%" cy="40%" r="60%">
      <stop offset="0" stop-color="#3a3a40"/><stop offset=".8" stop-color="#1d1d21"/><stop offset="1" stop-color="#121215"/>
    </radialGradient>
    <linearGradient id="hal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#eceef1"/><stop offset=".5" stop-color="#b8bcc3"/><stop offset="1" stop-color="#d8dbe0"/>
    </linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="1.6" stdDeviation="1.8" flood-color="#000" flood-opacity=".55"/></filter>
    <filter id="glow" x="-200%" y="-200%" width="500%" height="500%"><feGaussianBlur stdDeviation="1.1"/></filter>`;

  // Flat-topped hexagon, corner radius 50.2 mm, 8 mm fillets (98 x 87 mm board).
  function hexPath(R, f) {
    const P = [];
    for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i; P.push([R * Math.cos(a), R * Math.sin(a)]); }
    const d = f / Math.tan(Math.PI / 3);
    let s = '';
    for (let i = 0; i < 6; i++) {
      const c = P[i], p = P[(i + 5) % 6], n = P[(i + 1) % 6];
      const u = (q) => { const dx = q[0] - c[0], dy = q[1] - c[1], l = Math.hypot(dx, dy); return [c[0] + dx / l * d, c[1] + dy / l * d]; };
      const a = u(p), b = u(n);
      s += (i ? 'L' : 'M') + a[0].toFixed(3) + ' ' + a[1].toFixed(3) + ` A${f} ${f} 0 0 1 ` + b[0].toFixed(3) + ' ' + b[1].toFixed(3);
    }
    return s + 'Z';
  }
  const boardG = el('g', { filter: 'url(#shadow)' }, svg);
  el('path', { d: hexPath(50.2, 8), fill: 'url(#mask)', stroke: '#2a1546', 'stroke-width': .4 }, boardG);
  el('path', { d: hexPath(48.6, 7), fill: 'none', stroke: '#6a44a2', 'stroke-width': .25, opacity: .55 }, svg);

  // Faint inner hexagon, a nod to the golden hexagons on the case roof.
  el('path', { d: hexPath(29.4, 3), fill: 'none', stroke: '#b893ff', 'stroke-width': .25, opacity: .16 }, svg);
  el('path', { d: hexPath(18.2, 2), fill: 'none', stroke: '#b893ff', 'stroke-width': .25, opacity: .1, transform: 'rotate(30)' }, svg);

  // H1 mounting hole and board text.
  el('circle', { cx: 0, cy: 0, r: 3.1, fill: 'url(#hal)' }, svg);
  el('circle', { cx: 0, cy: 0, r: 1.6, fill: '#0d0b11' }, svg);
  text('six-pot-synth', 0, 9.5, 2.6, 0, svg);
  text('Rev A', 0, 13, 1.9, 0, svg).setAttribute('opacity', '.8');

  // Bottom edge: J1 headphone jack, J2 USB-C, the red power LED D4 and the green charge LED D3.
  const io = el('g', {}, svg);
  el('rect', { x: -9.6, y: 34.6, width: 6, height: 11.6, rx: .6, fill: '#2a2a2f', stroke: '#111', 'stroke-width': .25 }, io);
  el('rect', { x: -8.9, y: 43.8, width: 4.6, height: 2.6, rx: .5, fill: '#1a1a1d' }, io);
  el('circle', { cx: -6.6, cy: 45.1, r: 1.25, fill: '#050506' }, io);
  text('PHONES', -12.2, 38.6, 1.7, -90, svg);
  el('rect', { x: 0, y: 36.6, width: 9, height: 7.4, rx: .7, fill: 'url(#hal)', stroke: '#7d8188', 'stroke-width': .25 }, io);
  el('rect', { x: 1.1, y: 42.4, width: 6.8, height: 1.9, rx: .95, fill: '#202024' }, io);
  text('USB-C', 4.5, 34.6, 1.7, 0, svg);
  el('rect', { x: 10.7, y: 39.75, width: 1.6, height: .8, fill: '#b04038', rx: .1 }, io);
  el('rect', { x: 10.8, y: 41.42, width: 2, height: 1.25, fill: '#2d7a48', rx: .1 }, io);
  const ledRed = el('circle', { cx: 11.5, cy: 40.15, r: 1.9, fill: 'var(--red)', filter: 'url(#glow)', class: 'led-red', opacity: 0 }, svg);
  el('circle', { cx: 11.8, cy: 42.05, r: 1.9, fill: 'var(--green)', filter: 'url(#glow)', opacity: 0 }, svg);
  text('PWR', 11.4, 38.4, 1.3, 0, svg);   // the LFO RATE wheel covers the CHG label, as on the real board

  /* ---------- wheels ---------- */
  const SWEEP = 270;
  const arcPath = (r, a0, a1) => {
    const p = (a) => [r * Math.sin(a * Math.PI / 180), -r * Math.cos(a * Math.PI / 180)];
    const [x0, y0] = p(a0), [x1, y1] = p(a1);
    return `M${x0.toFixed(3)} ${y0.toFixed(3)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(3)} ${y1.toFixed(3)}`;
  };
  const wheels = {};
  for (const id in POTS) {
    const p = POTS[id];
    const g = el('g', { class: 'wheel', tabindex: 0, role: 'slider', 'aria-label': p.name, 'aria-valuemin': 0, 'aria-valuemax': 100,
                        transform: `translate(${p.x} ${p.y})` }, svg);
    // Label on the board, inward of the pot.
    const L = Math.hypot(p.x, p.y), ux = p.x / L, uy = p.y / L;
    const ang = Math.atan2(p.y, p.x) * 180 / Math.PI + 90;
    text(p.name, -ux * 12.3, -uy * 12.3, 2.5, upright(ang), g);
    el('circle', { r: 8.6, class: 'ring' }, g);
    el('path', { d: arcPath(8.6, -SWEEP / 2, SWEEP / 2), stroke: '#ffffff', 'stroke-opacity': .12, 'stroke-width': .7, fill: 'none', 'stroke-linecap': 'round' }, g);
    const arc = el('path', { stroke: 'var(--accent)', 'stroke-width': .7, fill: 'none', 'stroke-linecap': 'round' }, g);
    // Pads of the pot's three legs and its two mounting tabs (HAL silver), then the thumbwheel.
    const rot = el('g', {}, g);
    el('circle', { r: 7.1, fill: 'url(#wheelG)', stroke: '#0a0a0c', 'stroke-width': .3 }, rot);
    const kn = el('g', { stroke: '#4a4a52', 'stroke-width': .32 }, rot);
    for (let i = 0; i < 48; i++) {
      const a = i / 48 * Math.PI * 2;
      el('line', { x1: 6.25 * Math.cos(a), y1: 6.25 * Math.sin(a), x2: 7.0 * Math.cos(a), y2: 7.0 * Math.sin(a) }, kn);
    }
    el('circle', { r: 4.4, fill: 'none', stroke: '#2c2c32', 'stroke-width': .35 }, rot);
    el('circle', { r: 1.5, fill: '#2b2b31', stroke: '#3a3a42', 'stroke-width': .25 }, rot);
    el('line', { x1: 0, y1: -1.9, x2: 0, y2: -5.9, stroke: '#f4efe4', 'stroke-width': .75, 'stroke-linecap': 'round' }, rot);
    const val = text('', 0, 10.6, 2.3, 0, g, 'val');
    wheels[id] = { g, arc, rot, val };
    attachWheel(id, g);
  }

  function potText(id) {
    const v = state[id];
    switch (id) {
      case 'pitch': return fmtHz(vcoHz(pitchVolts(v), state.octDown));
      case 'cutoff': return fmtHz(cutoffHz(cutoffCV(v, state.low, 5.91)));
      case 'res': return '+' + resPeakDb(v, state.resRevA).toFixed(1) + ' dB';
      case 'rate': return interp(RATE_PTS, v, true).toFixed(2) + ' Hz';
      default: return Math.round(v * 100) + ' %';
    }
  }
  function fmtHz(f) { return f >= 1000 ? (f / 1000).toFixed(2) + ' kHz' : Math.round(f) + ' Hz'; }

  function drawWheel(id) {
    const w = wheels[id], v = state[id];
    const a = -SWEEP / 2 + SWEEP * v;
    w.rot.setAttribute('transform', `rotate(${a.toFixed(2)})`);
    w.arc.setAttribute('d', v > 0.002 ? arcPath(8.6, -SWEEP / 2, a) : '');
    const pct = Math.round(v * 100);
    w.g.setAttribute('aria-valuenow', pct);
    w.g.setAttribute('aria-valuetext', `${pct} %, ${potText(id)}`);
    w.val.textContent = pct + ' %';
  }

  function attachWheel(id, g) {
    let startY = 0, startX = 0, startV = 0, showT = 0;
    const show = () => { g.classList.add('show'); clearTimeout(showT); showT = setTimeout(() => g.classList.remove('show'), 900); };
    g.addEventListener('pointerdown', (e) => {
      e.preventDefault(); g.focus({ preventScroll: true });
      g.setPointerCapture(e.pointerId);
      startY = e.clientY; startX = e.clientX; startV = state[id];
    });
    g.addEventListener('pointermove', (e) => {
      if (!g.hasPointerCapture(e.pointerId)) return;
      const k = e.shiftKey ? 1 / 900 : 1 / 220;
      setParam(id, startV + ((startY - e.clientY) + (e.clientX - startX) * 0.5) * k);
      show();
    });
    g.addEventListener('wheel', (e) => {
      e.preventDefault();
      const d = Math.sign(e.deltaY) * (e.shiftKey ? 0.004 : 0.025);
      setParam(id, state[id] - d); show();
    }, { passive: false });
    g.addEventListener('dblclick', () => { setParam(id, DEF[id]); show(); });
    g.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 0.002 : 0.01;
      const map = { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: 0.1, PageDown: -0.1 };
      if (e.key in map) setParam(id, state[id] + map[e.key]);
      else if (e.key === 'Home') setParam(id, 0);
      else if (e.key === 'End') setParam(id, 1);
      else return;
      e.preventDefault(); show();
    });
  }

  /* ---------- slide switches ---------- */
  const switches = {};
  for (const s of SWITCHES) {
    const phi = Math.atan2(s.y, s.x) * 180 / Math.PI;
    const r = phi - 90;                                       // local +y points out of the board edge
    const tx = [Math.cos(r * Math.PI / 180), Math.sin(r * Math.PI / 180)];
    const pa = POTS[s.a];
    const dirA = Math.sign((pa.x - s.x) * tx[0] + (pa.y - s.y) * tx[1]);   // +1: pot a lies along local +x
    const g = el('g', { class: 'sw', tabindex: 0, role: 'switch', 'aria-label': s.name }, svg);
    const body = el('g', { transform: `translate(${s.x} ${s.y}) rotate(${r})` }, g);
    el('rect', { x: -4.6, y: -1.9, width: 9.2, height: 3.8, rx: .35, fill: 'url(#hal)', stroke: '#6f737a', 'stroke-width': .25, class: 'body' }, body);
    el('rect', { x: -3.6, y: -1.2, width: 7.2, height: 2.4, rx: .3, fill: '#2a2a2f' }, body);
    const slider = el('g', { class: 'slider' }, body);
    el('rect', { x: -1.2, y: -1.0, width: 2.4, height: 2.0, rx: .25, fill: '#141416' }, slider);
    el('rect', { x: -.8, y: 1.0, width: 1.6, height: 2.6, rx: .3, fill: '#141416', stroke: '#3c3c44', 'stroke-width': .2 }, slider);
    // Big invisible hit area, so the small part is easy to click.
    el('rect', { x: -6, y: -3.5, width: 12, height: 8, fill: 'transparent' }, body);
    // Silkscreen: switch name inward, positions at the ends, readable from the outside of the board.
    const inward = (d) => [s.x - Math.cos(phi * Math.PI / 180) * d, s.y - Math.sin(phi * Math.PI / 180) * d];
    const tr = upright(r);
    const [nx, ny] = inward(6.6);
    text(s.name, nx, ny, 2.1, tr, g);
    const posTxt = {};
    for (const side of ['a', 'b']) {
      const sign = side === 'a' ? dirA : -dirA;
      const [bx, by] = inward(3.6);
      const px = bx + tx[0] * sign * 4.6, py = by + tx[1] * sign * 4.6;
      posTxt[side] = text(s[side + 'Label'], px, py, 1.9, tr, g, 'pos');
    }
    switches[s.param] = { s, slider, posTxt, dirA, g };
    const flip = () => setParam(s.param, state[s.param] === s.aVal ? s.bVal : s.aVal);
    g.addEventListener('click', flip);
    g.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); } });
  }

  function drawSwitch(param) {
    const w = switches[param]; if (!w) return;
    const atA = state[param] === w.s.aVal;
    const off = (atA ? w.dirA : -w.dirA) * 1.25;
    w.slider.setAttribute('transform', `translate(${off} 0)`);
    w.posTxt.a.classList.toggle('on', atA);
    w.posTxt.b.classList.toggle('on', !atA);
    w.g.setAttribute('aria-checked', String(param === 'power' ? !!state.power : !atA));
    w.g.setAttribute('aria-label', `${w.s.name}: ${atA ? w.s.aLabel : w.s.bLabel}`);
  }

  /* ---------- panel ---------- */
  const LIST = [['pitch', 'Pitch'], ['cutoff', 'Cutoff'], ['res', 'Resonance'], ['volume', 'Volume'], ['rate', 'LFO rate'], ['depth', 'LFO depth'],
                ['bp', 'Filter'], ['drive', 'Drive'], ['low', 'Range'], ['octDown', 'Octave']];
  const listEls = {};
  for (const [k, label] of LIST) {
    const row = document.createElement('div'); row.className = 'row';
    row.innerHTML = '<span></span><span></span>';
    row.firstChild.textContent = label;
    $('#list').appendChild(row); listEls[k] = row.lastChild;
  }
  function drawPanel() {
    for (const k in POTS) listEls[k].textContent = Math.round(state[k] * 100) + ' %';
    listEls.bp.textContent = state.bp ? 'BP' : 'LP';
    listEls.drive.textContent = state.drive ? 'Drive' : 'Clean';
    listEls.low.textContent = state.low ? 'Low' : 'Full';
    listEls.octDown.textContent = state.octDown ? 'Oct down' : 'Normal';
    $('#r-vco').textContent = potText('pitch');
    $('#r-fc').textContent = potText('cutoff');
    $('#r-res').textContent = potText('res');
    $('#r-lfo').textContent = potText('rate');
    const on = !!state.power;
    $('#power').setAttribute('aria-pressed', String(on));
    ledRed.setAttribute('opacity', on ? 0.95 : 0);
  }

  /* ---------- RESONANCE circuit: the proposed even curve or Rev A as built ---------- */
  const variantInputs = document.querySelectorAll('input[name="resvar"]');
  function drawVariant() { variantInputs.forEach((i) => { i.checked = Number(i.value) === state.resRevA; }); }
  variantInputs.forEach((i) => i.addEventListener('change', () => { if (i.checked) setParam('resRevA', Number(i.value)); }));

  /* ---------- params ---------- */
  function setParam(k, v) {
    v = Math.min(1, Math.max(0, +v));
    if (state[k] === v && k !== 'power') return;
    state[k] = v;
    if (k in POTS) drawWheel(k); else drawSwitch(k);
    if (k === 'octDown') drawWheel('pitch');
    if (k === 'low') drawWheel('cutoff');
    if (k === 'resRevA') { drawWheel('res'); drawVariant(); }
    drawPanel();
    if (node) node.port.postMessage({ set: { [k]: v } });
    if (k === 'power') powerChanged();
    save();
  }

  /* ---------- audio ---------- */
  let ctx = null, node = null, analyser = null, starting = null, offT = 0;
  async function startAudio() {
    if (node) return;
    if (starting) return starting;
    starting = (async () => {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || !(AC.prototype && 'audioWorklet' in AC.prototype)) throw new Error('This browser has no AudioWorklet support.');
      ctx = new AC({ latencyHint: 'interactive' });
      await ctx.audioWorklet.addModule('synth-worklet.js');
      node = new AudioWorkletNode(ctx, 'six-pot-synth', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
      const set = {}; for (const k in DEF) set[k] = state[k];
      node.port.postMessage({ set });
      node.port.onmessage = (e) => meter(e.data);
      analyser = ctx.createAnalyser(); analyser.fftSize = 4096; analyser.smoothingTimeConstant = 0;
      node.connect(analyser); analyser.connect(ctx.destination);
    })();
    try { await starting; } finally { starting = null; }
  }

  async function powerChanged() {
    clearTimeout(offT);
    $('#hint').classList.toggle('gone', !!state.power);
    if (state.power) {
      try {
        await startAudio();
        if (ctx.state !== 'running') await ctx.resume();
        node.port.postMessage({ set: { power: 1 } });
        requestAnimationFrame(drawScope);
      } catch (err) {
        $('#hint').textContent = 'Sound could not start: ' + err.message;
        $('#hint').classList.remove('gone');
        state.power = 0; drawSwitch('power'); drawPanel();
      }
    } else if (ctx) {
      offT = setTimeout(() => { if (!state.power) ctx.suspend(); }, 400);   // after the fade-out ramp
    }
  }
  $('#power').addEventListener('click', () => setParam('power', state.power ? 0 : 1));
  document.addEventListener('keydown', (e) => {
    if (e.target.closest && e.target.closest('.wheel, .sw, button, summary')) return;
    if (e.key === ' ') { e.preventDefault(); setParam('power', state.power ? 0 : 1); }
  });

  /* ---------- meter and scope ---------- */
  const meterEl = $('#meter'), clipEl = $('#clip');
  let clipT = 0;
  function meter(d) {
    if (!d || typeof d.peak !== 'number') return;
    const pk = state.power ? d.peak : 0;
    meterEl.style.width = Math.min(100, pk / 0.8 * 100).toFixed(1) + '%';
    meterEl.className = pk > 0.78 ? 'over' : pk > 0.6 ? 'hot' : '';
    // The headphone amp clips about 4.1 V at AMP_OUT, which is 0.8 of full scale here.
    if (pk > 0.78) { clipEl.classList.add('on'); clearTimeout(clipT); clipT = setTimeout(() => clipEl.classList.remove('on'), 350); }
  }

  const cv = $('#scope'), g2 = cv.getContext('2d');
  let buf = null;
  function grid() {
    const W = cv.width, H = cv.height;
    g2.fillStyle = '#0d0b11'; g2.fillRect(0, 0, W, H);
    g2.strokeStyle = 'rgba(255,255,255,.06)'; g2.lineWidth = 1;
    g2.beginPath();
    for (let i = 1; i < 8; i++) { const x = Math.round(W * i / 8) + .5; g2.moveTo(x, 0); g2.lineTo(x, H); }
    for (let i = 1; i < 4; i++) { const y = Math.round(H * i / 4) + .5; g2.moveTo(0, y); g2.lineTo(W, y); }
    g2.stroke();
    g2.fillStyle = 'rgba(255,255,255,.35)'; g2.font = '12px ui-monospace, Menlo, monospace';
    g2.fillText('HP out', 10, 18);
  }
  function drawScope() {
    grid();
    if (!state.power || !analyser) return;
    const W = cv.width, H = cv.height, N = analyser.fftSize;
    if (!buf || buf.length !== N) buf = new Float32Array(N);
    analyser.getFloatTimeDomainData(buf);
    // Show about 4 cycles of the oscillator, triggered on a rising zero crossing.
    const f = vcoHz(pitchVolts(state.pitch), state.octDown);
    const span = Math.min(N / 2, Math.max(64, Math.round(4 * ctx.sampleRate / f)));
    let t0 = 0;
    for (let i = 1; i < N - span; i++) if (buf[i - 1] < 0 && buf[i] >= 0) { t0 = i; break; }
    g2.strokeStyle = '#7ef0a4'; g2.lineWidth = 2; g2.lineJoin = 'round';
    g2.shadowColor = 'rgba(126,240,164,.5)'; g2.shadowBlur = 6;
    g2.beginPath();
    for (let i = 0; i < span; i++) {
      const x = i / (span - 1) * W, y = H / 2 - buf[t0 + i] * (H / 2) / 0.9;
      i ? g2.lineTo(x, y) : g2.moveTo(x, y);
    }
    g2.stroke(); g2.shadowBlur = 0;
    requestAnimationFrame(drawScope);
  }

  /* ---------- go ---------- */
  for (const id in POTS) drawWheel(id);
  for (const s of SWITCHES) drawSwitch(s.param);
  drawPanel(); drawVariant(); grid();
  window.addEventListener('pagehide', () => { if (ctx) ctx.close(); });
})();

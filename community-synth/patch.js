// The patch-puzzle editor (an SVG modular synth you wire with taps or drags) and the scope drawing
// used on the result screen.

import { MODULES } from './supabase/functions/_shared/questions.js';

const NS = 'http://www.w3.org/2000/svg';
const W = 360, PAD = 6, GAP = 8, COL = (W - 2 * PAD - GAP) / 2, ROW = 104, RGAP = 10;
const LAYOUT = [['lfo', 'env'], ['noise', 'vco'], ['vcf', 'vca'], ['out']];
const CABLE_COLORS = ['--cable-1', '--cable-2', '--cable-3', '--cable-4', '--cable-5'];

const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
};

function layout() {
  const jacks = {};
  const boxes = [];
  LAYOUT.forEach((row, r) => {
    row.forEach((id, c) => {
      const m = MODULES.find((x) => x.id === id);
      const full = row.length === 1;
      const box = { m, x: PAD + c * (COL + GAP), y: PAD + r * (ROW + RGAP), w: full ? W - 2 * PAD : COL, h: ROW };
      boxes.push(box);
      const list = [...m.ins.map((j) => ({ j, dir: 'in' })), ...m.outs.map((j) => ({ j, dir: 'out' }))];
      const span = full ? 120 : box.w;
      list.forEach((it, i) => {
        jacks[m.id + '.' + it.j] = { id: m.id + '.' + it.j, mod: m, port: it.j, dir: it.dir,
          x: box.x + span * (i + 1) / (list.length + 1), y: box.y + box.h - 26 };
      });
    });
  });
  const height = PAD + 3 * (ROW + RGAP) + ROW + PAD;
  return { jacks, boxes, height };
}

const jackName = (j) => `${j.mod.name} ${j.port.toUpperCase()} ${j.dir === 'in' ? 'input' : 'output'}`;

export function createPatchEditor(host, { cables = [], onChange = () => {} } = {}) {
  const { jacks, boxes, height } = layout();
  let state = cables.filter(([a, b]) => jacks[a] && jacks[b]).map((c) => [...c]);
  let selected = null;

  host.innerHTML = '';
  host.classList.add('patch');
  const svg = el('svg', { viewBox: `0 0 ${W} ${height}`, role: 'group', 'aria-label': 'Modular synth patch' }, host);
  const status = document.createElement('div');
  status.className = 'patch-bar';
  status.innerHTML = '<span aria-live="polite"></span><button type="button" class="btn">Clear cables</button>';
  host.appendChild(status);
  const say = (t) => { status.querySelector('span').textContent = t; };
  status.querySelector('button').addEventListener('click', () => { state = []; selected = null; draw(); onChange(get()); say('All cables removed.'); });

  // modules
  for (const b of boxes) {
    const g = el('g', { class: 'mod' }, svg);
    el('rect', { x: b.x, y: b.y, width: b.w, height: b.h, rx: 10 }, g);
    el('text', { x: b.x + 10, y: b.y + 20, class: 'name' }, g).textContent = b.m.name;
    el('text', { x: b.x + 10, y: b.y + 35, class: 'note' }, g).textContent = b.m.note;
    if (b.m.id === 'out') {
      const sx = b.x + b.w - 70, sy = b.y + b.h / 2 + 4;
      el('path', { d: `M${sx} ${sy - 9}h10l14-12v42l-14-12h-10z`, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, opacity: .6 }, g);
      el('path', { d: `M${sx + 32} ${sy - 12}q10 12 0 24M${sx + 40} ${sy - 19}q16 19 0 38`, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, opacity: .45 }, g);
    }
  }
  // jacks
  const jackEls = {};
  for (const j of Object.values(jacks)) {
    const g = el('g', { class: 'jack ' + j.dir, tabindex: 0, role: 'button', 'data-jack': j.id, 'aria-label': jackName(j) }, svg);
    el('text', { x: j.x, y: j.y - 19, class: 'lbl' }, g).textContent = j.port.toUpperCase();
    el('circle', { cx: j.x, cy: j.y, r: 12, class: 'ring' }, g);
    el('circle', { cx: j.x, cy: j.y, r: 5, class: 'hole' }, g);
    el('circle', { cx: j.x, cy: j.y, r: 17, class: 'hit' }, g);
    jackEls[j.id] = g;
  }
  const cableLayer = el('g', {}, svg);
  const ghost = el('path', { class: 'cable ghost', d: '' }, svg);

  const path = (x1, y1, x2, y2) => {
    const sag = 30 + Math.hypot(x2 - x1, y2 - y1) * 0.3;
    return `M${x1} ${y1}C${x1} ${y1 + sag} ${x2} ${y2 + sag} ${x2} ${y2}`;
  };
  const colorOf = (i) => getComputedStyle(host).getPropertyValue(CABLE_COLORS[i % CABLE_COLORS.length]).trim() || '#f2b134';

  function draw() {
    cableLayer.innerHTML = '';
    state.forEach(([a, b], i) => {
      const A = jacks[a], B = jacks[b], col = colorOf(i);
      el('path', { class: 'cable', d: path(A.x, A.y, B.x, B.y), stroke: col }, cableLayer);
      for (const P of [A, B]) el('circle', { class: 'plug', cx: P.x, cy: P.y, r: 7, fill: col }, cableLayer);
    });
    for (const [id, g] of Object.entries(jackEls)) {
      g.classList.toggle('sel', id === selected);
      const j = jacks[id];
      const c = j.dir === 'in' ? state.find((x) => x[1] === id) : null;
      g.setAttribute('aria-label', jackName(j) + (c ? `, connected from ${jackName(jacks[c[0]])}` : ''));
    }
    host.classList.toggle('picking', !!selected);
  }
  const get = () => state.map((c) => [...c]);

  function connect(a, b) {
    state = state.filter((c) => c[1] !== b);
    state.push([a, b]);
    selected = null;
    draw(); onChange(get());
    say(`Connected ${jackName(jacks[a])} to ${jackName(jacks[b])}.`);
  }
  function tap(id) {
    const j = jacks[id];
    if (j.dir === 'out') {
      selected = selected === id ? null : id;
      draw();
      say(selected ? `${jackName(j)} picked. Now tap an input.` : '');
    } else if (selected) {
      connect(selected, id);
    } else if (state.some((c) => c[1] === id)) {
      state = state.filter((c) => c[1] !== id);
      draw(); onChange(get());
      say(`Cable removed from ${jackName(j)}.`);
    } else {
      say('Pick an output (●) first, then this input.');
    }
  }

  const toSvg = (e) => {
    const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    return p.matrixTransform(svg.getScreenCTM().inverse());
  };
  const jackAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-jack]')?.dataset.jack;

  let drag = null;
  svg.addEventListener('pointerdown', (e) => {
    const id = e.target.closest('[data-jack]')?.dataset.jack;
    if (!id) { if (selected) { selected = null; draw(); say(''); } return; }
    e.preventDefault();
    if (jacks[id].dir === 'out') {
      drag = { from: id, x: e.clientX, y: e.clientY, moved: false, wasSelected: selected === id };
      selected = id; draw();
      svg.setPointerCapture(e.pointerId);
    } else {
      tap(id);
    }
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    drag.moved = true;
    const A = jacks[drag.from], p = toSvg(e);
    ghost.setAttribute('d', path(A.x, A.y, p.x, p.y));
  });
  const endDrag = (e) => {
    if (!drag) return;
    const d = drag; drag = null;
    ghost.setAttribute('d', '');
    if (d.moved) {
      const target = e.type === 'pointerup' ? jackAt(e) : null;
      if (target && jacks[target].dir === 'in') connect(d.from, target);
      else { selected = null; draw(); say('Drop the cable on an input (○).'); }
    } else if (d.wasSelected) {
      selected = null; draw(); say('');
    } else {
      say(`${jackName(jacks[d.from])} picked. Now tap an input.`);
    }
  };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);
  svg.addEventListener('keydown', (e) => {
    const id = e.target.closest?.('[data-jack]')?.dataset.jack;
    if (id && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tap(id); }
    if (e.key === 'Escape' && selected) { selected = null; draw(); say(''); }
  });

  draw();
  say('Tap an output (●), then an input (○).');
  return { get };
}

// ---------- scope ----------

// Draws roughly what the patch would show on an oscilloscope. signal comes from evaluatePatch().
export function drawScope(canvas, signal) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height, N = 700;
  ctx.fillStyle = '#0b0f12'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.lineWidth = 1;
  for (let i = 1; i < 10; i++) { ctx.beginPath(); ctx.moveTo(i * w / 10, 0); ctx.lineTo(i * w / 10, h); ctx.stroke(); }
  for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(0, i * h / 4); ctx.lineTo(w, i * h / 4); ctx.stroke(); }

  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const shapes = {
    tri: (ph) => 1 - 4 * Math.abs(((ph + 0.25) % 1) - 0.5),
    saw: (ph) => 2 * (ph % 1) - 1,
    sqr: (ph) => ((ph % 1) < 0.5 ? 1 : -1),
  };
  const modValue = (by, t, i) => {
    if (by === 'lfo') return Math.sin(2 * Math.PI * t * 1.2);          // -1..1, slow
    if (by === 'env') return t < 0.15 ? t / 0.15 : t < 0.35 ? 1 - (t - 0.15) * 2 : t < 0.8 ? 0.6 : 0.6 * (1 - (t - 0.8) / 0.2);
    if (by === 'noise') return rnd();
    return Math.sin(2 * Math.PI * t * 37 + i * 0);                      // audio-rate (FM from a VCO)
  };
  const wave = signal?.wave ?? 'silent';
  const mods = signal?.mods ?? [];
  const ys = new Float32Array(N);
  let ph = 0, lp = 0;
  for (let i = 0; i < N; i++) {
    const t = i / N;
    let y;
    if (wave === 'silent') y = 0;
    else if (wave === 'noise') y = rnd() * 0.8;
    else if (wave === 'lfo') y = shapes.tri(t * 1.2);
    else if (wave === 'env') y = modValue('env', t) * 2 - 1;
    else {
      let f = 8;
      for (const m of mods) if (m.how === 'pitch') f *= 1 + 0.45 * (m.by === 'env' ? modValue('env', t) : modValue(m.by, t, i));
      ph += f / N;
      y = shapes[wave](ph);
    }
    let amp = 0.85, cutoff = signal?.filtered ? 0.25 : 1;
    for (const m of mods) {
      const v = modValue(m.by, t, i);
      if (m.how === 'level') amp *= m.by === 'env' ? v : 0.5 + 0.5 * v;
      if (m.how === 'cutoff') cutoff = Math.max(0.04, Math.min(1, cutoff * (1 + 0.9 * v)));
    }
    lp += (y - lp) * cutoff;
    ys[i] = lp * amp;
  }
  ctx.strokeStyle = wave === 'silent' ? '#ef6461' : '#4cc38a';
  ctx.lineWidth = 2.5; ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < N; i++) {
    const x = i / (N - 1) * w, y = h / 2 - ys[i] * h * 0.42;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.stroke();
}

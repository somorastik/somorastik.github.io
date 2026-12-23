// Community Synth: sign-in → assessment (7 questions) → result → studio (tags, text, image → definition).

import { QUESTIONS, TAG_GROUPS, TAG_BY_ID, tagToken, tagsInText } from './supabase/functions/_shared/questions.js';
import { evaluatePatch, MAX } from './supabase/functions/_shared/scoring.js';
import { ENUMS, LISTS, NUMBERS, FIELD_LABELS } from './supabase/functions/_shared/definition.js';
import { createPatchEditor, drawScope } from './patch.js';
import { createBackend, shrink } from './backend.js';

const $ = (s, r = document) => r.querySelector(s);
const h = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v; else if (k === 'style') n.style.cssText = v; else if (k in n) n[k] = v; else n.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k instanceof Node ? k : String(k));
  return n;
};

let backend, user = null, visitLogged = false;

function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
  window.scrollTo(0, 0);
}

// ---------- start ----------

async function start() {
  backend = await createBackend();
  $('#preview-banner').hidden = backend.mode !== 'preview';

  // Sign-in can't run inside the site's frame (the providers refuse to be framed), so a framed page
  // sends the whole window here with ?signin=<provider> and the sign-in starts at the top level.
  const params = new URLSearchParams(location.search);
  const pending = params.get('signin');
  if (pending && window.top === window) {
    history.replaceState(null, '', location.pathname);
    await signIn(pending);   // live: the provider redirect takes over; preview: carry on signed in
  }

  for (const b of document.querySelectorAll('[data-provider]')) b.addEventListener('click', () => signIn(b.dataset.provider));
  setupMenu();
  backend.onAuth((u) => { const changed = (u?.id || null) !== (user?.id || null); user = u; if (changed) route(); });
  user = await backend.user();
  refreshFinal();
  route();
}

async function signIn(provider) {
  if (window.top !== window) {
    const url = new URL(location.pathname + '?signin=' + encodeURIComponent(provider), location.href).href;
    try { window.top.location.href = url; } catch { window.open(url, '_blank', 'noopener'); }
    return;
  }
  for (const b of document.querySelectorAll('[data-provider]')) b.disabled = true;
  try { await backend.signIn(provider); } catch (e) {
    alert('Sign-in failed: ' + e.message);
    for (const b of document.querySelectorAll('[data-provider]')) b.disabled = false;
  }
}

async function route() {
  $('#who').hidden = !user;
  if (!user) { show('s-welcome'); return; }
  $('#user-name').textContent = user.name;
  $('#user-avatar').hidden = !user.avatar;
  if (user.avatar) $('#user-avatar').src = user.avatar;
  if (!visitLogged) { visitLogged = true; backend.logVisit().catch(() => {}); }
  show('s-loading');
  const a = await backend.assessment().catch(() => null);
  if (!a) startQuiz(); else openStudio(a);
}

function setupMenu() {
  const btn = $('#user-btn'), menu = $('#user-menu');
  const close = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn.addEventListener('click', (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute('aria-expanded', String(!menu.hidden)); });
  document.addEventListener('click', (e) => { if (!menu.contains(e.target)) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  $('#m-signout').addEventListener('click', async () => { close(); await backend.signOut(); });
  $('#m-delete').addEventListener('click', async () => {
    close();
    if (!confirm('Delete your account, answers, submissions and images? The community synth is recalculated without your input. This cannot be undone.')) return;
    try { await backend.deleteMe(); sessionStorage.clear(); alert('Your data has been deleted.'); refreshFinal(); }
    catch (e) { alert('Could not delete: ' + e.message); }
  });
}

// ---------- assessment ----------

const QKEY = 'community-synth-quiz';
let quiz;

function startQuiz() {
  try { quiz = JSON.parse(sessionStorage.getItem(QKEY)); } catch { quiz = null; }
  if (!quiz || quiz.user !== user.id) quiz = { user: user.id, i: 0, answers: { understanding: 5, instruments: [], patch: [] } };
  show('s-quiz');
  renderQuestion();
}
const saveQuiz = () => sessionStorage.setItem(QKEY, JSON.stringify(quiz));

function renderQuestion() {
  const q = QUESTIONS[quiz.i], A = quiz.answers;
  $('#q-step').textContent = `Question ${quiz.i + 1} of ${QUESTIONS.length}`;
  $('#q-bar').style.width = ((quiz.i) / QUESTIONS.length * 100) + '%';
  $('#q-title').textContent = q.title;
  $('#q-hint').textContent = q.hint || '';
  $('#q-hint').hidden = !q.hint;
  $('#q-err').textContent = '';
  $('#q-back').disabled = quiz.i === 0;
  $('#q-next').textContent = quiz.i === QUESTIONS.length - 1 ? 'Finish' : 'Next';
  const body = $('#q-body');
  body.innerHTML = '';

  if (q.type === 'single' || q.type === 'multi') {
    const fs = h('fieldset', { class: 'opts' }, h('legend', { class: 'sr', hidden: true }, q.title));
    for (const o of q.options) {
      const input = h('input', { type: q.type === 'single' ? 'radio' : 'checkbox', name: q.id, value: o.value });
      input.checked = q.type === 'single' ? A[q.id] === o.value : (A[q.id] || []).includes(o.value);
      input.addEventListener('change', () => {
        if (q.type === 'single') A[q.id] = o.value;
        else A[q.id] = [...fs.querySelectorAll('input:checked')].map((x) => x.value);
        saveQuiz();
      });
      fs.append(h('label', { class: 'opt' }, input, h('span', {}, o.label)));
    }
    body.append(fs);
  } else if (q.type === 'slider') {
    body.append(sliderQuestion(q, A));
  } else if (q.type === 'patch') {
    const host = h('div');
    body.append(host);
    createPatchEditor(host, { cables: A.patch, onChange: (c) => { A.patch = c; saveQuiz(); } });
  }
  const first = body.querySelector('input:checked, input, [data-jack]');
  if (first && matchMedia('(hover: hover)').matches) first.focus({ preventScroll: true });
}

// The "how well do you understand synths" slider: a waveform that gets richer as the value goes up.
function sliderQuestion(q, A) {
  const canvas = h('canvas', { width: 600, height: 150, 'aria-hidden': 'true' });
  const num = h('b'), word = h('span');
  const range = h('input', { type: 'range', min: q.min, max: q.max, step: 1, value: A[q.id], 'aria-label': q.title });
  const paint = () => {
    const v = Number(range.value);
    A[q.id] = v; saveQuiz();
    num.textContent = v;
    word.textContent = q.marks[Math.min(q.marks.length - 1, Math.round(v / q.max * (q.marks.length - 1)))];
    range.style.setProperty('--p', (v / q.max * 100) + '%');
    range.setAttribute('aria-valuetext', `${v} of 10, ${word.textContent}`);
    const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    ctx.strokeStyle = accent; ctx.lineWidth = 4; ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let x = 0; x <= W; x += 2) {
      const t = x / W * Math.PI * 2 * 3;
      let y = 0;
      for (let n = 1; n <= 1 + v * 2; n++) y += Math.sin(n * t) / n;       // more harmonics: sine → saw
      const px = H / 2 - y * H * 0.28;
      x ? ctx.lineTo(x, px) : ctx.moveTo(x, px);
    }
    ctx.stroke();
  };
  range.addEventListener('input', paint);
  const box = h('div', { class: 'slider' }, canvas, h('div', { class: 'val' }, num, word), range,
    h('div', { class: 'marks' }, h('span', {}, q.marks[0]), h('span', {}, q.marks[q.marks.length - 1])));
  requestAnimationFrame(paint);
  return box;
}

$('#q-back').addEventListener('click', () => { if (quiz.i > 0) { quiz.i--; saveQuiz(); renderQuestion(); window.scrollTo(0, 0); } });
$('#q-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = QUESTIONS[quiz.i], A = quiz.answers;
  if (q.type === 'single' && !A[q.id]) { $('#q-err').textContent = 'Pick one answer.'; return; }
  if (q.type === 'patch' && !A.patch.length) { $('#q-err').textContent = 'Connect at least one cable.'; return; }
  if (quiz.i < QUESTIONS.length - 1) { quiz.i++; saveQuiz(); renderQuestion(); window.scrollTo(0, 0); return; }
  const next = $('#q-next');
  next.disabled = true; next.textContent = 'Scoring…';
  try {
    const result = await backend.submitAssessment(A);
    sessionStorage.removeItem(QKEY);
    showResult(result);
  } catch (err) {
    $('#q-err').textContent = err.message;
    if (/already/.test(err.message)) route();
  } finally { next.disabled = false; next.textContent = 'Finish'; }
});

function showResult(r) {
  show('s-result');
  $('#r-profile').textContent = r.profile;
  $('#r-score').textContent = r.score;
  $('#r-weight').textContent = Number(r.weight).toFixed(2);
  requestAnimationFrame(() => { $('#r-gauge').style.width = r.score + '%'; });
  const names = { experience: 'Experience', understanding: 'Self-rating (checked by the quiz)', instruments: 'Instruments used', quiz: `Knowledge questions (${r.quizRight}/${r.quizTotal})`, patch: 'Patch puzzle' };
  $('#r-parts').replaceChildren(...Object.entries(r.parts).map(([k, v]) => h('li', {}, h('span', {}, names[k]), h('b', {}, `${Math.round(v)}/${MAX[k]}`))));
  const ev = evaluatePatch(r.answers.patch);
  drawScope($('#r-scope'), ev.signal);
  $('#r-patch').textContent = ev.message;
  $('#r-patch').className = 'patch-msg-' + ev.result;
  $('#r-go').onclick = () => openStudio(r);
}

// ---------- studio ----------

let assessmentInfo = null, imageBlob = null, studioReady = false;

function openStudio(a) {
  assessmentInfo = a;
  show('s-studio');
  if (!studioReady) { setupStudio(); studioReady = true; }
  refreshMine();
  refreshFinal();
}

function setupStudio() {
  const ta = $('#c-text');
  const tagsBox = $('#tags');
  for (const g of TAG_GROUPS) {
    tagsBox.append(h('div', {}, h('h3', {}, g.name),
      h('div', { class: 'row' }, g.tags.map((t) => h('button', { type: 'button', class: 'tag', 'data-tag': t.id, textContent: t.label })))));
  }
  const markUsed = () => {
    const used = new Set(tagsInText(ta.value));
    for (const b of tagsBox.querySelectorAll('.tag')) {
      b.classList.toggle('used', used.has(b.dataset.tag));
      b.setAttribute('aria-pressed', String(used.has(b.dataset.tag)));
    }
    $('#c-count').textContent = ta.value.length;
  };
  const insertTag = (id) => {
    const tok = tagToken(TAG_BY_ID[id]);
    if (tagsInText(ta.value).includes(id)) { ta.value = ta.value.replace(tok, '').replace(/ {2,}/g, ' ').trim(); markUsed(); return; }
    const pos = document.activeElement === ta || ta.dataset.caret ? Number(ta.dataset.caret ?? ta.selectionStart) : ta.value.length;
    const before = ta.value.slice(0, pos), after = ta.value.slice(pos);
    const pre = before && !/\s$/.test(before) ? ' ' : '';
    const post = after && !/^\s/.test(after) ? ' ' : ' ';
    ta.value = (before + pre + tok + post + after).slice(0, 2000);
    const caret = (before + pre + tok + post).length;
    ta.dataset.caret = caret;
    markUsed();
  };
  ta.addEventListener('input', () => { delete ta.dataset.caret; markUsed(); });
  ta.addEventListener('blur', () => { ta.dataset.caret = ta.selectionStart; });
  ta.addEventListener('focus', () => { delete ta.dataset.caret; });

  // Tags: tap to add (or remove), or drag onto the description box.
  let drag = null;
  tagsBox.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.tag');
    if (!b || e.button > 0) return;
    drag = { id: b.dataset.tag, x: e.clientX, y: e.clientY, ghost: null, pointerId: e.pointerId, btn: b };
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
      drag.ghost = h('div', { class: 'tag-ghost', textContent: TAG_BY_ID[drag.id].label });
      document.body.append(drag.ghost);
      try { drag.btn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    e.preventDefault();
    drag.ghost.style.left = e.clientX + 'px';
    drag.ghost.style.top = e.clientY + 'px';
    const r = ta.getBoundingClientRect();
    ta.classList.toggle('drop', e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom);
  }, { passive: false });
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const d = drag; drag = null;
    const overBox = ta.classList.contains('drop');
    ta.classList.remove('drop');
    if (d.ghost) {
      d.ghost.remove();
      if (e.type === 'pointerup' && overBox && !tagsInText(ta.value).includes(d.id)) insertTag(d.id);
    } else if (e.type === 'pointerup') {
      insertTag(d.id);
    }
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  // Keyboard users: Enter/Space on a tag inserts it (pointer clicks are handled above).
  tagsBox.addEventListener('click', (e) => { const b = e.target.closest('.tag'); if (b && e.detail === 0) insertTag(b.dataset.tag); });

  // Image
  const file = $('#c-img');
  file.addEventListener('change', async () => {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    $('#c-err').textContent = '';
    try {
      imageBlob = await shrink(f, 1280);
      $('#c-preview-img').src = URL.createObjectURL(imageBlob);
      $('#c-preview').hidden = false;
    } catch { $('#c-err').textContent = 'That file could not be read as an image.'; }
  });
  $('#c-img-clear').addEventListener('click', () => { imageBlob = null; $('#c-preview').hidden = true; });

  $('#c-send').addEventListener('click', send);
  markUsed();
}

async function send() {
  const ta = $('#c-text'), btn = $('#c-send'), st = $('#c-status');
  const text = ta.value.trim();
  const tags = tagsInText(text);
  $('#c-err').textContent = '';
  if (!text && !imageBlob) { $('#c-err').textContent = 'Add a tag, a description or an image first.'; return; }
  btn.disabled = true;
  st.className = 'status busy';
  try {
    let image_path = null;
    if (imageBlob) { st.textContent = 'Uploading the image…'; image_path = await backend.uploadImage(imageBlob); }
    st.textContent = backend.mode === 'live' ? 'Writing your synth definition…' : 'Building your synth definition…';
    const r = await backend.submit({ text, tags, image_path });
    ta.value = ''; delete ta.dataset.caret; ta.dispatchEvent(new Event('input'));
    imageBlob = null; $('#c-preview').hidden = true;
    st.className = 'status';
    st.textContent = 'Done. The community synth has been updated.' + (r.note ? ' ' + r.note : '');
    if (r.final) renderFinal(r.final); else refreshFinal();
    await refreshMine();
    $('#mine-h').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    st.className = 'status';
    st.textContent = '';
    $('#c-err').textContent = e.message;
  } finally { btn.disabled = false; }
}

async function refreshMine() {
  const mine = $('#mine');
  let subs = [];
  try { subs = await backend.submissions(); } catch (e) { mine.textContent = 'Could not load your submissions: ' + e.message; return; }
  const a = assessmentInfo;
  const latest = subs.find((s) => s.definition);
  $('#mine-empty').hidden = !!latest;
  mine.replaceChildren();
  if (a) mine.append(h('p', { class: 'meta' }, `${a.profile} · score ${a.score}/100 · weight ${Number(a.weight).toFixed(2)}×`));
  if (latest) renderMemberDef(mine, latest.definition);
  const older = subs.slice(latest ? 1 : 0, 20);
  $('#history').hidden = !older.length && !(latest && (latest.text || latest.image_url));
  $('#history-list').replaceChildren(...subs.map((s) => h('li', {},
    h('div', { class: 'meta' }, new Date(s.created_at).toLocaleString() + (s.status === 'fallback' ? ' · built from tags' : '')),
    s.text ? h('div', {}, s.text) : null,
    s.image_url ? h('img', { src: s.image_url, alt: 'Image you sent', loading: 'lazy' }) : null)));
}

const pills = (arr) => arr.map((v) => h('span', { class: 'pill' }, v));

function renderMemberDef(box, d) {
  box.append(h('h3', {}, d.name), d.summary ? h('p', { class: 'sum' }, d.summary) : null);
  const dl = h('dl');
  for (const k of [...Object.keys(ENUMS), 'voices', 'oscillators', ...Object.keys(LISTS), 'keys', 'price_eur']) {
    const v = d[k];
    if (v == null || (Array.isArray(v) && !v.length) || (k === 'keys' && !v)) continue;
    dl.append(h('dt', {}, FIELD_LABELS[k]), h('dd', {}, Array.isArray(v) ? pills(v) : (k === 'price_eur' ? '€' + v : String(v))));
  }
  box.append(dl);
  if (d.features?.length) box.append(h('h4', {}, 'Other wishes'), h('ol', {}, d.features.map((f) => h('li', {}, f.name))));
  if (d.image_notes) box.append(h('p', { class: 'meta' }, 'From your image: ' + d.image_notes));
}

async function refreshFinal() {
  try { renderFinal(await backend.final()); } catch { renderFinal(null); }
}

function renderFinal(row) {
  for (const box of document.querySelectorAll('[data-final]')) {
    box.replaceChildren();
    if (!row || !row.definition || !row.contributors) {
      box.append(h('p', { class: 'empty' }, 'No submissions yet. Be the first to shape it.'));
      continue;
    }
    const f = row.definition;
    box.append(h('h3', {}, f.name), h('p', { class: 'sum' }, f.summary),
      h('p', { class: 'meta' }, `Version ${row.version} · ${row.contributors} member${row.contributors === 1 ? '' : 's'} · total weight ${Number(row.total_weight).toFixed(2)} · ${new Date(row.created_at).toLocaleString()}`));
    const dl = h('dl');
    for (const k of [...Object.keys(ENUMS), 'voices', 'oscillators', 'keys', 'price_eur', ...Object.keys(LISTS)]) {
      const v = f.spec[k];
      if (k in NUMBERS) {
        if (v == null || (k === 'keys' && !v)) continue;
        dl.append(h('dt', {}, FIELD_LABELS[k]), h('dd', {}, k === 'price_eur' ? '€' + v : String(v)));
        continue;
      }
      const shares = (f.shares[k] || []).slice(0, 5);
      if (!shares.length) continue;
      const chosen = Array.isArray(v) ? v : [v];
      dl.append(h('dt', {}, FIELD_LABELS[k]), h('dd', {}, shares.map((s) =>
        h('div', { class: 'bar' + (chosen.includes(s.value) ? '' : ' out'), style: `--w:${Math.round(s.share * 100)}%` },
          h('span', {}, s.value), h('span', {}, Math.round(s.share * 100) + '%'), h('i')))));
    }
    box.append(dl);
    if (f.features?.length) {
      box.append(h('h4', {}, 'Most wanted'),
        h('ol', {}, f.features.slice(0, 8).map((x) => h('li', {}, `${x.name} `, h('span', { class: 'meta' }, `(${x.members} member${x.members === 1 ? '' : 's'})`)))));
    }
  }
}

start().catch((e) => {
  console.error(e);
  show('s-welcome');
  $('#preview-banner').hidden = false;
  $('#preview-banner').textContent = 'Could not start: ' + e.message;
});

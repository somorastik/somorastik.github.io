// Scores an assessment and works out what a patch-puzzle patch sounds like.
// Shared by the page (for the result screen) and the submit-assessment Edge Function (the score that counts).

import { QUESTIONS, OUTPUT_JACKS, INPUT_JACKS } from './questions.js';

const Q = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));

// Maximum points per part; they add up to 100.
export const MAX = { experience: 20, understanding: 10, instruments: 10, quiz: 36, patch: 24 };

// What reaches an input jack, following cables back through the modules.
// Returns { wave, mods: [{ by, how }], filtered }; wave is 'tri' | 'saw' | 'sqr' | 'noise' | 'lfo' | 'env' | 'silent'.
function traceInput(jack, cableTo, seen) {
  const from = cableTo.get(jack);
  if (!from) return { wave: 'silent', mods: [], filtered: false };
  return traceOutput(from, cableTo, seen);
}

function traceOutput(jack, cableTo, seen) {
  if (seen.has(jack)) return { wave: 'silent', mods: [], filtered: false, loop: true };
  seen = new Set(seen).add(jack);
  const [mod, port] = jack.split('.');
  const modSource = (cvJack) => {
    const cv = traceInput(cvJack, cableTo, seen);
    return cv.wave === 'silent' ? null : cv.wave;
  };
  switch (mod) {
    case 'lfo': return { wave: 'lfo', mods: [], filtered: false };
    case 'env': return { wave: 'env', mods: [], filtered: false };
    case 'noise': return { wave: 'noise', mods: [], filtered: false };
    case 'vco': {
      const by = modSource('vco.fm');
      return { wave: port, mods: by ? [{ by, how: 'pitch' }] : [], filtered: false };
    }
    case 'vcf': {
      const sig = traceInput('vcf.in', cableTo, seen);
      if (sig.wave === 'silent') return sig;
      const by = modSource('vcf.cv');
      return { ...sig, filtered: true, mods: by ? [...sig.mods, { by, how: 'cutoff' }] : sig.mods };
    }
    case 'vca': {
      const sig = traceInput('vca.in', cableTo, seen);
      const by = modSource('vca.cv');
      // A VCA with nothing on its CV input stays closed.
      if (sig.wave === 'silent' || !by) return { wave: 'silent', mods: [], filtered: false, closedVca: sig.wave !== 'silent' };
      return { ...sig, mods: [...sig.mods, { by, how: 'level' }] };
    }
    default: return { wave: 'silent', mods: [], filtered: false };
  }
}

// cables: [[outputJack, inputJack], ...]. Unknown jacks are ignored; the last cable into an input wins.
export function cleanCables(cables) {
  const out = [];
  const byInput = new Map();
  for (const c of Array.isArray(cables) ? cables.slice(0, 40) : []) {
    if (!Array.isArray(c) || c.length !== 2) continue;
    const [a, b] = c.map(String);
    if (!OUTPUT_JACKS.includes(a) || !INPUT_JACKS.includes(b)) continue;
    byInput.set(b, a);
  }
  for (const [b, a] of byInput) out.push([a, b]);
  return out;
}

const AUDIO = ['tri', 'saw', 'sqr', 'noise'];

export function evaluatePatch(cables) {
  const clean = cleanCables(cables);
  const cableTo = new Map(clean.map(([a, b]) => [b, a]));
  const sig = traceInput('out.in', cableTo, new Set());
  const modulated = sig.mods.length > 0;
  let result, message;
  if (sig.wave === 'tri' && modulated) {
    result = 'pass';
    const how = sig.mods.map((m) => m.how);
    message = 'A triangle wave with its ' + [...new Set(how)].join(' and ') + ' modulated. Correct.';
  } else if (sig.wave === 'tri') {
    result = 'partial';
    message = 'A triangle wave reaches the output, but nothing modulates it.';
  } else if (AUDIO.includes(sig.wave) && modulated) {
    result = 'partial';
    message = 'A modulated signal, but it is a ' + ({ saw: 'sawtooth', sqr: 'square', noise: 'noise' })[sig.wave] + ', not a triangle.';
  } else if (sig.wave === 'lfo' || sig.wave === 'env') {
    result = 'fail';
    message = 'Only a control signal reaches the output: too slow to hear as a tone.';
  } else if (sig.closedVca) {
    result = 'fail';
    message = 'The VCA has nothing on its CV input, so it stays closed: silence.';
  } else if (sig.wave === 'silent') {
    result = 'fail';
    message = 'Nothing reaches the output.';
  } else {
    result = 'fail';
    message = 'An unmodulated ' + ({ saw: 'sawtooth', sqr: 'square', noise: 'noise' })[sig.wave] + ' reaches the output.';
  }
  return { result, message, signal: sig, cables: clean };
}

// answers: { experience, understanding, instruments: [], q_resonance, q_lfo, q_sustain, patch: [[out, in], ...] }
// Throws on answers that are missing or out of range.
export function scoreAssessment(answers) {
  const a = answers || {};
  const exp = Q.experience.options.find((o) => o.value === a.experience);
  if (!exp) throw new Error('experience: pick one of the options');
  const und = Number(a.understanding);
  if (!Number.isInteger(und) || und < Q.understanding.min || und > Q.understanding.max) throw new Error('understanding: 0 to 10');
  const allowed = Q.instruments.options.map((o) => o.value);
  const instruments = Array.isArray(a.instruments) ? [...new Set(a.instruments.map(String))].filter((v) => allowed.includes(v)) : [];
  const quiz = QUESTIONS.filter((q) => q.quiz);
  for (const q of quiz) if (!q.options.some((o) => o.value === a[q.id])) throw new Error(q.id + ': pick one of the options');

  const patch = evaluatePatch(a.patch);
  const quizRight = quiz.filter((q) => a[q.id] === q.answer).length;
  const patchPts = patch.result === 'pass' ? MAX.patch : patch.result === 'partial' ? 10 : 0;
  // Self-rating counts fully only when the knowledge questions back it up.
  const knowledge = (quizRight + patchPts / MAX.patch) / (quiz.length + 1);
  const parts = {
    experience: exp.points,
    understanding: Math.round(und * (0.5 + 0.5 * knowledge) * 10) / 10,
    instruments: Math.min(MAX.instruments, instruments.length * 2),
    quiz: quizRight * (MAX.quiz / quiz.length),
    patch: patchPts,
  };
  const score = Math.round(Object.values(parts).reduce((s, v) => s + v, 0));
  return {
    score,
    weight: weightFor(score),
    profile: profileFor(score),
    parts,
    quizRight,
    quizTotal: quiz.length,
    patch: { result: patch.result, message: patch.message },
    answers: { experience: a.experience, understanding: und, instruments, q_resonance: a.q_resonance, q_lfo: a.q_lfo, q_sustain: a.q_sustain, patch: patch.cables },
  };
}

// Weight of a member's input in the final synth: 0.5 (newcomer) to 3.0 (expert). Everyone counts.
export const weightFor = (score) => Math.round((0.5 + 2.5 * Math.max(0, Math.min(100, score)) / 100) * 100) / 100;

export function profileFor(score) {
  if (score >= 75) return 'Designer';
  if (score >= 50) return 'Sound programmer';
  if (score >= 25) return 'Player';
  return 'Listener';
}

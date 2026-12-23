// Unit tests for the shared logic: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePatch, scoreAssessment, weightFor } from '../supabase/functions/_shared/scoring.js';
import { definitionFromInput, mergeDefinitions, normalizeDefinition, parseModelJson, submissionMessages } from '../supabase/functions/_shared/definition.js';
import { tagsInText, QUESTIONS } from '../supabase/functions/_shared/questions.js';

test('at most 7 questions', () => assert.ok(QUESTIONS.length <= 7));

test('patch: triangle with vibrato passes', () => {
  assert.equal(evaluatePatch([['vco.tri', 'out.in'], ['lfo.tri', 'vco.fm']]).result, 'pass');
});
test('patch: triangle through a VCA opened by the LFO passes (tremolo)', () => {
  assert.equal(evaluatePatch([['vco.tri', 'vca.in'], ['lfo.tri', 'vca.cv'], ['vca.out', 'out.in']]).result, 'pass');
});
test('patch: VCA with no CV is closed', () => {
  const r = evaluatePatch([['vco.tri', 'vca.in'], ['vca.out', 'out.in'], ['lfo.tri', 'vco.fm']]);
  assert.equal(r.result, 'fail'); assert.match(r.message, /closed/);
});
test('patch: plain triangle is partial, modulated saw is partial', () => {
  assert.equal(evaluatePatch([['vco.tri', 'out.in']]).result, 'partial');
  assert.equal(evaluatePatch([['vco.saw', 'out.in'], ['lfo.tri', 'vco.fm']]).result, 'partial');
});
test('patch: LFO straight to output fails; junk and loops are safe', () => {
  assert.equal(evaluatePatch([['lfo.tri', 'out.in']]).result, 'fail');
  assert.equal(evaluatePatch([['x.y', 'out.in'], 'bad', null]).result, 'fail');
  assert.equal(evaluatePatch([['vcf.out', 'vcf.in'], ['vcf.out', 'out.in']]).result, 'fail');
  assert.equal(evaluatePatch([['vca.out', 'vco.fm'], ['vco.tri', 'vca.in'], ['lfo.sqr', 'vca.cv'], ['vca.out', 'out.in']]).result, 'pass');
});

const expert = { experience: 'builder', understanding: 10, instruments: ['hw_analog', 'digital', 'modular', 'software', 'diy'], q_resonance: 'b', q_lfo: 'a', q_sustain: 'c', patch: [['vco.tri', 'out.in'], ['lfo.tri', 'vco.fm']] };
test('scores: expert gets 100 and weight 3', () => {
  const r = scoreAssessment(expert);
  assert.equal(r.score, 100); assert.equal(r.weight, 3); assert.equal(r.profile, 'Designer');
});
test('scores: overconfident newcomer gets a low weight', () => {
  const r = scoreAssessment({ experience: 'none', understanding: 10, instruments: [], q_resonance: 'a', q_lfo: 'c', q_sustain: 'a', patch: [] });
  assert.equal(r.score, 5); assert.ok(r.weight < 0.7);
});
test('scores: invalid answers throw', () => {
  assert.throws(() => scoreAssessment({ ...expert, experience: 'god' }));
  assert.throws(() => scoreAssessment({ ...expert, understanding: 11 }));
  assert.throws(() => scoreAssessment({ ...expert, q_lfo: undefined }));
  assert.equal(weightFor(0), 0.5);
});

test('tags are found in text', () => {
  assert.deepEqual(tagsInText('a [Ladder low-pass] and [fm] and [nope] [Ladder low-pass]'), ['ladder', 'fm']);
});
test('definition from tags', () => {
  const d = definitionFromInput('Big bass [Monophonic] [Ladder low-pass] [Eurorack module]', []);
  assert.equal(d.polyphony, 'mono'); assert.equal(d.voices, 1); assert.deepEqual(d.filters, ['ladder low-pass']);
  assert.equal(d.form_factor, 'eurorack'); assert.equal(d.summary, 'Big bass');
});
test('normalize keeps unknown list items as features and clamps numbers', () => {
  const d = normalizeDefinition({ engine: 'FM', voices: 99, effects: ['Reverb', 'granular freeze'], features: ['OLED screen'] });
  assert.equal(d.engine, 'fm'); assert.equal(d.voices, 16); assert.deepEqual(d.effects, ['reverb']);
  assert.deepEqual(d.features.map((f) => f.name), ['OLED screen', 'granular freeze']);
});
test('merge weights the vote', () => {
  const a = normalizeDefinition({ engine: 'fm', price_eur: 300, effects: ['reverb'], features: [{ name: 'Screen', priority: 5 }] });
  const b = normalizeDefinition({ engine: 'wavetable', price_eur: 900, effects: ['delay'] });
  const m = mergeDefinitions([{ definition: a, weight: 0.5 }, { definition: b, weight: 3 }]);
  assert.equal(m.spec.engine, 'wavetable'); assert.equal(m.spec.price_eur, 900);
  assert.deepEqual(m.spec.effects, ['delay']); assert.equal(m.contributors, 2); assert.equal(m.features[0].name, 'Screen');
  assert.ok(m.name && m.summary);
  assert.equal(mergeDefinitions([]).contributors, 0);
});
test('model JSON parsing and prompt shape', () => {
  assert.deepEqual(parseModelJson('```json\n{"a":1}\n```'), { a: 1 });
  const msgs = submissionMessages({ profile: 'Player', weight: 1, text: 'x', tagIds: ['fm'], imageDataUrl: 'data:image/jpeg;base64,AA' });
  assert.equal(msgs[1].content[1].type, 'image_url');
});

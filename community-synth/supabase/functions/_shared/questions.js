// The assessment: seven questions, the patch-puzzle modules and the feature tags.
// Plain ES module with no imports: the browser page and the Supabase Edge Functions (Deno) both load it,
// so the server scores exactly what the page showed.

export const QUESTIONS = [
  {
    id: 'experience', type: 'single',
    title: 'What is your synth experience?',
    options: [
      { value: 'none', label: "I've never used a synth", points: 0 },
      { value: 'presets', label: 'I play presets', points: 5 },
      { value: 'patches', label: 'I make my own patches', points: 10 },
      { value: 'modular', label: 'I patch modular systems', points: 15 },
      { value: 'builder', label: 'I design or build synths (hardware or DSP)', points: 20 },
    ],
  },
  {
    id: 'understanding', type: 'slider',
    title: 'How well do you understand synths?',
    min: 0, max: 10,
    marks: ['Not at all', 'Basics', 'Comfortable', 'Deep', 'Could design one'],
  },
  {
    id: 'instruments', type: 'multi',
    title: 'Which kinds of synths have you used?',
    hint: 'Pick all that apply.',
    options: [
      { value: 'hw_analog', label: 'Analog hardware' },
      { value: 'digital', label: 'Digital or virtual-analog hardware' },
      { value: 'modular', label: 'Eurorack or modular' },
      { value: 'software', label: 'Software plugins' },
      { value: 'diy', label: 'DIY kits or my own circuits' },
      { value: 'apps', label: 'Phone or tablet apps' },
    ],
  },
  {
    id: 'q_resonance', type: 'single', quiz: true, answer: 'b',
    title: "Turning up a low-pass filter's resonance…",
    options: [
      { value: 'a', label: 'lowers the volume of every frequency' },
      { value: 'b', label: 'boosts the frequencies around the cutoff, adding a peak' },
      { value: 'c', label: 'adds a second oscillator' },
      { value: 'd', label: 'makes each note last longer' },
    ],
  },
  {
    id: 'q_lfo', type: 'single', quiz: true, answer: 'a',
    title: "An LFO patched to the oscillator's pitch gives…",
    options: [
      { value: 'a', label: 'vibrato' },
      { value: 'b', label: 'a louder note' },
      { value: 'c', label: 'tremolo' },
      { value: 'd', label: 'a brighter tone' },
    ],
  },
  {
    id: 'q_sustain', type: 'single', quiz: true, answer: 'c',
    title: 'In an ADSR envelope, Sustain sets…',
    options: [
      { value: 'a', label: 'how long the note is held' },
      { value: 'b', label: 'how long the sound takes to fade after release' },
      { value: 'c', label: 'the level held while the key is down' },
      { value: 'd', label: 'how fast the attack is' },
    ],
  },
  {
    id: 'patch', type: 'patch',
    title: 'Patch this synth so it plays a modulated triangle wave.',
    hint: 'Tap an output (●), then an input (○) to connect a cable. Tap an input with a cable to remove the cable.',
  },
];

// Modules of the patch puzzle. Jack ids are "<module>.<jack>".
export const MODULES = [
  { id: 'lfo', name: 'LFO', note: 'slow, 2 Hz', outs: ['tri', 'sqr'], ins: [] },
  { id: 'env', name: 'ENV', note: 'ADSR, gated by the keys', outs: ['out'], ins: [] },
  { id: 'noise', name: 'NOISE', note: 'white noise', outs: ['out'], ins: [] },
  { id: 'vco', name: 'VCO', note: 'oscillator, 220 Hz', outs: ['saw', 'sqr', 'tri'], ins: ['fm'] },
  { id: 'vcf', name: 'VCF', note: 'low-pass filter', outs: ['out'], ins: ['in', 'cv'] },
  { id: 'vca', name: 'VCA', note: 'closed when CV is 0', outs: ['out'], ins: ['in', 'cv'] },
  { id: 'out', name: 'OUTPUT', note: 'to the speaker', outs: [], ins: ['in'] },
];

export const OUTPUT_JACKS = MODULES.flatMap((m) => m.outs.map((j) => m.id + '.' + j));
export const INPUT_JACKS = MODULES.flatMap((m) => m.ins.map((j) => m.id + '.' + j));

// Feature tags. Each one sets a value in the synth definition (see definition.js), so a submission
// made only of tags still gives a usable definition without the AI step.
export const TAG_GROUPS = [
  { name: 'Sound engine', tags: [
    { id: 'analog', label: 'Analog oscillators', field: 'engine', value: 'subtractive analog' },
    { id: 'va', label: 'Virtual analog', field: 'engine', value: 'virtual analog' },
    { id: 'wavetable', label: 'Wavetable', field: 'engine', value: 'wavetable' },
    { id: 'fm', label: 'FM', field: 'engine', value: 'fm' },
    { id: 'granular', label: 'Granular', field: 'engine', value: 'granular' },
    { id: 'additive', label: 'Additive', field: 'engine', value: 'additive' },
    { id: 'physical', label: 'Physical modelling', field: 'engine', value: 'physical modelling' },
    { id: 'sampler', label: 'Sample playback', field: 'engine', value: 'sample-based' },
  ] },
  { name: 'Voices', tags: [
    { id: 'mono', label: 'Monophonic', field: 'polyphony', value: 'mono' },
    { id: 'paraphonic', label: 'Paraphonic', field: 'polyphony', value: 'paraphonic' },
    { id: 'poly8', label: '8-voice poly', field: 'polyphony', value: 'poly', also: { voices: 8 } },
    { id: 'sub', label: 'Sub oscillator', field: 'waveforms', value: 'sub' },
    { id: 'noise', label: 'Noise source', field: 'waveforms', value: 'noise' },
  ] },
  { name: 'Filter', tags: [
    { id: 'ladder', label: 'Ladder low-pass', field: 'filters', value: 'ladder low-pass' },
    { id: 'svf', label: 'State-variable', field: 'filters', value: 'state-variable' },
    { id: 'diode', label: 'Diode filter', field: 'filters', value: 'diode' },
    { id: 'comb', label: 'Comb filter', field: 'filters', value: 'comb' },
    { id: 'formant', label: 'Formant / vowel', field: 'filters', value: 'formant' },
  ] },
  { name: 'Modulation', tags: [
    { id: 'modmatrix', label: 'Mod matrix', field: 'modulation', value: 'mod matrix' },
    { id: 'lfos', label: 'Extra LFOs', field: 'modulation', value: 'LFO' },
    { id: 'loopenv', label: 'Looping envelopes', field: 'modulation', value: 'looping envelope' },
    { id: 'sh', label: 'Sample & hold', field: 'modulation', value: 'sample & hold' },
    { id: 'mpe', label: 'MPE', field: 'modulation', value: 'MPE' },
    { id: 'aftertouch', label: 'Aftertouch', field: 'modulation', value: 'aftertouch' },
  ] },
  { name: 'Sequencing', tags: [
    { id: 'arp', label: 'Arpeggiator', field: 'sequencing', value: 'arpeggiator' },
    { id: 'seq', label: 'Step sequencer', field: 'sequencing', value: 'step sequencer' },
    { id: 'polymetric', label: 'Polymetric sequencer', field: 'sequencing', value: 'polymetric sequencer' },
  ] },
  { name: 'Effects', tags: [
    { id: 'reverb', label: 'Reverb', field: 'effects', value: 'reverb' },
    { id: 'delay', label: 'Delay', field: 'effects', value: 'delay' },
    { id: 'chorus', label: 'Chorus', field: 'effects', value: 'chorus' },
    { id: 'drive', label: 'Distortion', field: 'effects', value: 'distortion' },
    { id: 'shimmer', label: 'Shimmer', field: 'effects', value: 'shimmer' },
    { id: 'crusher', label: 'Bitcrusher', field: 'effects', value: 'bitcrusher' },
  ] },
  { name: 'Hardware', tags: [
    { id: 'desktop', label: 'Desktop box', field: 'form_factor', value: 'desktop' },
    { id: 'keys37', label: '37 keys', field: 'form_factor', value: 'keyboard', also: { keys: 37 } },
    { id: 'eurorack', label: 'Eurorack module', field: 'form_factor', value: 'eurorack' },
    { id: 'pocket', label: 'Pocket, battery powered', field: 'form_factor', value: 'pocket/battery' },
    { id: 'cv', label: 'CV / gate I/O', field: 'io', value: 'CV/gate' },
    { id: 'midi', label: 'MIDI DIN', field: 'io', value: 'MIDI DIN' },
    { id: 'usbaudio', label: 'USB audio', field: 'io', value: 'USB audio' },
    { id: 'audioin', label: 'Audio input', field: 'io', value: 'audio in' },
  ] },
  { name: 'Character', tags: [
    { id: 'warm', label: 'Warm', field: 'character', value: 'warm' },
    { id: 'dark', label: 'Dark', field: 'character', value: 'dark' },
    { id: 'bright', label: 'Bright', field: 'character', value: 'bright' },
    { id: 'aggressive', label: 'Aggressive', field: 'character', value: 'aggressive' },
    { id: 'lofi', label: 'Lo-fi', field: 'character', value: 'lo-fi' },
    { id: 'experimental', label: 'Experimental', field: 'character', value: 'experimental' },
    { id: 'vintage', label: 'Vintage', field: 'character', value: 'vintage' },
  ] },
];

export const TAGS = TAG_GROUPS.flatMap((g) => g.tags);
export const TAG_BY_ID = Object.fromEntries(TAGS.map((t) => [t.id, t]));

// Text form of a tag inside the description box, e.g. "[Ladder low-pass]".
export const tagToken = (t) => '[' + t.label + ']';

// Finds the tags written into a description, in the order they first appear.
export function tagsInText(text) {
  const found = [];
  const re = /\[([^\]\n]{1,40})\]/g;
  let m;
  while ((m = re.exec(String(text || '')))) {
    const t = TAGS.find((x) => x.label.toLowerCase() === m[1].trim().toLowerCase());
    if (t && !found.includes(t.id)) found.push(t.id);
  }
  return found;
}

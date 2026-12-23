'use strict';
// cool-whip-clone UI: parameters, knobs, presets, sheets, keyboard, MIDI and the step editor.

// ---------------------------------------------------------------- tables
const FAMILIES = [
  ['Strings', [[0, 'Strings'], [1, "Strings 4'"]]],
  ['Wavetable', [[2, 'Poly Saw'], [3, 'Analog'], [4, 'Vocal'], [5, 'Sync'], [6, 'PWM'], [7, 'Harmonic'], [8, 'Glass'], [9, 'Fold'],
    [10, 'Digital'], [11, 'Reed'], [12, 'Bright'], [13, 'Air'], [14, 'Vibes']]],
  ['FM', [[15, 'FM Bell'], [16, 'FM E.Piano'], [17, 'FM Brass'], [18, 'FM Bass'], [19, 'FM Organ'], [20, 'FM Metal'], [21, 'FM Clav'],
    [22, 'FM Marimba'], [23, 'FM Soft Pad']]],
];
const KIND = (t) => (t < 2 ? 'str' : t < 15 ? 'wt' : 'fm');
const FAMILY_OF = (t) => (t < 2 ? 0 : t < 15 ? 1 : 2);
const MOD3 = ['Amount', 'Speed', 'Feedback', 'Depth'];
// name, [Amount, Control, Control 2, Amount 2] labels
const FXT = [
  ['Bypass', null], ['Chorus 1', MOD3], ['Chorus 2', MOD3], ['Chorus 3', MOD3],
  ['Flanger 1', MOD3], ['Flanger 2', MOD3], ['Flanger 3', MOD3], ['Phaser 1', MOD3], ['Phaser 2', MOD3], ['Phaser 3', MOD3],
  ['Tremolo', ['Depth', 'Speed', 'Wave', 'Slew']], ['Drive', ['Amount', 'Saturation', 'Curve', 'Level']],
  ['Delay 1', ['Amount', 'Feedback', 'Time', 'Damping']], ['Delay 2 (ping-pong)', ['Amount', 'Feedback', 'Time', 'Damping']],
  ['Delay 3 (tape)', ['Amount', 'Feedback', 'Time', 'Damping']],
];
const WAVES5 = ['Sine', 'Triangle', 'Square', 'Saw up', 'Saw down'];
const CURVES = ['Transistor', 'Tube', 'Pickup', 'Diode', 'Crunch'];
const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTE = (n) => NOTES[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1);
const CATS = ['Pad', 'Strings', 'Keys', 'Lead', 'Bass', 'Seq', 'FX', 'Uncategorized'];
const sgn = (x) => (x > 0 ? '+' + x : '' + x);
const pct = (v) => Math.round(v * 100) + '';
const sec = (v) => (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(v < 10 ? 2 : 1) + ' s');
const bip = (v) => (v > 0 ? '+' : '') + Math.round(v * 100);
const hz = (v) => (v < 10 ? v.toFixed(2) : v.toFixed(1)) + ' Hz';
const lfoHz = (v) => hz(0.05 * 800 ** v);
const pan = (v) => (Math.abs(v) < 0.01 ? 'C' : (v < 0 ? 'L' : 'R') + Math.round(Math.abs(v) * 100));
const onoff = ['Off', 'On'];
const SRC3 = ['Fixed', 'Mod wheel', 'Aftertouch'];
const CHANS = ['Omni', ...Array.from({ length: 16 }, (_, i) => '' + (i + 1))];

// id: { l label, h help, min, max, def, curve, step, fmt, c choices, g = setting (not saved in presets) }
const PD = {
  tType: { l: 'Type', min: 0, max: 23, step: 1, def: 0, h: 'Texture type: Strings, a wavetable, or an FM algorithm.' },
  tVar: { l: 'Variation', def: 0.3, h: 'Strings: violin → viola → cello → brass → organ → choir. Wavetable: start position. FM: amount of FM.' },
  tAnimDepth: { l: 'Animate', def: 0.2, h: 'An LFO on Variation (on the FM amount for FM types). Speed, wave and source are in Mods.' },
  tPhaser: { l: 'Depth', def: 0, h: 'Strings: one-knob phaser (feedback, depth and rate together).' },
  e2Depth: { l: 'Depth', min: -1, max: 1, def: 0, fmt: bip, h: 'Wavetable: how far the Wave envelope moves the wave position. FM: how much the Mod envelope changes the FM amount.' },
  tEnsDepth: { l: 'Ensemble', def: 0.7, h: 'Amount of the three-line ensemble chorus.' },
  tEnsType: { l: 'Ensemble type', c: ['Off', 'Str + chorus', 'Strings', 'Chorus'], def: 1, h: 'Strings: two-speed string-machine ensemble. Chorus: a single-LFO chorus. Str + chorus: both.' },
  tLevel: { l: 'Volume', def: 0.8, h: 'Volume of the Texture engine.' },
  tPan: { l: 'Pan', min: -1, max: 1, def: 0, fmt: pan, h: 'Stereo position of the Texture engine.' },
  tPitch: { l: 'Semis', min: -24, max: 24, step: 1, def: 0, fmt: (v) => sgn(v) + ' st', h: 'Pitch of the Texture engine in semitones (Wavetable and FM).' },
  tStrOct: { l: 'Octave', c: ['Base', 'Both', '8va'], def: 0, h: 'Strings octave: the base octave, the base plus one octave up, or one octave up.' },
  tAnimRate: { l: 'Speed', def: 0.35, fmt: lfoHz, h: 'Animate LFO speed, 0.05–40 Hz.' },
  tAnimWave: { l: 'Animate wave', c: [...WAVES5, 'S&H'], def: 0, h: 'Waveform of the Animate LFO.' },
  tAnimSrc: { l: 'Animate by', c: SRC3, def: 0, h: 'Fixed runs all the time; mod wheel or aftertouch fade it in.' },
  tVib: { l: 'Depth', def: 0, h: 'Vibrato depth.' },
  tVibRate: { l: 'Speed', def: 0.69, fmt: lfoHz, h: 'Vibrato speed, 0.05–40 Hz.' },
  tVibSrc: { l: 'Vibrato by', c: SRC3, def: 1, h: 'Fixed vibrato, or faded in with the mod wheel or aftertouch.' },
  tA: { l: 'Attack', min: 0.001, max: 8, curve: 'exp', def: 0.3, fmt: sec, h: 'Time to rise to full level.' },
  tD: { l: 'Decay', min: 0.005, max: 10, curve: 'exp', def: 0.5, fmt: sec, h: 'Time to fall to the sustain level.' },
  tS: { l: 'Sustain', def: 0.8, h: 'Level held while the key is down.' },
  tR: { l: 'Release', min: 0.005, max: 12, curve: 'exp', def: 0.9, fmt: sec, h: 'Time to fade out after the key is released.' },
  e2A: { l: 'Attack', min: 0.001, max: 8, curve: 'exp', def: 0.2, fmt: sec, h: 'Wave / mod envelope attack.' },
  e2D: { l: 'Decay', min: 0.005, max: 10, curve: 'exp', def: 0.8, fmt: sec, h: 'Wave / mod envelope decay.' },
  e2S: { l: 'Sustain', def: 0.3, h: 'Wave / mod envelope sustain.' },
  e2R: { l: 'Release', min: 0.005, max: 12, curve: 'exp', def: 0.8, fmt: sec, h: 'Wave / mod envelope release.' },
  e3A: { l: 'Attack', min: 0.001, max: 8, curve: 'exp', def: 0.05, fmt: sec, h: 'Filter envelope attack.' },
  e3D: { l: 'Decay', min: 0.005, max: 10, curve: 'exp', def: 0.6, fmt: sec, h: 'Filter envelope decay.' },
  e3S: { l: 'Sustain', def: 0.4, h: 'Filter envelope sustain.' },
  e3R: { l: 'Release', min: 0.005, max: 12, curve: 'exp', def: 0.7, fmt: sec, h: 'Filter envelope release.' },
  e3Depth: { l: 'Filter env', min: -1, max: 1, def: 0, fmt: bip, h: 'How far the filter envelope moves the cutoff, up (positive) or down (negative).' },
  tCut: { l: 'Cutoff', min: 0, max: 100, def: 70, fmt: (v) => (v / 100).toFixed(2) + (v > 70 ? ' drive' : ''), h: 'Low-pass cutoff. At 0.70 the filter is open; above that it saturates.' },
  tRes: { l: 'Resonance', def: 0.1, fmt: (v) => v.toFixed(2), h: 'Up to 0.60 adds brilliance, 0.60–0.80 gives the classic peak, above 0.80 it self-oscillates.' },
  tLfoRate: { l: 'LFO speed', def: 0.4, fmt: (v) => hz(0.05 * 2 ** (v * 8)), h: 'Speed of the filter LFO.' },
  tLfoDepth: { l: 'LFO depth', def: 0, h: 'How far the filter LFO moves the cutoff.' },
  tLfoShape: { l: 'Filter LFO wave', c: [...WAVES5, 'S&H'], def: 0, h: 'Waveform of the filter LFO.' },
  tLfoSrc: { l: 'Filter LFO by', c: SRC3, def: 0, h: 'Fixed, or faded in with the mod wheel or aftertouch.' },
  tFmFb: { l: 'Feedback', def: 0, h: 'An FM operator modulating itself: more complex, rougher tones.' },
  tRoute: { l: 'Texture to', c: ['FX1', 'FX2', 'Direct'], def: 0, h: 'FX1: the effect slot (and then the reverb when in series). FX2: only shimmer/reverb. Direct: no effects.' },
  tVel: { l: 'Velo sens', def: 0.6, h: 'How much key velocity changes the level. 0 plays every note at full level.' },
  tBend: { l: 'Bend range', min: 0, max: 12, step: 1, def: 2, fmt: (v) => v + ' st', h: 'Pitch bend range in semitones.' },
  tLo: { l: 'Min note', min: 0, max: 127, step: 1, def: 0, fmt: NOTE, h: 'Lowest note Texture plays.' },
  tHi: { l: 'Max note', min: 0, max: 127, step: 1, def: 127, fmt: NOTE, h: 'Highest note Texture plays.' },
  tTr: { l: 'Transpose', min: -12, max: 12, step: 1, def: 0, fmt: (v) => (v ? sgn(v) + ' st' : 'Off'), h: 'Transposes Texture by up to an octave.' },
  tPbOn: { l: 'Pitch bend', c: onoff, def: 1, h: 'Whether Texture follows pitch bend.' },
  tMwOn: { l: 'Mod wheel', c: onoff, def: 1, h: 'Whether Texture follows the mod wheel (CC1).' },
  tAtOn: { l: 'Aftertouch', c: onoff, def: 1, h: 'Whether Texture follows aftertouch.' },
  tSusOn: { l: 'Sustain', c: onoff, def: 1, h: 'Whether Texture follows the sustain pedal (CC64).' },
  tAs: { l: 'Tex', c: onoff, def: 1, h: 'Whether the arpeggiator / sequencer plays Texture.' },

  lWave: { l: 'Wave', c: ['Saw', 'Pulse'], def: 0, h: 'Saw or pulse oscillators.' },
  lShape: { l: 'Shape', def: 0.5, h: 'Blends from a sub-octave through the base octave into a brighter, thinner sound (pulse: the pulse width).' },
  lDetune: { l: 'Detune', def: 0.2, fmt: (v) => (v < 0.5 ? Math.round((v / 0.5) * 30) + ' ct' : '+' + [12, 7, 19, 24][Math.min(3, Math.floor((v - 0.5) / 0.125))] + ' st'), h: 'Detunes oscillator 2: up to 30 cents, then octave and fifth intervals.' },
  lPwm: { l: 'PWM', def: 0, h: 'Pulse-width modulation (pulse wave only).' },
  lTrem: { l: 'Tremolo', def: 0, h: 'Stereo tremolo: rate and depth together.' },
  lVib: { l: 'Vibrato', def: 0, h: 'Vibrato depth; by default faded in with the mod wheel.' },
  lVibSrc: { l: 'Vibrato by', c: SRC3, def: 1, h: 'Fixed vibrato, or faded in with the mod wheel or aftertouch.' },
  lLevel: { l: 'Volume', def: 0, h: 'Volume of the Lines engine.' },
  lPan: { l: 'Pan', min: -1, max: 1, def: 0, fmt: pan, h: 'Stereo position of the Lines engine.' },
  lEnvMode: { l: 'Envelope', c: ['Trigger', 'Sustain'], def: 0, h: 'Trigger: attack then decay. Sustain: holds while the key is down; Decay sets the release.' },
  lAtk: { l: 'Attack', min: 0.001, max: 3, curve: 'exp', def: 0.005, fmt: sec, h: 'Lines attack time.' },
  lDec: { l: 'Decay', min: 0.02, max: 6, curve: 'exp', def: 0.5, fmt: sec, h: 'Lines decay time (release time in Sustain mode).' },
  lTone: { l: 'Tone', def: 0.5, h: 'Cutoff of the Lines filter (the envelope also opens it).' },
  lRes: { l: 'Resonance', def: 0.4, h: 'Resonance of the Lines filter.' },
  lMode: { l: 'Mode', c: ['Poly', 'Mono', 'Legato'], def: 0, h: 'Poly: 8 voices. Mono: last note. Legato: overlapping notes don\'t retrigger the envelope.' },
  lGlideMode: { l: 'Glide', c: ['Off', 'On', 'Legato'], def: 0, h: 'On: always glide. Legato: glide only between overlapping notes.' },
  lGlide: { l: 'Glide time', def: 0, h: 'From a few milliseconds up to several seconds.' },
  lOct: { l: 'Octave', min: -2, max: 1, step: 1, def: 0, fmt: sgn, h: 'Lines pitch in octaves.' },
  lRoute: { l: 'Lines to', c: ['FX1', 'FX2', 'Direct'], def: 0, h: 'FX1: the effect slot (and then the reverb when in series). FX2: only shimmer/reverb. Direct: no effects.' },
  lVel: { l: 'Velo sens', def: 0.6, h: 'How much key velocity changes the level.' },
  lBend: { l: 'Bend range', min: 0, max: 12, step: 1, def: 2, fmt: (v) => v + ' st', h: 'Pitch bend range in semitones.' },
  lLo: { l: 'Min note', min: 0, max: 127, step: 1, def: 0, fmt: NOTE, h: 'Lowest note Lines plays.' },
  lHi: { l: 'Max note', min: 0, max: 127, step: 1, def: 127, fmt: NOTE, h: 'Highest note Lines plays.' },
  lTr: { l: 'Transpose', min: -12, max: 12, step: 1, def: 0, fmt: (v) => (v ? sgn(v) + ' st' : 'Off'), h: 'Transposes Lines by up to an octave.' },
  lPbOn: { l: 'Pitch bend', c: onoff, def: 1, h: 'Whether Lines follows pitch bend.' },
  lMwOn: { l: 'Mod wheel', c: onoff, def: 1, h: 'Whether Lines follows the mod wheel.' },
  lAtOn: { l: 'Aftertouch', c: onoff, def: 1, h: 'Whether Lines follows aftertouch.' },
  lSusOn: { l: 'Sustain', c: onoff, def: 1, h: 'Whether Lines follows the sustain pedal.' },
  lAs: { l: 'Lines', c: onoff, def: 1, h: 'Whether the arpeggiator / sequencer plays Lines.' },

  fxType: { l: 'Effect', c: FXT.map((f) => f[0]), def: 12, h: 'Effect type of the FX1 slot.' },
  fxMix: { l: 'Amount', def: 0.3, h: 'Dry/wet (for Tremolo: depth).' },
  fxP1: { l: 'Control', def: 0.4, h: 'Speed, saturation or delay feedback, depending on the effect.' },
  fxFb: { l: 'Control 2', def: 0.45, fmt: (v) => fxCtl2(v), h: 'Second Control: feedback, LFO wave, drive curve or delay time.' },
  fxP2: { l: 'Amount 2', def: 0.3, h: 'Second Amount: modulation depth, slew, output level or delay damping.' },
  fxRouting: { l: 'FX routing', c: ['Series', 'Parallel'], def: 0, h: 'Series: FX1 feeds the reverb. Parallel: they run side by side.' },
  rvMix: { l: 'Amount', def: 0.35, h: 'Reverb level.' },
  rvDecay: { l: 'Decay', def: 0.6, fmt: (v) => sec(0.3 * 2 ** (v * 6.2)), h: 'How long the reverb takes to fade away.' },
  rvShimmer: { l: 'Shimmer', def: 0, h: 'Amount of the pitch-shifted feedback inside the reverb.' },
  rvPitch: { l: 'Pitch', min: -12, max: 12, def: 12, fmt: (v) => shimPitch(v), h: 'Shimmer interval, −12 to +12 semitones (Free or Steps).' },
  rvPitch2: { l: 'Pitch 2', min: -12, max: 12, def: 0, fmt: (v) => (Math.abs(v) < 0.05 ? 'Off' : shimPitch(v)), h: 'A second pitch shifter: intervals, beats, thicker textures. 0 = off.' },
  rvStep: { l: 'Pitch', c: ['Free', 'Steps'], def: 1, h: 'Free: continuous pitch. Steps: whole semitones.' },
  rvShMode: { l: 'Shimmer mode', c: ['Single', 'Mirror', 'Double'], def: 0, h: 'Single: one direction. Mirror: up and down together. Double: two shifters in series, a smoother swell.' },
  rvColor: { l: 'Colour', def: 0.5, fmt: (v) => bip(v * 2 - 1), h: 'Negative values damp the highs, positive values damp the lows.' },
  rvTone: { l: 'Damping', def: 0.5, h: 'High-frequency loss inside the reverb tail.' },
  rvMod: { l: 'Pitch mod', def: 0.4, h: 'Pitch modulation in the reverb (0 = none).' },

  master: { l: 'Volume', def: 0.7, h: 'Master volume.' },
  pGain: { l: 'Gain', min: -12, max: 6, def: 0, fmt: (v) => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB', h: 'Preset gain, saved with the preset.' },
  flavor: { l: 'Flavour', def: 0, h: 'Methodical micro-variations of pitch, wave position and pan on each note.' },
  bpm: { l: 'Tempo', min: 40, max: 240, step: 1, def: 120, fmt: (v) => Math.round(v) + ' bpm', h: 'Arpeggiator and sequencer tempo.' },
  kbMode: { l: 'Keys', c: ['Layer', 'Split'], def: 0, h: 'Layer: both engines everywhere. Split: Texture below the split note, Lines from it upward.' },
  splitNote: { l: 'Split', min: 24, max: 96, step: 1, def: 60, fmt: NOTE, h: 'Split note: Lines plays from here up.' },
  asMode: { l: 'Arp/Seq', c: ['Off', 'Arp', 'Seq'], def: 0, h: 'Arpeggiator or step sequencer. Both run while keys are held.' },
  asRate: { l: 'Step', c: ['1/4', '1/4.', '1/4T', '1/8', '1/8.', '1/8T', '1/16', '1/16.', '1/16T', '1/32'], def: 6, h: 'Step length in beats, with dotted and triplet values.' },
  asGate: { l: 'Gate', min: 0.05, max: 1, def: 0.5, h: 'Note length as a share of the step.' },
  asSwing: { l: 'Swing', min: 25, max: 95, step: 1, def: 50, fmt: (v) => Math.round(v) + '', h: '50 = straight. 51–95 swings; below 50 pushes the other way.' },
  asPattern: { l: 'Pattern', min: 0, max: 15, step: 1, def: 0, fmt: (v) => '' + (v + 1), h: 'One of 16 rhythm patterns.' },
  asReset: { l: 'Reset', min: 0, max: 32, step: 1, def: 0, fmt: (v) => (v ? v + ' st' : 'Off'), h: 'Restarts the arpeggio every N steps, e.g. 8 or 16 to start each bar.' },
  arpDir: { l: 'Direction', c: ['Up', 'Down', 'Up-Down', 'Up|Down', 'Down-Up', 'Down|Up', 'Random', 'As played'], def: 0, h: '"|" repeats the end notes when turning around.' },
  arpOct: { l: 'Octaves', min: 1, max: 4, step: 1, def: 1, fmt: (v) => v + ' oct', h: 'Octave range of the arpeggio.' },
  seqDir: { l: 'Direction', c: ['Forward', 'Backward', 'Ping-pong', 'Ping-pong|', 'One-shot', 'Random'], def: 0, h: '"|" repeats the end steps. One-shot plays once and stops.' },
  seqReset: { l: 'Reset', c: ['Start', 'None', 'Random'], def: 0, h: 'Where the sequence starts on a new note: from step 1, where it stopped, or a random step.' },
  seqScale: { l: 'Scale', c: ['Chromatic', 'Major', 'Minor', 'Dorian', 'Mixolydian', 'Pent. major', 'Pent. minor', 'Harm. minor', 'Lydian dominant', 'Lydian', 'Phrygian'], def: 0, h: 'Other than Chromatic, notes move up to the next note of the scale.' },
  seqRoot: { l: 'Root', c: NOTES, def: 0, h: 'Key note of the scale.' },
  seqLen: { l: 'Length', min: 1, max: 32, step: 1, def: 16, fmt: (v) => '' + v, h: 'Number of steps.' },

  // settings: stored once, not in presets
  tCh: { l: 'Texture channel', c: CHANS, def: 0, g: 1, h: 'MIDI channel Texture listens to.' },
  lCh: { l: 'Lines channel', c: CHANS, def: 0, g: 1, h: 'MIDI channel Lines listens to.' },
  tune: { l: 'Master tune', min: -100, max: 100, step: 1, def: 0, fmt: (v) => sgn(Math.round(v)) + ' ct', g: 1, h: 'Pitch of A4 relative to 440 Hz, in cents.' },
  syncExt: { l: 'Tempo', c: ['Intern', 'Extern'], def: 0, g: 1, h: 'Extern follows incoming MIDI clock.' },
  asOut: { l: 'Send arp/seq notes', c: onoff, def: 0, g: 1, h: 'Sends the arp/seq notes to the MIDI output port.' },
  outCh: { l: 'Send channel', c: CHANS.slice(1), def: 0, g: 1, h: 'MIDI channel for sent notes.' },
  mpe: { l: 'MPE', c: onoff, def: 0, g: 1, h: 'MIDI Polyphonic Expression.' },
  mpeZones: { l: 'Zones', c: ['One', 'Two'], def: 0, g: 1, h: 'Two zones: lower zone plays Texture, upper zone plays Lines.' },
  mpeMax: { l: 'Channels', min: 1, max: 15, step: 1, def: 15, fmt: (v) => '' + v, g: 1, h: 'Member channels with one zone.' },
  mpeLower: { l: 'Lower chans', min: 1, max: 13, step: 1, def: 7, fmt: (v) => '' + v, g: 1, h: 'Member channels of the lower zone with two zones.' },
  theme: { l: 'Theme', c: ['Auto', 'Light', 'Dark'], def: 0, g: 1, h: 'Colour theme.' },
};
for (const k in PD) { const d = PD[k]; if (d.c) { d.min = 0; d.max = d.c.length - 1; d.step = 1; } else { d.min ??= 0; d.max ??= 1; } }
const fxCtl2 = (v) => {
  const t = S.fxType;
  if (t === 10) return WAVES5[Math.min(4, Math.floor(v * 5))];
  if (t === 11) return CURVES[Math.min(4, Math.floor(v * 5))];
  if (t >= 12) return sec(0.02 + v * v * 1.48);
  return pct(v);
};
const shimPitch = (v) => (S.rvStep ? sgn(Math.round(v)) : (v > 0 ? '+' : '') + v.toFixed(1)) + ' st';

const PATTERNS = [
  'xxxxxxxxxxxxxxxx', 'x.x.x.x.x.x.x.x.', 'xx.xxx.xxx.xxx.x', 'x..x..x.x..x..x.',
  'xxx.xxx.xxx.xxx.', 'x.xxx.xxx.xxx.xx', 'x..xx..xx..xx..x', 'xx.x.xx.xx.x.xx.',
  'x...x.x.x...x.x.', 'x.x..x.xx.x..x.x', 'xxx.xx.xxxx.xx.x', 'x..x.x..x..x.x..',
  'x.xx.x.xx.xx.x.x', 'xx..xx..xx..xx..', 'x.....x.....x...', 'x.x.xx.x.xxx..x.',
];
const defSteps = () => Array.from({ length: 32 }, (_, i) => ({ on: true, off: [0, 12, 7, 3, 0, 10, 7, 5][i % 8], vel: 0.8 }));

// ---------------------------------------------------------------- factory presets
const FACTORY = [
  ['Velvet Strings', 'Strings', { tType: 0, tVar: 0.12, tAnimDepth: 0.25, tAnimRate: 0.3, tEnsType: 1, tEnsDepth: 0.85, tA: 0.45, tR: 1.4, rvMix: 0.35, rvDecay: 0.65, fxType: 0, tVib: 0.15, tVibSrc: 0, tRoute: 1 }],
  ['Phase Choir', 'Pad', { tType: 0, tVar: 0.95, tAnimDepth: 0.1, tPhaser: 0.55, tEnsType: 2, tEnsDepth: 0.7, tA: 0.6, tR: 1.8, rvMix: 0.45, rvDecay: 0.75, rvShimmer: 0.3, fxType: 0, tRoute: 1 }],
  ["Organ 4'", 'Keys', { tType: 1, tVar: 0.75, tAnimDepth: 0, tEnsType: 3, tEnsDepth: 0.6, tA: 0.008, tD: 0.3, tS: 1, tR: 0.15, rvMix: 0.2, fxType: 10, fxMix: 0.35, fxP1: 0.55, fxFb: 0, fxP2: 0.3 }],
  ['Glass Shimmer', 'Pad', { tType: 8, tVar: 0.35, tAnimDepth: 0.5, tAnimRate: 0.3, e2Depth: 0.3, e2A: 1.5, e2D: 3, tCut: 62, tRes: 0.25, tEnsType: 3, tA: 0.8, tR: 3, rvMix: 0.55, rvDecay: 0.85, rvShimmer: 0.7, rvPitch: 7, rvPitch2: 12, fxType: 0, tRoute: 1 }],
  ['Vowel Pad', 'Pad', { tType: 4, tVar: 0.2, tAnimDepth: 0.7, tAnimRate: 0.25, tEnsType: 1, tEnsDepth: 0.6, tA: 0.5, tR: 1.6, tCut: 70, rvMix: 0.4, fxType: 0, flavor: 0.4, tRoute: 1 }],
  ['Sync Sweep', 'Keys', { tType: 5, tVar: 0.1, e2Depth: 0.7, e2A: 0.002, e2D: 1.2, e2S: 0.1, tCut: 58, tRes: 0.35, e3Depth: 0.3, e3D: 0.8, tA: 0.003, tD: 1, tS: 0.6, tR: 0.4, tEnsType: 0, fxType: 13, fxMix: 0.35, fxP1: 0.45, fxFb: 0.55, rvMix: 0.2 }],
  ['Fold Drone', 'FX', { tType: 9, tVar: 0.2, tAnimDepth: 0.8, tAnimRate: 0.15, tCut: 45, tRes: 0.5, tLfoDepth: 0.4, tLfoRate: 0.15, tLfoShape: 1, tA: 2, tR: 4, tEnsType: 1, rvMix: 0.5, rvDecay: 0.9, fxType: 14, fxMix: 0.3, fxP1: 0.4, fxFb: 0.6, fxP2: 0.3 }],
  ['FM Bells', 'Keys', { tType: 15, tVar: 0.4, e2Depth: 0.6, e2A: 0.001, e2D: 1.5, e2S: 0, tA: 0.001, tD: 3, tS: 0, tR: 2.5, tEnsType: 0, fxType: 13, fxMix: 0.3, fxP1: 0.5, fxFb: 0.5, rvMix: 0.4, rvDecay: 0.75 }],
  ['Tine Piano', 'Keys', { tType: 16, tVar: 0.3, e2Depth: 0.7, e2A: 0.001, e2D: 0.9, e2S: 0.15, tA: 0.001, tD: 2.2, tS: 0.25, tR: 0.5, tEnsType: 3, tEnsDepth: 0.5, fxType: 10, fxMix: 0.4, fxP1: 0.45, fxFb: 0, fxP2: 0.4, rvMix: 0.25 }],
  ['Brass Section', 'Pad', { tType: 17, tVar: 0.45, e2Depth: 0.5, e2A: 0.12, e2D: 0.6, e2S: 0.4, tA: 0.06, tD: 0.5, tS: 0.85, tR: 0.35, tEnsType: 2, tEnsDepth: 0.5, tFmFb: 0.2, rvMix: 0.3, fxType: 0, tRoute: 1 }],
  ['Metal Arp', 'Seq', { tType: 20, tVar: 0.55, e2Depth: 0.6, e2A: 0.001, e2D: 0.4, e2S: 0, tA: 0.001, tD: 0.6, tS: 0, tR: 0.5, asMode: 1, lAs: 0, arpDir: 2, arpOct: 2, asRate: 6, asGate: 0.6, fxType: 13, fxMix: 0.4, fxP1: 0.5, fxFb: 0.42, rvMix: 0.4, rvShimmer: 0.4 }],
  ['Seq Bass + Pad', 'Seq', { tType: 0, tVar: 0.3, tEnsType: 1, tA: 0.6, tR: 1.5, tLevel: 0.6, tAs: 0, lLevel: 0.85, lWave: 1, lShape: 0.15, lDetune: 0.15, lEnvMode: 0, lDec: 0.25, lTone: 0.35, lRes: 0.6, lOct: -1, asMode: 2, asRate: 6, asGate: 0.5, seqScale: 2, rvMix: 0.3, lRoute: 2, tRoute: 1 }],
  ['Split Pad | Lead', 'Lead', { kbMode: 1, splitNote: 60, tType: 0, tVar: 0.2, tEnsType: 1, tA: 0.4, tR: 1.2, lLevel: 0.8, lWave: 0, lShape: 0.7, lDetune: 0.1, lVib: 0.3, lVibSrc: 1, lEnvMode: 1, lAtk: 0.02, lDec: 0.4, lTone: 0.6, lRes: 0.3, lMode: 2, lGlideMode: 2, lGlide: 0.25, fxType: 12, fxMix: 0.25, fxP1: 0.35, fxFb: 0.4, tRoute: 1 }],
  ['Fuzz Lead', 'Lead', { tLevel: 0, lLevel: 0.85, lWave: 0, lShape: 0.75, lDetune: 0.62, lVib: 0.4, lVibSrc: 0, lEnvMode: 1, lAtk: 0.01, lDec: 0.4, lTone: 0.6, lMode: 2, lGlideMode: 1, lGlide: 0.3, fxType: 11, fxMix: 0.7, fxP1: 0.6, fxFb: 0.7, fxP2: 0.5, rvMix: 0.3 }],
  ['PWM Duo', 'Pad', { tType: 6, tVar: 0.2, tAnimDepth: 0.6, tAnimRate: 0.35, tCut: 55, e3Depth: 0.35, e3A: 0.4, tA: 0.2, tR: 0.8, tEnsType: 1, lLevel: 0.6, lWave: 1, lShape: 0.6, lPwm: 0.6, lTrem: 0.3, lEnvMode: 1, lAtk: 0.1, lDec: 0.8, tLevel: 0.65, rvMix: 0.35, tRoute: 1, lRoute: 1 }],
  ['Crushed Digital', 'FX', { tType: 10, tVar: 0.5, tAnimDepth: 0.4, tA: 0.01, tD: 0.8, tS: 0.5, tR: 0.6, tEnsType: 0, tCut: 75, fxType: 11, fxMix: 0.6, fxP1: 0.7, fxFb: 0.7, fxP2: 0.4, rvMix: 0.2 }],
  ['Poly Saw Pad', 'Pad', { tType: 2, tVar: 0.3, tAnimDepth: 0.3, tAnimRate: 0.25, e2Depth: 0.4, e2A: 2, e2D: 4, e2S: 0.5, tA: 1, tR: 2, tEnsType: 1, tEnsDepth: 0.6, tCut: 66, rvMix: 0.45, rvDecay: 0.8, fxType: 2, fxMix: 0.3, fxP1: 0.3, fxFb: 0.2, fxP2: 0.5 }],
  ['Vibes', 'Keys', { tType: 14, tVar: 0.2, tA: 0.001, tD: 2.5, tS: 0, tR: 1.5, tEnsType: 0, fxType: 10, fxMix: 0.5, fxP1: 0.5, fxFb: 0, fxP2: 0.5, rvMix: 0.3 }],
  ['Reed Organ', 'Keys', { tType: 11, tVar: 0.4, tA: 0.02, tD: 0.3, tS: 0.9, tR: 0.3, tEnsType: 3, tEnsDepth: 0.5, fxType: 8, fxMix: 0.4, fxP1: 0.35, fxFb: 0.3, fxP2: 0.6, rvMix: 0.25 }],
  ['Air Choir', 'Pad', { tType: 13, tVar: 0.3, tAnimDepth: 0.6, tAnimRate: 0.2, tAnimWave: 1, tA: 1.4, tR: 3, tEnsType: 1, tEnsDepth: 0.8, rvMix: 0.55, rvDecay: 0.85, rvShimmer: 0.5, rvShMode: 2, rvPitch: 12, tRoute: 1, flavor: 0.3 }],
  ['Clav Funk', 'Keys', { tType: 21, tVar: 0.5, e2Depth: 0.5, e2A: 0.001, e2D: 0.3, e2S: 0.2, tA: 0.001, tD: 0.5, tS: 0.3, tR: 0.1, tEnsType: 0, fxType: 4, fxMix: 0.35, fxP1: 0.4, fxFb: 0.5, fxP2: 0.6, rvMix: 0.15 }],
  ['Marimba Seq', 'Seq', { tType: 22, tVar: 0.3, e2Depth: 0.4, e2A: 0.001, e2D: 0.3, e2S: 0, tA: 0.001, tD: 0.8, tS: 0, tR: 0.6, asMode: 2, lAs: 0, asRate: 6, seqScale: 6, seqDir: 2, fxType: 13, fxMix: 0.3, fxP1: 0.4, fxFb: 0.5, rvMix: 0.3 }],
  ['FM Soft Pad', 'Pad', { tType: 23, tVar: 0.4, tAnimDepth: 0.3, tA: 1.2, tR: 2.5, tS: 0.9, e2Depth: 0.3, e2A: 2, e2D: 3, e2S: 0.6, tEnsType: 1, rvMix: 0.5, rvDecay: 0.8, tRoute: 1 }],
  ['Bright Strings 8va', 'Strings', { tType: 0, tStrOct: 1, tVar: 0.05, tA: 0.3, tR: 1.2, tEnsType: 1, tEnsDepth: 0.9, fxType: 0, rvMix: 0.4, rvShimmer: 0.2, tRoute: 1, tPhaser: 0.2 }],
].map(([name, cat, p]) => ({ name, cat, params: { ...p, _v: 2 } }));

// ---------------------------------------------------------------- migration of presets saved by the first version
function migrate(p) {
  if (!p || p._v === 2) return p;
  const o = { ...p };
  const t = p.tType | 0;
  if (t >= 2 && t <= 9) o.tType = t + 1; else if (t >= 10) o.tType = t + 5;
  if ('tOct' in p) { o.tPitch = (p.tOct | 0) * 12; o.tStrOct = p.tOct > 0 ? 2 : 0; delete o.tOct; }
  const conv = (hzv) => Math.max(0, Math.min(1, Math.log(hzv / 0.05) / Math.log(800)));
  if ('tAnimRate' in p) o.tAnimRate = conv(0.03 * 2 ** (p.tAnimRate * 8));
  if ('tVibRate' in p) o.tVibRate = conv(2 + p.tVibRate * 6);
  if ('tLfoShape' in p) o.tLfoShape = [0, 1, 3, 2, 5][p.tLfoShape | 0] ?? 0;
  if ('fxType' in p) {
    const ft = p.fxType | 0;
    o.fxType = [1, 4, 7, 12, 13, 14, 11, 11, 11, 10, 10, 1, 7, 4][ft] ?? 12;
    if (ft >= 3 && ft <= 5) { o.fxP1 = p.fxFb ?? 0.4; o.fxFb = p.fxP1 ?? 0.45; o.fxP2 = 1 - (p.fxP2 ?? 0.5); }
    if (ft === 7) o.fxFb = 0.65; else if (ft === 8) o.fxFb = 0.9; else if (ft === 6) o.fxFb = 0.25;
  }
  const route = (fx, rv) => ((fx ?? 0.5) >= 0.5 ? 0 : (rv ?? 0.5) > 0.3 ? 1 : 2);
  o.tRoute = route(p.tSendFx, p.tSendRv); o.lRoute = route(p.lSendFx, p.lSendRv);
  for (const k of ['tSendFx', 'tSendRv', 'lSendFx', 'lSendRv']) delete o[k];
  const SH = [-24, -12, -7, -5, 0, 5, 7, 12, 19, 24], cl = (x) => Math.max(-12, Math.min(12, x));
  if ('rvPitch' in p) o.rvPitch = cl(SH[p.rvPitch | 0] ?? 12);
  if ('rvPitch2' in p) o.rvPitch2 = p.rvPitch2 > 0 ? cl(SH[(p.rvPitch2 | 0) - 1] ?? 0) : 0;
  if ('asRate' in p) o.asRate = [0, 3, 5, 6, 8, 9][p.asRate | 0] ?? 6;
  if ('arpDir' in p) o.arpDir = [0, 1, 2, 4, 6, 7][p.arpDir | 0] ?? 0;
  if ('seqDir' in p) o.seqDir = [0, 1, 2, 5][p.seqDir | 0] ?? 0;
  if ('asSwing' in p) o.asSwing = Math.round(50 + p.asSwing * 25);
  if ('asTarget' in p) { const a = p.asTarget | 0; o.tAs = a !== 1 ? 1 : 0; o.lAs = a !== 0 ? 1 : 0; delete o.asTarget; }
  if ((p.kbMode | 0) === 2) o.kbMode = 0;
  if ('lGlide' in p && p.lGlide > 0) o.lGlideMode = (p.lMode | 0) === 2 ? 2 : 1;
  o._v = 2;
  return o;
}

// ---------------------------------------------------------------- state
const S = {};
for (const k in PD) S[k] = PD[k].def;
let steps = defSteps();
let ctx = null, node = null, analyser = null, midiAcc = null, outPort = null;
const ui = {};              // id -> [widgets]
const LS = 'cwc-state-v1', LSU = 'cwc-user-presets-v1', LSM = 'cwc-midimap-v1', LSS = 'cwc-settings-v1', LSF = 'cwc-favs-v1';
let midiMap = JSON.parse(localStorage.getItem(LSM) || '{}');
let favs = new Set(JSON.parse(localStorage.getItem(LSF) || '[]'));
let learning = null, learnMode = false;
let dirty = false;
const $ = (id) => document.getElementById(id);

function send(msg) { if (node) node.port.postMessage(msg); }
function setParam(id, v, from, quiet) {
  const d = PD[id]; if (!d) return;
  v = Math.min(d.max, Math.max(d.min, +v));
  if (d.step) v = Math.round(v / d.step) * d.step;
  S[id] = v;
  for (const w of ui[id] || []) if (w !== from) w.set(v);
  send({ type: 'param', id, value: v });
  onParamChanged(id);
  if (d.g) saveSettings();
  else { if (!quiet && !dirty) setDirty(true); saveSoon(); }
  if (from) info(id);
}
const bind = (id, w) => { (ui[id] ||= []).push(w); return w; };
const refresh = (id) => { for (const w of ui[id] || []) w.set(S[id]); };

// ---------------------------------------------------------------- widgets
function norm(d, v) { return d.curve === 'exp' ? Math.log(v / d.min) / Math.log(d.max / d.min) : (v - d.min) / (d.max - d.min); }
function denorm(d, k) { k = Math.min(1, Math.max(0, k)); return d.curve === 'exp' ? d.min * (d.max / d.min) ** k : d.min + k * (d.max - d.min); }
const fmtv = (id, v = S[id]) => { const d = PD[id]; return d.c ? d.c[v] : d.fmt ? d.fmt(v) : pct(v); };
const arcPath = (a0, a1) => {
  const r = 18, p = (a) => [24 + r * Math.sin(a), 24 - r * Math.cos(a)];
  const [x0, y0] = p(a0), [x1, y1] = p(a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
};
const A0 = -0.75 * Math.PI, A1 = 0.75 * Math.PI;

// parse a typed value: understands "ms", "s", "%", "st", "ct", note names and plain numbers
function parseEntry(id, txt) {
  const d = PD[id]; txt = txt.trim();
  if (d.fmt === NOTE) { const m = /^([A-Ga-g])(#?)(-?\d)$/.exec(txt); if (m) return NOTES.indexOf(m[1].toUpperCase() + m[2]) + (+m[3] + 1) * 12; }
  let x = parseFloat(txt.replace(',', '.')); if (!Number.isFinite(x)) return null;
  if (/ms$/i.test(txt)) x /= 1000;
  if (!d.fmt && d.min === 0 && d.max === 1) x /= 100;               // shown as 0..100
  if (d.fmt === bip) x /= 100;
  if (id === 'tCut') x = x <= 1 ? x * 100 : x;
  if (id === 'rvColor') x = (x / 100 + 1) / 2;
  return x;
}

function knob(id, host) {
  const d = PD[id], mini = host.hasAttribute('data-mini');
  const el = document.createElement('div');
  el.className = 'knob' + (mini ? ' mini' : ''); el.tabIndex = 0; el.setAttribute('role', 'slider');
  el.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true"><path class="track" d="${arcPath(A0, A1)}"/><path class="arc"/><circle class="cap" cx="24" cy="24" r="12"/><line class="ptr" x1="24" y1="24" x2="24" y2="14"/></svg><span class="kl"></span><span class="kv"></span><span class="cc"></span>`;
  const arc = el.querySelector('.arc'), ptr = el.querySelector('.ptr'), kl = el.querySelector('.kl'), kv = el.querySelector('.kv'), cc = el.querySelector('.cc');
  let disabled = false;
  const w = {
    el, id,
    label(t) { kl.textContent = t; el.setAttribute('aria-label', t); },
    disable(on) { disabled = on; el.classList.toggle('dis', on); el.setAttribute('aria-disabled', on); },
    set(v) {
      const k = norm(d, v), a = A0 + k * (A1 - A0);
      const zero = d.min < 0 ? A0 + norm(d, 0) * (A1 - A0) : A0;
      arc.setAttribute('d', Math.abs(a - zero) < 0.01 ? '' : arcPath(Math.min(zero, a), Math.max(zero, a)));
      ptr.setAttribute('transform', `rotate(${(a * 180) / Math.PI} 24 24)`);
      const txt = fmtv(id, v);
      kv.textContent = txt;
      el.setAttribute('aria-valuenow', +(+v).toFixed(4)); el.setAttribute('aria-valuetext', txt);
    },
    showCC() { const c = Object.keys(midiMap).find((x) => midiMap[x] === id); cc.textContent = c ? 'CC' + c : ''; },
  };
  el.setAttribute('aria-valuemin', d.min); el.setAttribute('aria-valuemax', d.max);
  w.label(d.l || id);
  const change = (k) => { if (!disabled) setParam(id, denorm(d, k), w); };
  let startY = 0, startK = 0, moved = false, onValue = false;
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('input')) return;
    if (learnMode) { armLearn(id, el); e.preventDefault(); return; }
    onValue = e.target === kv; el.setPointerCapture(e.pointerId); startY = e.clientY; startK = norm(d, S[id]); moved = false; el.focus();
  });
  el.addEventListener('pointermove', (e) => {
    if (!el.hasPointerCapture(e.pointerId)) return;
    if (Math.abs(startY - e.clientY) > 2) moved = true;
    change(startK + (startY - e.clientY) / (e.shiftKey ? 2000 : 200)); w.set(S[id]);
  });
  el.addEventListener('pointerup', () => { if (!moved && onValue && !learnMode) entry(); onValue = false; });
  el.addEventListener('wheel', (e) => {
    if (disabled) return;
    e.preventDefault();
    const st = d.step ? d.step / (d.max - d.min) : (e.shiftKey ? 0.002 : 0.02);
    change(norm(d, S[id]) - Math.sign(e.deltaY) * st); w.set(S[id]);
  }, { passive: false });
  el.addEventListener('dblclick', (e) => { if (e.target.closest('input')) return; setParam(id, d.def, w); w.set(S[id]); });
  el.addEventListener('keydown', (e) => {
    if (e.target !== el) return;
    if (e.key === 'Enter') { entry(); e.preventDefault(); return; }
    const st = d.step ? d.step / (d.max - d.min) : e.shiftKey ? 0.002 : 0.02;
    const k = norm(d, S[id]);
    const m = { ArrowUp: st, ArrowRight: st, ArrowDown: -st, ArrowLeft: -st, PageUp: 0.1, PageDown: -0.1 }[e.key];
    if (m !== undefined) { change(k + m); w.set(S[id]); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === 'Home') { change(0); w.set(S[id]); e.preventDefault(); }
    else if (e.key === 'End') { change(1); w.set(S[id]); e.preventDefault(); }
  });
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); armLearn(id, el); });
  el.addEventListener('pointerenter', () => info(id));
  el.addEventListener('focus', () => info(id));
  function entry() {
    if (disabled) return;
    const inp = document.createElement('input'); inp.className = 'ent'; inp.value = kv.textContent; inp.setAttribute('aria-label', (d.l || id) + ' value');
    kv.replaceWith(inp); inp.focus(); inp.select();
    let closed = false;
    const done = (ok) => {
      if (closed) return; closed = true;
      if (ok) { const x = parseEntry(id, inp.value); if (x !== null) setParam(id, x, w); }
      inp.replaceWith(kv); w.set(S[id]); el.focus();
    };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') done(true); else if (e.key === 'Escape') done(false); });
    inp.addEventListener('blur', () => done(true));
  }
  host.replaceWith(el);
  w.set(S[id]); w.showCC();
  return bind(id, w);
}

function segmented(id, host) {
  const d = PD[id], el = document.createElement('div');
  el.className = 'seg'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', d.l || id);
  if (host.hasAttribute('data-label') || ['tAs', 'lAs', 'tPbOn', 'tMwOn', 'tAtOn', 'tSusOn', 'lPbOn', 'lMwOn', 'lAtOn', 'lSusOn'].includes(id)) {
    const s = document.createElement('span'); s.className = 'seglab'; s.textContent = d.l; el.appendChild(s);
  }
  const btns = d.c.map((t, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = t;
    b.addEventListener('click', () => { if (learnMode) { armLearn(id, el); return; } setParam(id, i, w); });
    el.appendChild(b); return b;
  });
  el.addEventListener('pointerenter', () => info(id));
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); armLearn(id, el); });
  host.replaceWith(el);
  const w = { el, id, set(v) { btns.forEach((b, i) => b.setAttribute('aria-pressed', i === v)); } };
  w.set(S[id]); return bind(id, w);
}
function selectW(id, host) {
  const d = PD[id], el = document.createElement('select');
  el.setAttribute('aria-label', d.l || id);
  d.c.forEach((t, i) => el.add(new Option(t, i)));
  el.addEventListener('change', () => setParam(id, +el.value, w));
  el.addEventListener('pointerenter', () => info(id));
  el.addEventListener('focus', () => info(id));
  el.addEventListener('mousedown', (e) => { if (learnMode) { e.preventDefault(); armLearn(id, el); } });
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); armLearn(id, el); });
  host.replaceWith(el);
  const w = { el, id, set(v) { el.value = v; } };
  w.set(S[id]); return bind(id, w);
}
function mountWidgets(root) {
  root.querySelectorAll('[data-k]').forEach((h) => knob(h.dataset.k, h));
  root.querySelectorAll('[data-c]').forEach((h) => segmented(h.dataset.c, h));
  root.querySelectorAll('[data-s]').forEach((h) => selectW(h.dataset.s, h));
}

// ---------------------------------------------------------------- info line, MIDI learn
let infoT = 0;
function info(id) {
  const d = PD[id]; if (!d) return;
  clearTimeout(infoT);
  $('info').textContent = `${d.l || id}: ${fmtv(id)} · ${d.h || ''}`;
}
function armLearn(id, el) {
  document.querySelectorAll('.learn').forEach((x) => x.classList.remove('learn'));
  if (learning === id) { learning = null; return; }
  learning = id; el.classList.add('learn');
  $('info').textContent = `Learn: move a knob on your MIDI controller to control ${PD[id].l || id}.`;
}
function setLearnMode(on) {
  learnMode = on; $('learn').setAttribute('aria-pressed', on); document.body.classList.toggle('learning', on);
  if (!on) { learning = null; document.querySelectorAll('.learn').forEach((x) => x.classList.remove('learn')); }
  $('info').textContent = on ? 'Learn is on: click a control, then move a knob on your MIDI controller. Press Learn again to finish.' : '';
}

// ---------------------------------------------------------------- texture: family, type, depth, pitch, envelopes
function typeUI() {
  const seg = $('famseg'), sel = $('typesel');
  const famBtns = FAMILIES.map(([name, list], fi) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = name;
    b.addEventListener('click', () => { if (FAMILY_OF(S.tType) !== fi) setParam('tType', list[0][0], null); });
    seg.appendChild(b); return b;
  });
  for (const [name, list] of FAMILIES) {
    const g = document.createElement('optgroup'); g.label = name;
    for (const [i, n] of list) g.appendChild(new Option(n, i));
    sel.appendChild(g);
  }
  sel.addEventListener('change', () => setParam('tType', +sel.value));
  sel.addEventListener('pointerenter', () => info('tType'));
  bind('tType', { set(v) { sel.value = v; famBtns.forEach((b, i) => b.setAttribute('aria-pressed', i === FAMILY_OF(v))); } }).set(S.tType);
}
let envSel = 0;
const ENV = { amp: ['tA', 'tD', 'tS', 'tR'], wave: ['e2A', 'e2D', 'e2S', 'e2R', 'e2Depth'], mod: ['e2A', 'e2D', 'e2S', 'e2R', 'e2Depth'], filter: ['e3A', 'e3D', 'e3S', 'e3R', 'e3Depth'] };
const envList = () => { const k = KIND(S.tType); return k === 'str' ? ['amp'] : k === 'fm' ? ['amp', 'mod'] : ['amp', 'wave', 'filter']; };
const ENVNAME = { amp: 'Amp', wave: 'Wave', mod: 'Mod', filter: 'Filter' };
function buildEnv() {
  const tabs = $('envtabs'), box = $('envknobs');
  for (const ids of Object.values(ENV)) for (const k of ids) if (ui[k]) ui[k] = ui[k].filter((w) => w.el.isConnected && !box.contains(w.el));
  tabs.innerHTML = ''; box.innerHTML = '';
  const list = envList();
  if (envSel >= list.length) envSel = 0;
  const cur = list[envSel];
  $('envtitle').textContent = ENVNAME[cur] + ' envelope';
  if (list.length > 1) list.forEach((name, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab'); b.id = 'envtab-' + name;
    b.textContent = ENVNAME[name]; b.setAttribute('aria-selected', i === envSel); b.setAttribute('aria-controls', 'envknobs'); b.tabIndex = i === envSel ? 0 : -1;
    b.addEventListener('click', () => { envSel = i; buildEnv(); });
    b.addEventListener('keydown', (e) => {
      const dlt = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!dlt) return;
      envSel = (envSel + dlt + list.length) % list.length; buildEnv(); tabs.children[envSel]?.focus(); e.preventDefault();
    });
    tabs.appendChild(b);
  });
  for (const id of ENV[cur]) { const h = document.createElement('div'); box.appendChild(h); knob(id, h); }
  if (cur !== 'amp') ui[ENV[cur][4]].at(-1).label(cur === 'filter' ? 'Amount' : 'Amount');
  drawCurves();
}
function curvePath(a, d, s, r, trig) {
  const T = (x) => Math.log1p(x * 8) / Math.log1p(64) * 30;   // log-ish time axis
  const xa = T(a), xd = xa + T(d), xs = trig ? xd : xd + 14, xr = xs + (trig ? 0 : T(r));
  const ys = 30 - (trig ? 0 : s) * 28;
  return `M0 30 L${xa.toFixed(1)} 2 L${xd.toFixed(1)} ${(trig ? 30 : ys).toFixed(1)} L${xs.toFixed(1)} ${(trig ? 30 : ys).toFixed(1)} L${Math.min(100, xr).toFixed(1)} 30 Z`;
}
function drawCurves() {
  const cur = envList()[envSel] || 'amp', ids = ENV[cur];
  $('envcurve').firstElementChild.setAttribute('d', curvePath(S[ids[0]], S[ids[1]], S[ids[2]], S[ids[3]], false));
  const tr = S.lEnvMode === 0;
  $('lcurve').firstElementChild.setAttribute('d', curvePath(S.lAtk, S.lDec, 1, S.lDec, tr));
}
function applyKind() {
  const kind = KIND(S.tType), t = S.tType;
  $('family').textContent = ['Strings', 'Wavetable', 'FM'][FAMILY_OF(t)];
  document.querySelectorAll('fieldset[data-kinds]').forEach((f) => {
    const on = f.dataset.kinds.split(' ').includes(kind);
    f.classList.toggle('off', !on); f.toggleAttribute('aria-disabled', !on);
    f.querySelectorAll('.knob').forEach((k) => { k.tabIndex = on ? 0 : -1; });
  });
  // the Depth slot: phaser for Strings, envelope amount for Wavetable and FM
  const ph = ui.tPhaser[0], ed = ui.e2Depth.find((w) => $('depthSlot').contains(w.el));
  ph.el.classList.toggle('hidden', kind !== 'str'); ed.el.classList.toggle('hidden', kind === 'str');
  ed.label(kind === 'fm' ? 'Depth · mod env' : 'Depth · wave env'); ph.label('Depth · phaser');
  const so = ui.tStrOct[0], tp = ui.tPitch[0];
  so.el.classList.toggle('hidden', kind !== 'str'); tp.el.classList.toggle('hidden', kind === 'str');
  ui.tVar[0].label(kind === 'str' ? 'Variation' : kind === 'wt' ? 'Variation · pos' : 'Variation · FM');
  modsChanged();
}
// "N changed" counters on the drawers
function modsChanged() {
  for (const id of ['tmods', 'lmods']) {
    const box = $(id); let n = 0;
    box.querySelectorAll('fieldset:not(.off) .knob, fieldset:not(.off) select').forEach((el) => {
      const w = Object.values(ui).flat().find((x) => x.el === el);
      if (w && Math.abs(S[w.id] - PD[w.id].def) > 1e-6) n++;
    });
    box.querySelector('.changed').textContent = n ? `(${n} changed)` : '';
  }
}

function fxLabels() {
  const f = FXT[S.fxType][1], off = !f;
  const L = f || ['Amount', 'Control', 'Control 2', 'Amount 2'];
  [['fxMix', 0], ['fxP1', 1], ['fxFb', 2], ['fxP2', 3]].forEach(([id, i]) => { ui[id][0].label(L[i]); ui[id][0].disable(off); refresh(id); });
}
function onParamChanged(id) {
  if (id === 'tType') { applyKind(); buildEnv(); }
  if (id === 'fxType') fxLabels();
  if (id === 'asMode') applyAs();
  if (id === 'asPattern') drawPattern();
  if (id === 'seqLen') drawSteps();
  if (id === 'splitNote' || id === 'kbMode') markSplit();
  if (id === 'lWave') ui.lPwm[0].disable(S.lWave === 0);
  if (id === 'rvStep') { refresh('rvPitch'); refresh('rvPitch2'); }
  if (id === 'rvMix' || id === 'rvShimmer') $('rvhint').hidden = !(S.rvMix < 0.01 && S.rvShimmer > 0);
  if (/^(t[ADSR]|e[23][ADSR]|lAtk|lDec|lEnvMode)$/.test(id)) drawCurves();
  if (id === 'theme') applyTheme();
  if (id === 'mpe') send({ type: 'mpe', on: !!S.mpe });
  if (id === 'outCh' || id === 'asOut') { /* used when notes are sent */ }
  if ($('tmods').contains(ui[id]?.[0]?.el) || $('lmods').contains(ui[id]?.[0]?.el)) modsChanged();
}
function applyAs() { document.querySelectorAll('[data-as]').forEach((el) => el.classList.toggle('hidden', +el.dataset.as !== S.asMode)); }
function drawPattern() { $('pattern').innerHTML = Array.from(PATTERNS[S.asPattern], (c) => `<i class="${c === 'x' ? 'on' : ''}"></i>`).join(''); }
function applyTheme() {
  const t = S.theme, dark = t === 2 || (t === 0 && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#2b2622' : '#f3ece0';
}

// ---------------------------------------------------------------- details sheets
let noteArm = null;   // param id waiting for the next played note
function buildDetails(eng) {
  const host = document.querySelector(`.details[data-eng="${eng}"]`), p = eng;
  const lines = eng === 'l';
  host.innerHTML = `
    <div class="sect"><h3>Arp / sequencer and effects</h3><div class="row"><div data-c="${p}As" data-label></div><div data-c="${p}Route"></div></div></div>
    ${lines ? `<div class="sect"><h3>Voices</h3><div class="row"><div data-c="lMode"></div><div data-c="lGlideMode"></div><div data-k="lGlide" data-mini></div></div></div>` : ''}
    <div class="sect"><h3>Playing</h3><div class="row"><div data-k="${p}Vel" data-mini></div><div data-k="${p}Bend" data-mini></div><div data-k="${p}Tr" data-mini></div></div></div>
    <div class="sect"><h3>Key range and split</h3>
      <div class="row"><div data-k="${p}Lo" data-mini></div><button type="button" class="sm" data-arm="${p}Lo">Set from key</button>
      <div data-k="${p}Hi" data-mini></div><button type="button" class="sm" data-arm="${p}Hi">Set from key</button></div>
      <div class="row"><div data-c="kbMode"></div><button type="button" class="sm" data-split>Set split from key</button><button type="button" class="sm" data-midc>Mid C</button><button type="button" class="sm" data-clear>Clear split…</button></div>
    </div>
    <div class="sect"><h3>MIDI controllers</h3><div class="row"><div data-c="${p}PbOn"></div><div data-c="${p}MwOn"></div><div data-c="${p}AtOn"></div><div data-c="${p}SusOn"></div></div></div>
    <div class="sect"><h3>Load ${lines ? 'Lines' : 'Texture'} from another preset</h3><div class="row"><select class="srcsel" aria-label="Preset to load from"></select><button type="button" class="sm" data-loadeng>Load</button></div></div>`;
  mountWidgets(host);
  host.querySelectorAll('[data-arm]').forEach((b) => b.addEventListener('click', () => { noteArm = b.dataset.arm; $('info').textContent = 'Play a key to set ' + PD[noteArm].l + '.'; }));
  host.querySelector('[data-split]').addEventListener('click', () => { splitArm = true; $('setsplit').classList.add('armed'); $('info').textContent = 'Play a key to set the split note.'; });
  host.querySelector('[data-midc]').addEventListener('click', () => setParam('splitNote', 60));
  host.querySelector('[data-clear]').addEventListener('click', () => {
    if (!confirm('Reset the split and both key ranges to the full keyboard?')) return;
    setParam('kbMode', 0); for (const k of ['tLo', 'lLo']) setParam(k, 0); for (const k of ['tHi', 'lHi']) setParam(k, 127);
  });
  host.querySelector('[data-loadeng]').addEventListener('click', () => {
    const key = host.querySelector('.srcsel').value, pr = presetByKey(key); if (!pr) return;
    const src = { ...defaults(), ...migrate(pr.params) };
    const own = (k) => (lines ? /^l[A-Z]/.test(k) : /^(t[A-Z]|e[23])/.test(k)) && !PD[k].g;
    for (const k in PD) if (own(k)) setParam(k, src[k]);
    $('info').textContent = `Loaded the ${lines ? 'Lines' : 'Texture'} engine from "${pr.name}".`;
  });
}
function fillSrcSelects() {
  document.querySelectorAll('.srcsel').forEach((sel) => {
    sel.innerHTML = '';
    allPresets().forEach((p, i) => sel.add(new Option(`${String(i + 1).padStart(3, '0')} ${p.name}`, p.key)));
  });
}

// ---------------------------------------------------------------- settings
function saveSettings() {
  const o = {}; for (const k in PD) if (PD[k].g) o[k] = S[k];
  localStorage.setItem(LSS, JSON.stringify(o));
}
function drawMaps() {
  const ul = $('maps'); ul.innerHTML = '';
  const keys = Object.keys(midiMap);
  if (!keys.length) { ul.innerHTML = '<li>Nothing mapped. Use Learn, or right-click a control.</li>'; return; }
  for (const c of keys.sort((a, b) => a - b)) {
    const li = document.createElement('li');
    li.innerHTML = `<span>CC${c} → ${PD[midiMap[c]]?.l || midiMap[c]}</span>`;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'sm'; b.textContent = 'Delete';
    b.onclick = () => { const id = midiMap[c]; delete midiMap[c]; localStorage.setItem(LSM, JSON.stringify(midiMap)); drawMaps(); (ui[id] || []).forEach((w) => w.showCC?.()); };
    li.appendChild(b); ul.appendChild(li);
  }
}

// ---------------------------------------------------------------- presets
const userPresets = () => JSON.parse(localStorage.getItem(LSU) || '[]');
const putUser = (up) => localStorage.setItem(LSU, JSON.stringify(up));
const allPresets = () => [
  ...FACTORY.map((p, i) => ({ ...p, key: 'f:' + i })),
  ...userPresets().map((p, i) => ({ name: p.name, cat: p.cat || 'Uncategorized', params: p.params, steps: p.steps, key: 'u:' + i, user: true })),
];
const presetByKey = (key) => allPresets().find((p) => p.key === key);
const defaults = () => { const v = {}; for (const k in PD) if (!PD[k].g) v[k] = PD[k].def; return v; };
let current = 'f:0', filter = 'All', query = '';
function visiblePresets(useQuery = true) {
  const q = useQuery ? query.toLowerCase() : '';
  return allPresets().filter((p) => (filter === 'All' || (filter === '★' ? favs.has(p.key) : filter === 'User' ? p.user : p.cat === filter))
    && (!q || p.name.toLowerCase().includes(q)));
}
function setDirty(on) { dirty = on; $('pdirty').hidden = !on; }
function showPreset() {
  const all = allPresets(), i = all.findIndex((p) => p.key === current), p = all[i];
  $('pnum').textContent = current === 'init' ? '---' : String(i + 1).padStart(3, '0');
  $('ptitle').textContent = current === 'init' ? 'Init' : p?.name || '?';
  $('pcat').textContent = current === 'init' ? '' : p?.cat || '';
  const f = favs.has(current); $('pfav').setAttribute('aria-pressed', f); $('pfav').textContent = f ? '★' : '☆';
  $('paste').disabled = !clip;
}
function loadPreset(key, force) {
  if (dirty && !force && !confirm('You have edited this sound. Discard the edits and load another preset?')) return false;
  let vals, st = null;
  if (key === 'init') vals = {};
  else { const p = presetByKey(key); if (!p) return false; vals = migrate(p.params); st = p.steps; }
  current = key;
  applyAll({ ...defaults(), ...vals }, st || defSteps());
  setDirty(false); showPreset(); saveSoon();
  return true;
}
function applyAll(vals, st) {
  send({ type: 'panic' });
  for (const k in PD) if (k in vals && !PD[k].g) { const d = PD[k]; S[k] = Math.min(d.max, Math.max(d.min, +vals[k])); }
  if (Array.isArray(st) && st.length === 32) steps = st.map((s) => ({ on: !!s.on, off: +s.off || 0, vel: +s.vel || 0.8 }));
  send({ type: 'params', values: { ...S } }); send({ type: 'seq', steps });
  for (const k in ui) if (k in S) refresh(k);
  applyKind(); buildEnv(); fxLabels(); applyAs(); drawPattern(); drawSteps(); markSplit();
  ui.lPwm[0].disable(S.lWave === 0); $('rvhint').hidden = !(S.rvMix < 0.01 && S.rvShimmer > 0); modsChanged();
}
const presetParams = () => { const o = { _v: 2 }; for (const k in PD) if (!PD[k].g) o[k] = S[k]; return o; };
let saveT = 0;
function saveSoon() { clearTimeout(saveT); saveT = setTimeout(() => localStorage.setItem(LS, JSON.stringify({ params: presetParams(), steps, current, dirty })), 300); }
function stepPreset(d) {
  const list = visiblePresets(false); if (!list.length) return;
  const i = list.findIndex((p) => p.key === current);
  loadPreset(list[(i + d + list.length) % list.length].key);
}
let clip = null;
function browser() {
  const dlg = $('browser'), chips = $('pcats');
  chips.innerHTML = '';
  for (const c of ['All', '★', 'User', ...CATS]) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = c === '★' ? '★ Favourites' : c; b.setAttribute('aria-pressed', c === filter);
    b.onclick = () => { filter = c; browser(); }; chips.appendChild(b);
  }
  const ol = $('plist'); ol.innerHTML = '';
  const all = allPresets();
  for (const p of visiblePresets()) {
    const li = document.createElement('li'), n = all.findIndex((x) => x.key === p.key) + 1;
    const go = document.createElement('button'); go.type = 'button'; go.className = 'go';
    go.innerHTML = `<span class="n">${String(n).padStart(3, '0')}</span><span class="t"></span><span class="c">${p.cat}</span>`;
    go.querySelector('.t').textContent = p.name;
    if (p.key === current) go.setAttribute('aria-current', 'true');
    go.onclick = () => { if (loadPreset(p.key)) dlg.close(); };
    const fv = document.createElement('button'); fv.type = 'button'; fv.className = 'fav'; fv.textContent = favs.has(p.key) ? '★' : '☆';
    fv.setAttribute('aria-label', 'Favourite ' + p.name); fv.setAttribute('aria-pressed', favs.has(p.key));
    fv.onclick = () => { toggleFav(p.key); browser(); };
    li.append(go, fv); ol.appendChild(li);
  }
  if (!ol.children.length) ol.innerHTML = '<li class="lab">No presets match.</li>';
}
function toggleFav(key) { favs.has(key) ? favs.delete(key) : favs.add(key); localStorage.setItem(LSF, JSON.stringify([...favs])); showPreset(); }
function openSave() {
  const up = userPresets(), sl = $('sslot'), cat = $('scat');
  sl.innerHTML = '';
  up.forEach((p, i) => sl.add(new Option(`${String(FACTORY.length + i + 1).padStart(3, '0')} ${p.name}`, i)));
  sl.add(new Option(`${String(FACTORY.length + up.length + 1).padStart(3, '0')} (new slot)`, up.length));
  sl.value = current.startsWith('u:') ? current.slice(2) : up.length;
  cat.innerHTML = ''; CATS.forEach((c) => cat.add(new Option(c, c)));
  const p = presetByKey(current);
  cat.value = p?.cat || 'Uncategorized';
  $('sname').value = current === 'init' ? 'New sound' : p?.name || 'New sound';
  $('swarn').hidden = +sl.value >= up.length;
  sl.onchange = () => { $('swarn').hidden = +sl.value >= up.length; };
  $('saveSheet').showModal(); $('sname').select();
}
function wirePresets() {
  $('pname').onclick = () => { browser(); $('browser').showModal(); $('psearch').focus(); };
  $('psearch').oninput = (e) => { query = e.target.value; browser(); };
  $('prev').onclick = () => stepPreset(-1);
  $('next').onclick = () => stepPreset(1);
  $('pfav').onclick = () => { if (current !== 'init') toggleFav(current); };
  $('init').onclick = () => { loadPreset('init'); };
  $('save').onclick = openSave;
  $('scancel').onclick = () => $('saveSheet').close();
  $('saveForm').onsubmit = (e) => {
    e.preventDefault();
    const up = userPresets(), slot = +$('sslot').value, name = $('sname').value.trim() || 'New sound';
    up[slot] = { name, cat: $('scat').value, params: presetParams(), steps, fav: false };
    putUser(up); current = 'u:' + slot; setDirty(false); showPreset(); fillSrcSelects(); saveSoon();
    $('saveSheet').close(); $('info').textContent = `Saved "${name}" in slot ${FACTORY.length + slot + 1}.`;
  };
  const closeMore = () => document.querySelector('.more').removeAttribute('open');
  $('copy').onclick = () => { clip = { params: presetParams(), steps: steps.map((s) => ({ ...s })), name: $('ptitle').textContent, cat: $('pcat').textContent || 'Uncategorized' }; showPreset(); closeMore(); $('info').textContent = 'Sound copied.'; };
  $('paste').onclick = () => {
    if (!clip) return;
    const up = userPresets();
    if (current.startsWith('u:')) {
      const i = +current.slice(2); if (!confirm(`Replace "${up[i].name}" with the copied sound?`)) return;
      up[i] = { name: clip.name, cat: clip.cat, params: clip.params, steps: clip.steps };
      putUser(up); loadPreset(current, true);
    } else { up.push({ name: clip.name, cat: clip.cat, params: clip.params, steps: clip.steps }); putUser(up); loadPreset('u:' + (up.length - 1), true); }
    fillSrcSelects(); closeMore();
  };
  $('del').onclick = () => {
    closeMore();
    if (!current.startsWith('u:')) { alert('Factory presets can\'t be deleted. Select one of your own presets first.'); return; }
    const up = userPresets(), i = +current.slice(2);
    if (!confirm(`Delete "${up[i].name}"? This can't be undone.`)) return;
    up.splice(i, 1); putUser(up); favs.delete(current); setDirty(false); loadPreset('f:0', true); fillSrcSelects();
  };
  $('delrange').onclick = () => {
    closeMore();
    const up = userPresets(); if (!up.length) { alert('There are no user presets.'); return; }
    const first = FACTORY.length + 1, last = FACTORY.length + up.length;
    const r = prompt(`Delete user presets from slot to slot (${first}–${last}), e.g. ${first}-${last}`, `${first}-${last}`);
    const m = /^(\d+)\s*-\s*(\d+)$/.exec(r || ''); if (!m) return;
    const a = Math.max(first, +m[1]) - first, b = Math.min(last, +m[2]) - first;
    if (b < a || !confirm(`Delete ${b - a + 1} preset(s)? This can't be undone.`)) return;
    up.splice(a, b - a + 1); putUser(up); setDirty(false); loadPreset('f:0', true); fillSrcSelects();
  };
  const download = (obj, name) => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' }));
    a.download = name.replace(/[^\w-]+/g, '_') + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('export').onclick = () => { closeMore(); download({ name: $('ptitle').textContent, cat: $('pcat').textContent, params: presetParams(), steps }, $('ptitle').textContent); };
  $('exportall').onclick = () => { closeMore(); download(userPresets(), 'cool-whip-clone-presets'); };
  $('import').onchange = async (e) => {
    const up = userPresets(); let n = 0;
    for (const f of e.target.files) {
      try {
        const data = JSON.parse(await f.text());
        for (const p of Array.isArray(data) ? data : [data]) {
          if (!p.params) continue;
          up.push({ name: String(p.name || f.name).slice(0, 24), cat: CATS.includes(p.cat) ? p.cat : 'Uncategorized', params: migrate(p.params), steps: p.steps }); n++;
        }
      } catch (err) { alert(`Couldn't read ${f.name}: ${err.message}`); }
    }
    e.target.value = '';
    if (n) { putUser(up); fillSrcSelects(); loadPreset('u:' + (up.length - n)); $('info').textContent = `Imported ${n} preset(s).`; }
    closeMore();
  };
}

// ---------------------------------------------------------------- sequencer editor
let selStep = 0, nowStep = -1, rec = { on: false, pos: 0, root: null };
const PMIN = -24, PMAX = 36;
function buildLanes() {
  const nums = $('lnums'), lp = $('lpitch'), lv = $('lvel');
  for (let i = 0; i < 32; i++) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = i + 1; b.tabIndex = -1;
    b.addEventListener('click', () => { selStep = i; steps[i].on = !steps[i].on; stepsChanged(); });
    nums.appendChild(b);
    for (const lane of [lp, lv]) { const c = document.createElement('div'); c.className = 'c'; c.dataset.i = i; c.innerHTML = '<i></i>'; lane.appendChild(c); }
  }
  const paint = (lane, kind) => {
    const set = (e) => {
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.c'); if (!el || !lane.contains(el)) return;
      const i = +el.dataset.i, r = el.getBoundingClientRect(), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      selStep = i; const s = steps[i];
      if (kind === 'p') { s.off = Math.round(PMAX - y * (PMAX - PMIN)); s.on = true; } else s.vel = Math.max(0.05, Math.round((1 - y) * 20) / 20);
      stepsChanged();
    };
    lane.addEventListener('pointerdown', (e) => { lane.setPointerCapture(e.pointerId); set(e); });
    lane.addEventListener('pointermove', (e) => { if (lane.hasPointerCapture(e.pointerId)) set(e); });
  };
  paint(lp, 'p'); paint(lv, 'v');
  $('lanes').addEventListener('keydown', (e) => {
    const s = steps[selStep];
    if (e.key === 'ArrowRight') selStep = Math.min(31, selStep + 1);
    else if (e.key === 'ArrowLeft') selStep = Math.max(0, selStep - 1);
    else if (e.key === 'ArrowUp' && e.altKey) s.vel = Math.min(1, s.vel + 0.05);
    else if (e.key === 'ArrowDown' && e.altKey) s.vel = Math.max(0.05, s.vel - 0.05);
    else if (e.key === 'ArrowUp') { s.off = Math.min(PMAX, s.off + 1); s.on = true; }
    else if (e.key === 'ArrowDown') { s.off = Math.max(PMIN, s.off - 1); s.on = true; }
    else if (e.key === ' ' || e.key === 'Enter') s.on = !s.on;
    else return;
    e.preventDefault(); e.stopPropagation(); stepsChanged();
  });
}
function drawSteps() {
  const nums = $('lnums').children, lp = $('lpitch').children, lv = $('lvel').children;
  if (!nums.length) return;
  const z = PMAX / (PMAX - PMIN) * 100;
  for (let i = 0; i < 32; i++) {
    const s = steps[i], off = i >= S.seqLen, cls = (s.on ? '' : 'rest ') + (off ? 'off ' : '') + (i === selStep ? 'sel ' : '') + (i === nowStep ? 'now ' : '') + (rec.on && i === rec.pos ? 'recpos' : '');
    nums[i].className = (s.on ? '' : 'rest ') + (i === nowStep ? 'now' : '');
    nums[i].setAttribute('aria-label', `Step ${i + 1}: ${s.on ? sgn(s.off) + ' semitones, velocity ' + Math.round(s.vel * 100) + '%' : 'rest'}`);
    lp[i].className = 'c ' + cls; lv[i].className = 'c ' + cls;
    const y = (PMAX - s.off) / (PMAX - PMIN) * 100, top = Math.min(z, y), h = Math.max(1.5, Math.abs(z - y));
    const bi = lp[i].firstChild; bi.style.top = top + '%'; bi.style.height = h + '%';
    lv[i].firstChild.style.height = s.vel * 100 + '%';
  }
  const s = steps[selStep];
  $('stepinfo').textContent = `Step ${selStep + 1}: ${s.on ? sgn(s.off) + ' st · vel ' + Math.round(s.vel * 100) + '%' : 'rest'}`;
}
function stepsChanged() { send({ type: 'seq', steps }); drawSteps(); if (!dirty) setDirty(true); saveSoon(); }
function setRec(on) { rec = { on, pos: on ? 0 : rec.pos, root: null }; $('srec').setAttribute('aria-pressed', on); drawSteps(); }

// ---------------------------------------------------------------- notes
let splitArm = false;
function noteOn(note, vel = 0.8, ch = -1, extra = {}) {
  if (splitArm) { splitArm = false; $('setsplit').classList.remove('armed'); setParam('splitNote', note); if (S.kbMode !== 1) setParam('kbMode', 1); $('info').textContent = 'Split set to ' + NOTE(note) + '.'; return; }
  if (noteArm) { const id = noteArm; noteArm = null; setParam(id, note); $('info').textContent = PD[id].l + ' set to ' + NOTE(note) + '.'; return; }
  if (!node) { $('info').textContent = 'Press Start audio first.'; return; }
  let direct = false;
  if (rec.on) {
    if (rec.root === null) rec.root = note;
    steps[rec.pos] = { on: true, off: Math.max(PMIN, Math.min(PMAX, note - rec.root)), vel };
    selStep = rec.pos; rec.pos++;
    if (rec.pos >= S.seqLen) setRec(false);
    stepsChanged(); direct = true;
  }
  send({ type: 'on', note, vel, ch, direct, ...extra });
  keyVis(note, true);
}
function noteOff(note, ch = -1) { send({ type: 'off', note, ch }); keyVis(note, false); }

let baseOct = 4;
const KEYS_LO = 36, KEYS_HI = 96, keyEls = {};
function buildKeys() {
  const host = $('keys');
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
  const at = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY); return el?.dataset?.note ? +el.dataset.note : null; };
  host.addEventListener('pointerdown', (e) => {
    host.setPointerCapture(e.pointerId);
    const n = at(e); if (n === null) return;
    const r = e.target.getBoundingClientRect();
    ptr.set(e.pointerId, n); noteOn(n, Math.min(1, 0.35 + 0.75 * ((e.clientY - r.top) / r.height)));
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
  const sp = S.kbMode === 1;
  for (const n in keyEls) {
    keyEls[n].classList.toggle('split', sp && +n === S.splitNote);
    keyEls[n].classList.toggle('tz', sp && +n < S.splitNote); keyEls[n].classList.toggle('lz', sp && +n >= S.splitNote);
  }
}
const KMAP = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ';': 16, "'": 17 };
const down = new Map();
const typing = () => { const t = document.activeElement; return t && (/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || t.closest?.('dialog[open]')); };
function keysChip() { $('keychip').classList.toggle('off', !!typing()); }
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || typing()) return;
  const key = e.key.toLowerCase();
  if (key === 'z' || key === 'x') { baseOct = Math.max(1, Math.min(7, baseOct + (key === 'z' ? -1 : 1))); $('octlbl').textContent = 'C' + (baseOct - 1); return; }
  if (!(key in KMAP) || e.repeat || down.has(key)) return;
  const n = baseOct * 12 + KMAP[key];
  down.set(key, n); noteOn(n, 0.8); e.preventDefault();
});
window.addEventListener('keyup', (e) => { const key = e.key.toLowerCase(); if (down.has(key)) { noteOff(down.get(key)); down.delete(key); } });
window.addEventListener('blur', () => { for (const [, n] of down) noteOff(n); down.clear(); });
document.addEventListener('focusin', keysChip); document.addEventListener('focusout', () => setTimeout(keysChip));

// Play button: hold to play; target All / Texture / Lines; Octs steps up an octave on each press
let playTo = 0, playOct = 0, playHeld = null;
function wirePlay() {
  const sel = $('playnote');
  for (let n = 36; n <= 84; n++) sel.add(new Option(NOTE(n), n));
  sel.value = 60;
  const seg = $('playto');
  const btns = ['All', 'Texture', 'Lines'].map((t, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.setAttribute('aria-pressed', i === 0);
    b.onclick = () => { playTo = i; btns.forEach((x, j) => x.setAttribute('aria-pressed', j === i)); }; seg.appendChild(b); return b;
  });
  const b = $('play');
  const start = (e) => {
    e.preventDefault(); if (playHeld !== null) return;
    playHeld = +sel.value + playOct * 12;
    noteOn(playHeld, 0.8, -1, { only: playTo }); b.classList.add('down');
    if ($('playocts').checked) playOct = (playOct + 1) % 3; else playOct = 0;
  };
  const stop = () => { if (playHeld === null) return; noteOff(playHeld); playHeld = null; b.classList.remove('down'); };
  b.addEventListener('pointerdown', start); b.addEventListener('pointerup', stop); b.addEventListener('pointerleave', stop); b.addEventListener('pointercancel', stop);
  b.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) start(e); });
  b.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') stop(); });
}

// ---------------------------------------------------------------- MIDI
const mpe = { press: new Float32Array(16), y: new Float32Array(16) };
let wheel = 0, clockT = [], monLines = [];
function monitor(d) {
  if (!$('monOn').checked) return;
  const t = d[0] & 0xf0, ch = (d[0] & 15) + 1;
  const name = { 0x80: 'Note off', 0x90: 'Note on', 0xa0: 'Poly AT', 0xb0: 'CC', 0xc0: 'Program', 0xd0: 'Chan AT', 0xe0: 'Bend' }[t] || 'Sys ' + d[0].toString(16);
  monLines.push(`${name.padEnd(9)} ch${String(ch).padStart(2)}  ${[...d].slice(1).join(' ')}`);
  if (monLines.length > 200) monLines.shift();
  const m = $('monitor'); m.textContent = monLines.join('\n'); m.scrollTop = m.scrollHeight;
}
function mpeZone(ch) {     // 0 = master / not a member, 1 = lower member, 2 = upper member
  if (S.mpeZones === 0) return ch >= 1 && ch <= S.mpeMax ? 1 : 0;
  if (ch >= 1 && ch <= S.mpeLower) return 1;
  if (ch > S.mpeLower && ch <= 14) return 2;
  return 0;
}
function midiMsg(e) {
  const d = e.data, st = d[0];
  if (st === 0xf8) { clockTick(e.timeStamp); return; }
  if (st >= 0xf0) return;
  monitor(d);
  const t = st & 0xf0, ch = st & 0x0f, d1 = d[1], d2 = d[2];
  const isMpe = S.mpe === 1, zone = isMpe ? mpeZone(ch) : 0;
  const extra = isMpe ? { any: true, only: S.mpeZones === 1 ? (zone === 2 || ch === 15 ? 2 : 1) : 0 } : {};
  if (t === 0x90 && d2 > 0) noteOn(d1, d2 / 127, ch, extra);
  else if (t === 0x80 || (t === 0x90 && d2 === 0)) noteOff(d1, ch);
  else if (t === 0xb0) {
    if (learning) {
      for (const c in midiMap) if (midiMap[c] === learning) delete midiMap[c];
      midiMap[d1] = learning; localStorage.setItem(LSM, JSON.stringify(midiMap));
      (ui[learning] || []).forEach((w) => w.showCC?.());
      $('info').textContent = `CC${d1} now controls ${PD[learning].l || learning}.`;
      learning = null; document.querySelectorAll('.learn').forEach((x) => x.classList.remove('learn')); drawMaps();
      return;
    }
    if (isMpe && d1 === 74 && zone) { mpe.y[ch] = d2 / 127; send({ type: 'mw', value: Math.max(wheel, ...mpe.y) }); return; }
    if (d1 === 1) { wheel = d2 / 127; send({ type: 'mw', value: wheel }); $('mw').value = wheel; }
    else if (d1 === 64) send({ type: 'sus', on: d2 >= 64 });
    else if (d1 === 123 || d1 === 120) send({ type: 'panic' });
    else if (midiMap[d1]) { const id = midiMap[d1], dd = PD[id]; setParam(id, denorm(dd, d2 / 127)); }
  } else if (t === 0xd0) {
    if (isMpe && zone) { mpe.press[ch] = d1 / 127; send({ type: 'at', value: Math.max(...mpe.press) }); }
    else send({ type: 'at', value: d1 / 127 });
  } else if (t === 0xe0) {
    const v = ((d2 << 7) | d1) / 8192 - 1;
    if (isMpe && zone) send({ type: 'cpb', ch, value: v }); else send({ type: 'pb', value: v });
  } else if (t === 0xc0) {
    const p = allPresets()[d1]; if (p) loadPreset(p.key, true);
  }
}
function clockTick(ts) {
  if (S.syncExt !== 1) return;
  clockT.push(ts); if (clockT.length > 25) clockT.shift();
  if (clockT.length === 25) {
    const bpm = 60000 / (clockT[24] - clockT[0]);
    if (bpm > 30 && bpm < 300 && Math.abs(bpm - S.bpm) >= 0.5) { setParam('bpm', Math.round(bpm), null, true); $('clockinfo').textContent = `Following MIDI clock: ${Math.round(bpm)} bpm.`; }
  }
}
async function initMidi() {
  const lbl = $('midi');
  if (!navigator.requestMIDIAccess) { lbl.textContent = 'MIDI: not supported'; return; }
  try {
    midiAcc = await navigator.requestMIDIAccess();
    const hook = () => {
      let n = 0; for (const i of midiAcc.inputs.values()) { i.onmidimessage = midiMsg; n++; }
      lbl.textContent = n ? `MIDI: ${n} input${n > 1 ? 's' : ''}` : 'MIDI: no inputs';
      const sel = $('outport'), keep = sel.value; sel.innerHTML = '<option value="">None</option>';
      for (const o of midiAcc.outputs.values()) sel.add(new Option(o.name, o.id));
      sel.value = keep || localStorage.getItem('cwc-outport') || '';
      outPort = midiAcc.outputs.get(sel.value) || null;
    };
    hook(); midiAcc.onstatechange = hook;
    $('outport').onchange = (e) => { localStorage.setItem('cwc-outport', e.target.value); outPort = midiAcc.outputs.get(e.target.value) || null; };
  } catch { lbl.textContent = 'MIDI: blocked'; }
}

// ---------------------------------------------------------------- audio
async function start() {
  const btn = $('power'), t = btn.querySelector('.t');
  if (ctx) {
    if (ctx.state === 'running') { send({ type: 'panic' }); await ctx.suspend(); btn.setAttribute('aria-pressed', 'false'); t.textContent = 'Start audio'; }
    else { await ctx.resume(); btn.setAttribute('aria-pressed', 'true'); t.textContent = 'Audio on'; }
    return;
  }
  ctx = new AudioContext({ latencyHint: 'interactive' });
  await ctx.audioWorklet.addModule('synth-worklet.js');
  node = new AudioWorkletNode(ctx, 'cool-whip', { numberOfInputs: 0, outputChannelCount: [2] });
  analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
  node.connect(analyser); analyser.connect(ctx.destination);
  node.port.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'step') { nowStep = m.idx; if (S.asMode === 2) drawSteps(); }
    else if (m.type === 'nout' && outPort) outPort.send([(m.on ? 0x90 : 0x80) | S.outCh, m.note, m.on ? Math.max(1, Math.round(m.vel * 127)) : 0]);
  };
  send({ type: 'params', values: { ...S } }); send({ type: 'seq', steps });
  send({ type: 'mw', value: +$('mw').value }); send({ type: 'mpe', on: !!S.mpe });
  await ctx.resume();
  btn.setAttribute('aria-pressed', 'true'); t.textContent = 'Audio on';
  initMidi(); scope();
}
function scope() {
  const c = $('scope'), g = c.getContext('2d'), buf = new Float32Array(analyser.fftSize);
  const draw = () => {
    analyser.getFloatTimeDomainData(buf);
    let s = 0; for (let i = 1; i < 1024; i++) if (buf[i - 1] < 0 && buf[i] >= 0) { s = i; break; }
    g.fillStyle = getComputedStyle(c).backgroundColor; g.fillRect(0, 0, c.width, c.height);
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
    const st = JSON.parse(localStorage.getItem(LSS) || '{}');
    for (const k in st) if (PD[k]?.g) S[k] = st[k];
  } catch { /* defaults */ }
  let restored = false;
  try {
    const saved = JSON.parse(localStorage.getItem(LS) || 'null');
    if (saved?.params) {
      const p = { ...defaults(), ...migrate(saved.params) };
      for (const k in PD) if (k in p && !PD[k].g) S[k] = p[k];
      if (saved.steps?.length === 32) steps = saved.steps;
      current = saved.current || 'f:0'; if (!presetByKey(current) && current !== 'init') current = 'f:0';
      dirty = !!saved.dirty; restored = true;
    }
  } catch { /* fresh start */ }
  if (!restored) Object.assign(S, defaults(), FACTORY[0].params);
  applyTheme(); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  typeUI();
  buildDetails('t'); buildDetails('l');
  mountWidgets(document);
  buildEnv(); applyKind(); fxLabels(); applyAs(); drawPattern(); buildLanes(); drawSteps(); buildKeys(); markSplit();
  ui.lPwm[0].disable(S.lWave === 0);
  wirePresets(); wirePlay(); showPreset(); setDirty(dirty); fillSrcSelects(); drawMaps();
  $('power').addEventListener('click', start);
  $('octdn').onclick = () => { baseOct = Math.max(1, baseOct - 1); $('octlbl').textContent = 'C' + (baseOct - 1); };
  $('octup').onclick = () => { baseOct = Math.min(7, baseOct + 1); $('octlbl').textContent = 'C' + (baseOct - 1); };
  $('octlbl').textContent = 'C' + (baseOct - 1);
  $('setsplit').onclick = (e) => { splitArm = !splitArm; e.currentTarget.classList.toggle('armed', splitArm); };
  const mw = $('mw'), pb = $('pb');
  mw.oninput = () => { wheel = +mw.value; send({ type: 'mw', value: wheel }); };
  pb.oninput = () => send({ type: 'pb', value: +pb.value });
  pb.onchange = () => { pb.value = 0; send({ type: 'pb', value: 0 }); };
  $('srec').onclick = () => setRec(!rec.on);
  $('srest').onclick = () => {
    if (rec.on) { steps[rec.pos] = { ...steps[rec.pos], on: false }; selStep = rec.pos; rec.pos++; if (rec.pos >= S.seqLen) setRec(false); }
    else steps[selStep].on = !steps[selStep].on;
    stepsChanged();
  };
  $('sclear').onclick = () => { steps = steps.map(() => ({ on: true, off: 0, vel: 0.8 })); stepsChanged(); };
  $('seqedit').onclick = (e) => { const d = $('seqdrawer'); d.hidden = !d.hidden; e.currentTarget.setAttribute('aria-expanded', !d.hidden); if (!d.hidden) drawSteps(); };
  $('learn').onclick = () => setLearnMode(!learnMode);
  $('panic').onclick = () => { send({ type: 'panic' }); for (const n in keyEls) keyVis(+n, false); };
  $('settingsBtn').onclick = () => { drawMaps(); $('settings').showModal(); };
  $('helpBtn').onclick = () => $('help').showModal();
  document.querySelectorAll('[data-sheet]').forEach((b) => b.addEventListener('click', () => { fillSrcSelects(); $(b.dataset.sheet).showModal(); }));
  $('resetSettings').onclick = () => {
    if (!confirm('Reset all settings (MIDI, MPE, tuning, theme) to their defaults? Presets and CC mappings are kept.')) return;
    for (const k in PD) if (PD[k].g) setParam(k, PD[k].def);
  };
  $('monOn').onchange = (e) => { if (!e.target.checked) { monLines = []; $('monitor').textContent = ''; } };
  // close the "more" menu on outside click
  document.addEventListener('click', (e) => { const m = document.querySelector('.more'); if (m.open && !m.contains(e.target)) m.removeAttribute('open'); });
}
boot();

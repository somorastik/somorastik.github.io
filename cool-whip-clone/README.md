# cool-whip-clone

A two-layer pad synth in the browser, built from a video walkthrough of a commercial string-and-ensemble pad synth (the transcript it was built from is kept out of the repo).
Plain HTML/JS. All sound is made in one AudioWorklet (`synth-worklet.js`), with no libraries or samples.

## Layers

**Texture**: 16 types in three families. Each family has the same few controls: Variation, Animate (an LFO on Variation), Vibrato, Ensemble and Level.
- *String* (Strings, Strings 4'): divide-down style, up to 48 voices. Variation crossfades violin → viola → cello → brass → organ → choir. No filter. Has its own one-knob **Phaser**.
- *Wave* (Analog, Vocal, Sync, PWM, Harmonic, Glass, Fold, Digital): band-limited 8-frame wavetables scanned by Variation. 12 voices. Three envelopes (amp, wave, filter). A hidden filter (with its own LFO) sits under *Mods & details*: cutoff 0–70 sweeps it, and above 70 it is open and adds drive.
- *FM* (Bell, E.Piano, Brass, Bass, Organ, Metal): fixed 4-operator algorithms with feedback. 12 voices. Variation adds index and inharmonicity. Two envelopes (amp, mod depth).

**Lines**: two saw or pulse oscillators, 8 voices.
- Shape sweeps from a sub-octave, through the base octave, into a timbre morph (or pulse width).
- Detune goes up to 30 cents, then steps through +12 / +7 / +19 / +24 intervals.
- PWM, stereo tremolo and vibrato.
- AD or ASR envelope, which also drives a fixed resonant filter.
- Poly, mono or legato modes, with glide.

## Effects

- **Ensemble** on Texture: strings + chorus, strings, or chorus.
- **Multi-effect** slot with 14 effects: chorus, flanger, phaser, delay, ping-pong, tape delay, drive, fuzz, crusher, tremolo, auto-pan, ring mod, auto-wah and resonator. Each has Mix, Feedback and two more parameters.
- **Shimmer reverb**: an 8-line FDN with decay, shimmer amount, two shimmer pitches, colour, tone and modulation.
- Series or parallel routing, with per-layer sends.

## Play

- **Keyboard modes**: Layer, Split (tap a key to set the split point; Lines plays below it) or Multi-ch (MIDI ch 1 = Texture, ch 2 = Lines).
- **Flavor**: a small random spread of pitch, wave position and pan on each note.
- **Arpeggiator**: direction, octaves, rate, gate, swing and 16 rhythm patterns.
- **Sequencer**: 32 steps, monophonic. The last key you hold transposes it. Record by playing, set a scale, choose a direction, and edit steps (scroll a step to change its pitch, double-click it for a rest). It shares rate, gate, swing and the patterns with the arpeggiator.
- Both play Texture, Lines or both. Like the original, neither latches: they run only while you hold keys.
- **MIDI**: Web MIDI input, with mod wheel (CC1), sustain (CC64), aftertouch and pitch bend. Right-click a knob to MIDI-learn a CC.
- **Presets**: 16 factory presets. Your own presets are saved in the browser and can be exported or imported as JSON.

Run it locally with `python3 -m http.server` in this folder and open http://localhost:8000. A worklet needs http, not `file://`.

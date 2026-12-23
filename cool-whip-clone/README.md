# cool-whip-clone

A two-layer pad synth in the browser, built to the owner's manual for the instrument (the feature checklist is in `SPEC.md`; hardware and panel definitions for a later build are in `HARDWARE.md`).
Plain HTML/JS. All sound is made in one AudioWorklet (`synth-worklet.js`), with no libraries or samples.

## Layout

The page follows the signal flow: **Texture | Lines | Effects** side by side, then a play strip (keys mode, Play button, arp/seq), the sequencer editor and the keyboard. Settings, per-engine Details and the preset browser open as sheets.

- Knobs: drag up/down (200 px = full range, Shift for fine), scroll wheel, arrow keys, double-click to reset, click the value (or press Enter) to type one.
- Second functions are small knobs next to the main one, never hidden behind a shift key.
- Controls that don't apply to the current type are dimmed, not removed, so nothing jumps around.
- The line at the bottom explains whatever control is under the pointer.
- Light theme by default; dark or automatic in Settings. Narrow screens get one column.

## Texture

24 types in three families. The family badge and the envelope title show what the knobs do.
- *Strings* (Strings, Strings 4'): divide-down style. Variation morphs violin → viola → cello → brass → organ → choir. Depth is a one-knob phaser; Pitch is Base / Both / 8va.
- *Wavetable* (13 tables: Poly Saw, Analog, Vocal, Sync, PWM, Harmonic, Glass, Fold, Digital, Reed, Bright, Air, Vibes): Variation sets the start position, Depth the wave-envelope amount. Amp, wave and filter envelopes; a filter with its own LFO in Mods (0.70 = open, higher saturates).
- *FM* (Bell, E.Piano, Brass, Bass, Organ, Metal, Clav, Marimba, Soft Pad): Variation sets the FM amount, Depth the mod-envelope amount, plus feedback.
- Animate (an LFO on Variation) with speed, wave and source; vibrato with source; ensemble (strings, chorus or both); volume and pan.

## Lines

Two saw or pulse oscillators, 8 voices: Shape, Detune (cents, then octave/fifth intervals), PWM, stereo tremolo, vibrato; Trigger or Sustain envelope; octave; poly, mono or legato; glide Off / On / Legato.

## Effects

- **FX1**: 14 effects (chorus, flanger and phaser ×3, tremolo, drive with five curves, three delays). Four controls labelled per effect: Amount, Control, Control 2, Amount 2.
- **FX2**: shimmer (−12…+12 st, Free or Steps, a second pitch, Single / Mirror / Double) and reverb (amount, decay, colour, damping, pitch mod).
- Each engine goes to FX1, FX2 or Direct; FX1 and FX2 run in series or parallel.

## Play

- Layer or Split (tap a key to set the split; Texture plays below it). Per-engine key range, transpose, bend range, velocity sensitivity, and controller on/off switches in Details.
- Play button: hold to sound a chosen note on All, Texture or Lines; "Octs" steps through octaves.
- **Arpeggiator**: 8 directions, 1–4 octaves, dotted and triplet steps, gate, swing 25–95, 16 patterns, reset after N steps.
- **Sequencer**: 32 steps with pitch and velocity lanes (drag to paint), step record, 6 directions including one-shot, reset mode, 11 scales and a root.
- Neither latches: they run while keys are held.
- **MIDI**: channel per engine, mod wheel, sustain, aftertouch, pitch bend, program change, external clock, MPE, CC learn (Learn button or right-click) with a mappings list, a monitor, and MIDI out of the arp/seq notes.
- **Presets**: 24 factory presets in categories, search, favourites, save to a slot with a name and category, copy/paste, delete, Init, export and import as JSON. Older saved presets are converted on load.

Computer keys: A W S E D F T G Y H U J K O L P play notes, Z / X change octave.

Run it locally with `python3 -m http.server` in this folder and open http://localhost:8000. A worklet needs http, not `file://`.

# cool-whip-clone: web implementation spec

Source: the owner's manual for the instrument (pasted 2026-12-23), restated here in our own words.
Only the parts a browser can do are in scope. Hardware and panel definitions are kept for later in `HARDWARE.md`.

**Done when** every box below is ticked, the browser test passes in Chromium and Firefox, and the owner has played it and is happy with the sound.

`[x]` = in the build, `[ ]` = to do, `[~]` = done differently on purpose (reason given).

Status 2026-12-23: all boxes ticked; browser test passes in Chromium and Firefox. Waiting for the owner to play it.

## Texture engine
- [x] 24 types in three families: Strings (2), Wavetable (13), FM (9).
- [x] Variation: Strings morph violin → viola → cello → brass → organ → choir; Wavetable start position; FM amount.
- [x] Animate: LFO on Variation (Strings and Wavetable) or FM amount (FM).
- [x] Depth, one knob with a meaning that depends on the family: Strings = phaser; Wavetable = wave-envelope amount; FM = mod-envelope amount.
- [x] Pitch: Strings = Base / Both / 8va; Wavetable and FM = semitones.
- [x] Envelopes per family: Strings amp; Wavetable amp, wave, filter; FM amp, mod. Show which envelope is being edited.
- Mods
  - [x] Animate speed (0.05–40 Hz)
  - [x] Animate source: Fixed, mod wheel or aftertouch
  - [x] Animate wave: sine, triangle, square, saw up, saw down
  - [x] Vibrato depth, speed and source (Fixed, mod wheel, aftertouch)
  - [x] Wavetable filter: cutoff (0.7 = open, above that it saturates), resonance (self-oscillates above 0.8) and filter-envelope amount
  - [x] Filter LFO depth, speed, source and wave (sine, triangle, square, saw up, saw down)
  - [x] FM feedback and mod-envelope amount
- [x] Ensemble: amount and type (Strings, Strings + chorus, Chorus)
- [x] Volume
- [x] Pan
- Details (per engine)
  - [x] Arp/seq on or off
  - [x] Send to: FX1 (then FX2 when in series), FX2 only, or Direct
  - [x] Velocity sensitivity
  - [x] Bend range, 0–12 semitones
  - [x] Min and max note
  - [x] Split
  - [x] Transpose, ±12 semitones
  - [x] Pitch bend, mod wheel, aftertouch and sustain each switchable on or off

## Lines engine
- [x] Saw or pulse. Shape blends through its sounds.
- [x] Variation group: detune (cents up to octave shifts), stereo tremolo, vibrato (mod wheel) and PWM. All four can be active at once.
- [x] Envelope: attack and decay, in Trigger (AD) or Sustain mode
- [x] Pitch in octaves
- [x] Volume
- [x] Pan
- [x] Mode: poly (8 voices), mono or legato
- [x] Glide: Off, On or Legato, plus a time
- [x] The same Details as Texture: send to, velocity sensitivity, bend range, min and max note, transpose, and pitch bend / mod wheel / aftertouch / sustain on or off

## Effects
- [x] Effect slot with 14 types plus bypass:
  - Chorus 1–3
  - Flanger 1–3
  - Phaser 1–3
  - Tremolo
  - Drive, with five curves: transistor, tube, pickup, diode, crunch
  - Delay 1–3
- [x] Four controls per effect, each labelled for the type: Amount (dry/wet, or depth for tremolo), Control, a second Control and a second Amount
  - Chorus, flanger, phaser: Control = LFO speed, Control 2 = feedback, Amount 2 = mod depth
  - Tremolo: Control = speed, Control 2 = LFO wave, Amount 2 = slew
  - Drive: Control = saturation, Control 2 = curve, Amount 2 = output level
  - Delay: Control = feedback, Control 2 = time, Amount 2 = damping
- Shimmer
  - [x] Amount
  - [x] Pitch from −12 to +12, Free or Steps
  - [x] Second pitch
  - [x] Mode: Single, Mirror or Double
  - [x] A "turn up the reverb" hint when the reverb amount is 0
- Reverb
  - [x] Amount and decay
  - [x] Colour: negative values damp the highs, positive values damp the lows
  - [x] Pitch modulation
- [x] Series or parallel routing

## Global
- [x] Flavour: methodical micro-variation of pitch and wave position
- [x] Master volume
- [x] Preset gain, saved with each preset
- [x] Master tune in cents
- [x] Panic: all notes off
- [x] Play button: plays a chosen note and octave on All, Texture or Lines. Holding it drives the arp or sequencer.

## Presets
- [x] Previous and next, load, save, delete, export and import (JSON instead of SysEx)
- [x] Save dialog with name, slot and category
- [x] Category filter: Pad, Keys, Lead, Bass, Strings, FX, Uncategorized
- [x] Init sound
- [x] Copy and paste between slots
- [x] Mark unsaved edits

## Arpeggiator
- [x] Tempo, 120 bpm by default
- [x] Step length including triplet and dotted values
- [x] Directions: Up, Down, Up-Down, Up|Down (end notes repeat), Down-Up, Down|Up and Random
- [x] Octaves 1–4
- [x] Swing from 50 (straight) to 95, and below 50
- [x] Gate
- [x] Reset after N steps
- [x] 16 patterns
- [x] Per-engine enable
- [x] Runs only while keys are held (no latch)

## Sequencer
- [x] 32 steps with pitch and velocity per step, shown in a graphical editor
- [x] Step record: each note fills a step and moves on; Stop ends recording
- [x] Length, swing, gate and patterns
- [x] Directions: forward, backward, ping-pong, ping-pong with the end steps repeated, and one-shot
- [x] Reset on a new note: Start, None or Random
- [x] Scale and scale root
- [x] Per-engine enable

## Settings
- [x] MIDI receive channel per engine: Omni or 1–16
- [x] Tempo sync: internal, or external MIDI clock
- [x] MIDI out of the arp/seq notes, when an output port is present
- [x] CC learn
- [x] Mappings list with delete
- [x] MIDI monitor
- [~] MPE: per-note bend (±48 semitones) is per note. Y-axis (CC74) and pressure drive the mod wheel and aftertouch sources as the highest value of the held notes, because the engine's modulation is per engine, not per voice.
- [x] Reset all settings

## Not in scope for the web build
Power, boot, firmware update, display and LED brightness, relative/absolute knob mode, SysEx send and receive, USB isolator and the jacks. These are in `HARDWARE.md`.

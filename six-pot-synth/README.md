# Six-Pot Synth

A browser model of the Six-Pot Synth, a small analog synth on a hexagonal PCB with a thumbwheel in each of its six corners.
It has a square-wave oscillator, a resonant filter, an LFO and a headphone amp.

**Play it:** https://somorastik.github.io/six-pot-synth/

The hardware (Rev A) hasn't been built yet. This page plays what the circuit's simulation says it should sound like.

## Controls

The page shows the top of the board, with each part where it sits on the PCB.

| Wheel | What it does | Range in the model |
|---|---|---|
| **PITCH** | Oscillator pitch | About 170 Hz to 3 kHz |
| **CUTOFF** | Filter cutoff | About 200 Hz to 7.7 kHz, or to 1.6 kHz on LOW |
| **RESONANCE** | Filter resonance | Peak of 0 to 17.7 dB, about 2 dB per tenth of a turn (proposed circuit), or 0 to 19.8 dB with most of it in the first third (Rev A) |
| **LFO RATE** | LFO speed | 0.73 to 10.9 Hz |
| **LFO DEPTH** | How much the LFO moves pitch and cutoff | Up to about ±47 Hz of pitch and ±0.7 V of filter CV |
| **VOLUME** | Headphone level | Linear, as on the board |

| Switch | Positions | What it does |
|---|---|---|
| **POWER** | ON / OFF | Starts and stops the sound, and lights the red LED |
| **LP/BP** | LP / BP | Filter output: low-pass or band-pass (about 4 dB quieter) |
| **DRIVE** | CLEAN / DRIVE | Diode clipping in the headphone amp |
| **RANGE** | FULL / LOW | CUTOFF knob range |
| **OCTAVE** | NORM / OCT DN | Drops the oscillator an octave |

Each slide switch is pushed toward the wheel named in the board's switch table: for example RANGE toward PITCH is FULL.

- Drag a wheel up or down, or scroll over it. Hold Shift for fine steps, and double-click to reset it.
- With a wheel focused, the arrow keys, Page Up / Page Down, Home and End move it. Space or Enter moves a focused switch.
- Space anywhere else turns the power on or off.
- The panel shows the headphone output on a scope, with a CLIP light when the headphone amp would clip, and the oscillator
  frequency, cutoff, resonance peak and LFO rate for the current settings.
- **RESONANCE circuit** in the panel switches between Rev A as built and a proposed change that spreads the knob evenly
  (see below), so you can compare them at the same setting. The proposal is the default.
- Settings are saved in the browser.

## How it's modelled

`synth-worklet.js` runs the circuit per sample in an AudioWorklet. Its numbers come from the hardware project's schematic,
ngspice simulation and first-board test sheet:

- **VCO (CD4046):** f = 99.7 Hz + 3021 Hz × VCO_IN / VA, as in the simulation's behavioural model, with VA = 11.83 V. PITCH is a
  loaded divider fitted to the test pad voltages (0.26, 2.52 and 11.55 V at 0, 50 and 100 %). A band-limited square wave.
  OCTAVE halves the frequency, as C26 does across C10.
- **Filter CV:** the CUTOFF pot, R46 (RANGE), R13, R12 and R14 are solved as the real two-node network, with LFO_MOD mixed in.
  Cutoff is 850 Hz per volt above 1.235 V, which lands on 200 Hz, 1.42 kHz and 7.7 kHz.
- **Filter (XL13700):** a two-pole state-variable filter at 4× oversampling, with tanh saturation for the OTAs and soft limits
  for the buffers' output swing. As on the board, RESONANCE works best when an odd harmonic of the note sits near the cutoff.
- **RESONANCE:** the filter's Q follows the small-signal peak that ngspice gives at every 10 % of the knob, CUTOFF 50 %:
  - Rev A (RV5 and R21 6.8k into the − input, R19 100 Ω, R20 10k): 0, 4.8, 8.6, 11.1, 13.0, 14.6, 16.0, 17.1, 18.1, 19.0, 19.8 dB.
  - Proposed (R19 330 Ω, R20 33k, R21 22k, and a new 68k from BP to the + input, with the same 100k linear pot): 0, 2.0,
    4.4, 6.5, 8.4, 10.1, 11.7, 13.2, 14.8, 16.3, 17.7 dB. R19 and R20 keep their 100:1 ratio, so cutoff and level don't move,
    and the new resistor subtracts a little fixed damping so the peak rises evenly. Simulated, not built.
- **LFO (LM358):** a triangle of ±2.34 V around VREF. LFO DEPTH divides it into LFO_MOD, which reaches the VCO through R11 and
  the filter CV through R14.
- **Headphone amp (NE5532):** R27 into the VOLUME pot with R28 across it, clean gain 16, or gain 23 with the BAV99 diode strings
  limiting near 0.95 V on DRIVE. It clips at about ±4.1 V, and C18 into 32 Ω earpieces adds a 41 Hz high-pass.
- **Level:** 0.40 V at the earpiece is full scale, as in the simulation's WAV renders. Levels match ngspice's RESONANCE walk
  (fixed notes against the filter peak, and the LFO sweep) within about 1 dB for both circuits.

Not modelled: power supply and boost converter noise, part tolerances (the XL13700's cutoff can vary by about −30/+35 %
between chips), and CD4046 tuning nonlinearity.

## Files

This branch holds the app itself; the site's `main` branch copies it into `six-pot-synth/` whenever this branch changes.
Plain HTML, CSS and JavaScript with no build step and no dependencies.

| File | Contents |
|---|---|
| `index.html` | page |
| `app.css` | styles |
| `app.js` | board drawing, controls, scope, storage and audio set-up |
| `synth-worklet.js` | the circuit model, as an AudioWorklet (also loaded on the page for the readouts) |
| `icon.svg` | tab icon |
| `silk.svg` | the board's back-silkscreen artwork (bee and honeycomb lines), drawn under the controls |
| `tools/export_silk.py` | regenerates `silk.svg` from the KiCad board: `python3 tools/export_silk.py <six-pot-synth.kicad_pcb> silk.svg` |

Original design and code.

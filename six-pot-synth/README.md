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
| **RESONANCE** | Filter resonance | Peak of 0, 10, 15, 18 and 20 dB at 0, 25, 50, 75 and 100 % |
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
- **LFO (LM358):** a triangle of ±2.34 V around VREF. LFO DEPTH divides it into LFO_MOD, which reaches the VCO through R11 and
  the filter CV through R14.
- **Headphone amp (NE5532):** R27 into the VOLUME pot with R28 across it, clean gain 16, or gain 23 with the BAV99 diode strings
  limiting near 0.95 V on DRIVE. It clips at about ±4.1 V, and C18 into 32 Ω earpieces adds a 41 Hz high-pass.
- **Level:** 0.40 V at the earpiece is full scale, as in the simulation's WAV renders. The default sound peaks at 85 mV at
  50 % VOLUME, matching the simulation.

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

Original design and code.

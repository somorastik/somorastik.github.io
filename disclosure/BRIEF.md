# DISCLOSURE — Alien Sound Synthesis (project brief, 2026-12-18)

> Don't synthesize familiar instruments. Synthesize unfamiliar physical phenomena.

An experimental sound-design synthesizer for biological, mechanical, extraterrestrial and spatial sounds.

## Engines
1. **Oscillatory**: FM, PM, additive, ring mod, hard sync, subharmonics. `y = A sin(2π fc t + I sin(2π fm t))`
2. **Particle**: granular, stochastic grain position/pitch/duration/density. `y = Σ a_i w_i(t − t_i) x_i(t)`
3. **Matter**: modal resonators, physical modelling, Karplus–Strong. `m ẍ + c ẋ + k x = F(t)`
4. **Chaos**: nonlinear oscillators, feedback networks, waveshaping (`tanh(g x)`, folding).
5. **Spectral**: FFT freeze, partial manipulation, frequency shift, resynthesis.
6. **Mutation**: distortion, wavefolding, filters, delay networks, pitch shift, feedback.

Engines can be chained (e.g. Oscillatory → Matter → Mutation).

## Alien Behaviour modulators
Sine, Brownian, Sample & Hold, logistic map (`x' = r x (1 − x)`), Lorenz (σ, ρ, β; x/y/z → pitch, resonance, grain density), envelope follower, coupled oscillators. Modulation matrix: almost any parameter can modulate any other.

## Sound-design recipes (forum research)
| Sound | Techniques |
|---|---|
| Alien communication | FM, noise mod, formant filter, S&H |
| Metallic organisms | FM, ring mod, sync |
| Spaceship engine | filtered pink noise, comb, slow flanging, feedback |
| Alien weapons | granular, pitch envelopes, noise + metallic layers |
| Bubbling electronics | resonant filters, multiple LFOs, random mod |
| Organic drones | multiple oscs, slow mod, chorus, reverb |

Best results come from several independently evolving layers.

## Interface concept
Dark scientific instrument: six engine panels, central visualization (oscilloscope, spectrogram, particle view), macro controls Mass / Energy / Instability / Density / Mutation, mod matrix, XY pad, presets + randomization. **Mutation button**: randomizes selected params and mod routings, adds controlled instability, preserves chosen traits; amount control.

## Proposed tech
C++ / JUCE (audio, GUI, FFT), custom modulation engine, JSON presets, Python/NumPy prototyping; Windows first, then Linux/macOS. Refs: JUCE, Csound + FLOSS manual, FAUST.

## MVP (first milestone)
3 oscillators; FM/PM/ring; white/pink/brown noise; LP/HP/BP resonant filters; basic real-time granular; 4–16 modal resonators; 4 modulators incl. logistic + Brownian; distortion, delay, reverb; JSON presets; stereo 44.1/48 kHz.
Demo categories: Biological, Mechanical, Electromagnetic, Cosmic.

## Decisions (owner, 2026-12-18)
1. **Runs as:** standalone desktop app, with a path to deploy on an **ESP32-C3**.
2. **Purpose:** hybrid (sound design, drones, textures, performance).
3. **Interface:** minimalist, with some modular patching.
4. **Stack:** Rust (proposed, pending owner OK). Reason: JUCE can't run on the ESP32-C3, but one `no_std` Rust DSP core can run on both the desktop and the C3.

### ESP32-C3 constraints (they shape the core design)
- 160 MHz single-core RISC-V, **no FPU**: float is software-emulated, so the DSP core must be fixed-point (Q15/Q31 integer math).
- ~400 KB SRAM and no PSRAM: granular buffers and delay/reverb lines must be small (e.g. under ~100 KB of audio).
- Budget at 32 kHz is about 5000 cycles per sample: several oscillators, filters, 4–8 modal modes and chaos modulators fit. FFT Spectral and a large reverb are desktop-only.
- Audio out: the C3 has no built-in DAC. Options without a DAC chip: (a) I2S in PDM TX mode, 1-bit stream + RC low-pass (best quality, check esp-hal support); (b) LEDC PWM at 8–9 bit, about 156–312 kHz + RC low-pass (lo-fi). Both need about 2 R + 3 C and feed a line input or amp, not headphones directly. External I2S DAC (e.g. PCM5102) stays the clean option.
- **Chosen DAC (owner, 2026-12-18): TI PCM5102APWR, LCSC C107671**, TSSOP-20, Extended part, about $1.46 at 1 pc, 4874 in stock (JLCPCB snapshot of 2026-11-03; recheck stock before ordering).
  - Why: plain I2S from the C3 (3 GPIOs), no MCLK (internal PLL, tie SCK to GND), no I2C setup, single 3.3 V supply, 2.1 Vrms ground-centred stereo line out (no output coupling caps), 112 dB SNR.
  - Wiring: C3 GPIO4 → BCK, GPIO5 → LRCK, GPIO6 → DIN, GPIO7 → XSMT (soft mute, pull-up). FMT, FLT, DEMP → GND. Avoid strapping pins GPIO2/8/9 and USB GPIO18/19.
  - Support parts (datasheet typical): 10 µF + 0.1 µF on AVDD, DVDD, CPVDD; 2.2 µF CAPP–CAPM; 2.2 µF VNEG; 1 µF LDOO; output 470 Ω + 2.2 nF RC on each channel.
  - Line level only (no headphone amp). Fallback: ES8311 (C962342, $0.56, 112k in stock) is a mono codec that needs I2C setup + MCLK.

### Proposed Rust layout
- `disclosure-core`: `no_std`, fixed-point engines, modulators and patch graph, shared by both targets (sounds the same on both).
- `disclosure-desktop`: `cpal` audio, `egui` minimal UI with a small node-patching view, JSON presets (`serde`).
- `disclosure-esp32c3`: `esp-hal` (stable Rust, target `riscv32imc-unknown-none-elf`), I2S DAC, a few pots/encoders.

## Web synth (owner, 2026-12-18)
A browser version is published at https://somorastik.github.io/disclosure/ (branch `disclosure`). It runs the same fixed-point core compiled to WebAssembly inside an AudioWorklet, so web, CLI and ESP32-C3 share one DSP implementation.

## Engineering decisions (owner, 2026-12-18)
1. Fixed-point DSP core: Q31 internally (Q15 only where memory demands), saturating arithmetic, explicit overflow handling, LUTs with interpolation, no heap in the audio loop, deterministic.
2. Engines are independent modules behind one interface (init, process block, parameter changes, modulation destinations, reset), so they chain without coupling.
3. Hardware capability system: per-platform support table (desktop vs ESP32-C3); presets stay portable, unsupported features are bypassed or simplified.
4. Sound before GUI: command-line prototype that renders WAV from parameter configs (reproducible experiments, automated tests, benchmarks, reference sound library).
5. Signature sound: **Alien Organism Simulation**: three interacting oscillators, Lorenz modulation, stochastic pitch fluctuation, modal resonances, slowly evolving spectrum.

Every phase must produce something audible. Maths, ranges, tests and example sounds live in [docs/NOTEBOOK.md](docs/NOTEBOOK.md).

## Roadmap
| Phase | Deliverable | Status |
|---|---|---|
| 01 | Rust workspace and fixed-point DSP foundation | done 2026-12-18 |
| 02 | Oscillatory engine | done 2026-12-18 |
| 03 | Modulation and chaos engine | |
| 04 | Matter / modal synthesis | |
| 05 | Mutation and effects | |
| 06 | Granular engine | |
| 07 | Desktop audio playback | |
| 08 | Minimalist egui interface | |
| 09 | ESP32-C3 port | |
| 10 | PCM5102A hardware integration | |

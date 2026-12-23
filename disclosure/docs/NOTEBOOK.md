# Disclosure DSP research notebook

The project's technical foundation: definitions, algorithms, parameter ranges, test cases and
reference sounds. Each section names the code it describes and the tests that prove it.
Reference sounds: `cargo run --release --bin disclosure -- render-all presets` → `out/`.

---

## 0. Conventions (Phase 01)

| Quantity | Format | Range | Code |
|---|---|---|---|
| Audio sample | Q31 in `i32` (`Q31`) | ±(2³¹−1), symmetric | `fixed.rs` |
| Phase | `u32` | 2³² = one cycle, wraps | `lut.rs`, `wave.rs` |
| Control value inside an engine | Q16 in `i32`/`i64` | 65536 = 1.0 | engines |
| Parameter at the engine interface | normalized Q31 | 0 ..= `Q31::ONE` | `param.rs` |
| Output | 16-bit PCM | ±32767, rounded | `Q31::to_i16` |

Rules:
- **Saturating arithmetic.** Every widening operation (`i64`) ends in `sat()`, which clamps to ±(2³¹−1). `Add`, `Sub`, `Mul` on `Q31` saturate; `Neg` cannot overflow because the range is symmetric.
- **Q31 multiply:** `(a·b + 2³⁰) >> 31` (rounded). Note (−1)·(−1) = 1 − 2⁻³⁰ → `i32::MAX − 1`.
- **No heap:** the core is `no_std` without `alloc`, so allocation is impossible, not just avoided.
- **No floats in the audio path:** floats appear only in `const` parameter tables (evaluated at compile time) and in `std`-only helpers. Verified: the ESP32-C3 object has no soft-float imports (`__addsf3`, `__mulsf3`, …); only `__udivdi3`/`__divdi3` (64-bit divide) remain.
- **Determinism:** same parameters + `reset()` → bit-identical output (test `engine_is_deterministic_bounded_and_resets`).
- **Blocks:** engines process ≤ `MAX_BLOCK` = 64 samples; parameters and (later) modulation update once per block and are ramped linearly across it (`Smoothed`), so there are no zipper steps (test `parameter_change_has_no_jump`).

### 0.1 Lookup tables (`build.rs`, `lut.rs`)
- **Sine:** 1024 segments + guard point, Q31, linear interpolation on the top 10 phase bits with 22 fractional bits. Error bound h²/8 · max|f″| = (2π/1024)²/8 = **4.7 × 10⁻⁶ (−106 dB)**; measured worst 4.71 × 10⁻⁶. Memory 4.1 KB.
- **exp2:** 2^(i/256), i = 0..256, Q30, linear interpolation. `mul_exp2(base, oct_q16)` = base · 2^(oct/65536). Relative error < 2 × 10⁻⁶ (test). Used for pitch and exponential parameters.

### 0.2 Parameters (`param.rs`)
Curves: `Linear`, `Exp2 {octaves}` (max = min · 2^octaves, so the integer mapping is exact powers of two), `Stepped`, `Toggle`. Presets store real units; the host converts to normalized with `ParamInfo::normalize` (float, `std` only), and the engine maps back with integer `map_q16`. Round-trip error < 10⁻⁴ relative (test `param_mapping_round_trips`).

### 0.3 Engine interface (`engine.rs`)
`init(sample_rate)`, `reset()`, `params()` (every modulatable parameter is a modulation destination), `set_param(i, n)`, `process(input, output)`, `feature()` for the capability table. Engines know nothing about each other; chaining is the host's job.

### 0.4 Capability system (`capability.rs`)

| Feature | Desktop | ESP32-C3 |
|---|---|---|
| FM/PM | Full | Full |
| Ring modulation | Full | Full |
| Granular | Full | Limited (8 grains, 1 s buffer) |
| Modal | Full (64 modes) | Full (8 modes) |
| Chaos | Full | Limited |
| Spectral FFT | Full | Unsupported (bypassed) |
| Mutation | Full | Full |
| Reverb | Full | Limited (8000-sample memory) |

C3 profile also caps the sample rate at 32 kHz. `disclosure render … --platform esp32c3` renders a preset the way the C3 will play it (rate cap, bypasses), so presets stay portable and can be auditioned for both targets.

---

## 1. Oscillatory engine (Phase 02, `engines/oscillatory.rs`)

### 1.1 Signal flow
Per sample, phases φₖ advance after evaluation (`Wₖ` = waveform k):

```
o3 = W3(φ3 + fb · ½(o3[n−1] + o3[n−2]))           self-feedback PM (averaged to tame oscillation)
o2 = W2(φ2 + pm32 · o3)                            hard sync: φ2 restarts when φ1 wraps
o1 = W1(φ1 + pm21 · o2 + pm31 · o3)
out = master · ½ (l1·o1 + l2·o2 + l3·o3 + lr·o1·o2 + ls·sub)
```

Phase modulation: offset = s · d · 2³² with s the modulator (Q31) and d the depth in cycles (Q16) → `(s·d) >> 15`. Index in radians I = 2π·d, so the 0–2 cycle range covers I = 0–12.6.

PM spectrum for sine carrier f_c and modulator f_m: components at f_c ± k·f_m with Bessel amplitudes J_k(I) (test `pm_creates_sidebands_at_ratio_spacing`: 200 Hz carrier, 2:1 → energy at 600 Hz, none at 400 Hz).

Ring modulation: o1·o2 → (f₁ − f₂) and (f₁ + f₂), carriers suppressed (test: 300 Hz × 450 Hz → 150 Hz and 750 Hz, nothing at 300/450 Hz).

Hard sync: on φ1 wrap, φ2 ← overshoot · inc2/inc1 (sub-sample-accurate restart, reduces jitter). The reset edge is **not** band-limited: sync sweeps alias somewhat, which suits the "tearing" character; revisit with a BLEP at the reset if it sounds harsh.

Subharmonic: its own phasor at inc1 / N (N = 2, 3, 4), band-limited square.

### 1.1a DC blocker (`fixed.rs`, added after validation)
Engine output passes a one-pole high-pass: lp += (x − lp)·2^−k, y = x − lp, with the low-pass state in Q47 (no multiplies, no drift). k = 11 at 48 kHz (3.7 Hz corner), k = 10 at 32 kHz (5.0 Hz). Needed because PM with near-rational ratios puts sidebands at or near 0 Hz (drone preset: 65 − 2·32.57 ≈ −0.13 Hz), and a hard-synced saw has a non-zero mean. Tests `dc_blocker_corner_and_settling`, `near_rational_pm_has_no_dc`.

### 1.2 Waveforms (`wave.rs`)
- Sine: LUT.
- Triangle: naive (harmonics fall at 1/n², aliasing is low).
- Saw and square: **polyBLEP**. Residual for a unit step at phase 0, with x = t/Δt:
  - t < Δt: 2x − x² − 1
  - t > 1 − Δt, y = (1 − t)/Δt: (1 − y)²
  - saw = naive − blep(t); square = naive + blep(t) − blep(t + ½)
  - Test: 4.5 kHz saw at 48 kHz, alias of harmonic 10 at 3 kHz is > 20 dB lower than the naive saw.

### 1.3 Parameters (`disclosure params`)

| id | range | curve | notes |
|---|---|---|---|
| pitch | 16 – 8192 Hz | exp, 9 oct | limited to 0.45·fs per oscillator |
| o1..o3_ratio | 0.125 – 16 | exp, 7 oct | inharmonic ratios (1.414, 2.76) give metal |
| o1..o3_wave | 0–3 | step | sine, triangle, saw, square |
| o1..o3_level | 0 – 1 | lin | |
| pm_2_1, pm_3_1, pm_3_2 | 0 – 2 cycles | lin | |
| fb_3 | 0 – 1 cycle | lin | > ~0.5 becomes noise-like |
| ring | 0 – 1 | lin | |
| sync_2 | off/on | toggle | |
| sub_level | 0 – 1 | lin | |
| sub_div | 2 – 4 | step | |
| master | 0 – 1 | lin | |

### 1.4 Cost
Host (x86-64): 16–22 ns/sample with every feature on (`disclosure bench`), about 1000× real time. Engine state 288 bytes. ESP32-C3 object: `process` 5.9 KB of code, sine table 4.1 KB, exp2 table 1 KB, parameter table 1 KB (13.7 KB text in all). ESP32-C3: not measured yet (Phase 09). Budget there is 5000 cycles/sample at 32 kHz.

### 1.5 Reference sounds (`presets/`)

| Preset | Category | Technique |
|---|---|---|
| 01 Metallic organism | Biological | inharmonic 1 : 1.414 : 2.76, PM depth ramp |
| 02 Sync zap | Electromagnetic | hard-synced saw, ratio sweep 1 → 12 |
| 03 Feedback transmission | Electromagnetic | osc-3 feedback 0 → 1 into a square carrier |
| 04 Engine hum | Mechanical | 41 Hz squares, ring mod, ⅓ subharmonic |
| 05 Subharmonic drone | Cosmic | near-unison beating, ¼ sub, PM bloom |
| 06 Chirping creature | Biological | 4-octave pitch fall under deep PM |

### 1.6 Open questions
- Hard sync aliasing (see 1.1 and validation 1.7): a BLEP at the sync reset would bring sync to the plain-saw level.
- PM on saw/square uses the unmodulated increment for the polyBLEP width; under deep PM the effective rate differs, so edges are less clean. Acceptable for now; measure later.
- The ½ mix headroom plus hard saturation can clip with every source at full level; the Mutation engine (Phase 05) will add a soft-clip LUT (tanh).

---

### 1.7 Validation, 2026-12-18
Tool: `python3 tools/analyze_wavs.py out --png out/spectrograms` (DC, clipping, clicks, level jumps, spectrogram PNGs).

- **DC:** found real offset before the DC blocker (drone worst 1 s mean 0.117 FS, feedback 0.055, sync zap 0.056). After: every render under 0.006 FS worst 1 s, under 0.0002 overall.
- **Clipping:** removing DC raised the peaks of the engine hum and drone to clipping (213 / 941 samples); their master went 0.9 → 0.7. Now 0 clipped samples in all 12 renders (desktop + esp32c3 profile).
- **Clicks / jumps:** none. The first detector flagged the periodic edges of 41 Hz and 16 Hz squares; it now compares with the 90th percentile of the surrounding 200 ms.
- **Aliasing** (energy off the harmonic grid, 20 Hz–20 kHz, fixed patches at 140 Hz):

  | Patch | 48 kHz | 192 kHz |
  |---|---|---|
  | saw ×5, no sync | −39.1 dB | −69.1 dB |
  | saw ×5.37, sync | −36.0 dB | −52.8 dB |
  | saw ×11.3, sync | −32.7 dB | −50.6 dB |

  Sync adds 3–6 dB at 48 kHz; at 192 kHz the gap (≈ 17 dB) is the un-band-limited sync reset.
- **Embedded:** core builds for `riscv32imc-unknown-none-elf`, no soft-float imports. **Not measured on hardware yet**: compiling does not prove real time. Needs a C3 board and a benchmark firmware (Phase 09 groundwork).
- **Listening:** not done by the developer tooling; owner to listen to `out/*.wav`.

### 1.8 Web build
`crates/disclosure-wasm` wraps the core in plain C-ABI exports (`dz_init`, `dz_set`, `dz_set_norm`, `dz_process`, `dz_out_ptr`, `dz_params_json`); the module has no imports and is about 59 KB. The AudioWorklet calls `dz_process(64)` twice per 128-frame quantum and converts Q31 to f32 (`x / 2^31`). `tools/verify_wasm.mjs` renders a preset through the wasm build and compares it with the CLI WAV: worst difference 1 LSB at 16 bits (float rounding in the conversion). The UI's XY-pad energy scales the normalized PM and feedback values (linear parameters, so it scales the depth in cycles).

## 2. Modulation and chaos (Phase 03, not started)
Seed: `modulators.rs` has an integer logistic map, xₙ₊₁ = r·xₙ(1 − xₙ), Q16, with a nudge away from the 0/1 fixed points that rounding can fall into. To port to the block/Q31 conventions. Then Brownian, S&H, Lorenz (σ, ρ, β), envelope follower, coupled oscillators, and the modulation matrix.

## Signature sound: Alien Organism Simulation (target after Phase 04)
Three interacting oscillators (Phase 02) + Lorenz modulation (03) + stochastic pitch fluctuation (03) + modal resonances (04) + slow spectral evolution. Each part gets its own section here when built.

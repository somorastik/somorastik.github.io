# Disclosure

An experimental synthesizer for unfamiliar sounds: biological, mechanical, electromagnetic and cosmic.
*Don't synthesize familiar instruments. Synthesize unfamiliar physical phenomena.*

**Play it:** https://somorastik.github.io/disclosure/

One fixed-point Rust DSP core runs everywhere. The web synth runs it as WebAssembly in an AudioWorklet; the command-line prototype renders it to WAV, and the ESP32-C3 build (planned) will run it on the chip. The web build gives the same samples as the CLI, to within 1 LSB at 16 bits (`tools/verify_wasm.mjs`).

Design, decisions and roadmap: [BRIEF.md](BRIEF.md). Maths, ranges, tests and reference sounds: [docs/NOTEBOOK.md](docs/NOTEBOOK.md).

## The web synth

| Part | What it does |
|---|---|
| **Presets** | Six reference sounds. With **evolve** on, each preset's sweep plays back and forth (keys 1–6). |
| **Patch** | The oscillators as nodes. Drag a violet cable up or down to set phase modulation (3→2, 3→1, 2→1) or osc-3 feedback (the loop). Green cables are levels into OUT. Click the amber dashed cable for hard sync. Click a node to edit it. |
| **Field** | XY pad: across is pitch (16 Hz – 8 kHz), up is energy (scales every PM depth and the feedback, 0–2×). |
| **Mutate** | Randomizes the patch (ratios, waves, levels, PM, feedback, ring, sync, sub) by **amount**, gliding over 0.45 s. Pitch and master stay. Key M. |
| **Record** | Saves the output as a 16-bit WAV (up to 60 s). Key R. |
| **Views** | Spectrogram (log frequency), oscilloscope, and a phase portrait: the signal against itself a quarter period earlier. |

Space starts and stops. Engine 01 (Oscillatory) is the only engine so far; modulation and chaos, modal resonators, mutation effects and granular come next (see the roadmap).

## Layout

- `index.html`, `app.css`, `app.js`, `worklet.js`, `disclosure.wasm`, `icon.svg`: the web synth (static files).
- `crates/disclosure-core`: `no_std`, no heap, integer-only DSP (the ESP32-C3 has no FPU).
- `crates/disclosure-wasm`: C-ABI WebAssembly wrapper (no wasm-bindgen, no imports).
- `crates/disclosure-desktop`: the `disclosure` command-line prototype.
- `presets/*.json`: presets in real units, shared by the CLI and the web synth.
- `tools/`: web build, WAV analysis, wasm-vs-CLI check, headless browser test.

## Build and test

    cargo test --release                                           # DSP tests
    ./tools/build_web.sh                                           # disclosure.wasm + presets/index.json
    cargo run --release --bin disclosure -- render-all presets     # reference WAVs → out/
    python3 tools/analyze_wavs.py out --png out/spectrograms       # DC, clipping, clicks, spectrograms
    node tools/verify_wasm.mjs disclosure.wasm <static preset> <cli wav>
    node tools/test_web.mjs http://127.0.0.1:8000/ shot.png        # needs playwright; serve the folder first
    cargo build -p disclosure-core --release --target riscv32imc-unknown-none-elf   # ESP32-C3 build check

Real-time desktop audio (Phase 07) needs `libasound2-dev`; the ESP32-C3 crate (Phase 09) needs `espflash`.

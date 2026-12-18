//! Plain C-ABI exports so the AudioWorklet can drive the same fixed-point core as the CLI
//! and the ESP32-C3. One engine instance per WebAssembly instance (one per worklet).
//!
//! JS side: call `dz_init(sr)`, set parameters in real units with `dz_set(i, v)`, then
//! `dz_process(n)` (n ≤ 64) and read `n` f32 samples at `dz_out_ptr()`.

use disclosure_core::{engines::Oscillatory, Curve, Engine, MAX_BLOCK, Q31};
use std::cell::RefCell;

struct State {
    engine: Oscillatory,
    out: [f32; MAX_BLOCK],
    json: String,
}

thread_local! {
    static S: RefCell<State> = RefCell::new(State { engine: Oscillatory::new(), out: [0.0; MAX_BLOCK], json: String::new() });
}

#[no_mangle]
pub extern "C" fn dz_init(sample_rate: u32) {
    S.with(|s| s.borrow_mut().engine.init(sample_rate));
}

#[no_mangle]
pub extern "C" fn dz_reset() {
    S.with(|s| s.borrow_mut().engine.reset());
}

#[no_mangle]
pub extern "C" fn dz_param_count() -> u32 {
    S.with(|s| s.borrow().engine.params().len() as u32)
}

/// Set a parameter in real units (Hz, ratio, cycles, level, step), like a preset.
#[no_mangle]
pub extern "C" fn dz_set(index: u32, value: f32) {
    S.with(|s| {
        let mut s = s.borrow_mut();
        if let Some(info) = s.engine.params().get(index as usize).copied() {
            s.engine.set_param(index as usize, info.normalize(value));
        }
    });
}

/// Set a parameter normalized 0..1 (UI controls, XY pad, ramps).
#[no_mangle]
pub extern "C" fn dz_set_norm(index: u32, n: f32) {
    S.with(|s| s.borrow_mut().engine.set_param(index as usize, Q31::from_f32(n.clamp(0.0, 1.0))));
}

#[no_mangle]
pub extern "C" fn dz_get_norm(index: u32) -> f32 {
    S.with(|s| s.borrow().engine.param(index as usize).to_f32())
}

/// Real-unit value a normalized position maps to (for UI readouts).
#[no_mangle]
pub extern "C" fn dz_norm_to_real(index: u32, n: f32) -> f32 {
    S.with(|s| {
        let s = s.borrow();
        s.engine.params().get(index as usize).map_or(0.0, |p| p.map_q16(Q31::from_f32(n.clamp(0.0, 1.0))) as f32 / 65536.0)
    })
}

#[no_mangle]
pub extern "C" fn dz_real_to_norm(index: u32, v: f32) -> f32 {
    S.with(|s| s.borrow().engine.params().get(index as usize).map_or(0.0, |p| p.normalize(v).to_f32()))
}

/// Render `n` (≤ 64) samples into the output buffer. Returns the number rendered.
#[no_mangle]
pub extern "C" fn dz_process(n: u32) -> u32 {
    S.with(|s| {
        let mut s = s.borrow_mut();
        let n = (n as usize).min(MAX_BLOCK);
        let mut buf = [Q31::ZERO; MAX_BLOCK];
        s.engine.process(&[], &mut buf[..n]);
        for (o, b) in s.out.iter_mut().zip(&buf[..n]) {
            *o = b.0 as f32 / 2147483648.0;
        }
        n as u32
    })
}

#[no_mangle]
pub extern "C" fn dz_out_ptr() -> *const f32 {
    S.with(|s| s.borrow().out.as_ptr())
}

/// Parameter table as JSON (UTF-8 at `dz_params_json_ptr`, length returned).
#[no_mangle]
pub extern "C" fn dz_params_json() -> u32 {
    S.with(|s| {
        let mut s = s.borrow_mut();
        let mut j = String::from("[");
        for (i, p) in s.engine.params().iter().enumerate() {
            let curve = match p.curve {
                Curve::Linear => "linear".to_string(),
                Curve::Exp2 { octaves } => format!("exp2:{octaves}"),
                Curve::Stepped => "stepped".into(),
                Curve::Toggle => "toggle".into(),
            };
            if i > 0 {
                j.push(',');
            }
            j += &format!(
                r#"{{"id":"{}","name":"{}","unit":"{}","min":{},"max":{},"default":{},"curve":"{}"}}"#,
                p.id, p.name, p.unit, p.min, p.max, p.default, curve
            );
        }
        j.push(']');
        let len = j.len() as u32;
        s.json = j;
        len
    })
}

#[no_mangle]
pub extern "C" fn dz_params_json_ptr() -> *const u8 {
    S.with(|s| s.borrow().json.as_ptr())
}

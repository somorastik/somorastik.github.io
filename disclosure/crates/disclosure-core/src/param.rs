//! Parameter descriptions. Engines receive normalized values (Q31, 0 ..= 1); the
//! description says how a normalized value maps to the engine's real units.

use crate::fixed::Q31;
use crate::lut::mul_exp2;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Curve {
    /// min ..= max, linear.
    Linear,
    /// min · 2^(n · octaves); max = min · 2^octaves.
    Exp2 { octaves: u8 },
    /// Integer steps min, min+1, ..= max.
    Stepped,
    /// Off below 0.5, on from 0.5.
    Toggle,
}

#[derive(Clone, Copy, Debug)]
pub struct ParamInfo {
    /// Stable id used in presets and the modulation matrix.
    pub id: &'static str,
    pub name: &'static str,
    pub unit: &'static str,
    pub min: f32,
    pub max: f32,
    pub default: f32,
    pub curve: Curve,
    /// Can be a modulation destination.
    pub modulatable: bool,
    // Precomputed at compile time so the target never touches floats.
    min_q16: i64,
    max_q16: i64,
}

const fn q16(x: f32) -> i64 {
    (x as f64 * 65536.0) as i64
}

impl ParamInfo {
    pub const fn linear(id: &'static str, name: &'static str, unit: &'static str, min: f32, max: f32, default: f32) -> Self {
        Self { id, name, unit, min, max, default, curve: Curve::Linear, modulatable: true, min_q16: q16(min), max_q16: q16(max) }
    }
    pub const fn exp2(id: &'static str, name: &'static str, unit: &'static str, min: f32, octaves: u8, default: f32) -> Self {
        let max = min * (1u32 << octaves) as f32;
        Self { id, name, unit, min, max, default, curve: Curve::Exp2 { octaves }, modulatable: true, min_q16: q16(min), max_q16: q16(max) }
    }
    pub const fn stepped(id: &'static str, name: &'static str, min: i32, max: i32, default: i32) -> Self {
        Self {
            id, name, unit: "", min: min as f32, max: max as f32, default: default as f32,
            curve: Curve::Stepped, modulatable: true, min_q16: (min as i64) << 16, max_q16: (max as i64) << 16,
        }
    }
    pub const fn toggle(id: &'static str, name: &'static str, default: bool) -> Self {
        Self {
            id, name, unit: "", min: 0.0, max: 1.0, default: if default { 1.0 } else { 0.0 },
            curve: Curve::Toggle, modulatable: true, min_q16: 0, max_q16: 1 << 16,
        }
    }

    /// Map a normalized value to real units, Q16 (e.g. 110 Hz → 110 · 65536).
    /// Stepped and toggle results are whole numbers (multiples of 65536).
    pub fn map_q16(&self, n: Q31) -> i64 {
        let n = n.0.max(0) as i64; // 0 ..= 2^31 − 1
        match self.curve {
            Curve::Linear => self.min_q16 + (((self.max_q16 - self.min_q16) * n) >> 31),
            Curve::Exp2 { octaves } => mul_exp2(self.min_q16, (n * octaves as i64) >> 15),
            Curve::Stepped => {
                let steps = (self.max_q16 - self.min_q16) >> 16;
                let i = ((n * steps) + (1 << 30)) >> 31; // round to nearest step
                self.min_q16 + (i << 16)
            }
            Curve::Toggle => {
                if n >= 1 << 30 { 1 << 16 } else { 0 }
            }
        }
    }

    /// Map a normalized value to a whole number (stepped / toggle parameters).
    pub fn map_int(&self, n: Q31) -> i64 {
        self.map_q16(n) >> 16
    }

    /// Real units → normalized (host side: presets, UI).
    #[cfg(feature = "std")]
    pub fn normalize(&self, v: f32) -> Q31 {
        let n = match self.curve {
            Curve::Linear | Curve::Stepped => (v - self.min) / (self.max - self.min),
            Curve::Exp2 { octaves } => (v / self.min).log2() / octaves as f32,
            Curve::Toggle => {
                if v >= 0.5 { 1.0 } else { 0.0 }
            }
        };
        Q31::from_f32(n.clamp(0.0, 1.0))
    }

    #[cfg(feature = "std")]
    pub fn default_normalized(&self) -> Q31 {
        self.normalize(self.default)
    }
}

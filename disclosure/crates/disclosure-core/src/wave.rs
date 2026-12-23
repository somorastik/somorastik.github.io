//! Band-limited oscillator waveforms (Q31), using polyBLEP on discontinuities.

use crate::fixed::{sat, Q31_MAX};
use crate::lut::sine;

const ONE: i64 = 1 << 31;

/// PolyBLEP residual for a unit step at phase 0, in Q31 units (1.0 = 2^31).
/// `t` = phase, `dt` = phase increment (both in 2^32-per-cycle units).
#[inline]
pub fn poly_blep(t: u32, dt: u32) -> i64 {
    if dt == 0 {
        return 0;
    }
    if t < dt {
        // x = t/dt in [0,1): 2x − x² − 1
        let x = (((t as u64) << 31) / dt as u64) as i64;
        2 * x - ((x * x) >> 31) - ONE
    } else if t > u32::MAX - dt {
        // y = (1−t)/dt in (0,1]: (1 − y)²
        let y = ((((u32::MAX - t) as u64 + 1) << 31) / dt as u64) as i64;
        let a = ONE - y;
        (a * a) >> 31
    } else {
        0
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Waveform {
    Sine = 0,
    Triangle = 1,
    Saw = 2,
    Square = 3,
}

impl Waveform {
    pub const fn from_index(i: i64) -> Self {
        match i {
            0 => Waveform::Sine,
            1 => Waveform::Triangle,
            2 => Waveform::Saw,
            _ => Waveform::Square,
        }
    }
}

/// Triangle: −1 at phase 0, +1 at half cycle. Not band-limited (harmonics fall at 1/n²).
#[inline(always)]
pub fn triangle(phase: u32) -> i32 {
    let u = if phase < 0x8000_0000 { phase << 1 } else { (!phase) << 1 };
    sat(u as i64 - ONE)
}

/// Rising saw, −1 → +1, polyBLEP at the reset.
#[inline(always)]
pub fn saw(phase: u32, inc: u32) -> i32 {
    sat(phase as i64 - ONE - poly_blep(phase, inc))
}

/// Square, +1 for the first half cycle, polyBLEP on both edges.
#[inline(always)]
pub fn square(phase: u32, inc: u32) -> i32 {
    let naive = if phase < 0x8000_0000 { Q31_MAX as i64 } else { -(Q31_MAX as i64) };
    sat(naive + poly_blep(phase, inc) - poly_blep(phase.wrapping_add(0x8000_0000), inc))
}

#[inline(always)]
pub fn render(w: Waveform, phase: u32, inc: u32) -> i32 {
    match w {
        Waveform::Sine => sine(phase),
        Waveform::Triangle => triangle(phase),
        Waveform::Saw => saw(phase, inc),
        Waveform::Square => square(phase, inc),
    }
}

//! Lookup tables with interpolation.

include!(concat!(env!("OUT_DIR"), "/tables.rs"));

/// sin(2π · phase / 2^32), Q31. 1024-segment table, linear interpolation (max error 4.7e-6, −106 dB).
#[inline(always)]
pub fn sine(phase: u32) -> i32 {
    let idx = (phase >> 22) as usize;
    let frac = (phase & 0x3F_FFFF) as i64; // 22 bits
    let a = SINE_Q31[idx] as i64;
    let b = SINE_Q31[idx + 1] as i64;
    (a + (((b - a) * frac) >> 22)) as i32
}

/// 2^(frac/65536) for frac in 0..65536, Q30 (result in [2^30, 2^31)).
#[inline(always)]
fn exp2_frac_q30(frac: u32) -> u32 {
    let idx = (frac >> 8) as usize;
    let f = (frac & 0xFF) as u64;
    let a = EXP2_Q30[idx] as u64;
    let b = EXP2_Q30[idx + 1] as u64;
    (a + (((b - a) * f) >> 8)) as u32
}

/// `base · 2^(oct_q16 / 65536)`, saturating at `i64::MAX >> 1`. Relative error < 2e-6.
#[inline]
pub fn mul_exp2(base: i64, oct_q16: i64) -> i64 {
    let int = oct_q16 >> 16; // floor, also for negatives
    let frac = (oct_q16 & 0xFFFF) as u32;
    let m = (base as i128 * exp2_frac_q30(frac) as i128) >> 30;
    let v = if int >= 0 {
        if int >= 62 { i128::MAX } else { m << int }
    } else if int <= -62 {
        0
    } else {
        m >> (-int)
    };
    v.clamp(-(i64::MAX as i128 >> 1), i64::MAX as i128 >> 1) as i64
}

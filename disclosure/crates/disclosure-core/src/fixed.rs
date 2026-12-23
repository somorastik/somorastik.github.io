//! Q31 fixed-point audio type with saturating arithmetic.

use core::ops::{Add, AddAssign, Mul, Neg, Sub, SubAssign};

/// Signed Q31: value / 2^31. Range is kept symmetric (±(2^31 − 1)) so negation never overflows.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[repr(transparent)]
pub struct Q31(pub i32);

/// Largest magnitude a Q31 may hold.
pub const Q31_MAX: i32 = i32::MAX;

/// Clamp an `i64` into the symmetric Q31 range. All widening arithmetic ends here.
#[inline(always)]
pub const fn sat(x: i64) -> i32 {
    if x > Q31_MAX as i64 {
        Q31_MAX
    } else if x < -(Q31_MAX as i64) {
        -Q31_MAX
    } else {
        x as i32
    }
}

impl Q31 {
    pub const ZERO: Q31 = Q31(0);
    pub const ONE: Q31 = Q31(Q31_MAX);
    pub const MINUS_ONE: Q31 = Q31(-Q31_MAX);
    pub const HALF: Q31 = Q31(1 << 30);

    #[inline(always)]
    pub const fn from_i16(x: i16) -> Self {
        Q31((x as i32) << 16)
    }

    /// Round to nearest and saturate to a 16-bit sample (±32767).
    #[inline(always)]
    pub const fn to_i16(self) -> i16 {
        let r = (self.0 as i64 + (1 << 15)) >> 16;
        if r > 32767 {
            32767
        } else if r < -32767 {
            -32767
        } else {
            r as i16
        }
    }

    /// Scale by a Q16 gain (65536 = 1.0, may exceed 1.0), saturating.
    #[inline(always)]
    pub const fn scale_q16(self, gain_q16: i32) -> Self {
        Q31(sat((self.0 as i64 * gain_q16 as i64) >> 16))
    }

    #[inline(always)]
    pub const fn abs(self) -> Self {
        Q31(if self.0 < 0 { -self.0 } else { self.0 })
    }

    /// Host-side conversion for tests and parameter setup; not for the audio path.
    #[cfg(feature = "std")]
    pub fn from_f32(x: f32) -> Self {
        Q31(sat((x as f64 * Q31_MAX as f64).round() as i64))
    }

    #[cfg(feature = "std")]
    pub fn to_f32(self) -> f32 {
        self.0 as f32 / Q31_MAX as f32
    }
}

impl Add for Q31 {
    type Output = Q31;
    #[inline(always)]
    fn add(self, o: Q31) -> Q31 {
        Q31(sat(self.0 as i64 + o.0 as i64))
    }
}

impl Sub for Q31 {
    type Output = Q31;
    #[inline(always)]
    fn sub(self, o: Q31) -> Q31 {
        Q31(sat(self.0 as i64 - o.0 as i64))
    }
}

impl Mul for Q31 {
    type Output = Q31;
    /// Q31 × Q31 with rounding.
    #[inline(always)]
    fn mul(self, o: Q31) -> Q31 {
        Q31(sat((self.0 as i64 * o.0 as i64 + (1 << 30)) >> 31))
    }
}

impl Neg for Q31 {
    type Output = Q31;
    #[inline(always)]
    fn neg(self) -> Q31 {
        Q31(-self.0) // safe: range is symmetric
    }
}

impl AddAssign for Q31 {
    #[inline(always)]
    fn add_assign(&mut self, o: Q31) {
        *self = *self + o;
    }
}

impl SubAssign for Q31 {
    #[inline(always)]
    fn sub_assign(&mut self, o: Q31) {
        *self = *self - o;
    }
}

/// Per-block linear parameter smoothing (avoids zipper noise when parameters change
/// once per block). Values are plain `i32` in whatever fixed-point format the caller uses.
#[derive(Clone, Copy, Debug, Default)]
pub struct Smoothed {
    cur: i32,
    target: i32,
    step: i32,
}

impl Smoothed {
    pub const fn new(v: i32) -> Self {
        Self { cur: v, target: v, step: 0 }
    }
    /// Set the value to reach by the end of the next block of `n` samples.
    #[inline]
    pub fn begin_block(&mut self, target: i32, n: usize) {
        self.target = target;
        self.step = if n == 0 { 0 } else { ((target as i64 - self.cur as i64) / n as i64) as i32 };
    }
    #[inline(always)]
    pub fn next(&mut self) -> i32 {
        self.cur = self.cur.wrapping_add(self.step);
        self.cur
    }
    /// Land exactly on the target (removes the rounding drift of the integer step).
    #[inline]
    pub fn end_block(&mut self) {
        self.cur = self.target;
    }
    pub fn jump(&mut self, v: i32) {
        *self = Self::new(v);
    }
}

impl Smoothed {
    /// The value this block ends on.
    #[inline]
    pub fn next_peek_target(&self) -> i32 {
        self.target
    }
}

/// DC blocker: one-pole high-pass y = x − lp, lp += (x − lp) · 2^−shift, with the low-pass
/// state kept 16 bits finer than Q31 so it neither drifts nor limit-cycles. No multiplies.
/// Corner ≈ fs / (2π · 2^shift): shift 11 → 3.7 Hz at 48 kHz, shift 10 → 5.0 Hz at 32 kHz.
#[derive(Clone, Copy, Debug, Default)]
pub struct DcBlocker {
    lp: i64, // Q47
    shift: u32,
}

impl DcBlocker {
    pub fn for_sample_rate(sr: u32) -> Self {
        // Smallest shift whose corner is at or below ~5 Hz.
        let mut shift = 6;
        while shift < 16 && (sr as u64) * 1000 / (6283 << shift) > 5 {
            shift += 1;
        }
        Self { lp: 0, shift }
    }
    pub fn reset(&mut self) {
        self.lp = 0;
    }
    pub fn shift(&self) -> u32 {
        self.shift
    }
    #[inline(always)]
    pub fn process(&mut self, x: i32) -> i32 {
        let xw = (x as i64) << 16;
        self.lp += (xw - self.lp) >> self.shift;
        sat((xw - self.lp) >> 16)
    }
}

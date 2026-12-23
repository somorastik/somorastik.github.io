//! "Alien Behaviour" modulators (Phase 03 will port these to the Engine/Q31 conventions).

const ONE_Q16: u32 = 1 << 16;

/// Logistic map x(n+1) = r * x(n) * (1 - x(n)), integer-only.
///
/// `x` is Q16 in 0..=65536; `r` is Q16 (e.g. 3.9 = 255590). Chaotic for r above ~3.57.
#[derive(Clone, Copy)]
pub struct Logistic {
    pub x: u32,
    pub r: u32,
}

impl Logistic {
    pub const fn new(x0: u32, r: u32) -> Self {
        Self { x: x0, r }
    }

    /// Advance one step; returns the new x (Q16).
    pub fn step(&mut self) -> u32 {
        let x = self.x as u64;
        let xx = (x * (ONE_Q16 as u64 - x)) >> 16; // x(1-x), Q16, max 0.25
        let mut nx = ((self.r as u64 * xx) >> 16) as u32;
        // Fixed-point rounding can collapse the orbit onto the fixed points 0 or 1.
        // Nudge it back so the modulator never goes silent.
        if nx == 0 || nx >= ONE_Q16 {
            nx = 0x5A3D; // ~0.352
        }
        self.x = nx;
        nx
    }
}

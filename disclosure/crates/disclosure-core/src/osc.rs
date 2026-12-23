include!(concat!(env!("OUT_DIR"), "/sine_table.rs"));

/// Sine of a 32-bit phase, Q15 result, linear interpolation over a 1024-entry table.
#[inline]
pub fn sine(phase: u32) -> i32 {
    let idx = (phase >> 22) as usize; // top 10 bits
    let frac = ((phase >> 6) & 0xFFFF) as i32; // next 16 bits, Q16
    let a = SINE[idx] as i32;
    let b = SINE[idx + 1] as i32;
    a + (((b - a) * frac) >> 16)
}

/// Phase accumulator.
#[derive(Clone, Copy, Default)]
pub struct Phasor {
    pub phase: u32,
}

impl Phasor {
    #[inline]
    pub fn tick(&mut self, inc: u32) -> u32 {
        let p = self.phase;
        self.phase = self.phase.wrapping_add(inc);
        p
    }
}

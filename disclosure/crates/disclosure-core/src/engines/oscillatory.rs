//! ENGINE 01 — Oscillatory: three oscillators with phase modulation (FM/PM), self-feedback,
//! ring modulation, hard sync and a subharmonic. A generator: it ignores its input.
//!
//! Signal flow per sample (phases advance after evaluation):
//!   o3 = W3(φ3 + fb·avg(o3[n−1], o3[n−2]))
//!   o2 = W2(φ2 + pm32·o3)                  φ2 reset when φ1 wraps if sync is on
//!   o1 = W1(φ1 + pm21·o2 + pm31·o3)
//!   out = DC-block(master · ½(l1·o1 + l2·o2 + l3·o3 + lr·o1·o2 + ls·sub))
//!
//! The DC blocker matters: PM with near-rational ratios puts sidebands at or near 0 Hz,
//! and a hard-synced saw has a non-zero mean.

use crate::capability::Feature;
use crate::engine::Engine;
use crate::fixed::{sat, DcBlocker, Smoothed, Q31};
use crate::param::ParamInfo;
use crate::wave::{render, square, Waveform};

pub mod p {
    pub const PITCH: usize = 0;
    pub const RATIO: [usize; 3] = [1, 2, 3];
    pub const WAVE: [usize; 3] = [4, 5, 6];
    pub const LEVEL: [usize; 3] = [7, 8, 9];
    pub const PM_2_1: usize = 10;
    pub const PM_3_1: usize = 11;
    pub const PM_3_2: usize = 12;
    pub const FB_3: usize = 13;
    pub const RING: usize = 14;
    pub const SYNC: usize = 15;
    pub const SUB_LEVEL: usize = 16;
    pub const SUB_DIV: usize = 17;
    pub const MASTER: usize = 18;
    pub const COUNT: usize = 19;
}

static PARAMS: [ParamInfo; p::COUNT] = [
    ParamInfo::exp2("pitch", "Pitch", "Hz", 16.0, 9, 110.0),
    ParamInfo::exp2("o1_ratio", "Osc 1 ratio", "x", 0.125, 7, 1.0),
    ParamInfo::exp2("o2_ratio", "Osc 2 ratio", "x", 0.125, 7, 1.0),
    ParamInfo::exp2("o3_ratio", "Osc 3 ratio", "x", 0.125, 7, 1.0),
    ParamInfo::stepped("o1_wave", "Osc 1 wave (sine/tri/saw/square)", 0, 3, 0),
    ParamInfo::stepped("o2_wave", "Osc 2 wave", 0, 3, 0),
    ParamInfo::stepped("o3_wave", "Osc 3 wave", 0, 3, 0),
    ParamInfo::linear("o1_level", "Osc 1 level", "", 0.0, 1.0, 1.0),
    ParamInfo::linear("o2_level", "Osc 2 level", "", 0.0, 1.0, 0.0),
    ParamInfo::linear("o3_level", "Osc 3 level", "", 0.0, 1.0, 0.0),
    ParamInfo::linear("pm_2_1", "PM osc 2 → 1", "cycles", 0.0, 2.0, 0.0),
    ParamInfo::linear("pm_3_1", "PM osc 3 → 1", "cycles", 0.0, 2.0, 0.0),
    ParamInfo::linear("pm_3_2", "PM osc 3 → 2", "cycles", 0.0, 2.0, 0.0),
    ParamInfo::linear("fb_3", "Osc 3 feedback", "cycles", 0.0, 1.0, 0.0),
    ParamInfo::linear("ring", "Ring mod 1×2 level", "", 0.0, 1.0, 0.0),
    ParamInfo::toggle("sync_2", "Hard sync osc 2 to osc 1", false),
    ParamInfo::linear("sub_level", "Subharmonic level", "", 0.0, 1.0, 0.0),
    ParamInfo::stepped("sub_div", "Subharmonic divider", 2, 4, 2),
    ParamInfo::linear("master", "Master level", "", 0.0, 1.0, 0.7),
];

/// Normalized defaults (exact values of each ParamInfo default; a test checks them against
/// `ParamInfo::default_normalized`). Kept as integers so the target needs no float maths.
const DEFAULTS: [Q31; p::COUNT] = {
    let mut d = [Q31::ZERO; p::COUNT];
    d[p::PITCH] = Q31(0x278E_9F26); // 110 Hz = 16 · 2^(9 · n)
    d[1] = Q31(0x36DB_6DB6); // ratio 1.0 = 0.125 · 2^(7 · 3/7)
    d[2] = Q31(0x36DB_6DB6);
    d[3] = Q31(0x36DB_6DB6);
    d[p::LEVEL[0]] = Q31::ONE;
    d[p::MASTER] = Q31(0x5999_9999); // 0.7
    d
};

pub struct Oscillatory {
    sr: u32,
    norm: [Q31; p::COUNT],
    phase: [u32; 3],
    sub_phase: u32,
    fb_hist: [i32; 2],
    inc: [Smoothed; 3],
    level: [Smoothed; 3],
    pm21: Smoothed,
    pm31: Smoothed,
    pm32: Smoothed,
    fb3: Smoothed,
    ring: Smoothed,
    sub_level: Smoothed,
    master: Smoothed,
    wave: [Waveform; 3],
    sync: bool,
    sub_div: u32,
    dc: DcBlocker,
    first_block: bool,
}

impl Default for Oscillatory {
    fn default() -> Self {
        Self::new()
    }
}

impl Oscillatory {
    pub fn new() -> Self {
        Self {
            sr: 48_000,
            norm: DEFAULTS,
            phase: [0; 3],
            sub_phase: 0,
            fb_hist: [0; 2],
            inc: [Smoothed::new(0); 3],
            level: [Smoothed::new(0); 3],
            pm21: Smoothed::new(0),
            pm31: Smoothed::new(0),
            pm32: Smoothed::new(0),
            fb3: Smoothed::new(0),
            ring: Smoothed::new(0),
            sub_level: Smoothed::new(0),
            master: Smoothed::new(0),
            wave: [Waveform::Sine; 3],
            sync: false,
            sub_div: 2,
            dc: DcBlocker::for_sample_rate(48_000),
            first_block: true,
        }
    }

    fn q16(&self, i: usize) -> i64 {
        PARAMS[i].map_q16(self.norm[i])
    }

    /// Phase increment for a frequency in Q16 Hz, limited to 0.45 · sample rate.
    fn inc_for(&self, hz_q16: i64) -> i32 {
        let max = self.sr as i64 * 29_491; // 0.45 · sr, in Q16 Hz
        let hz = hz_q16.clamp(0, max);
        ((hz << 16) / self.sr as i64) as i32
    }

    /// Compute block targets from the normalized parameters.
    fn begin_block(&mut self, n: usize) {
        let pitch = self.q16(p::PITCH);
        for k in 0..3 {
            let hz = (pitch * self.q16(p::RATIO[k])) >> 16;
            let inc = self.inc_for(hz);
            self.inc[k].begin_block(inc, n);
            let lvl = self.q16(p::LEVEL[k]) as i32;
            self.level[k].begin_block(lvl, n);
            self.wave[k] = Waveform::from_index(PARAMS[p::WAVE[k]].map_int(self.norm[p::WAVE[k]]));
        }
        let t = |s: &Self, i| s.q16(i) as i32;
        let (a, b, c, d, e, f, g) = (t(self, p::PM_2_1), t(self, p::PM_3_1), t(self, p::PM_3_2), t(self, p::FB_3), t(self, p::RING), t(self, p::SUB_LEVEL), t(self, p::MASTER));
        self.pm21.begin_block(a, n);
        self.pm31.begin_block(b, n);
        self.pm32.begin_block(c, n);
        self.fb3.begin_block(d, n);
        self.ring.begin_block(e, n);
        self.sub_level.begin_block(f, n);
        self.master.begin_block(g, n);
        self.sync = PARAMS[p::SYNC].map_int(self.norm[p::SYNC]) != 0;
        self.sub_div = PARAMS[p::SUB_DIV].map_int(self.norm[p::SUB_DIV]) as u32;

        if self.first_block {
            // Start at the targets: no glide up from zero on the very first block.
            self.first_block = false;
            for sm in self.all_smoothed() {
                let t = sm.next_peek_target();
                sm.jump(t);
            }
        }
    }

    fn all_smoothed(&mut self) -> [&mut Smoothed; 13] {
        let [i0, i1, i2] = &mut self.inc;
        let [l0, l1, l2] = &mut self.level;
        [i0, i1, i2, l0, l1, l2, &mut self.pm21, &mut self.pm31, &mut self.pm32, &mut self.fb3, &mut self.ring, &mut self.sub_level, &mut self.master]
    }
}

/// Phase offset from a Q31 signal times a Q16 depth in cycles: s/2^31 · d/2^16 · 2^32.
#[inline(always)]
fn pm(signal: i32, depth_q16: i32) -> u32 {
    ((signal as i64 * depth_q16 as i64) >> 15) as u32
}

impl Engine for Oscillatory {
    fn init(&mut self, sample_rate: u32) {
        self.sr = sample_rate.max(1000);
        self.dc = DcBlocker::for_sample_rate(self.sr);
        self.reset();
    }

    fn reset(&mut self) {
        self.phase = [0; 3];
        self.sub_phase = 0;
        self.fb_hist = [0; 2];
        self.dc.reset();
        self.first_block = true;
    }

    fn params(&self) -> &'static [ParamInfo] {
        &PARAMS
    }

    fn set_param(&mut self, index: usize, value: Q31) {
        if index < p::COUNT {
            self.norm[index] = Q31(value.0.clamp(0, Q31::ONE.0));
        }
    }

    fn param(&self, index: usize) -> Q31 {
        self.norm.get(index).copied().unwrap_or(Q31::ZERO)
    }

    fn feature(&self) -> Feature {
        Feature::FmPm
    }

    fn process(&mut self, _input: &[Q31], output: &mut [Q31]) {
        let n = output.len();
        self.begin_block(n);
        // Hold the sub increment for the block (integer divide once, not per sample).
        let sub_inc_end = (self.inc[0].next_peek_target() as u32) / self.sub_div;

        for out in output.iter_mut() {
            let inc = [self.inc[0].next() as u32, self.inc[1].next() as u32, self.inc[2].next() as u32];
            let (ph1, ph2, ph3) = (self.phase[0], self.phase[1], self.phase[2]);

            let fb = (self.fb_hist[0] >> 1) + (self.fb_hist[1] >> 1);
            let o3 = render(self.wave[2], ph3.wrapping_add(pm(fb, self.fb3.next())), inc[2]);
            let o2 = render(self.wave[1], ph2.wrapping_add(pm(o3, self.pm32.next())), inc[1]);
            let o1 = render(
                self.wave[0],
                ph1.wrapping_add(pm(o2, self.pm21.next())).wrapping_add(pm(o3, self.pm31.next())),
                inc[0],
            );
            let ring = (Q31(o1) * Q31(o2)).0;
            let sub = square(self.sub_phase, sub_inc_end);
            self.fb_hist = [o3, self.fb_hist[0]];

            let mut acc = o1 as i64 * self.level[0].next() as i64
                + o2 as i64 * self.level[1].next() as i64
                + o3 as i64 * self.level[2].next() as i64
                + ring as i64 * self.ring.next() as i64
                + sub as i64 * self.sub_level.next() as i64;
            acc >>= 17; // Q16 gains, then −6 dB headroom
            *out = Q31(self.dc.process(sat((acc * self.master.next() as i64) >> 16)));

            // Advance phases. Hard sync: when osc 1 wraps, restart osc 2 at the same
            // fractional position (overshoot · inc2/inc1), which keeps sync jitter low.
            let (np1, wrapped) = ph1.overflowing_add(inc[0]);
            self.phase[0] = np1;
            self.phase[1] = if self.sync && wrapped && inc[0] != 0 {
                ((np1 as u64 * inc[1] as u64) / inc[0] as u64) as u32
            } else {
                ph2.wrapping_add(inc[1])
            };
            self.phase[2] = ph3.wrapping_add(inc[2]);
            self.sub_phase = self.sub_phase.wrapping_add(sub_inc_end);
        }
        for s in self.all_smoothed() {
            s.end_block();
        }
    }
}

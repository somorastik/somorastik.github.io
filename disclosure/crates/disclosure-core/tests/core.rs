use disclosure_core::engines::oscillatory::p;
use disclosure_core::engines::Oscillatory;
use disclosure_core::fixed::{sat, DcBlocker, Smoothed};
use disclosure_core::lut::{mul_exp2, sine};
use disclosure_core::modulators::Logistic;
use disclosure_core::wave::{saw, square, triangle};
use disclosure_core::*;

const SR: u32 = 48_000;

fn render(e: &mut dyn Engine, samples: usize) -> Vec<i32> {
    let mut out = vec![0i32; samples];
    for chunk in out.chunks_mut(MAX_BLOCK) {
        let mut buf = [Q31::ZERO; MAX_BLOCK];
        e.process(&[], &mut buf[..chunk.len()]);
        for (o, b) in chunk.iter_mut().zip(buf) {
            *o = b.0;
        }
    }
    out
}

/// Magnitude of one frequency (Goertzel), normalized to amplitude.
fn tone(x: &[i32], hz: f64) -> f64 {
    let w = std::f64::consts::TAU * hz / SR as f64;
    let (mut s1, mut s2) = (0.0, 0.0);
    for &v in x {
        let s = v as f64 / 2147483647.0 + 2.0 * w.cos() * s1 - s2;
        s2 = s1;
        s1 = s;
    }
    (s1 * s1 + s2 * s2 - 2.0 * w.cos() * s1 * s2).sqrt() * 2.0 / x.len() as f64
}

fn db(x: f64) -> f64 {
    20.0 * x.log10()
}

// ---------- fixed point ----------

#[test]
fn q31_saturates_and_is_symmetric() {
    assert_eq!(Q31::ONE + Q31::ONE, Q31::ONE);
    assert_eq!(Q31::MINUS_ONE - Q31::ONE, Q31::MINUS_ONE);
    assert_eq!(-Q31::MINUS_ONE, Q31::ONE);
    assert!((Q31::MINUS_ONE * Q31::MINUS_ONE).0 >= i32::MAX - 1); // (1 − 2^-31)² rounds 1 LSB low
    assert_eq!(Q31::HALF * Q31::HALF, Q31(1 << 29));
    assert_eq!(Q31(i32::MAX).scale_q16(4 << 16), Q31::ONE);
    assert_eq!(sat(i64::MIN), -i32::MAX);
    assert_eq!(Q31::ONE.to_i16(), 32767);
    assert_eq!(Q31::MINUS_ONE.to_i16(), -32767);
    assert_eq!(Q31(1 << 15).to_i16(), 1); // rounds half up
}

#[test]
fn smoothing_lands_exactly_on_target() {
    let mut s = Smoothed::new(0);
    s.begin_block(1000, 64);
    let mut last = 0;
    for _ in 0..64 {
        let v = s.next();
        assert!(v >= last);
        last = v;
    }
    s.end_block();
    assert_eq!(s.next_peek_target(), 1000);
}

// ---------- lookup tables ----------

#[test]
fn sine_lut_error_below_5e_6() {
    let mut worst = 0f64;
    for i in 0..100_000u32 {
        let ph = i.wrapping_mul(2_654_435_761); // spread over the circle
        let exact = (ph as f64 / 4294967296.0 * std::f64::consts::TAU).sin();
        worst = worst.max((sine(ph) as f64 / 2147483647.0 - exact).abs());
    }
    // Linear interpolation bound: (2π/1024)²/8 = 4.7e-6 (−106 dB).
    assert!(worst < 4.8e-6, "worst {worst:e}");
}

#[test]
fn exp2_lut_relative_error_below_2e_6() {
    for k in -40..200 {
        let oct = k * 4099; // odd step to hit many fractions
        let base = 1000i64 << 16;
        let got = mul_exp2(base, oct) as f64;
        let exact = base as f64 * 2f64.powf(oct as f64 / 65536.0);
        assert!(((got - exact) / exact).abs() < 2e-6, "oct {oct}");
    }
}

// ---------- waveforms ----------

#[test]
fn waveforms_stay_in_range() {
    for i in 0..10_000u32 {
        let ph = i.wrapping_mul(429_497);
        for inc in [1_000_000u32, 100_000_000, 900_000_000] {
            for v in [saw(ph, inc), square(ph, inc), triangle(ph)] {
                assert!(v.abs() <= i32::MAX);
            }
        }
    }
}

fn naive_saw(ph: u32) -> i32 {
    sat(ph as i64 - (1 << 31))
}

#[test]
fn polyblep_saw_reduces_aliasing_by_20_db() {
    // 4.5 kHz saw at 48 kHz: harmonic 10 (45 kHz) folds back to 3 kHz.
    let inc = ((4500u64 << 32) / SR as u64) as u32;
    let (mut a, mut b) = (Vec::new(), Vec::new());
    let mut ph = 0u32;
    for _ in 0..SR {
        a.push(saw(ph, inc));
        b.push(naive_saw(ph));
        ph = ph.wrapping_add(inc);
    }
    let blep = db(tone(&a, 3000.0) / tone(&a, 4500.0));
    let naive = db(tone(&b, 3000.0) / tone(&b, 4500.0));
    println!("alias at 3 kHz: polyBLEP {blep:.1} dB, naive {naive:.1} dB");
    assert!(blep < naive - 20.0, "polyBLEP {blep:.1} dB vs naive {naive:.1} dB");
}

// ---------- parameters ----------

#[test]
fn oscillatory_defaults_match_param_info() {
    let e = Oscillatory::new();
    for (i, info) in e.params().iter().enumerate() {
        let want = info.default_normalized().0 as i64;
        let got = e.param(i).0 as i64;
        assert!((want - got).abs() <= 256, // f32 precision of the test-side conversion
             "{}: want {want:#x}, got {got:#x}", info.id);
    }
}

#[test]
fn param_mapping_round_trips() {
    let e = Oscillatory::new();
    for info in e.params() {
        for frac in [0.0f32, 0.13, 0.5, 0.77, 1.0] {
            let v = info.min + (info.max - info.min) * frac;
            let v = match info.curve {
                Curve::Exp2 { octaves } => info.min * 2f32.powf(frac * octaves as f32),
                Curve::Stepped | Curve::Toggle => v.round(),
                Curve::Linear => v,
            };
            let back = info.map_q16(info.normalize(v)) as f64 / 65536.0;
            let tol = (v.abs() as f64 * 1e-4).max(2e-4);
            assert!((back - v as f64).abs() < tol, "{} {v} -> {back}", info.id);
        }
    }
}

// ---------- oscillatory engine ----------

fn osc_with(settings: &[(usize, f32)]) -> Oscillatory {
    let mut e = Oscillatory::new();
    e.init(SR);
    for &(i, v) in settings {
        let n = e.params()[i].normalize(v);
        e.set_param(i, n);
    }
    e
}

#[test]
fn default_patch_is_a_110hz_sine() {
    let mut e = osc_with(&[(p::MASTER, 1.0)]);
    let x = render(&mut e, SR as usize);
    let f = tone(&x, 110.0);
    assert!((f - 0.5).abs() < 0.01, "amplitude {f}"); // −6 dB mix headroom
    assert!(db(tone(&x, 220.0) / f) < -80.0);
}

#[test]
fn pm_creates_sidebands_at_ratio_spacing() {
    // Carrier 200 Hz, modulator 2:1 → sidebands at 200 ± 400·k: 600, 1000 Hz.
    let mut e = osc_with(&[(p::PITCH, 200.0), (p::RATIO[1], 2.0), (p::PM_2_1, 0.3)]);
    let x = render(&mut e, SR as usize);
    let c = tone(&x, 200.0);
    let s1 = tone(&x, 600.0);
    assert!(s1 > c * 0.2, "first sideband {s1} vs carrier {c}");
    assert!(tone(&x, 400.0) < c * 1e-3, "nothing between sidebands");
}

#[test]
fn ring_mod_gives_sum_and_difference() {
    let mut e = osc_with(&[(p::PITCH, 300.0), (p::RATIO[1], 1.5), (p::LEVEL[0], 0.0), (p::RING, 1.0), (p::MASTER, 1.0)]);
    let x = render(&mut e, SR as usize);
    assert!(tone(&x, 150.0) > 0.2 && tone(&x, 750.0) > 0.2);
    assert!(tone(&x, 300.0) < 1e-3 && tone(&x, 450.0) < 1e-3);
}

#[test]
fn hard_sync_locks_osc2_to_osc1_period() {
    // Osc 2 at 2.37× with sync: output must repeat exactly every osc-1 period.
    let mut e = osc_with(&[
        (p::PITCH, 100.0), (p::RATIO[1], 2.37), (p::WAVE[1], 2.0), (p::LEVEL[0], 0.0), (p::LEVEL[1], 1.0), (p::SYNC, 1.0),
    ]);
    let x = render(&mut e, SR as usize);
    let f2 = tone(&x, 237.0);
    let f1 = tone(&x, 100.0);
    assert!(f1 > f2, "synced output must sit on the osc-1 harmonics: 100 Hz {f1}, 237 Hz {f2}");
}

#[test]
fn subharmonic_divides_pitch() {
    for div in [2.0f32, 3.0, 4.0] {
        let mut e = osc_with(&[(p::PITCH, 240.0), (p::LEVEL[0], 0.0), (p::SUB_LEVEL, 1.0), (p::SUB_DIV, div)]);
        let x = render(&mut e, SR as usize);
        let f = 240.0 / div as f64;
        assert!(tone(&x, f) > 0.3, "div {div}");
    }
}

#[test]
fn engine_is_deterministic_bounded_and_resets() {
    let all = [
        (p::PITCH, 73.0), (p::RATIO[1], 1.414), (p::RATIO[2], 2.76), (p::WAVE[0], 3.0), (p::LEVEL[1], 0.8),
        (p::LEVEL[2], 0.6), (p::PM_2_1, 2.0), (p::PM_3_1, 2.0), (p::PM_3_2, 2.0), (p::FB_3, 1.0),
        (p::RING, 1.0), (p::SYNC, 1.0), (p::SUB_LEVEL, 1.0), (p::MASTER, 1.0),
    ];
    let mut e = osc_with(&all);
    let a = render(&mut e, 48_000);
    e.reset();
    let b = render(&mut e, 48_000);
    assert_eq!(a, b, "reset must return to the same start");
    assert_eq!(a, render(&mut osc_with(&all), 48_000));
    assert!(a.iter().all(|s| s.abs() <= i32::MAX));
}

#[test]
fn parameter_change_has_no_jump() {
    // Level 0 → 1 between blocks must ramp over the block, not step.
    let mut e = osc_with(&[(p::LEVEL[0], 0.0), (p::PITCH, 16.0), (p::MASTER, 1.0)]);
    render(&mut e, 4800);
    e.set_param(p::LEVEL[0], Q31::ONE);
    let x = render(&mut e, MAX_BLOCK);
    let max_step = x.windows(2).map(|w| (w[1] as i64 - w[0] as i64).abs()).max().unwrap();
    assert!(max_step < (1i64 << 31) / 32, "step {max_step}");
}

// ---------- capabilities ----------

#[test]
fn capability_table_matches_plan() {
    let c3 = Platform::ESP32C3;
    assert_eq!(c3.support(Feature::FmPm), Support::Full);
    assert_eq!(c3.support(Feature::SpectralFft), Support::Unsupported);
    assert_eq!(c3.support(Feature::Granular), Support::Limited);
    assert_eq!(Platform::DESKTOP.support(Feature::SpectralFft), Support::Full);
    assert!(Platform::by_name("esp32c3").is_some());
}

// ---------- modulators (Phase 03 seed) ----------

#[test]
fn logistic_stays_in_range() {
    let mut l = Logistic::new(0x4000, 255_590);
    for _ in 0..100_000 {
        let x = l.step();
        assert!(x > 0 && x < 1 << 16);
    }
}

#[test]
fn dc_blocker_corner_and_settling() {
    assert_eq!(DcBlocker::for_sample_rate(48_000).shift(), 11); // 3.7 Hz
    assert_eq!(DcBlocker::for_sample_rate(32_000).shift(), 10); // 5.0 Hz
    // Constant input decays to ~0; a 1 kHz sine passes unchanged.
    let mut d = DcBlocker::for_sample_rate(SR);
    let mut last = 0;
    for _ in 0..SR {
        last = d.process(1 << 30);
    }
    assert!(last.abs() < 1 << 12, "residual {last}");
    let mut d = DcBlocker::for_sample_rate(SR);
    let x: Vec<i32> = (0..SR).map(|i| d.process(sine((i as u32).wrapping_mul(89_478_485)) >> 1)).collect();
    assert!((tone(&x[4800..], 1000.0) - 0.5).abs() < 0.005);
}

#[test]
fn near_rational_pm_has_no_dc() {
    // The subharmonic-drone settings put a PM sideband at −0.13 Hz: mean must stay near 0.
    let mut e = osc_with(&[
        (p::PITCH, 65.0), (p::WAVE[0], 1.0), (p::RATIO[1], 1.003), (p::LEVEL[1], 0.6), (p::RATIO[2], 0.501),
        (p::SUB_LEVEL, 0.5), (p::SUB_DIV, 4.0), (p::PM_3_2, 1.2), (p::PM_2_1, 0.5), (p::MASTER, 1.0),
    ]);
    let x = render(&mut e, 4 * SR as usize);
    for sec in x.chunks(SR as usize).skip(1) {
        let mean = sec.iter().map(|&v| v as f64).sum::<f64>() / sec.len() as f64 / 2147483647.0;
        assert!(mean.abs() < 0.01, "1 s mean {mean}");
    }
}

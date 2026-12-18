// Build-time lookup tables (host float math only; the target never computes them).
use std::{env, fmt::Write, fs, path::Path};

fn main() {
    let mut s = String::new();

    // Sine, Q31, 1024 segments + guard point for interpolation.
    s += "pub(crate) static SINE_Q31: [i32; 1025] = [\n";
    for i in 0..=1024 {
        let v = (std::f64::consts::TAU * i as f64 / 1024.0).sin();
        write!(s, "{},", (v * i32::MAX as f64).round() as i32).unwrap();
    }
    s += "\n];\n";

    // 2^(i/256) for i = 0..=256, Q30 (1.0 = 2^30, 2.0 = 2^31 fits in u32).
    s += "pub(crate) static EXP2_Q30: [u32; 257] = [\n";
    for i in 0..=256 {
        let v = 2f64.powf(i as f64 / 256.0) * (1u64 << 30) as f64;
        write!(s, "{},", v.round() as u64).unwrap();
    }
    s += "\n];\n";

    fs::write(Path::new(&env::var("OUT_DIR").unwrap()).join("tables.rs"), s).unwrap();
    println!("cargo:rerun-if-changed=build.rs");
}

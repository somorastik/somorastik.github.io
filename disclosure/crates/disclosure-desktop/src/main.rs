//! Disclosure command-line prototype: render presets to WAV, list parameters, benchmark.
//!
//!   disclosure render <preset.json> [-o out.wav] [--platform desktop|esp32c3] [--seconds N]
//!   disclosure render-all <dir> [--out <dir>] [--platform ...]
//!   disclosure params [engine]
//!   disclosure bench

mod preset;

use disclosure_core::{engines::Oscillatory, Engine, Platform, Support, MAX_BLOCK, Q31};
use preset::Preset;
use std::path::{Path, PathBuf};
use std::time::Instant;

type Res<T> = Result<T, String>;

fn make_engine(name: &str) -> Res<Box<dyn Engine>> {
    match name {
        "oscillatory" => Ok(Box::new(Oscillatory::new())),
        other => Err(format!("unknown engine '{other}' (available: oscillatory)")),
    }
}

/// Render a preset to 16-bit stereo WAV. Returns peak and RMS in dBFS.
fn render(preset: &Preset, out: &Path, platform: Platform, seconds: Option<f32>) -> Res<(f64, f64)> {
    let mut engine = make_engine(&preset.engine)?;
    let sr = preset.sample_rate.min(platform.limits.max_sample_rate);
    if sr != preset.sample_rate {
        eprintln!("  {}: sample rate {} → {} Hz", platform.name, preset.sample_rate, sr);
    }
    let support = platform.support(engine.feature());
    if support == Support::Unsupported {
        eprintln!("  {}: {:?} not supported, engine bypassed (silence)", platform.name, engine.feature());
    }
    engine.init(sr);

    // Resolve parameters: preset values (real units) → normalized; unknown ids are errors.
    let infos = engine.params();
    let mut base = vec![Q31::ZERO; infos.len()];
    for (i, b) in base.iter_mut().enumerate() {
        *b = engine.param(i);
    }
    for (id, v) in &preset.params {
        let i = engine.param_index(id).ok_or_else(|| format!("unknown parameter '{id}'"))?;
        base[i] = infos[i].normalize(*v);
    }
    let mut ramps = Vec::new();
    for (id, [a, b]) in &preset.ramps {
        let i = engine.param_index(id).ok_or_else(|| format!("unknown ramp parameter '{id}'"))?;
        ramps.push((i, infos[i].normalize(*a).0 as i64, infos[i].normalize(*b).0 as i64));
    }
    for (i, v) in base.iter().enumerate() {
        engine.set_param(i, *v);
    }

    let secs = seconds.unwrap_or(preset.seconds);
    let total = (secs * sr as f32) as usize;
    let fade = (sr as usize / 100).max(1); // 10 ms fades
    let spec = hound::WavSpec { channels: 2, sample_rate: sr, bits_per_sample: 16, sample_format: hound::SampleFormat::Int };
    if let Some(dir) = out.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let mut w = hound::WavWriter::create(out, spec).map_err(|e| e.to_string())?;
    let (mut peak, mut sum2) = (0f64, 0f64);
    let mut pos = 0usize;
    let mut buf = [Q31::ZERO; MAX_BLOCK];
    while pos < total {
        let n = MAX_BLOCK.min(total - pos);
        // Ramps: linear in normalized space, so Exp2 parameters sweep exponentially.
        for &(i, a, b) in &ramps {
            let v = a + (b - a) * pos as i64 / total.max(1) as i64;
            engine.set_param(i, Q31(v as i32));
        }
        if support == Support::Unsupported {
            buf[..n].fill(Q31::ZERO);
        } else {
            engine.process(&[], &mut buf[..n]);
        }
        for (k, s) in buf[..n].iter().enumerate() {
            let t = pos + k;
            let g = (t.min(total - 1 - t) as f64 / fade as f64).min(1.0);
            let v = (s.to_i16() as f64 * g).round() as i16;
            let f = v as f64 / 32767.0;
            peak = peak.max(f.abs());
            sum2 += f * f;
            w.write_sample(v).map_err(|e| e.to_string())?;
            w.write_sample(v).map_err(|e| e.to_string())?;
        }
        pos += n;
    }
    w.finalize().map_err(|e| e.to_string())?;
    let db = |x: f64| 20.0 * x.max(1e-9).log10();
    Ok((db(peak), db((sum2 / total.max(1) as f64).sqrt())))
}

fn arg_value(args: &[String], flag: &str) -> Option<String> {
    args.iter().position(|a| a == flag).and_then(|i| args.get(i + 1).cloned())
}

fn platform_arg(args: &[String]) -> Res<Platform> {
    let name = arg_value(args, "--platform").unwrap_or_else(|| "desktop".into());
    Platform::by_name(&name).ok_or_else(|| format!("unknown platform '{name}' (desktop, esp32c3)"))
}

fn cmd_render(args: &[String]) -> Res<()> {
    let path = args.first().filter(|a| !a.starts_with("--")).ok_or("usage: render <preset.json> [-o out.wav]")?;
    let preset = Preset::load(Path::new(path))?;
    let platform = platform_arg(args)?;
    let out = arg_value(args, "-o").map(PathBuf::from).unwrap_or_else(|| PathBuf::from(format!("out/{}.wav", preset.file_stem(platform))));
    let secs = arg_value(args, "--seconds").map(|s| s.parse::<f32>().map_err(|e| e.to_string())).transpose()?;
    let (peak, rms) = render(&preset, &out, platform, secs)?;
    println!("{}  peak {peak:.1} dBFS  rms {rms:.1} dBFS\n  {}", out.display(), preset.description);
    Ok(())
}

fn cmd_render_all(args: &[String]) -> Res<()> {
    let dir = args.first().filter(|a| !a.starts_with("--")).ok_or("usage: render-all <dir> [--out dir]")?;
    let out_dir = PathBuf::from(arg_value(args, "--out").unwrap_or_else(|| "out".into()));
    let platform = platform_arg(args)?;
    let mut files: Vec<_> = std::fs::read_dir(dir).map_err(|e| e.to_string())?
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.extension().is_some_and(|x| x == "json") && p.file_name().is_some_and(|n| n != "index.json"))
        .collect();
    files.sort();
    for f in files {
        let preset = Preset::load(&f)?;
        let out = out_dir.join(format!("{}.wav", preset.file_stem(platform)));
        let (peak, rms) = render(&preset, &out, platform, None)?;
        println!("{:<44} [{:<15}] peak {peak:6.1} dBFS  rms {rms:6.1} dBFS", out.display(), preset.category);
    }
    Ok(())
}

fn cmd_params(args: &[String]) -> Res<()> {
    let e = make_engine(args.first().map(String::as_str).unwrap_or("oscillatory"))?;
    println!("{:<4}{:<12}{:<36}{:>9}{:>9}{:>9}  {:<8}{}", "#", "id", "name", "min", "max", "default", "unit", "curve");
    for (i, p) in e.params().iter().enumerate() {
        println!("{:<4}{:<12}{:<36}{:>9}{:>9}{:>9}  {:<8}{:?}", i, p.id, p.name, p.min, p.max, p.default, p.unit, p.curve);
    }
    Ok(())
}

fn cmd_bench() -> Res<()> {
    use disclosure_core::engines::oscillatory::p;
    let mut e = Oscillatory::new();
    let sr = 48_000;
    e.init(sr);
    // Worst case: every feature on, band-limited waves.
    let set = |e: &mut Oscillatory, i: usize, v: f32| {
        let n = e.params()[i].normalize(v);
        e.set_param(i, n)
    };
    for (i, v) in [(p::WAVE[0], 2.0), (p::WAVE[1], 3.0), (p::LEVEL[1], 1.0), (p::LEVEL[2], 1.0), (p::PM_2_1, 1.0),
        (p::PM_3_1, 1.0), (p::PM_3_2, 1.0), (p::FB_3, 0.5), (p::RING, 1.0), (p::SYNC, 1.0), (p::SUB_LEVEL, 1.0)] {
        set(&mut e, i, v);
    }
    let blocks = 60 * sr as usize / MAX_BLOCK;
    let mut buf = [Q31::ZERO; MAX_BLOCK];
    let mut acc = 0i64;
    let t = Instant::now();
    for _ in 0..blocks {
        e.process(&[], &mut buf);
        acc += buf[0].0 as i64;
    }
    let dt = t.elapsed().as_secs_f64();
    let ns = dt * 1e9 / (blocks * MAX_BLOCK) as f64;
    println!("oscillatory, all features on: {ns:.1} ns/sample, {:.0}x real time at 48 kHz on this host (check {acc})", 60.0 / dt);
    println!("engine state: {} bytes (RAM per instance)", std::mem::size_of::<Oscillatory>());
    Ok(())
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let rest = args.get(1..).unwrap_or(&[]);
    let r = match args.first().map(String::as_str) {
        Some("render") => cmd_render(rest),
        Some("render-all") => cmd_render_all(rest),
        Some("params") => cmd_params(rest),
        Some("bench") => cmd_bench(),
        _ => Err("usage: disclosure render|render-all|params|bench (see src/main.rs)".into()),
    };
    if let Err(e) = r {
        eprintln!("error: {e}");
        std::process::exit(1);
    }
}

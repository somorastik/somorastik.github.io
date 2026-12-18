#!/usr/bin/env python3
"""Objective listening-test proxy for rendered WAVs (numpy only).

For each WAV: DC offset (whole file and worst 1 s window), clipped samples, clicks
(5 ms frames whose 2nd-difference energy is > 10x the 90th percentile of the surrounding
200 ms, so periodic waveform edges do not count),
level jumps (> 12 dB between adjacent 50 ms frames, fades excluded) and a spectrogram PNG.
Optional --harmonic NAME:F0 measures energy off the F0 harmonic grid (aliasing proxy for
sounds that are exactly periodic).

usage: analyze_wavs.py <dir> [--png <dir>] [--harmonic sync_zap:70]
"""
import struct, sys, wave, zlib
from pathlib import Path
import numpy as np


def load(p):
    with wave.open(str(p)) as w:
        sr, ch = w.getframerate(), w.getnchannels()
        x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float64) / 32768
    return sr, x.reshape(-1, ch)[:, 0]


def db(v):
    return 20 * np.log10(max(v, 1e-12))


def frames(x, n):
    m = len(x) // n
    return x[: m * n].reshape(m, n)


def write_png(path, img):  # img: HxW uint8 grayscale -> colour-mapped RGB PNG
    t = img.astype(np.float64) / 255
    rgb = np.stack([np.clip(1.5 * t, 0, 1), np.clip(1.5 * t - 0.5, 0, 1) ** 0.8, np.clip(3 * t - 2, 0, 1) * 0.8 + 0.15 * t], -1)
    rgb = (rgb * 255).astype(np.uint8)
    h, w, _ = rgb.shape
    raw = b"".join(b"\x00" + rgb[i].tobytes() for i in range(h))
    chunk = lambda tag, data: struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    Path(path).write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def spectrogram(x, sr, n=2048, hop=512):
    win = np.hanning(n)
    f = np.array([np.abs(np.fft.rfft(x[i : i + n] * win)) for i in range(0, len(x) - n, hop)]).T
    s = 20 * np.log10(f / (n / 4) + 1e-9)
    img = np.clip((s + 100) / 100 * 255, 0, 255)[::-1]  # 0 dB top of range, -100 dB floor, high freq on top
    return img


def harmonic_ratio(x, sr, f0, n=1 << 16):
    seg = x[len(x) // 2 - n // 2 : len(x) // 2 + n // 2]
    spec = np.abs(np.fft.rfft(seg * np.blackman(n))) ** 2
    freqs = np.fft.rfftfreq(n, 1 / sr)
    k = np.round(freqs / f0)
    on = np.abs(freqs - k * f0) < 6 * sr / n  # within ~6 bins of a harmonic
    return 10 * np.log10(spec[~on].sum() / spec[on].sum())


def analyze(p, png_dir, harm):
    sr, x = load(p)
    dc = x.mean()
    dc_win = max(abs(v.mean()) for v in frames(x, sr)) if len(x) >= sr else abs(dc)
    clipped = int(np.sum(np.abs(x) >= 32767 / 32768))
    # clicks
    d2 = np.diff(x, 2)
    e = (frames(d2, sr // 200) ** 2).mean(1)
    clicks = []
    for i in range(len(e)):
        nb = np.concatenate([e[max(0, i - 20) : i], e[i + 1 : i + 21]])
        if len(nb) and e[i] > 10 * np.percentile(nb, 90) + 1e-7:
            clicks.append(round(i * 0.005, 3))
    # level jumps
    r = np.sqrt((frames(x, sr // 20) ** 2).mean(1)) + 1e-9
    lv = 20 * np.log10(r)
    jumps = [round(i * 0.05, 2) for i in range(1, len(lv) - 1) if abs(lv[i] - lv[i - 1]) > 12 and min(lv[i], lv[i - 1]) > -60]
    out = {
        "file": p.name, "sr": sr, "sec": round(len(x) / sr, 2), "peak_dB": round(db(np.abs(x).max()), 1),
        "rms_dB": round(db(np.sqrt((x ** 2).mean())), 1), "dc": f"{dc:+.5f}", "dc_worst_1s": f"{dc_win:.5f}",
        "clipped": clipped, "clicks": clicks[:8] + (["..."] if len(clicks) > 8 else []), "jumps_s": jumps[:8],
    }
    stem = p.stem.split(".")[0]
    if stem in harm:
        out["off_harmonic_dB"] = round(harmonic_ratio(x, sr, harm[stem]), 1)
    if png_dir:
        write_png(Path(png_dir) / (p.stem + ".png"), spectrogram(x, sr).astype(np.uint8))
    return out


def main(a):
    d = Path(a[0])
    png = a[a.index("--png") + 1] if "--png" in a else None
    if png:
        Path(png).mkdir(parents=True, exist_ok=True)
    harm = {}
    for i, v in enumerate(a):
        if v == "--harmonic":
            n, f = a[i + 1].split(":")
            harm[n] = float(f)
    for p in sorted(d.glob("*.wav")):
        print(analyze(p, png, harm))


if __name__ == "__main__":
    main(sys.argv[1:])

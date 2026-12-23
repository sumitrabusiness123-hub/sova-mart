"""Audio enhancement with FFmpeg filters (+ optional RNNoise neural denoiser model).

Pipeline options (each can be toggled):
  denoise       – FFT spectral denoiser (afftdn) or RNNoise (arnndn) when a .rnnn model is installed
  voice_enhance – rumble high-pass, mud cut, presence boost, de-esser, gentle compression
  echo_reduce   – noise gate + low-mid cut to reduce room reverb tails (FFmpeg has no true de-reverb;
                  this is an approximation, documented as such)
  normalize     – EBU R128 two-pass loudness normalisation to a platform target (default −14 LUFS)
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from ..config import settings
from . import ffmpeg


def rnnoise_model() -> Path | None:
    for p in sorted(settings.dir("models").glob("*.rnnn")):
        return p
    return None


def build_chain(opts: dict) -> list[str]:
    chain: list[str] = []
    if opts.get("denoise", True):
        model = rnnoise_model()
        strength = float(opts.get("denoise_strength", 12))
        if opts.get("denoise_engine", "auto") in ("auto", "rnnoise") and model is not None:
            chain.append(f"arnndn=m='{ffmpeg.escape_filter_path(model)}':mix=0.9")
        else:
            chain.append(f"afftdn=nr={strength:.0f}:nf=-42:tn=1")
    if opts.get("voice_enhance", True):
        chain += ["highpass=f=80", "equalizer=f=250:t=q:w=1.2:g=-2.5", "equalizer=f=3500:t=q:w=1.0:g=3",
                  "deesser=i=0.3", "acompressor=threshold=0.09:ratio=3:attack=15:release=200:makeup=1.6"]
    elif opts.get("highpass", True):
        chain.append("highpass=f=70")
    if opts.get("echo_reduce", False):
        chain += ["agate=threshold=0.015:ratio=3:attack=5:release=120:range=0.25", "equalizer=f=500:t=q:w=1.5:g=-3"]
    return chain


def loudnorm_two_pass(src: Path, pre_chain: list[str], target_i: float = -14.0, tp: float = -1.5) -> str:
    """Measure, then return a precise linear loudnorm filter string."""
    chain = ",".join(pre_chain + [f"loudnorm=I={target_i}:TP={tp}:LRA=11:print_format=json"])
    err = ffmpeg.run_capture(["-i", src, "-vn", "-af", chain, "-f", "null", "-"], timeout=7200)
    m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", err, re.S)
    if not m:
        return f"loudnorm=I={target_i}:TP={tp}:LRA=11"
    d = json.loads(m.group(0))
    return (f"loudnorm=I={target_i}:TP={tp}:LRA=11:measured_I={d['input_i']}:measured_TP={d['input_tp']}:"
            f"measured_LRA={d['input_lra']}:measured_thresh={d['input_thresh']}:offset={d['target_offset']}:linear=true")


def enhance(src: Path, out: Path, duration: float, opts: dict, has_video: bool, on_progress=None, cancel_check=None) -> dict:
    chain = build_chain(opts)
    if opts.get("normalize", True):
        chain.append(loudnorm_two_pass(src, chain, float(opts.get("target_lufs", -14))))
    chain += ["aresample=48000"]
    af = ",".join(chain)
    if has_video:
        args = ["-i", src, "-map", "0:v:0", "-map", "0:a:0", "-c:v", "copy", "-af", af, "-c:a", "aac", "-b:a", "192k",
                "-movflags", "+faststart", out]
    else:
        args = ["-i", src, "-vn", "-af", af, "-c:a", "aac", "-b:a", "192k", out]
    ffmpeg.run(args, duration=duration, on_progress=on_progress, cancel_check=cancel_check)
    return {"filters": af}


def loudness_stats(src: Path) -> dict:
    err = ffmpeg.run_capture(["-i", src, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"], timeout=7200)
    out = {}
    for key, pat in (("integrated_lufs", r"I:\s+(-?[\d.]+) LUFS"), ("lra", r"LRA:\s+([\d.]+) LU"), ("true_peak_dbfs", r"Peak:\s+(-?[\d.]+) dBFS")):
        ms = re.findall(pat, err)
        if ms:
            out[key] = float(ms[-1])
    return out


def generate_music_bed(out: Path, duration: float, mood: str = "warm") -> Path:
    """Synthesise a soft, royalty-free ambient chord pad (no third-party samples) as a fallback music bed.
    Users can upload their own licensed tracks to the music library for better results."""
    chords = {
        "warm": [(261.63, 329.63, 392.00), (220.00, 261.63, 329.63), (174.61, 220.00, 261.63), (196.00, 246.94, 293.66)],
        "upbeat": [(293.66, 369.99, 440.00), (246.94, 293.66, 369.99), (196.00, 246.94, 293.66), (220.00, 277.18, 329.63)],
        "calm": [(220.00, 261.63, 329.63), (174.61, 220.00, 261.63), (130.81, 164.81, 196.00), (196.00, 246.94, 293.66)],
    }.get(mood, None) or [(261.63, 329.63, 392.00), (220.00, 261.63, 329.63)]
    bar = 4.0
    n = len(chords)
    terms = []
    for i, ch in enumerate(chords):
        gate = f"between(mod(t,{bar * n}),{bar * i},{bar * (i + 1)})"
        tone = "+".join(f"sin(2*PI*{f}*t)+0.35*sin(4*PI*{f}*t)" for f in ch)
        terms.append(f"{gate}*({tone})")
    swell = f"(0.6+0.4*sin(2*PI*t/{bar}))"
    expr = f"0.045*{swell}*({'+'.join(terms)})"
    beat = "0.06*exp(-12*mod(t,0.5))*sin(2*PI*60*t)" if mood == "upbeat" else "0"
    ffmpeg.run(["-f", "lavfi", "-i", f"aevalsrc='{expr}+{beat}':s=48000:d={duration:.2f}",
                "-af", "lowpass=f=3500,aecho=0.8:0.7:60|120:0.25|0.15,afade=t=in:d=1.5,"
                f"afade=t=out:st={max(0, duration - 2.5):.2f}:d=2.5,aformat=channel_layouts=stereo,loudnorm=I=-20",
                "-c:a", "aac", "-b:a", "160k", out], duration=duration)
    return out

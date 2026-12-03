"""Text-to-speech for voice-over and dubbing (Bengali, Hindi, English).

Engines (tried in the order the user picks, falling back automatically):
  piper  – offline neural TTS (github.com/OHF-Voice/piper1-gpl, GPL-3.0; run as a library, voices from
           huggingface.co/rhasspy/piper-voices, downloaded on first use). Works without internet.
  edge   – Microsoft Edge online voices via edge-tts (LGPL-3.0). Natural bn-IN / hi-IN / en-IN voices; needs internet.
  gtts   – Google Translate TTS via gTTS (MIT). Needs internet.
  flite  – FFmpeg's built-in flite (English only), last-resort offline fallback.
"""
from __future__ import annotations

import asyncio
import logging
import subprocess
import urllib.request
import wave
from pathlib import Path

from ..config import settings
from . import ffmpeg

log = logging.getLogger("vs.tts")

PIPER_BASE = "https://huggingface.co/rhasspy/piper-voices/resolve/main"

VOICES: dict[str, list[dict]] = {
    "bn": [
        {"engine": "piper", "id": "bn_BD-google-medium", "path": "bn/bn_BD/google/medium", "label": "Bangla (Piper, offline)"},
        {"engine": "edge", "id": "bn-IN-TanishaaNeural", "label": "Tanishaa – Bangla India, female (online)"},
        {"engine": "edge", "id": "bn-IN-BashkarNeural", "label": "Bashkar – Bangla India, male (online)"},
        {"engine": "gtts", "id": "bn", "label": "Google Bangla (online)"},
    ],
    "hi": [
        {"engine": "piper", "id": "hi_IN-priyamvada-medium", "path": "hi/hi_IN/priyamvada/medium", "label": "Priyamvada – Hindi, female (Piper, offline)"},
        {"engine": "piper", "id": "hi_IN-rohan-medium", "path": "hi/hi_IN/rohan/medium", "label": "Rohan – Hindi, male (Piper, offline)"},
        {"engine": "edge", "id": "hi-IN-SwaraNeural", "label": "Swara – Hindi, female (online)"},
        {"engine": "edge", "id": "hi-IN-MadhurNeural", "label": "Madhur – Hindi, male (online)"},
        {"engine": "gtts", "id": "hi", "label": "Google Hindi (online)"},
    ],
    "en": [
        {"engine": "piper", "id": "en_US-lessac-medium", "path": "en/en_US/lessac/medium", "label": "Lessac – US English (Piper, offline)"},
        {"engine": "piper", "id": "en_GB-alba-medium", "path": "en/en_GB/alba/medium", "label": "Alba – UK English (Piper, offline)"},
        {"engine": "edge", "id": "en-IN-NeerjaNeural", "label": "Neerja – Indian English, female (online)"},
        {"engine": "edge", "id": "en-IN-PrabhatNeural", "label": "Prabhat – Indian English, male (online)"},
        {"engine": "gtts", "id": "en", "label": "Google English (online)"},
        {"engine": "flite", "id": "slt", "label": "Flite (built-in, robotic)"},
    ],
}


class TTSError(RuntimeError):
    pass


def list_voices() -> dict:
    out = {}
    for lang, vs in VOICES.items():
        out[lang] = [{**v, "installed": (v["engine"] != "piper") or (settings.piper_voice_dir / f"{v['id']}.onnx").is_file()} for v in vs]
    return out


def _find_voice(voice_id: str | None, lang: str) -> dict:
    for v in VOICES.get(lang, []):
        if v["id"] == voice_id:
            return v
    return VOICES.get(lang, VOICES["en"])[0]


def ensure_piper_voice(v: dict) -> Path:
    d = settings.piper_voice_dir
    d.mkdir(parents=True, exist_ok=True)
    onnx, cfg = d / f"{v['id']}.onnx", d / f"{v['id']}.onnx.json"
    for target, suffix in ((onnx, ".onnx"), (cfg, ".onnx.json")):
        if target.is_file() and target.stat().st_size > 0:
            continue
        url = f"{PIPER_BASE}/{v['path']}/{v['id']}{suffix}"
        log.info("Downloading Piper voice %s", url)
        tmp = target.with_suffix(target.suffix + ".part")
        try:
            with urllib.request.urlopen(url, timeout=120) as r, open(tmp, "wb") as f:
                while chunk := r.read(1 << 20):
                    f.write(chunk)
            tmp.replace(target)
        except Exception as e:
            tmp.unlink(missing_ok=True)
            raise TTSError(f"Could not download Piper voice {v['id']}: {e}") from e
    return onnx


_piper_cache: dict[str, object] = {}


def _piper(text: str, v: dict, out_wav: Path, rate: float) -> None:
    from piper import PiperVoice, SynthesisConfig
    model = ensure_piper_voice(v)
    voice = _piper_cache.get(v["id"])
    if voice is None:
        voice = PiperVoice.load(str(model))
        _piper_cache[v["id"]] = voice
    cfg = SynthesisConfig(length_scale=1.0 / max(0.5, min(2.0, rate)))
    with wave.open(str(out_wav), "wb") as w:
        voice.synthesize_wav(text, w, syn_config=cfg)  # type: ignore[attr-defined]


def _edge(text: str, v: dict, out_mp3: Path, rate: float) -> None:
    import edge_tts
    pct = int(round((rate - 1.0) * 100))
    comm = edge_tts.Communicate(text, v["id"], rate=f"{pct:+d}%")
    asyncio.run(comm.save(str(out_mp3)))


def _gtts(text: str, v: dict, out_mp3: Path) -> None:
    from gtts import gTTS
    gTTS(text, lang=v["id"]).save(str(out_mp3))


def synthesize(text: str, lang: str, out: Path, voice_id: str | None = None, rate: float = 1.0,
               engine_order: list[str] | None = None) -> dict:
    """Synthesize `text` to `out` (.wav, 48 kHz stereo). Returns {'engine','voice'}. Falls back across engines."""
    text = text.strip()
    if not text:
        raise TTSError("Empty text")
    chosen = _find_voice(voice_id, lang)
    candidates = [chosen] + [v for v in VOICES.get(lang, []) if v is not chosen]
    if engine_order:
        candidates.sort(key=lambda v: engine_order.index(v["engine"]) if v["engine"] in engine_order else 99)
        if voice_id:
            candidates.sort(key=lambda v: 0 if v["id"] == voice_id else 1)
    errors = []
    tmp = out.with_name(out.stem + "_rawtts")
    for v in candidates:
        try:
            if v["engine"] == "piper":
                raw = tmp.with_suffix(".wav")
                _piper(text, v, raw, rate)
            elif v["engine"] == "edge":
                raw = tmp.with_suffix(".mp3")
                _edge(text, v, raw, rate)
            elif v["engine"] == "gtts":
                raw = tmp.with_suffix(".mp3")
                _gtts(text, v, raw)
            elif v["engine"] == "flite":
                raw = tmp.with_suffix(".wav")
                ffmpeg.run_capture(["-f", "lavfi", "-i", f"flite=text='{ffmpeg.escape_drawtext(text)}':voice={v['id']}", raw], timeout=120)
            else:
                continue
            post = "aresample=48000,aformat=channel_layouts=stereo"
            if v["engine"] == "gtts" and rate != 1.0:
                post = f"atempo={max(0.5, min(2.0, rate)):.3f}," + post
            ffmpeg.run_capture(["-i", raw, "-af", post, "-c:a", "pcm_s16le", out], timeout=300)
            raw.unlink(missing_ok=True)
            return {"engine": v["engine"], "voice": v["id"]}
        except Exception as e:  # try the next engine, but remember why this one failed
            errors.append(f"{v['engine']}:{v['id']}: {str(e)[:200]}")
            log.warning("TTS engine %s failed: %s", v["engine"], e)
    raise TTSError("All TTS engines failed — " + " | ".join(errors))


def audio_duration(path: Path) -> float:
    return ffmpeg.probe(path).duration


def fit_to_duration(src: Path, out: Path, target: float, max_speedup: float = 1.35) -> float:
    """Speed speech up (never more than max_speedup) so a dubbed line fits its subtitle slot."""
    d = audio_duration(src)
    if d <= target or target <= 0:
        subprocess.run([ffmpeg.FFMPEG, "-v", "error", "-y", "-i", str(src), "-c", "copy", str(out)], check=True)
        return d
    factor = min(max_speedup, d / target)
    ffmpeg.run_capture(["-i", src, "-af", f"atempo={factor:.4f}", "-c:a", "pcm_s16le", out], timeout=120)
    return d / factor

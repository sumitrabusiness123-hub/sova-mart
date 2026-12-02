"""Speech-to-text with faster-whisper (MIT, github.com/SYSTRAN/faster-whisper).

Audio is decoded by FFmpeg in 10-minute windows (16 kHz mono) so arbitrarily long
videos never need to be held in memory at once. Word-level timestamps are kept
so subtitles and the AI auto-editor can cut precisely.
"""
from __future__ import annotations

import functools
import logging
import os
import threading
from pathlib import Path
from typing import Callable

from ..config import settings
from .media import extract_audio_pcm16k

log = logging.getLogger("vs.stt")
os.environ.setdefault("HF_HUB_DISABLE_XET", "1")  # plain HTTPS downloads work behind more proxies

WINDOW_S = 600.0
MODELS = ["tiny", "base", "small", "medium", "large-v3-turbo", "large-v3"]
# Whisper's small models are weak on Bengali/Hindi; use a larger default for those languages.
LANG_MIN_MODEL = {"bn": "large-v3-turbo", "hi": "medium"}
_lock = threading.Lock()


@functools.lru_cache(maxsize=2)
def _model(name: str):
    from faster_whisper import WhisperModel
    device = settings.whisper_device
    if device == "auto":
        try:
            import ctranslate2
            device = "cuda" if ctranslate2.get_cuda_device_count() > 0 else "cpu"
        except Exception:
            device = "cpu"
    compute = "float16" if device == "cuda" else "int8"
    log.info("Loading Whisper model %s on %s (%s)", name, device, compute)
    return WhisperModel(name, device=device, compute_type=compute, download_root=str(settings.dir("models")))


def pick_model(requested: str | None, language: str | None) -> str:
    name = requested or settings.whisper_model
    if name not in MODELS:
        name = settings.whisper_model if settings.whisper_model in MODELS else "small"
    floor = LANG_MIN_MODEL.get(language or "")
    if floor and not requested and MODELS.index(name) < MODELS.index(floor):
        name = floor
    return name


def transcribe(src: Path, duration: float, language: str | None = None, model: str | None = None,
               task: str = "transcribe", on_progress: Callable[[float], None] | None = None,
               cancel_check: Callable[[], None] | None = None) -> dict:
    """Return {'language', 'model', 'segments': [{start,end,text,words:[{start,end,word,prob}]}]}."""
    name = pick_model(model, language)
    m = _model(name)
    segments: list[dict] = []
    detected = language
    start = 0.0
    total = max(duration, 0.1)
    while start < total:
        if cancel_check:
            cancel_check()
        win = min(WINDOW_S, total - start)
        audio = extract_audio_pcm16k(src, start, win + 0.5)
        if audio.size < 1600:
            break
        with _lock:  # CTranslate2 models are thread-safe, but serialising keeps memory predictable
            segs, info = m.transcribe(audio, language=detected, task=task, beam_size=5, word_timestamps=True,
                                      vad_filter=False, condition_on_previous_text=False,
                                      no_speech_threshold=0.6, log_prob_threshold=-1.0,
                                      repetition_penalty=1.08, no_repeat_ngram_size=4,
                                      compression_ratio_threshold=2.2)
            if not detected:
                detected = info.language
                if not model:
                    better = pick_model(None, detected)
                    if better != name:  # re-run the window with a model that handles this language well
                        name, m = better, _model(better)
                        continue
            for s in segs:
                if s.start >= win:
                    break
                text = s.text.strip()
                if not text:
                    continue
                segments.append({
                    "start": round(start + s.start, 3), "end": round(start + min(s.end, win + 0.5), 3), "text": text,
                    "no_speech_prob": round(s.no_speech_prob, 3), "avg_logprob": round(s.avg_logprob, 3),
                    "words": [{"start": round(start + w.start, 3), "end": round(start + w.end, 3), "word": w.word,
                               "prob": round(w.probability, 3)} for w in (s.words or [])],
                })
                if on_progress:
                    on_progress(min(1.0, (start + s.end) / total))
        start += win
    segments = [s for s in segments if not (s["no_speech_prob"] > 0.8 and s["avg_logprob"] < -1.0)]
    return {"language": detected or "", "model": name, "task": task, "segments": segments}

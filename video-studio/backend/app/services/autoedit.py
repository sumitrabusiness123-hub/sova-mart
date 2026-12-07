"""AI automatic editor — turns raw footage into an editing plan + timeline.

Steps (each grounded in measurable signals, never random):
 1. Silence detection (adaptive threshold) → speech ranges, padded so words are not clipped.
 2. Transcript (Whisper word timestamps) → drop filler-only ranges and earlier takes of repeated lines (retakes).
 3. Scene detection (PySceneDetect) → cuts that land on a scene change get a smooth transition; cuts inside one
    shot become jump cuts with an alternating punch-in zoom (keeps talking-head edits from "popping").
 4. Scoring (speech density, loudness, recognition confidence) → if a target length is set, the weakest ranges are
    dropped while the opening (hook) and ending are protected.
 5. Packaging: opening title/hook, colour grade, music bed (ducked under speech), subtitles re-timed to the cut,
    branded end card with call-to-action, loudness normalisation.
The plan lists every removed range with its reason so the user can review it in Manual mode. Originals are never touched.
"""
from __future__ import annotations

import difflib
import re
import uuid
from dataclasses import dataclass, field

import numpy as np

FILLERS = {
    "um", "umm", "uh", "uhh", "erm", "hmm", "mm", "ah", "eh", "like", "okay", "so",
    "আঁ", "এ্যা", "উম", "আ", "এ", "হুম", "মানে", "তো",
    "अं", "उम", "हम्म", "आ", "ए", "मतलब", "तो",
}


@dataclass
class Range:
    start: float
    end: float
    score: float = 0.0
    text: str = ""
    reasons: list[str] = field(default_factory=list)

    @property
    def dur(self) -> float:
        return self.end - self.start


def _norm(text: str) -> str:
    return re.sub(r"[^\wঀ-৿ऀ-ॿ ]", "", text.lower()).strip()


def pad_and_merge(ranges: list[tuple[float, float]], duration: float, pre: float = 0.12, post: float = 0.22,
                  merge_gap: float = 0.35, min_len: float = 0.4) -> list[tuple[float, float]]:
    padded = [(max(0.0, a - pre), min(duration, b + post)) for a, b in ranges]
    merged: list[list[float]] = []
    for a, b in sorted(padded):
        if merged and a - merged[-1][1] <= merge_gap:
            merged[-1][1] = max(merged[-1][1], b)
        else:
            merged.append([a, b])
    return [(a, b) for a, b in merged if b - a >= min_len]


def _words_in(words: list[dict], a: float, b: float) -> list[dict]:
    return [w for w in words if w["end"] > a and w["start"] < b]


def build_ranges(speech: list[tuple[float, float]], words: list[dict], energy: np.ndarray, hop: float,
                 remove_fillers: bool, remove_retakes: bool) -> tuple[list[Range], list[dict]]:
    kept: list[Range] = []
    removed: list[dict] = []
    for a, b in speech:
        ws = _words_in(words, a, b)
        text = "".join(w["word"] for w in ws).strip()
        if remove_fillers and ws:
            content = [w for w in ws if _norm(w["word"]) not in FILLERS and _norm(w["word"])]
            if not content:
                removed.append({"start": a, "end": b, "reason": "filler words only", "text": text})
                continue
        e = energy[int(a / hop):max(int(a / hop) + 1, int(b / hop))] if energy.size else np.array([0.0])
        density = len(ws) / max(b - a, 0.1)
        conf = float(np.mean([w.get("prob", 0.5) for w in ws])) if ws else 0.3
        score = 0.45 * min(density / 3.0, 1.0) + 0.35 * min(float(e.mean()) / 0.08 if e.size else 0, 1.0) + 0.2 * conf
        kept.append(Range(a, b, round(score, 4), text))
    if remove_retakes and len(kept) > 1:
        final: list[Range] = []
        for i, r in enumerate(kept):
            nxt = kept[i + 1] if i + 1 < len(kept) else None
            if nxt and r.text and nxt.text and len(_norm(r.text)) > 8:
                head = _norm(nxt.text)[: len(_norm(r.text)) + 5]
                ratio = difflib.SequenceMatcher(None, _norm(r.text), head).ratio()
                if ratio > 0.72:
                    removed.append({"start": r.start, "end": r.end, "reason": f"retake (repeated by next take, {ratio:.0%} similar)", "text": r.text})
                    continue
            final.append(r)
        kept = final
    return kept, removed


def fit_target(kept: list[Range], target: float | None, removed: list[dict]) -> list[Range]:
    if not target or sum(r.dur for r in kept) <= target or len(kept) <= 2:
        return kept
    protected = {0, len(kept) - 1}
    order = sorted((i for i in range(len(kept)) if i not in protected), key=lambda i: kept[i].score)
    drop: set[int] = set()
    total = sum(r.dur for r in kept)
    for i in order:
        if total <= target:
            break
        drop.add(i)
        total -= kept[i].dur
        removed.append({"start": kept[i].start, "end": kept[i].end, "reason": f"low-scoring segment trimmed for target length (score {kept[i].score})",
                        "text": kept[i].text})
    return [r for i, r in enumerate(kept) if i not in drop]


def scene_index(scenes: list[tuple[float, float]], t: float) -> int:
    for i, (a, b) in enumerate(scenes):
        if a <= t < b:
            return i
    return len(scenes) - 1


def plan_timeline(asset_id: int, duration: float, kept: list[Range], scenes: list[tuple[float, float]], opts: dict,
                  width: int, height: int, fps: float) -> dict:
    clips = []
    zoom_toggle = False
    color = {"preset": opts.get("color_preset", "cinematic"), "brightness": 0.0, "contrast": 1.0, "saturation": 1.0, "gamma": 1.0,
             "sharpen": True}
    for i, r in enumerate(kept):
        clip = {"id": uuid.uuid4().hex[:8], "asset_id": asset_id, "in": round(r.start, 3), "out": round(r.end, 3), "speed": 1.0,
                "volume": 1.0, "color": color, "label": r.text[:60]}
        if i < len(kept) - 1:
            nxt = kept[i + 1]
            same_scene = scene_index(scenes, r.end - 0.05) == scene_index(scenes, nxt.start + 0.05)
            if same_scene and opts.get("jump_cut_zoom", True):
                clip["transition"] = {"type": "none", "duration": 0}
            elif opts.get("transitions", True):
                clip["transition"] = {"type": opts.get("transition_type", "fade"), "duration": 0.35}
        if opts.get("jump_cut_zoom", True) and i > 0:
            prev_same = scene_index(scenes, kept[i - 1].end - 0.05) == scene_index(scenes, r.start + 0.05)
            if prev_same:
                zoom_toggle = not zoom_toggle
                if zoom_toggle:
                    clip["zoom"] = {"type": "punch", "amount": 1.12}
            else:
                zoom_toggle = False
        clips.append(clip)
    if clips:
        clips[0]["fade_in"] = 0.4
        if opts.get("intro_text"):
            clips[0]["text"] = [{"text": opts["intro_text"], "start": 0.2, "end": min(3.5, max(1.5, clips[0]["out"] - clips[0]["in"] - 0.2)),
                                 "position": "top", "size": int(height * 0.065), "box": True, "color": "white"}]
            clips[0]["zoom"] = {"type": "in", "amount": 1.08}
    return {
        "settings": {"width": width, "height": height, "fps": fps, "fit": opts.get("fit", "fit")},
        "clips": clips, "audio": [], "overlays": {"texts": [], "watermark": None},
        "subtitles": None, "audio_master": {"normalize": True, "denoise": bool(opts.get("denoise", True))},
    }


def summarize(duration: float, kept: list[Range], removed: list[dict], silences: list[tuple[float, float]]) -> dict:
    out_len = sum(r.dur for r in kept)
    return {
        "source_duration": round(duration, 2), "edited_duration": round(out_len, 2),
        "removed_seconds": round(duration - out_len, 2), "kept_segments": len(kept),
        "silences_detected": len(silences), "removed_segments": len(removed),
        "kept": [{"start": round(r.start, 2), "end": round(r.end, 2), "score": r.score, "text": r.text[:120]} for r in kept],
        "removed": [{**d, "start": round(d["start"], 2), "end": round(d["end"], 2), "text": d.get("text", "")[:120]} for d in removed],
    }


def silence_removed_list(speech: list[tuple[float, float]], duration: float) -> list[dict]:
    out, cur = [], 0.0
    for a, b in speech:
        if a - cur > 0.3:
            out.append({"start": cur, "end": a, "reason": "silence / pause"})
        cur = b
    if duration - cur > 0.3:
        out.append({"start": cur, "end": duration, "reason": "silence / pause"})
    return out

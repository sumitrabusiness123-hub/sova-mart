"""Subtitle building, import/export (SRT / VTT / ASS) and timing correction."""
from __future__ import annotations

import re
import unicodedata
from pathlib import Path

from .fonts import family_for_lang, script_of


def _ts(t: float, sep: str = ",") -> str:
    t = max(0.0, t)
    h, rem = divmod(int(round(t * 1000)), 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, ms = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d}{sep}{ms:03d}"


def _ass_ts(t: float) -> str:
    t = max(0.0, t)
    cs = int(round(t * 100))
    h, rem = divmod(cs, 360000)
    m, rem = divmod(rem, 6000)
    s, cs = divmod(rem, 100)
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def _is_mark(token: str) -> bool:
    """True when a token starts with a combining vowel sign / virama, i.e. it belongs to the previous word."""
    t = token.lstrip()
    return bool(t) and token[:1] != " " and unicodedata.category(t[0]) in ("Mn", "Mc")


def build_cues(segments: list[dict], max_chars: int = 42, max_dur: float = 5.0, min_dur: float = 0.8) -> list[dict]:
    """Split long Whisper segments into readable cues using word timestamps when available."""
    cues: list[dict] = []
    for seg in segments:
        words = seg.get("words") or []
        if not words or len(seg.get("text", "")) <= max_chars and seg["end"] - seg["start"] <= max_dur:
            cues.append({"start": seg["start"], "end": seg["end"], "text": seg.get("text", "").strip()})
            continue
        cur: list[dict] = []
        for w in words:
            cand = "".join(x["word"] for x in cur + [w]).strip()
            joins_previous = _is_mark(w["word"])  # Whisper can split ে / ি / ্ etc. from their letter
            if cur and not joins_previous and (len(cand) > max_chars or w["end"] - cur[0]["start"] > max_dur):
                cues.append({"start": cur[0]["start"], "end": cur[-1]["end"], "text": "".join(x["word"] for x in cur).strip()})
                cur = []
            cur.append(w)
        if cur:
            cues.append({"start": cur[0]["start"], "end": cur[-1]["end"], "text": "".join(x["word"] for x in cur).strip()})
    # enforce min duration and no overlaps
    out = []
    for i, c in enumerate(cues):
        if not c["text"]:
            continue
        end = max(c["end"], c["start"] + min_dur)
        if i + 1 < len(cues):
            end = min(end, cues[i + 1]["start"] - 0.02) if cues[i + 1]["start"] > c["start"] else end
        out.append({"start": round(c["start"], 3), "end": round(max(end, c["start"] + 0.2), 3), "text": c["text"]})
    return out


def shift_and_scale(cues: list[dict], offset: float = 0.0, scale: float = 1.0) -> list[dict]:
    """Subtitle timing correction: constant offset (sync) and linear drift (frame-rate mismatch)."""
    return [{**c, "start": round(max(0.0, c["start"] * scale + offset), 3), "end": round(max(0.0, c["end"] * scale + offset), 3)}
            for c in cues]


def retime_to_cuts(cues: list[dict], keep: list[tuple[float, float]]) -> list[dict]:
    """Map source-time cues onto an edited timeline made of `keep` source ranges (used after auto-cutting)."""
    out = []
    acc = 0.0
    for a, b in keep:
        for c in cues:
            s, e = max(c["start"], a), min(c["end"], b)
            if e - s > 0.15:
                out.append({"start": round(acc + s - a, 3), "end": round(acc + e - a, 3), "text": c["text"]})
        acc += b - a
    return out


def to_srt(cues: list[dict]) -> str:
    return "\n".join(f"{i}\n{_ts(c['start'])} --> {_ts(c['end'])}\n{c['text']}\n" for i, c in enumerate(cues, 1))


def to_vtt(cues: list[dict]) -> str:
    return "WEBVTT\n\n" + "\n".join(f"{_ts(c['start'], '.')} --> {_ts(c['end'], '.')}\n{c['text']}\n" for c in cues)


def _ass_color(hex_color: str) -> str:
    h = hex_color.lstrip("#")
    if len(h) != 6:
        h = "FFFFFF"
    r, g, b = h[0:2], h[2:4], h[4:6]
    return f"&H00{b}{g}{r}".upper()


def to_ass(cues: list[dict], width: int, height: int, style: dict | None = None, language: str = "") -> str:
    style = style or {}
    lang = language or script_of(" ".join(c["text"] for c in cues[:20]))
    font = style.get("font") or family_for_lang(lang)
    vertical = height > width
    size = int(style.get("size") or (height * (0.045 if vertical else 0.055)))
    primary = _ass_color(style.get("color", "#FFFFFF"))
    outline_c = _ass_color(style.get("outline_color", "#000000"))
    outline = float(style.get("outline", 3))
    box = bool(style.get("box", False))
    pos = style.get("position", "bottom")
    align = {"bottom": 2, "top": 8, "middle": 5}.get(pos, 2)
    margin_v = int(style.get("margin_v") or (height * (0.22 if vertical and pos == "bottom" else 0.07)))
    border_style = 3 if box else 1
    back = "&H80000000" if box else "&H64000000"
    header = (
        "[Script Info]\nScriptType: v4.00+\nWrapStyle: 0\nScaledBorderAndShadow: yes\n"
        f"PlayResX: {width}\nPlayResY: {height}\n\n"
        "[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, "
        "Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n"
        f"Style: Default,{font},{size},{primary},&H000000FF,{outline_c},{back},{1 if style.get('bold', True) else 0},0,0,0,100,100,0,0,"
        f"{border_style},{outline},1,{align},{int(width * 0.06)},{int(width * 0.06)},{margin_v},1\n\n"
        "[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
    )
    lines = []
    for c in cues:
        text = c["text"].replace("\n", "\\N").replace("{", "(").replace("}", ")")
        lines.append(f"Dialogue: 0,{_ass_ts(c['start'])},{_ass_ts(c['end'])},Default,,0,0,0,,{text}")
    return header + "\n".join(lines) + "\n"


_TS_RE = re.compile(r"(\d+):(\d{2}):(\d{2})[,.](\d{1,3})|(\d{2}):(\d{2})[,.](\d{1,3})")


def _parse_ts(s: str) -> float:
    m = _TS_RE.search(s)
    if not m:
        raise ValueError(f"Bad timestamp {s!r}")
    if m.group(1):
        h, mi, se, ms = m.group(1), m.group(2), m.group(3), m.group(4)
    else:
        h, mi, se, ms = "0", m.group(5), m.group(6), m.group(7)
    return int(h) * 3600 + int(mi) * 60 + int(se) + int(ms.ljust(3, "0")) / 1000


def parse_srt_vtt(text: str) -> list[dict]:
    text = text.replace("\r\n", "\n").lstrip("﻿")
    cues = []
    for block in re.split(r"\n\s*\n", text):
        lines = [ln for ln in block.strip().split("\n") if ln.strip()]
        idx = next((i for i, ln in enumerate(lines) if "-->" in ln), None)
        if idx is None:
            continue
        a, _, b = lines[idx].partition("-->")
        body = "\n".join(lines[idx + 1:]).strip()
        body = re.sub(r"<[^>]+>", "", body)
        if body:
            cues.append({"start": round(_parse_ts(a), 3), "end": round(_parse_ts(b.split()[0] if b.split() else b), 3), "text": body})
    return cues


def write(path: Path, content: str) -> Path:
    path.write_text(content, encoding="utf-8")
    return path

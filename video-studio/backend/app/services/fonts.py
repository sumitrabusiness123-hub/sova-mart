"""Font selection for Bengali / Hindi (Devanagari) / Latin text in titles, thumbnails and subtitles."""
from __future__ import annotations

import functools
import os
import subprocess
from pathlib import Path

from ..config import settings

_WIN = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"

CANDIDATES: dict[str, list[str]] = {
    "bn": ["NotoSansBengali-Bold.ttf", "NotoSansBengali-Regular.ttf", "NotoSansBengali[wdth,wght].ttf",
           str(_WIN / "NirmalaB.ttf"), str(_WIN / "Nirmala.ttf"), str(_WIN / "Vrinda.ttf"),
           "/usr/share/fonts/truetype/noto/NotoSansBengali-Bold.ttf", "/usr/share/fonts/truetype/noto/NotoSansBengali-Regular.ttf",
           "/usr/share/fonts/truetype/lohit-bengali/Lohit-Bengali.ttf", "/usr/share/fonts/truetype/freefont/FreeSans.ttf",
           "/usr/share/fonts/truetype/freefont/FreeSerif.ttf"],
    "hi": ["NotoSansDevanagari-Bold.ttf", "NotoSansDevanagari-Regular.ttf", "NotoSansDevanagari[wdth,wght].ttf",
           str(_WIN / "NirmalaB.ttf"), str(_WIN / "Nirmala.ttf"), str(_WIN / "mangal.ttf"),
           "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Bold.ttf", "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf",
           "/usr/share/fonts/truetype/lohit-devanagari/Lohit-Devanagari.ttf", "/usr/share/fonts/truetype/freefont/FreeSans.ttf",
           "/usr/share/fonts/truetype/freefont/FreeSerif.ttf"],
    "latin": ["Inter-Bold.ttf", "NotoSans-Bold.ttf", str(_WIN / "segoeuib.ttf"), str(_WIN / "arialbd.ttf"),
              "/usr/share/fonts/opentype/inter/Inter-Bold.otf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
              "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf",
              "/System/Library/Fonts/Supplemental/Arial Bold.ttf"],
}


def script_of(text: str) -> str:
    for ch in text:
        o = ord(ch)
        if 0x0980 <= o <= 0x09FF:
            return "bn"
        if 0x0900 <= o <= 0x097F:
            return "hi"
    return "latin"


def _covers(path: Path, script: str) -> bool:
    """True if the font really contains glyphs for the script (a wrong font draws empty boxes)."""
    if script == "latin":
        return True
    try:
        from PIL import ImageFont
        sample = "\u0995" if script == "bn" else "\u0915"  # ক / क
        f = ImageFont.truetype(str(path), 40)
        missing = ImageFont.truetype(str(path), 40).getmask("\uFFFF").getbbox()
        bbox = f.getmask(sample).getbbox()
        return bool(bbox) and bbox != missing
    except Exception:
        return True


@functools.lru_cache(maxsize=16)
def _resolve(script: str) -> Path:
    for cand in CANDIDATES.get(script, []):
        p = Path(cand)
        if not p.is_absolute():
            p = settings.dir("fonts") / cand
        if p.is_file() and _covers(p, script):
            return p
    for p in sorted(settings.dir("fonts").glob("*.[ot]tf")):  # any user-supplied font with the right glyphs
        if script != "latin" and _covers(p, script):
            return p
    for cand in CANDIDATES["latin"] if script == "latin" else []:
        p = Path(cand)
        if not p.is_absolute():
            p = settings.dir("fonts") / cand
        if p.is_file():
            return p
    # last resort: ask fontconfig
    lang = {"bn": "bn", "hi": "hi"}.get(script, "en")
    try:
        out = subprocess.run(["fc-match", "-f", "%{file}", f":lang={lang}"], capture_output=True, text=True, timeout=10).stdout
        if out and Path(out).is_file():
            return Path(out)
    except Exception:
        pass
    raise RuntimeError(f"No font found for script '{script}'. Put a .ttf into {settings.dir('fonts')}")


def font_file_for(text: str, bold: bool = True) -> Path:  # noqa: ARG001 - bold variants handled by candidate order
    return _resolve(script_of(text))


def font_file_for_lang(lang: str) -> Path:
    return _resolve(lang if lang in ("bn", "hi") else "latin")


@functools.lru_cache(maxsize=16)
def family_for_lang(lang: str) -> str:
    """Font family name to use in ASS subtitle styles (libass loads it from fontsdir / system)."""
    path = font_file_for_lang(lang)
    try:
        out = subprocess.run(["fc-scan", "--format", "%{family[0]}", str(path)], capture_output=True, text=True, timeout=10).stdout
        if out.strip():
            return out.strip().split("\n")[0]
    except Exception:
        pass
    name = path.stem.lower()
    if "nirmala" in name:
        return "Nirmala UI"
    if "notosansbengali" in name:
        return "Noto Sans Bengali"
    if "notosansdevanagari" in name:
        return "Noto Sans Devanagari"
    return "Arial"

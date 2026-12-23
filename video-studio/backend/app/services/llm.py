"""Claude (Anthropic API) helpers for content writing, translation and edit planning.

Used only when ANTHROPIC_API_KEY (or another Anthropic credential) is configured.
Every caller has a non-LLM fallback so the app keeps working offline.
"""
from __future__ import annotations

import json
import logging
from typing import Any

from ..config import settings

log = logging.getLogger("vs.llm")


class LLMUnavailable(RuntimeError):
    pass


def available() -> bool:
    return bool(settings.anthropic_api_key)


def _client():
    if not available():
        raise LLMUnavailable("ANTHROPIC_API_KEY is not configured")
    import anthropic
    return anthropic.Anthropic(api_key=settings.anthropic_api_key, timeout=300, max_retries=2)


def generate_json(system: str, prompt: str, schema: dict[str, Any], max_tokens: int = 16000, effort: str = "medium") -> dict:
    """One structured-output call. Returns the parsed JSON object that matches `schema`."""
    import anthropic
    client = _client()
    kwargs: dict[str, Any] = dict(
        model=settings.anthropic_model, max_tokens=max_tokens, system=system,
        messages=[{"role": "user", "content": prompt}],
        output_config={"effort": effort, "format": {"type": "json_schema", "schema": schema}},
    )
    try:
        # Server-side refusal fallback (routes a declined request to a suitable model automatically).
        resp = client.beta.messages.create(betas=["server-side-fallback-2026-07-01"], fallbacks="default", **kwargs)
    except anthropic.BadRequestError as e:
        log.warning("Fallback-enabled request rejected (%s); retrying without fallbacks", e.message)
        resp = client.messages.create(**kwargs)
    except anthropic.AuthenticationError as e:
        raise LLMUnavailable("Anthropic API key was rejected") from e
    except anthropic.RateLimitError as e:
        raise RuntimeError("Anthropic API rate limit reached; try again shortly") from e
    except anthropic.APIConnectionError as e:
        raise LLMUnavailable("Cannot reach the Anthropic API (network)") from e
    if resp.stop_reason == "refusal":
        raise RuntimeError("The AI model declined this request")
    if resp.stop_reason == "max_tokens":
        raise RuntimeError("AI response was cut off (max_tokens); try a shorter input")
    text = next((b.text for b in resp.content if b.type == "text"), "")
    return json.loads(text)


LANG_NAMES = {"bn": "Bengali (Bangla, India — West Bengal)", "hi": "Hindi", "en": "English"}


def translate_lines(lines: list[str], target: str, source: str | None = None, context: str = "") -> list[str]:
    """Translate subtitle lines 1:1 (keeps count and order so timings stay aligned)."""
    if not lines:
        return []
    out: list[str] = []
    for i in range(0, len(lines), 120):
        batch = lines[i:i + 120]
        schema = {"type": "object", "properties": {"lines": {"type": "array", "items": {"type": "string"}}},
                  "required": ["lines"], "additionalProperties": False}
        system = ("You translate video subtitles. Return exactly one translated line per input line, in the same order. "
                  "Keep lines short and natural for on-screen reading. Use native script (Bengali script for Bengali, "
                  "Devanagari for Hindi). Keep brand and product names unchanged.")
        prompt = (f"Target language: {LANG_NAMES.get(target, target)}\n"
                  f"Source language: {LANG_NAMES.get(source or '', source or 'auto-detect')}\n"
                  + (f"Context: {context}\n" if context else "")
                  + f"Input lines (JSON array, {len(batch)} items):\n{json.dumps(batch, ensure_ascii=False)}")
        data = generate_json(system, prompt, schema, effort="low")
        got = [str(x) for x in data.get("lines", [])]
        if len(got) != len(batch):  # never silently misalign subtitles
            got = (got + batch)[:len(batch)]
        out.extend(got)
    return out


def correct_lines(lines: list[str], language: str, context: str = "") -> list[str]:
    """Fix speech-recognition spelling/grammar line by line without changing meaning or line count."""
    if not lines:
        return []
    out: list[str] = []
    schema = {"type": "object", "properties": {"lines": {"type": "array", "items": {"type": "string"}}},
              "required": ["lines"], "additionalProperties": False}
    for i in range(0, len(lines), 120):
        batch = lines[i:i + 120]
        system = ("You proofread automatic speech-recognition subtitles. Fix spelling, wrong words that sound alike, "
                  "and stuttered repetitions, using the standard spelling of the language in its native script. "
                  "Do not translate, summarise or add content. Return exactly one line per input line, same order.")
        prompt = (f"Language: {LANG_NAMES.get(language, language)}\n" + (f"Context: {context}\n" if context else "")
                  + f"Lines (JSON array, {len(batch)} items):\n{json.dumps(batch, ensure_ascii=False)}")
        data = generate_json(system, prompt, schema, effort="low")
        got = [str(x) for x in data.get("lines", [])]
        out.extend((got + batch)[:len(batch)] if len(got) != len(batch) else got)
    return out

import numpy as np

from app.services import autoedit, content, presets, subtitles
from app.services.render import atempo_chain
from app import security


def test_password_hash_roundtrip():
    h = security.hash_password("Secret123")
    assert security.verify_password("Secret123", h)
    assert not security.verify_password("secret123", h)
    assert h.startswith("pbkdf2_sha256$")


def test_token_encryption_roundtrip():
    enc = security.encrypt_secret("ya29.token")
    assert enc and enc != "ya29.token"
    assert security.decrypt_secret(enc) == "ya29.token"
    assert security.decrypt_secret("garbage") == ""


def test_dims_short_side():
    assert presets.dims("16:9", 1080) == (1920, 1080)
    assert presets.dims("9:16", 1080) == (1080, 1920)
    assert presets.dims("1:1", 720) == (720, 720)
    assert presets.dims("4:5", 1080) == (1080, 1350)
    assert presets.dims("16:9", 2160) == (3840, 2160)


def test_atempo_chain_limits():
    assert atempo_chain(4.0) == ["atempo=2.0", "atempo=2.00000"]
    assert atempo_chain(0.25) == ["atempo=0.5", "atempo=0.50000"]
    assert atempo_chain(1.5) == ["atempo=1.50000"]


def test_srt_roundtrip_and_bengali():
    cues = [{"start": 0.0, "end": 1.5, "text": "সোভা মার্টে স্বাগতম"}, {"start": 1.6, "end": 3.25, "text": "नमस्ते"}]
    srt = subtitles.to_srt(cues)
    assert "00:00:01,500" in srt
    back = subtitles.parse_srt_vtt(srt)
    assert back == cues
    vtt = subtitles.to_vtt(cues)
    assert vtt.startswith("WEBVTT") and subtitles.parse_srt_vtt(vtt) == cues


def test_build_cues_splits_long_segments_by_words():
    words = [{"start": i * 0.4, "end": i * 0.4 + 0.35, "word": f" word{i}"} for i in range(30)]
    seg = {"start": 0, "end": 12, "text": "".join(w["word"] for w in words), "words": words}
    cues = subtitles.build_cues([seg], max_chars=30, max_dur=4)
    assert len(cues) > 3
    assert all(len(c["text"]) <= 30 for c in cues)
    assert all(c["end"] > c["start"] for c in cues)


def test_retime_to_cuts():
    cues = [{"start": 1.0, "end": 2.0, "text": "a"}, {"start": 5.0, "end": 6.0, "text": "b"}]
    out = subtitles.retime_to_cuts(cues, [(0.5, 2.5), (4.5, 6.5)])
    assert out == [{"start": 0.5, "end": 1.5, "text": "a"}, {"start": 2.5, "end": 3.5, "text": "b"}]


def test_shift_and_scale():
    out = subtitles.shift_and_scale([{"start": 10, "end": 12, "text": "x"}], offset=-1, scale=1.001)
    assert out[0]["start"] == 9.01


def test_pad_and_merge():
    r = autoedit.pad_and_merge([(1.0, 2.0), (2.3, 3.0), (5.0, 5.2)], 10.0)
    assert r[0] == (0.88, 3.22)
    assert r[1][0] == 4.88


def test_build_ranges_removes_fillers_and_retakes():
    speech = [(0.0, 1.0), (1.5, 3.0), (3.5, 5.0), (5.5, 7.0)]
    words = [
        {"start": 0.1, "end": 0.5, "word": " um", "prob": 0.9},
        {"start": 1.6, "end": 2.9, "word": " welcome to sova mart today", "prob": 0.9},
        {"start": 3.6, "end": 4.9, "word": " welcome to sova mart today friends", "prob": 0.9},
        {"start": 5.6, "end": 6.9, "word": " look at this toy", "prob": 0.9},
    ]
    kept, removed = autoedit.build_ranges(speech, words, np.ones(100) * 0.05, 0.1, True, True)
    reasons = [r["reason"] for r in removed]
    assert any("filler" in r for r in reasons)
    assert any("retake" in r for r in reasons)
    assert [round(k.start, 1) for k in kept] == [3.5, 5.5]


def test_fit_target_protects_first_and_last():
    ks = [autoedit.Range(i * 10, i * 10 + 5, score=s) for i, s in enumerate([0.9, 0.1, 0.5, 0.2, 0.8])]
    removed = []
    out = autoedit.fit_target(ks, 16, removed)
    assert out[0].start == 0 and out[-1].start == 40
    assert sum(r.dur for r in out) <= 16
    assert len(removed) == 2


def test_template_content_languages():
    for lang, marker in (("bn", "স্বাগতম"), ("hi", "स्वागत"), ("en", "welcome")):
        c, gen = content.generate("Smart speaker toy", "", lang, {"name": "Sova Mart", "location": "Dhupguri, West Bengal"})
        assert gen == "template"
        assert set(content.FIELDS) <= set(c)
        assert marker.lower() in c["promo_script"].lower()
        assert all(t.startswith("#") for t in c["hashtags"])


def test_keywords_bengali():
    kws = content.keywords("খেলনা খেলনা বাচ্চাদের জন্য সুন্দর খেলনা speaker speaker")
    assert kws[0] == "খেলনা"


def test_cues_never_start_with_bengali_vowel_sign():
    # Whisper token split inside "দেখুন": "দ" + "েখুন" — the line must not break before the vowel sign
    words = [{"start": i * 0.3, "end": i * 0.3 + 0.25, "word": w} for i, w in enumerate(
        [" আজকে", " আমাদের", " দোকানে", " নতুন", " খেলনা", " এসেছে", " দ", "েখুন", " সবাই"])]
    cues = subtitles.build_cues([{"start": 0, "end": 3, "text": "", "words": words}], max_chars=40, max_dur=1.9)
    import unicodedata
    assert all(unicodedata.category(c["text"][0]) not in ("Mn", "Mc") for c in cues), cues
    assert any("দেখুন" in c["text"] for c in cues)

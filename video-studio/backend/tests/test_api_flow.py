"""Integration tests: real HTTP API + real FFmpeg processing on synthetic media."""
import os
import stat
import subprocess
from pathlib import Path

import pytest

from conftest import upload, wait_job

pytestmark = pytest.mark.filterwarnings("ignore::DeprecationWarning")


@pytest.fixture(scope="module")
def talk(client, admin, media_dir):
    a = upload(client, admin, media_dir / "talk.mp4")
    jobs = client.get("/api/jobs?type=ingest", headers=admin).json()
    j = next(j for j in jobs if j["params"]["asset_id"] == a["id"])
    assert wait_job(client, admin, j["id"])["status"] == "done"
    return client.get(f"/api/assets/{a['id']}", headers=admin).json()


def probe(client, headers, asset_id):
    return client.get(f"/api/assets/{asset_id}", headers=headers).json()


def run(client, headers, path, body, timeout=600):
    r = client.post(path, headers=headers, json=body)
    assert r.status_code == 200, r.text
    j = wait_job(client, headers, r.json()["id"], timeout)
    assert j["status"] == "done", j.get("error_detail") or j
    return j


# ------------------------------------------------------------------ auth & security
def test_auth_and_roles(client, admin):
    assert client.get("/api/projects").status_code == 401
    r = client.post("/api/auth/register", json={"email": "viewer@test.dev", "password": "Viewer12345"})
    assert r.status_code == 200 and r.json()["user"]["role"] == "editor"  # only the first user is admin
    uid = r.json()["user"]["id"]
    assert client.patch(f"/api/auth/users/{uid}", headers=admin, json={"role": "viewer"}).json()["role"] == "viewer"
    v = {"Authorization": f"Bearer {client.post('/api/auth/login', json={'email': 'viewer@test.dev', 'password': 'Viewer12345'}).json()['token']}"}
    assert client.get("/api/projects", headers=v).status_code == 200
    assert client.post("/api/projects", headers=v, json={"name": "x"}).status_code == 403
    assert client.get("/api/auth/users", headers=v).status_code == 403
    assert client.post("/api/auth/login", json={"email": "viewer@test.dev", "password": "wrong"}).status_code == 401
    assert client.post("/api/auth/register", json={"email": "weak@test.dev", "password": "12345678"}).status_code == 400


def test_upload_validation(client, admin, media_dir):
    assert client.post("/api/uploads", headers=admin, json={"filename": "evil.exe", "size": 10}).status_code == 415
    assert client.post("/api/uploads", headers=admin, json={"filename": "big.mp4", "size": 10**15}).status_code == 413
    fake = (media_dir / "fake.mp4").read_bytes()
    s = client.post("/api/uploads", headers=admin, json={"filename": "fake.mp4", "size": len(fake)}).json()
    r = client.put(f"/api/uploads/{s['id']}/chunks/0", headers=admin, content=fake)
    assert r.status_code == 415  # content signature check rejects non-media disguised as .mp4


def test_resumable_chunked_upload(client, admin, media_dir, tmp_path):
    big = tmp_path / "big.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=8", "-f", "lavfi", "-i", "sine=d=8",
                    "-c:v", "libx264", "-preset", "ultrafast", "-b:v", "4M", "-c:a", "aac", str(big)], check=True)
    data = big.read_bytes()
    fp = f"big:{len(data)}"
    s = client.post("/api/uploads", headers=admin, json={"filename": "big.mp4", "size": len(data), "fingerprint": fp}).json()
    cs, n = s["chunk_size"], s["total_chunks"]
    assert n >= 3
    # send odd chunks only, then "reconnect" — the server must report what it already has
    for i in range(1, n, 2):
        client.put(f"/api/uploads/{s['id']}/chunks/{i}", headers=admin, content=data[i * cs:(i + 1) * cs])
    again = client.post("/api/uploads", headers=admin, json={"filename": "big.mp4", "size": len(data), "fingerprint": fp}).json()
    assert again["id"] == s["id"] and again["received"] == list(range(1, n, 2))
    r = client.post(f"/api/uploads/{s['id']}/complete", headers=admin)
    assert r.status_code == 409 and r.json()["detail"]["missing"] == list(range(0, n, 2))
    for i in range(0, n, 2):
        client.put(f"/api/uploads/{s['id']}/chunks/{i}", headers=admin, content=data[i * cs:(i + 1) * cs])
    client.put(f"/api/uploads/{s['id']}/chunks/0", headers=admin, content=data[:cs])  # duplicate is harmless
    assert client.put(f"/api/uploads/{s['id']}/chunks/1", headers=admin, content=data[:10]).status_code == 400  # wrong size
    a = client.post(f"/api/uploads/{s['id']}/complete", headers=admin).json()["asset"]
    assert a["size"] == len(data) and abs(a["duration"] - 8) < 0.2


def test_ingest_and_streaming(client, admin, talk):
    assert talk["has_proxy"] and talk["has_thumb"] and len(talk["meta"]["waveform"]) > 10
    r = client.get(talk["urls"]["proxy"], headers={"Range": "bytes=0-99"})
    assert r.status_code == 206 and len(r.content) == 100
    other = client.get(talk["urls"]["proxy"].replace(f"/media/{talk['id']}/", "/media/999999/"))
    assert other.status_code == 403  # media token bound to one asset


def test_original_is_protected(client, admin, talk):
    from app.config import settings
    row = client.delete(f"/api/assets/{talk['id']}", headers=admin).json()
    assert row["hidden"] is True and "protected" in row["message"]
    client.patch(f"/api/assets/{talk['id']}", headers=admin, json={"hidden": False})
    from app.db import SessionLocal
    from app.models import Asset
    with SessionLocal() as db:
        path = settings.data_dir / db.get(Asset, talk["id"]).path
    assert path.exists() and not (path.stat().st_mode & stat.S_IWUSR)


# ------------------------------------------------------------------ editing operations
@pytest.mark.parametrize("op,clip,check", [
    ("trim", {"in": 1.0, "out": 3.5}, lambda a: abs(a["duration"] - 2.5) < 0.15),
    ("speed", {"speed": 2.0}, lambda a: abs(a["duration"] - 4.0) < 0.2),
    ("speed", {"in": 0, "out": 2, "speed": 0.5}, lambda a: abs(a["duration"] - 4.0) < 0.2),
    ("crop_rotate", {"rotate": 90, "crop": {"x": 0.25, "y": 0, "w": 0.5, "h": 1}}, lambda a: a["height"] > a["width"]),
    ("color", {"color": {"preset": "cinematic", "brightness": 0.05, "saturation": 1.3, "sharpen": True, "vignette": True}}, lambda a: a["duration"] > 7.5),
    ("zoom", {"zoom": {"type": "in", "amount": 1.3}, "fade_in": 0.5, "fade_out": 0.5}, lambda a: a["duration"] > 7.5),
    ("stabilize", {"stabilize": True, "in": 0, "out": 3}, lambda a: abs(a["duration"] - 3) < 0.15),
])
def test_quick_edits(client, admin, talk, op, clip, check):
    j = run(client, admin, "/api/tools/quick-edit", {"asset_id": talk["id"], "op": op, "clip": clip})
    out = probe(client, admin, j["result"]["asset_id"])
    assert out["role"] == "derived" and out["parent_id"] == talk["id"]
    assert check(out), out


def test_remove_ranges_and_watermark(client, admin, talk, media_dir):
    logo = upload(client, admin, media_dir / "logo.png", role="logo")
    j = run(client, admin, "/api/tools/quick-edit", {"asset_id": talk["id"], "op": "remove_ranges", "ranges": [[1, 2], [5, 6.5]],
                                                       "overlays": {"watermark": {"asset_id": logo["id"], "position": "top-right", "scale": 0.2, "opacity": 0.8},
                                                                    "texts": [{"text": "সোভা মার্ট", "start": 0, "end": 2, "position": "bottom", "box": True}]}})
    assert abs(probe(client, admin, j["result"]["asset_id"])["duration"] - 5.5) < 0.2


def test_split_merge_compress(client, admin, talk):
    parts = run(client, admin, "/api/tools/split", {"asset_id": talk["id"], "at": 3.0})["result"]["parts"]
    d = [probe(client, admin, p["asset_id"])["duration"] for p in parts]
    assert abs(d[0] - 3) < 0.15 and abs(d[1] - 5) < 0.15
    j = run(client, admin, "/api/tools/merge", {"asset_ids": [p["asset_id"] for p in parts], "transition": "fade", "transition_duration": 0.5,
                                                "resolution": "720p"})
    m = probe(client, admin, j["result"]["asset_id"])
    assert (m["width"], m["height"]) == (1280, 720) and abs(m["duration"] - 7.5) < 0.2
    c = run(client, admin, "/api/tools/compress", {"asset_id": talk["id"]})
    assert probe(client, admin, c["result"]["asset_id"])["duration"] > 7.5


def test_project_render_all_formats(client, admin, talk, media_dir):
    music = upload(client, admin, media_dir / "music.m4a", role="music")
    p = client.post("/api/projects", headers=admin, json={"name": "Render test"}).json()
    tl = p["timeline"]
    tl["clips"] = [
        {"id": "a", "asset_id": talk["id"], "in": 0, "out": 3, "transition": {"type": "wipeleft", "duration": 0.5},
         "text": [{"text": "নতুন কালেকশন", "start": 0.2, "end": 2.5, "position": "top", "box": True}]},
        {"id": "b", "asset_id": talk["id"], "in": 4, "out": 7, "speed": 1.5, "color": {"preset": "warm"}, "zoom": {"type": "punch", "amount": 1.2}},
    ]
    tl["audio"] = [{"asset_id": music["id"], "start": 0, "volume": 0.3, "duck": True, "loop": True, "fade_in": 0.5, "fade_out": 1}]
    tl["subtitles"] = {"cues": [{"start": 0.2, "end": 2.0, "text": "সোভা মার্টে স্বাগতম"}], "burn": True, "language": "bn", "style": {}}
    assert client.patch(f"/api/projects/{p['id']}", headers=admin, json={"timeline": tl}).status_code == 200
    expected = 3 + 2 - 0.5
    for container, res, fps, size in (("mp4", "720p", 30, (1280, 720)), ("webm", "720p", 24, (1280, 720)), ("mov", "1080p", 60, (1920, 1080)),
                                      ("mkv", "720p", 25, (1280, 720)), ("avi", "720p", 30, (1280, 720))):
        j = run(client, admin, f"/api/projects/{p['id']}/render", {"resolution": res, "fps": fps, "container": container, "quality": "draft"})
        a = probe(client, admin, j["result"]["asset_id"])
        assert a["filename"].endswith(container) and (a["width"], a["height"]) == size, a
        assert abs(a["duration"] - expected) < 0.3 and abs(a["fps"] - fps) < 0.6, a
        assert a["meta"].get("srt_path")
    jobs = client.get("/api/jobs?type=render&status=done", headers=admin).json()
    assert len(jobs) >= 5


def test_timeline_validation(client, admin, talk):
    p = client.post("/api/projects", headers=admin, json={"name": "Bad"}).json()
    bad = {**p["timeline"], "clips": [{"id": "x", "asset_id": talk["id"], "in": 5, "out": 2}]}
    assert client.patch(f"/api/projects/{p['id']}", headers=admin, json={"timeline": bad}).status_code == 400
    bad["clips"][0].update({"in": 0, "out": 2, "transition": {"type": "explode", "duration": 1}})
    assert client.patch(f"/api/projects/{p['id']}", headers=admin, json={"timeline": bad}).status_code == 400
    assert client.post(f"/api/projects/{p['id']}/render", headers=admin, json={}).status_code == 400  # empty timeline


def test_social_resize_vertical(client, admin, talk):
    j = run(client, admin, "/api/ai/social-resize", {"asset_id": talk["id"], "platforms": ["youtube_shorts", "instagram_feed"], "resolution": "720p"})
    sizes = sorted((probe(client, admin, o["asset_id"])["width"], probe(client, admin, o["asset_id"])["height"]) for o in j["result"]["outputs"])
    assert sizes == [(720, 720), (720, 1280)]


def test_scene_and_silence_analysis(client, admin, talk):
    res = run(client, admin, "/api/tools/analyze", {"asset_id": talk["id"]})["result"]
    assert len(res["scenes"]) >= 2 and any(abs(s[0] - 4.0) < 0.3 for s in res["scenes"])
    assert len(res["silences"]) >= 2


def test_thumbnail_ai_frame(client, admin, talk):
    j = run(client, admin, "/api/ai/thumbnail", {"asset_id": talk["id"], "title": "নতুন খেলনা", "subtitle": "Sova Mart", "size": "vertical"})
    a = probe(client, admin, j["result"]["asset_id"])
    assert (a["width"], a["height"]) == (1080, 1920) and j["result"]["candidates"]


def test_audio_enhance_normalizes(client, admin, talk):
    j = run(client, admin, "/api/ai/audio-enhance", {"asset_id": talk["id"], "options": {"denoise": True, "voice_enhance": True, "echo_reduce": True, "normalize": True}})
    after = j["result"]["after"].get("integrated_lufs")
    assert after is not None and abs(after - (-14)) < 2.5, j["result"]


def test_music_bed_and_offline_voiceover(client, admin, talk):
    mb = run(client, admin, "/api/ai/music-bed", {"duration": 12, "mood": "upbeat"})
    assert abs(probe(client, admin, mb["result"]["asset_id"])["duration"] - 12) < 0.5
    vo = run(client, admin, "/api/ai/voiceover", {"text": "Welcome to Sova Mart", "language": "en", "engines": ["flite"], "voice": "slt",
                                                  "mix_into_asset_id": talk["id"], "start": 1.0})
    assert vo["result"]["tts"]["engine"] == "flite" and vo["result"]["mixed"]["asset_id"]


def test_chroma_key_background(client, admin, media_dir):
    g = upload(client, admin, media_dir / "green.mp4")
    j = run(client, admin, "/api/ai/background", {"asset_id": g["id"], "method": "chroma", "background": {"type": "color", "value": "0x0000AA"}})
    out = probe(client, admin, j["result"]["asset_id"])
    from app.config import settings
    from app.db import SessionLocal
    from app.models import Asset
    with SessionLocal() as db:
        p = settings.data_dir / db.get(Asset, out["id"]).path
    px = subprocess.run(["ffmpeg", "-v", "error", "-ss", "1", "-i", str(p), "-frames:v", "1", "-vf", "crop=1:1:5:5,format=rgb24", "-f", "rawvideo", "-"],
                        capture_output=True).stdout
    assert px[2] > 120 and px[1] < 80, px  # corner pixel turned from green to the blue background


def test_autoedit_plan_and_render(client, admin, talk):
    j = run(client, admin, "/api/ai/autoedit", {"asset_id": talk["id"], "mode": "auto", "options": {
        "use_transcript": False, "language": "en", "topic": "Test toy", "resolution": "720p", "aspect": "9:16", "music_mood": "calm",
        "min_silence": 0.4}}, timeout=900)
    res = j["result"]
    assert res["summary"]["edited_duration"] < res["summary"]["source_duration"]
    proj = client.get(f"/api/projects/{res['project_id']}", headers=admin).json()
    plan = proj["edit_plan"]
    assert plan["summary"]["removed"] and plan["content_generator"] == "template"
    assert proj["timeline"]["clips"][-1]["label"] == "End card" and proj["timeline"]["audio"]
    out = probe(client, admin, res["export"]["asset_id"])
    assert (out["width"], out["height"]) == (720, 1280)
    src = client.get(f"/api/assets/{talk['id']}", headers=admin).json()
    assert src["size"] == talk["size"]  # original untouched


def test_job_cancel_and_retry(client, admin, talk):
    r = client.post("/api/tools/quick-edit", headers=admin, json={"asset_id": talk["id"], "op": "speed", "clip": {"speed": 0.5, "smooth_slowmo": True}}).json()
    client.post(f"/api/jobs/{r['id']}/cancel", headers=admin)
    j = wait_job(client, admin, r["id"])
    assert j["status"] == "cancelled"
    rr = client.post(f"/api/jobs/{r['id']}/retry", headers=admin)
    assert rr.status_code == 200
    client.post(f"/api/jobs/{rr.json()['id']}/cancel", headers=admin)
    wait_job(client, admin, rr.json()["id"])


def test_content_writer_and_subtitles_api(client, admin, talk):
    c = client.post("/api/ai/content", headers=admin, json={"topic": "Diwali gifts", "language": "bn"}).json()
    assert c["generator"] == "template" and c["data"]["youtube_titles"]
    c["data"]["youtube_titles"][0] = "Edited title"
    assert client.put(f"/api/content/{c['id']}", headers=admin, json={"data": c["data"]}).status_code == 200
    srt = "1\n00:00:00,500 --> 00:00:02,000\nসোভা মার্ট\n\n2\n00:00:02,500 --> 00:00:04,000\nনতুন খেলনা\n"
    t = client.post("/api/transcripts/import", headers=admin, json={"asset_id": talk["id"], "language": "bn", "content": srt}).json()
    assert t["segments"] == 2
    assert client.post(f"/api/transcripts/{t['id']}/timing", headers=admin, json={"offset": 0.5, "scale": 1}).status_code == 200
    out = client.get(f"/api/transcripts/{t['id']}/export?fmt=srt", headers=admin).text
    assert "00:00:01,000 --> 00:00:02,500" in out
    # translation without an API key is refused clearly instead of silently failing
    assert client.post("/api/ai/translate", headers=admin, json={"transcript_id": t["id"], "target": "en"}).status_code == 412
    p = client.post("/api/projects", headers=admin, json={"name": "Subs"}).json()
    tl = {**p["timeline"], "clips": [{"id": "a", "asset_id": talk["id"], "in": 1.0, "out": 5.0}]}
    client.patch(f"/api/projects/{p['id']}", headers=admin, json={"timeline": tl})
    r = client.post(f"/api/projects/{p['id']}/subtitles", headers=admin, json={"transcript_id": t["id"]}).json()
    assert r["cues"] == 2


def test_system_endpoints(client, admin):
    s = client.get("/api/system", headers=admin).json()
    assert "ffmpeg" in s["ffmpeg"].lower()
    repos = client.get("/api/repos", headers=admin).json()
    fw = next(r for r in repos if r["name"] == "faster-whisper")
    assert fw["license"] == "MIT" and fw["installed_version"]
    b = client.post("/api/admin/backups", headers=admin).json()
    assert b["size"] > 0
    assert client.post("/api/admin/cleanup", headers=admin).status_code == 200


def test_anamorphic_phone_video_is_not_stretched(client, admin, tmp_path):
    """iPhone-style file: 1920x1080 coded with SAR 81:256 = a 9:16 portrait video. Must stay portrait, not stretched."""
    src = tmp_path / "phone.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=1920x1080:r=30:d=3", "-f", "lavfi", "-i", "sine=d=3",
                    "-vf", "setsar=81/256", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", str(src)], check=True)
    a = upload(client, admin, src)
    assert a["height"] > a["width"] and abs(a["width"] / a["height"] - 9 / 16) < 0.01
    j = run(client, admin, "/api/tools/quick-edit", {"asset_id": a["id"], "op": "trim", "clip": {"in": 0, "out": 2}, "resolution": "720p"})
    out = probe(client, admin, j["result"]["asset_id"])
    assert (out["width"], out["height"]) == (720, 1280), out

"""Publishing integrations tested against mocked official API endpoints (no real accounts needed).

Each mock enforces the documented request shapes (resumable sessions, Content-Range, upload phases) so the
client code is exercised end to end. Real-account testing requires the user's own developer apps — see docs/API_SETUP.md.
"""
import json
from datetime import datetime, timedelta

import httpx
import pytest

from app.publishers import platforms as P
from conftest import upload, wait_job


@pytest.fixture()
def video(tmp_path):
    import subprocess
    p = tmp_path / "v.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=320x180:r=30:d=3", "-c:v", "libx264", "-preset", "ultrafast",
                    "-b:v", "8M", str(p)], check=True)
    return p


def test_youtube_resumable_upload(video, monkeypatch):
    monkeypatch.setattr(P.YouTube, "CHUNK", 256 * 1024)
    size = video.stat().st_size
    state = {"got": 0, "meta": None, "thumb": False}

    def handler(req: httpx.Request):
        if req.url.path == "/upload/youtube/v3/videos" and req.method == "POST":
            assert req.url.params["uploadType"] == "resumable"
            assert req.headers["X-Upload-Content-Length"] == str(size)
            state["meta"] = json.loads(req.content)
            return httpx.Response(200, headers={"Location": "https://upload.example/session/1"})
        if req.url.host == "upload.example":
            rng = req.headers["Content-Range"]
            start = int(rng.split()[1].split("-")[0])
            assert start == state["got"], "chunks must be contiguous"
            state["got"] += len(req.content)
            if state["got"] < size:
                return httpx.Response(308, headers={"Range": f"bytes=0-{state['got'] - 1}"})
            return httpx.Response(200, json={"id": "VID123"})
        if req.url.path == "/upload/youtube/v3/thumbnails/set":
            state["thumb"] = True
            return httpx.Response(200, json={})
        return httpx.Response(404)

    yt = P.YouTube(httpx.Client(transport=httpx.MockTransport(handler)))
    when = datetime.utcnow() + timedelta(days=1)
    vid, url = yt.upload("tok", P.UploadRequest(video, "নতুন খেলনা", "desc", ["#a"], "public", thumbnail=video, publish_at=when))
    assert vid == "VID123" and url.endswith("VID123") and state["got"] == size
    assert state["meta"]["status"]["privacyStatus"] == "private" and state["meta"]["status"]["publishAt"].endswith("Z")
    assert state["meta"]["snippet"]["title"] == "নতুন খেলনা" and state["thumb"]


def test_facebook_chunked_upload(video):
    size = video.stat().st_size
    state = {"phase": [], "received": 0}

    def handler(req: httpx.Request):
        body = req.content
        if b"upload_phase=start" in body:
            state["phase"].append("start")
            return httpx.Response(200, json={"upload_session_id": "S1", "video_id": "FBV1", "start_offset": "0", "end_offset": str(min(size, 300000))})
        if b'name="upload_phase"\r\n\r\ntransfer' in body:
            state["phase"].append("transfer")
            state["received"] += min(300000, size - state["received"])
            end = min(size, state["received"] + 300000)
            return httpx.Response(200, json={"start_offset": str(state["received"]), "end_offset": str(end if state["received"] < size else size)})
        if b"upload_phase=finish" in body:
            state["phase"].append("finish")
            assert b"published=false" in body and b"scheduled_publish_time" in body
            return httpx.Response(200, json={"success": True})
        return httpx.Response(400, json={"error": "unexpected"})

    m = P.Meta("facebook", httpx.Client(transport=httpx.MockTransport(handler)))
    vid, url = m.upload("pagetok", P.UploadRequest(video, "T", "D", ["#x"], "public", publish_at=datetime.utcnow() + timedelta(hours=2)), account_id="PAGE1")
    assert vid == "FBV1" and state["phase"][0] == "start" and state["phase"][-1] == "finish" and state["received"] == size


def test_instagram_reels_flow(video, monkeypatch):
    monkeypatch.setattr(P.time, "sleep", lambda s: None)
    calls = []

    def handler(req: httpx.Request):
        calls.append((req.method, req.url.host, req.url.path))
        if req.url.path.endswith("/IG1/media"):
            assert b"media_type=REELS" in req.content and b"upload_type=resumable" in req.content
            return httpx.Response(200, json={"id": "C1", "uri": "https://rupload.facebook.com/x"})
        if req.url.host == "rupload.facebook.com":
            assert req.headers["Authorization"] == "OAuth tok" and int(req.headers["file_size"]) == video.stat().st_size
            return httpx.Response(200, json={"success": True})
        if req.url.path.endswith("/C1"):
            n = sum(1 for c in calls if c[2].endswith("/C1"))
            return httpx.Response(200, json={"status_code": "FINISHED" if n > 1 else "IN_PROGRESS"})
        if req.url.path.endswith("/media_publish"):
            return httpx.Response(200, json={"id": "M1"})
        if req.url.path.endswith("/M1"):
            return httpx.Response(200, json={"permalink": "https://instagram.com/reel/M1"})
        return httpx.Response(404)

    m = P.Meta("instagram", httpx.Client(transport=httpx.MockTransport(handler)))
    mid, link = m.upload("tok", P.UploadRequest(video, "T", "caption", ["#reels"], "public"), account_id="IG1")
    assert mid == "M1" and link.endswith("M1")


def test_tiktok_enforces_allowed_privacy(video, monkeypatch):
    monkeypatch.setattr(P.time, "sleep", lambda s: None)
    seen = {}

    def handler(req: httpx.Request):
        if req.url.path.endswith("/creator_info/query/"):
            return httpx.Response(200, json={"data": {"privacy_level_options": ["SELF_ONLY"]}})
        if req.url.path.endswith("/video/init/"):
            body = json.loads(req.content)
            seen["privacy"] = body["post_info"]["privacy_level"]
            seen["size"] = body["source_info"]["video_size"]
            return httpx.Response(200, json={"data": {"publish_id": "P1", "upload_url": "https://open-upload.example/u"}})
        if req.url.host == "open-upload.example":
            assert req.headers["Content-Range"].endswith(f"/{seen['size']}")
            return httpx.Response(201)
        if req.url.path.endswith("/status/fetch/"):
            return httpx.Response(200, json={"data": {"status": "PUBLISH_COMPLETE", "publicaly_available_post_id": [777]}})
        return httpx.Response(404)

    t = P.TikTok(httpx.Client(transport=httpx.MockTransport(handler)))
    pid, _ = t.upload("tok", P.UploadRequest(video, "T", "", ["#toys"], "public"))
    assert pid == "777" and seen["privacy"] == "SELF_ONLY"  # unaudited apps may only post privately


def test_publish_requires_confirmation_and_records_failures(client, admin, media_dir, monkeypatch):
    from app.db import session_scope
    from app.models import SocialAccount
    from app.security import encrypt_secret
    with session_scope() as db:
        acc = SocialAccount(owner_id=1, platform="youtube", account_name="Test Channel", external_id="UC1", access_token_enc=encrypt_secret("tok"))
        db.add(acc)
        db.flush()
        aid = acc.id
    v = upload(client, admin, media_dir / "talk.mp4")
    post = client.post("/api/publish/posts", headers=admin, json={"account_id": aid, "asset_id": v["id"], "title": "Hello", "privacy": "private"}).json()
    assert post["status"] == "draft"
    assert client.post(f"/api/publish/posts/{post['id']}/publish", headers=admin, json={}).status_code == 400  # no confirm → refused

    attempts = {"n": 0}

    class FakeYT:
        def refresh(self, rt): raise AssertionError("not expected")

        def upload(self, token, req, on_progress=None):
            attempts["n"] += 1
            assert token == "tok"
            if attempts["n"] == 1:
                raise P.PublishError("YouTube upload init failed (503)", retryable=True)
            on_progress and on_progress(1.0)
            return "VID9", "https://www.youtube.com/watch?v=VID9"

    monkeypatch.setattr(P, "get_platform", lambda name: FakeYT())
    j = client.post(f"/api/publish/posts/{post['id']}/publish", headers=admin, json={"confirm": True}).json()
    assert wait_job(client, admin, j["id"])["status"] == "failed"
    p = next(x for x in client.get("/api/publish/posts", headers=admin).json() if x["id"] == post["id"])
    assert p["status"] == "failed" and "503" in p["last_error"]
    j2 = client.post(f"/api/publish/posts/{post['id']}/retry", headers=admin, json={"confirm": True}).json()
    assert wait_job(client, admin, j2["id"])["status"] == "done"
    p = next(x for x in client.get("/api/publish/posts", headers=admin).json() if x["id"] == post["id"])
    assert p["status"] == "published" and p["external_url"].endswith("VID9") and p["attempts"] == 2
    assert [h["event"] for h in p["history"]][-2:] == ["upload_started", "published"]


def test_schedule_for_instagram_uses_scheduler(client, admin, media_dir):
    from app.db import session_scope
    from app.maintenance import due_posts
    from app.models import PublishPost, SocialAccount
    with session_scope() as db:
        acc = SocialAccount(owner_id=1, platform="instagram", account_name="@sova", external_id="IG1")
        db.add(acc)
        db.flush()
        aid = acc.id
    v = upload(client, admin, media_dir / "talk.mp4")
    post = client.post("/api/publish/posts", headers=admin, json={"account_id": aid, "asset_id": v["id"], "title": "Reel"}).json()
    when = (datetime.utcnow() + timedelta(minutes=30)).isoformat() + "Z"
    r = client.post(f"/api/publish/posts/{post['id']}/schedule", headers=admin, json={"confirm": True, "scheduled_at": when}).json()
    assert r["post"]["status"] == "scheduled"
    assert post["id"] not in [p for p, _ in due_posts()]  # not due yet
    with session_scope() as db:
        db.get(PublishPost, post["id"]).scheduled_at = datetime.utcnow() - timedelta(seconds=1)
    assert post["id"] in [p for p, _ in due_posts()]


def test_oauth_start_requires_configuration(client, admin):
    r = client.post("/api/publish/oauth/youtube/start", headers=admin)
    assert r.status_code == 412 and "not configured" in r.json()["detail"]
    bad = client.get("/api/publish/oauth/youtube/callback?state=nope&code=x")
    assert "expired" in bad.text or "Invalid" in bad.text

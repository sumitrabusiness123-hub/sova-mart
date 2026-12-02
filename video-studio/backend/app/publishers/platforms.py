"""Official-API publishers (OAuth 2.0). No scraping, no browser automation, no permission bypass.

YouTube   – YouTube Data API v3: resumable upload, privacy, scheduled publish (publishAt), custom thumbnail.
Facebook  – Graph API Page videos: chunked resumable upload (upload_phase start/transfer/finish), scheduling.
Instagram – Graph API (professional account linked to a Facebook Page): Reels container with resumable upload
            to rupload.facebook.com, status polling, media_publish.
TikTok    – Content Posting API v2: FILE_UPLOAD init + chunked PUT, status polling. Apps that have not passed
            TikTok's audit can only post with privacy SELF_ONLY — enforced by TikTok, surfaced to the user.

Each platform needs the business owner to create a developer app and put its client id/secret in .env.
"""
from __future__ import annotations

import base64
import hashlib
import json
import logging
import math
import secrets
import time
import urllib.parse
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable

import httpx

from ..config import settings

log = logging.getLogger("vs.publish")
ProgressCb = Callable[[float], None]


class PublishError(RuntimeError):
    def __init__(self, msg: str, retryable: bool = True):
        super().__init__(msg)
        self.retryable = retryable


@dataclass
class TokenSet:
    access_token: str
    refresh_token: str = ""
    expires_in: int | None = None
    scope: str = ""

    @property
    def expires_at(self) -> datetime | None:
        if not self.expires_in:
            return None
        return (datetime.now(timezone.utc) + timedelta(seconds=int(self.expires_in) - 60)).replace(tzinfo=None)


@dataclass
class AccountInfo:
    platform: str
    external_id: str
    name: str
    token: TokenSet
    meta: dict


@dataclass
class UploadRequest:
    video: Path
    title: str
    description: str
    tags: list[str]
    privacy: str  # public | unlisted | private  (TikTok: PUBLIC_TO_EVERYONE | SELF_ONLY | ...)
    thumbnail: Path | None = None
    publish_at: datetime | None = None  # UTC naive
    options: dict | None = None


def pkce_pair() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(64)[:96]
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return verifier, challenge


def redirect_uri(platform: str) -> str:
    return f"{settings.public_base_url.rstrip('/')}/api/publish/oauth/{platform}/callback"


def _check(r: httpx.Response, what: str) -> dict:
    if r.status_code >= 400:
        retry = r.status_code >= 500 or r.status_code == 429
        try:
            body = r.json()
        except Exception:
            body = r.text[:500]
        raise PublishError(f"{what} failed ({r.status_code}): {json.dumps(body)[:600]}", retryable=retry)
    try:
        return r.json()
    except Exception:
        return {}


# =========================================================================================== YouTube
class YouTube:
    name = "youtube"
    AUTH = "https://accounts.google.com/o/oauth2/v2/auth"
    TOKEN = "https://oauth2.googleapis.com/token"
    API = "https://www.googleapis.com/youtube/v3"
    UPLOAD = "https://www.googleapis.com/upload/youtube/v3"
    SCOPES = "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly"
    CHUNK = 16 * 1024 * 1024  # multiple of 256 KiB as required

    def __init__(self, client: httpx.Client | None = None):
        self.http = client or httpx.Client(timeout=httpx.Timeout(60, read=300))

    @staticmethod
    def configured() -> bool:
        return bool(settings.google_client_id and settings.google_client_secret)

    def authorize_url(self, state: str, challenge: str) -> str:
        q = {"client_id": settings.google_client_id, "redirect_uri": redirect_uri(self.name), "response_type": "code",
             "scope": self.SCOPES, "access_type": "offline", "prompt": "consent", "include_granted_scopes": "true",
             "state": state, "code_challenge": challenge, "code_challenge_method": "S256"}
        return f"{self.AUTH}?{urllib.parse.urlencode(q)}"

    def exchange(self, code: str, verifier: str) -> list[AccountInfo]:
        d = _check(self.http.post(self.TOKEN, data={"code": code, "client_id": settings.google_client_id,
                                                    "client_secret": settings.google_client_secret, "redirect_uri": redirect_uri(self.name),
                                                    "grant_type": "authorization_code", "code_verifier": verifier}), "Google token exchange")
        tok = TokenSet(d["access_token"], d.get("refresh_token", ""), d.get("expires_in"), d.get("scope", ""))
        ch = _check(self.http.get(f"{self.API}/channels", params={"part": "snippet", "mine": "true"},
                                  headers={"Authorization": f"Bearer {tok.access_token}"}), "YouTube channel lookup")
        items = ch.get("items") or []
        if not items:
            raise PublishError("This Google account has no YouTube channel", retryable=False)
        return [AccountInfo(self.name, it["id"], it["snippet"]["title"], tok, {"thumbnail": it["snippet"].get("thumbnails", {}).get("default", {}).get("url")})
                for it in items[:1]]

    def refresh(self, refresh_token: str) -> TokenSet:
        d = _check(self.http.post(self.TOKEN, data={"client_id": settings.google_client_id, "client_secret": settings.google_client_secret,
                                                    "refresh_token": refresh_token, "grant_type": "refresh_token"}), "Google token refresh")
        return TokenSet(d["access_token"], refresh_token, d.get("expires_in"), d.get("scope", ""))

    def upload(self, token: str, req: UploadRequest, on_progress: ProgressCb | None = None) -> tuple[str, str]:
        size = req.video.stat().st_size
        status: dict = {"privacyStatus": req.privacy if req.privacy in ("public", "unlisted", "private") else "private",
                        "selfDeclaredMadeForKids": bool((req.options or {}).get("made_for_kids", False))}
        if req.publish_at:
            status["privacyStatus"] = "private"  # required by YouTube for scheduled publishing
            status["publishAt"] = req.publish_at.replace(microsecond=0).isoformat() + "Z"
        body = {"snippet": {"title": req.title[:100], "description": req.description[:5000], "tags": req.tags[:30],
                            "categoryId": str((req.options or {}).get("category_id", "22"))}, "status": status}
        init = self.http.post(f"{self.UPLOAD}/videos", params={"uploadType": "resumable", "part": "snippet,status"},
                              headers={"Authorization": f"Bearer {token}", "X-Upload-Content-Length": str(size),
                                       "X-Upload-Content-Type": "video/*", "Content-Type": "application/json; charset=UTF-8"},
                              content=json.dumps(body))
        _check(init, "YouTube upload init")
        session_url = init.headers.get("Location")
        if not session_url:
            raise PublishError("YouTube did not return an upload session URL")
        offset = 0
        video = None
        with open(req.video, "rb") as f:
            while offset < size:
                f.seek(offset)
                chunk = f.read(self.CHUNK)
                end = offset + len(chunk) - 1
                r = self._put_with_retry(session_url, chunk, {"Authorization": f"Bearer {token}", "Content-Length": str(len(chunk)),
                                                              "Content-Range": f"bytes {offset}-{end}/{size}"})
                if r.status_code in (200, 201):
                    video = r.json()
                    offset = size
                elif r.status_code == 308:
                    rng = r.headers.get("Range")
                    offset = int(rng.split("-")[1]) + 1 if rng else 0
                else:
                    _check(r, "YouTube chunk upload")
                if on_progress:
                    on_progress(min(1.0, offset / size))
        if not video:
            raise PublishError("YouTube upload finished without a video resource")
        vid = video["id"]
        if req.thumbnail and req.thumbnail.is_file():
            with open(req.thumbnail, "rb") as tf:
                r = self.http.post(f"{self.UPLOAD}/thumbnails/set", params={"videoId": vid},
                                   headers={"Authorization": f"Bearer {token}", "Content-Type": "image/jpeg"}, content=tf.read())
            if r.status_code >= 400:  # custom thumbnails need a verified channel; don't fail the whole upload
                log.warning("YouTube thumbnail not set: %s", r.text[:300])
        return vid, f"https://www.youtube.com/watch?v={vid}"

    def _put_with_retry(self, url: str, chunk: bytes, headers: dict, attempts: int = 5) -> httpx.Response:
        for i in range(attempts):
            try:
                r = self.http.put(url, content=chunk, headers=headers)
                if r.status_code < 500:
                    return r
            except httpx.TransportError:
                if i == attempts - 1:
                    raise
            time.sleep(min(30, 2 ** i))
        return r  # type: ignore[possibly-undefined]


# =========================================================================================== Facebook / Instagram
class Meta:
    """Facebook Login → Pages (+ linked Instagram professional accounts)."""
    SCOPES = ",".join(["pages_show_list", "pages_read_engagement", "pages_manage_posts", "publish_video",
                       "instagram_basic", "instagram_content_publish", "business_management"])

    def __init__(self, platform: str = "facebook", client: httpx.Client | None = None):
        self.name = platform  # facebook | instagram (same OAuth app)
        self.http = client or httpx.Client(timeout=httpx.Timeout(60, read=600))
        self.ver = settings.meta_graph_version
        self.graph = f"https://graph.facebook.com/{self.ver}"
        self.graph_video = f"https://graph-video.facebook.com/{self.ver}"

    @staticmethod
    def configured() -> bool:
        return bool(settings.meta_app_id and settings.meta_app_secret)

    def authorize_url(self, state: str, challenge: str) -> str:  # noqa: ARG002 (Meta web flow uses app secret)
        q = {"client_id": settings.meta_app_id, "redirect_uri": redirect_uri(self.name), "state": state,
             "scope": self.SCOPES, "response_type": "code"}
        return f"https://www.facebook.com/{self.ver}/dialog/oauth?{urllib.parse.urlencode(q)}"

    def exchange(self, code: str, verifier: str) -> list[AccountInfo]:  # noqa: ARG002
        d = _check(self.http.get(f"{self.graph}/oauth/access_token", params={
            "client_id": settings.meta_app_id, "client_secret": settings.meta_app_secret,
            "redirect_uri": redirect_uri(self.name), "code": code}), "Facebook token exchange")
        ll = _check(self.http.get(f"{self.graph}/oauth/access_token", params={
            "grant_type": "fb_exchange_token", "client_id": settings.meta_app_id, "client_secret": settings.meta_app_secret,
            "fb_exchange_token": d["access_token"]}), "Facebook long-lived token")
        pages = _check(self.http.get(f"{self.graph}/me/accounts", params={
            "fields": "id,name,access_token,instagram_business_account{id,username}", "access_token": ll["access_token"]}),
            "Facebook pages lookup").get("data", [])
        out: list[AccountInfo] = []
        for p in pages:
            ptok = TokenSet(p["access_token"])  # page tokens from a long-lived user token do not expire
            if self.name == "facebook":
                out.append(AccountInfo("facebook", p["id"], p["name"], ptok, {"page_id": p["id"]}))
            else:
                ig = p.get("instagram_business_account")
                if ig:
                    out.append(AccountInfo("instagram", ig["id"], "@" + ig.get("username", ig["id"]), ptok, {"page_id": p["id"]}))
        if not out:
            raise PublishError("No Facebook Pages" + (" with a linked Instagram professional account" if self.name == "instagram" else "")
                               + " were granted to this app", retryable=False)
        return out

    def refresh(self, refresh_token: str) -> TokenSet:  # page tokens do not need refresh
        raise PublishError("Meta page tokens do not expire; reconnect the account if it was revoked", retryable=False)

    # ---- Facebook Page video (resumable)
    def upload(self, token: str, req: UploadRequest, on_progress: ProgressCb | None = None, account_id: str = "") -> tuple[str, str]:
        if self.name == "instagram":
            return self._upload_instagram(token, req, account_id, on_progress)
        size = req.video.stat().st_size
        url = f"{self.graph_video}/{account_id}/videos"
        start = _check(self.http.post(url, data={"upload_phase": "start", "file_size": str(size), "access_token": token}),
                       "Facebook upload start")
        session, video_id = start["upload_session_id"], start["video_id"]
        so, eo = int(start["start_offset"]), int(start["end_offset"])
        with open(req.video, "rb") as f:
            while so < eo:
                f.seek(so)
                chunk = f.read(eo - so)
                r = None
                for i in range(5):
                    try:
                        r = self.http.post(url, data={"upload_phase": "transfer", "upload_session_id": session, "start_offset": str(so),
                                                      "access_token": token}, files={"video_file_chunk": ("chunk", chunk, "application/octet-stream")})
                        if r.status_code < 500:
                            break
                    except httpx.TransportError:
                        pass
                    time.sleep(2 ** i)
                d = _check(r, "Facebook chunk transfer")  # type: ignore[arg-type]
                so, eo = int(d["start_offset"]), int(d["end_offset"])
                if on_progress:
                    on_progress(min(0.98, so / size))
        fin = {"upload_phase": "finish", "upload_session_id": session, "access_token": token, "title": req.title[:255],
               "description": (req.description + ("\n\n" + " ".join(req.tags) if req.tags else ""))[:5000]}
        if req.publish_at:
            fin.update({"published": "false", "scheduled_publish_time": str(int(req.publish_at.replace(tzinfo=timezone.utc).timestamp()))})
        elif req.privacy != "public":
            fin["published"] = "false"
        _check(self.http.post(url, data=fin), "Facebook upload finish")
        if on_progress:
            on_progress(1.0)
        return video_id, f"https://www.facebook.com/{account_id}/videos/{video_id}"

    # ---- Instagram Reels (resumable)
    def _upload_instagram(self, token: str, req: UploadRequest, ig_id: str, on_progress: ProgressCb | None) -> tuple[str, str]:
        if req.publish_at:
            raise PublishError("Instagram Graph API has no native scheduling; the app's scheduler publishes at the chosen time",
                               retryable=False)
        caption = (req.description + ("\n\n" + " ".join(req.tags) if req.tags else ""))[:2200]
        c = _check(self.http.post(f"{self.graph}/{ig_id}/media", data={
            "media_type": "REELS", "upload_type": "resumable", "caption": caption, "share_to_feed": "true",
            "thumb_offset": str(int((req.options or {}).get("thumb_offset_ms", 0))), "access_token": token}), "Instagram container create")
        container = c["id"]
        size = req.video.stat().st_size
        with open(req.video, "rb") as f:
            r = self.http.post(f"https://rupload.facebook.com/ig-api-upload/{self.ver}/{container}",
                               headers={"Authorization": f"OAuth {token}", "offset": "0", "file_size": str(size)},
                               content=_file_iter(f, on_progress, size), timeout=httpx.Timeout(60, read=1800, write=1800))
        _check(r, "Instagram video upload")
        for _ in range(120):  # up to ~10 minutes of processing
            st = _check(self.http.get(f"{self.graph}/{container}", params={"fields": "status_code,status", "access_token": token}),
                        "Instagram container status")
            code = st.get("status_code")
            if code == "FINISHED":
                break
            if code in ("ERROR", "EXPIRED"):
                raise PublishError(f"Instagram processing failed: {st.get('status')}", retryable=False)
            time.sleep(5)
        else:
            raise PublishError("Instagram processing timed out")
        pub = _check(self.http.post(f"{self.graph}/{ig_id}/media_publish", data={"creation_id": container, "access_token": token}),
                     "Instagram publish")
        mid = pub["id"]
        link = _check(self.http.get(f"{self.graph}/{mid}", params={"fields": "permalink", "access_token": token}), "Instagram permalink")
        return mid, link.get("permalink", "")


def _file_iter(f, on_progress: ProgressCb | None, size: int, chunk: int = 4 * 1024 * 1024):
    sent = 0
    while True:
        b = f.read(chunk)
        if not b:
            break
        sent += len(b)
        if on_progress:
            on_progress(min(0.95, sent / max(size, 1)))
        yield b


# =========================================================================================== TikTok
class TikTok:
    name = "tiktok"
    API = "https://open.tiktokapis.com/v2"
    SCOPES = "user.info.basic,video.publish,video.upload"
    CHUNK = 10 * 1024 * 1024

    def __init__(self, client: httpx.Client | None = None):
        self.http = client or httpx.Client(timeout=httpx.Timeout(60, read=600))

    @staticmethod
    def configured() -> bool:
        return bool(settings.tiktok_client_key and settings.tiktok_client_secret)

    def authorize_url(self, state: str, challenge: str) -> str:  # noqa: ARG002
        q = {"client_key": settings.tiktok_client_key, "scope": self.SCOPES, "response_type": "code",
             "redirect_uri": redirect_uri(self.name), "state": state}
        return f"https://www.tiktok.com/v2/auth/authorize/?{urllib.parse.urlencode(q)}"

    def _token(self, data: dict) -> TokenSet:
        d = _check(self.http.post(f"{self.API}/oauth/token/", data=data,
                                  headers={"Content-Type": "application/x-www-form-urlencoded"}), "TikTok token")
        if "access_token" not in d:
            raise PublishError(f"TikTok token error: {d}", retryable=False)
        return TokenSet(d["access_token"], d.get("refresh_token", ""), d.get("expires_in"), d.get("scope", ""))

    def exchange(self, code: str, verifier: str) -> list[AccountInfo]:  # noqa: ARG002
        tok = self._token({"client_key": settings.tiktok_client_key, "client_secret": settings.tiktok_client_secret, "code": code,
                           "grant_type": "authorization_code", "redirect_uri": redirect_uri(self.name)})
        info = _check(self.http.get(f"{self.API}/user/info/", params={"fields": "open_id,display_name,avatar_url"},
                                    headers={"Authorization": f"Bearer {tok.access_token}"}), "TikTok user info")
        u = info.get("data", {}).get("user", {})
        return [AccountInfo(self.name, u.get("open_id", ""), u.get("display_name", "TikTok"), tok, {"avatar": u.get("avatar_url")})]

    def refresh(self, refresh_token: str) -> TokenSet:
        return self._token({"client_key": settings.tiktok_client_key, "client_secret": settings.tiktok_client_secret,
                            "grant_type": "refresh_token", "refresh_token": refresh_token})

    def creator_info(self, token: str) -> dict:
        return _check(self.http.post(f"{self.API}/post/publish/creator_info/query/", headers={
            "Authorization": f"Bearer {token}", "Content-Type": "application/json; charset=UTF-8"}), "TikTok creator info").get("data", {})

    def upload(self, token: str, req: UploadRequest, on_progress: ProgressCb | None = None) -> tuple[str, str]:
        if req.publish_at:
            raise PublishError("TikTok API has no native scheduling; the app's scheduler posts at the chosen time", retryable=False)
        info = self.creator_info(token)
        allowed = info.get("privacy_level_options") or ["SELF_ONLY"]
        wanted = {"public": "PUBLIC_TO_EVERYONE", "private": "SELF_ONLY", "unlisted": "MUTUAL_FOLLOW_FRIENDS"}.get(req.privacy, req.privacy)
        privacy = wanted if wanted in allowed else ("SELF_ONLY" if "SELF_ONLY" in allowed else allowed[0])
        size = req.video.stat().st_size
        chunk = size if size < 5 * 1024 * 1024 else self.CHUNK
        total_chunks = max(1, math.floor(size / chunk))
        title = (req.title + " " + " ".join(req.tags)).strip()[:2200]
        init = _check(self.http.post(f"{self.API}/post/publish/video/init/", headers={
            "Authorization": f"Bearer {token}", "Content-Type": "application/json; charset=UTF-8"}, json={
            "post_info": {"title": title, "privacy_level": privacy, "disable_comment": False, "disable_duet": False, "disable_stitch": False},
            "source_info": {"source": "FILE_UPLOAD", "video_size": size, "chunk_size": chunk, "total_chunk_count": total_chunks}}),
            "TikTok post init")
        data = init.get("data", {})
        publish_id, upload_url = data.get("publish_id"), data.get("upload_url")
        if not publish_id or not upload_url:
            raise PublishError(f"TikTok init returned no upload URL: {init}", retryable=False)
        with open(req.video, "rb") as f:
            for i in range(total_chunks):
                start = i * chunk
                length = (size - start) if i == total_chunks - 1 else chunk  # last chunk absorbs the remainder
                f.seek(start)
                body = f.read(length)
                r = self.http.put(upload_url, content=body, headers={
                    "Content-Type": "video/mp4", "Content-Length": str(len(body)),
                    "Content-Range": f"bytes {start}-{start + len(body) - 1}/{size}"})
                if r.status_code not in (200, 201, 206):
                    _check(r, "TikTok chunk upload")
                if on_progress:
                    on_progress(min(0.95, (i + 1) / total_chunks))
        for _ in range(120):
            st = _check(self.http.post(f"{self.API}/post/publish/status/fetch/", headers={
                "Authorization": f"Bearer {token}", "Content-Type": "application/json; charset=UTF-8"}, json={"publish_id": publish_id}),
                "TikTok status").get("data", {})
            s = st.get("status")
            if s == "PUBLISH_COMPLETE":
                ids = st.get("publicaly_available_post_id") or st.get("publicly_available_post_id") or []
                return str(ids[0] if ids else publish_id), ""
            if s == "FAILED":
                raise PublishError(f"TikTok publishing failed: {st.get('fail_reason')}", retryable=False)
            if s in ("SEND_TO_USER_INBOX",):
                return publish_id, ""
            time.sleep(5)
        raise PublishError("TikTok processing timed out")


def get_platform(name: str):
    if name == "youtube":
        return YouTube()
    if name in ("facebook", "instagram"):
        return Meta(name)
    if name == "tiktok":
        return TikTok()
    raise PublishError(f"Unsupported platform {name}", retryable=False)


def configured_platforms() -> dict[str, bool]:
    return {"youtube": YouTube.configured(), "facebook": Meta.configured(), "instagram": Meta.configured(), "tiktok": TikTok.configured()}

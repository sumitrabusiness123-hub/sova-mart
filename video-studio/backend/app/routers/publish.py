"""Publishing manager: OAuth account connections, drafts, scheduling, publishing, retries, history.

Nothing is ever published automatically without an explicit user action: a post is created as a draft,
and only a "publish now" or "schedule" request (with confirm=true) queues an upload.
"""
from __future__ import annotations

import secrets
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..jobs import enqueue, job_to_dict
from ..models import OAuthState, PublishPost, SocialAccount, User, utcnow
from ..publishers.platforms import PublishError, configured_platforms, get_platform, pkce_pair, redirect_uri
from ..security import create_media_token, encrypt_secret, get_current_user, require_editor
from .assets import owned_asset

router = APIRouter(prefix="/api/publish", tags=["publish"])


def account_dict(a: SocialAccount) -> dict:
    return {"id": a.id, "platform": a.platform, "account_name": a.account_name, "external_id": a.external_id,
            "expires_at": a.expires_at.isoformat() + "Z" if a.expires_at else None, "meta": a.meta,
            "connected_at": a.created_at.isoformat() + "Z"}


def post_dict(p: PublishPost, db: Session, user: User) -> dict:
    acc = db.get(SocialAccount, p.account_id)
    return {"id": p.id, "account": account_dict(acc) if acc else None, "asset_id": p.asset_id, "thumbnail_asset_id": p.thumbnail_asset_id,
            "title": p.title, "description": p.description, "hashtags": p.hashtags, "privacy": p.privacy, "options": p.options,
            "scheduled_at": p.scheduled_at.isoformat() + "Z" if p.scheduled_at else None, "status": p.status, "attempts": p.attempts,
            "last_error": p.last_error, "external_id": p.external_id, "external_url": p.external_url, "history": p.history,
            "created_at": p.created_at.isoformat() + "Z", "updated_at": p.updated_at.isoformat() + "Z",
            "thumb_url": f"/api/media/{p.asset_id}/thumb?token={create_media_token(user.id, p.asset_id)}"}


@router.get("/platforms")
def platforms(_: User = Depends(get_current_user)):
    conf = configured_platforms()
    return {k: {"configured": v, "redirect_uri": redirect_uri(k)} for k, v in conf.items()}


@router.get("/accounts")
def accounts(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [account_dict(a) for a in db.scalars(select(SocialAccount).where(SocialAccount.owner_id == user.id))]


@router.delete("/accounts/{aid}")
def disconnect(aid: int, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    a = db.get(SocialAccount, aid)
    if not a or a.owner_id != user.id:
        raise HTTPException(404, "Account not found")
    if db.scalar(select(PublishPost).where(PublishPost.account_id == aid, PublishPost.status.in_(["queued", "uploading", "scheduled"]))):
        raise HTTPException(409, "This account has scheduled or running uploads; cancel them first")
    for p in db.scalars(select(PublishPost).where(PublishPost.account_id == aid)):
        db.delete(p)
    db.delete(a)
    db.commit()
    return {"ok": True}


@router.post("/oauth/{platform}/start")
def oauth_start(platform: str, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    conf = configured_platforms()
    if platform not in conf:
        raise HTTPException(404, "Unknown platform")
    if not conf[platform]:
        raise HTTPException(412, f"{platform} is not configured: add its app credentials to backend/.env (see docs/API_SETUP.md)")
    state = secrets.token_urlsafe(32)
    verifier, challenge = pkce_pair()
    db.add(OAuthState(state=state, owner_id=user.id, platform=platform, code_verifier=verifier))
    db.commit()
    return {"url": get_platform(platform).authorize_url(state, challenge)}


def _close_page(msg: str, ok: bool) -> HTMLResponse:
    color = "#22c55e" if ok else "#ef4444"
    return HTMLResponse(f"""<!doctype html><meta charset="utf-8"><title>Account connection</title>
<body style="font-family:system-ui;background:#0b0f17;color:#e5e7eb;display:grid;place-items:center;height:100vh">
<div style="text-align:center"><h2 style="color:{color}">{'Connected' if ok else 'Connection failed'}</h2><p>{msg}</p>
<p>You can close this window.</p></div>
<script>try{{window.opener&&window.opener.postMessage({{type:'vs-oauth',ok:{str(ok).lower()}}},'*')}}catch(e){{}};setTimeout(()=>window.close(),2500)</script></body>""")


@router.get("/oauth/{platform}/callback")
def oauth_callback(platform: str, state: str = "", code: str = "", error: str = "", error_description: str = "",
                   db: Session = Depends(get_db)):
    if error:
        return _close_page(f"The platform returned: {error_description or error}", False)
    st = db.get(OAuthState, state)
    if not st or st.platform != platform or (utcnow() - st.created_at).total_seconds() > 1800:
        return _close_page("Invalid or expired authorization state. Please try again.", False)
    db.delete(st)
    db.commit()
    try:
        infos = get_platform(platform).exchange(code, st.code_verifier)
    except PublishError as e:
        return _close_page(str(e), False)
    names = []
    for info in infos:
        acc = db.scalar(select(SocialAccount).where(SocialAccount.owner_id == st.owner_id, SocialAccount.platform == info.platform,
                                                    SocialAccount.external_id == info.external_id))
        if not acc:
            acc = SocialAccount(owner_id=st.owner_id, platform=info.platform, external_id=info.external_id)
            db.add(acc)
        acc.account_name, acc.meta, acc.scopes = info.name, info.meta, info.token.scope
        acc.access_token_enc = encrypt_secret(info.token.access_token)
        if info.token.refresh_token:
            acc.refresh_token_enc = encrypt_secret(info.token.refresh_token)
        acc.expires_at = info.token.expires_at
        names.append(info.name)
    db.commit()
    return _close_page("Connected: " + ", ".join(names), True)


class PostIn(BaseModel):
    account_id: int
    asset_id: int
    thumbnail_asset_id: int | None = None
    title: str = Field(default="", max_length=300)
    description: str = Field(default="", max_length=10000)
    hashtags: str = ""
    privacy: str = "private"
    options: dict = Field(default_factory=dict)
    scheduled_at: datetime | None = None


def _owned_account(db: Session, aid: int, user: User) -> SocialAccount:
    a = db.get(SocialAccount, aid)
    if not a or a.owner_id != user.id:
        raise HTTPException(404, "Social account not found")
    return a


def _owned_post(db: Session, pid: int, user: User) -> PublishPost:
    p = db.get(PublishPost, pid)
    if not p or p.owner_id != user.id:
        raise HTTPException(404, "Post not found")
    return p


def _naive_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo:
        dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


@router.get("/posts")
def list_posts(status: str | None = None, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    stmt = select(PublishPost).where(PublishPost.owner_id == user.id)
    if status:
        stmt = stmt.where(PublishPost.status.in_(status.split(",")))
    return [post_dict(p, db, user) for p in db.scalars(stmt.order_by(PublishPost.id.desc()).limit(300))]


@router.post("/posts")
def create_post(body: PostIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    """Creates a DRAFT only. Publishing requires a separate explicit action."""
    _owned_account(db, body.account_id, user)
    a = owned_asset(db, body.asset_id, user)
    if a.kind != "video":
        raise HTTPException(400, "Only videos can be published")
    if body.thumbnail_asset_id:
        owned_asset(db, body.thumbnail_asset_id, user)
    p = PublishPost(owner_id=user.id, **{**body.model_dump(), "scheduled_at": _naive_utc(body.scheduled_at)}, status="draft",
                    history=[{"at": utcnow().isoformat() + "Z", "event": "draft_created"}])
    db.add(p)
    db.commit()
    return post_dict(p, db, user)


@router.put("/posts/{pid}")
def update_post(pid: int, body: PostIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    p = _owned_post(db, pid, user)
    if p.status in ("uploading", "queued", "published", "scheduled_on_platform"):
        raise HTTPException(409, f"Post is {p.status} and can no longer be edited")
    _owned_account(db, body.account_id, user)
    owned_asset(db, body.asset_id, user)
    for k, v in body.model_dump().items():
        setattr(p, k, _naive_utc(v) if k == "scheduled_at" else v)
    if p.status == "failed":
        p.status = "draft"
    db.commit()
    return post_dict(p, db, user)


class ActionIn(BaseModel):
    confirm: bool = False
    scheduled_at: datetime | None = None


@router.post("/posts/{pid}/publish")
def publish_now(pid: int, body: ActionIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    if not body.confirm:
        raise HTTPException(400, "Publishing requires explicit confirmation (confirm=true)")
    p = _owned_post(db, pid, user)
    if p.status in ("queued", "uploading", "published", "scheduled_on_platform"):
        raise HTTPException(409, f"Post is already {p.status}")
    p.status, p.scheduled_at = "queued", None
    p.history = [*(p.history or []), {"at": utcnow().isoformat() + "Z", "event": "publish_requested", "by": user.email}]
    db.commit()
    return job_to_dict(enqueue(user.id, "publish", {"post_id": p.id}, title=f"Publish: {p.title or p.id}"))


@router.post("/posts/{pid}/schedule")
def schedule(pid: int, body: ActionIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    if not body.confirm or not body.scheduled_at:
        raise HTTPException(400, "Scheduling requires confirm=true and a scheduled_at time")
    p = _owned_post(db, pid, user)
    when = _naive_utc(body.scheduled_at)
    if when <= utcnow():
        raise HTTPException(400, "Scheduled time must be in the future")
    acc = db.get(SocialAccount, p.account_id)
    p.scheduled_at = when
    p.history = [*(p.history or []), {"at": utcnow().isoformat() + "Z", "event": "scheduled", "for": when.isoformat() + "Z", "by": user.email}]
    if acc.platform in ("youtube", "facebook"):
        # these APIs support native scheduled publishing: upload now as private/unpublished with a publish time
        p.status = "queued"
        db.commit()
        return {"post": post_dict(p, db, user), "job": job_to_dict(enqueue(user.id, "publish", {"post_id": p.id}, title=f"Upload (scheduled): {p.title}"))}
    p.status = "scheduled"  # our scheduler uploads at the chosen time (Instagram / TikTok)
    db.commit()
    return {"post": post_dict(p, db, user)}


@router.post("/posts/{pid}/cancel")
def cancel_schedule(pid: int, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    p = _owned_post(db, pid, user)
    if p.status != "scheduled":
        raise HTTPException(409, "Only posts waiting for their scheduled time can be cancelled here")
    p.status = "draft"
    p.history = [*(p.history or []), {"at": utcnow().isoformat() + "Z", "event": "schedule_cancelled"}]
    db.commit()
    return post_dict(p, db, user)


@router.post("/posts/{pid}/retry")
def retry(pid: int, body: ActionIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    if not body.confirm:
        raise HTTPException(400, "Retry requires confirm=true")
    p = _owned_post(db, pid, user)
    if p.status != "failed":
        raise HTTPException(409, "Only failed uploads can be retried")
    p.status = "queued"
    p.history = [*(p.history or []), {"at": utcnow().isoformat() + "Z", "event": "retry_requested"}]
    db.commit()
    return job_to_dict(enqueue(user.id, "publish", {"post_id": p.id}, title=f"Retry publish: {p.title}"))


@router.delete("/posts/{pid}")
def delete_post(pid: int, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    p = _owned_post(db, pid, user)
    if p.status in ("queued", "uploading"):
        raise HTTPException(409, "Upload in progress")
    db.delete(p)
    db.commit()
    return {"ok": True}


@router.get("/redirect-uris")
def redirect_uris(_: User = Depends(get_current_user)):
    return {k: redirect_uri(k) for k in ("youtube", "facebook", "instagram", "tiktok")} | {"base": settings.public_base_url}

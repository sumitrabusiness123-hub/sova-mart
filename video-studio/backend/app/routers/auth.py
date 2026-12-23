from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..models import User
from ..security import (ROLES, client_ip, create_access_token, get_current_user, hash_password, login_limiter, require_admin,
                        validate_password_strength, verify_password)

router = APIRouter(prefix="/api/auth", tags=["auth"])


class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)
    name: str = Field(default="", max_length=120)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


def user_dict(u: User) -> dict:
    return {"id": u.id, "email": u.email, "name": u.name, "role": u.role, "is_active": u.is_active}


@router.get("/status")
def status(db: Session = Depends(get_db)):
    count = db.scalar(select(func.count(User.id))) or 0
    return {"has_users": count > 0, "registration_open": settings.allow_registration or count == 0}


@router.post("/register")
def register(body: RegisterIn, request: Request, db: Session = Depends(get_db)):
    login_limiter.check("reg:" + client_ip(request))
    count = db.scalar(select(func.count(User.id))) or 0
    if count > 0 and not settings.allow_registration:
        raise HTTPException(403, "Registration is closed. Ask an admin to create your account.")
    validate_password_strength(body.password)
    if db.scalar(select(User).where(User.email == body.email.lower())):
        raise HTTPException(409, "Email already registered")
    # The very first account becomes the administrator.
    u = User(email=body.email.lower(), name=body.name, password_hash=hash_password(body.password), role="admin" if count == 0 else "editor")
    db.add(u)
    db.commit()
    return {"token": create_access_token(u), "user": user_dict(u)}


@router.post("/login")
def login(body: LoginIn, request: Request, db: Session = Depends(get_db)):
    login_limiter.check("login:" + client_ip(request))
    u = db.scalar(select(User).where(User.email == body.email.lower()))
    if not u or not verify_password(body.password, u.password_hash):
        raise HTTPException(401, "Wrong email or password")
    if not u.is_active:
        raise HTTPException(403, "Account disabled")
    return {"token": create_access_token(u), "user": user_dict(u)}


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return user_dict(user)


class PasswordIn(BaseModel):
    current_password: str
    new_password: str


@router.post("/password")
def change_password(body: PasswordIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(400, "Current password is wrong")
    validate_password_strength(body.new_password)
    u = db.get(User, user.id)
    u.password_hash = hash_password(body.new_password)
    db.commit()
    return {"ok": True}


# ---- user management (admin)
class UserCreate(BaseModel):
    email: EmailStr
    password: str
    name: str = ""
    role: str = "editor"


class UserUpdate(BaseModel):
    role: str | None = None
    is_active: bool | None = None
    name: str | None = None


@router.get("/users")
def list_users(_: User = Depends(require_admin), db: Session = Depends(get_db)):
    return [user_dict(u) for u in db.scalars(select(User).order_by(User.id))]


@router.post("/users")
def create_user(body: UserCreate, _: User = Depends(require_admin), db: Session = Depends(get_db)):
    if body.role not in ROLES:
        raise HTTPException(400, "Invalid role")
    validate_password_strength(body.password)
    if db.scalar(select(User).where(User.email == body.email.lower())):
        raise HTTPException(409, "Email already registered")
    u = User(email=body.email.lower(), name=body.name, password_hash=hash_password(body.password), role=body.role)
    db.add(u)
    db.commit()
    return user_dict(u)


@router.patch("/users/{uid}")
def update_user(uid: int, body: UserUpdate, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(404, "User not found")
    if body.role is not None:
        if body.role not in ROLES:
            raise HTTPException(400, "Invalid role")
        if u.id == admin.id and body.role != "admin":
            raise HTTPException(400, "You cannot remove your own admin role")
        u.role = body.role
    if body.is_active is not None:
        if u.id == admin.id and not body.is_active:
            raise HTTPException(400, "You cannot disable yourself")
        u.is_active = body.is_active
    if body.name is not None:
        u.name = body.name
    db.commit()
    return user_dict(u)

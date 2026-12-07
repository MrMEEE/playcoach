"""Email+password auth with JWT access tokens."""

from __future__ import annotations

import os
import secrets
import time

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from .db import User, get_session

SECRET = os.environ.get("PLAYCOACH_SECRET", "dev-secret-change-me")
TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30  # 30 days

router = APIRouter(prefix="/api/auth", tags=["auth"])
hasher = PasswordHasher()
bearer = HTTPBearer(auto_error=False)


class Credentials(BaseModel):
    email: EmailStr
    password: str
    username: str = ""


class TokenResponse(BaseModel):
    token: str
    user_id: str
    email: str
    username: str


def make_token(user_id: str) -> str:
    return jwt.encode(
        {"sub": user_id, "exp": int(time.time()) + TOKEN_TTL_SECONDS},
        SECRET,
        algorithm="HS256",
    )


def current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    session: Session = Depends(get_session),
) -> User:
    if creds is None:
        raise HTTPException(401, "Not authenticated")
    try:
        payload = jwt.decode(creds.credentials, SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "Invalid token")
    user = session.get(User, payload["sub"])
    if user is None:
        raise HTTPException(401, "Unknown user")
    return user


@router.post("/signup", response_model=TokenResponse)
def signup(body: Credentials, session: Session = Depends(get_session)) -> TokenResponse:
    if len(body.password) < 6:
        raise HTTPException(400, "Password must be at least 6 characters")
    email = body.email.lower()
    if session.query(User).filter(User.email == email).first():
        raise HTTPException(409, "An account with this email already exists")
    user = User(
        id=secrets.token_urlsafe(9),
        email=email,
        password_hash=hasher.hash(body.password),
        username=body.username.strip(),
    )
    session.add(user)
    session.commit()
    return TokenResponse(token=make_token(user.id), user_id=user.id, email=user.email, username=user.username)


@router.post("/login", response_model=TokenResponse)
def login(body: Credentials, session: Session = Depends(get_session)) -> TokenResponse:
    user = session.query(User).filter(User.email == body.email.lower()).first()
    if user is None:
        raise HTTPException(401, "Wrong email or password")
    try:
        hasher.verify(user.password_hash, body.password)
    except VerifyMismatchError:
        raise HTTPException(401, "Wrong email or password")
    return TokenResponse(token=make_token(user.id), user_id=user.id, email=user.email, username=user.username)

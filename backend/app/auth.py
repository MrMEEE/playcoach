"""Email+password auth with JWT access tokens and email verification."""

from __future__ import annotations

import os
import secrets
import smtplib
import threading
import time
from email.message import EmailMessage

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from .db import SessionLocal, User, get_session

SECRET = os.environ.get("PLAYCOACH_SECRET", "dev-secret-change-me")
TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30  # 30 days

# Email verification is active when SMTP_HOST is set; without it (local dev)
# accounts are verified immediately.
SMTP_HOST = os.environ.get("SMTP_HOST", "")
SMTP_PORT = int(os.environ.get("SMTP_PORT", "25"))
SMTP_FROM = os.environ.get("SMTP_FROM", "PlayCoach <noreply@mrmeee.dk>")
FRONTEND_URL = os.environ.get("FRONTEND_URL", "http://localhost:5173")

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


class SignupResponse(BaseModel):
    verification_required: bool
    email: str
    # present when verification is disabled (local development)
    token: str | None = None
    user_id: str | None = None
    username: str | None = None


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


def _send_verification_email(email: str, token: str) -> None:
    link = f"{FRONTEND_URL}/#/verify/{token}"
    msg = EmailMessage()
    msg["Subject"] = "Verify your PlayCoach account"
    msg["From"] = SMTP_FROM
    msg["To"] = email
    msg.set_content(
        "Welcome to PlayCoach!\n\n"
        "Confirm your email address to activate your account:\n\n"
        f"  {link}\n\n"
        "If you didn't create this account, you can ignore this email.\n"
    )

    def send() -> None:
        try:
            with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=15) as smtp:
                smtp.send_message(msg)
        except Exception as exc:  # pragma: no cover - logged, not fatal
            print(f"verification email to {email} failed: {exc}")

    threading.Thread(target=send, daemon=True).start()


@router.post("/signup", response_model=SignupResponse)
def signup(body: Credentials, session: Session = Depends(get_session)) -> SignupResponse:
    if len(body.password) < 6:
        raise HTTPException(400, "Password must be at least 6 characters")
    email = body.email.lower()
    if session.query(User).filter(User.email == email).first():
        raise HTTPException(409, "An account with this email already exists")

    verification = bool(SMTP_HOST)
    user = User(
        id=secrets.token_urlsafe(9),
        email=email,
        password_hash=hasher.hash(body.password),
        username=body.username.strip(),
        email_verified=not verification,
        verify_token=secrets.token_urlsafe(24) if verification else None,
    )
    session.add(user)
    session.commit()

    if verification:
        _send_verification_email(user.email, user.verify_token)
        return SignupResponse(verification_required=True, email=user.email)
    return SignupResponse(
        verification_required=False,
        email=user.email,
        token=make_token(user.id),
        user_id=user.id,
        username=user.username,
    )


@router.post("/login", response_model=TokenResponse)
def login(body: Credentials, session: Session = Depends(get_session)) -> TokenResponse:
    user = session.query(User).filter(User.email == body.email.lower()).first()
    if user is None:
        raise HTTPException(401, "Wrong email or password")
    try:
        hasher.verify(user.password_hash, body.password)
    except VerifyMismatchError:
        raise HTTPException(401, "Wrong email or password")
    if not user.email_verified:
        raise HTTPException(403, "Verify your email before logging in. Check your inbox.")
    return TokenResponse(token=make_token(user.id), user_id=user.id, email=user.email, username=user.username)


class VerifyBody(BaseModel):
    token: str


@router.post("/verify", response_model=TokenResponse)
def verify(body: VerifyBody, session: Session = Depends(get_session)) -> TokenResponse:
    user = session.query(User).filter(User.verify_token == body.token).first()
    if user is None:
        raise HTTPException(404, "This verification link is invalid or was already used.")
    user.email_verified = True
    user.verify_token = None
    session.commit()
    # verifying logs the coach straight in
    return TokenResponse(token=make_token(user.id), user_id=user.id, email=user.email, username=user.username)


class ResendBody(BaseModel):
    email: EmailStr


@router.post("/resend")
def resend(body: ResendBody) -> dict[str, bool]:
    # independent session; always answer ok to avoid account enumeration
    session = SessionLocal()
    try:
        user = session.query(User).filter(User.email == body.email.lower()).first()
        if user is not None and not user.email_verified and SMTP_HOST:
            user.verify_token = user.verify_token or secrets.token_urlsafe(24)
            session.commit()
            _send_verification_email(user.email, user.verify_token)
    finally:
        session.close()
    return {"ok": True}

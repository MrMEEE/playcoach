"""Sharing: private slugs, passwords, team-app manifest, web push."""

from __future__ import annotations

import json
import os
import secrets
import struct
import threading
import zlib

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Depends, Header, HTTPException, Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .auth import current_user
from .db import Play, Playbook, PushSubscription, SessionLocal, Share, User, get_session

router = APIRouter(tags=["shares"])
hasher = PasswordHasher()

FRONTEND_URL = os.environ.get("FRONTEND_URL", "http://localhost:5173")
VAPID_SUB = os.environ.get("VAPID_SUB", "mailto:coach@playcoach.local")
NOTIFY_DEBOUNCE_SECONDS = float(os.environ.get("NOTIFY_DEBOUNCE_SECONDS", "30"))

# ---------- VAPID keys ----------

_VAPID_DIR = os.environ.get("VAPID_DIR", ".")
_VAPID_PRIVATE = os.path.join(_VAPID_DIR, "vapid_private.pem")


def _ensure_vapid() -> None:
    if os.path.exists(_VAPID_PRIVATE):
        return
    try:
        from py_vapid import Vapid

        v = Vapid()
        v.generate_keys()
        v.save_key(_VAPID_PRIVATE)
    except Exception:  # pragma: no cover - push is optional in dev
        pass


def vapid_public_key() -> str | None:
    """Raw base64url application server key for PushManager.subscribe."""
    try:
        from cryptography.hazmat.primitives import serialization
        from py_vapid import Vapid, b64urlencode

        _ensure_vapid()
        v = Vapid.from_file(_VAPID_PRIVATE)
        raw = v.public_key.public_bytes(
            serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
        )
        return b64urlencode(raw)
    except Exception:  # pragma: no cover
        return None


# ---------- models ----------


class ShareState(BaseModel):
    slug: str
    active: bool
    has_password: bool
    app_enabled: bool
    notify_on_update: bool
    url: str


class CreateShare(BaseModel):
    target_type: str  # "play" | "playbook"
    target_id: str


class UpdateShare(BaseModel):
    active: bool | None = None
    password: str | None = None
    clear_password: bool = False
    app_enabled: bool | None = None
    notify_on_update: bool | None = None


def _state(share: Share) -> ShareState:
    return ShareState(
        slug=share.slug,
        active=share.active,
        has_password=share.password_hash is not None,
        app_enabled=share.app_enabled,
        notify_on_update=share.notify_on_update,
        url=f"{FRONTEND_URL}/#/s/{share.slug}",
    )


# ---------- owner endpoints ----------


@router.post("/api/shares", response_model=ShareState)
def create_share(
    body: CreateShare,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
) -> ShareState:
    if body.target_type not in ("play", "playbook"):
        raise HTTPException(400, "Invalid target type")
    existing = (
        session.query(Share)
        .filter(Share.owner_id == user.id, Share.target_id == body.target_id)
        .first()
    )
    if existing:
        # re-sharing restores the same link with the same settings
        existing.active = True
        session.commit()
        return _state(existing)
    share = Share(
        slug=secrets.token_urlsafe(8),
        owner_id=user.id,
        target_type=body.target_type,
        target_id=body.target_id,
    )
    session.add(share)
    session.commit()
    return _state(share)


@router.get("/api/shares/{target_id}", response_model=ShareState | None)
def get_share(
    target_id: str,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
) -> ShareState | None:
    share = (
        session.query(Share)
        .filter(Share.owner_id == user.id, Share.target_id == target_id)
        .first()
    )
    return _state(share) if share else None


@router.patch("/api/shares/{slug}", response_model=ShareState)
def update_share(
    slug: str,
    body: UpdateShare,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
) -> ShareState:
    share = session.get(Share, slug)
    if share is None or share.owner_id != user.id:
        raise HTTPException(404, "Share not found")
    if body.active is not None:
        share.active = body.active
    if body.clear_password:
        share.password_hash = None
    elif body.password is not None:
        if len(body.password) < 4:
            raise HTTPException(400, "The password needs at least 4 characters")
        share.password_hash = hasher.hash(body.password)
    if body.app_enabled is not None:
        share.app_enabled = body.app_enabled
    if body.notify_on_update is not None:
        share.notify_on_update = body.notify_on_update
    session.commit()
    return _state(share)


# ---------- public endpoints ----------


def _check_password(share: Share, password: str | None) -> bool:
    if share.password_hash is None:
        return True
    if not password:
        return False
    try:
        hasher.verify(share.password_hash, password)
        return True
    except VerifyMismatchError:
        return False


@router.get("/api/s/{slug}")
def get_shared(
    slug: str,
    session: Session = Depends(get_session),
    x_share_password: str | None = Header(default=None),
):
    share = session.get(Share, slug)
    if share is None or not share.active:
        raise HTTPException(404, "This link can't be found")
    if not _check_password(share, x_share_password):
        return Response(
            content=json.dumps({"passwordRequired": True}),
            status_code=401,
            media_type="application/json",
        )

    meta = {
        "appEnabled": share.app_enabled,
        "notifyOnUpdate": share.notify_on_update,
        "vapidPublicKey": vapid_public_key() if share.app_enabled else None,
    }

    if share.target_type == "play":
        play = session.get(Play, share.target_id)
        if play is None or play.deleted:
            raise HTTPException(404, "This link can't be found")
        return {"type": "play", "play": play.record, **meta}

    book = session.get(Playbook, share.target_id)
    if book is None or book.deleted:
        raise HTTPException(404, "This link can't be found")
    play_ids = [e.get("playId") for e in book.record.get("entries", []) if e.get("kind") == "play"]
    plays = []
    for pid in play_ids:
        row = session.get(Play, pid)
        if row is not None and not row.deleted:
            plays.append(row.record)
    return {"type": "playbook", "playbook": book.record, "plays": plays, **meta}


def _solid_png(size: int, rgb: tuple[int, int, int]) -> bytes:
    """Minimal solid-color PNG fallback without external imaging deps."""

    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    row = b"\x00" + bytes(rgb) * size
    idat = zlib.compress(row * size)
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


_ASSETS = os.path.join(os.path.dirname(__file__), "assets")


@router.get("/api/s/{slug}/icon.png")
def share_icon(slug: str, size: int = 192) -> Response:
    size = 512 if size >= 512 else 192
    path = os.path.join(_ASSETS, f"icon-{size}.png")
    if os.path.exists(path):
        with open(path, "rb") as fh:
            return Response(content=fh.read(), media_type="image/png")
    return Response(content=_solid_png(size, (234, 88, 12)), media_type="image/png")


@router.get("/api/s/{slug}/manifest.json")
def share_manifest(slug: str, session: Session = Depends(get_session)):
    share = session.get(Share, slug)
    if share is None or not share.active or not share.app_enabled:
        raise HTTPException(404, "Not found")
    title = "Playbook"
    if share.target_type == "playbook":
        book = session.get(Playbook, share.target_id)
        if book:
            title = book.record.get("title") or "Playbook"
    else:
        play = session.get(Play, share.target_id)
        if play:
            title = play.record.get("name") or "Play"
    return {
        "name": title,
        "short_name": title[:12],
        "start_url": f"{FRONTEND_URL}/#/s/{slug}",
        "scope": f"{FRONTEND_URL}/",
        "display": "standalone",
        "background_color": "#09090b",
        "theme_color": "#ea580c",
        "icons": [
            {"src": f"/api/s/{slug}/icon.png?size=192", "sizes": "192x192", "type": "image/png"},
            {"src": f"/api/s/{slug}/icon.png?size=512", "sizes": "512x512", "type": "image/png"},
        ],
    }


class SubscribeBody(BaseModel):
    subscription: dict


@router.post("/api/s/{slug}/subscribe")
def subscribe(
    slug: str,
    body: SubscribeBody,
    session: Session = Depends(get_session),
):
    share = session.get(Share, slug)
    if share is None or not share.active or not share.app_enabled:
        raise HTTPException(404, "Not found")
    endpoint = body.subscription.get("endpoint", "")
    if not endpoint:
        raise HTTPException(400, "Invalid subscription")
    existing = (
        session.query(PushSubscription)
        .filter(PushSubscription.share_slug == slug)
        .all()
    )
    for row in existing:
        if row.subscription.get("endpoint") == endpoint:
            row.subscription = body.subscription
            session.commit()
            return {"ok": True}
    session.add(
        PushSubscription(id=secrets.token_urlsafe(9), share_slug=slug, subscription=body.subscription)
    )
    session.commit()
    return {"ok": True}


# ---------- update notifications (debounced) ----------

_pending: dict[str, threading.Timer] = {}
_lock = threading.Lock()


def _send_for_slug(slug: str) -> None:
    with _lock:
        _pending.pop(slug, None)
    session = SessionLocal()
    try:
        share = session.get(Share, slug)
        if share is None or not share.active or not share.notify_on_update:
            return
        title = "Your playbook was updated"
        if share.target_type == "playbook":
            book = session.get(Playbook, share.target_id)
            if book:
                title = book.record.get("title") or title
        subs = session.query(PushSubscription).filter(PushSubscription.share_slug == slug).all()
        if not subs:
            return
        try:
            from pywebpush import WebPushException, webpush
        except Exception:  # pragma: no cover
            return
        _ensure_vapid()
        payload = json.dumps(
            {"title": title, "body": "The coach made changes. Tap to open.", "url": f"{FRONTEND_URL}/#/s/{slug}"}
        )
        for sub in subs:
            try:
                webpush(
                    subscription_info=sub.subscription,
                    data=payload,
                    vapid_private_key=_VAPID_PRIVATE,
                    vapid_claims={"sub": VAPID_SUB},
                )
            except WebPushException:
                session.delete(sub)  # expired subscription
        session.commit()
    finally:
        session.close()


def schedule_update_notifications(owner_id: str, changed_ids: set[str]) -> None:
    """Debounce a push per affected share after the owner's sync."""
    session = SessionLocal()
    try:
        shares = (
            session.query(Share)
            .filter(Share.owner_id == owner_id, Share.active.is_(True), Share.notify_on_update.is_(True))
            .all()
        )
        affected: list[str] = []
        for share in shares:
            if share.target_id in changed_ids:
                affected.append(share.slug)
                continue
            if share.target_type == "playbook":
                book = session.get(Playbook, share.target_id)
                if book:
                    pids = {
                        e.get("playId")
                        for e in book.record.get("entries", [])
                        if e.get("kind") == "play"
                    }
                    if pids & changed_ids:
                        affected.append(share.slug)
    finally:
        session.close()

    with _lock:
        for slug in affected:
            timer = _pending.get(slug)
            if timer:
                timer.cancel()
            t = threading.Timer(NOTIFY_DEBOUNCE_SECONDS, _send_for_slug, args=[slug])
            t.daemon = True
            _pending[slug] = t
            t.start()

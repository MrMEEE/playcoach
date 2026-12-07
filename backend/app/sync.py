"""Full-state sync with last-write-wins merging per record.

The client posts its records (with updatedAt) plus tombstones; the server
merges and returns the authoritative state. Libraries are small, so a full
exchange keeps conflict handling simple and robust for offline-first use.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .auth import current_user
from .db import Play, Playbook, User, get_session
from .shares import schedule_update_notifications

router = APIRouter(prefix="/api/sync", tags=["sync"])


class SyncRequest(BaseModel):
    plays: list[dict] = []
    playbooks: list[dict] = []
    deleted_plays: dict[str, float] = {}  # id -> deletion time (ms)
    deleted_playbooks: dict[str, float] = {}


class SyncResponse(BaseModel):
    plays: list[dict]
    playbooks: list[dict]
    deleted_plays: list[str]
    deleted_playbooks: list[str]


def _merge(
    session: Session,
    model: type[Play] | type[Playbook],
    owner_id: str,
    incoming: list[dict],
    tombstones: dict[str, float],
) -> tuple[list[dict], list[str]]:
    rows = {r.id: r for r in session.query(model).filter(model.owner_id == owner_id).all()}

    for rec in incoming:
        rid = rec.get("id")
        updated = float(rec.get("updatedAt", 0))
        if not rid:
            continue
        row = rows.get(rid)
        if row is None:
            row = model(id=rid, owner_id=owner_id, record=rec, updated_at=updated, deleted=False)
            session.add(row)
            rows[rid] = row
        elif updated > row.updated_at:
            row.record = rec
            row.updated_at = updated
            row.deleted = False

    for rid, when in tombstones.items():
        row = rows.get(rid)
        if row is None:
            row = model(id=rid, owner_id=owner_id, record={}, updated_at=float(when), deleted=True)
            session.add(row)
            rows[rid] = row
        elif float(when) >= row.updated_at:
            row.deleted = True
            row.updated_at = float(when)

    alive = [r.record for r in rows.values() if not r.deleted]
    dead = [r.id for r in rows.values() if r.deleted]
    return alive, dead


@router.post("", response_model=SyncResponse)
def sync(
    body: SyncRequest,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
) -> SyncResponse:
    plays, dead_plays = _merge(session, Play, user.id, body.plays, body.deleted_plays)
    playbooks, dead_books = _merge(session, Playbook, user.id, body.playbooks, body.deleted_playbooks)
    session.commit()

    changed_ids = {r.get("id") for r in body.plays} | {r.get("id") for r in body.playbooks}
    if changed_ids:
        schedule_update_notifications(user.id, changed_ids)

    return SyncResponse(
        plays=plays,
        playbooks=playbooks,
        deleted_plays=dead_plays,
        deleted_playbooks=dead_books,
    )

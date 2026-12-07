"""Database setup and models. SQLite by default, DATABASE_URL for Postgres."""

from __future__ import annotations

import os
import time

from sqlalchemy import JSON, Boolean, Float, ForeignKey, String, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

DATABASE_URL = os.environ.get("DATABASE_URL", "sqlite:///./playcoach.db")

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {},
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def now_ms() -> float:
    return time.time() * 1000


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String, primary_key=True)
    email: Mapped[str] = mapped_column(String, unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String)
    username: Mapped[str] = mapped_column(String, default="")
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    verify_token: Mapped[str | None] = mapped_column(String, nullable=True)
    reset_token: Mapped[str | None] = mapped_column(String, nullable=True)
    reset_expires: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_at: Mapped[float] = mapped_column(Float, default=now_ms)


class Play(Base):
    __tablename__ = "plays"

    id: Mapped[str] = mapped_column(String, primary_key=True)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    record: Mapped[dict] = mapped_column(JSON)
    updated_at: Mapped[float] = mapped_column(Float, index=True)
    deleted: Mapped[bool] = mapped_column(Boolean, default=False)


class Playbook(Base):
    __tablename__ = "playbooks"

    id: Mapped[str] = mapped_column(String, primary_key=True)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    record: Mapped[dict] = mapped_column(JSON)
    updated_at: Mapped[float] = mapped_column(Float, index=True)
    deleted: Mapped[bool] = mapped_column(Boolean, default=False)


class Share(Base):
    __tablename__ = "shares"

    slug: Mapped[str] = mapped_column(String, primary_key=True)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    target_type: Mapped[str] = mapped_column(String)  # "play" | "playbook"
    target_id: Mapped[str] = mapped_column(String, index=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    password_hash: Mapped[str | None] = mapped_column(String, nullable=True)
    app_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    notify_on_update: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[float] = mapped_column(Float, default=now_ms)


class PushSubscription(Base):
    __tablename__ = "push_subscriptions"

    id: Mapped[str] = mapped_column(String, primary_key=True)
    share_slug: Mapped[str] = mapped_column(ForeignKey("shares.slug"), index=True)
    subscription: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[float] = mapped_column(Float, default=now_ms)


def init_db() -> None:
    Base.metadata.create_all(engine)
    # lightweight migrations for pre-existing tables
    from sqlalchemy import text

    for ddl in (
        "ALTER TABLE users ADD COLUMN email_verified BOOLEAN DEFAULT FALSE",
        "ALTER TABLE users ADD COLUMN verify_token VARCHAR",
        "ALTER TABLE users ADD COLUMN reset_token VARCHAR",
        "ALTER TABLE users ADD COLUMN reset_expires FLOAT",
    ):
        try:
            with engine.begin() as conn:
                conn.execute(text(ddl))
        except Exception:
            pass  # column already exists


def get_session():
    session: Session = SessionLocal()
    try:
        yield session
    finally:
        session.close()

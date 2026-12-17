from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from sqlmodel import Session, func, select

from app.core.config import settings
from app.models import PDF, UsageEvent, UsageKind, User


def _month_start(now: datetime) -> datetime:
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def _count(session: Session, user_id: int, kind: UsageKind, since: datetime) -> int:
    return session.exec(
        select(func.count())
        .select_from(UsageEvent)
        .where(
            UsageEvent.user_id == user_id,
            UsageEvent.kind == kind,
            UsageEvent.created_at >= since,
        )
    ).one()


def _tokens(session: Session, user_id: int, since: datetime) -> int:
    return session.exec(
        select(func.coalesce(func.sum(UsageEvent.tokens), 0)).where(
            UsageEvent.user_id == user_id,
            UsageEvent.created_at >= since,
        )
    ).one()


def reserve_chat_request(session: Session, user: User) -> UsageEvent | None:
    """Check quotas and reserve a slot, or raise 429. Admin gets no reservation."""
    if user.is_admin:
        return None

    now = datetime.now(UTC)
    session.exec(select(User).where(User.id == user.id).with_for_update()).one()

    if _count(session, user.id, UsageKind.CHAT, now - timedelta(days=1)) >= settings.QUOTA_MESSAGES_PER_DAY:
        session.rollback()
        raise HTTPException(
            status_code=429,
            detail="Daily message limit reached. Try again tomorrow.",
            headers={"Retry-After": "3600"},
        )
    if _count(session, user.id, UsageKind.CHAT, now - timedelta(minutes=1)) >= settings.QUOTA_REQUESTS_PER_MINUTE:
        session.rollback()
        raise HTTPException(
            status_code=429,
            detail="Rate limit reached. Wait a minute and retry.",
            headers={"Retry-After": "60"},
        )
    if _tokens(session, user.id, _month_start(now)) >= settings.QUOTA_TOKENS_PER_MONTH:
        session.rollback()
        raise HTTPException(
            status_code=429,
            detail="Monthly token budget exhausted.",
            headers={"Retry-After": "3600"},
        )

    event = UsageEvent(user_id=user.id, kind=UsageKind.CHAT, tokens=0)
    session.add(event)
    session.commit()
    session.refresh(event)
    return event


def finalize_usage(session: Session, event: UsageEvent | None, tokens: int) -> None:
    if event is not None:
        event.tokens = tokens
        session.add(event)
    session.commit()


def release_usage(session: Session, event: UsageEvent | None) -> None:
    if event is None:
        return
    session.delete(event)
    session.commit()


def enforce_upload_quota(session: Session, user: User, size_bytes: int) -> None:
    if size_bytes > settings.QUOTA_PDF_MB * 1024 * 1024:
        raise HTTPException(
            status_code=413,
            detail=f"PDF exceeds the {settings.QUOTA_PDF_MB} MB limit.",
        )
    if user.is_admin:
        return

    now = datetime.now(UTC)
    if _count(session, user.id, UsageKind.UPLOAD, now - timedelta(minutes=1)) >= settings.QUOTA_REQUESTS_PER_MINUTE:
        raise HTTPException(
            status_code=429,
            detail="Upload rate limit reached. Wait a minute and retry.",
            headers={"Retry-After": "60"},
        )
    pdf_count = session.exec(
        select(func.count()).select_from(PDF).where(PDF.user_id == user.id)
    ).one()
    if pdf_count >= settings.QUOTA_PDFS_PER_USER:
        raise HTTPException(
            status_code=429,
            detail=f"PDF limit reached ({settings.QUOTA_PDFS_PER_USER} per user). Delete one or contact the admin.",
        )


def record_usage(session: Session, user: User, kind: UsageKind, tokens: int = 0) -> None:
    session.add(UsageEvent(user_id=user.id, kind=kind, tokens=tokens))
    session.commit()

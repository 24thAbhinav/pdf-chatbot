from datetime import datetime
from enum import Enum

from sqlmodel import Field, SQLModel

from app.models.base import utcnow


class UsageKind(str, Enum):
    CHAT = "chat"
    UPLOAD = "upload"


class UsageEvent(SQLModel, table=True):
    __tablename__ = "usage_events"

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", index=True, ondelete="CASCADE")
    kind: UsageKind
    tokens: int = Field(default=0)
    created_at: datetime = Field(default_factory=utcnow)

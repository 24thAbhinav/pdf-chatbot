from datetime import datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import Column, LargeBinary, Text
from sqlmodel import Field, SQLModel

from app.core.config import settings
from app.models.base import utcnow


class PDF(SQLModel, table=True):
    __tablename__ = "pdfs"

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", index=True, ondelete="CASCADE")
    file_name: str
    data: bytes = Field(sa_column=Column(LargeBinary, nullable=False))
    created_at: datetime = Field(default_factory=utcnow)


class Chunk(SQLModel, table=True):
    __tablename__ = "chunks"

    id: int | None = Field(default=None, primary_key=True)
    pdf_id: int = Field(foreign_key="pdfs.id", index=True, ondelete="CASCADE")
    page: int | None = Field(default=None)
    content: str = Field(sa_column=Column(Text, nullable=False))
    embedding: list[float] = Field(
        sa_column=Column(Vector(settings.EMBEDDING_DIMENSIONS), nullable=False)
    )

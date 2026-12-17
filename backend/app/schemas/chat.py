from pydantic import BaseModel


class ChatCreateIn(BaseModel):
    pdf_id: int


class QueryIn(BaseModel):
    query: str

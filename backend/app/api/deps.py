from fastapi import HTTPException
from sqlmodel import Session

from app.models import Chat, PDF, User


def get_owned_pdf(session: Session, pdf_id: int, user: User) -> PDF:
    pdf = session.get(PDF, pdf_id)
    if pdf is None or pdf.user_id != user.id:
        raise HTTPException(status_code=404, detail="PDF not found")
    return pdf


def get_owned_chat(session: Session, chat_id: int, user: User) -> Chat:
    chat = session.get(Chat, chat_id)
    if chat is None or chat.user_id != user.id:
        raise HTTPException(status_code=404, detail="Chat not found")
    return chat

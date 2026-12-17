from typing import Annotated

from fastapi import APIRouter, Body, HTTPException, Path, Query
from sqlmodel import select

from app.api.deps import get_owned_chat, get_owned_pdf
from app.api.responses import success_response
from app.core.database import SessionDep
from app.core.quotas import finalize_usage, release_usage, reserve_chat_request
from app.core.security import CurrentUser
from app.models import Chat, Message, MessageRole
from app.schemas.chat import ChatCreateIn, QueryIn
from app.services.rag import get_rag_answer

router = APIRouter(tags=["chats"])


def _chat_data(chat: Chat) -> dict:
    return {
        "id": chat.id,
        "pdf_id": chat.pdf_id,
        "title": chat.title,
        "created_at": chat.created_at.isoformat() if chat.created_at else None,
    }


@router.post("/chats")
def create_chat(payload: ChatCreateIn, user: CurrentUser, session: SessionDep):
    pdf = get_owned_pdf(session, payload.pdf_id, user)
    chat = Chat(user_id=user.id, pdf_id=pdf.id, title="New chat")
    session.add(chat)
    session.commit()
    session.refresh(chat)
    return success_response("Chat created", _chat_data(chat))


@router.get("/chats")
def list_chats(
    user: CurrentUser,
    session: SessionDep,
    pdf_id: Annotated[int | None, Query()] = None,
):
    statement = select(Chat).where(Chat.user_id == user.id)
    if pdf_id is not None:
        statement = statement.where(Chat.pdf_id == pdf_id)
    chats = session.exec(statement.order_by(Chat.created_at.desc())).all()
    return success_response("Chats fetched successfully", {"chats": [_chat_data(c) for c in chats]})


@router.get("/chats/{chat_id}/messages")
def get_chat_messages(
    chat_id: Annotated[int, Path(gt=0)], user: CurrentUser, session: SessionDep
):
    chat = get_owned_chat(session, chat_id, user)
    messages = session.exec(
        select(Message).where(Message.chat_id == chat.id).order_by(Message.created_at)
    ).all()
    message_data = [
        {
            "id": m.id,
            "role": m.role.value if hasattr(m.role, "value") else str(m.role),
            "content": m.content,
            "created_at": m.created_at.isoformat() if m.created_at else None,
        }
        for m in messages
    ]
    return success_response("Previous Chats Loaded", {"messages": message_data})


@router.post("/chats/{chat_id}/messages")
def send_chat_message(
    chat_id: Annotated[int, Path(gt=0)],
    payload: Annotated[QueryIn, Body()],
    user: CurrentUser,
    session: SessionDep,
):
    query = payload.query.strip()
    if not query:
        raise HTTPException(status_code=400, detail="Query must not be empty")

    chat = get_owned_chat(session, chat_id, user)
    pdf = get_owned_pdf(session, chat.pdf_id, user)
    reservation = reserve_chat_request(session, user)

    try:
        history = list(reversed(session.exec(
            select(Message)
            .where(Message.chat_id == chat.id)
            .order_by(Message.created_at.desc())
            .limit(10)
        ).all()))
        answer, tokens = get_rag_answer(session, pdf.id, query, history)
    except HTTPException:
        release_usage(session, reservation)
        raise
    except Exception as exc:
        release_usage(session, reservation)
        raise HTTPException(status_code=502, detail=f"Model request failed: {exc}")

    session.add(Message(chat_id=chat.id, role=MessageRole.USER, content=query))
    session.add(Message(chat_id=chat.id, role=MessageRole.ASSISTANT, content=answer))
    if chat.title == "New chat":
        chat.title = query[:60]
        session.add(chat)
        session.flush()
    finalize_usage(session, reservation, tokens)

    return success_response("Answer generated", {"answer": answer, "tokens_used": tokens})

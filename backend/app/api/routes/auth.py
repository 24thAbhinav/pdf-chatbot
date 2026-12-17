from fastapi import APIRouter, HTTPException
from sqlmodel import select

from app.api.responses import success_response
from app.core.database import SessionDep
from app.core.security import CurrentUser, create_access_token, hash_password, verify_password
from app.models import User
from app.schemas.auth import LoginIn, RegisterIn

router = APIRouter(tags=["auth"])


def _user_data(user: User) -> dict:
    return {"id": user.id, "email": user.email, "is_admin": user.is_admin}


@router.post("/auth/register")
def register(payload: RegisterIn, session: SessionDep):
    email = payload.email.strip().lower()
    if "@" not in email:
        raise HTTPException(status_code=400, detail="Invalid email address")
    if len(payload.password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
    if session.exec(select(User).where(User.email == email)).first() is not None:
        raise HTTPException(status_code=409, detail="Email already registered")

    user = User(email=email, password_hash=hash_password(payload.password))
    session.add(user)
    session.commit()
    session.refresh(user)
    return success_response(
        "Registered", {"token": create_access_token(user.id), "user": _user_data(user)}
    )


@router.post("/auth/login")
def login(payload: LoginIn, session: SessionDep):
    user = session.exec(select(User).where(User.email == payload.email.strip().lower())).first()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return success_response(
        "Logged in", {"token": create_access_token(user.id), "user": _user_data(user)}
    )


@router.get("/me")
def me(user: CurrentUser):
    return success_response("Current user", _user_data(user))

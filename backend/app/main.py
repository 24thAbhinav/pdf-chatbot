from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.responses import success_response
from app.api.routes import auth, chats, pdfs
from app.core.config import settings
from app.core.database import create_db_and_tables
from app.core.security import seed_admin


@asynccontextmanager
async def lifespan(app: FastAPI):
    create_db_and_tables()
    seed_admin()
    yield


app = FastAPI(lifespan=lifespan)

_origins = settings.cors_origins_list
_allow_all = "*" in _origins

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if _allow_all else _origins,
    allow_credentials=not _allow_all,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    detail = exc.detail
    data = None
    if isinstance(detail, dict):
        data = detail.get("data")
        detail = detail.get("message", "Request failed")
    return JSONResponse(
        status_code=exc.status_code,
        content={"success": False, "message": detail, "data": data},
        headers=exc.headers,
    )


@app.get("/health")
async def health():
    return success_response("Running successfully")


app.include_router(auth.router)
app.include_router(pdfs.router)
app.include_router(chats.router)

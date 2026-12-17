from typing import Annotated

from fastapi import APIRouter, File, HTTPException, UploadFile
from sqlmodel import Session, select

from app.api.responses import success_response
from app.core.database import SessionDep
from app.core.quotas import enforce_upload_quota, record_usage
from app.core.security import CurrentUser
from app.models import PDF, UsageKind
from app.services.rag import ingest_pdf

router = APIRouter(tags=["pdfs"])


@router.get("/pdfs")
def get_all_pdfs(user: CurrentUser, session: SessionDep):
    pdfs = session.exec(
        select(PDF).where(PDF.user_id == user.id).order_by(PDF.created_at.desc())
    ).all()
    pdf_data = [
        {
            "id": p.id,
            "file_name": p.file_name,
            "created_at": p.created_at.isoformat() if p.created_at else None,
        }
        for p in pdfs
    ]
    return success_response("PDFs fetched successfully", {"pdfs": pdf_data})


@router.post("/upload")
async def upload_file(
    pdf: Annotated[UploadFile, File()],
    user: CurrentUser,
    session: SessionDep,
):
    if not pdf.filename or not pdf.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are allowed.")

    data = await pdf.read()
    enforce_upload_quota(session, user, len(data))

    pdf_record = PDF(user_id=user.id, file_name=pdf.filename, data=data)
    session.add(pdf_record)
    session.commit()
    session.refresh(pdf_record)

    try:
        ingest_pdf(session, pdf_record.id, data)
    except ValueError as exc:
        _delete_pdf(session, pdf_record.id)
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        _delete_pdf(session, pdf_record.id)
        raise HTTPException(status_code=502, detail=f"Failed to index PDF: {exc}")

    record_usage(session, user, UsageKind.UPLOAD)
    return success_response(
        "File uploaded successfully", {"filename": pdf_record.file_name, "id": pdf_record.id}
    )


def _delete_pdf(session: Session, pdf_id: int) -> None:
    session.rollback()
    pdf_record = session.get(PDF, pdf_id)
    if pdf_record is not None:
        session.delete(pdf_record)
        session.commit()

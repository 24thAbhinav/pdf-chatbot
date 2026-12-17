from io import BytesIO

from langchain_text_splitters import RecursiveCharacterTextSplitter
from pypdf import PdfReader
from sqlmodel import Session, select

from app.services.llm import chat_completion, embed_texts
from app.models import Chunk, Message

SYSTEM_PROMPT = (
    "You are a helpful assistant answering questions about a PDF document. "
    "Use the following context extracted from the document to answer the user's question. "
    "If the answer is not contained in the context, say so honestly.\n\n"
    "Context:\n{context}"
)


def extract_pages(data: bytes) -> list[tuple[int, str]]:
    reader = PdfReader(BytesIO(data))
    return [(number, page.extract_text() or "") for number, page in enumerate(reader.pages, start=1)]


def split_pages(pages: list[tuple[int, str]]) -> list[dict]:
    splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=200)
    pieces: list[dict] = []
    for page_number, text in pages:
        for piece in splitter.split_text(text):
            if piece.strip():
                pieces.append({"page": page_number, "content": piece})
    return pieces


def ingest_pdf(session: Session, pdf_id: int, data: bytes) -> int:
    pieces = split_pages(extract_pages(data))
    if not pieces:
        raise ValueError("No extractable text found in PDF")

    vectors = embed_texts([piece["content"] for piece in pieces])
    session.add_all([
        Chunk(pdf_id=pdf_id, page=piece["page"], content=piece["content"], embedding=vector)
        for piece, vector in zip(pieces, vectors)
    ])
    session.commit()
    return len(pieces)


def retrieve(session: Session, pdf_id: int, query: str, k: int = 4) -> list[str]:
    query_vector = embed_texts([query])[0]
    statement = (
        select(Chunk.content)
        .where(Chunk.pdf_id == pdf_id)
        .order_by(Chunk.embedding.cosine_distance(query_vector))
        .limit(k)
    )
    return list(session.exec(statement).all())


def get_rag_answer(
    session: Session, pdf_id: int, query: str, history: list[Message]
) -> tuple[str, int]:
    context = "\n\n".join(retrieve(session, pdf_id, query))

    messages: list[dict[str, str]] = [
        {"role": "system", "content": SYSTEM_PROMPT.format(context=context)}
    ]
    for message in history:
        messages.append({"role": message.role.value, "content": message.content})
    messages.append({"role": "user", "content": query})

    return chat_completion(messages)

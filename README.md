# DocuChat — Local RAG PDF Chatbot

> **Note**: This is an educational and learning project built to explore and demonstrate end-to-end **Retrieval-Augmented Generation (RAG)** using local models, relational persistence, vector databases, and modern full-stack web technologies.

---

## Table of Contents

- [Overview](#overview)
  - [Key Architecture & Features](#key-architecture--features)
- [Architecture & Pipeline Diagrams](#architecture--pipeline-diagrams)
  - [1. Upload & Ingestion Pipeline (POST /upload)](#1-upload--ingestion-pipeline-post-upload)
  - [2. Query & Chat Pipeline (POST /chat)](#2-query--chat-pipeline-post-chat)
  - [Disk Storage Paths & Directory Layout](#disk-storage-paths--directory-layout)
- [Tech Stack](#tech-stack)
- [Prerequisites](#prerequisites)
- [Step-by-Step Installation & Setup](#step-by-step-installation--setup)
  - [1. Database Setup (PostgreSQL)](#1-database-setup-postgresql)
  - [2. Ollama LLM Setup](#2-ollama-llm-setup)
  - [3. Backend Setup](#3-backend-setup)
  - [4. Frontend Setup](#4-frontend-setup)
- [Project Structure](#project-structure)
- [API Endpoints](#api-endpoints)
- [Standard Response Format](#standard-response-format)
- [License](#license)

---

## Overview

**DocuChat** allows users to upload PDF documents and engage in context-aware conversations with them. It indexes documents locally into dedicated FAISS vector stores, stores conversation histories and metadata in PostgreSQL, and generates responses completely offline using local embeddings and Ollama.

### Key Architecture & Features

- **Zero-Cloud / 100% Local Inference**:
  - Embeddings: `sentence-transformers/all-MiniLM-L6-v2`
  - LLM: `gemma2:2b` via [Ollama](https://ollama.com)
- **RAG Pipeline (LangChain + FAISS)**:
  - **Upload Time (Ingestion)**: Extract pages via `PyPDFLoader` -> Chunk with `RecursiveCharacterTextSplitter` (1000 char size, 200 overlap) -> Embed and persist vector index per PDF ID into `vectorstores/<id>/`.
  - **Query Time (Retrieval)**: Load persisted vector store -> Fetch top-4 relevant chunks -> Inject conversation history (last 10 messages) + document context into system prompt -> Generate response.
- **Relational Database (SQLModel + PostgreSQL)**:
  - Stores `PDF` records (id, filename, file path, timestamp).
  - Stores `Message` chat history (`role: user | assistant`, content, timestamps, foreign key relationship).
- **Modern 2-Column UI (React + TypeScript + Vite)**:
  - Left panel: list of uploaded PDF documents with click-to-chat routing.
  - Right panel: drag-and-drop PDF uploader with progress state.
  - Chat interface: conversation history, optimistic rendering, typing animation, and back navigation.

---

## Architecture & Pipeline Diagrams

### 1. Upload & Ingestion Pipeline (`POST /upload`)

The ingestion pipeline executes **once per uploaded PDF**. Instead of re-embedding the document on every query, the PDF is processed and stored on disk indexed by its unique database ID.

```mermaid
flowchart TD
    Client([Client / Frontend]) -->|1. Upload PDF multipart form| UploadRoute["POST /upload"]
    
    subgraph DatabasePhase ["1. Two-Phase Database Insert & ID Generation"]
        UploadRoute -->|2. Store metadata without file path to obtain auto-generated ID| SaveDB["save_pdf_to_db(pdf, session)"]
        SaveDB -->|Generates primary key ID| PDFRecord[("PostgreSQL: PDF (id, file_name, file_path='')")]
        PDFRecord -->|3. Construct file path using generated ID: uploads/ID.pdf| GetPath["get_pdf_path(pdf_id)"]
        GetPath -->|4. Update database record with generated file_path| UpdateDB["update_pdf_file_path(pdf_record, file_path, session)"]
        UpdateDB --> UpdatedDB[("PostgreSQL: Updated PDF with file_path")]
    end
    
    subgraph DiskPhase ["2. File System Persistence"]
        UpdatedDB -->|5. Write raw bytes to disk using new ID-based path| WriteDisk["save_pdf_to_disk(file_path, pdf)"]
        WriteDisk --> RawFile[("Disk: backend/uploads/ID.pdf")]
    end
    
    subgraph IngestionPhase ["3. LangChain Ingestion & Vector Indexing"]
        RawFile -->|6. Load document from disk path| PyPDF["PyPDFLoader(file_path)"]
        PyPDF -->|7. Split into chunks| Splitter["RecursiveCharacterTextSplitter(1000, 200)"]
        Splitter -->|8. Generate embeddings| Embeddings["sentence-transformers/all-MiniLM-L6-v2"]
        Embeddings -->|9. Build FAISS index| VectorStore["FAISS.from_documents(chunks, embeddings)"]
        VectorStore -->|10. Persist vector index to disk| SaveFAISS["save_local('vectorstores/ID')"]
        SaveFAISS --> FAISSFiles[("Disk: backend/vectorstores/ID/<br/>index.faiss & index.pkl")]
    end
    
    FAISSFiles -->|11. Return JSON response| Response(["200 OK: Success Envelope with ID & Filename"])
```

---

### 2. Query & Chat Pipeline (`POST /chat?id=<pdf_id>`)

When a user asks a question, the query pipeline loads the pre-built FAISS index for that PDF, retrieves the most relevant chunks, appends conversation history from PostgreSQL, and streams the prompt to the local LLM.

```mermaid
flowchart TD
    Client([Client / Frontend]) -->|1. POST /chat?id=ID with query| ChatRoute["POST /chat"]
    
    subgraph ValidationAndHistory ["1. Verification & History Fetch"]
        ChatRoute -->|2. Verify PDF exists| CheckPDF[("PostgreSQL: Check PDF by ID")]
        CheckPDF -->|3. Fetch last 10 messages| FetchHistory[("PostgreSQL: Query Messages (ORDER BY created_at DESC LIMIT 10)")]
        FetchHistory --> Reorder["Reverse to chronological order"]
    end
    
    subgraph RetrievalPhase ["2. Vector Retrieval"]
        ChatRoute -->|4. Load FAISS store| LoadStore["load_vectorstore(pdf_id)"]
        LoadStore -->|Read from disk| FAISSDir[("Disk: backend/vectorstores/ID/")]
        FAISSDir --> Retriever["store.as_retriever(k=4).invoke(query)"]
        Retriever --> Context["Extracted Top-4 PDF Page Chunks"]
    end
    
    subgraph PromptAndInference ["3. Prompt Construction & Local LLM"]
        Context --> SysPrompt["SystemMessage(Instructions + Context)"]
        Reorder --> HistoryMsgs["HumanMessage / AIMessage list"]
        ChatRoute --> UserQuery["HumanMessage(Current query)"]
        
        SysPrompt --> FullPrompt["Combined Messages Payload"]
        HistoryMsgs --> FullPrompt
        UserQuery --> FullPrompt
        FullPrompt --> OllamaLLM["ChatOllama(model='gemma2:2b')"]
        OllamaLLM --> Answer["Generated Assistant Response"]
    end
    
    subgraph Persistence ["4. Database Logging"]
        Answer --> SaveUser["Save User Message to DB"]
        Answer --> SaveAI["Save Assistant Message to DB"]
        SaveUser --> CommitDB[("PostgreSQL: message table")]
        SaveAI --> CommitDB
    end
    
    CommitDB -->|5. Return response| Success(["200 OK: Success Envelope with Answer"])
```

---

### Disk Storage Paths & Directory Layout

All user-uploaded files and their corresponding FAISS vector stores are isolated on disk by the unique database `pdf_id`:

```
backend/
├── uploads/
│   ├── 1.pdf                     # Raw PDF file stored by database ID (pdf_id = 1)
│   ├── 2.pdf                     # Raw PDF file stored by database ID (pdf_id = 2)
│   └── .gitkeep
└── vectorstores/
    ├── 1/                        # Isolated FAISS vector store for PDF ID = 1
    │   ├── index.faiss           # Serialized FAISS vector embeddings index
    │   └── index.pkl             # Document metadata and chunk store
    └── 2/                        # Isolated FAISS vector store for PDF ID = 2
        ├── index.faiss
        └── index.pkl
```

- **Original Filename**: Preserved in the PostgreSQL `pdf.file_name` column for user display.
- **Disk File Path**: Stored in the PostgreSQL `pdf.file_path` column pointing directly to `uploads/{pdf_id}.pdf`.
- **Vector Index Path**: Resolved dynamically via `vectorstores/{pdf_id}/`.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Backend Framework** | [FastAPI](https://fastapi.tiangolo.com/) + [uvicorn](https://www.uvicorn.org/) |
| **ORM / Database** | [SQLModel](https://sqlmodel.tiangolo.com/) + [PostgreSQL](https://www.postgresql.org/) (`psycopg2`) |
| **Package / Environment Manager** | [uv](https://docs.astral.sh/uv/) |
| **RAG & Vector Search** | [LangChain](https://www.langchain.com/) + [FAISS](https://github.com/facebookresearch/faiss) (`faiss-cpu`) |
| **Embeddings** | [HuggingFace / Sentence-Transformers](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) |
| **Local LLM** | [Ollama](https://ollama.com/) running `gemma2:2b` |
| **Frontend** | [React 19](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/) + [Vite](https://vitejs.dev/) + [Lucide Icons](https://lucide.dev/) |

---

## Prerequisites

Before running the project, ensure you have the following installed on your machine:

1. **Python** (>= 3.11) & [`uv`](https://docs.astral.sh/uv/getting-started/installation/):
   ```bash
   # Install uv (macOS / Linux)
   curl -LsSf https://astral.sh/uv/install.sh | sh
   ```
2. **Node.js** (>= 18) & `npm`:
   ```bash
   node --version
   npm --version
   ```
3. **PostgreSQL** (running locally on port `5432`) with the **pgvector** extension:
   ```bash
   # macOS (Homebrew)
   brew install postgresql@16
   brew services start postgresql@16
   brew install pgvector   # or build it for your Postgres version
   ```
4. **OpenCode Console** account for model inference:
   - Sign in at [opencode.ai/console](https://opencode.ai/console) and create an API key.

---

## Step-by-Step Installation & Setup

### 1. Database Setup (PostgreSQL)

Create the PostgreSQL database named `pdf_chatbot`:

```bash
# Create database via CLI
createdb pdf_chatbot

# Or using psql
psql -c "CREATE DATABASE pdf_chatbot;"
```

---

### 2. Model Inference Setup (OpenCode Console)

Create an API key in the [OpenCode Console](https://opencode.ai/console) and put it in `backend/.env` as `OPENCODE_API_KEY`. Chat and embedding requests go to the Console's OpenAI-compatible endpoints (`https://opencode.ai/inference/openai/v1`).

---

### 3. Backend Setup

Navigate to the `backend` directory and configure the environment:

```bash
cd backend

# Create your .env file from the template
cp .env.example .env
```

Edit `.env` with your PostgreSQL credentials, your `OPENCODE_API_KEY`, a `JWT_SECRET`, and the admin account:
```env
DATABASE_URL=postgresql+psycopg2://<your-username>:<your-password>@localhost:5432/pdf_chatbot
OPENCODE_API_KEY=sk-...
JWT_SECRET=<long-random-string>
ADMIN_EMAIL=you@example.com
ADMIN_PASSWORD=<your-admin-password>
```

See `backend/.env.example` for every option (quota limits, CORS origins, model names).

Install backend dependencies and run the server:

```bash
# Run server with auto-reload (tables will be created automatically on first run)
uv run uvicorn app.main:app --reload
```

The API will be live at `http://127.0.0.1:8000`.

---

### 4. Frontend Setup

In a separate terminal window, navigate to the `frontend` directory:

```bash
cd frontend

# Install dependencies
npm install

# Start development server
npm run dev
```

The application will be accessible at **`http://localhost:5173`**.

---

## Project Structure

```
pdf-chatbot/
├── README.md               # Project documentation & architecture diagrams
├── backend/
│   ├── app/
│   │   ├── main.py         # FastAPI app, middleware, exception handling
│   │   ├── api/
│   │   │   ├── deps.py     # Ownership-checked resource lookups
│   │   │   ├── responses.py
│   │   │   └── routes/     # auth.py, pdfs.py, chats.py
│   │   ├── core/
│   │   │   ├── config.py   # Environment-driven settings
│   │   │   ├── database.py # DB engine, pgvector setup & session dependency
│   │   │   ├── quotas.py   # Per-user usage limits (admin bypass)
│   │   │   └── security.py # Password hashing, JWT, current-user dependency, admin seeding
│   │   ├── models/        # SQLModel schemas (user, document, chat, usage)
│   │   ├── schemas/       # Request payload models
│   │   └── services/      # llm.py (Console client), rag.py (ingest/retrieve)
│   ├── tests/              # pytest suite
│   ├── pyproject.toml      # Backend dependencies
│   ├── Dockerfile          # Backend container image
│   └── .env.example        # Environment variables template
└── frontend/
    ├── src/
    │   ├── App.tsx         # View routing (login → home → chats → chat)
    │   ├── api.ts          # Axios instance with auth token handling
    │   ├── auth.tsx        # Auth provider
    │   ├── components/     # Login, Home, Chats, Chat views
    │   ├── App.css         # Dark theme & component styling
    │   └── main.tsx        # React entrypoint
    ├── package.json        # Frontend dependencies
    └── vite.config.ts      # Vite configuration
```

---

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Health check endpoint |
| `POST` | `/auth/register` | Create an account, returns a JWT |
| `POST` | `/auth/login` | Log in, returns a JWT |
| `GET` | `/me` | Current user |
| `GET` | `/pdfs` | List the current user's PDFs, newest first |
| `POST` | `/upload` | Upload & index a PDF (`multipart/form-data`, quota-checked) |
| `POST` | `/chats` | Create a chat for a PDF (`{pdf_id}`) |
| `GET` | `/chats?pdf_id=` | List the current user's chats |
| `GET` | `/chats/{id}/messages` | Fetch a chat's message history |
| `POST` | `/chats/{id}/messages` | Ask a question (`{query}`), quota-checked |

All routes except `/health`, `/auth/*` require `Authorization: Bearer <token>`.

---

## Standard Response Format

All API responses follow a uniform envelope format:

```json
{
  "success": true,
  "message": "Operation description",
  "data": { ... }
}
```

---

## Deployment (public URL)

1. **Database** → create a Neon (or Supabase/any) Postgres and run `CREATE EXTENSION IF NOT EXISTS vector;`. Set `DATABASE_URL`.
2. **Backend** → deploy `backend/` to Render/Railway/Fly with the included `Dockerfile`. No volume is needed: PDFs, chunks and chats all live in Postgres. Set every variable from `.env.example`, especially `OPENCODE_API_KEY`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `CORS_ORIGINS=https://<your-frontend-domain>`.
3. **Frontend** → deploy `frontend/` to Vercel/Netlify with `VITE_API_URL=https://<your-backend-domain>`.
4. Share the frontend URL; users sign up themselves, and the admin account has unlimited quotas.

Per-user limits (`QUOTA_*`) protect your inference credits; admins are exempt.

---

## License

This project is open-source and intended for educational and experimentation purposes.

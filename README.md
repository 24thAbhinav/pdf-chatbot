# DocuChat — Multi-User RAG PDF Chatbot

> **Note**: This is an educational and learning project built to explore and demonstrate end-to-end **Retrieval-Augmented Generation (RAG)** with multi-user accounts, relational persistence, vector search in PostgreSQL, and modern full-stack web technologies.

---

## Table of Contents

- [Overview](#overview)
  - [Key Architecture & Features](#key-architecture--features)
- [Architecture & Pipeline Diagrams](#architecture--pipeline-diagrams)
  - [1. Upload & Ingestion Pipeline (POST /upload)](#1-upload--ingestion-pipeline-post-upload)
  - [2. Query & Chat Pipeline (POST /chats/{id}/messages)](#2-query--chat-pipeline-post-chatsidmessages)
- [Tech Stack](#tech-stack)
- [Prerequisites](#prerequisites)
- [Step-by-Step Installation & Setup](#step-by-step-installation--setup)
  - [1. Database Setup (PostgreSQL)](#1-database-setup-postgresql)
  - [2. Model Inference Setup (OpenCode Console)](#2-model-inference-setup-opencode-console)
  - [3. Backend Setup](#3-backend-setup)
  - [4. Frontend Setup](#4-frontend-setup)
- [Project Structure](#project-structure)
- [API Endpoints](#api-endpoints)
- [Standard Response Format](#standard-response-format)
- [Deployment](#deployment-public-url)
- [License](#license)

---

## Overview

**DocuChat** lets users create an account, upload PDF documents, and hold multiple conversations about each one. PDF bytes, text chunks and their embeddings all live in PostgreSQL (with `pgvector`), chats and per-user usage are stored relationally, and answers are generated through the **OpenCode Console** inference API (OpenAI-compatible chat + embeddings).

### Key Architecture & Features

- **Multi-user accounts (JWT auth)**:
  - Register/login with hashed passwords (Argon2).
  - Every PDF, chat and message is scoped to its owner; foreign resources return `404`.
  - The admin account (seeded from env) bypasses all quotas.
- **RAG pipeline (pgvector)**:
  - **Upload time (Ingestion)**: Extract pages with `pypdf` -> chunk with `RecursiveCharacterTextSplitter` (1000 chars, 200 overlap) -> embed via the Console embeddings API -> store chunks with `vector(1536)` embeddings in Postgres (HNSW index, cosine distance).
  - **Query time (Retrieval)**: Embed the question -> fetch top-4 chunks for that PDF (`ORDER BY embedding <=> query`) -> inject the last 10 messages + document context into the prompt -> generate the answer.
- **Relational database (SQLModel + PostgreSQL)**:
  - `users`, `pdfs` (raw bytes included), `chunks`, `chats`, `messages`, `usage_events`.
- **Per-user quotas (admin unlimited)**:
  - PDF count/size, messages per day, tokens per month, requests per minute.
  - Enforced with a user-row lock and reserved usage rows; over-limit requests get `429`.
- **Stateless backend**: no disk writes, no attached volume - all state is in Postgres, so it deploys anywhere.
- **Modern UI (React + TypeScript + Vite)**:
  - Login/register, document dashboard with drag-and-drop upload, chats-per-document list, and a chat view with history, optimistic rendering and typing animation.

---

## Architecture & Pipeline Diagrams

### 1. Upload & Ingestion Pipeline (`POST /upload`)

The ingestion pipeline runs **once per uploaded PDF**. The file is stored in Postgres and chunked/embedded at upload time, so queries never re-embed the document.

```mermaid
flowchart TD
    Client([Client / Frontend]) -->|1. Upload PDF multipart + JWT| UploadRoute["POST /upload"]

    subgraph AuthAndQuota ["1. Auth & Quota Check"]
        UploadRoute -->|2. Validate token| Auth["get_current_user"]
        Auth -->|3. Count PDFs, file size, rate| Quotas["enforce_upload_quota"]
    end

    subgraph DatabasePhase ["2. Single Database Insert"]
        Quotas -->|4. Insert row with raw bytes| PDFRow[("PostgreSQL: pdfs<br/>(id, user_id, file_name, data)")]
        PDFRow -->|Generates primary key ID| GetChunks["ingest_pdf(session, pdf_id, data)"]
    end

    subgraph IngestionPhase ["3. Ingestion & Vector Indexing"]
        GetChunks -->|5. Extract pages| PyPDF["pypdf PdfReader (in memory)"]
        PyPDF -->|6. Split into chunks| Splitter["RecursiveCharacterTextSplitter(1000, 200)"]
        Splitter -->|7. Embed in batches| Embeddings["OpenCode Console /embeddings<br/>text-embedding-3-small"]
        Embeddings -->|8. Insert chunks| Chunks[("PostgreSQL: chunks<br/>(pdf_id, page, content, embedding vector(1536))")]
    end

    Chunks -->|9. Record usage event| Usage[("PostgreSQL: usage_events")]
    Usage -->|10. Return JSON response| Response(["200 OK: Success Envelope with ID & Filename"])
```

---

### 2. Query & Chat Pipeline (`POST /chats/{id}/messages`)

When a user asks a question, the backend checks ownership and quotas, retrieves the most relevant chunks for that PDF straight from Postgres, and calls the Console chat API with the conversation history.

```mermaid
flowchart TD
    Client([Client / Frontend]) -->|1. POST /chats/ID/messages| ChatRoute["POST /chats/{id}/messages"]

    subgraph ValidationAndQuota ["1. Ownership & Quota"]
        ChatRoute -->|2. Verify chat and PDF belong to user| Owned[("PostgreSQL: chats + pdfs")]
        Owned -->|3. Lock user row, check limits, reserve slot| Reserve["reserve_chat_request"]
    end

    subgraph RetrievalPhase ["2. Vector Retrieval"]
        Reserve -->|4. Embed the query| QEmbed["OpenCode Console /embeddings"]
        QEmbed -->|5. Top-4 nearest chunks of this PDF| Retrieve["SELECT content FROM chunks<br/>WHERE pdf_id = :id<br/>ORDER BY embedding <=> :query LIMIT 4"]
    end

    subgraph PromptAndInference ["3. Prompt Construction & Inference"]
        Retrieve --> Context["Extracted Top-4 Chunks"]
        Reserve -->|6. Last 10 messages| History[("PostgreSQL: messages")]
        Context --> FullPrompt["System prompt + context + history + query"]
        History --> FullPrompt
        FullPrompt --> ChatAPI["OpenCode Console /chat/completions"]
        ChatAPI --> Answer["Assistant answer + token usage"]
    end

    subgraph Persistence ["4. Database Logging"]
        Answer --> SaveMessages[("PostgreSQL: user + assistant messages")]
        Answer --> SaveTokens[("PostgreSQL: usage_events (tokens)")]
    end

    SaveTokens -->|7. Return response| Success(["200 OK: Success Envelope with Answer"])
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Backend Framework** | [FastAPI](https://fastapi.tiangolo.com/) + [uvicorn](https://www.uvicorn.org/) |
| **ORM / Database** | [SQLModel](https://sqlmodel.tiangolo.com/) + [PostgreSQL](https://www.postgresql.org/) (`psycopg2`) |
| **Vector Search** | [pgvector](https://github.com/pgvector/pgvector) (HNSW, cosine distance) |
| **Auth** | JWT ([PyJWT](https://pyjwt.readthedocs.io/)) + Argon2 hashing ([pwdlib](https://github.com/frankie567/pwdlib)) |
| **Model Inference** | [OpenCode Console](https://opencode.ai/console) (OpenAI-compatible chat + embeddings) |
| **Package / Environment Manager** | [uv](https://docs.astral.sh/uv/) |
| **Frontend** | [React 19](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/) + [Vite](https://vitejs.dev/) + [Lucide Icons](https://lucide.dev/) + [axios](https://axios-http.com/) |
| **Deployment** | [Neon](https://neon.tech/) (Postgres) + [Render](https://render.com/) (API & static site) |

---

## Prerequisites

Before running the project, ensure you have the following installed on your machine:

1. **Python** (>= 3.12) & [`uv`](https://docs.astral.sh/uv/getting-started/installation/):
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

The `vector` extension, tables and indexes are created automatically on first startup.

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

Run the test suite with:

```bash
uv run pytest
```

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
├── render.yaml             # Render Blueprint (API + static site)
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
│   ├── tests/             # pytest suite
│   ├── pyproject.toml     # Backend dependencies
│   ├── Dockerfile         # Backend container image
│   └── .env.example       # Environment variables template
└── frontend/
    ├── src/
    │   ├── App.tsx        # View routing (login → home → chats → chat)
    │   ├── api.ts         # Axios instance with auth token handling
    │   ├── auth.tsx       # Auth provider
    │   ├── components/    # Login, Home, Chats, Chat views
    │   ├── App.css        # Dark theme & component styling
    │   └── main.tsx       # React entrypoint
    ├── package.json       # Frontend dependencies
    └── vite.config.ts     # Vite configuration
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

All routes except `/health` and `/auth/*` require `Authorization: Bearer <token>`.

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
3. **Frontend** → deploy `frontend/` to Vercel/Netlify/Render with `VITE_API_URL=https://<your-backend-domain>`.
4. Share the frontend URL; users sign up themselves, and the admin account has unlimited quotas.

A `render.yaml` Blueprint is included: create a **New → Blueprint** in Render pointing at this repo and fill in the prompted environment variables.

Per-user limits (`QUOTA_*`) protect your inference credits; admins are exempt.

---

## License

This project is open-source and intended for educational and experimentation purposes.

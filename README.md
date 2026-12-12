# NEXORA

**Database-to-Voice Agent Compiler** — *Your data. Your rules. A voice agent in minutes.*

NEXORA turns an existing PostgreSQL, SQLite, or MongoDB database into a verified, read-only phone and chat agent. Instead of writing custom integrations or letting an LLM generate raw SQL at runtime, NEXORA discovers your schema, drafts declarative data-access tool specifications, validates and tests them against real data, waits for human approval, and deploys a voice agent over Twilio and Gemini Live.

---

## How It Works (5-Stage Pipeline)

1. **Connect** — Register a tenant and connect a database using a **read-only** user. NEXORA encrypts credentials (Fernet) and runs a privilege check that refuses write-capable credentials.
2. **Discover** — Introspects tables/collections, samples data with **PII masking** before any LLM call, infers relationships via name similarity and value overlap (even without foreign keys), and flags uncertain inferences or status codes for human confirmation.
3. **Generate & Verify** — Synthesizes declarative JSON `ToolSpec` definitions (never executable code), validates them statically with `sqlglot` (`SELECT`-only, table/field allowlists, mandatory `LIMIT`), runs automated tests against live data, and queues them for **Approve / Edit / Reject** review.
4. **Deploy** — Publishes a versioned **Agent Blueprint** (system prompt + approved tools) to a text chat runtime (`POST /chat`) and/or a Twilio phone number bridged to the **Gemini Live API** (`/twilio/voice` & `/twilio/media`).
5. **Operate** — Monitors for schema drift (`POST /ops/drift-check` and background drift loop) and automatically pauses affected tools if underlying columns or collections change.

> **Runs with zero API keys:** Discovery, tool generation, and the test chat runtime all include rule-based fallbacks when `GEMINI_API_KEY` is not set. Add `GEMINI_API_KEY` for AI-driven discovery/chat, and Twilio credentials for live phone calls.

---

## Security & Trust-by-Design

- **Engine-enforced read-only access:** Write-capable database credentials are rejected at connection time.
- **Declarative tools, not runtime text-to-SQL:** The LLM only invokes pre-approved, parameterized `ToolSpec`s executed by a fixed, trusted executor with query timeouts (`QUERY_TIMEOUT_SECONDS`).
- **PII masking:** Sample values are masked before leaving your environment for LLM semantic passes.
- **Caller verification & field redaction:** Callers are verified (caller-ID match or record ID + last 4 digits) before personal data is disclosed.
- **Multi-tenant isolation:** Tenant databases, blueprints, tools, phone numbers, and sessions are strictly isolated.

---

## Tech Stack

- **Backend:** FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2, `psycopg`, `pymongo`, `sqlglot`, `cryptography`, `pyjwt`, `google-genai`, `twilio`
- **Frontend:** Next.js 16, React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Local Infrastructure:** Docker Compose (`postgres:16`, `mongo:7`)

---

## Repository Structure

```text
NEXORA/
├── backend/                # FastAPI service, discovery, tool synthesis, runtime, & tests
│   ├── app/
│   │   ├── api/            # HTTP & WebSocket routes (auth, setup, tools, agent, operate, twilio)
│   │   ├── blueprint/      # Versioned Agent Blueprint & publishing
│   │   ├── connectors/     # PostgreSQL/SQLite & MongoDB connectors + privilege checks
│   │   ├── core/           # Config, platform DB, JWT auth, Fernet crypto, LLM client
│   │   ├── discovery/      # Profiling, PII masking, relationship inference, semantic pass
│   │   ├── ops/            # Schema drift detection loop
│   │   ├── runtime/        # Caller verification, tool dispatch, text chat, Twilio ↔ Gemini Live bridge
│   │   └── tools/          # ToolSpec, sqlglot static validator, executor, generator, tester
│   ├── demo_dbs/           # Seed scripts for Hotel (SQL) & E-commerce (MongoDB) demos
│   └── tests/              # End-to-end pipeline & validator pytest suite
├── frontend/               # Next.js landing site & operator console (/app/*)
├── artifacts/              # Pitch, build plan, and technical build guide
└── docker-compose.yml      # Local Postgres (platform + hotel demo) & MongoDB (shop demo)
```

---

## Quick Start

### 1. Backend (No Docker, No API Keys)

```powershell
cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
copy .env.example .env
.venv\Scripts\python demo_dbs\seed_hotel.py          # creates demo_dbs\hotel.db
.venv\Scripts\python -m uvicorn app.main:app --reload
```

Open `http://localhost:8000/docs` to walk through the API flow (`POST /auth/register` → `POST /connections` → `POST /discovery/run` → `POST /tools/generate` → `POST /blueprints/publish` → `POST /chat`). See [backend/README.md](backend/README.md) for the exact step-by-step payloads.

### 2. Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000` for the marketing site and `/app` (`connect`, `discovery`, `tools`, `agent`, `calls`, `security`) for the operator console.

### 3. Full Stack with Docker (Postgres + MongoDB Demos)

```powershell
# From the repository root
docker compose up -d

cd backend
.venv\Scripts\python demo_dbs\seed_hotel.py postgresql+psycopg://admin:admin@localhost:5433/hotel
.venv\Scripts\python demo_dbs\seed_ecommerce_mongo.py "mongodb://admin:admin@localhost:27017/shop?authSource=admin"
```

Read-only demo connection URLs created by the seed scripts:
- **Hotel (PostgreSQL):** `postgresql://nexora_reader:reader-pass@localhost:5433/hotel`
- **Shop (MongoDB):** `mongodb://nexora_reader:reader-pass@localhost:27017/shop?authSource=shop`

### 4. Live Phone Calls (Gemini Live + Twilio)

1. Set `GEMINI_API_KEY`, `GEMINI_LIVE_MODEL`, `TWILIO_ACCOUNT_SID`, and `TWILIO_AUTH_TOKEN` in `backend/.env`.
2. Expose the backend over HTTPS (e.g., `ngrok http 8000`) and set `PUBLIC_BASE_URL` in `backend/.env`.
3. Assign a Twilio number via `POST /numbers/assign` and call it.

---

## Login, phone calls and deployment

See **[docs/SETUP.md](docs/SETUP.md)**: Supabase login, the live Twilio call test (`backend/scripts/demo_call.py`), Dockerfiles and production settings.

## Running Tests

```powershell
cd backend
.venv\Scripts\python -m pytest -q
```

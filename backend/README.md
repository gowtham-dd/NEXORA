# NEXORA backend

FastAPI service that turns a tenant's PostgreSQL or MongoDB database into a verified, read-only voice agent:
**Connect → Discover → Generate & Verify → Deploy → Operate.** It runs with no API keys: discovery, tool generation and the
test chat fall back to rule-based logic. Add `GEMINI_API_KEY` for AI-driven discovery and chat, and for Gemini Live
phone calls through Twilio.

## Quick start (no Docker, no keys)

```powershell
cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
copy .env.example .env
.venv\Scripts\python demo_dbs\seed_hotel.py          # creates demo_dbs\hotel.db
.venv\Scripts\python -m uvicorn app.main:app --reload
```

Open http://localhost:8000/docs and walk the flow:

1. `POST /auth/register` → copy the `token`, click **Authorize** and paste it.
2. `POST /connections` with the read-only SQLite URL
   `{"url": "sqlite:///file:D:/Data Science/SIH/NEXORA/backend/demo_dbs/hotel.db?mode=ro&uri=true"}`.
   Try it without `?mode=ro&uri=true` to see the write-capable connection refused.
3. `POST /discovery/run`, then `GET /discovery/{job_id}` and `GET /discovery`.
4. `GET /confirmations` and answer each with `POST /confirmations/{id}`.
5. `POST /tools/generate`, inspect `GET /tools`, approve with `POST /tools/{id}/approve`.
6. `POST /blueprints/publish`.
7. `POST /chat` with `{"message": "Status of RSV-3001?", "caller_number": "+919876500001"}` (guest 1 in the demo data).
8. Rename a column in `hotel.db` and call `POST /ops/drift-check`: affected tools are paused.

## Tests

```powershell
.venv\Scripts\python -m pytest -q
```

The end-to-end test seeds a hotel database and checks: write access refused, relationships inferred without foreign
keys, PII masked, unsafe SQL rejected, tools tested against real data, caller verification and isolation, drift
detection, Twilio routing and tenant isolation.

## Full stack with Docker (Postgres + MongoDB demos)

```powershell
docker compose up -d                       # from the repo root
.venv\Scripts\python demo_dbs\seed_hotel.py postgresql+psycopg://admin:admin@localhost:5433/hotel
.venv\Scripts\python demo_dbs\seed_ecommerce_mongo.py "mongodb://admin:admin@localhost:27017/shop?authSource=admin"
```

Connect NEXORA with the read-only users the seeds create:
- Hotel: `postgresql://nexora_reader:reader-pass@localhost:5433/hotel`
- Shop: `mongodb://nexora_reader:reader-pass@localhost:27017/shop?authSource=shop`

## Phone calls (Gemini Live + Twilio)

1. Set `GEMINI_API_KEY`, `GEMINI_LIVE_MODEL` (check the current model name), `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`.
2. Expose the API over HTTPS (for example `ngrok http 8000`) and set `PUBLIC_BASE_URL` to that URL.
3. `POST /numbers/assign` with a number from your Twilio account; NEXORA sets its voice webhook to `/twilio/voice`.
4. Call the number. Twilio streams audio to `/twilio/media`, which is bridged to Gemini Live with the tenant's tools.

## Layout

| Path | Role |
| --- | --- |
| `app/connectors/` | PostgreSQL/SQLite and MongoDB access; privilege checks; the only code touching tenant DBs (with the executor) |
| `app/discovery/` | Profiling, PII masking, relationship inference by value overlap, semantic pass, confirmations |
| `app/tools/` | `ToolSpec`, static validator (sqlglot), executor, generator, runtime tester |
| `app/blueprint/` | Versioned Agent Blueprint, publishing, system prompt |
| `app/runtime/` | Caller verification, tool dispatch, text agent, Twilio ↔ Gemini Live bridge |
| `app/ops/` | Drift detection loop |
| `app/api/` | HTTP and WebSocket routes |
| `demo_dbs/` | Seed scripts for the hotel (SQL) and e-commerce (Mongo) demos |

## MVP shortcuts to revisit for production

- Background jobs run in-process (`BackgroundTasks`, an asyncio drift loop); move to Celery/Arq + Redis.
- Conversation sessions live in memory; use Redis when running more than one worker.
- Platform tables are created with `create_all`; add Alembic migrations.
- Caller verification offers caller-ID match and record ID + last 4 digits; add SMS OTP for sensitive data.

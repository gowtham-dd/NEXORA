# NEXORA Technical Build Guide

As of 11 Dec 2026 · Live doc: https://claude.ai/artifact/FbmjUdvv9N8KhN5F5MDMWK

This guide describes how to build the NEXORA MVP: a Python (FastAPI) backend that discovers a tenant's PostgreSQL or MongoDB database, generates verified read-only tools, and serves them to a Gemini Live voice agent over Twilio, with a Next.js light-theme frontend.

## System architecture

NEXORA has two paths that share one artifact. The setup path turns a tenant database into an approved Agent Blueprint; the call path loads that blueprint and answers callers through a single executor.

```mermaid
flowchart RL
  subgraph Setup["Setup time: background jobs"]
    D["Discovery agent<br/>schema, profiles, links, PII masking"] --> G["Tool generator<br/>specs, validation, runtime tests"]
    G -- "approved by admin" --> BP["Agent Blueprint<br/>versioned, in platform DB"]
  end
  subgraph Call["Call time: one session per call"]
    T["Twilio voice<br/>routes by number, Media Streams"] --> R["Voice runtime<br/>Gemini Live bridge, caller verification"]
    R --> X["Executor<br/>only code that queries tenant DB"]
  end
  DB[("Tenant DB<br/>read-only user, approved tables")]
  D --> DB
  X --> DB
  BP -- "loaded at call start" --> R
```

Both paths reach the tenant database only through its read-only user, and only the Discovery agent (sampling) and the Executor (approved tools) open connections. Gemini is called by Discovery, the Tool generator and the Voice runtime, and never receives credentials or unmasked samples.

## Tech stack and repository structure

The backend is Python, because database introspection, SQL parsing and LLM SDKs are most mature there. Keep one backend service and one worker; do not split into microservices for the MVP.

| Layer | Choice | Why |
| --- | --- | --- |
| API server | FastAPI (Python 3.11+) | Async, WebSocket support for voice, automatic OpenAPI docs |
| Background jobs | Celery or Arq with Redis | Discovery and validation run for minutes; keep them off the request path |
| Platform database | PostgreSQL | Tenants, blueprints, tools, logs; JSONB for specs |
| Tenant DB access | SQLAlchemy (PostgreSQL), PyMongo (MongoDB) | Mature introspection APIs |
| SQL validation | sqlglot | Parses SQL into an AST to enforce SELECT-only rules |
| Secrets | `cryptography` Fernet with a key from env or a cloud KMS | Encrypts tenant connection strings at rest |
| LLM | Google Gemini via the google-genai SDK: a standard Gemini model for discovery and tool generation, the Gemini Live API for calls | One provider; Live handles speech recognition, reasoning, tool calls and speech in one low-latency stream |
| Telephony | Twilio Programmable Voice with Media Streams (raw call audio over WebSocket, bridged to Gemini Live) | Gives the backend the audio so it can be bridged to Gemini Live |
| Frontend | Next.js (App Router) + Tailwind, light theme only | Marketing site and product dashboard in one app |
| Deployment | Docker Compose; one VM or Render/Railway with a public HTTPS URL | Twilio webhooks need public HTTPS |

**Repository layout:**

```
nexora/
  backend/
    app/
      main.py                 # FastAPI app, routers
      config.py               # settings from env
      core/
        crypto.py             # encrypt/decrypt connection strings
        db.py                 # platform DB session
        llm.py                # Gemini client wrapper
      tenants/                # Stage 1: models, routes, privilege check
      connectors/
        base.py               # Connector interface
        postgres.py           # introspect, sample, execute
        mongo.py
      discovery/              # Stage 2
        introspect.py
        relationships.py      # name + value-overlap inference
        masking.py            # PII masking
        semantic.py           # LLM pass, uncertainty flags
      tools/                  # Stage 3
        spec.py               # Pydantic ToolSpec
        generator.py          # LLM -> ToolSpec drafts
        validator.py          # static checks (sqlglot, allowlists)
        executor.py           # the only code that runs queries
        tester.py             # runtime tests
      blueprint/              # build and version blueprints
      runtime/                # Stage 4
        bridge.py             # Twilio audio <-> Gemini Live, tool calls
        verification.py       # caller verification
        twilio_routes.py      # webhooks + WebSocket
      ops/                    # Stage 5: logs, drift, usage
      workers/tasks.py        # background jobs
    tests/
  frontend/                   # Next.js app (marketing site + dashboard)
  demo_dbs/
    ecommerce_mongo/          # seed scripts
    hotel_postgres/
    clinic_postgres/          # the "unseen" database
  docker-compose.yml
  .env.example
```

The rule that keeps the code clean: **only `tools/executor.py` and `connectors/*` touch tenant databases**, and the LLM never produces anything that those modules run directly.

## Data model

Eight platform tables hold everything; every row carries `tenant_id`, and every query in the codebase filters on it.

| Table | Key columns | Purpose |
| --- | --- | --- |
| `tenants` | id, name, business_type, status, created_at | One row per organization |
| `db_connections` | id, tenant_id, db_type, encrypted_url, privilege_check (JSONB), status, last_checked_at | Encrypted tenant connection |
| `blueprints` | id, tenant_id, version, status (draft, active, archived), discovery (JSONB), agent_config (JSONB), schema_hash, created_at | Versioned Agent Blueprint |
| `tools` | id, tenant_id, blueprint_id, name, spec (JSONB), status (draft, passed, failed, approved, rejected, needs_revalidation), test_report (JSONB) | Generated tools |
| `phone_numbers` | id, tenant_id, e164_number, twilio_sid, active | Number to tenant routing |
| `calls` | id, tenant_id, call_sid, from_number, verified, started_at, ended_at, outcome, transcript (JSONB) | Call records |
| `tool_executions` | id, tenant_id, call_id, tool_id, params (JSONB, masked), row_count, latency_ms, error, created_at | Query audit log |
| `confirmations` | id, tenant_id, blueprint_id, question, options (JSONB), answer, answered_by | Human confirmation of uncertain inferences |

**Agent Blueprint schema** (stored in `blueprints`, one version per change):

```json
{
  "tenant_id": "tenant_002",
  "version": 3,
  "business": {
    "type": "hotel",
    "name": "Sea Breeze Resort",
    "summary": "Hotel with room reservations, invoices and guest services"
  },
  "entities": [
    {
      "name": "Reservation",
      "source": "reservations",
      "key": "reservation_id",
      "fields": {
        "status": {"type": "int", "meaning": {"1": "booked", "2": "checked in", "3": "checked out"}, "confirmed": true},
        "guest_id": {"type": "int", "references": "guest_profiles.id", "evidence": "99% value overlap"}
      },
      "pii_fields": []
    }
  ],
  "tools": ["get_reservation", "check_room_availability", "get_invoice"],
  "verification": {
    "methods": ["caller_id_match", "last4_phone"],
    "identity_lookup": "guest_profiles.phone"
  },
  "agent": {
    "language": ["en-IN", "hi-IN"],
    "greeting": "Welcome to Sea Breeze Resort. How can I help you?",
    "escalation": {"type": "transfer", "number": "+91XXXXXXXXXX"},
    "rules": ["Only state facts returned by a tool", "Never read full addresses or payment details"]
  },
  "schema_hash": "sha256:..."
}
```

The blueprint is the single source of truth for a tenant's agent. The runtime loads it by phone number; nothing else configures behavior.

## Stage 1: Connect

Stage 1 stores an encrypted, verified read-only connection per tenant and refuses any credential that can write.

**Flow:**

1. Tenant registers; the dashboard shows a generated access script for their DB type.
2. Tenant runs the script and pastes the connection URL.
3. Backend connects with a 5-second timeout, runs the privilege check, and stores the URL encrypted only if the check passes.

**Connector interface** (`connectors/base.py`), implemented once per database type:

```python
class Connector(Protocol):
    def test_connection(self) -> None: ...
    def privilege_report(self) -> PrivilegeReport: ...      # can_write, readable_objects
    def list_objects(self) -> list[ObjectInfo]: ...         # tables or collections
    def describe(self, name: str) -> ObjectSchema: ...
    def sample(self, name: str, n: int = 50) -> list[dict]: ...
    def distinct_values(self, name: str, field: str, limit: int = 1000) -> list: ...
    def execute(self, op: CompiledOperation) -> list[dict]: ...  # used only by executor
```

**PostgreSQL privilege check:**

```sql
SELECT table_name,
       has_table_privilege(current_user, quote_ident(table_schema)||'.'||quote_ident(table_name), 'INSERT') AS can_insert,
       has_table_privilege(current_user, quote_ident(table_schema)||'.'||quote_ident(table_name), 'UPDATE') AS can_update,
       has_table_privilege(current_user, quote_ident(table_schema)||'.'||quote_ident(table_name), 'DELETE') AS can_delete
FROM information_schema.tables
WHERE table_schema NOT IN ('pg_catalog', 'information_schema');
```

Also reject if `SELECT rolsuper FROM pg_roles WHERE rolname = current_user` is true. Any `true` value means the connection is refused.

**MongoDB privilege check:** run `db.runCommand({connectionStatus: 1, showPrivileges: true})` and refuse if any privilege action is outside `find`, `listCollections`, `listIndexes`, `collStats` and `dbStats`.

**Generated access script (PostgreSQL):**

```sql
CREATE ROLE nexora_reader LOGIN PASSWORD '<generated>';
GRANT CONNECT ON DATABASE <db> TO nexora_reader;
GRANT USAGE ON SCHEMA public TO nexora_reader;
GRANT SELECT ON <approved tables> TO nexora_reader;
ALTER ROLE nexora_reader SET default_transaction_read_only = on;
ALTER ROLE nexora_reader SET statement_timeout = '3s';
ALTER ROLE nexora_reader CONNECTION LIMIT 5;
```

**Generated access script (MongoDB):**

```js
db.createRole({ role: "nexoraRead", roles: [], privileges: [
  { resource: { db: "<db>", collection: "" }, actions: ["listCollections", "listIndexes"] },
  { resource: { db: "<db>", collection: "<approved>" }, actions: ["find"] }
]})
db.createUser({ user: "nexora_reader", pwd: "<generated>", roles: ["nexoraRead"] })
```

**Credential handling:** encrypt with Fernet before insert; decrypt only inside `connectors/*`; never log the URL; never include it in any LLM prompt.

## Stage 2: Discover

Discovery runs as a background job in four deterministic steps, then one LLM step; most of the work is plain code, which keeps it testable.

**Step 1, structural introspection:**

- PostgreSQL: `sqlalchemy.inspect(engine)` gives tables, columns, types, primary keys, foreign keys, indexes. Add row counts from `pg_class.reltuples` (cheap estimate, no full scan).
- MongoDB: for each collection, sample 200 documents with `$sample`, then flatten nested paths (`shipment.eta`) and record type frequencies per path. A field present in under 5% of samples is marked optional.

**Step 2, field profiling** (per column or path, from samples): null rate, distinct count, top values, min and max, detected pattern (email, phone, date, ID like `ORD\d+`, enum when distinct count is 20 or fewer).

**Step 3, relationship inference:**

1. Candidate pairs by name: `customer_id`, `cust_ref`, `customerId` against tables or collections named `customer`, `customers`; normalize by lowercasing, removing `_`, `id`, `ref`, and singularizing.
2. Candidate pairs by type: identical type and pattern.
3. Value-overlap test for each candidate: take up to 1000 distinct values from the child field and count how many exist in the parent key.

```python
def overlap(child_vals: set, parent_vals: set) -> float:
    return len(child_vals & parent_vals) / max(len(child_vals), 1)

# accept >= 0.95, flag for confirmation 0.60-0.95, reject < 0.60
```

Declared foreign keys in PostgreSQL are accepted directly with evidence `declared`.

**Step 4, PII masking** before anything reaches the LLM. Detect by column name (`phone`, `email`, `name`, `address`, `aadhaar`, `pan`, `card`) and by pattern. Replace values with typed placeholders that preserve shape: `+91 98XXXXXX21`, `a***@example.com`, `<NAME_1>`. Mark the field as PII in the blueprint.

**Step 5, semantic pass (Gemini, structured JSON output):** send the masked profile (schema, relationships, top values, 5 masked rows per table) and ask for:

- business type and one-line summary
- entity name for each table or collection
- meaning of each enum value, with a confidence score
- candidate customer questions the data can answer

Any item with confidence under 0.8 becomes a row in `confirmations`, shown in the dashboard as a question ("Does status = 2 mean checked in?"). The blueprint stays in `draft` until every confirmation is answered.

**Output:** the `discovery` object in a new draft blueprint, plus a `schema_hash` (SHA-256 of the sorted structure) used later for drift detection.

## Stage 3: Generate and Verify

The LLM outputs tool specs as data; a fixed executor compiles and runs them. A tool reaches `approved` only after static validation, runtime tests and a human click, in that order.

**Tool spec** (`tools/spec.py`, Pydantic):

```python
class Param(BaseModel):
    name: str
    type: Literal["string", "integer", "date"]
    pattern: str | None = None          # e.g. ^ORD\d{4,}$
    description: str

class ToolSpec(BaseModel):
    name: str                           # snake_case, unique per tenant
    description: str                    # what the LLM reads when choosing tools
    params: list[Param]
    db_type: Literal["postgres", "mongo"]
    sql: str | None = None              # parameterized, :name placeholders
    mongo: MongoOp | None = None        # collection, filter, lookups, projection
    returns: list[str]                  # allowlisted output fields
    max_rows: int = 5
    requires_verification: bool = True
    access: Literal["read"] = "read"    # writes are out of MVP scope
```

Example SQL spec body:

```sql
SELECT r.reservation_id, r.status, r.check_in, r.check_out, rm.room_type
FROM reservations r JOIN room_inventory rm ON rm.id = r.room_id
WHERE r.reservation_id = :reservation_id AND r.guest_id = :verified_guest_id
LIMIT 1
```

`:verified_guest_id` is a reserved parameter that the runtime fills from caller verification; the LLM in the call can never set it. This is how one caller is prevented from reading another caller's records.

**Generation:** give Gemini the confirmed discovery object plus the candidate questions; ask for 5 to 10 ToolSpecs as JSON; parse with Pydantic and drop anything that fails schema validation.

**Static validator** (`tools/validator.py`), using sqlglot for SQL:

- Parses to exactly one statement, and that statement is a SELECT (no INSERT, UPDATE, DELETE, DDL, `COPY`, `pg_sleep`, set-returning admin functions)
- Every table and column exists in discovery and is not marked excluded
- Every output column is in `returns`; no `SELECT *`
- A LIMIT is present and at most `max_rows`
- All parameters are bound placeholders, never string-formatted
- For MongoDB: only `find` or an `aggregate` limited to `$match`, `$lookup`, `$project`, `$limit`; no `$where`, `$function`, `$out`, `$merge`

**Executor** (`tools/executor.py`): the only code path that runs tenant queries.

1. Validate input params against types and patterns.
2. Inject reserved parameters from the call session.
3. Run through the connector with a 3-second timeout.
4. Keep only `returns` fields; redact PII fields not explicitly allowed.
5. Write a `tool_executions` row.

**Runtime tests** (`tools/tester.py`), run against the tenant database:

| Test | Input | Pass condition |
| --- | --- | --- |
| Happy path | 3 real keys sampled from the DB | Non-empty result, expected types |
| Not found | A random non-existent key | Empty result, no error |
| Bad input | Value violating the pattern | Rejected before the query runs |
| Isolation | A real key with a different verified identity | Empty result |
| Performance | Any real key | Under 500 ms |

Results go to `test_report`; passing tools show as `passed` in the dashboard for a human to approve or edit. An edited spec re-runs validation and tests.

## Stage 4: Deploy

One agent bridge serves every tenant; the blueprint loaded at call start decides its behavior. Build and test it as a text chat first, then attach Twilio.

**Call flow:**

1. Customer dials the tenant's number; Twilio sends `POST /twilio/voice` with `To`, `From`, `CallSid`.
2. Backend looks up `phone_numbers.e164_number = To` to get the tenant, loads the active blueprint, creates a `calls` row.
3. Backend returns TwiML that opens a bidirectional Media Stream to the backend WebSocket:

```xml
<Response>
  <Connect>
    <Stream url="wss://api.nexora.app/twilio/media">
      <Parameter name="callSid" value="CA123" />
    </Stream>
  </Connect>
</Response>
```

4. On the stream's `start` event, open a Gemini Live session configured from the blueprint: system instruction, tool declarations, voice and language, input and output transcription.
5. Caller audio: Twilio `media` events carry 8 kHz mu-law; decode to 16-bit PCM, resample to 16 kHz, send to Gemini Live.
6. Agent audio: Gemini Live returns 24 kHz PCM; resample to 8 kHz, encode to mu-law, send back to Twilio as `media` events.
7. Tool calls: Gemini Live sends a function call; the backend runs it through the executor and returns a function response.
8. Barge-in: when Gemini Live reports an interruption, send Twilio a `clear` event so playback stops.
9. On `stop`, close the Live session and write the transcript and outcome.

Confirm event names and the current Live-capable model name against the Twilio Media Streams and Gemini Live API documentation before building.

**Session state** (in memory or Redis, keyed by `CallSid`): tenant_id, blueprint, stream_sid, `verified_identity` (null until verified), tool call count, transcript.

**Media bridge** (`runtime/bridge.py`), a sketch using the google-genai SDK:

```python
import asyncio, base64, json
import audioop  # Python 3.12; on 3.13+ install audioop-lts
from google import genai
from google.genai import types

client = genai.Client()  # reads GEMINI_API_KEY

async def bridge(twilio_ws, session):
    config = types.LiveConnectConfig(
        response_modalities=["AUDIO"],
        system_instruction=build_system_prompt(session.blueprint),
        tools=[types.Tool(function_declarations=tool_declarations(session.blueprint))],
        input_audio_transcription={},
        output_audio_transcription={},
    )
    async with client.aio.live.connect(model=LIVE_MODEL, config=config) as live:
        await asyncio.gather(caller_to_gemini(twilio_ws, live, session),
                             gemini_to_caller(twilio_ws, live, session))

async def caller_to_gemini(twilio_ws, live, session):
    state = None
    async for raw in twilio_ws.iter_text():
        msg = json.loads(raw)
        if msg["event"] == "start":
            session.stream_sid = msg["start"]["streamSid"]
        elif msg["event"] == "media":
            pcm8k = audioop.ulaw2lin(base64.b64decode(msg["media"]["payload"]), 2)
            pcm16k, state = audioop.ratecv(pcm8k, 2, 1, 8000, 16000, state)
            await live.send_realtime_input(
                audio=types.Blob(data=pcm16k, mime_type="audio/pcm;rate=16000"))
        elif msg["event"] == "stop":
            break

async def gemini_to_caller(twilio_ws, live, session):
    state = None
    async for resp in live.receive():
        if resp.data:                                   # 24 kHz PCM from Gemini
            pcm8k, state = audioop.ratecv(resp.data, 2, 1, 24000, 8000, state)
            payload = base64.b64encode(audioop.lin2ulaw(pcm8k, 2)).decode()
            await twilio_ws.send_json({"event": "media", "streamSid": session.stream_sid,
                                       "media": {"payload": payload}})
        if resp.tool_call:
            replies = []
            for fc in resp.tool_call.function_calls:
                result = await run_tool(session, fc.name, fc.args)   # executor only
                replies.append(types.FunctionResponse(id=fc.id, name=fc.name,
                                                      response={"result": result}))
            await live.send_tool_response(function_responses=replies)
        if resp.server_content and resp.server_content.interrupted:
            await twilio_ws.send_json({"event": "clear", "streamSid": session.stream_sid})
```

**System prompt** is generated from the blueprint: business name and type, what the agent can help with, the tool list, and fixed rules: state only facts returned by tools; read back IDs before looking them up; never read full addresses or payment details; offer escalation when unsure; keep answers under two sentences.

**Caller verification** (`runtime/verification.py`), exposed to the agent as built-in tools:

- `verify_by_caller_id`: matches `From` against the blueprint's `identity_lookup` field; succeeds silently when it matches one customer.
- `verify_by_last4(identifier, last4)`: looks up the customer by order or booking ID and compares the last four digits of the registered phone.
- Optional `send_otp` and `check_otp` using Twilio SMS.

Tools with `requires_verification` are declared to the model, but the executor refuses them until `verified_identity` is set; `:verified_*` parameters are filled from it.

**Voice quality rules:**

- Instruct the agent to say a short filler line ("Let me check that") before any tool call.
- Normalize spoken IDs: "or dee one zero two five" becomes `ORD1025`; confirm by reading it back.
- Prefer lookups by verified phone number ("your latest order") over asking for IDs.
- Target under 1.5 seconds from caller silence to first audio.

**Fallbacks:** a browser web-call page that streams microphone audio to the same bridge for demos; transfer to the tenant's escalation number via TwiML `<Dial>` when the agent gives up or the tenant database is unreachable.

## Stage 5: Operate

Operations need three jobs and two tables already defined; nothing here requires new infrastructure.

- **Call and query logs:** written by the runtime (`calls`) and executor (`tool_executions`). The dashboard shows transcripts, each tool call with masked parameters, row count and latency.
- **Drift detection:** a scheduled job every 15 minutes re-runs Step 1 introspection, recomputes `schema_hash`, and on change diffs the old and new structure. Each tool whose `sql` or `mongo` references a changed table or field moves to `needs_revalidation`, is refused by the executor, and re-runs validation and tests. The dashboard shows what changed.
- **Health check:** a job every 5 minutes runs `SELECT 1` or `ping`; after 3 failures the tenant's calls go straight to the escalation number and the dashboard shows an alert.
- **Usage:** count calls, minutes and tool executions per tenant per day from the log tables.
- **Kill switch:** a tenant flag `paused`; the Twilio webhook checks it first and plays a short message or transfers.

## API endpoints

All dashboard endpoints require a tenant session token; Twilio endpoints verify the `X-Twilio-Signature` header.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/auth/register`, `/auth/login` | Tenant account |
| GET | `/connections/script?db_type=postgres` | Generated read-only access script |
| POST | `/connections` | Submit URL; runs connection and privilege check |
| POST | `/discovery/run` | Start discovery job; returns job ID |
| GET | `/discovery/{job_id}` | Job status and discovery result |
| GET, POST | `/confirmations`, `/confirmations/{id}` | List and answer uncertain inferences |
| POST | `/tools/generate` | Generate tool drafts from the confirmed discovery |
| GET | `/tools` | Tools with status and test report |
| PATCH | `/tools/{id}` | Edit a spec; re-runs validation and tests |
| POST | `/tools/{id}/approve`, `/tools/{id}/reject` | Human decision |
| POST | `/blueprints/publish` | Freeze approved tools into a new active blueprint version |
| POST | `/numbers/assign` | Attach a Twilio number and set its webhook |
| POST | `/chat` | Text test console using the same tools and prompt |
| GET | `/calls`, `/calls/{id}` | Call logs and transcripts |
| GET | `/audit` | Query audit log |
| POST | `/tenant/pause`, `/tenant/resume` | Kill switch |
| POST | `/twilio/voice` | Incoming call webhook (TwiML) |
| WS | `/twilio/media` | Media Stream WebSocket, bridged to Gemini Live |

## Security checklist

Each item below is a release gate for the demo build; tick it only when a test proves it.

- [ ] Write-capable credentials are refused at connect time (PostgreSQL and MongoDB tests)
- [ ] Connection URLs are encrypted at rest and absent from logs and LLM prompts
- [ ] Sample values are masked before every LLM call (unit test on the masking module)
- [ ] Validator rejects INSERT, UPDATE, DELETE, DDL, multiple statements, `SELECT *`, missing LIMIT
- [ ] Validator rejects MongoDB `$where`, `$function`, `$out`, `$merge`
- [ ] Executor binds all parameters; no string formatting of user input into queries
- [ ] The executor refuses verification-required tools until the caller is verified
- [ ] Isolation test passes: a verified caller cannot read another customer's record
- [ ] Every platform query filters by `tenant_id` (test with two tenants)
- [ ] Twilio webhook signature verified on every request
- [ ] Statement timeout, connection limit and row limit enforced
- [ ] Live demo: `DELETE` through the NEXORA connection returns permission denied

## Build order and testing

Build end to end on one database first, then widen. A thin working pipeline in week 4 is worth more than a perfect Stage 2 in week 6.

**Build order:**

1. Seed the two demo databases and the platform database with Docker Compose.
2. PostgreSQL connector, privilege check, introspection.
3. Hand-write two ToolSpecs, then build the executor and validator against them.
4. Text chat agent using those hand-written tools (`/chat`).
5. Tool generation from discovery output; compare to the hand-written ones.
6. Runtime tests and the dashboard approval screen.
7. MongoDB connector, introspection and relationship inference.
8. Twilio + Gemini Live voice on top of the working chat agent; then caller verification.
9. Drift detection, logs, usage, kill switch.
10. Third "unseen" database, metrics, rehearsal.

**Synthetic test databases:** make them realistic and slightly messy, since clean schemas prove nothing.

| Database | Engine | Collections or tables | Deliberate messiness |
| --- | --- | --- | --- |
| E-commerce | MongoDB | customers, orders, products, payments, shipments | No foreign keys, `cust_ref` naming, nested shipment object, integer status codes |
| Hotel | PostgreSQL | guest_profiles, room_inventory, reservations, invoices, services | Some declared keys, some not; `tbl_svc` style names; enum status |
| Clinic (unseen) | PostgreSQL | patients, doctors, appointments, prescriptions | Kept away from the team until the final rehearsals |

Use Faker with the `en_IN` locale for names, phone numbers and addresses. Seed 500 to 5,000 rows per main table so value-overlap checks and sampling are meaningful.

**Testing strategy:**

- Unit tests: masking, relationship scoring, validator rules, ID normalization.
- Ground-truth tests: write the true relationships and expected tools for each demo database; measure discovery recall and tool coverage against them. These numbers become the results slide.
- Integration tests: full pipeline from connection URL to approved tools on each database.
- Conversation tests: 20 scripted caller dialogues per tenant run through `/chat`, checking tool choice, verification and no invented facts.
- Latency check: log time from end of caller speech to first agent audio; track the median and 95th percentile.

**Environment variables** (`.env.example`): `PLATFORM_DATABASE_URL`, `REDIS_URL`, `FERNET_KEY`, `GEMINI_API_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `PUBLIC_BASE_URL`.

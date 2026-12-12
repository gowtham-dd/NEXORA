# NEXORA: Pitch and Build Plan

As of 11 Dec 2026 · Live doc: https://claude.ai/artifact/9GciFKqoFcnFqE3H3ieabq

## Positioning

NEXORA is a **Database-to-Voice Agent Compiler**: it turns a business database into a verified, safe phone agent. AI does the work, and the business approves what goes live.

**Tagline:** Your data. Your rules. A voice agent in minutes.

**One-line pitch:** NEXORA reads an organization's existing database, drafts safe and tested data-access tools, lets the organization approve them, and deploys a phone agent customers can call. Setup takes minutes instead of months of custom integration.

**Problem statement:** Indian small and mid-sized businesses (clinics, hotels, D2C stores, colleges, service centres) handle large volumes of repetitive phone queries such as "Where is my order?" or "Is a room available?". The answers already exist in their databases. Connecting a voice agent to that data today needs custom development for every business, costs too much and risks exposing customer data.

**Core shift from the original concept:**

| Aspect | Original framing | Reframed |
| --- | --- | --- |
| Core claim | Fully autonomous AI | Automated, then human-approved |
| Execution | LLM-generated code | Declarative tool specs run by a fixed, trusted executor |
| Structure | 8 overlapping modules | 5 stages: Connect, Discover, Generate and Verify, Deploy, Operate |
| Security | Credentials hidden from the LLM | Read-only DB user, caller verification, PII masking, grounded answers |
| Proof | Illustrative examples | Live onboarding of an unseen DB, plus measured metrics |

**Three pillars of innovation:**

1. **Semantic database discovery:** infers meaning, not only structure (for example `orders.cust_ref` links to `customers._id` by value overlap; `status: 3` means shipped). Uncertain inferences go to the business for confirmation.
2. **Verified tool synthesis:** the AI writes tool specifications, never executable code. Each tool is parameterized, read-only, row-limited and goes live only after automated tests and human approval.
3. **Trust-by-design voice runtime:** callers are verified before personal data is shared, sensitive fields are redacted, and every stated fact comes from a tool result.

**Data access and trust:** the business creates a read-only database user with access to approved tables and columns only. The database engine itself blocks any write, so safety does not depend on trusting NEXORA. NEXORA refuses credentials that have write access, logs every query for the business to inspect, and access can be revoked with one command.

## Pitch deck outline

The deck runs 15 slides, about 8 to 10 minutes plus the live demo. Slides 6 to 10 carry the argument; spend the most rehearsal time there.

1. **Title:** NEXORA: Database-to-Voice Agent Compiler. Tagline, team name, members, problem statement ID. Visual: a phone icon linked to a database icon.
2. **The problem:** SMBs receive hundreds of repetitive calls a day, and the answers already sit in their database. Current options are more staff, rigid IVR, or months of custom AI work. Speaker note: add one sourced statistic on call-centre cost or the share of repetitive queries.
3. **Why existing options fail:** IVR is rigid; human call centres are costly and limited in hours; generic AI voice bots cannot reach the business's data; custom integration takes months per business.
4. **Our solution:** connect the database, NEXORA discovers it, the business approves the tools, and a phone number goes live. Visual: the five stages, Connect, Discover, Generate and Verify, Deploy, Operate.
5. **Architecture:** tenant DB, read-only connection, Discovery Agent, Tool Generator and Validator, Agent Blueprint, Voice Runtime, Twilio, customer. Highlight the Agent Blueprint as the central, versioned artifact.
6. **Innovation 1, semantic discovery:** relationships inferred from names and value overlap; status codes interpreted; uncertain items sent for confirmation. Visual: the generated entity-relationship graph.
7. **Innovation 2, verified tool synthesis:** specs, not code; parameterized, read-only, row-limited, field-allowlisted; live only after tests and approval. Visual: one tool card with its plain-English description and test status.
8. **Innovation 3, trust-by-design runtime:** caller verification, grounded answers, field redaction, escalation, Hindi and English. Visual: a call transcript showing the verification step.
9. **Security:** the database enforces read-only access; NEXORA refuses write-capable credentials; timeouts, connection limits, read-replica support, audit log, kill switch, PII masked from the AI. Line to say: "You don't have to trust our AI. Your database won't let it do anything except read what you allowed."
10. **Live demo:** call the e-commerce tenant (MongoDB); onboard an unseen hotel database (PostgreSQL) live, approve its tools and call it; show an unverified caller being refused and a DELETE returning permission denied; rename a column to trigger drift detection.
11. **Multi-tenancy:** two tenants side by side (database, tools, blueprint, number, isolated sessions) and the call routing path from called number to tenant to blueprint to agent.
12. **Results:** discovery time per database, tool pass rate, approval rate, average voice latency, relationship-inference accuracy against ground truth. Use measured numbers only.
13. **Tech stack:** FastAPI, PostgreSQL, MongoDB, SQLAlchemy, sqlglot, Gemini (discovery and tool generation), Gemini Live API (real-time voice), Twilio Media Streams, Next.js frontend with a light theme.
14. **Impact and business model:** target users (SMBs, hospitals, hotels, colleges, government helpdesks); per-tenant subscription plus per-minute usage; 24x7 regional-language service; roadmap of controlled writes, more databases, WhatsApp voice, on-prem connector.
15. **Closing:** Connect. Discover. Approve. Deploy. Team roles in one line each, then Q&A.

**Backup slides for Q&A:**

- Pre-verified tools compared with runtime text-to-SQL
- Comparison with voice-agent platforms and database MCP servers
- DPDP Act 2023 alignment
- Cost per call
- Failure handling and escalation

## Module-wise build plan

The MVP takes about 10 weeks for a team of six, built in five stages. Get the whole pipeline working with a text chat before adding the phone, because voice adds latency and speech errors that hide logic bugs.

```mermaid
flowchart LR
  A["Connect<br/>Weeks 1-2"] --> B["Discover<br/>Weeks 2-4"] --> C["Generate & Verify<br/>Weeks 4-6"] --> D["Deploy<br/>Weeks 6-8"] --> E["Operate<br/>Weeks 8-9"] --> F["Harden<br/>Week 10"]
  A -.- a["Gate: read-only URL accepted"]
  B -.- b["Gate: 90% of links found"]
  C -.- c["Gate: 5+ tools pass tests"]
  D -.- d["Gate: phone call answers"]
  E -.- e["Gate: column rename flagged"]
  F -.- f["Gate: 5 full rehearsals"]
```

The gate under each phase must pass before the next phase starts.

### Stage 1: Connect (weeks 1 to 2)

Owner: platform engineer.

- Tenant signup, login and tenant ID
- Encrypted credential storage
- Connection test and privilege check that rejects users with write access
- Generator for the read-only access script (PostgreSQL and MongoDB)

**Done when:** a read-only connection URL is accepted and an admin URL is refused.

### Stage 2: Discover (weeks 2 to 4)

Owners: database intelligence engineer and tech lead.

- PostgreSQL introspection: tables, columns, types, keys, indexes
- MongoDB introspection: sampled documents, inferred schema, nested fields
- Relationship inference from name similarity and value overlap
- PII masking of sample values before any LLM call
- LLM pass for entity labels, business domain, status-code meanings and uncertainty flags
- Output written to the blueprint as `discovery.json`

**Done when:** at least 90% of true relationships are found on both synthetic databases, and status meanings are labeled or flagged.

### Stage 3: Generate and Verify (weeks 4 to 6)

Owner: tool and security engineer.

- LLM generates tool specs (JSON) from discovery output
- Fixed executor for parameterized SQL and MongoDB find with lookup
- Validator: SELECT-only check with sqlglot, table and field allowlist, mandatory LIMIT
- Test runner: real-ID tests, not-found tests, type checks
- Dashboard tool cards with Approve, Edit and Reject

**Done when:** an unseen database yields at least 5 working tools, each passing its tests and approvable in the UI.

### Stage 4: Deploy (weeks 6 to 8)

Owners: voice engineer and platform engineer.

- Blueprint converted to system prompt and tool list, versioned
- Text chat agent first
- Twilio number, webhook, tenant lookup, Gemini Live voice session
- Caller verification (caller ID match, last four digits or OTP)
- ID read-back confirmation, filler phrases, grounded-answer rule
- Web-call fallback

**Done when:** a real phone call answers an order query in about 2 seconds per turn, and an unverified caller is refused.

### Stage 5: Operate (weeks 8 to 9)

Owners: frontend and QA engineer, platform engineer.

- Call logs, transcripts and query audit log
- Scheduled schema re-check, diff, and revalidation flags on affected tools
- Per-tenant usage and kill switch

**Done when:** a renamed column is detected within one check cycle and the affected tool is flagged.

### Week 10: Hardening and demo

Collect metrics, test a third unseen database, record a backup video and rehearse the full demo at least five times.

### Need to build: Large-schema scale (100+ tables)

Current discovery and graph editing work cleanly for typical SMB/mid-size databases (~5–30 tables/collections). To reliably handle **100+ tables**, build:

- **Schema chunking and batching for the AI pass:** Partition large schemas by table clusters/prefixes instead of truncating at 50k–60k characters, and remove the 30-join cap per LLM response.
- **Parallel and indexed sampling:** Run `distinct_values` queries concurrently with bounded pools and index-friendly sampling so 1,000+ columns don't hit sequential latency or statement timeouts.
- **Prioritized `MAX_VALUE_PAIRS` budget:** Replace the flat 400-pair cap with type/cardinality-prioritized pairing so un-hinted joins are still discovered on large schemas.
- **Graph UI filtering and grouping:** Add table search, schema/domain grouping, and focus-neighborhood filtering in the relationship graph editor so 100+ nodes stay readable.
- **Additional DB connectors:** Extend beyond PostgreSQL, SQLite, and MongoDB (e.g., MySQL, SQL Server).

### Team roles

| Role | Owns | Key skills |
| --- | --- | --- |
| Tech lead and agent architect | Exploration agent loop, blueprint format, integration | LLM tool calling, system design |
| Database intelligence engineer | Introspection, relationship inference, PII masking | SQL, MongoDB, data profiling |
| Tool and security engineer | Tool specs, query validation, test harness, read-only enforcement, caller-verification rules | Security, testing, SQL |
| Voice and telephony engineer | Twilio, Gemini Live bridge, latency, read-back, web-call fallback | WebSockets, async programming, audio |
| Backend and platform engineer | Tenants, credentials, routing, logs, drift detection, deployment | FastAPI, PostgreSQL, Docker, cloud |
| Frontend, data and QA | Next.js website and dashboard, synthetic business databases, end-to-end tests, pitch deck | React/Next.js, data seeding, presentation |

## Confidence assessment

A working MVP demo on our own synthetic databases is about 85 to 90% likely if the scope above holds. Every component uses proven technology; the uncertainty is quality and live-demo reliability, not whether it can be built. These are engineering judgment estimates, not measured figures.

| Module | Confidence | Main risk | Mitigation |
| --- | --- | --- | --- |
| Connect | ~95% | Network or firewall issues | Cloud-hosted demo databases |
| Discover: structure | ~95% | Little; standard introspection | None needed |
| Discover: meaning | ~70 to 80% | Cryptic names, status codes, no foreign keys in MongoDB | Value-overlap check plus human confirmation |
| Generate tools | ~80 to 85% | Wrong join or a useless tool | Validator, tests and approval catch errors |
| Security (read-only) | ~95% | Little; the database enforces it | Privilege check at connect time |
| Text agent | ~90% | Occasional wrong tool choice | Clear tool descriptions, few tools per tenant |
| Voice over phone | ~75% | Latency, misheard IDs, accents, Twilio India number rules | Gemini Live, read-back, phone-number lookup, web-call fallback |
| Hindi and Hinglish | ~65% | Speech recognition on code-mixed speech | Treat as a bonus; demo English first |
| Drift detection | ~90% | Little; schema diffing is simple | None needed |

**Overall claims:**

| Claim | Confidence |
| --- | --- |
| Working MVP demo on our synthetic databases | ~85 to 90% |
| Live onboarding of an unseen but reasonably clean database | ~75% |
| Works on messy real-world databases without edits | ~50 to 60%; human approval exists for this reason |
| Commercially viable production product | Not yet known; depends on market, cost and reliability at scale |

**Top three demo risks:**

1. **Voice latency or mishearing on stage.** Use filler phrases, phone-number lookups and a web-call fallback.
2. **Twilio number or venue network failure.** Test numbers early, carry a backup hotspot and a recorded video.
3. **Odd discovery results on the live unseen database.** Rehearse on several databases and present the human confirmation step as a feature.

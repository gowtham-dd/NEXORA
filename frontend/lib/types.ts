// Shared types that mirror the FastAPI backend's real response shapes.
// Source of truth: backend/app/models.py, backend/app/tools/spec.py, backend/app/api/tools.py, backend/app/api/agent.py.

/** Tool.status in backend/app/models.py. `rejected` tools are hidden by GET /tools but returned by POST /tools/{id}/reject. */
export type ToolStatus = "draft" | "passed" | "failed" | "approved" | "rejected" | "needs_revalidation";

export type ToolParam = {
  name: string;
  type: "string" | "integer" | "number" | "date";
  pattern?: string | null;
  description?: string;
};

export type KeySource = { object: string; field: string };

/** backend/app/tools/spec.py ToolSpec. A PATCHed spec may be malformed, so treat every field as optional when reading. */
export type ToolSpec = {
  name: string;
  description: string;
  params: ToolParam[];
  db_type: "postgres" | "sqlite" | "mongo";
  sql?: string | null;
  mongo?: { collection: string; pipeline: Record<string, unknown>[] } | null;
  returns: string[];
  max_rows: number;
  requires_verification: boolean;
  access: "read";
  key_source?: KeySource | null;
  owner?: KeySource | null;
};

/** One entry of test_report.tests (backend/app/tools/tester.py). passed is null when the test was skipped. */
export type ToolTest = { name: string; passed: boolean | null; skipped: boolean; detail: string; ms: number };

/** Empty object when the spec failed validation before tests could run. */
export type TestReport = { tests?: ToolTest[]; passed?: boolean };

/** tool_out() in backend/app/api/tools.py */
export type Tool = {
  id: string;
  name: string;
  status: ToolStatus;
  spec: Partial<ToolSpec>;
  validation_errors: string[];
  test_report: TestReport;
  uses: number;
};

export type BlueprintStatus = "draft" | "active" | "archived";

/** bp_out() in backend/app/api/agent.py */
export type Blueprint = {
  id: string;
  version: number;
  status: BlueprintStatus;
  agent_config: (Partial<AgentConfig> & { tools?: Partial<ToolSpec>[] }) | null;
  schema_hash: string;
  created_at: string;
};

/** GET /agent/config (default_agent_config merged with the working blueprint). */
export type AgentConfig = {
  agent_name: string;
  voice: string;
  tone: "warm" | "formal" | "brisk";
  business_hours: string;
  after_hours_message: string;
  max_call_minutes: number;
  extra_instructions: string;
  greeting: string;
  languages: string[];
  verification: Record<string, boolean>;
  escalation_number: string | null;
  rules: string[];
};

/** GET /numbers */
export type PhoneNumber = { id: string; number: string; active: boolean; twilio_sid: string | null };

/** POST /numbers/assign */
export type NumberAssignResult = { number: string; webhook: string; twilio_configured: boolean };

/** Transcript entries the backend logs during a chat turn (only tool + system are returned as events). */
export type ChatEvent = { who: "tool" | "system"; text: string };

/** POST /chat */
export type ChatResponse = { session_id: string; reply: string; verified: boolean; events: ChatEvent[] };

"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Database,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Lock,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldCheck,
} from "lucide-react";
import { Badge, Card, CardHeader, PageHeader, btn } from "@/components/app/ui";
import { PermissionMap, type MapWrite } from "@/components/app/PermissionMap";
import { API_BASE, api, getToken } from "@/lib/api";

// ---------------------------------------------------------------- types
type ScopeObj = { name: string; allowed: boolean; rows: number | null };
type Scope = { db_type: string; objects: ScopeObj[]; all_allowed: boolean; discovery_stale: boolean };
type WriteKind = "sheets" | "database" | "none";
type WriteCfg = {
  kind: WriteKind;
  ready: boolean;
  captures: string[];
  capture_options: Record<string, string>;
  fields: string[];
  sheets: { oauth_configured: boolean; connected: boolean; google_email: string; spreadsheet_url: string };
  database: { db_type: string; url: string; table: string; column_map: Record<string, string>; privilege_check: { also_writable?: string[] } };
  last_error: string;
};
type AgentCfg = {
  agent_name: string;
  voice: string;
  tone: "warm" | "formal" | "brisk";
  business_hours: string;
  after_hours_message: string;
  max_call_minutes: number;
  extra_instructions: string;
  greeting: string;
  languages: string[];
  escalation_number: string;
};
type Rec = {
  id: string;
  kind: string;
  summary: string;
  customer_name: string;
  destination: string;
  delivered: boolean;
  error: string;
  created_at: string;
};

// ---------------------------------------------------------------- constants
const VOICES: { id: string; note: string }[] = [
  { id: "Puck", note: "Upbeat" },
  { id: "Kore", note: "Firm, clear" },
  { id: "Aoede", note: "Breezy" },
  { id: "Charon", note: "Informative" },
  { id: "Leda", note: "Youthful" },
  { id: "Orus", note: "Steady" },
  { id: "Zephyr", note: "Bright" },
  { id: "Fenrir", note: "Energetic" },
];
const TONES = [
  { id: "warm", label: "Warm", note: "Friendly front desk" },
  { id: "formal", label: "Formal", note: "Polite and precise" },
  { id: "brisk", label: "Brisk", note: "Answer first" },
] as const;
const LANGS = [
  { id: "en-IN", label: "English" },
  { id: "hi-IN", label: "Hindi" },
  { id: "ta-IN", label: "Tamil" },
  { id: "te-IN", label: "Telugu" },
  { id: "kn-IN", label: "Kannada" },
  { id: "mr-IN", label: "Marathi" },
];
const FIELD_LABEL: Record<string, string> = {
  created_at: "Time",
  kind: "Type",
  summary: "Summary",
  details: "Details",
  customer_name: "Customer name",
  callback_number: "Callback number",
  caller_number: "Caller ID",
  verified: "Verified",
  channel: "Channel",
  call_id: "Call ID",
  status: "Status",
};

// ---------------------------------------------------------------- sample data (signed out)
const SAMPLE_SCOPE: Scope = {
  db_type: "mongo",
  all_allowed: false,
  discovery_stale: false,
  objects: [
    { name: "orders", allowed: true, rows: 18402 },
    { name: "shipments", allowed: true, rows: 17950 },
    { name: "products", allowed: true, rows: 1260 },
    { name: "customers", allowed: true, rows: 9310 },
    { name: "payments", allowed: false, rows: 18011 },
    { name: "admin_users", allowed: false, rows: 14 },
    { name: "supplier_contracts", allowed: false, rows: 88 },
  ],
};
const SAMPLE_WRITE: WriteCfg = {
  kind: "sheets",
  ready: true,
  captures: ["order", "callback", "complaint"],
  capture_options: {
    order: "New orders or order changes",
    booking: "Bookings, reservations and appointments",
    callback: "Callback requests",
    complaint: "Complaints and issues",
    request: "Any other request or lead",
  },
  fields: Object.keys(FIELD_LABEL),
  sheets: { oauth_configured: true, connected: true, google_email: "owner@shopkart.in", spreadsheet_url: "" },
  database: { db_type: "", url: "", table: "", column_map: {}, privilege_check: {} },
  last_error: "",
};
const SAMPLE_AGENT: AgentCfg = {
  agent_name: "Nexa",
  voice: "Kore",
  tone: "warm",
  business_hours: "Mon–Sat, 9 am – 9 pm IST",
  after_hours_message: "We're closed now. I can take a callback request and the team will call you tomorrow.",
  max_call_minutes: 8,
  extra_instructions: "Mention free returns within 7 days when someone asks about a damaged item.",
  greeting: "Welcome to ShopKart. How can I help you today?",
  languages: ["en-IN", "hi-IN"],
  escalation_number: "+91 80 4718 2200",
};
const SAMPLE_MINUTES_AGO = [4, 38, 180];
const SAMPLE_RECORDS: Rec[] = [
  { id: "rec_a91f20", kind: "callback", summary: "Call back about a refund for ORD1188 after 6 pm", customer_name: "Priya", destination: "sheets", delivered: true, error: "", created_at: "" },
  { id: "rec_7c11e4", kind: "order", summary: "Add a second charger to ORD1204 before it ships", customer_name: "Arjun", destination: "sheets", delivered: true, error: "", created_at: "" },
  { id: "rec_1d02bb", kind: "complaint", summary: "Delivered box was damaged, wants replacement", customer_name: "Meera", destination: "sheets", delivered: true, error: "", created_at: "" },
];

function ago(iso: string, now: number, sampleIdx = -1) {
  if (!now) return "";
  if (!iso) iso = new Date(now - (SAMPLE_MINUTES_AGO[sampleIdx] ?? 0) * 60e3).toISOString();
  const s = Math.max(1, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

const input =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none transition placeholder:text-ink-500 focus:border-brand-300 focus:ring-4 focus:ring-brand-50";

const subscribeToken = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener("nexora-token", cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener("nexora-token", cb);
  };
};

// ---------------------------------------------------------------- page
export default function SettingsPage() {
  const token = useSyncExternalStore(subscribeToken, getToken, () => "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Signed out, the page shows sample data; signing in replaces it with the tenant's real settings.
  const [scope, setScope] = useState<Scope | null>(SAMPLE_SCOPE);
  const [allowed, setAllowed] = useState<Set<string>>(() => new Set(SAMPLE_SCOPE.objects.filter((o) => o.allowed).map((o) => o.name)));
  const [filter, setFilter] = useState("");
  const [write, setWrite] = useState<WriteCfg | null>(SAMPLE_WRITE);
  const [agent, setAgent] = useState<AgentCfg | null>(SAMPLE_AGENT);
  const [records, setRecords] = useState<Rec[]>(SAMPLE_RECORDS);
  // wall-clock time is read after mount only, so prerendering stays deterministic
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setTimeout(tick, 0);
    const iv = window.setInterval(tick, 30_000);
    return () => {
      window.clearTimeout(id);
      window.clearInterval(iv);
    };
  }, []);

  const [dbUrl, setDbUrl] = useState("");
  const [dbTable, setDbTable] = useState("");
  const [columns, setColumns] = useState<string[]>([]);
  const [colMap, setColMap] = useState<Record<string, string>>({});
  const [dbWarning, setDbWarning] = useState("");
  const [script, setScript] = useState("");

  const [notice, setNotice] = useState<{ tone: "ok" | "err" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const live = Boolean(token);

  const flash = (tone: "ok" | "err" | "info", text: string) => {
    setNotice({ tone, text });
    window.setTimeout(() => setNotice((n) => (n?.text === text ? null : n)), 5000);
  };

  const loadAll = useCallback(async () => {
    const [s, w, a, r] = await Promise.allSettled([
      api<Scope>("/settings/read-scope"),
      api<WriteCfg>("/settings/write"),
      api<AgentCfg>("/agent/config"),
      api<Rec[]>("/records?limit=25"),
    ]);
    if (s.status === "fulfilled") {
      setScope(s.value);
      setAllowed(new Set(s.value.objects.filter((o) => o.allowed).map((o) => o.name)));
    } else {
      setScope(null);
      setAllowed(new Set());
    }
    if (w.status === "fulfilled") {
      setWrite(w.value);
      setDbTable(w.value.database.table);
      setColMap(w.value.database.column_map);
    }
    setAgent(a.status === "fulfilled" ? a.value : { ...SAMPLE_AGENT, agent_name: "Nexa", extra_instructions: "", business_hours: "", after_hours_message: "" });
    setRecords(r.status === "fulfilled" ? r.value : []);
    if (s.status === "rejected") flash("info", s.reason?.message || "Connect a database to choose tables.");
  }, []);

  useEffect(() => {
    // loadAll awaits the API before setting any state, so this does not cascade renders.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (token) loadAll();
  }, [token, loadAll]);

  useEffect(() => {
    const g = new URLSearchParams(window.location.search).get("google");
    const msg: Record<string, ["ok" | "err", string]> = {
      connected: ["ok", "Google connected. Your agent log Sheet is ready in your Drive."],
      denied: ["err", "Google sign-in was cancelled."],
      error: ["err", "Google sign-in failed. Try again."],
    };
    if (g && msg[g]) queueMicrotask(() => flash(...msg[g]));
  }, []);

  async function signIn(mode: "login" | "register") {
    try {
      const payload = mode === "register" ? { org_name: "NEXORA Demo", business_type: "", email, password } : { email, password };
      const data = await api<{ token: string }>(`/auth/${mode}`, { json: payload });
      localStorage.setItem("nexora_token", data.token);
      window.dispatchEvent(new Event("nexora-token"));
    } catch (e) {
      flash("err", (e as Error).message);
    }
  }

  // ------------------------------------------------ read scope
  const dirtyScope = useMemo(() => {
    if (!scope) return false;
    const orig = new Set(scope.objects.filter((o) => o.allowed).map((o) => o.name));
    return orig.size !== allowed.size || [...allowed].some((n) => !orig.has(n));
  }, [scope, allowed]);

  const toggle = (name: string) =>
    setAllowed((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  async function saveScope() {
    if (!allowed.size) return flash("err", "Allow at least one table, or the agent has nothing to answer from.");
    if (!live) {
      setScope((s) => s && { ...s, objects: s.objects.map((o) => ({ ...o, allowed: allowed.has(o.name) })) });
      return flash("ok", "Sample updated. Sign in to save for real.");
    }
    setBusy("scope");
    try {
      const r = await api<{ paused_tools: string[] }>("/settings/read-scope", { method: "PUT", json: { objects: [...allowed] } });
      await loadAll();
      flash(
        "ok",
        r.paused_tools.length
          ? `Saved. Paused ${r.paused_tools.length} tool(s) that used blocked tables: ${r.paused_tools.join(", ")}. Re-run discovery to rebuild.`
          : "Read access saved. Re-run discovery so the agent learns only these tables.",
      );
    } catch (e) {
      flash("err", (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function rediscover() {
    setBusy("discover");
    try {
      await api("/discovery/run", { method: "POST" });
      flash("ok", "Discovery started on the allowed tables. Review it on the Discovery page.");
    } catch (e) {
      flash("err", (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  // ------------------------------------------------ write target
  async function saveWrite(kind: WriteKind, captures?: string[]) {
    if (!write) return;
    const next = { ...write, kind, captures: captures ?? write.captures };
    setWrite(next);
    if (!live) return;
    try {
      setWrite(await api<WriteCfg>("/settings/write", { method: "PUT", json: { kind, captures: next.captures } }));
    } catch (e) {
      flash("err", (e as Error).message);
    }
  }

  const toggleCapture = (k: string) => {
    if (!write) return;
    const has = write.captures.includes(k);
    const next = has ? write.captures.filter((c) => c !== k) : [...write.captures, k];
    if (!next.length) return flash("err", "Keep at least one kind, or switch writing off.");
    saveWrite(write.kind, next);
  };

  async function connectGoogle() {
    if (!live) return flash("info", "Sign in first. Google will ask to let NEXORA create one Sheet in your Drive.");
    try {
      const { url } = await api<{ url: string }>("/google/oauth/start");
      window.location.href = url;
    } catch (e) {
      flash("err", (e as Error).message);
    }
  }

  async function disconnectGoogle() {
    try {
      setWrite(await api<WriteCfg>("/google/disconnect", { method: "POST" }));
    } catch (e) {
      flash("err", (e as Error).message);
    }
  }

  async function saveDatabase(withMap: boolean) {
    if (!live) return flash("info", "Sign in to connect a write table.");
    setBusy("db");
    try {
      const r = await api<WriteCfg & { columns: string[]; warning: string; script: string }>("/settings/write/database", {
        method: "PUT",
        json: { url: dbUrl || undefined, table: dbTable, column_map: withMap ? colMap : undefined },
      });
      setWrite(r);
      setColumns(r.columns);
      setColMap(r.database.column_map);
      setDbWarning(r.warning);
      setScript(r.script);
      setDbUrl("");
      flash("ok", withMap ? "Column mapping saved." : `Connected to ${dbTable}. Check the column mapping below.`);
    } catch (e) {
      flash("err", (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function loadScript() {
    try {
      const db = scope?.db_type === "mongo" ? "mongo" : "postgres";
      const r = await api<{ script: string }>(`/settings/write/script?db_type=${db}&table=${encodeURIComponent(dbTable || "nexora_requests")}`);
      setScript(r.script);
    } catch (e) {
      flash("err", (e as Error).message);
    }
  }

  async function testWrite() {
    if (!live) return flash("info", "Sign in to send a test row.");
    setBusy("test");
    try {
      const r = await api<{ delivered: boolean; destination: string; error: string }>("/settings/write/test", { method: "POST" });
      flash(r.delivered ? "ok" : "err", r.delivered ? `Test row written to your ${r.destination === "sheets" ? "Google Sheet" : "table"}.` : r.error);
      setRecords(await api<Rec[]>("/records?limit=25"));
    } catch (e) {
      flash("err", (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function retry() {
    try {
      const r = await api<{ delivered: number }>("/records/retry", { method: "POST" });
      flash("ok", `${r.delivered} queued record(s) delivered.`);
      setRecords(await api<Rec[]>("/records?limit=25"));
    } catch (e) {
      flash("err", (e as Error).message);
    }
  }

  // ------------------------------------------------ persona
  const setA = <K extends keyof AgentCfg>(k: K, v: AgentCfg[K]) => setAgent((a) => (a ? { ...a, [k]: v } : a));

  async function saveAgent() {
    if (!agent) return;
    if (!live) return flash("ok", "Sample updated. Sign in to save for real.");
    setBusy("agent");
    try {
      const { agent_name, voice, tone, business_hours, after_hours_message, max_call_minutes, extra_instructions, greeting, languages, escalation_number } = agent;
      setAgent(
        await api<AgentCfg>("/agent/config", {
          method: "PUT",
          json: { agent_name, voice, tone, business_hours, after_hours_message, max_call_minutes, extra_instructions, greeting, languages, escalation_number },
        }),
      );
      flash("ok", "Voice settings saved. Publish the blueprint to put them on the phone line.");
    } catch (e) {
      flash("err", (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  // ------------------------------------------------ derived
  const tables = (scope?.objects || []).map((o) => ({ name: o.name, rows: o.rows, allowed: allowed.has(o.name) }));
  const visibleTables = tables.filter((t) => t.name.toLowerCase().includes(filter.toLowerCase()));
  const mapWrite: MapWrite = !write
    ? { kind: "none", label: "Not set", sub: "", ready: false }
    : write.kind === "sheets"
      ? { kind: "sheets", label: "Google Sheet", sub: write.sheets.google_email || "your Google Drive", ready: write.ready }
      : write.kind === "database"
        ? { kind: "database", label: write.database.table || "Database table", sub: write.database.url || "separate write credential", ready: write.ready }
        : { kind: "none", label: "No writes", sub: "read-only agent", ready: false };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agent settings"
        description="Choose what your voice agent may read, where it may write, and how it sounds. Nothing else is reachable."
        actions={
          live ? (
            <button onClick={loadAll} className={btn.secondary}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </button>
          ) : (
            <Badge tone="amber">Sample data</Badge>
          )
        }
      />

      {!live && (
        <div className="flex flex-col gap-3 border-y border-slate-200 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink-900">
            <KeyRound className="h-4 w-4 text-brand-600" /> Sign in to {API_BASE} to edit your real settings
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm" />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm" />
            <button onClick={() => signIn("login")} className={btn.secondary}>Sign in</button>
            <button onClick={() => signIn("register")} className={btn.primary}>Register</button>
          </div>
        </div>
      )}

      {notice && (
        <div
          className={`fade-up flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${
            notice.tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : notice.tone === "err" ? "border-rose-200 bg-rose-50 text-rose-800" : "border-slate-200 bg-white text-ink-700"
          }`}
        >
          {notice.tone === "err" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <Check className="mt-0.5 h-4 w-4 shrink-0" />}
          {notice.text}
        </div>
      )}

      {/* Permission map */}
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-1 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-[15px] font-semibold">Permission map</h2>
            <p className="text-xs text-ink-500">Updates as you change the settings below</p>
          </div>
          <div className="flex gap-3 text-[11px] text-ink-500">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-sky-500" /> readable</span>
            <span className="flex items-center gap-1.5"><Lock className="h-3 w-3" /> blocked</span>
            <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-brand-500" /> write lane</span>
          </div>
        </div>
        <div className="bg-grid px-3 py-4 sm:px-6">
          {tables.length ? (
            <PermissionMap tables={tables} agentName={agent?.agent_name || "Agent"} voice={agent?.voice || "Puck"} write={mapWrite} />
          ) : (
            <p className="py-16 text-center text-sm text-ink-500">Connect a database to see which tables the agent can reach.</p>
          )}
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        {/* ---------------------------------------------------- READ */}
        <Card>
          <CardHeader
            title="1 · What the AI may read"
            subtitle="Unticked tables are invisible to discovery, tool generation and every call"
            action={<Badge tone="sky">{allowed.size} of {tables.length} allowed</Badge>}
          />
          <div className="space-y-3 p-5">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" />
                <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter tables" className={`${input} pl-9`} />
              </div>
              <button className={btn.ghost} onClick={() => setAllowed(new Set(tables.map((t) => t.name)))}>All</button>
              <button className={btn.ghost} onClick={() => setAllowed(new Set())}>None</button>
            </div>
            <ul className="max-h-[340px] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
              {visibleTables.map((t) => (
                <li key={t.name}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 transition hover:bg-slate-50">
                    <input type="checkbox" checked={t.allowed} onChange={() => toggle(t.name)} className="h-4 w-4 accent-[#c4410c]" />
                    <Database className={`h-4 w-4 ${t.allowed ? "text-ink-700" : "text-ink-300"}`} />
                    <span className={`flex-1 font-mono text-sm ${t.allowed ? "text-ink-900" : "text-ink-500 line-through"}`}>{t.name}</span>
                    {t.rows != null && <span className="font-mono text-[11px] text-ink-500">{t.rows.toLocaleString()} rows</span>}
                    {t.allowed ? <Badge tone="sky">read</Badge> : <Badge>blocked</Badge>}
                  </label>
                </li>
              ))}
              {!visibleTables.length && <li className="px-3 py-6 text-center text-sm text-ink-500">No tables</li>}
            </ul>
            <p className="flex items-start gap-2 text-xs text-ink-500">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              The read connection stays read-only. Blocking a table here also pauses any live tool that used it.
            </p>
            <div className="flex flex-wrap gap-2">
              <button className={btn.primary} disabled={!dirtyScope || busy === "scope"} onClick={saveScope}>
                <Save className="h-4 w-4" /> Save read access
              </button>
              {(scope?.discovery_stale || (!dirtyScope && live)) && (
                <button className={btn.secondary} disabled={busy === "discover"} onClick={rediscover}>
                  <RefreshCw className={`h-4 w-4 ${busy === "discover" ? "animate-spin" : ""}`} /> Re-run discovery
                </button>
              )}
              {scope?.discovery_stale && <Badge tone="amber">Discovery is out of date with this selection</Badge>}
            </div>
          </div>
        </Card>

        {/* ---------------------------------------------------- WRITE */}
        <Card>
          <CardHeader title="2 · Where the agent may write" subtitle="Append-only. The agent can never change or delete your data." />
          <div className="space-y-4 p-5">
            <div className="grid gap-2 sm:grid-cols-3">
              {(
                [
                  { k: "sheets", icon: FileSpreadsheet, t: "Google Sheet", d: "Default. A new Sheet in your Drive" },
                  { k: "database", icon: Database, t: "My database", d: "One table you choose" },
                  { k: "none", icon: Lock, t: "Don't write", d: "Read-only agent" },
                ] as const
              ).map((o) => {
                const on = write?.kind === o.k;
                const Icon = o.icon;
                return (
                  <button
                    key={o.k}
                    onClick={() => saveWrite(o.k)}
                    className={`rounded-xl border p-3 text-left transition ${on ? "border-ink-900 bg-white shadow-lift" : "border-slate-200 bg-slate-50/60 hover:border-slate-300"}`}
                  >
                    <div className="flex items-center justify-between">
                      <Icon className={`h-5 w-5 ${on ? "text-brand-600" : "text-ink-500"}`} />
                      <span className={`grid h-4 w-4 place-items-center rounded-full border ${on ? "border-brand-600 bg-brand-600" : "border-slate-300"}`}>
                        {on && <Check className="h-3 w-3 text-white" />}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-semibold">{o.t}</p>
                    <p className="text-[11px] text-ink-500">{o.d}</p>
                  </button>
                );
              })}
            </div>

            {write?.kind === "sheets" && (
              <div className="rounded-xl border border-slate-200 p-4">
                {write.sheets.connected ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
                      <FileSpreadsheet className="h-5 w-5" />
                    </span>
                    <div className="flex-1">
                      <p className="text-sm font-semibold">Writing to your agent log Sheet</p>
                      <p className="text-xs text-ink-500">{write.sheets.google_email}</p>
                    </div>
                    {write.sheets.spreadsheet_url && (
                      <a href={write.sheets.spreadsheet_url} target="_blank" rel="noreferrer" className={btn.secondary}>
                        Open Sheet <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    <button onClick={disconnectGoogle} className={btn.ghost}>Disconnect</button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-sm text-ink-700">
                      Sign in with Google and NEXORA creates one Sheet, <span className="font-medium">“NEXORA · Voice agent log”</span>, in your Drive. Every order,
                      booking or callback the agent takes appears there as a new row, live.
                    </p>
                    <button onClick={connectGoogle} className={btn.dark} disabled={live && !write.sheets.oauth_configured}>
                      <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
                        <path fill="#fff" d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.66 4.1-5.35 4.1-3.22 0-5.85-2.67-5.85-5.96S8.78 6.26 12 6.26c1.83 0 3.06.78 3.76 1.45l2.56-2.47C16.7 3.73 14.56 2.8 12 2.8 6.92 2.8 2.8 6.92 2.8 12s4.12 9.2 9.2 9.2c5.31 0 8.83-3.73 8.83-8.99 0-.6-.07-1.06-.15-1.51z" />
                      </svg>
                      Connect Google
                    </button>
                    <p className="text-[11px] text-ink-500">
                      {live && !write.sheets.oauth_configured
                        ? "Google sign-in isn't configured on the server yet (GOOGLE_CLIENT_ID). Records are kept in NEXORA until it is."
                        : "Permission asked: drive.file only. NEXORA can open the Sheet it creates, nothing else in your Drive."}
                    </p>
                  </div>
                )}
              </div>
            )}

            {write?.kind === "database" && (
              <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                <p className="text-xs text-ink-500">
                  Use a <span className="font-medium text-ink-700">separate</span> user that can only INSERT into one table. Your read connection is never used to write.
                </p>
                <input
                  value={dbUrl}
                  onChange={(e) => setDbUrl(e.target.value)}
                  placeholder={write.database.url || "postgresql://nexora_writer:…@host/db  or  mongodb+srv://…/db"}
                  className={`${input} font-mono`}
                />
                <div className="flex gap-2">
                  <input value={dbTable} onChange={(e) => setDbTable(e.target.value)} placeholder="Table or collection, e.g. call_requests" className={`${input} font-mono`} />
                  <button className={btn.primary} disabled={!dbTable || busy === "db"} onClick={() => saveDatabase(false)}>
                    {busy === "db" ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Database className="h-4 w-4" />} Check
                  </button>
                </div>
                {dbWarning && (
                  <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {dbWarning}
                  </p>
                )}
                {(columns.length > 0 || Object.keys(colMap).length > 0) && (
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-500">Column mapping</p>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                      {write.fields.map((f) => (
                        <label key={f} className="flex items-center gap-2 text-xs">
                          <span className="w-28 shrink-0 text-ink-700">{FIELD_LABEL[f] || f}</span>
                          <select
                            value={colMap[f] || ""}
                            onChange={(e) => setColMap((m) => ({ ...m, [f]: e.target.value }))}
                            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs"
                          >
                            <option value="">— skip —</option>
                            {(columns.length ? columns : Object.values(colMap)).map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                    <button className={`${btn.secondary} mt-3`} onClick={() => saveDatabase(true)}>
                      <Save className="h-4 w-4" /> Save mapping
                    </button>
                  </div>
                )}
                <div>
                  {!script ? (
                    <button className="text-xs font-medium text-brand-700 underline-offset-2 hover:underline" onClick={loadScript}>
                      Show the SQL to create an insert-only user
                    </button>
                  ) : (
                    <div className="relative">
                      <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-ink-700">{script}</pre>
                      <button
                        className="absolute right-2 top-2 rounded-md bg-white p-1.5 text-ink-500 shadow-soft"
                        onClick={() => {
                          navigator.clipboard?.writeText(script);
                          setCopied(true);
                          setTimeout(() => setCopied(false), 1400);
                        }}
                        aria-label="Copy script"
                      >
                        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {write && write.kind !== "none" && (
              <>
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-500">The agent may save</p>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(write.capture_options).map(([k, d]) => {
                      const on = write.captures.includes(k);
                      return (
                        <button
                          key={k}
                          title={d}
                          onClick={() => toggleCapture(k)}
                          className={`rounded-full border px-3 py-1.5 text-xs font-medium capitalize transition ${
                            on ? "border-ink-900 bg-ink-900 text-paper" : "border-slate-200 bg-white text-ink-700 hover:border-slate-300"
                          }`}
                        >
                          {on && <Check className="mr-1 inline h-3 w-3" />}
                          {k}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button className={btn.secondary} onClick={testWrite} disabled={busy === "test"}>
                    <Send className="h-4 w-4" /> Send a test row
                  </button>
                  {write.last_error && <span className="text-xs text-rose-700">Last error: {write.last_error}</span>}
                </div>
              </>
            )}
          </div>
        </Card>
      </div>

      {/* ---------------------------------------------------- PERSONA */}
      {agent && (
        <Card>
          <CardHeader
            title="3 · Voice & behaviour"
            subtitle="Saved to the working blueprint; goes live when you publish"
            action={
              <button className={btn.primary} onClick={saveAgent} disabled={busy === "agent"}>
                <Save className="h-4 w-4" /> Save voice settings
              </button>
            }
          />
          <div className="grid gap-8 p-5 lg:grid-cols-2">
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs font-medium text-ink-700">
                  Agent name
                  <input value={agent.agent_name} maxLength={40} onChange={(e) => setA("agent_name", e.target.value)} className={`${input} mt-1`} />
                </label>
                <label className="text-xs font-medium text-ink-700">
                  Transfer calls to
                  <input value={agent.escalation_number} onChange={(e) => setA("escalation_number", e.target.value)} placeholder="+91…" className={`${input} mt-1 font-mono`} />
                </label>
              </div>
              <div>
                <p className="text-xs font-medium text-ink-700">Voice</p>
                <div className="mt-1 grid grid-cols-4 gap-2">
                  {VOICES.map((v) => {
                    const on = agent.voice === v.id;
                    return (
                      <button
                        key={v.id}
                        onClick={() => setA("voice", v.id)}
                        className={`rounded-xl border px-2 py-2 text-left transition ${on ? "border-ink-900 bg-white shadow-soft" : "border-slate-200 hover:border-slate-300"}`}
                      >
                        <span className="flex h-3 items-end gap-[2px]">
                          {[3, 7, 5, 9, 4].map((h, i) => (
                            <span key={i} className={`w-[3px] rounded-full ${on ? "wave-bar bg-brand-500" : "bg-slate-300"}`} style={{ height: h + 2, animationDelay: `${i * 0.1}s` }} />
                          ))}
                        </span>
                        <span className="mt-1 block text-sm font-semibold">{v.id}</span>
                        <span className="block text-[10px] text-ink-500">{v.note}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-ink-700">Tone</p>
                <div className="mt-1 flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                  {TONES.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setA("tone", t.id)}
                      className={`flex-1 rounded-lg px-3 py-1.5 text-left transition ${agent.tone === t.id ? "bg-white shadow-soft" : "text-ink-500"}`}
                    >
                      <span className="block text-sm font-semibold">{t.label}</span>
                      <span className="block text-[10px] text-ink-500">{t.note}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-ink-700">Languages</p>
                <div className="mt-1 flex flex-wrap gap-2">
                  {LANGS.map((l) => {
                    const on = agent.languages.includes(l.id);
                    return (
                      <button
                        key={l.id}
                        onClick={() =>
                          setA("languages", on ? agent.languages.filter((x) => x !== l.id).length ? agent.languages.filter((x) => x !== l.id) : agent.languages : [...agent.languages, l.id])
                        }
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition ${on ? "border-sky-600 bg-sky-50 text-sky-700" : "border-slate-200 text-ink-700"}`}
                      >
                        {l.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <label className="block text-xs font-medium text-ink-700">
                Greeting
                <input value={agent.greeting} onChange={(e) => setA("greeting", e.target.value)} className={`${input} mt-1`} />
              </label>
              <div className="grid grid-cols-[1fr_140px] gap-3">
                <label className="text-xs font-medium text-ink-700">
                  Business hours
                  <input value={agent.business_hours} maxLength={120} onChange={(e) => setA("business_hours", e.target.value)} placeholder="Mon–Sat, 9 am – 9 pm" className={`${input} mt-1`} />
                </label>
                <label className="text-xs font-medium text-ink-700">
                  Max call · {agent.max_call_minutes} min
                  <input type="range" min={2} max={30} value={agent.max_call_minutes} onChange={(e) => setA("max_call_minutes", Number(e.target.value))} className="mt-3 w-full accent-[#c4410c]" />
                </label>
              </div>
              <label className="block text-xs font-medium text-ink-700">
                After-hours message
                <input value={agent.after_hours_message} maxLength={300} onChange={(e) => setA("after_hours_message", e.target.value)} placeholder="We're closed now…" className={`${input} mt-1`} />
              </label>
              <label className="block text-xs font-medium text-ink-700">
                Extra instructions for the agent
                <textarea
                  value={agent.extra_instructions}
                  maxLength={1500}
                  rows={4}
                  onChange={(e) => setA("extra_instructions", e.target.value)}
                  placeholder="e.g. Always offer to take a callback if the caller asks for a discount."
                  className={`${input} mt-1 resize-none`}
                />
                <span className="mt-1 block text-right text-[10px] text-ink-500">{agent.extra_instructions.length}/1500 · cannot override safety rules</span>
              </label>
            </div>
          </div>
        </Card>
      )}

      {/* ---------------------------------------------------- RECORDS */}
      <Card>
        <CardHeader
          title="What the agent saved"
          subtitle="Kept in NEXORA first, then delivered. Nothing is lost if your Sheet or table is down."
          action={
            live && records.some((r) => !r.delivered) ? (
              <button className={btn.secondary} onClick={retry}>
                <RefreshCw className="h-4 w-4" /> Retry queued
              </button>
            ) : undefined
          }
        />
        {records.length ? (
          <ul className="divide-y divide-slate-100">
            {records.map((r) => (
              <li key={r.id} className="flex items-center gap-4 px-5 py-3">
                <Badge tone={r.kind === "complaint" ? "red" : r.kind === "order" || r.kind === "booking" ? "blue" : "gray"}>{r.kind}</Badge>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{r.summary}</p>
                  <p className="text-[11px] text-ink-500" suppressHydrationWarning>
                    {r.customer_name || "Unknown caller"} · {ago(r.created_at, now, SAMPLE_RECORDS.indexOf(r))}
                  </p>
                </div>
                {r.delivered ? (
                  <Badge tone="green">
                    <Check className="h-3 w-3" /> {r.destination === "sheets" ? "in Sheet" : "in table"}
                  </Badge>
                ) : (
                  <span title={r.error}>
                    <Badge tone="amber">queued</Badge>
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 py-10 text-center text-sm text-ink-500">Nothing saved yet. Orders, bookings and callbacks the agent takes appear here.</p>
        )}
      </Card>
    </div>
  );
}

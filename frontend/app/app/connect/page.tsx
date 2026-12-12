"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Database,
  FileText,
  Leaf,
  Loader2,
  Lock,
  LogIn,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { Badge, Card, CardHeader, PageHeader, btn } from "@/components/app/ui";
import { ApiError, api } from "@/lib/api";

// ---------------------------------------------------------------- backend shapes (backend/app/api/setup.py)
type DbType = "postgres" | "mongo" | "sqlite";
type Step = { check: string; ok: boolean; details?: string[] };
type ConnectResult = {
  accepted: boolean;
  steps: Step[];
  message?: string;
  connection?: { id: string; db_type: string; url: string; objects: string[] };
};
type CurrentConnection =
  | { connected: false }
  | {
      connected: true;
      id: string;
      db_type: string;
      url: string;
      privilege_check: { can_write?: boolean; reasons?: string[]; readable_objects?: string[] } | null;
      last_checked_at: string | null;
    };

const DB_OPTIONS = [
  { id: "postgres", name: "PostgreSQL", text: "Tables, keys and indexes", icon: Database, tint: "bg-sky-50 text-sky-600" },
  { id: "mongo", name: "MongoDB", text: "Collections and nested documents", icon: Leaf, tint: "bg-emerald-50 text-emerald-600" },
  { id: "sqlite", name: "SQLite", text: "A local file, opened read-only", icon: FileText, tint: "bg-amber-50 text-amber-600" },
] as const;

const PLACEHOLDER: Record<DbType, string> = {
  postgres: "postgresql://nexora_reader:<password>@db.example.com:5432/shop",
  mongo: "mongodb+srv://nexora_reader:<password>@cluster0.example.mongodb.net/shop",
  sqlite: "sqlite:///file:C:/path/to/shop.db?mode=ro&uri=true",
};

const STEPS = ["Choose database", "Create read-only user", "Connect", "Safety checks"];

const DB_LABEL: Record<string, string> = { postgres: "PostgreSQL", mongo: "MongoDB", sqlite: "SQLite" };

/** Never show a password from a URL, even if the backend's error text happens to contain one. */
function redact(text: string): string {
  return text.replace(/(\w+:\/\/[^:/@\s]+):[^@\s]+@/g, "$1:••••••@");
}

export default function ConnectPage() {
  const [step, setStep] = useState(0);
  const [db, setDb] = useState<DbType>("postgres");
  const [dbName, setDbName] = useState("shop");
  const [objects, setObjects] = useState("");
  const [script, setScript] = useState("");
  const [scriptErr, setScriptErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<ConnectResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"script" | "connect" | null>(null);
  const [current, setCurrent] = useState<CurrentConnection | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);

  const loadCurrent = useCallback(async () => {
    try {
      setCurrent(await api<CurrentConnection>("/connections"));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setNeedsLogin(true);
      else setCurrent(null);
    }
  }, []);

  useEffect(() => {
    // loadCurrent awaits the API before setting any state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadCurrent();
  }, [loadCurrent]);

  function fail(e: unknown, set: (m: string) => void) {
    if (e instanceof ApiError && e.status === 401) {
      setNeedsLogin(true);
      return;
    }
    set(redact((e as Error).message || "Something went wrong"));
  }

  async function loadScript(kind: DbType = db) {
    if (kind === "sqlite") return;
    setBusy("script");
    setScriptErr("");
    try {
      const q = new URLSearchParams({ db_type: kind, database: dbName.trim() || "shop", objects: objects.trim() });
      const r = await api<{ db_type: string; script: string }>(`/connections/script?${q}`);
      setScript(r.script);
    } catch (e) {
      fail(e, setScriptErr);
    } finally {
      setBusy(null);
    }
  }

  async function connect() {
    if (url.trim().length < 8) {
      setError("Paste the full connection URL.");
      return;
    }
    setStep(3);
    setBusy("connect");
    setResult(null);
    setError("");
    try {
      const r = await api<ConnectResult>("/connections", { json: { url: url.trim() } });
      setResult(r);
      if (r.accepted) {
        setUrl(""); // drop the secret from memory once it is stored encrypted
        loadCurrent();
      }
    } catch (e) {
      fail(e, setError);
    } finally {
      setBusy(null);
    }
  }

  function next() {
    if (step === 0) {
      setScript("");
      if (db !== "sqlite") loadScript(db);
      setStep(1);
    } else if (step === 1) {
      setStep(2);
    } else if (step === 2) {
      connect();
    }
  }

  const copy = () => {
    navigator.clipboard?.writeText(script);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const accepted = result?.accepted === true;
  const unit = db === "mongo" ? "collections" : "tables";

  return (
    <div className="space-y-6">
      <PageHeader title="Connect your database" description="NEXORA only ever needs read-only access. Your database enforces it." />

      {needsLogin && (
        <div className="fade-up flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" /> Please sign in to connect a database.
          </span>
          <Link href="/login" className={btn.secondary}>
            <LogIn className="h-4 w-4" /> Sign in
          </Link>
        </div>
      )}

      {current?.connected && (
        <Card>
          <CardHeader
            title="Current connection"
            subtitle="Connecting a new database replaces this one"
            action={
              <Badge tone={current.privilege_check?.can_write ? "amber" : "green"}>
                <ShieldCheck className="h-3 w-3" /> {current.privilege_check?.can_write ? "Write-capable (demo override)" : "Read-only"}
              </Badge>
            }
          />
          <div className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-medium text-ink-500">{DB_LABEL[current.db_type] ?? current.db_type}</p>
              <p className="mt-0.5 truncate font-mono text-[13px] text-ink-900" title={current.url}>
                {current.url}
              </p>
              <p className="mt-1 text-xs text-ink-500">
                {current.privilege_check?.readable_objects?.length
                  ? `${current.privilege_check.readable_objects.length} ${current.db_type === "mongo" ? "collections" : "tables"} readable`
                  : "Visible objects are listed after discovery"}
                {current.last_checked_at ? ` · last checked ${current.last_checked_at.slice(0, 16).replace("T", " ")}` : ""}
              </p>
            </div>
            <Link href="/app/discovery" className={`${btn.secondary} shrink-0`}>
              Go to discovery <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </Card>
      )}

      <Card className="p-2">
        <ol className="grid grid-cols-2 gap-1 sm:grid-cols-4">
          {STEPS.map((s, i) => (
            <li
              key={s}
              className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm ${i === step ? "bg-brand-50 font-semibold text-brand-700" : "text-ink-500"}`}
            >
              <span
                className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                  i < step || (i === 3 && accepted) ? "bg-emerald-500 text-white" : i === step ? "bg-brand-600 text-white" : "bg-slate-100 text-ink-500"
                }`}
              >
                {i < step || (i === 3 && accepted) ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </span>
              {s}
            </li>
          ))}
        </ol>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card className="p-6 sm:p-8">
          {step === 0 && (
            <div className="fade-up">
              <h2 className="text-lg font-semibold">Which database do you use?</h2>
              <p className="mt-1 text-sm text-ink-500">We generate the right access script for it.</p>
              <div className="mt-6 grid gap-4 sm:grid-cols-3">
                {DB_OPTIONS.map((o) => (
                  <button
                    key={o.id}
                    onClick={() => setDb(o.id)}
                    className={`rounded-2xl border-2 p-5 text-left transition ${
                      db === o.id ? "border-brand-500 bg-brand-50/40 ring-4 ring-brand-50" : "border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <span className={`grid h-11 w-11 place-items-center rounded-xl ${o.tint}`}>
                      <o.icon className="h-5 w-5" />
                    </span>
                    <p className="mt-4 font-semibold">{o.name}</p>
                    <p className="text-sm text-ink-500">{o.text}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 1 && db === "sqlite" && (
            <div className="fade-up">
              <h2 className="text-lg font-semibold">Open the file read-only</h2>
              <p className="mt-1 text-sm text-ink-500">
                SQLite has no users. NEXORA checks that the file is opened in read-only mode, so add{" "}
                <span className="font-mono text-ink-700">?mode=ro&amp;uri=true</span> to the URL.
              </p>
              <pre className="mt-5 overflow-x-auto rounded-2xl border border-slate-200 bg-slate-50 p-4 font-mono text-[12px] leading-relaxed text-ink-700">
                {PLACEHOLDER.sqlite}
              </pre>
              <p className="mt-3 text-xs text-ink-500">A URL without read-only mode is refused.</p>
            </div>
          )}

          {step === 1 && db !== "sqlite" && (
            <div className="fade-up">
              <h2 className="text-lg font-semibold">Create a read-only user</h2>
              <p className="mt-1 text-sm text-ink-500">
                Run this script on your database. It grants read access to the listed {unit} only, with a freshly generated password.
              </p>
              <div className="mt-5 grid gap-3 sm:grid-cols-[180px_1fr_auto] sm:items-end">
                <label className="block text-xs font-medium text-ink-700">
                  Database name
                  <input
                    value={dbName}
                    onChange={(e) => setDbName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-[13px] outline-none focus:border-brand-300 focus:ring-4 focus:ring-brand-50"
                  />
                </label>
                <label className="block text-xs font-medium text-ink-700">
                  {db === "mongo" ? "Collections" : "Tables"} to share (comma separated)
                  <input
                    value={objects}
                    onChange={(e) => setObjects(e.target.value)}
                    placeholder="orders, customers, shipments"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-[13px] outline-none focus:border-brand-300 focus:ring-4 focus:ring-brand-50"
                  />
                </label>
                <button onClick={() => loadScript()} disabled={busy === "script"} className={btn.secondary}>
                  <RefreshCw className={`h-4 w-4 ${busy === "script" ? "animate-spin" : ""}`} /> Regenerate
                </button>
              </div>

              {scriptErr && (
                <p className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {scriptErr}
                </p>
              )}

              <div className="relative mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2">
                  <span className="font-mono text-xs text-ink-500">{db === "mongo" ? "mongosh" : "psql"}</span>
                  <button
                    onClick={copy}
                    disabled={!script}
                    className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-ink-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                {busy === "script" && !script ? (
                  <p className="flex items-center gap-2 p-4 text-sm text-ink-500">
                    <Loader2 className="h-4 w-4 animate-spin" /> Generating script…
                  </p>
                ) : (
                  <pre className="overflow-x-auto p-4 font-mono text-[12px] leading-relaxed text-ink-700">
                    {script || "No script yet. Press Regenerate."}
                  </pre>
                )}
              </div>
              <p className="mt-3 text-xs text-ink-500">Copy the password from the script now. NEXORA does not keep it.</p>
            </div>
          )}

          {step === 2 && (
            <div className="fade-up">
              <h2 className="text-lg font-semibold">Paste the connection URL</h2>
              <p className="mt-1 text-sm text-ink-500">
                Use the read-only {db === "sqlite" ? "file URL" : "user you just created"}. It is encrypted before it is stored and never shown again.
              </p>
              <label htmlFor="db-url" className="mt-6 block text-sm font-medium">
                Connection URL
              </label>
              <div className="relative mt-2">
                <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" />
                <input
                  id="db-url"
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value);
                    setError("");
                  }}
                  onKeyDown={(e) => e.key === "Enter" && connect()}
                  placeholder={PLACEHOLDER[db]}
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-3 font-mono text-[13px] outline-none transition focus:border-brand-300 focus:ring-4 focus:ring-brand-50"
                />
              </div>
              {error && (
                <p className="mt-3 flex items-start gap-2 text-sm text-rose-700">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
                </p>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="fade-up">
              <h2 className="text-lg font-semibold">{busy === "connect" ? "Running safety checks" : "Safety checks"}</h2>

              {busy === "connect" && (
                <p className="mt-6 flex items-center gap-3 text-sm text-ink-700">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-slate-100">
                    <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
                  </span>
                  Connecting and checking privileges…
                </p>
              )}

              {result && (
                <ul className="mt-6 space-y-3">
                  {result.steps.map((s) => (
                    <li key={s.check} className="text-sm">
                      <div className="flex items-center gap-3">
                        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${s.ok ? "bg-emerald-500 text-white" : "bg-rose-500 text-white"}`}>
                          {s.ok ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
                        </span>
                        {s.check}
                      </div>
                      {!!s.details?.length && (
                        <ul className="ml-10 mt-1 space-y-0.5 text-xs text-ink-500">
                          {s.details.map((d) => (
                            <li key={d}>• {redact(d)}</li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {(error || (result && !result.accepted)) && (
                <div className="fade-up mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-5">
                  <p className="flex items-center gap-2 font-semibold text-rose-700">
                    <ShieldAlert className="h-5 w-5" /> Connection refused
                  </p>
                  <p className="mt-1 text-sm text-rose-700/90">{redact(error || result?.message || "The connection was not accepted.")}</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button onClick={() => setStep(2)} className={btn.secondary}>
                      <ArrowLeft className="h-4 w-4" /> Edit URL
                    </button>
                    {db !== "sqlite" && (
                      <button onClick={() => setStep(1)} className={btn.ghost}>
                        Back to script
                      </button>
                    )}
                  </div>
                </div>
              )}

              {accepted && result.connection && (
                <div className="fade-up mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
                  <p className="flex items-center gap-2 font-semibold text-emerald-800">
                    <ShieldCheck className="h-5 w-5" /> Connected safely
                  </p>
                  <p className="mt-1 text-sm text-emerald-800/90">
                    {result.connection.objects.length} {result.connection.db_type === "mongo" ? "collections" : "tables"} visible through{" "}
                    <span className="font-mono">{result.connection.url}</span>. Credentials encrypted.
                  </p>
                  {result.connection.objects.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {result.connection.objects.map((o) => (
                        <span key={o} className="rounded-md bg-white px-2 py-0.5 font-mono text-[12px] text-ink-700 ring-1 ring-emerald-200">
                          {o}
                        </span>
                      ))}
                    </div>
                  )}
                  <Link href="/app/discovery" className={`${btn.primary} mt-4`}>
                    Run discovery <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              )}
            </div>
          )}

          {step < 3 && (
            <div className="mt-8 flex justify-between border-t border-slate-100 pt-6">
              <button onClick={() => setStep(Math.max(0, step - 1))} className={btn.ghost} disabled={step === 0}>
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
              <button onClick={next} className={btn.primary} disabled={step === 2 && !url.trim()}>
                {step === 2 ? "Connect and check" : "Continue"} <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck className="h-4 w-4 text-emerald-600" /> Why this is safe
            </p>
            <ul className="mt-4 space-y-3 text-sm text-ink-700">
              {[
                "Users that can write are refused outright.",
                "Your database itself blocks every write.",
                "Only the tables you grant are visible.",
                "Personal data is masked before AI sees it.",
                "Revoke anytime: DROP the user.",
              ].map((t) => (
                <li key={t} className="flex gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  {t}
                </li>
              ))}
            </ul>
          </Card>
          <Card className="bg-brand-50/60 p-5">
            <p className="text-sm font-semibold">Prefer to start smaller?</p>
            <p className="mt-1 text-sm text-ink-500">Connect a read replica or an anonymized copy first. Production is never touched.</p>
          </Card>
        </div>
      </div>
    </div>
  );
}

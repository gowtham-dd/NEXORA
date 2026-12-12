"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  EyeOff,
  FileSearch,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  Power,
  RefreshCw,
  Rows3,
  ScanSearch,
  Timer,
  X,
} from "lucide-react";
import { Badge, Card, CardHeader, PageHeader, btn } from "@/components/app/ui";
import { ApiError, api } from "@/lib/api";

// ---------------------------------------------------------------- backend shapes
type Me = { id: string; name: string; email: string; paused: boolean };
type Overview = {
  phone_number: string | null;
  paused: boolean;
  setup: { database_connected: boolean; agent_live: boolean };
};
type AuditRow = {
  time: string;
  tool: string;
  call_id: string | null;
  params: Record<string, unknown>;
  rows: number;
  latency_ms: number;
  ok: boolean;
  error: string;
};
type DriftChange = { object: string; field: string | null; change: string };
type DriftResult = { drift: boolean; reason?: string; changes?: DriftChange[]; paused_tools?: string[] };

// ---------------------------------------------------------------- helpers
function parseTs(s: string): number {
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
}
const fmtTime = (s: string) =>
  new Date(parseTs(s)).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });

const checks = [
  { icon: KeyRound, label: "Read-only database user", value: "Privileges verified when you connect" },
  { icon: Lock, label: "Write access", value: "Blocked by a read-only role and transaction" },
  { icon: Timer, label: "Query timeout", value: "3 seconds per query" },
  { icon: Rows3, label: "Row limit per tool", value: "Small, capped result sets" },
  { icon: EyeOff, label: "PII sent to AI", value: "Masked" },
];

type Notice = { tone: "ok" | "err" | "info"; text: string };

export default function SecurityPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [ov, setOv] = useState<Overview | null>(null);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [includeTests, setIncludeTests] = useState(false);
  const [loading, setLoading] = useState(true);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState<"pause" | "drift" | null>(null);
  const [drift, setDrift] = useState<DriftResult | null>(null);

  const flash = (tone: Notice["tone"], text: string) => {
    setNotice({ tone, text });
    window.setTimeout(() => setNotice((n) => (n?.text === text ? null : n)), 6000);
  };

  const load = useCallback(async (tests: boolean) => {
    const [m, o, a] = await Promise.allSettled([
      api<Me>("/auth/me"),
      api<Overview>("/overview"),
      api<AuditRow[]>(`/audit?limit=200${tests ? "&include_tests=true" : ""}`),
    ]);
    const results = [m, o, a];
    const unauthorized = results.some((r) => r.status === "rejected" && r.reason instanceof ApiError && r.reason.status === 401);
    setNeedsLogin(unauthorized);
    if (m.status === "fulfilled") setMe(m.value);
    if (o.status === "fulfilled") setOv(o.value);
    setAudit(a.status === "fulfilled" ? a.value : []);
    const failed = results.find((r) => r.status === "rejected");
    if (!unauthorized && failed && failed.status === "rejected") {
      setNotice({ tone: "err", text: (failed.reason as Error).message || "Could not reach the NEXORA backend." });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    // load awaits the API before setting any state, so this does not cascade renders.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(includeTests);
  }, [load, includeTests]);

  const paused = me?.paused ?? ov?.paused ?? false;

  async function togglePause() {
    setBusy("pause");
    try {
      const r = await api<{ paused: boolean }>(paused ? "/tenant/resume" : "/tenant/pause", { method: "POST" });
      await load(includeTests);
      flash("ok", r.paused ? "Agent paused. Calls now go to your support desk." : "Agent resumed and answering calls.");
    } catch (e) {
      flash("err", (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function runDrift() {
    setBusy("drift");
    try {
      const r = await api<DriftResult>("/ops/drift-check", { method: "POST" });
      setDrift(r);
      await load(includeTests);
      if (!r.drift) flash(r.reason ? "info" : "ok", r.reason ? `Nothing to compare: ${r.reason}. Run discovery first.` : "No schema drift. Every tool still matches your database.");
      else flash("err", `Schema changed: ${r.changes?.length ?? 0} change(s), ${r.paused_tools?.length ?? 0} tool(s) paused for re-validation.`);
    } catch (e) {
      flash("err", (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  if (needsLogin) {
    return (
      <div className="space-y-6">
        <PageHeader title="Security & audit" description="Exactly what NEXORA can access, and every query it has run." />
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm text-ink-700 shadow-soft">
          <LogIn className="h-4 w-4 text-brand-600" />
          Please sign in to manage security.
          <Link href="/login" className="ml-auto font-semibold text-brand-600 hover:underline">
            Sign in →
          </Link>
        </div>
      </div>
    );
  }

  const failedRows = audit.filter((a) => !a.ok);
  const lastBlocked = failedRows[0];

  return (
    <div className="space-y-6">
      <PageHeader title="Security & audit" description="Exactly what NEXORA can access, and every query it has run." />

      {notice && (
        <div
          className={`fade-up flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${
            notice.tone === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : notice.tone === "err"
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : "border-slate-200 bg-white text-ink-700"
          }`}
        >
          {notice.tone === "err" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <Check className="mt-0.5 h-4 w-4 shrink-0" />}
          {notice.text}
        </div>
      )}

      <Card className={`flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between ${paused ? "border-amber-300 bg-amber-50/60" : ""}`}>
        <div className="flex items-center gap-4">
          <span className={`grid h-12 w-12 place-items-center rounded-2xl ${paused ? "bg-amber-100 text-amber-700" : "bg-emerald-50 text-emerald-600"}`}>
            {loading ? <Loader2 className="h-6 w-6 animate-spin" /> : paused ? <AlertTriangle className="h-6 w-6" /> : <Power className="h-6 w-6" />}
          </span>
          <div>
            <p className="font-semibold">
              {loading ? "Checking agent status…" : paused ? "Agent paused" : ov?.setup.agent_live ? "Agent is answering calls" : "Agent is not live yet"}
            </p>
            <p className="text-sm text-ink-500">
              {loading
                ? " "
                : paused
                  ? "Calls are transferred to your support desk. No queries run."
                  : ov?.phone_number
                    ? `Live on ${ov.phone_number}. Pause instantly if anything looks wrong.`
                    : "No phone number assigned. The kill switch also stops the text agent."}
            </p>
          </div>
        </div>
        <button
          onClick={togglePause}
          disabled={loading || busy !== null}
          className={paused ? btn.primary : `${btn.secondary} !text-rose-600 disabled:opacity-50`}
        >
          {busy === "pause" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Power className="h-4 w-4" />} {paused ? "Resume agent" : "Pause agent"}
        </button>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Access guarantees" subtitle="Checked at connect time; drift monitor re-checks the schema in the background" />
            <ul className="divide-y divide-slate-100">
              {checks.map((c) => (
                <li key={c.label} className="flex items-center gap-3 px-5 py-3.5">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-50 text-ink-700">
                    <c.icon className="h-4 w-4" />
                  </span>
                  <div className="flex-1">
                    <p className="text-sm font-medium">{c.label}</p>
                    <p className="text-xs text-ink-500">{c.value}</p>
                  </div>
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-500 text-white">
                    <Check className="h-3.5 w-3.5" />
                  </span>
                </li>
              ))}
            </ul>
            <div className="m-5 rounded-xl bg-slate-50 p-4">
              <p className="text-xs font-semibold text-ink-700">Revoke access permanently</p>
              <p className="mt-1 text-xs text-ink-500">Drop the read-only user NEXORA connects with (for example nexora_reader) in your database.</p>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Schema drift check"
              subtitle="Re-profile the database and pause tools whose fields changed"
              action={
                <button onClick={runDrift} disabled={busy !== null || loading || !ov?.setup.database_connected} className={btn.secondary}>
                  {busy === "drift" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanSearch className="h-4 w-4" />} Run now
                </button>
              }
            />
            <div className="px-5 py-4 text-sm">
              {!loading && !ov?.setup.database_connected ? (
                <p className="text-ink-500">
                  No database connected.{" "}
                  <Link href="/app/connect" className="font-semibold text-brand-600 hover:underline">
                    Connect one
                  </Link>{" "}
                  to enable drift checks.
                </p>
              ) : !drift ? (
                <p className="text-ink-500">Runs automatically in the background. Run it now after a migration.</p>
              ) : !drift.drift ? (
                <p className="flex items-center gap-2 text-emerald-700">
                  <Check className="h-4 w-4" /> {drift.reason ? `Skipped: ${drift.reason}.` : "No drift — schema matches the active blueprint."}
                </p>
              ) : (
                <div className="space-y-2">
                  <p className="font-medium text-amber-700">{drift.changes?.length ?? 0} change(s) detected</p>
                  <ul className="space-y-1 font-mono text-[12px] text-ink-700">
                    {(drift.changes ?? []).slice(0, 8).map((c, i) => (
                      <li key={i}>
                        {c.object}
                        {c.field ? `.${c.field}` : ""} — <span className="text-ink-500">{c.change}</span>
                      </li>
                    ))}
                  </ul>
                  {!!drift.paused_tools?.length && (
                    <p className="text-xs text-ink-500">
                      Paused for re-validation: <span className="font-mono">{drift.paused_tools.join(", ")}</span> ·{" "}
                      <Link href="/app/tools" className="font-semibold text-brand-600 hover:underline">
                        Review tools
                      </Link>
                    </p>
                  )}
                </div>
              )}
            </div>
          </Card>
        </div>

        <Card className="overflow-hidden">
          <CardHeader
            title="Query audit log"
            subtitle="Every query NEXORA ran on your database"
            action={
              <div className="flex items-center gap-2">
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-ink-600">
                  <input type="checkbox" checked={includeTests} onChange={(e) => setIncludeTests(e.target.checked)} className="accent-brand-600" />
                  Include test runs
                </label>
                <button onClick={() => load(includeTests)} className={btn.ghost} aria-label="Refresh audit log">
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>
            }
          />
          {loading ? (
            <p className="flex items-center gap-2 px-5 py-8 text-sm text-ink-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading audit log…
            </p>
          ) : audit.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-slate-50 text-ink-500">
                <FileSearch className="h-6 w-6" />
              </span>
              <p className="mt-4 font-semibold text-ink-900">No queries yet</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-ink-500">
                Every tool call the agent makes against your database is logged here, with rows returned and latency.
              </p>
              <div className="mt-5 flex justify-center gap-2">
                <Link href="/app/tools" className={btn.secondary}>
                  Review tools
                </Link>
                <Link href="/app/agent" className={btn.primary}>
                  Test your agent
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs uppercase tracking-wider text-ink-500">
                      <th className="px-5 py-3 font-medium">Time</th>
                      <th className="px-3 py-3 font-medium">Tool</th>
                      <th className="hidden px-3 py-3 font-medium sm:table-cell">Call</th>
                      <th className="px-3 py-3 text-right font-medium">Rows</th>
                      <th className="px-3 py-3 text-right font-medium">Latency</th>
                      <th className="px-5 py-3 text-right font-medium">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {audit.map((a, i) => (
                      <tr key={`${a.time}-${a.tool}-${i}`} className="border-b border-slate-100 last:border-0">
                        <td className="whitespace-nowrap px-5 py-3 font-mono text-[12px] text-ink-500">{fmtTime(a.time)}</td>
                        <td className="px-3 py-3 font-mono text-[12.5px] font-medium" title={JSON.stringify(a.params)}>
                          {a.tool}
                        </td>
                        <td className="hidden px-3 py-3 font-mono text-[12px] text-ink-500 sm:table-cell">
                          {a.call_id === "test-run" ? (
                            <Badge tone="gray">test</Badge>
                          ) : a.call_id ? (
                            <Link href={`/app/calls?id=${encodeURIComponent(a.call_id)}`} className="hover:text-brand-600 hover:underline">
                              {a.call_id}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-3 py-3 text-right">{a.rows}</td>
                        <td className="px-3 py-3 text-right font-mono text-[12px]">{a.latency_ms} ms</td>
                        <td className="px-5 py-3 text-right">
                          {a.ok ? (
                            <Badge tone="green">
                              <Check className="h-3 w-3" /> ok
                            </Badge>
                          ) : (
                            <span title={a.error}>
                              <Badge tone="red">
                                <X className="h-3 w-3" /> blocked
                              </Badge>
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="border-t border-slate-100 px-5 py-3 text-xs text-ink-500">
                {lastBlocked
                  ? `Last blocked at ${fmtTime(lastBlocked.time)}: ${lastBlocked.tool} — ${lastBlocked.error || "query rejected"}.`
                  : `${audit.length} quer${audit.length === 1 ? "y" : "ies"} shown · none blocked.`}
              </p>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

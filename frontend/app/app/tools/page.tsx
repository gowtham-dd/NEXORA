"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Database,
  FlaskConical,
  Lock,
  LogIn,
  Minus,
  Pause,
  Pencil,
  RefreshCw,
  RotateCw,
  Rows3,
  Save,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import { PageHeader, Card, Badge, btn, statusMeta } from "@/components/app/ui";
import { api, ApiError } from "@/lib/api";
import type { Tool, ToolStatus } from "@/lib/types";

const filters: { id: string; label: string; match: (s: ToolStatus) => boolean }[] = [
  { id: "all", label: "All", match: () => true },
  { id: "live", label: "Live", match: (s) => s === "approved" },
  { id: "review", label: "Awaiting approval", match: (s) => s === "passed" },
  { id: "issues", label: "Issues", match: (s) => s === "failed" || s === "needs_revalidation" || s === "draft" },
];

type Notice = { tone: "ok" | "err" | "info"; text: string };
type Phase = "loading" | "signed-out" | "no-discovery" | "ready" | "error";

const isAuthError = (e: unknown) => e instanceof ApiError && e.status === 401;

function testCounts(t: Tool) {
  const tests = t.test_report?.tests ?? [];
  const ran = tests.filter((x) => !x.skipped);
  return { total: ran.length, passed: ran.filter((x) => x.passed).length, skipped: tests.length - ran.length };
}

export default function ToolsPage() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [loadError, setLoadError] = useState("");
  const [list, setList] = useState<Tool[]>([]);
  const [filter, setFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState("");

  const flash = (tone: Notice["tone"], text: string) => {
    setNotice({ tone, text });
    window.setTimeout(() => setNotice((n) => (n?.text === text ? null : n)), 6000);
  };

  const load = useCallback(async () => {
    const [tools, discovery] = await Promise.allSettled([api<Tool[]>("/tools"), api("/discovery")]);
    if ([tools, discovery].some((r) => r.status === "rejected" && isAuthError(r.reason))) {
      setPhase("signed-out");
      return;
    }
    if (tools.status === "rejected") {
      setLoadError((tools.reason as Error).message);
      setPhase("error");
      return;
    }
    setList(tools.value);
    const noDiscovery = discovery.status === "rejected" && discovery.reason instanceof ApiError && discovery.reason.status === 404;
    setPhase(noDiscovery && tools.value.length === 0 ? "no-discovery" : "ready");
  }, []);

  useEffect(() => {
    // load() awaits the API before setting any state, so this does not cascade renders.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const visible = useMemo(() => {
    const f = filters.find((x) => x.id === filter)!;
    return list.filter((t) => f.match(t.status));
  }, [list, filter]);
  const selected = list.find((t) => t.id === selectedId) ?? visible[0] ?? null;
  const approvedCount = list.filter((t) => t.status === "approved").length;

  function handleError(e: unknown) {
    if (isAuthError(e)) setPhase("signed-out");
    else flash("err", (e as Error).message);
  }

  const replace = (t: Tool) => setList((l) => l.map((x) => (x.id === t.id ? t : x)));

  async function generate() {
    setBusy("generate");
    try {
      const r = await api<{ generated: number; tools: Tool[] }>("/tools/generate", { method: "POST" });
      await load();
      const passed = r.tools.filter((t) => t.status === "passed").length;
      flash(
        r.generated ? "ok" : "info",
        r.generated
          ? `Generated ${r.generated} tool(s): ${passed} passed their tests, ${r.generated - passed} need attention.`
          : "No new tools. Every tool the AI proposed is already approved.",
      );
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(null);
    }
  }

  async function act(t: Tool, action: "approve" | "reject" | "pause" | "retest") {
    setBusy(`${action}:${t.id}`);
    try {
      const out = await api<Tool>(`/tools/${t.id}/${action}`, { method: "POST" });
      if (out.status === "rejected") {
        setList((l) => l.filter((x) => x.id !== t.id));
        setSelectedId(null);
        flash("info", `${t.name} rejected. It will not reach callers.`);
      } else {
        replace(out);
        const msg: Record<typeof action, string> = {
          approve: `${out.name} approved. Publish a blueprint on the Voice agent page so callers get the latest set of tools.`,
          pause: `${out.name} paused. Callers can't use it from now on; approve it again to resume.`,
          retest: out.status === "passed" ? `${out.name} re-validated and passed. Approve it to go live.` : `${out.name} still fails. See the errors below.`,
          reject: "",
        };
        flash(out.status === "failed" ? "err" : "ok", msg[action]);
      }
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(null);
    }
  }

  function startEdit(t: Tool) {
    setDraft(JSON.stringify(t.spec, null, 2));
    setDraftError("");
    setEditing(true);
  }

  async function saveSpec(t: Tool) {
    let spec: unknown;
    try {
      spec = JSON.parse(draft);
    } catch (e) {
      setDraftError(`Not valid JSON: ${(e as Error).message}`);
      return;
    }
    if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
      setDraftError("The spec must be a JSON object.");
      return;
    }
    setBusy(`save:${t.id}`);
    try {
      const out = await api<Tool>(`/tools/${t.id}`, { method: "PATCH", json: { spec } });
      replace(out);
      setSelectedId(out.id);
      setEditing(false);
      if (out.status === "passed") flash("ok", "Saved and re-validated: all tests passed. Approve it again to go live.");
      else flash("err", `Saved, but re-validation failed (${out.validation_errors.length || "tests"} ${out.validation_errors.length ? "error(s)" : "failed"}). See below.`);
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(null);
    }
  }

  const header = (
    <PageHeader
      title="Tools"
      description="Generated from your database, tested against real data. Only approved tools reach callers."
      actions={
        phase === "ready" && list.length > 0 ? (
          <button className={btn.secondary} onClick={generate} disabled={busy === "generate"}>
            {busy === "generate" ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4 text-brand-600" />} Regenerate drafts
          </button>
        ) : undefined
      }
    />
  );

  const noticeBar = notice && (
    <div
      className={`fade-up flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${
        notice.tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : notice.tone === "err" ? "border-rose-200 bg-rose-50 text-rose-800" : "border-slate-200 bg-white text-ink-700"
      }`}
    >
      {notice.tone === "err" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <Check className="mt-0.5 h-4 w-4 shrink-0" />}
      {notice.text}
    </div>
  );

  if (phase !== "ready") {
    return (
      <div className="space-y-6">
        {header}
        {noticeBar}
        <Card className="p-10 text-center">
          {phase === "loading" && (
            <p className="flex items-center justify-center gap-2 text-sm text-ink-500">
              <RefreshCw className="h-4 w-4 animate-spin" /> Loading tools…
            </p>
          )}
          {phase === "signed-out" && (
            <div className="space-y-4">
              <p className="text-sm text-ink-700">Please sign in to see your tools.</p>
              <Link href="/login" className={btn.primary}>
                <LogIn className="h-4 w-4" /> Sign in
              </Link>
            </div>
          )}
          {phase === "no-discovery" && (
            <div className="mx-auto max-w-md space-y-4">
              <Database className="mx-auto h-8 w-8 text-brand-600" />
              <p className="font-semibold">No discovery yet</p>
              <p className="text-sm text-ink-500">Tools are generated from what NEXORA learns about your database. Connect it and run discovery first.</p>
              <Link href="/app/discovery" className={btn.primary}>
                Go to discovery <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          )}
          {phase === "error" && (
            <div className="space-y-4">
              <p className="text-sm text-rose-700">{loadError}</p>
              <button className={btn.secondary} onClick={() => { setPhase("loading"); load(); }}>
                <RefreshCw className="h-4 w-4" /> Try again
              </button>
            </div>
          )}
        </Card>
      </div>
    );
  }

  if (list.length === 0) {
    return (
      <div className="space-y-6">
        {header}
        {noticeBar}
        <Card className="p-10 text-center">
          <div className="mx-auto max-w-md space-y-4">
            <Sparkles className="mx-auto h-8 w-8 text-brand-600" />
            <p className="font-semibold">Discovery is done. Generate your tools.</p>
            <p className="text-sm text-ink-500">
              The AI proposes read-only lookups from your schema. Each one is validated and tested against your real data before you can approve it.
            </p>
            <button className={btn.primary} onClick={generate} disabled={busy === "generate"}>
              {busy === "generate" ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {busy === "generate" ? "Generating and testing…" : "Generate tools"}
            </button>
          </div>
        </Card>
      </div>
    );
  }

  const s = selected?.spec ?? {};
  const params = Array.isArray(s.params) ? s.params : [];
  const returns = Array.isArray(s.returns) ? s.returns : [];
  const tests = selected?.test_report?.tests ?? [];
  const isBusy = (a: string) => busy === `${a}:${selected?.id}`;

  return (
    <div className="space-y-6">
      {header}
      {noticeBar}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {filters.map((f) => {
            const count = list.filter((t) => f.match(t.status)).length;
            return (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={`rounded-xl px-3.5 py-2 text-sm font-medium transition ${
                  filter === f.id ? "bg-ink-900 text-white" : "border border-slate-200 bg-white text-ink-700 hover:bg-slate-50"
                }`}
              >
                {f.label} <span className={filter === f.id ? "text-white/60" : "text-ink-500"}>{count}</span>
              </button>
            );
          })}
        </div>
        <p className="text-sm text-ink-500">
          {approvedCount ? (
            <>
              {approvedCount} approved tool{approvedCount > 1 ? "s" : ""} ready to publish.{" "}
              <Link href="/app/agent" className="font-semibold text-brand-700 hover:underline">
                Publish on Voice agent
              </Link>
            </>
          ) : (
            "Approve at least one tool to publish your agent."
          )}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <div className="space-y-3">
          {visible.map((t) => {
            const meta = statusMeta[t.status];
            const c = testCounts(t);
            return (
              <button
                key={t.id}
                onClick={() => {
                  setSelectedId(t.id);
                  setEditing(false);
                }}
                className={`w-full rounded-2xl border bg-white p-4 text-left shadow-soft transition ${
                  selected?.id === t.id ? "border-brand-400 ring-4 ring-brand-50" : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-mono text-sm font-semibold">{t.name}</p>
                  <Badge tone={meta.tone}>{meta.label}</Badge>
                </div>
                <p className="mt-1.5 line-clamp-2 text-sm text-ink-500">{t.spec?.description || "No description"}</p>
                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-ink-500">
                  {t.validation_errors.length > 0 ? (
                    <span className="flex items-center gap-1 text-rose-700">
                      <AlertTriangle className="h-3.5 w-3.5" /> {t.validation_errors.length} validation error{t.validation_errors.length > 1 ? "s" : ""}
                    </span>
                  ) : (
                    <span className={`flex items-center gap-1 ${c.total && c.passed < c.total ? "text-rose-700" : ""}`}>
                      <FlaskConical className="h-3.5 w-3.5" /> {c.passed}/{c.total} tests
                    </span>
                  )}
                  {t.spec?.requires_verification && (
                    <span className="flex items-center gap-1">
                      <UserCheck className="h-3.5 w-3.5" /> verified callers
                    </span>
                  )}
                  {t.uses > 0 && <span>{t.uses} uses</span>}
                </div>
              </button>
            );
          })}
          {visible.length === 0 && <p className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-ink-500">Nothing here.</p>}
        </div>

        {selected && (
          <Card className="fade-up overflow-hidden" key={selected.id}>
            <div className="border-b border-slate-100 p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-all font-mono text-xl font-semibold">{selected.name}</p>
                  <p className="mt-1 text-sm text-ink-500">{s.description || "No description"}</p>
                </div>
                <Badge tone={statusMeta[selected.status].tone}>{statusMeta[selected.status].label}</Badge>
              </div>
              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                <span className="flex items-center gap-1 rounded-lg bg-brand-50 px-2.5 py-1 font-medium text-brand-700">
                  <Lock className="h-3.5 w-3.5" /> Read-only
                </span>
                {typeof s.max_rows === "number" && (
                  <span className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-ink-700">
                    <Rows3 className="h-3.5 w-3.5" /> Max {s.max_rows} row{s.max_rows > 1 ? "s" : ""}
                  </span>
                )}
                {s.db_type && (
                  <span className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-ink-700">
                    <Database className="h-3.5 w-3.5" /> {s.db_type}
                  </span>
                )}
                {s.requires_verification && (
                  <span className="flex items-center gap-1 rounded-lg bg-sky-50 px-2.5 py-1 font-medium text-sky-700">
                    <UserCheck className="h-3.5 w-3.5" /> Requires caller verification
                  </span>
                )}
                {selected.uses > 0 && (
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-ink-700">{selected.uses} uses on calls</span>
                )}
              </div>
            </div>

            {selected.status === "needs_revalidation" && (
              <div className="mx-6 mt-6 flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <div>
                  <p className="font-semibold">Paused after a schema or read-access change</p>
                  <p className="mt-0.5">
                    Callers can&apos;t use this tool until it passes again. Retest it against the current schema, edit the spec if a field was renamed, or regenerate drafts.
                  </p>
                </div>
              </div>
            )}

            {selected.validation_errors.length > 0 && (
              <div className="mx-6 mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
                <p className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="h-4 w-4" /> Validator rejected this spec
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-6 font-mono text-[12px]">
                  {selected.validation_errors.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
                <p className="mt-2 text-xs">Tests don&apos;t run until the spec validates.</p>
              </div>
            )}

            {editing ? (
              <div className="space-y-3 p-6">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Edit spec (JSON)</p>
                {selected.status === "approved" && (
                  <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    This tool is live. Saving re-runs validation and tests and takes it out of approval until you approve it again.
                  </p>
                )}
                <textarea
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    setDraftError("");
                  }}
                  spellCheck={false}
                  rows={22}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-4 font-mono text-[12px] leading-relaxed text-ink-700 outline-none focus:border-brand-300 focus:ring-4 focus:ring-brand-50"
                />
                {draftError && <p className="text-sm text-rose-700">{draftError}</p>}
                <p className="text-xs text-ink-500">
                  Specs are data, never code. <span className="font-mono">verified_identity</span> is filled by the runtime after caller verification; the AI can never set it.
                </p>
              </div>
            ) : (
              <div className="grid gap-6 p-6">
                <div className="space-y-5">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Inputs</p>
                    {params.length === 0 ? (
                      <p className="mt-2 text-sm text-ink-500">None. Uses the verified caller&apos;s identity.</p>
                    ) : (
                      <ul className="mt-2 space-y-2">
                        {params.map((p) => (
                          <li key={p.name} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2 font-mono text-[12.5px]">
                            <span>
                              {p.name}: <span className="text-brand-700">{p.type}</span>
                              {p.description && <span className="ml-2 font-sans text-xs text-ink-500">{p.description}</span>}
                            </span>
                            {p.pattern && <span className="text-ink-500">{p.pattern}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Returns only</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {returns.map((r) => (
                        <span key={r} className="rounded-md bg-emerald-50 px-2 py-1 font-mono text-[11.5px] text-emerald-700">
                          {r}
                        </span>
                      ))}
                      {returns.length === 0 && <span className="text-sm text-ink-500">Nothing declared</span>}
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Tests against your data</p>
                      {tests.length > 0 && (
                        <Badge tone={selected.test_report.passed ? "green" : "red"}>{selected.test_report.passed ? "All passed" : "Failed"}</Badge>
                      )}
                    </div>
                    {tests.length === 0 ? (
                      <p className="mt-2 text-sm text-ink-500">{selected.validation_errors.length ? "Not run: fix the validation errors first." : "No test results yet. Retest to run them."}</p>
                    ) : (
                      <ul className="mt-2 space-y-2">
                        {tests.map((t) => (
                          <li key={t.name} className="flex items-start justify-between gap-3 text-sm">
                            <span className="flex items-start gap-2">
                              <span
                                className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${
                                  t.skipped ? "bg-slate-100" : t.passed ? "bg-emerald-50" : "bg-rose-50"
                                }`}
                              >
                                {t.skipped ? (
                                  <Minus className="h-3 w-3 text-ink-500" />
                                ) : t.passed ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <X className="h-3 w-3 text-rose-600" />
                                )}
                              </span>
                              <span>
                                <span className={t.skipped ? "text-ink-500" : ""}>{t.name}</span>
                                {t.detail && (
                                  <span className={`block text-xs ${!t.skipped && !t.passed ? "text-rose-700" : "text-ink-500"}`}>
                                    {t.skipped ? `Skipped: ${t.detail}` : t.detail}
                                  </span>
                                )}
                              </span>
                            </span>
                            {!t.skipped && <span className="shrink-0 font-mono text-xs text-ink-500">{t.ms} ms</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Query spec</p>
                  <pre className="mt-2 overflow-x-auto rounded-2xl border border-slate-200 bg-slate-50 p-4 font-mono text-[12px] leading-relaxed text-ink-700">
                    {s.sql
                      ? s.sql
                      : s.mongo
                        ? `db.${s.mongo.collection}.aggregate(${JSON.stringify(s.mongo.pipeline, null, 2)})`
                        : "No query in this spec"}
                  </pre>
                  <p className="mt-2 text-xs text-ink-500">
                    <span className="font-mono">verified_identity</span> is filled by the runtime after caller verification. The AI can never set it.
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-6 py-4">
              {editing ? (
                <div className="flex gap-2">
                  <button className={btn.primary} onClick={() => saveSpec(selected)} disabled={isBusy("save")}>
                    {isBusy("save") ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save and re-validate
                  </button>
                  <button className={btn.ghost} onClick={() => setEditing(false)}>
                    Cancel
                  </button>
                </div>
              ) : (
                <button className={btn.ghost} onClick={() => startEdit(selected)}>
                  <Pencil className="h-4 w-4" /> Edit spec
                </button>
              )}
              {!editing && (
                <div className="flex flex-wrap gap-2">
                  {selected.status !== "approved" && (
                    <button onClick={() => act(selected, "reject")} className={btn.secondary} disabled={!!busy}>
                      Reject
                    </button>
                  )}
                  {selected.status !== "approved" && selected.status !== "passed" && (
                    <button onClick={() => act(selected, "retest")} className={btn.dark} disabled={!!busy}>
                      <RotateCw className={`h-4 w-4 ${isBusy("retest") ? "animate-spin" : ""}`} /> Retest
                    </button>
                  )}
                  {selected.status === "passed" && (
                    <button onClick={() => act(selected, "approve")} className={btn.primary} disabled={!!busy}>
                      <Check className="h-4 w-4" /> Approve
                    </button>
                  )}
                  {selected.status === "approved" && (
                    <button onClick={() => act(selected, "pause")} className={btn.secondary} disabled={!!busy}>
                      <Pause className="h-4 w-4" /> Pause tool
                    </button>
                  )}
                </div>
              )}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import { Check, X, Lock, UserCheck, Rows3, FlaskConical, AlertTriangle, Sparkles, Pencil, RotateCw } from "lucide-react";
import { PageHeader, Card, Badge, btn, statusMeta } from "@/components/app/ui";
import { tools as initialTools, type Tool, type ToolStatus } from "@/lib/data";

const filters: { id: string; label: string; match: (s: ToolStatus) => boolean }[] = [
  { id: "all", label: "All", match: () => true },
  { id: "live", label: "Live", match: (s) => s === "approved" },
  { id: "review", label: "Awaiting approval", match: (s) => s === "passed" },
  { id: "issues", label: "Issues", match: (s) => s === "failed" || s === "needs_revalidation" },
];

export default function ToolsPage() {
  const [list, setList] = useState<Tool[]>(initialTools);
  const [filter, setFilter] = useState("all");
  const [selectedId, setSelectedId] = useState("t3");
  const [rejected, setRejected] = useState<string[]>([]);

  const visible = useMemo(() => {
    const f = filters.find((x) => x.id === filter)!;
    return list.filter((t) => f.match(t.status) && !rejected.includes(t.id));
  }, [list, filter, rejected]);
  const selected = list.find((t) => t.id === selectedId) ?? visible[0];

  const setStatus = (id: string, status: ToolStatus) => setList((l) => l.map((t) => (t.id === id ? { ...t, status } : t)));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tools"
        description="Generated from your database, tested against real data. Only approved tools reach callers."
        actions={
          <button className={btn.secondary}>
            <Sparkles className="h-4 w-4 text-brand-600" /> Generate more
          </button>
        }
      />

      <div className="flex flex-wrap gap-2">
        {filters.map((f) => {
          const count = list.filter((t) => f.match(t.status) && !rejected.includes(t.id)).length;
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

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <div className="space-y-3">
          {visible.map((t) => {
            const meta = statusMeta[t.status];
            const passed = t.tests.filter((x) => x.passed).length;
            return (
              <button
                key={t.id}
                onClick={() => setSelectedId(t.id)}
                className={`w-full rounded-2xl border bg-white p-4 text-left shadow-soft transition ${
                  selected?.id === t.id ? "border-brand-400 ring-4 ring-brand-50" : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-mono text-sm font-semibold">{t.name}</p>
                  <Badge tone={meta.tone}>{meta.label}</Badge>
                </div>
                <p className="mt-1.5 line-clamp-2 text-sm text-ink-500">{t.description}</p>
                <div className="mt-3 flex items-center gap-3 text-xs text-ink-500">
                  <span className="flex items-center gap-1">
                    <FlaskConical className="h-3.5 w-3.5" /> {passed}/{t.tests.length} tests
                  </span>
                  {t.verification && (
                    <span className="flex items-center gap-1">
                      <UserCheck className="h-3.5 w-3.5" /> verified callers
                    </span>
                  )}
                  {t.calls7d > 0 && <span>{t.calls7d} uses / 7d</span>}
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
                <div>
                  <p className="font-mono text-xl font-semibold">{selected.name}</p>
                  <p className="mt-1 text-sm text-ink-500">{selected.description}</p>
                </div>
                <Badge tone={statusMeta[selected.status].tone}>{statusMeta[selected.status].label}</Badge>
              </div>
              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                <span className="flex items-center gap-1 rounded-lg bg-brand-50 px-2.5 py-1 font-medium text-brand-700">
                  <Lock className="h-3.5 w-3.5" /> Read-only
                </span>
                <span className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-ink-700">
                  <Rows3 className="h-3.5 w-3.5" /> Max {selected.maxRows} row{selected.maxRows > 1 ? "s" : ""}
                </span>
                {selected.verification && (
                  <span className="flex items-center gap-1 rounded-lg bg-sky-50 px-2.5 py-1 font-medium text-sky-700">
                    <UserCheck className="h-3.5 w-3.5" /> Requires caller verification
                  </span>
                )}
              </div>
            </div>

            {selected.status === "needs_revalidation" && (
              <div className="mx-6 mt-6 flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <div>
                  <p className="font-semibold">Schema drift detected at 09:15</p>
                  <p className="mt-0.5">
                    Field <span className="font-mono">shipments.awb_no</span> was renamed to <span className="font-mono">awb</span>. This tool is paused until it is revalidated.
                  </p>
                </div>
              </div>
            )}

            <div className="grid gap-6 p-6">
              <div className="space-y-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Inputs</p>
                  {selected.params.length === 0 ? (
                    <p className="mt-2 text-sm text-ink-500">None. Uses the verified caller&apos;s identity.</p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {selected.params.map((p) => (
                        <li key={p.name} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 font-mono text-[12.5px]">
                          <span>
                            {p.name}: <span className="text-brand-700">{p.type}</span>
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
                    {selected.returns.map((r) => (
                      <span key={r} className="rounded-md bg-emerald-50 px-2 py-1 font-mono text-[11.5px] text-emerald-700">
                        {r}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Tests against your data</p>
                  <ul className="mt-2 space-y-2">
                    {selected.tests.map((t) => (
                      <li key={t.name} className="flex items-center justify-between text-sm">
                        <span className="flex items-center gap-2">
                          <span className={`grid h-5 w-5 place-items-center rounded-full ${t.passed ? "bg-emerald-50" : "bg-rose-50"}`}>
                            {t.passed ? <Check className="h-3 w-3 text-emerald-600" /> : <X className="h-3 w-3 text-rose-600" />}
                          </span>
                          {t.name}
                        </span>
                        <span className="font-mono text-xs text-ink-500">{t.ms} ms</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Query spec</p>
                <pre className="mt-2 overflow-x-auto rounded-2xl border border-slate-200 bg-slate-50 p-4 font-mono text-[12px] leading-relaxed text-ink-700">
                  {selected.query}
                </pre>
                <p className="mt-2 text-xs text-ink-500">
                  <span className="font-mono">$verified_customer</span> is filled by the runtime after caller verification. The AI can never set it.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-6 py-4">
              <button className={btn.ghost}>
                <Pencil className="h-4 w-4" /> Edit spec
              </button>
              <div className="flex gap-2">
                {selected.status === "passed" && (
                  <>
                    <button
                      onClick={() => setRejected([...rejected, selected.id])}
                      className={btn.secondary}
                    >
                      Reject
                    </button>
                    <button onClick={() => setStatus(selected.id, "approved")} className={btn.primary}>
                      <Check className="h-4 w-4" /> Approve and go live
                    </button>
                  </>
                )}
                {(selected.status === "failed" || selected.status === "needs_revalidation") && (
                  <button onClick={() => setStatus(selected.id, "passed")} className={btn.dark}>
                    <RotateCw className="h-4 w-4" /> Regenerate and retest
                  </button>
                )}
                {selected.status === "approved" && (
                  <button onClick={() => setStatus(selected.id, "passed")} className={btn.secondary}>
                    Pause tool
                  </button>
                )}
              </div>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

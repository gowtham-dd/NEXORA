"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Clock,
  Loader2,
  LogIn,
  MessageSquare,
  Phone,
  PhoneOff,
  RefreshCw,
  ShieldCheck,
  ShieldX,
  Sparkles,
  User,
} from "lucide-react";
import { Badge, Card, PageHeader, btn } from "@/components/app/ui";
import { ApiError, api } from "@/lib/api";

// ---------------------------------------------------------------- backend shapes
type CallRow = {
  id: string;
  channel: string;
  from: string;
  verified: boolean;
  outcome: string;
  started_at: string;
  ended_at: string | null;
  turns: number;
};
type Turn = { who: "caller" | "agent" | "tool" | "system" | string; text: string };
type CallDetail = Omit<CallRow, "turns"> & { transcript: Turn[] | null };
type AuditRow = { time: string; tool: string; call_id: string | null; rows: number; latency_ms: number; ok: boolean; error: string };

// ---------------------------------------------------------------- helpers
function parseTs(s: string): number {
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
}
const fmtTime = (s: string) =>
  new Date(parseTs(s)).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
function fmtDuration(c: { started_at: string; ended_at: string | null }): string | null {
  if (!c.ended_at) return null;
  const sec = Math.max(0, Math.round((parseTs(c.ended_at) - parseTs(c.started_at)) / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}
const outcomeTone = (o: string) => (o === "resolved" ? "green" : o === "escalated" ? "amber" : o === "in_progress" ? "sky" : "gray");
const outcomeLabel = (o: string) => o.replace("_", " ");

export default function CallsPage() {
  const [calls, setCalls] = useState<CallRow[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CallDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [c, a] = await Promise.allSettled([api<CallRow[]>("/calls?limit=200"), api<AuditRow[]>("/audit?limit=500")]);
    const unauthorized = [c, a].some((r) => r.status === "rejected" && r.reason instanceof ApiError && r.reason.status === 401);
    setNeedsLogin(unauthorized);
    if (c.status === "fulfilled") {
      setCalls(c.value);
      const wanted = new URLSearchParams(window.location.search).get("id");
      setSelectedId((cur) => {
        if (cur && c.value.some((x) => x.id === cur)) return cur;
        if (wanted && c.value.some((x) => x.id === wanted)) return wanted;
        return c.value[0]?.id ?? null;
      });
      setError(null);
    } else if (!unauthorized) {
      setError((c.reason as Error).message || "Could not load calls.");
    }
    setAudit(a.status === "fulfilled" ? a.value : []);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    // load awaits the API before setting any state, so this does not cascade renders.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    api<CallDetail>(`/calls/${encodeURIComponent(selectedId)}`)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        setDetailError(null);
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setDetail(null);
        setDetailError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const refresh = () => {
    setRefreshing(true);
    load();
  };

  const toolsByCall = useMemo(() => {
    const map = new Map<string, AuditRow[]>();
    for (const a of audit) {
      if (!a.call_id) continue;
      map.set(a.call_id, [...(map.get(a.call_id) ?? []), a]);
    }
    return map;
  }, [audit]);

  const stats = useMemo(() => {
    const total = calls.length;
    const count = (o: string) => calls.filter((c) => c.outcome === o).length;
    const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
    const resolved = count("resolved");
    const escalated = count("escalated");
    const dropped = count("dropped");
    return [
      { label: "Resolved by agent", n: resolved, bar: pct(resolved), color: "bg-emerald-500" },
      { label: "Escalated to team", n: escalated, bar: pct(escalated), color: "bg-amber-400" },
      { label: "Dropped", n: dropped, bar: pct(dropped), color: "bg-slate-300" },
    ];
  }, [calls]);

  const selectedRow = calls.find((c) => c.id === selectedId) ?? null;
  const shown = detail && detail.id === selectedId ? detail : null;

  const header = (
    <PageHeader
      title="Calls"
      description="Every conversation, with the tools used and how the caller was verified."
      actions={
        !needsLogin && (
          <button onClick={refresh} disabled={loading || refreshing} className={btn.secondary}>
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} /> Refresh
          </button>
        )
      }
    />
  );

  if (needsLogin) {
    return (
      <div className="space-y-6">
        {header}
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm text-ink-700 shadow-soft">
          <LogIn className="h-4 w-4 text-brand-600" />
          Please sign in to see your calls.
          <Link href="/login" className="ml-auto font-semibold text-brand-600 hover:underline">
            Sign in →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {header}

      {error && (
        <div className="fade-up flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map((s) => (
          <Card key={s.label} className="p-5">
            <div className="flex items-end justify-between">
              <p className="text-sm text-ink-500">{s.label}</p>
              <p className="text-2xl font-semibold">
                {loading || !calls.length ? "—" : `${s.bar}%`}
                {!loading && calls.length > 0 && <span className="ml-1.5 text-xs font-normal text-ink-500">{s.n}</span>}
              </p>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full rounded-full ${s.color}`} style={{ width: `${s.bar}%` }} />
            </div>
          </Card>
        ))}
      </div>

      {loading ? (
        <Card className="flex items-center gap-2 p-8 text-sm text-ink-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading calls…
        </Card>
      ) : calls.length === 0 ? (
        <Card className="p-10 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-sky-50 text-sky-600">
            <PhoneOff className="h-6 w-6" />
          </span>
          <p className="mt-4 font-semibold text-ink-900">No conversations yet</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-ink-500">
            Calls and test chats appear here with their transcript, the tools the agent ran and whether the caller was verified.
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <Link href="/app/connect" className={btn.secondary}>
              Connect database
            </Link>
            <Link href="/app/agent" className={btn.primary}>
              <Phone className="h-4 w-4" /> Test your agent
            </Link>
          </div>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
          <Card className="overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs uppercase tracking-wider text-ink-500">
                  <th className="px-5 py-3 font-medium">Caller</th>
                  <th className="px-3 py-3 font-medium">Channel</th>
                  <th className="hidden px-3 py-3 font-medium sm:table-cell">Verified</th>
                  <th className="px-5 py-3 text-right font-medium">Outcome</th>
                </tr>
              </thead>
              <tbody>
                {calls.map((c) => {
                  const dur = fmtDuration(c);
                  const used = toolsByCall.get(c.id)?.length ?? 0;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedId(c.id)}
                      className={`cursor-pointer border-b border-slate-100 transition last:border-0 ${
                        c.id === selectedId ? "bg-brand-50/50" : "hover:bg-slate-50"
                      }`}
                    >
                      <td className="px-5 py-3.5">
                        <p className="font-mono text-[12.5px] font-medium">{c.from || "Unknown caller"}</p>
                        <p className="text-xs text-ink-500">
                          {fmtTime(c.started_at)}
                          {dur ? ` · ${dur}` : ""}
                        </p>
                      </td>
                      <td className="px-3 py-3.5 text-ink-700">
                        <p className="flex items-center gap-1.5">
                          {c.channel === "phone" ? <Phone className="h-3.5 w-3.5 text-sky-600" /> : <MessageSquare className="h-3.5 w-3.5 text-brand-600" />}
                          {c.channel === "phone" ? "Phone" : "Chat"}
                        </p>
                        <p className="text-xs text-ink-500">
                          {c.turns} turn{c.turns === 1 ? "" : "s"}
                          {used ? ` · ${used} tool call${used === 1 ? "" : "s"}` : ""}
                        </p>
                      </td>
                      <td className="hidden px-3 py-3.5 sm:table-cell">
                        {c.verified ? <ShieldCheck className="h-4 w-4 text-emerald-600" /> : <ShieldX className="h-4 w-4 text-ink-300" />}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Badge tone={outcomeTone(c.outcome)}>{outcomeLabel(c.outcome)}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {calls.length >= 200 && <p className="border-t border-slate-100 px-5 py-3 text-xs text-ink-500">Showing the 200 most recent calls.</p>}
          </Card>

          {selectedRow && (
            <Card className="fade-up overflow-hidden" key={selectedRow.id}>
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <div className="flex items-center gap-3">
                  <span className={`grid h-10 w-10 place-items-center rounded-full ${selectedRow.channel === "phone" ? "bg-sky-50" : "bg-slate-100"}`}>
                    {selectedRow.channel === "phone" ? <Phone className="h-4 w-4 text-sky-600" /> : <MessageSquare className="h-4 w-4 text-ink-500" />}
                  </span>
                  <div>
                    <p className="font-mono text-sm font-semibold">{selectedRow.from || "Unknown caller"}</p>
                    <p className="flex items-center gap-1 text-xs text-ink-500">
                      <Clock className="h-3 w-3" /> {fmtTime(selectedRow.started_at)}
                      {fmtDuration(selectedRow) ? ` · ${fmtDuration(selectedRow)}` : ""} · {selectedRow.id}
                    </p>
                  </div>
                </div>
                <Badge tone={outcomeTone(selectedRow.outcome)}>{outcomeLabel(selectedRow.outcome)}</Badge>
              </div>

              {(toolsByCall.get(selectedRow.id)?.length ?? 0) > 0 && (
                <div className="flex flex-wrap gap-1.5 border-b border-slate-100 px-5 py-3">
                  {toolsByCall.get(selectedRow.id)!.map((a, i) => (
                    <span
                      key={`${a.time}-${i}`}
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[10.5px] ${a.ok ? "bg-brand-50 text-brand-700" : "bg-rose-50 text-rose-700"}`}
                      title={a.ok ? `${a.rows} row(s) · ${a.latency_ms} ms` : a.error}
                    >
                      {a.tool} · {a.latency_ms} ms
                    </span>
                  ))}
                </div>
              )}

              <div className="space-y-3 p-5">
                {detailError ? (
                  <p className="flex items-center gap-2 text-sm text-rose-700">
                    <AlertTriangle className="h-4 w-4" /> {detailError}
                  </p>
                ) : !shown ? (
                  <p className="flex items-center gap-2 text-sm text-ink-500">
                    <Loader2 className="h-4 w-4 animate-spin" /> Loading transcript…
                  </p>
                ) : !shown.transcript?.length ? (
                  <p className="text-sm text-ink-500">No transcript was recorded for this call.</p>
                ) : (
                  shown.transcript.map((m, i) => (
                    <div key={i}>
                      {(m.who === "caller" || m.who === "agent") && (
                        <div className={`flex gap-2.5 ${m.who === "agent" ? "" : "flex-row-reverse"}`}>
                          <span
                            className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${
                              m.who === "agent" ? "bg-brand-100 text-brand-700" : "bg-slate-200 text-ink-700"
                            }`}
                          >
                            {m.who === "agent" ? <Bot className="h-4 w-4" /> : <User className="h-4 w-4" />}
                          </span>
                          <p
                            className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm ${
                              m.who === "agent" ? "rounded-tl-sm border border-slate-200 bg-white text-ink-700" : "rounded-tr-sm bg-ink-900 text-white"
                            }`}
                          >
                            {m.text}
                          </p>
                        </div>
                      )}
                      {m.who === "tool" && (
                        <div className="ml-9 flex w-fit items-center gap-1.5 rounded-lg border border-dashed border-brand-200 bg-brand-50 px-2.5 py-1 font-mono text-[11px] text-brand-700">
                          <Sparkles className="h-3 w-3" /> {m.text}
                        </div>
                      )}
                      {m.who === "system" && (
                        <p
                          className={`mx-auto w-fit rounded-full px-3 py-1 text-[11px] font-medium ${
                            m.text.startsWith("Caller verified") || m.text.startsWith("Saved ")
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {m.text}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

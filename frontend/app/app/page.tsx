"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bot,
  Check,
  Database,
  Gauge,
  Loader2,
  LogIn,
  MessageSquare,
  Phone,
  PlugZap,
  Radio,
  RefreshCw,
  ScanSearch,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { Badge, PageHeader, btn, statusMeta } from "@/components/app/ui";
import { ApiError, api } from "@/lib/api";

// ---------------------------------------------------------------- backend shapes
type Me = { id: string; name: string; business_type: string; email: string; paused: boolean; credit_limit_usd: number };
type Overview = {
  calls_24h: number;
  resolved_rate: number | null;
  escalations_24h: number;
  avg_tool_latency_ms: number | null;
  setup: {
    database_connected: boolean;
    discovery_done: boolean;
    tools_approved: number;
    tools_waiting: number;
    tools_with_issues: number;
    agent_live: boolean;
  };
  phone_number: string | null;
  blueprint_version: number | null;
  paused: boolean;
};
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
type ToolRow = { id: string; name: string; status: string; spec: { description?: string }; validation_errors: string[]; uses: number };
type Usage = {
  credit_limit_usd: number;
  used_usd: number;
  progress_pct: number;
  by_feature: { feature: string; label: string; cost_usd: number; requests: number }[];
  llm_config: { backend: string; model: string; live_model: string; fallback_keys_count: number };
};

type ReviewStatus = "passed" | "failed" | "needs_revalidation";
const REVIEW: ReviewStatus[] = ["passed", "failed", "needs_revalidation"];

// ---------------------------------------------------------------- helpers
// SQLite returns naive timestamps; the backend stores UTC, so treat offset-less strings as UTC.
function parseTs(s: string): number {
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
}
const fmtTime = (s: string) =>
  new Date(parseTs(s)).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
function fmtDuration(c: CallRow): string {
  if (!c.ended_at) return `${c.turns} turn${c.turns === 1 ? "" : "s"}`;
  const sec = Math.max(0, Math.round((parseTs(c.ended_at) - parseTs(c.started_at)) / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}
const outcomeTone = (o: string) => (o === "resolved" ? "green" : o === "escalated" ? "amber" : o === "in_progress" ? "sky" : "gray");
const FEATURE_COLORS: Record<string, string> = {
  discovery: "#c4410c",
  tool_generation: "#ea5a1f",
  text_agent: "#292524",
  voice_live: "#2a8c7e",
  twilio_call: "#5fb3a6",
};

// ---------------------------------------------------------------- chart
type Bucket = { start: number; count: number };

function VolumeChart({ buckets }: { buckets: Bucket[] }) {
  const w = 640;
  const h = 190;
  const pad = { l: 34, r: 16, t: 18, b: 26 };
  const peak = Math.max(...buckets.map((b) => b.count));
  const step = Math.max(1, Math.ceil(peak / 4));
  const max = step * 4;
  const n = buckets.length;
  const x = (i: number) => pad.l + (i / (n - 1)) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / max) * (h - pad.t - pad.b);
  const line = buckets.map((b, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(b.count)}`).join(" ");
  const area = `${line} L${x(n - 1)},${h - pad.b} L${x(0)},${h - pad.b} Z`;
  const peakIdx = buckets.findIndex((b) => b.count === peak);
  const hourLabel = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: "numeric" });

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label={`Calls per hour over the last 24 hours, peaking at ${peak}`}>
      {[0, 1, 2, 3, 4].map((k) => (
        <g key={k}>
          <line x1={pad.l} x2={w - pad.r} y1={y(k * step)} y2={y(k * step)} stroke="#e7e5e4" strokeDasharray={k === 0 ? undefined : "3 3"} />
          <text x={pad.l - 8} y={y(k * step) + 4} textAnchor="end" fontSize="10" fill="#78716c">
            {k * step}
          </text>
        </g>
      ))}
      <path d={area} fill="#ffe8db" fillOpacity="0.55" />
      <path d={line} fill="none" stroke="#c4410c" strokeWidth="2.5" strokeLinejoin="round" />
      {buckets.map((b, i) =>
        i % 3 === 0 || i === n - 1 ? (
          <text key={b.start} x={x(i)} y={h - 6} textAnchor="middle" fontSize="10" fill="#78716c">
            {i === n - 1 ? "now" : hourLabel(b.start)}
          </text>
        ) : null,
      )}
      <circle cx={x(peakIdx)} cy={y(peak)} r="5" fill="#faf9f6" stroke="#c4410c" strokeWidth="2.5" />
      <text
        x={x(peakIdx) + (peakIdx > n / 2 ? -8 : 8)}
        y={y(peak) - 10}
        textAnchor={peakIdx > n / 2 ? "end" : "start"}
        fontSize="10.5"
        fontWeight="600"
        fill="#1c1917"
      >
        {peak} peak
      </text>
    </svg>
  );
}

function ResolutionRing({ pct }: { pct: number | null }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  const dash = ((pct ?? 0) / 100) * c;
  return (
    <svg viewBox="0 0 44 44" className="h-11 w-11 shrink-0" aria-hidden="true">
      <circle cx="22" cy="22" r={r} fill="none" stroke="#e7e5e4" strokeWidth="5" />
      {pct !== null && pct > 0 && (
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="#2a8c7e"
          strokeWidth="5"
          strokeDasharray={`${dash} ${c - dash}`}
          strokeLinecap="round"
          transform="rotate(-90 22 22)"
        />
      )}
    </svg>
  );
}

// ---------------------------------------------------------------- page
export default function Overview() {
  const [me, setMe] = useState<Me | null>(null);
  const [ov, setOv] = useState<Overview | null>(null);
  const [calls, setCalls] = useState<CallRow[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [tools, setTools] = useState<ToolRow[]>([]);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const [greeting, setGreeting] = useState("Welcome back");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);

  const load = useCallback(async () => {
    const [m, o, c, a, t, u] = await Promise.allSettled([
      api<Me>("/auth/me"),
      api<Overview>("/overview"),
      api<CallRow[]>("/calls?limit=200"),
      api<AuditRow[]>("/audit?limit=500"),
      api<ToolRow[]>("/tools"),
      api<Usage>("/usage"),
    ]);
    const results = [m, o, c, a, t, u];
    const unauthorized = results.some((r) => r.status === "rejected" && r.reason instanceof ApiError && r.reason.status === 401);
    const t0 = Date.now();
    const hour = new Date(t0).getHours();
    setNow(t0);
    setGreeting(hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening");
    setNeedsLogin(unauthorized);
    if (m.status === "fulfilled") setMe(m.value);
    if (o.status === "fulfilled") setOv(o.value);
    setCalls(c.status === "fulfilled" ? c.value : []);
    setAudit(a.status === "fulfilled" ? a.value : []);
    setTools(t.status === "fulfilled" ? t.value : []);
    setUsage(u.status === "fulfilled" ? u.value : null);
    setError(!unauthorized && o.status === "rejected" ? (o.reason as Error).message || "Could not reach the NEXORA backend." : null);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    // load awaits the API before setting any state, so this does not cascade renders.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const refresh = () => {
    setRefreshing(true);
    load();
  };

  // Hourly buckets over the last 24h, anchored to the time of the last fetch.
  const buckets = useMemo<Bucket[] | null>(() => {
    if (now === null) return null;
    const hourMs = 3_600_000;
    const end = Math.floor(now / hourMs) * hourMs + hourMs;
    const out: Bucket[] = Array.from({ length: 24 }, (_, i) => ({ start: end - (24 - i) * hourMs, count: 0 }));
    for (const call of calls) {
      const idx = Math.floor((parseTs(call.started_at) - (end - 24 * hourMs)) / hourMs);
      if (idx >= 0 && idx < 24) out[idx].count += 1;
    }
    return out;
  }, [calls, now]);
  const callsInChart = buckets ? buckets.reduce((s, b) => s + b.count, 0) : 0;

  const toolsByCall = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const a of audit) {
      if (!a.call_id) continue;
      const list = map.get(a.call_id) ?? [];
      if (!list.includes(a.tool)) list.push(a.tool);
      map.set(a.call_id, list);
    }
    return map;
  }, [audit]);

  const pending = tools.filter((t): t is ToolRow & { status: ReviewStatus } => REVIEW.includes(t.status as ReviewStatus));

  const creditSplit = useMemo(() => {
    const feats = (usage?.by_feature ?? []).filter((f) => f.cost_usd > 0);
    const total = feats.reduce((s, f) => s + f.cost_usd, 0);
    return feats
      .map((f) => ({ label: f.label, pct: total ? Math.round((f.cost_usd / total) * 100) : 0, color: FEATURE_COLORS[f.feature] ?? "#a8a29e" }))
      .sort((a, b) => b.pct - a.pct);
  }, [usage]);

  if (needsLogin) {
    return (
      <div className="space-y-8">
        <PageHeader title="Overview" description="Live compiler telemetry and voice operations." />
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm text-ink-700 shadow-soft">
          <LogIn className="h-4 w-4 text-brand-600" />
          Please sign in to see your dashboard.
          <Link href="/login" className="ml-auto font-semibold text-brand-600 hover:underline">
            Sign in →
          </Link>
        </div>
      </div>
    );
  }

  const setup = ov?.setup;
  const totalTools = setup ? setup.tools_approved + setup.tools_waiting + setup.tools_with_issues : 0;
  const resolvedPct = ov?.resolved_rate != null ? Math.round(ov.resolved_rate * 100) : null;
  const escalatedPct = ov && ov.calls_24h ? Math.round((ov.escalations_24h / ov.calls_24h) * 100) : null;

  const stages = [
    {
      step: "01",
      title: "Connect DB",
      metric: setup?.database_connected ? "Read-only" : "Not connected",
      detail: setup?.database_connected ? "Active read-only connection" : "Add a read-only database URL",
      href: "/app/connect",
      done: !!setup?.database_connected,
      icon: PlugZap,
      accent: "bg-ink-900 text-white",
    },
    {
      step: "02",
      title: "Discover",
      metric: ov?.blueprint_version != null ? `Blueprint v${ov.blueprint_version}` : setup?.discovery_done ? "Discovered" : "Not run",
      detail: setup?.discovery_done ? "Schema profiled · PII masked" : "Profile your schema",
      href: "/app/discovery",
      done: !!setup?.discovery_done,
      icon: ScanSearch,
      accent: "bg-brand-600 text-white",
    },
    {
      step: "03",
      title: "Verify tools",
      metric: totalTools ? `${setup!.tools_approved} / ${totalTools} live` : "No tools yet",
      detail: setup
        ? setup.tools_with_issues
          ? `${setup.tools_with_issues} need attention`
          : setup.tools_waiting
            ? `${setup.tools_waiting} awaiting approval`
            : totalTools
              ? "All tools approved"
              : "Generate after discovery"
        : "—",
      href: "/app/tools",
      done: !!setup && setup.tools_approved > 0 && !setup.tools_waiting && !setup.tools_with_issues,
      icon: Wrench,
      accent: "bg-brand-500 text-white",
    },
    {
      step: "04",
      title: "Voice Live",
      metric: ov?.phone_number ?? "No number",
      detail: ov?.paused ? "Paused by kill switch" : setup?.agent_live ? "Gemini Live + Twilio" : "Publish & assign a number",
      href: "/app/agent",
      done: !!setup?.agent_live,
      icon: Radio,
      accent: "bg-sky-500 text-white",
    },
    {
      step: "05",
      title: "Credits & ops",
      metric: usage ? `$${usage.used_usd.toFixed(2)} used` : "—",
      detail: "Usage & drift monitor",
      href: "/app/credits",
      done: !!usage && usage.progress_pct < 90,
      icon: Gauge,
      accent: "bg-emerald-600 text-white",
    },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        title={me ? `${greeting}, ${me.name}` : greeting}
        description={`Live compiler telemetry and voice operations${me ? ` for ${me.name}` : ""}.`}
        actions={
          <>
            <button onClick={refresh} disabled={loading || refreshing} className={btn.secondary}>
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} /> Refresh
            </button>
            <Link href="/app/agent" className={btn.secondary}>
              <Phone className="h-4 w-4" /> Test agent
            </Link>
            <Link href="/app/tools" className={btn.primary}>
              Review tools <ArrowRight className="h-4 w-4" />
            </Link>
          </>
        }
      />

      {error && (
        <div className="fade-up flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      )}
      {ov?.paused && (
        <div className="fade-up flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          The agent is paused. Calls are transferred to your team and no queries run.
          <Link href="/app/security" className="ml-auto font-semibold hover:underline">
            Resume →
          </Link>
        </div>
      )}

      {/* OPEN TELEMETRY STRIP */}
      <section className="grid gap-6 border-y border-slate-200 py-5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="lg:border-r lg:border-slate-200 lg:pr-6">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">Calls · last 24h</p>
          <p className="mt-1 font-mono text-3xl font-semibold tracking-tight text-ink-900">{loading ? "…" : (ov?.calls_24h ?? "—")}</p>
        </div>

        <div className="flex items-center gap-3.5 lg:border-r lg:border-slate-200 lg:pr-6">
          <ResolutionRing pct={resolvedPct} />
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">AI resolution</p>
            <p className="mt-0.5 font-mono text-2xl font-semibold text-ink-900">
              {resolvedPct !== null ? `${resolvedPct}%` : "—"}{" "}
              <span className="font-sans text-xs font-normal text-ink-500">{ov ? `${ov.escalations_24h} escalated` : ""}</span>
            </p>
          </div>
        </div>

        <div className="lg:border-r lg:border-slate-200 lg:pr-6">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">Avg. tool latency</p>
          <p className="mt-1 font-mono text-3xl font-semibold tracking-tight text-ink-900">
            {ov?.avg_tool_latency_ms != null ? (
              <>
                {ov.avg_tool_latency_ms}
                <span className="font-sans text-sm font-medium text-ink-500"> ms</span>
              </>
            ) : (
              "—"
            )}
          </p>
        </div>

        <Link href="/app/credits" className="group block">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">AI & voice credits</p>
            <span className="text-[11px] font-medium text-brand-600 group-hover:underline">Details →</span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="font-mono text-xl font-semibold text-ink-900">{usage ? `$${usage.used_usd.toFixed(2)}` : "—"}</span>
            <span className="font-mono text-xs text-ink-500">{usage ? `/ $${usage.credit_limit_usd.toFixed(2)}` : ""}</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-brand-600" style={{ width: `${usage ? Math.min(100, usage.progress_pct) : 0}%` }} />
          </div>
        </Link>
      </section>

      {/* 5-STAGE COMPILER FLOW */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-soft">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">Database-to-Voice Compiler</p>
            <h2 className="text-base font-semibold text-ink-900">End-to-end pipeline status</h2>
          </div>
          <div className="flex items-center gap-2 text-xs text-ink-600">
            <Database className={`h-4 w-4 ${setup?.database_connected ? "text-emerald-600" : "text-ink-300"}`} />
            <span>{setup?.database_connected ? "Database read-only" : "No database connected"}</span>
            {ov?.blueprint_version != null && (
              <>
                <span className="text-slate-300">·</span>
                <span className="font-mono">blueprint v{ov.blueprint_version}</span>
              </>
            )}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {stages.map((st, idx) => {
            const Icon = st.icon;
            return (
              <Link
                key={st.step}
                href={st.href}
                className="group relative flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 transition hover:border-brand-300 hover:bg-white"
              >
                {idx < stages.length - 1 && (
                  <span className="pointer-events-none absolute -right-3 top-1/2 z-10 hidden h-0.5 w-3 -translate-y-1/2 bg-slate-300 lg:block" />
                )}
                <div className="flex items-center justify-between">
                  <span className={`grid h-8 w-8 place-items-center rounded-xl ${st.accent}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  {!loading && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                        st.done ? "bg-emerald-50 text-emerald-700" : "bg-brand-50 text-brand-700"
                      }`}
                    >
                      {st.done ? <Check className="h-3 w-3" /> : null}
                      {st.done ? "Active" : "Action"}
                    </span>
                  )}
                </div>
                <div className="mt-4">
                  <p className="font-mono text-[10px] text-ink-500">STAGE {st.step}</p>
                  <p className="text-sm font-semibold text-ink-900 group-hover:text-brand-600">{st.title}</p>
                  <p className="mt-1 font-mono text-xs font-medium text-ink-800">{loading ? "…" : st.metric}</p>
                  <p className="mt-0.5 truncate text-[11px] text-ink-500">{loading ? "" : st.detail}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* CALL TRAFFIC + CREDIT SPLIT */}
      <section className="grid gap-8 lg:grid-cols-12">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-soft lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-ink-900">Hourly call traffic</h3>
              <p className="text-xs text-ink-500">Voice & text sessions, last 24 hours</p>
            </div>
            {ov?.phone_number ? (
              <Badge tone={ov.setup.agent_live ? "green" : "amber"}>
                {ov.setup.agent_live ? "Live" : "Paused"} · {ov.phone_number}
              </Badge>
            ) : (
              <Badge tone="gray">No number</Badge>
            )}
          </div>
          {loading || !buckets ? (
            <div className="grid h-[190px] place-items-center text-ink-400">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : callsInChart === 0 ? (
            <div className="grid h-[190px] place-items-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 text-center">
              <div>
                <BarChart3 className="mx-auto h-6 w-6 text-ink-300" />
                <p className="mt-2 text-sm font-medium text-ink-700">No calls in the last 24 hours</p>
                <p className="mt-0.5 text-xs text-ink-500">
                  Try your agent in the{" "}
                  <Link href="/app/agent" className="font-semibold text-brand-600 hover:underline">
                    test console
                  </Link>{" "}
                  — every session shows up here.
                </p>
              </div>
            </div>
          ) : (
            <VolumeChart buckets={buckets} />
          )}
          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-ink-600">
            <span>{resolvedPct !== null ? `${resolvedPct}% resolved autonomously` : "No resolution data yet"}</span>
            <span className="font-mono">{escalatedPct !== null ? `${escalatedPct}% escalated to human` : ""}</span>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-6 shadow-soft lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-ink-900">AI & voice credit split</h3>
                <p className="text-xs text-ink-500">
                  {usage
                    ? `${usage.llm_config.backend === "vertex" ? "Vertex AI" : usage.llm_config.backend} primary · ${usage.llm_config.fallback_keys_count} fallback key${usage.llm_config.fallback_keys_count === 1 ? "" : "s"}`
                    : "Spend by pipeline stage"}
                </p>
              </div>
              <Link href="/app/credits" className="text-xs font-semibold text-brand-600 hover:underline">
                Open telemetry →
              </Link>
            </div>

            {creditSplit.length ? (
              <>
                <div className="mt-5 flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                  {creditSplit.map((s) => (
                    <div key={s.label} style={{ width: `${s.pct}%`, backgroundColor: s.color }} title={`${s.label}: ${s.pct}%`} />
                  ))}
                </div>
                <ul className="mt-5 space-y-2.5">
                  {creditSplit.map((s) => (
                    <li key={s.label} className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 text-ink-700">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                        {s.label}
                      </span>
                      <span className="font-mono font-semibold text-ink-900">{s.pct}%</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <div className="mt-5 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-6 text-center">
                <div className="mx-auto h-3 w-full rounded-full bg-slate-100" />
                <p className="mt-3 text-sm font-medium text-ink-700">{loading ? "Loading usage…" : "No AI spend recorded yet"}</p>
                {!loading && <p className="mt-0.5 text-xs text-ink-500">Discovery, tool synthesis and calls will appear here.</p>}
              </div>
            )}
          </div>

          <div className="mt-6 flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3 text-xs">
            <span className="flex items-center gap-2 text-ink-700">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              {usage ? (
                <>
                  Models: <strong className="font-mono">{usage.llm_config.model}</strong> &{" "}
                  <strong className="font-mono">{usage.llm_config.live_model}</strong>
                </>
              ) : (
                "Models: —"
              )}
            </span>
            <Bot className="h-4 w-4 text-ink-500" />
          </div>
        </div>
      </section>

      {/* RECENT CALLS + PENDING APPROVALS */}
      <section className="grid gap-8 border-t border-slate-200 pt-7 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-ink-900">Recent call timeline</h3>
            <Link href="/app/calls" className="text-xs font-semibold text-brand-600 hover:text-brand-700">
              View all calls →
            </Link>
          </div>
          {loading ? (
            <p className="flex items-center gap-2 px-3 text-sm text-ink-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading calls…
            </p>
          ) : calls.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white/60 px-5 py-6 text-sm">
              <p className="font-medium text-ink-900">No calls yet</p>
              <p className="mt-1 text-ink-500">
                {setup?.database_connected ? (
                  <>
                    Open the{" "}
                    <Link href="/app/agent" className="font-semibold text-brand-600 hover:underline">
                      agent console
                    </Link>{" "}
                    to run a test chat or assign a phone number.
                  </>
                ) : (
                  <>
                    Start by{" "}
                    <Link href="/app/connect" className="font-semibold text-brand-600 hover:underline">
                      connecting your database
                    </Link>
                    , then test your agent.
                  </>
                )}
              </p>
            </div>
          ) : (
            <ol className="relative ml-2 space-y-4 border-l border-slate-200 pl-6">
              {calls.slice(0, 4).map((c) => (
                <li key={c.id} className="relative">
                  <span
                    className={`absolute -left-[29px] top-2 h-2.5 w-2.5 rounded-full border-2 border-paper ${c.channel === "phone" ? "bg-sky-500" : "bg-brand-600"}`}
                  />
                  <Link
                    href={`/app/calls?id=${encodeURIComponent(c.id)}`}
                    className="flex flex-col justify-between gap-2 rounded-2xl px-3 py-2.5 transition hover:bg-white sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-sm font-medium text-ink-900">
                        {c.channel === "phone" ? <Phone className="h-3.5 w-3.5 text-sky-600" /> : <MessageSquare className="h-3.5 w-3.5 text-brand-600" />}
                        {c.channel === "phone" ? "Phone call" : "Text chat"}
                        {c.verified && <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />}
                      </p>
                      <p className="font-mono text-xs text-ink-500">
                        {c.from || "unknown caller"} · {fmtTime(c.started_at)} · {fmtDuration(c)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {(toolsByCall.get(c.id) ?? []).slice(0, 3).map((t) => (
                        <span key={t} className="rounded-md bg-brand-50 px-1.5 py-0.5 font-mono text-[10.5px] text-brand-700">
                          {t}
                        </span>
                      ))}
                      <Badge tone={outcomeTone(c.outcome)}>{c.outcome.replace("_", " ")}</Badge>
                    </div>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="space-y-4 border-t border-slate-200 pt-6 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-ink-900">Needs approval</h3>
            <Link href="/app/tools" className="text-xs font-semibold text-brand-600 hover:text-brand-700">
              Review →
            </Link>
          </div>
          {loading ? null : pending.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white/60 px-4 py-5 text-sm">
              <p className="flex items-center gap-2 font-medium text-ink-900">
                <Check className="h-4 w-4 text-emerald-600" /> Nothing waiting
              </p>
              <p className="mt-1 text-xs text-ink-500">
                {tools.length ? "Every generated tool has been reviewed." : "Tools appear here after discovery generates them."}
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {pending.slice(0, 5).map((t) => (
                <li key={t.id}>
                  <Link
                    href="/app/tools"
                    className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 transition hover:border-brand-300"
                  >
                    <span
                      className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl ${
                        t.status === "passed" ? "bg-brand-50 text-brand-600" : "bg-amber-50 text-amber-600"
                      }`}
                    >
                      {t.status === "passed" ? <Wrench className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-semibold text-ink-900">{t.name}</p>
                      <p className="mt-0.5 line-clamp-1 text-xs text-ink-500">{t.spec?.description || t.validation_errors[0] || ""}</p>
                      <div className="mt-1.5">
                        <Badge tone={statusMeta[t.status].tone}>{statusMeta[t.status].label}</Badge>
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
              {pending.length > 5 && <li className="px-1 text-xs text-ink-500">+{pending.length - 5} more on the tools page</li>}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

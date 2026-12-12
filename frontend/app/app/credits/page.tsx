"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bot,
  Check,
  Database,
  KeyRound,
  Pencil,
  Phone,
  PlugZap,
  Radio,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { Badge, PageHeader, btn } from "@/components/app/ui";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

type UsageModelRow = {
  model: string;
  backend: string;
  requests: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cost_usd: number;
  duration_seconds: number;
};

type UsageFeatureRow = {
  feature: string;
  label: string;
  requests: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cost_usd: number;
  duration_seconds: number;
};

type UsageEvent = {
  id: string;
  feature: string;
  label: string;
  backend: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cost_usd: number;
  duration_seconds: number;
  created_at: string;
};

type UsageResponse = {
  tenant_id: string;
  tenant_name: string;
  credit_limit_usd: number;
  used_usd: number;
  remaining_usd: number;
  progress_pct: number;
  total_input_tokens: number;
  total_output_tokens: number;
  total_tokens: number;
  voice_minutes: number;
  by_model: UsageModelRow[];
  by_feature: UsageFeatureRow[];
  recent: UsageEvent[];
  llm_config: {
    backend: string;
    vertex_project: string;
    model: string;
    live_model: string;
    price_input_per_m: number;
    price_output_per_m: number;
    fallback_keys_count: number;
  };
};

type TwilioBalance = {
  configured: boolean;
  balance: number | null;
  currency: string | null;
  from_number: string | null;
  default_to_number: string | null;
  error: string | null;
};

const SAMPLE_USAGE: UsageResponse = {
  tenant_id: "tn_preview",
  tenant_name: "Sea Breeze Resort (Preview)",
  credit_limit_usd: 10.0,
  used_usd: 0.1428,
  remaining_usd: 9.8572,
  progress_pct: 1.43,
  total_input_tokens: 18420,
  total_output_tokens: 12800,
  total_tokens: 31220,
  voice_minutes: 4.5,
  by_model: [
    {
      model: "gemini-3.5-flash",
      backend: "vertex",
      requests: 14,
      input_tokens: 14200,
      output_tokens: 9600,
      total_tokens: 23800,
      cost_usd: 0.1077,
      duration_seconds: 0,
    },
    {
      model: "gemini-3.8-live",
      backend: "vertex",
      requests: 3,
      input_tokens: 4220,
      output_tokens: 3200,
      total_tokens: 7420,
      cost_usd: 0.0351,
      duration_seconds: 270,
    },
  ],
  by_feature: [
    { feature: "discovery", label: "Connecting DB & Discovery", requests: 1, input_tokens: 2802, output_tokens: 2632, total_tokens: 5434, cost_usd: 0.02789, duration_seconds: 0 },
    { feature: "tool_generation", label: "Tool Synthesis", requests: 1, input_tokens: 4120, output_tokens: 3180, total_tokens: 7300, cost_usd: 0.0348, duration_seconds: 0 },
    { feature: "text_agent", label: "Text Agent Chat", requests: 12, input_tokens: 7278, output_tokens: 3788, total_tokens: 11066, cost_usd: 0.04501, duration_seconds: 0 },
    { feature: "voice_live", label: "Voice Live AI", requests: 3, input_tokens: 4220, output_tokens: 3200, total_tokens: 7420, cost_usd: 0.0351, duration_seconds: 270 },
  ],
  recent: [
    { id: "usg_1", feature: "voice_live", label: "Voice Live AI", backend: "vertex", model: "gemini-3.8-live", input_tokens: 1400, output_tokens: 1100, total_tokens: 2500, cost_usd: 0.012, duration_seconds: 94, created_at: new Date().toISOString() },
    { id: "usg_2", feature: "text_agent", label: "Text Agent Chat", backend: "vertex", model: "gemini-3.5-flash", input_tokens: 820, output_tokens: 410, total_tokens: 1230, cost_usd: 0.00492, duration_seconds: 0, created_at: new Date().toISOString() },
    { id: "usg_3", feature: "tool_generation", label: "Tool Synthesis", backend: "vertex", model: "gemini-3.5-flash", input_tokens: 4120, output_tokens: 3180, total_tokens: 7300, cost_usd: 0.0348, duration_seconds: 0, created_at: new Date().toISOString() },
    { id: "usg_4", feature: "discovery", label: "Connecting DB & Discovery", backend: "vertex", model: "gemini-3.5-flash", input_tokens: 2802, output_tokens: 2632, total_tokens: 5434, cost_usd: 0.02789, duration_seconds: 0, created_at: new Date().toISOString() },
  ],
  llm_config: {
    backend: "vertex",
    vertex_project: "noukha-project",
    model: "gemini-3.5-flash",
    live_model: "gemini-3.8-live",
    price_input_per_m: 1.5,
    price_output_per_m: 9.0,
    fallback_keys_count: 6,
  },
};

const SAMPLE_TWILIO: TwilioBalance = {
  configured: true,
  balance: 0.0,
  currency: "USD",
  from_number: "+17372212163",
  default_to_number: "+918667353088",
  error: null,
};

const PIPELINE_STAGES = [
  { key: "connect", title: "1. Connect DB", sub: "Read-only gate", icon: PlugZap, color: "#78716c" },
  { key: "discovery", title: "2. Discover", sub: "Schema & PII mask", icon: Database, color: "#c4410c" },
  { key: "tool_generation", title: "3. Verify Tools", sub: "sqlglot + tests", icon: Wrench, color: "#ea5a1f" },
  { key: "text_agent", title: "4. Text Agent", sub: "Grounded chat", icon: Bot, color: "#292524" },
  { key: "voice_live", title: "5. Voice Live", sub: "Audio + Twilio", icon: Radio, color: "#2a8c7e" },
] as const;

function CreditArcGauge({ pct, used, limit }: { pct: number; used: number; limit: number }) {
  const clamped = Math.min(100, Math.max(0, pct));
  const r = 74;
  const cx = 96;
  const cy = 92;
  const startAngle = -210;
  const sweep = 240;
  const polar = (deg: number) => {
    const rad = (deg * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };
  const arcPath = (from: number, to: number) => {
    const p1 = polar(from);
    const p2 = polar(to);
    const large = to - from > 180 ? 1 : 0;
    return `M ${p1.x} ${p1.y} A ${r} ${r} 0 ${large} 1 ${p2.x} ${p2.y}`;
  };
  const endAngle = startAngle + (sweep * clamped) / 100;
  const activeStroke = clamped >= 90 ? "#e11d48" : clamped >= 70 ? "#d97706" : "#c4410c";

  return (
    <svg viewBox="0 0 192 152" className="h-44 w-52 shrink-0" aria-label="Credit usage gauge">
      <path d={arcPath(startAngle, startAngle + sweep)} fill="none" stroke="#e7e5e4" strokeWidth="12" strokeLinecap="round" />
      {clamped > 0 && (
        <path
          d={arcPath(startAngle, Math.max(startAngle + 4, endAngle))}
          fill="none"
          stroke={activeStroke}
          strokeWidth="12"
          strokeLinecap="round"
        />
      )}
      <text x={cx} y={cy - 10} textAnchor="middle" className="fill-ink-500 text-[10px] font-medium uppercase tracking-widest">
        Used
      </text>
      <text x={cx} y={cy + 16} textAnchor="middle" className="fill-ink-900 font-mono text-[22px] font-semibold">
        ${used.toFixed(3)}
      </text>
      <text x={cx} y={cy + 34} textAnchor="middle" className="fill-ink-500 text-[11px]">
        {clamped.toFixed(1)}% of ${limit.toFixed(2)}
      </text>
    </svg>
  );
}

function ModelDonut({ models }: { models: UsageModelRow[] }) {
  const total = models.reduce((acc, m) => acc + m.cost_usd, 0);
  const palette = ["#c4410c", "#2a8c7e", "#292524", "#ea5a1f", "#78716c"];
  const r = 42;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
      <svg viewBox="0 0 120 120" className="h-32 w-32 shrink-0">
        <circle cx="60" cy="60" r={r} fill="none" stroke="#e7e5e4" strokeWidth="14" />
        {total > 0 &&
          models.map((m, i) => {
            const frac = m.cost_usd / total;
            const dash = frac * c;
            const el = (
              <circle
                key={`${m.model}-${m.backend}`}
                cx="60"
                cy="60"
                r={r}
                fill="none"
                stroke={palette[i % palette.length]}
                strokeWidth="14"
                strokeDasharray={`${dash} ${c - dash}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 60 60)"
              />
            );
            offset += dash;
            return el;
          })}
        <text x="60" y="57" textAnchor="middle" className="fill-ink-500 text-[9px] uppercase tracking-wider">
          Total
        </text>
        <text x="60" y="71" textAnchor="middle" className="fill-ink-900 font-mono text-[12px] font-semibold">
          ${total.toFixed(3)}
        </text>
      </svg>

      <div className="flex-1 space-y-2.5">
        {models.length === 0 ? (
          <p className="text-sm text-ink-500">No model usage recorded yet.</p>
        ) : (
          models.map((m, i) => {
            const share = total > 0 ? Math.round((m.cost_usd / total) * 100) : 0;
            return (
              <div key={`${m.model}-${m.backend}`} className="flex items-center justify-between gap-3 text-sm">
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: palette[i % palette.length] }} />
                  <div>
                    <span className="font-mono text-xs font-semibold text-ink-900">{m.model}</span>
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-ink-600">
                      {m.backend}
                    </span>
                  </div>
                </div>
                <div className="text-right font-mono text-xs text-ink-700">
                  <span className="font-semibold text-ink-900">${m.cost_usd.toFixed(4)}</span>
                  <span className="ml-2 text-ink-500">({share}%)</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export default function CreditsPage() {
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("ops@example.com");
  const [password, setPassword] = useState("pass12345");
  const [liveUsage, setLiveUsage] = useState<UsageResponse | null>(null);
  const [liveTwilio, setLiveTwilio] = useState<TwilioBalance | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingLimit, setEditingLimit] = useState(false);
  const [limitInput, setLimitInput] = useState("10");

  useEffect(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem("nexora_token") || "" : "";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved token after mount (no localStorage during prerender)
    if (saved) setToken(saved);
  }, []);

  const fetchAll = useCallback(async (tok: string) => {
    if (!tok) return;
    setLoading(true);
    setError(null);
    try {
      const headers = { Authorization: `Bearer ${tok}` };
      const [uRes, tRes] = await Promise.all([
        fetch(`${API_BASE}/usage`, { headers }),
        fetch(`${API_BASE}/twilio/balance`, { headers }),
      ]);
      if (!uRes.ok) throw new Error(`Usage API returned ${uRes.status}`);
      const uData: UsageResponse = await uRes.json();
      setLiveUsage(uData);
      setLimitInput(String(uData.credit_limit_usd));
      if (tRes.ok) setLiveTwilio(await tRes.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load usage");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- data fetch on token change
    if (token) fetchAll(token);
  }, [token, fetchAll]);

  async function quickAuth(mode: "login" | "register") {
    setError(null);
    try {
      const payload =
        mode === "register"
          ? { org_name: "NEXORA Demo", business_type: "hotel", email, password }
          : { email, password };
      const res = await fetch(`${API_BASE}/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Auth failed (${res.status})`);
      localStorage.setItem("nexora_token", data.token);
      setPreviewMode(false);
      setToken(data.token);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Auth failed");
    }
  }

  async function saveBudget() {
    const val = Number(limitInput);
    if (!token || !Number.isFinite(val) || val <= 0) return;
    const res = await fetch(`${API_BASE}/usage/limit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ credit_limit_usd: val }),
    });
    if (res.ok) {
      setEditingLimit(false);
      fetchAll(token);
    }
  }

  const usage = previewMode ? SAMPLE_USAGE : liveUsage;
  const twilio = previewMode ? SAMPLE_TWILIO : liveTwilio;

  const featureMap = useMemo(() => {
    const map: Record<string, UsageFeatureRow> = {};
    for (const f of usage?.by_feature || []) map[f.feature] = f;
    return map;
  }, [usage]);

  const inRatio = usage && usage.total_tokens > 0 ? Math.round((usage.total_input_tokens / usage.total_tokens) * 100) : 50;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Credits & pipeline telemetry"
        description="Visual breakdown of Vertex AI, fallback Gemini keys, and Twilio spend across every stage of your voice agent."
        actions={
          <div className="flex items-center gap-2">
            {!token && (
              <button onClick={() => setPreviewMode((v) => !v)} className={btn.secondary}>
                {previewMode ? "Hide sample" : "Preview infographic"}
              </button>
            )}
            {token && (
              <button onClick={() => fetchAll(token)} className={btn.secondary} disabled={loading}>
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </button>
            )}
          </div>
        }
      />

      {!token && (
        <div className="flex flex-col gap-4 border-y border-slate-200 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink-900">
              <KeyRound className="h-4 w-4 text-brand-600" />
              Connect to local API ({API_BASE})
            </p>
            <p className="text-xs text-ink-500">Sign in to stream live Vertex AI & Twilio telemetry, or click Preview infographic.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm"
            />
            <button onClick={() => quickAuth("login")} className={btn.secondary}>
              Sign in
            </button>
            <button onClick={() => quickAuth("register")} className={btn.primary}>
              Register
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      {usage && (
        <>
          {/* HERO INFOGRAPHIC: Radial Credit Gauge + 5-Stage Pipeline Flow */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-soft lg:p-8">
            <div className="flex flex-col gap-8 lg:flex-row lg:items-center">
              <div className="flex flex-col items-center border-b border-slate-100 pb-6 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-8">
                <CreditArcGauge pct={usage.progress_pct} used={usage.used_usd} limit={usage.credit_limit_usd} />
                <div className="mt-2 flex items-center gap-2 text-xs text-ink-600">
                  <span>Remaining: <strong className="font-mono text-ink-900">${usage.remaining_usd.toFixed(4)}</strong></span>
                  {token && !editingLimit && (
                    <button
                      onClick={() => setEditingLimit(true)}
                      className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-ink-700 hover:bg-slate-200"
                    >
                      <Pencil className="h-3 w-3" /> Edit limit
                    </button>
                  )}
                </div>
                {editingLimit && (
                  <div className="mt-2 flex items-center gap-1.5">
                    <input
                      type="number"
                      step="1"
                      min="1"
                      value={limitInput}
                      onChange={(e) => setLimitInput(e.target.value)}
                      className="w-20 rounded-lg border border-slate-200 px-2 py-1 font-mono text-xs"
                    />
                    <button onClick={saveBudget} className="rounded-lg bg-brand-600 p-1 text-white">
                      <Check className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="flex-1 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                      End-to-end credit flow · {usage.tenant_name}
                    </p>
                    <h2 className="mt-0.5 text-lg font-semibold text-ink-900">
                      Where AI & voice credits are spent across your compiler pipeline
                    </h2>
                  </div>
                  <Badge tone={usage.llm_config.backend === "vertex" ? "green" : "blue"}>
                    Primary: {usage.llm_config.backend} ({usage.llm_config.vertex_project || "API key"})
                  </Badge>
                </div>

                {/* 5-Stage Connected Flow */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                  {PIPELINE_STAGES.map((st, idx) => {
                    const stat = featureMap[st.key];
                    const Icon = st.icon;
                    const active = st.key === "connect" || Boolean(stat);
                    return (
                      <div key={st.key} className="relative flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                        {idx < PIPELINE_STAGES.length - 1 && (
                          <span className="pointer-events-none hidden sm:block absolute -right-3 top-1/2 z-10 h-0.5 w-3 -translate-y-1/2 bg-slate-300" />
                        )}
                        <div className="flex items-center justify-between">
                          <span
                            className="grid h-7 w-7 place-items-center rounded-lg text-white"
                            style={{ backgroundColor: active ? st.color : "#a8a29e" }}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-ink-900">
                            {stat ? `$${stat.cost_usd.toFixed(4)}` : st.key === "connect" ? "Free" : "$0.00"}
                          </span>
                        </div>
                        <div className="mt-3">
                          <p className="text-xs font-semibold text-ink-900">{st.title}</p>
                          <p className="text-[11px] text-ink-500">{st.sub}</p>
                        </div>
                        <p className="mt-2 border-t border-slate-200/70 pt-1.5 font-mono text-[10px] text-ink-600">
                          {stat
                            ? stat.duration_seconds > 0
                              ? `${stat.duration_seconds}s audio · ${stat.requests} calls`
                              : `${stat.total_tokens.toLocaleString()} tok · ${stat.requests}x`
                            : st.key === "connect"
                              ? "Read-only SQL/Mongo"
                              : "No runs yet"}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {/* Proportional Cost Allocation Ribbon */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-ink-500">
                    <span>Proportional cost distribution</span>
                    <span className="font-mono">{usage.total_tokens.toLocaleString()} total tokens · {usage.voice_minutes} voice min</span>
                  </div>
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    {usage.used_usd > 0 ? (
                      PIPELINE_STAGES.map((st) => {
                        const stat = featureMap[st.key];
                        if (!stat || stat.cost_usd <= 0) return null;
                        const w = Math.max(3, (stat.cost_usd / usage.used_usd) * 100);
                        return (
                          <div
                            key={st.key}
                            title={`${st.title}: $${stat.cost_usd.toFixed(5)}`}
                            style={{ width: `${w}%`, backgroundColor: st.color }}
                          />
                        );
                      })
                    ) : (
                      <div className="h-full w-full bg-slate-200" />
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* MIDDLE OPEN SPLIT: Model Donut + Twilio & Routing Strip */}
          <section className="grid gap-8 border-y border-slate-200 py-8 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-7">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">Model & token anatomy</p>
                <h3 className="mt-0.5 text-base font-semibold text-ink-900">Spend by model & input/output ratio</h3>
              </div>

              <ModelDonut models={usage.by_model} />

              <div className="space-y-1.5 pt-2">
                <div className="flex justify-between text-xs text-ink-600">
                  <span>Input tokens: <strong className="font-mono text-ink-900">{usage.total_input_tokens.toLocaleString()}</strong> (${usage.llm_config.price_input_per_m}/1M)</span>
                  <span>Output tokens: <strong className="font-mono text-ink-900">{usage.total_output_tokens.toLocaleString()}</strong> (${usage.llm_config.price_output_per_m}/1M)</span>
                </div>
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div className="bg-ink-900" style={{ width: `${inRatio}%` }} />
                  <div className="bg-brand-500" style={{ width: `${100 - inRatio}%` }} />
                </div>
              </div>
            </div>

            <div className="space-y-4 border-t border-slate-200 pt-6 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">Live telephony & AI routing</p>
                  <h3 className="mt-0.5 text-base font-semibold text-ink-900">Twilio & Vertex readiness</h3>
                </div>
                <Badge tone={twilio?.configured && !twilio.error ? "sky" : "amber"}>
                  {twilio?.configured ? (twilio.error ? "Twilio error" : "Twilio linked") : "Not configured"}
                </Badge>
              </div>

              <div className="flex items-baseline justify-between rounded-2xl bg-sky-50/70 px-4 py-3.5 ring-1 ring-sky-200/70">
                <span className="flex items-center gap-2 text-xs font-medium text-ink-700">
                  <Phone className="h-4 w-4 text-sky-600" />
                  Twilio account balance
                </span>
                <span className="font-mono text-xl font-semibold text-ink-900">
                  {twilio?.balance !== null && twilio?.balance !== undefined
                    ? `${twilio.balance.toFixed(2)} ${twilio.currency || "USD"}`
                    : "—"}
                </span>
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                <div>
                  <dt className="text-ink-500">Twilio From</dt>
                  <dd className="mt-0.5 font-mono font-medium text-ink-900">{twilio?.from_number || "—"}</dd>
                </div>
                <div>
                  <dt className="text-ink-500">Default Target</dt>
                  <dd className="mt-0.5 font-mono font-medium text-ink-900">{twilio?.default_to_number || "—"}</dd>
                </div>
                <div>
                  <dt className="text-ink-500">LLM Model</dt>
                  <dd className="mt-0.5 font-mono font-medium text-ink-900">{usage.llm_config.model}</dd>
                </div>
                <div>
                  <dt className="text-ink-500">Voice Live Model</dt>
                  <dd className="mt-0.5 font-mono font-medium text-ink-900">{usage.llm_config.live_model}</dd>
                </div>
              </dl>

              <p className="flex items-center gap-1.5 text-[11px] text-ink-500">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                {usage.llm_config.fallback_keys_count} fallback Gemini keys ready if Vertex hits quota.
              </p>
            </div>
          </section>

          {/* RECENT ACTIVITY TIMELINE */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-ink-900">Recent AI & voice events</h3>
              <span className="text-xs text-ink-500">Latest {usage.recent.length} metered operations</span>
            </div>

            {usage.recent.length === 0 ? (
              <p className="text-sm text-ink-500">No metered events yet. Run Discovery, Generate Tools, or Chat to see live entries.</p>
            ) : (
              <ol className="relative ml-2 space-y-4 border-l border-slate-200 pl-6">
                {usage.recent.map((ev) => (
                  <li key={ev.id} className="relative flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <span className="absolute -left-[29px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-paper bg-brand-600" />
                    <div>
                      <p className="text-sm font-medium text-ink-900">
                        {ev.label}
                        <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-ink-700">{ev.model}</span>
                        <span className="ml-1.5 text-[11px] text-ink-500">via {ev.backend}</span>
                      </p>
                      <p className="text-[11px] text-ink-500">{new Date(ev.created_at).toLocaleString()}</p>
                    </div>
                    <div className="font-mono text-xs text-ink-700 sm:text-right">
                      <span className="font-semibold text-ink-900">${ev.cost_usd.toFixed(5)}</span>
                      <span className="ml-2 text-ink-500">
                        {ev.duration_seconds > 0 ? `${ev.duration_seconds}s` : `${ev.total_tokens.toLocaleString()} tok`}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
    </div>
  );
}

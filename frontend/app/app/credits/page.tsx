"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Cpu, Phone, Database, Bot, Wrench, Radio, KeyRound } from "lucide-react";
import { Badge, Card, CardHeader, PageHeader, btn } from "@/components/app/ui";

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
  recent: {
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
  }[];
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

const featureIcon: Record<string, typeof Database> = {
  discovery: Database,
  tool_generation: Wrench,
  text_agent: Bot,
  voice_live: Radio,
  twilio_call: Phone,
};

export default function CreditsPage() {
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("ops@nexora.local");
  const [password, setPassword] = useState("nexora-demo-123");
  const [usage, setUsage] = useState<UsageResponse | null>(null);
  const [twilio, setTwilio] = useState<TwilioBalance | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem("nexora_token") || "" : "";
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
      setUsage(await uRes.json());
      if (tRes.ok) setTwilio(await tRes.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load usage");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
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
      setToken(data.token);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Auth failed");
    }
  }

  const pct = usage ? Math.min(100, Math.max(0, usage.progress_pct)) : 0;
  const barTone = pct >= 90 ? "bg-rose-500" : pct >= 70 ? "bg-amber-500" : "bg-brand-600";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Credits & AI usage"
        description="Per-tenant Vertex AI, fallback Gemini key, and Twilio credit usage across discovery, agents, and live voice."
        actions={
          token ? (
            <button onClick={() => fetchAll(token)} className={btn.secondary} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          ) : null
        }
      />

      {!token && (
        <Card className="p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1">
              <p className="flex items-center gap-2 text-sm font-semibold text-ink-900">
                <KeyRound className="h-4 w-4 text-brand-600" />
                Connect to local backend ({API_BASE})
              </p>
              <p className="text-xs text-ink-500">Sign in or register a tenant to inspect live Vertex AI & Twilio credits.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
              />
              <button onClick={() => quickAuth("login")} className={btn.secondary}>
                Sign in
              </button>
              <button onClick={() => quickAuth("register")} className={btn.primary}>
                Register
              </button>
            </div>
          </div>
          {error && <p className="mt-3 text-xs text-rose-600">{error}</p>}
        </Card>
      )}

      {error && token && (
        <Card className="border-rose-200 bg-rose-50/50 p-4 text-sm text-rose-700">
          {error}
        </Card>
      )}

      {usage && (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-5 lg:col-span-2">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-ink-500">
                    Tenant credit budget · {usage.tenant_name}
                  </p>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-3xl font-semibold tracking-tight text-ink-900">
                      ${usage.used_usd.toFixed(4)}
                    </span>
                    <span className="text-sm text-ink-500">of ${usage.credit_limit_usd.toFixed(2)} used</span>
                  </div>
                </div>
                <Badge tone={pct >= 90 ? "red" : pct >= 70 ? "amber" : "green"}>
                  {usage.progress_pct.toFixed(1)}% used
                </Badge>
              </div>

              <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-100">
                <div className={`h-full rounded-full transition-all ${barTone}`} style={{ width: `${pct}%` }} />
              </div>

              <div className="mt-4 grid grid-cols-3 gap-4 border-t border-slate-100 pt-4 text-xs">
                <div>
                  <p className="text-ink-500">Remaining</p>
                  <p className="mt-0.5 font-semibold text-ink-900">${usage.remaining_usd.toFixed(4)}</p>
                </div>
                <div>
                  <p className="text-ink-500">Total tokens (in / out)</p>
                  <p className="mt-0.5 font-semibold text-ink-900">
                    {usage.total_input_tokens.toLocaleString()} / {usage.total_output_tokens.toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="text-ink-500">Voice Live minutes</p>
                  <p className="mt-0.5 font-semibold text-ink-900">{usage.voice_minutes} min</p>
                </div>
              </div>
            </Card>

            <Card className="p-5">
              <div className="flex items-start justify-between">
                <p className="text-xs font-medium uppercase tracking-wider text-ink-500">Twilio credits</p>
                <Badge tone={twilio?.configured && !twilio.error ? "green" : "amber"}>
                  {twilio?.configured ? (twilio.error ? "Error" : "Connected") : "Not set"}
                </Badge>
              </div>
              <div className="mt-2">
                <span className="text-3xl font-semibold tracking-tight text-ink-900">
                  {twilio?.balance !== null && twilio?.balance !== undefined
                    ? `${twilio.balance.toFixed(2)} ${twilio.currency || "USD"}`
                    : "—"}
                </span>
              </div>
              <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-ink-600">
                <p>From: <span className="font-mono text-ink-900">{twilio?.from_number || "—"}</span></p>
                <p>Default To: <span className="font-mono text-ink-900">{twilio?.default_to_number || "—"}</span></p>
                <p>
                  Primary AI: <span className="font-mono text-ink-900">{usage.llm_config.backend}</span> ({usage.llm_config.model})
                </p>
                <p>
                  Fallback keys: <span className="font-semibold text-ink-900">{usage.llm_config.fallback_keys_count}</span>
                </p>
              </div>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Usage by stage" subtitle="Credits & tokens across DB connection, tools, chat, and Voice Live" />
              <div className="divide-y divide-slate-100">
                {usage.by_feature.length === 0 ? (
                  <p className="p-5 text-sm text-ink-500">No AI or voice usage recorded for this tenant yet.</p>
                ) : (
                  usage.by_feature.map((f) => {
                    const Icon = featureIcon[f.feature] || Cpu;
                    const share = usage.used_usd > 0 ? Math.round((f.cost_usd / usage.used_usd) * 100) : 0;
                    return (
                      <div key={f.feature} className="space-y-2 px-5 py-4">
                        <div className="flex items-center justify-between text-sm">
                          <span className="flex items-center gap-2 font-medium text-ink-900">
                            <Icon className="h-4 w-4 text-brand-600" />
                            {f.label}
                          </span>
                          <span className="font-mono text-xs text-ink-700">
                            ${f.cost_usd.toFixed(5)} · {f.total_tokens.toLocaleString()} tok
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.max(4, share)}%` }} />
                        </div>
                        <p className="text-[11px] text-ink-500">
                          {f.requests} calls · {f.duration_seconds > 0 ? `${f.duration_seconds}s audio` : `${f.input_tokens} in / ${f.output_tokens} out`}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>
            </Card>

            <Card>
              <CardHeader title="Usage by model" subtitle="Vertex AI primary vs Gemini fallback key breakdown" />
              <div className="divide-y divide-slate-100">
                {usage.by_model.length === 0 ? (
                  <p className="p-5 text-sm text-ink-500">No model calls recorded yet.</p>
                ) : (
                  usage.by_model.map((m) => (
                    <div key={`${m.model}-${m.backend}`} className="flex items-center justify-between px-5 py-4">
                      <div>
                        <p className="font-mono text-sm font-medium text-ink-900">{m.model}</p>
                        <p className="text-xs text-ink-500">
                          Backend: <span className="font-medium">{m.backend}</span> · {m.requests} requests
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono text-sm font-semibold text-ink-900">${m.cost_usd.toFixed(5)}</p>
                        <p className="text-[11px] text-ink-500">{m.total_tokens.toLocaleString()} tokens</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

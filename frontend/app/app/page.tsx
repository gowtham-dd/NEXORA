import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  Database,
  Gauge,
  Phone,
  PlugZap,
  Radio,
  ScanSearch,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { Badge, PageHeader, btn, statusMeta } from "@/components/app/ui";
import { callVolume, calls, tenant, tools } from "@/lib/data";

function VolumeChart() {
  const w = 640;
  const h = 190;
  const pad = { l: 34, r: 16, t: 18, b: 26 };
  const max = 140;
  const x = (i: number) => pad.l + (i / (callVolume.length - 1)) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / max) * (h - pad.t - pad.b);
  const line = callVolume.map((v, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(v)}`).join(" ");
  const area = `${line} L${x(callVolume.length - 1)},${h - pad.b} L${x(0)},${h - pad.b} Z`;
  const hours = ["8a", "9a", "10a", "11a", "12p", "1p", "2p", "3p", "4p", "5p", "6p", "7p"];
  const lastX = x(callVolume.length - 1);
  const lastY = y(callVolume[callVolume.length - 1]);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label="Calls per hour today, rising to 128">
      {[0, 35, 70, 105, 140].map((g) => (
        <g key={g}>
          <line x1={pad.l} x2={w - pad.r} y1={y(g)} y2={y(g)} stroke="#e7e5e4" strokeDasharray={g === 0 ? undefined : "3 3"} />
          <text x={pad.l - 8} y={y(g) + 4} textAnchor="end" fontSize="10" fill="#78716c">
            {g}
          </text>
        </g>
      ))}
      <path d={area} fill="#ffe8db" fillOpacity="0.55" />
      <path d={line} fill="none" stroke="#c4410c" strokeWidth="2.5" strokeLinejoin="round" />
      {hours.map((hLabel, i) => (
        <text key={hLabel} x={x(i)} y={h - 6} textAnchor="middle" fontSize="10" fill="#78716c">
          {hLabel}
        </text>
      ))}
      <circle cx={lastX} cy={lastY} r="5" fill="#faf9f6" stroke="#c4410c" strokeWidth="2.5" />
      <text x={lastX - 8} y={lastY - 10} textAnchor="end" fontSize="10.5" fontWeight="600" fill="#1c1917">
        128 peak
      </text>
    </svg>
  );
}

function ResolutionRing({ pct }: { pct: number }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  const dash = (pct / 100) * c;
  return (
    <svg viewBox="0 0 44 44" className="h-11 w-11 shrink-0" aria-hidden="true">
      <circle cx="22" cy="22" r={r} fill="none" stroke="#e7e5e4" strokeWidth="5" />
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
    </svg>
  );
}

const stages = [
  {
    step: "01",
    title: "Connect DB",
    metric: "Read-only",
    detail: `${tenant.db} · ${tenant.dbHost.split("/")[0].trim()}`,
    href: "/app/connect",
    done: true,
    icon: PlugZap,
    accent: "bg-ink-900 text-white",
  },
  {
    step: "02",
    title: "Discover",
    metric: "5 collections",
    detail: "PII masked · 4 links",
    href: "/app/discovery",
    done: true,
    icon: ScanSearch,
    accent: "bg-brand-600 text-white",
  },
  {
    step: "03",
    title: "Verify tools",
    metric: "4 / 6 live",
    detail: "sqlglot + test suite",
    href: "/app/tools",
    done: false,
    icon: Wrench,
    accent: "bg-brand-500 text-white",
  },
  {
    step: "04",
    title: "Voice Live",
    metric: tenant.number,
    detail: "Gemini Live + Twilio",
    href: "/app/agent",
    done: true,
    icon: Radio,
    accent: "bg-sky-500 text-white",
  },
  {
    step: "05",
    title: "Credits & ops",
    metric: "Vertex AI",
    detail: "Usage & drift monitor",
    href: "/app/credits",
    done: true,
    icon: Gauge,
    accent: "bg-emerald-600 text-white",
  },
];

export default function Overview() {
  const pending = tools.filter((t) => t.status !== "approved");
  const creditStages = [
    { label: "Discovery & PII mask", pct: 19, color: "#c4410c" },
    { label: "Tool synthesis", pct: 24, color: "#ea5a1f" },
    { label: "Text agent", pct: 32, color: "#292524" },
    { label: "Voice Live AI", pct: 25, color: "#2a8c7e" },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Good morning, Arjun"
        description={`Live compiler telemetry and voice operations for ${tenant.name}.`}
        actions={
          <>
            <Link href="/app/credits" className={btn.secondary}>
              <Gauge className="h-4 w-4" /> Credits & usage
            </Link>
            <Link href="/app/agent" className={btn.secondary}>
              <Phone className="h-4 w-4" /> Test agent
            </Link>
            <Link href="/app/tools" className={btn.primary}>
              Review tools <ArrowRight className="h-4 w-4" />
            </Link>
          </>
        }
      />

      {/* OPEN TELEMETRY STRIP (Hairline-divided, no heavy boxes) */}
      <section className="grid gap-6 border-y border-slate-200 py-5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center justify-between lg:border-r lg:border-slate-200 lg:pr-6">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">Calls today</p>
            <p className="mt-1 font-mono text-3xl font-semibold tracking-tight text-ink-900">128</p>
          </div>
          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
            <ArrowUpRight className="h-3.5 w-3.5" /> +18%
          </span>
        </div>

        <div className="flex items-center gap-3.5 lg:border-r lg:border-slate-200 lg:pr-6">
          <ResolutionRing pct={86} />
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">AI resolution</p>
            <p className="mt-0.5 font-mono text-2xl font-semibold text-ink-900">
              86% <span className="font-sans text-xs font-normal text-ink-500">9 escalated</span>
            </p>
          </div>
        </div>

        <div className="lg:border-r lg:border-slate-200 lg:pr-6">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">Avg. voice turn</p>
          <p className="mt-1 font-mono text-3xl font-semibold tracking-tight text-ink-900">
            1.2s <span className="font-sans text-xs font-medium text-emerald-700">-0.3s faster</span>
          </p>
        </div>

        <Link href="/app/credits" className="group block">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">Vertex & Twilio credits</p>
            <span className="text-[11px] font-medium text-brand-600 group-hover:underline">Details →</span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="font-mono text-xl font-semibold text-ink-900">$0.14</span>
            <span className="font-mono text-xs text-ink-500">/ $10.00</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div className="h-full w-[14%] rounded-full bg-brand-600" />
          </div>
        </Link>
      </section>

      {/* 5-STAGE COMPILER FLOW INFOGRAPHIC */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-soft">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">Database-to-Voice Compiler</p>
            <h2 className="text-base font-semibold text-ink-900">End-to-end pipeline status</h2>
          </div>
          <div className="flex items-center gap-2 text-xs text-ink-600">
            <Database className="h-4 w-4 text-emerald-600" />
            <span>{tenant.db} read-only</span>
            <span className="text-slate-300">·</span>
            <span className="font-mono">{tenant.blueprint}</span>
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
                  <span className="pointer-events-none hidden lg:block absolute -right-3 top-1/2 z-10 h-0.5 w-3 -translate-y-1/2 bg-slate-300" />
                )}
                <div className="flex items-center justify-between">
                  <span className={`grid h-8 w-8 place-items-center rounded-xl ${st.accent}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                      st.done ? "bg-emerald-50 text-emerald-700" : "bg-brand-50 text-brand-700"
                    }`}
                  >
                    {st.done ? <Check className="h-3 w-3" /> : null}
                    {st.done ? "Active" : "Action"}
                  </span>
                </div>
                <div className="mt-4">
                  <p className="font-mono text-[10px] text-ink-500">STAGE {st.step}</p>
                  <p className="text-sm font-semibold text-ink-900 group-hover:text-brand-600">{st.title}</p>
                  <p className="mt-1 font-mono text-xs font-medium text-ink-800">{st.metric}</p>
                  <p className="mt-0.5 truncate text-[11px] text-ink-500">{st.detail}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* MIDDLE VISUAL SPLIT: CALL WAVEFORM + CREDIT ALLOCATION */}
      <section className="grid gap-8 lg:grid-cols-12">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-soft lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-ink-900">Hourly call traffic</h3>
              <p className="text-xs text-ink-500">Voice & text sessions handled today</p>
            </div>
            <Badge tone="green">Live · {tenant.number}</Badge>
          </div>
          <VolumeChart />
          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-ink-600">
            <span>86% resolved autonomously</span>
            <span className="font-mono">14% escalated to human</span>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-6 shadow-soft lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-ink-900">AI & voice credit split</h3>
                <p className="text-xs text-ink-500">Vertex AI primary · 6 fallback keys</p>
              </div>
              <Link href="/app/credits" className="text-xs font-semibold text-brand-600 hover:underline">
                Open telemetry →
              </Link>
            </div>

            <div className="mt-5 flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
              {creditStages.map((s) => (
                <div key={s.label} style={{ width: `${s.pct}%`, backgroundColor: s.color }} title={`${s.label}: ${s.pct}%`} />
              ))}
            </div>

            <ul className="mt-5 space-y-2.5">
              {creditStages.map((s) => (
                <li key={s.label} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-ink-700">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                    {s.label}
                  </span>
                  <span className="font-mono font-semibold text-ink-900">{s.pct}%</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-6 flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3 text-xs">
            <span className="flex items-center gap-2 text-ink-700">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Models: <strong className="font-mono">gemini-3.5-flash</strong> & <strong className="font-mono">3.8-live</strong>
            </span>
            <Bot className="h-4 w-4 text-ink-500" />
          </div>
        </div>
      </section>

      {/* BOTTOM OPEN SPLIT: RECENT CALL TIMELINE + PENDING TOOL APPROVALS */}
      <section className="grid gap-8 border-t border-slate-200 pt-7 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-ink-900">Recent call timeline</h3>
            <Link href="/app/calls" className="text-xs font-semibold text-brand-600 hover:text-brand-700">
              View all calls →
            </Link>
          </div>
          <ol className="relative ml-2 space-y-4 border-l border-slate-200 pl-6">
            {calls.slice(0, 4).map((c) => (
              <li key={c.id} className="relative">
                <span className="absolute -left-[29px] top-2 h-2.5 w-2.5 rounded-full border-2 border-paper bg-brand-600" />
                <Link
                  href="/app/calls"
                  className="flex flex-col justify-between gap-2 rounded-2xl px-3 py-2.5 transition hover:bg-white sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink-900">{c.intent}</p>
                    <p className="font-mono text-xs text-ink-500">
                      {c.caller} · {c.time} · {c.duration}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {c.tools.map((t) => (
                      <span key={t} className="rounded-md bg-brand-50 px-1.5 py-0.5 font-mono text-[10.5px] text-brand-700">
                        {t}
                      </span>
                    ))}
                    <Badge tone={c.outcome === "resolved" ? "green" : c.outcome === "escalated" ? "amber" : "gray"}>
                      {c.outcome}
                    </Badge>
                  </div>
                </Link>
              </li>
            ))}
          </ol>
        </div>

        <div className="space-y-4 border-t border-slate-200 pt-6 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-ink-900">Needs approval</h3>
            <Link href="/app/tools" className="text-xs font-semibold text-brand-600 hover:text-brand-700">
              Review →
            </Link>
          </div>
          <ul className="space-y-3">
            {pending.map((t) => (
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
                    <p className="mt-0.5 line-clamp-1 text-xs text-ink-500">{t.description}</p>
                    <div className="mt-1.5">
                      <Badge tone={statusMeta[t.status].tone}>{statusMeta[t.status].label}</Badge>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}

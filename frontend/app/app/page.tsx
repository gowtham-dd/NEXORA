import Link from "next/link";
import { ArrowUpRight, ArrowDownRight, Phone, Check, Wrench, AlertTriangle, ArrowRight, Database } from "lucide-react";
import { PageHeader, Card, CardHeader, Badge, btn, statusMeta } from "@/components/app/ui";
import { kpis, callVolume, calls, tools, tenant } from "@/lib/data";

function VolumeChart() {
  const w = 640;
  const h = 200;
  const pad = { l: 36, r: 12, t: 16, b: 28 };
  const max = 140;
  const x = (i: number) => pad.l + (i / (callVolume.length - 1)) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / max) * (h - pad.t - pad.b);
  const line = callVolume.map((v, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(v)}`).join(" ");
  const area = `${line} L${x(callVolume.length - 1)},${h - pad.b} L${x(0)},${h - pad.b} Z`;
  const hours = ["8a", "9a", "10a", "11a", "12p", "1p", "2p", "3p", "4p", "5p", "6p", "7p"];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label="Calls per hour today, rising to 128">
      <defs>
        <linearGradient id="vol" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ea5a1f" stopOpacity="0.22" />
          <stop offset="1" stopColor="#ea5a1f" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0, 35, 70, 105, 140].map((g) => (
        <g key={g}>
          <line x1={pad.l} x2={w - pad.r} y1={y(g)} y2={y(g)} stroke="#f5f5f4" />
          <text x={pad.l - 8} y={y(g) + 4} textAnchor="end" fontSize="10.5" fill="#a8a29e">
            {g}
          </text>
        </g>
      ))}
      <path d={area} fill="url(#vol)" />
      <path d={line} fill="none" stroke="#c4410c" strokeWidth="2.25" strokeLinejoin="round" />
      {hours.map((hLabel, i) => (
        <text key={hLabel} x={x(i)} y={h - 8} textAnchor="middle" fontSize="10.5" fill="#a8a29e">
          {hLabel}
        </text>
      ))}
      <circle cx={x(callVolume.length - 1)} cy={y(callVolume[callVolume.length - 1])} r="4.5" fill="white" stroke="#c4410c" strokeWidth="2.25" />
    </svg>
  );
}

const setup = [
  { label: "Database connected", done: true, href: "/app/connect" },
  { label: "Discovery complete", done: true, href: "/app/discovery" },
  { label: "Tools approved (2 waiting)", done: false, href: "/app/tools" },
  { label: "Agent live on phone", done: true, href: "/app/agent" },
];

export default function Overview() {
  const pending = tools.filter((t) => t.status !== "approved");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Good morning, Arjun"
        description={`Here is how the ${tenant.name} voice agent is doing today.`}
        actions={
          <>
            <Link href="/app/agent" className={btn.secondary}>
              <Phone className="h-4 w-4" /> Test agent
            </Link>
            <Link href="/app/tools" className={btn.primary}>
              Review tools <ArrowRight className="h-4 w-4" />
            </Link>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((k) => (
          <Card key={k.label} className="p-5">
            <p className="text-sm text-ink-500">{k.label}</p>
            <div className="mt-2 flex items-end justify-between">
              <p className="text-3xl font-semibold tracking-tight">{k.value}</p>
              <span className={`flex items-center gap-0.5 text-xs font-semibold ${k.up ? "text-emerald-600" : "text-rose-600"}`}>
                {k.up ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
                {k.delta}
              </span>
            </div>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Call volume" subtitle="Calls per hour, today" action={<Badge tone="green">Live</Badge>} />
          <div className="px-4 pb-3 pt-4">
            <VolumeChart />
          </div>
        </Card>

        <Card>
          <CardHeader title="Setup progress" subtitle="3 of 4 steps complete" />
          <div className="p-5">
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full w-3/4 rounded-full bg-brand-500" />
            </div>
            <ul className="mt-5 space-y-1">
              {setup.map((s) => (
                <li key={s.label}>
                  <Link href={s.href} className="flex items-center gap-3 rounded-xl px-2 py-2 text-sm transition hover:bg-slate-50">
                    <span
                      className={`grid h-6 w-6 place-items-center rounded-full ${
                        s.done ? "bg-emerald-500 text-white" : "border-2 border-dashed border-brand-300 text-brand-600"
                      }`}
                    >
                      {s.done ? <Check className="h-3.5 w-3.5" /> : <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />}
                    </span>
                    <span className={s.done ? "text-ink-700" : "font-semibold text-ink-900"}>{s.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-5 flex items-center gap-3 rounded-xl bg-slate-50 p-3">
              <Database className="h-5 w-5 text-emerald-600" />
              <div className="min-w-0">
                <p className="text-xs font-semibold">{tenant.db} · read-only</p>
                <p className="truncate font-mono text-[11px] text-ink-500">{tenant.dbHost}</p>
              </div>
            </div>
          </div>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Recent calls"
            action={
              <Link href="/app/calls" className="text-sm font-medium text-brand-600 hover:text-brand-700">
                View all
              </Link>
            }
          />
          <ul className="divide-y divide-slate-100">
            {calls.slice(0, 4).map((c) => (
              <li key={c.id}>
                <Link href="/app/calls" className="flex items-center gap-4 px-5 py-3.5 transition hover:bg-slate-50">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-slate-100">
                    <Phone className="h-4 w-4 text-ink-500" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{c.intent}</p>
                    <p className="font-mono text-xs text-ink-500">
                      {c.caller} · {c.time} · {c.duration}
                    </p>
                  </div>
                  <div className="hidden gap-1.5 sm:flex">
                    {c.tools.map((t) => (
                      <span key={t} className="rounded-md bg-brand-50 px-1.5 py-0.5 font-mono text-[10.5px] text-brand-700">
                        {t}
                      </span>
                    ))}
                  </div>
                  <Badge tone={c.outcome === "resolved" ? "green" : c.outcome === "escalated" ? "amber" : "gray"}>{c.outcome}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader title="Needs your attention" />
          <ul className="space-y-3 p-5">
            {pending.map((t) => (
              <li key={t.id}>
                <Link href="/app/tools" className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 transition hover:border-brand-200 hover:bg-brand-50/30">
                  <span
                    className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
                      t.status === "passed" ? "bg-brand-50 text-brand-600" : "bg-amber-50 text-amber-600"
                    }`}
                  >
                    {t.status === "passed" ? <Wrench className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                  </span>
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-semibold">{t.name}</p>
                    <div className="mt-1">
                      <Badge tone={statusMeta[t.status].tone}>{statusMeta[t.status].label}</Badge>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

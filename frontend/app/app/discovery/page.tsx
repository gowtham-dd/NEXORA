"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, CircleHelp, EyeOff, Link2, Table2, Sparkles, ArrowRight, RefreshCw } from "lucide-react";
import { PageHeader, Card, CardHeader, Badge, btn } from "@/components/app/ui";
import { collections, relationships, confirmations } from "@/lib/data";

const phases = [
  { name: "Structure", detail: "5 collections, 52 fields" },
  { name: "Profiling", detail: "200 samples each" },
  { name: "Relationships", detail: "5 candidates tested" },
  { name: "PII masking", detail: "5 fields masked" },
  { name: "Meaning", detail: "Business type: e-commerce" },
];

export default function DiscoveryPage() {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const remaining = confirmations.filter((c) => !answers[c.id]).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Discovery"
        description="What NEXORA learned about your database. Confirm anything it wasn't sure about."
        actions={
          <button className={btn.secondary}>
            <RefreshCw className="h-4 w-4" /> Re-run discovery
          </button>
        }
      />

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">Discovery finished in 41 seconds</p>
          <Badge tone="green">
            <Check className="h-3 w-3" /> Complete
          </Badge>
        </div>
        <ol className="mt-5 grid gap-3 sm:grid-cols-5">
          {phases.map((p, i) => (
            <li key={p.name} className="relative">
              <div className="h-1.5 rounded-full bg-ink-900" />
              <p className="mt-3 text-xs font-semibold text-brand-700">
                {i + 1}. {p.name}
              </p>
              <p className="text-xs text-ink-500">{p.detail}</p>
            </li>
          ))}
        </ol>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { icon: Table2, label: "Collections", value: "5", tint: "bg-sky-50 text-sky-600" },
          { icon: Link2, label: "Relationships found", value: "4", tint: "bg-violet-50 text-violet-600" },
          { icon: EyeOff, label: "PII fields masked", value: "5", tint: "bg-emerald-50 text-emerald-600" },
          { icon: CircleHelp, label: "Questions for you", value: String(remaining), tint: "bg-amber-50 text-amber-600" },
        ].map((s) => (
          <Card key={s.label} className="flex items-center gap-4 p-5">
            <span className={`grid h-11 w-11 place-items-center rounded-xl ${s.tint}`}>
              <s.icon className="h-5 w-5" />
            </span>
            <div>
              <p className="text-2xl font-semibold">{s.value}</p>
              <p className="text-xs text-ink-500">{s.label}</p>
            </div>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader title="Inferred relationships" subtitle="Proven by checking real values, not just names" />
          <ul className="divide-y divide-slate-100">
            {relationships.map((r) => (
              <li key={r.from} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                <div className="flex flex-1 flex-wrap items-center gap-2 font-mono text-[12.5px]">
                  <span className="rounded-md bg-slate-100 px-2 py-1">{r.from}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-ink-500" />
                  <span className="rounded-md bg-slate-100 px-2 py-1">{r.to}</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-28">
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${r.overlap >= 95 ? "bg-emerald-500" : "bg-amber-400"}`}
                        style={{ width: `${r.overlap}%` }}
                      />
                    </div>
                    <p className="mt-1 text-[11px] text-ink-500">{r.overlap}% value match</p>
                  </div>
                  <Badge tone={r.status === "accepted" ? "green" : "amber"}>{r.status === "accepted" ? "Accepted" : "Review"}</Badge>
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader title="Collections" subtitle="Read through nexora_reader" />
          <ul className="divide-y divide-slate-100">
            {collections.map((c) => (
              <li key={c.name} className="flex items-center justify-between px-5 py-3.5">
                <div>
                  <p className="font-mono text-sm font-medium">{c.name}</p>
                  <p className="text-xs text-ink-500">
                    {c.docs.toLocaleString("en-IN")} docs · {c.fields} fields
                  </p>
                </div>
                {c.pii > 0 ? (
                  <Badge tone="green">
                    <EyeOff className="h-3 w-3" /> {c.pii} masked
                  </Badge>
                ) : (
                  <Badge>No PII</Badge>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Confirm what NEXORA wasn't sure about"
          subtitle="Your answers are saved to the Agent Blueprint"
          action={remaining === 0 ? <Badge tone="green">All confirmed</Badge> : <Badge tone="amber">{remaining} remaining</Badge>}
        />
        <div className="grid gap-4 p-5 md:grid-cols-3">
          {confirmations.map((c) => {
            const chosen = answers[c.id];
            return (
              <div
                key={c.id}
                className={`rounded-2xl border p-5 transition ${chosen ? "border-emerald-200 bg-emerald-50/40" : "border-amber-200 bg-amber-50/30"}`}
              >
                <p className="text-sm font-semibold">{c.question}</p>
                <p className="mt-1 text-xs text-ink-500">{c.context}</p>
                <p className="mt-3 flex items-center gap-1 text-[11px] font-medium text-brand-700">
                  <Sparkles className="h-3 w-3" /> AI suggests: {c.suggested}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {c.options.map((o) => (
                    <button
                      key={o}
                      onClick={() => setAnswers({ ...answers, [c.id]: o })}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        chosen === o
                          ? "border-emerald-500 bg-emerald-500 text-white"
                          : "border-slate-200 bg-white text-ink-700 hover:border-slate-300"
                      }`}
                    >
                      {o}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-4">
          <p className="text-sm text-ink-500">
            {remaining === 0 ? "Everything is confirmed. Ready to generate tools." : "Answer the questions above to continue."}
          </p>
          {remaining === 0 ? (
            <Link href="/app/tools" className={btn.primary}>
              Generate tools <ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <button className={btn.primary} disabled>
              Generate tools <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </Card>
    </div>
  );
}

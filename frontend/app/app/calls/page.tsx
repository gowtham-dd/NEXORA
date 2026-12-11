"use client";

import { useState } from "react";
import { Phone, ShieldCheck, ShieldX, Sparkles, Bot, User, Clock } from "lucide-react";
import { PageHeader, Card, Badge } from "@/components/app/ui";
import { calls } from "@/lib/data";

const outcomeTone = { resolved: "green", escalated: "amber", dropped: "gray" } as const;

export default function CallsPage() {
  const [selectedId, setSelectedId] = useState(calls[0].id);
  const selected = calls.find((c) => c.id === selectedId)!;

  return (
    <div className="space-y-6">
      <PageHeader title="Calls" description="Every conversation, with the tools used and how the caller was verified." />

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Resolved by agent", value: "86%", bar: 86, color: "bg-emerald-500" },
          { label: "Escalated to team", value: "9%", bar: 9, color: "bg-amber-400" },
          { label: "Dropped", value: "5%", bar: 5, color: "bg-slate-300" },
        ].map((s) => (
          <Card key={s.label} className="p-5">
            <div className="flex items-end justify-between">
              <p className="text-sm text-ink-500">{s.label}</p>
              <p className="text-2xl font-semibold">{s.value}</p>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full rounded-full ${s.color}`} style={{ width: `${s.bar}%` }} />
            </div>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs uppercase tracking-wider text-ink-500">
                <th className="px-5 py-3 font-medium">Caller</th>
                <th className="px-3 py-3 font-medium">Intent</th>
                <th className="hidden px-3 py-3 font-medium sm:table-cell">Verified</th>
                <th className="px-5 py-3 text-right font-medium">Outcome</th>
              </tr>
            </thead>
            <tbody>
              {calls.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`cursor-pointer border-b border-slate-100 transition last:border-0 ${
                    c.id === selectedId ? "bg-brand-50/50" : "hover:bg-slate-50"
                  }`}
                >
                  <td className="px-5 py-3.5">
                    <p className="font-mono text-[12.5px] font-medium">{c.caller}</p>
                    <p className="text-xs text-ink-500">
                      {c.time} · {c.duration}
                    </p>
                  </td>
                  <td className="px-3 py-3.5 text-ink-700">{c.intent}</td>
                  <td className="hidden px-3 py-3.5 sm:table-cell">
                    {c.verified ? <ShieldCheck className="h-4 w-4 text-emerald-600" /> : <ShieldX className="h-4 w-4 text-ink-300" />}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <Badge tone={outcomeTone[c.outcome]}>{c.outcome}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card className="fade-up overflow-hidden" key={selected.id}>
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-slate-100">
                <Phone className="h-4 w-4 text-ink-500" />
              </span>
              <div>
                <p className="font-mono text-sm font-semibold">{selected.caller}</p>
                <p className="flex items-center gap-1 text-xs text-ink-500">
                  <Clock className="h-3 w-3" /> Today {selected.time} · {selected.duration} · {selected.id}
                </p>
              </div>
            </div>
            <Badge tone={outcomeTone[selected.outcome]}>{selected.outcome}</Badge>
          </div>
          <div className="space-y-3 p-5">
            {selected.transcript.map((m, i) => (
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
                      className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm ${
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
                      m.text.startsWith("Caller verified") ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {m.text}
                  </p>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

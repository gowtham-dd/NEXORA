"use client";

import { useState } from "react";
import { Check, X, Power, KeyRound, Lock, Timer, Rows3, EyeOff, AlertTriangle } from "lucide-react";
import { PageHeader, Card, CardHeader, Badge, btn } from "@/components/app/ui";
import { audit, tenant } from "@/lib/data";

const checks = [
  { icon: KeyRound, label: "Read-only database user", value: "nexora_reader · find only" },
  { icon: Lock, label: "Write access", value: "Blocked by MongoDB" },
  { icon: Timer, label: "Query timeout", value: "3 seconds" },
  { icon: Rows3, label: "Row limit per tool", value: "1 to 5 rows" },
  { icon: EyeOff, label: "PII sent to AI", value: "Masked" },
];

export default function SecurityPage() {
  const [paused, setPaused] = useState(false);
  return (
    <div className="space-y-6">
      <PageHeader title="Security & audit" description="Exactly what NEXORA can access, and every query it has run." />

      <Card className={`flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between ${paused ? "border-amber-300 bg-amber-50/60" : ""}`}>
        <div className="flex items-center gap-4">
          <span className={`grid h-12 w-12 place-items-center rounded-2xl ${paused ? "bg-amber-100 text-amber-700" : "bg-emerald-50 text-emerald-600"}`}>
            {paused ? <AlertTriangle className="h-6 w-6" /> : <Power className="h-6 w-6" />}
          </span>
          <div>
            <p className="font-semibold">{paused ? "Agent paused" : "Agent is answering calls"}</p>
            <p className="text-sm text-ink-500">
              {paused ? "Calls are transferred to your support desk. No queries run." : `Live on ${tenant.number}. Pause instantly if anything looks wrong.`}
            </p>
          </div>
        </div>
        <button onClick={() => setPaused(!paused)} className={paused ? btn.primary : `${btn.secondary} !text-rose-600`}>
          <Power className="h-4 w-4" /> {paused ? "Resume agent" : "Pause agent"}
        </button>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardHeader title="Access guarantees" subtitle="Checked at connect time and every 5 minutes" />
          <ul className="divide-y divide-slate-100">
            {checks.map((c) => (
              <li key={c.label} className="flex items-center gap-3 px-5 py-3.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-50 text-ink-700">
                  <c.icon className="h-4 w-4" />
                </span>
                <div className="flex-1">
                  <p className="text-sm font-medium">{c.label}</p>
                  <p className="text-xs text-ink-500">{c.value}</p>
                </div>
                <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-500 text-white">
                  <Check className="h-3.5 w-3.5" />
                </span>
              </li>
            ))}
          </ul>
          <div className="m-5 rounded-xl bg-slate-50 p-4">
            <p className="text-xs font-semibold text-ink-700">Revoke access permanently</p>
            <pre className="mt-2 font-mono text-[12px] text-ink-700">db.dropUser(&quot;nexora_reader&quot;)</pre>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Query audit log" subtitle="Every query NEXORA ran on your database" action={<Badge tone="blue">Today</Badge>} />
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs uppercase tracking-wider text-ink-500">
                <th className="px-5 py-3 font-medium">Time</th>
                <th className="px-3 py-3 font-medium">Tool</th>
                <th className="hidden px-3 py-3 font-medium sm:table-cell">Call</th>
                <th className="px-3 py-3 text-right font-medium">Rows</th>
                <th className="px-3 py-3 text-right font-medium">Latency</th>
                <th className="px-5 py-3 text-right font-medium">Result</th>
              </tr>
            </thead>
            <tbody>
              {audit.map((a) => (
                <tr key={a.time} className="border-b border-slate-100 last:border-0">
                  <td className="px-5 py-3 font-mono text-[12px] text-ink-500">{a.time}</td>
                  <td className="px-3 py-3 font-mono text-[12.5px] font-medium">{a.tool}</td>
                  <td className="hidden px-3 py-3 font-mono text-[12px] text-ink-500 sm:table-cell">{a.call}</td>
                  <td className="px-3 py-3 text-right">{a.rows}</td>
                  <td className="px-3 py-3 text-right font-mono text-[12px]">{a.ms} ms</td>
                  <td className="px-5 py-3 text-right">
                    {a.ok ? (
                      <Badge tone="green">
                        <Check className="h-3 w-3" /> ok
                      </Badge>
                    ) : (
                      <Badge tone="red">
                        <X className="h-3 w-3" /> blocked
                      </Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-slate-100 px-5 py-3 text-xs text-ink-500">
            Blocked at 09:21: tool paused after schema drift on shipments.awb_no.
          </p>
        </Card>
      </div>
    </div>
  );
}

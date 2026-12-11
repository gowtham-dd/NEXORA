"use client";

import { Check, Database, Loader2, Phone, PhoneIncoming, ShieldCheck, Lock } from "lucide-react";
import { LogoMark } from "@/components/Logo";
import { progress, typed, useElapsed } from "./useElapsed";

const CYCLE = 15;
const PHASES = [
  { name: "Connect", from: 0, to: 2.5 },
  { name: "Discover", from: 2.5, to: 6.5 },
  { name: "Verify", from: 6.5, to: 9.5 },
  { name: "Answer", from: 9.5, to: CYCLE },
];

const TABLES = [
  { name: "customers", rows: "4,812", note: "phone, email masked", at: 3.0 },
  { name: "orders", rows: "18,240", note: "cust_ref → customers · 98%", at: 3.8 },
  { name: "shipments", rows: "17,906", note: "order_ref → orders · 97%", at: 4.6 },
  { name: "payments", rows: "18,011", note: "order → orders · 99%", at: 5.4 },
];

const LOG = [
  { text: "Read-only access confirmed", at: 1.2 },
  { text: "4 tables profiled, PII masked", at: 3.4 },
  { text: "3 links proven by real values", at: 5.6 },
  { text: "6 tools generated", at: 7.0 },
  { text: "24 of 24 tests passed", at: 8.6 },
  { text: "Live on +91 80 4718 2290", at: 9.6 },
];

const CALL = [
  { who: "caller", text: "Hi, where is my order ORD1025?", at: 10.6 },
  { who: "tool", text: "track_order(ORD1025) · verified caller · 38 ms", at: 12.0 },
  { who: "agent", text: "It shipped yesterday with BlueDart and arrives tomorrow.", at: 12.6 },
] as const;

function Connector({ active }: { active: boolean }) {
  return (
    <div className="relative hidden h-px w-full bg-ink-300 lg:block" aria-hidden="true">
      {active && (
        <>
          <span className="travel-dot" />
          <span className="travel-dot [animation-delay:0.55s]" />
        </>
      )}
    </div>
  );
}

export function LivePipeline() {
  const [ref, t] = useElapsed<HTMLDivElement>(CYCLE);
  const phase = PHASES.findIndex((p) => t >= p.from && t < p.to);
  const scanning = t >= 2.5 && t < 6.2;
  const scanRow = Math.min(3, Math.floor((t - 2.7) / 0.8));
  const ringing = t >= 9.5 && t < 10.5;

  return (
    <div ref={ref} className="rounded-[28px] border border-slate-200 bg-white p-4 shadow-lift sm:p-6">
      {/* phase rail */}
      <div className="grid grid-cols-4 gap-2">
        {PHASES.map((p, i) => {
          const pct = progress(t, p.from, p.to) * 100;
          return (
            <div key={p.name}>
              <div className="h-1 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-ink-900" style={{ width: `${i < phase ? 100 : i === phase ? pct : 0}%` }} />
              </div>
              <p className={`mt-2 text-[11px] font-medium tracking-wide sm:text-xs ${i === phase ? "text-ink-900" : "text-ink-500"}`}>
                <span className="font-mono">{String(i + 1).padStart(2, "0")}</span> {p.name}
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt-6 grid items-center gap-4 lg:grid-cols-[1fr_48px_0.9fr_48px_1fr] lg:gap-2">
        {/* database */}
        <div className="rounded-2xl border border-slate-200 bg-paper p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-ink-700" />
              <p className="text-sm font-semibold">Your database</p>
            </div>
            <span
              className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium transition-all duration-500 ${
                t > 1.2 ? "bg-emerald-50 text-emerald-700 opacity-100" : "opacity-0"
              }`}
            >
              <Lock className="h-3 w-3" /> read-only
            </span>
          </div>
          <ul className="space-y-1.5">
            {TABLES.map((tb, i) => {
              const lit = scanning && scanRow === i;
              const known = t >= tb.at;
              return (
                <li
                  key={tb.name}
                  className={`rounded-lg border px-2.5 py-1.5 transition-colors duration-300 ${
                    lit ? "border-brand-200 bg-brand-50" : "border-transparent bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[11.5px]">
                    <span className="text-ink-900">{tb.name}</span>
                    <span className="text-ink-500">{tb.rows}</span>
                  </div>
                  <p className={`mt-0.5 h-4 text-[10.5px] text-brand-700 transition-opacity duration-500 ${known ? "opacity-100" : "opacity-0"}`}>
                    {tb.note}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>

        <Connector active={phase === 0 || phase === 1} />

        {/* engine */}
        <div className="rounded-2xl border-[1.5px] border-ink-900 bg-white p-4 text-ink-900">
          <div className="flex items-center gap-2.5">
            <LogoMark className="h-7 w-7" />
            <div>
              <p className="text-sm font-semibold">NEXORA engine</p>
              <p className="font-mono text-[10.5px] text-brand-600">{["connecting", "discovering", "verifying", "serving calls"][phase] ?? "…"}</p>
            </div>
          </div>
          <ul className="mt-4 space-y-2">
            {LOG.map((l, i) => {
              const done = t >= l.at + 0.6;
              const running = t >= l.at && !done;
              if (t < l.at) {
                return <li key={i} className="h-[18px] rounded bg-slate-100" />;
              }
              return (
                <li key={i} className="fade-up flex items-center gap-2 text-[12px]">
                  {running ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-brand-500" />
                  ) : (
                    <Check className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                  )}
                  <span className={done ? "text-ink-900" : "text-ink-500"}>{l.text}</span>
                </li>
              );
            })}
          </ul>
        </div>

        <Connector active={phase === 3} />

        {/* call */}
        <div className="rounded-2xl border border-slate-200 bg-paper p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              {ringing ? <PhoneIncoming className="ring h-4 w-4 text-sky-600" /> : <Phone className="h-4 w-4 text-ink-700" />}
              <p className="text-sm font-semibold">{phase === 3 ? (ringing ? "Incoming call…" : "On call · 00:" + String(Math.floor(t - 10.5)).padStart(2, "0")) : "Customer line"}</p>
            </div>
            <div className="flex h-4 items-center gap-[3px]">
              {[0, 1, 2, 3, 4].map((i) => (
                <span
                  key={i}
                  className={`w-[3px] rounded-full ${phase === 3 && !ringing ? "wave-bar h-full bg-sky-500" : "h-1 bg-ink-300"}`}
                  style={{ animationDelay: `${i * 0.12}s` }}
                />
              ))}
            </div>
          </div>
          <div className="min-h-[148px] space-y-2 text-[12px]">
            {phase < 3 && (
              <div className="grid h-[148px] place-items-center rounded-xl border border-dashed border-slate-300 text-center text-ink-500">
                <p>
                  Waiting for the agent
                  <br />
                  to go live
                </p>
              </div>
            )}
            {CALL.map((m, i) =>
              t >= m.at ? (
                m.who === "tool" ? (
                  <p key={i} className="fade-up flex w-fit items-center gap-1.5 rounded-md border border-brand-200 bg-brand-50 px-2 py-1 font-mono text-[10.5px] text-brand-700">
                    <ShieldCheck className="h-3 w-3" /> {m.text}
                  </p>
                ) : (
                  <p
                    key={i}
                    className={`fade-up w-fit max-w-[92%] rounded-2xl px-3 py-1.5 ${
                      m.who === "caller" ? "rounded-tl-sm bg-white text-ink-700 ring-1 ring-slate-200" : "ml-auto rounded-tr-sm bg-ink-900 text-paper"
                    }`}
                  >
                    {typed(m.text, t, m.at, 45)}
                  </p>
                )
              ) : null,
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

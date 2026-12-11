"use client";

import { Check, Database, Lock, Phone, ShieldCheck, Sparkles, Terminal } from "lucide-react";
import { LogoMark } from "@/components/Logo";
import { progress, typed, useElapsed } from "./useElapsed";

const CYCLE = 15;
const PHASES = [
  { name: "Connect", sub: "Read-only credentials", from: 0, to: 2.5 },
  { name: "Discover", sub: "Schema & PII mask", from: 2.5, to: 6.5 },
  { name: "Verify", sub: "ToolSpecs & 24 tests", from: 6.5, to: 9.5 },
  { name: "Answer", sub: "Live voice call", from: 9.5, to: CYCLE },
];

const TABLES = [
  { name: "customers", rows: "4,812", note: "phone, email masked", link: null, at: 3.0 },
  { name: "orders", rows: "18,240", note: "cust_ref -> customers", link: "98%", at: 3.8 },
  { name: "shipments", rows: "17,906", note: "order_ref -> orders", link: "97%", at: 4.6 },
  { name: "payments", rows: "18,011", note: "order -> orders", link: "99%", at: 5.4 },
];

const GATES = [
  { label: "Read-only access confirmed", tag: "ROLE", at: 1.2 },
  { label: "4 tables profiled, PII masked", tag: "MASK", at: 3.4 },
  { label: "3 links proven by real values", tag: "98%", at: 5.6 },
  { label: "6 declarative tools generated", tag: "SPEC", at: 7.0 },
  { label: "24 of 24 automated tests passed", tag: "PASS", at: 8.6 },
  { label: "Live on +91 80 4718 2290", tag: "LIVE", at: 9.6 },
];

const CALL = [
  { who: "caller", text: "Hi, where is my order ORD1025?", at: 10.6 },
  { who: "tool", text: "track_order(ORD1025) · verified · 38 ms", at: 12.0 },
  { who: "agent", text: "It shipped yesterday with BlueDart and arrives tomorrow.", at: 12.6 },
] as const;

function VerifyRing({ doneCount, total }: { doneCount: number; total: number }) {
  const r = 20;
  const c = 2 * Math.PI * r;
  const pct = Math.min(1, doneCount / total);
  const dash = pct * c;
  return (
    <svg viewBox="0 0 52 52" className="h-12 w-12 shrink-0" aria-hidden="true">
      <circle cx="26" cy="26" r={r} fill="none" stroke="#e7e5e4" strokeWidth="4.5" />
      <circle
        cx="26"
        cy="26"
        r={r}
        fill="none"
        stroke={pct >= 1 ? "#2a8c7e" : "#c4410c"}
        strokeWidth="4.5"
        strokeDasharray={`${dash} ${c - dash}`}
        strokeLinecap="round"
        transform="rotate(-90 26 26)"
      />
      <text x="26" y="29" textAnchor="middle" className="fill-ink-900 font-mono text-[10px] font-semibold">
        {Math.round(pct * 100)}%
      </text>
    </svg>
  );
}

function FlowBridge({ active, accent = "#c4410c" }: { active: boolean; accent?: string }) {
  return (
    <svg viewBox="0 0 64 48" className="hidden h-12 w-full lg:block" aria-hidden="true">
      <path
        d="M 4 24 C 22 24, 42 24, 60 24"
        fill="none"
        stroke={active ? accent : "#d6d3d1"}
        strokeWidth={active ? 2.2 : 1.3}
        className={active ? "flow-line" : ""}
      />
      <circle cx="4" cy="24" r="3" fill={active ? accent : "#a8a29e"} />
      <circle cx="60" cy="24" r="3" fill={active ? accent : "#a8a29e"} />
    </svg>
  );
}

export function LivePipeline() {
  const [ref, t] = useElapsed<HTMLDivElement>(CYCLE);
  const phase = Math.max(0, PHASES.findIndex((p) => t >= p.from && t < p.to));
  const scanning = t >= 2.5 && t < 6.2;
  const scanRow = Math.min(3, Math.floor((t - 2.7) / 0.8));
  const doneGates = GATES.filter((g) => t >= g.at).length;
  const onCall = t >= 9.6;

  return (
    <div ref={ref} className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-lift sm:p-7">
      {/* TOP STEPPER INFOGRAPHIC */}
      <div className="grid grid-cols-2 gap-4 border-b border-slate-100 pb-5 sm:grid-cols-4">
        {PHASES.map((p, i) => {
          const pct = progress(t, p.from, p.to) * 100;
          const isCurrent = i === phase;
          const isDone = i < phase;
          return (
            <div key={p.name} className="space-y-2">
              <div className="flex items-center justify-between">
                <span
                  className={`inline-flex items-center gap-1.5 font-mono text-xs font-semibold ${
                    isCurrent ? "text-brand-600" : isDone ? "text-emerald-700" : "text-ink-400"
                  }`}
                >
                  <span
                    className={`grid h-5 w-5 place-items-center rounded-full text-[10px] ${
                      isCurrent
                        ? "bg-brand-600 text-white"
                        : isDone
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-100 text-ink-500"
                    }`}
                  >
                    {isDone ? <Check className="h-3 w-3" /> : `0${i + 1}`}
                  </span>
                  {p.name}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full transition-all ${isDone ? "bg-emerald-600" : "bg-brand-600"}`}
                  style={{ width: `${isDone ? 100 : isCurrent ? pct : 0}%` }}
                />
              </div>
              <p className="text-[11px] text-ink-500">{p.sub}</p>
            </div>
          );
        })}
      </div>

      {/* 3-COLUMN ARCHITECTURAL INFOGRAPHIC */}
      <div className="mt-6 grid items-center gap-4 lg:grid-cols-[1.05fr_56px_0.95fr_56px_1.05fr] lg:gap-2">
        {/* LEFT: DATABASE + INFERRED VALUE-OVERLAP GRAPH */}
        <div className="rounded-2xl border border-slate-200 bg-paper p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-sky-50 text-sky-700">
                <Database className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-ink-900">Your database</p>
                <p className="text-[10.5px] text-ink-500">Value-overlap graph</p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition-opacity duration-500 ${
                t > 1.2 ? "bg-emerald-50 text-emerald-700 opacity-100" : "opacity-0"
              }`}
            >
              <Lock className="h-3 w-3" /> read-only
            </span>
          </div>

          <div className="relative space-y-2 pl-3">
            {/* Vertical relation spine */}
            <span className="absolute bottom-4 left-1 top-4 w-px bg-slate-300" aria-hidden="true" />
            {TABLES.map((tb, i) => {
              const lit = scanning && scanRow === i;
              const known = t >= tb.at;
              return (
                <div
                  key={tb.name}
                  className={`relative rounded-xl border px-3 py-2 transition-all duration-300 ${
                    lit ? "border-brand-300 bg-brand-50/70" : "border-slate-200/70 bg-white"
                  }`}
                >
                  <span
                    className={`absolute -left-[11px] top-4 h-2 w-2 rounded-full border border-white ${
                      known ? "bg-brand-600" : "bg-slate-300"
                    }`}
                  />
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className="font-semibold text-ink-900">{tb.name}</span>
                    <span className="text-ink-500">{tb.rows}</span>
                  </div>
                  <div className={`mt-1 flex items-center justify-between text-[10.5px] transition-opacity duration-500 ${known ? "opacity-100" : "opacity-0"}`}>
                    <span className="text-ink-600">{tb.note}</span>
                    {tb.link ? (
                      <span className="rounded bg-sky-50 px-1.5 py-0.5 font-mono font-semibold text-sky-700">
                        {tb.link}
                      </span>
                    ) : (
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono font-semibold text-emerald-700">
                        PII
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <FlowBridge active={phase === 0 || phase === 1} accent="#c4410c" />

        {/* CENTER: NEXORA COMPILER CORE + PROGRESS RING */}
        <div className="rounded-2xl border-[1.5px] border-ink-900 bg-white p-4 text-ink-900">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <LogoMark className="h-8 w-8" />
              <div>
                <p className="text-sm font-semibold">NEXORA engine</p>
                <p className="font-mono text-[10.5px] text-brand-600">
                  {["connecting", "discovering", "verifying", "serving calls"][phase] ?? "ready"}
                </p>
              </div>
            </div>
            <VerifyRing doneCount={doneGates} total={GATES.length} />
          </div>

          <ul className="mt-3 space-y-2">
            {GATES.map((item) => {
              const done = t >= item.at;
              return (
                <li
                  key={item.label}
                  className={`flex items-center justify-between gap-2 text-xs transition-opacity duration-300 ${
                    done ? "opacity-100" : "opacity-35"
                  }`}
                >
                  <span className="flex items-center gap-2 text-ink-800">
                    <span
                      className={`grid h-4 w-4 shrink-0 place-items-center rounded-full ${
                        done ? "bg-emerald-600 text-white" : "bg-slate-200 text-ink-500"
                      }`}
                    >
                      {done ? <Check className="h-2.5 w-2.5" /> : <Sparkles className="h-2.5 w-2.5" />}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-ink-600">
                    {item.tag}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <FlowBridge active={phase >= 2} accent="#2a8c7e" />

        {/* RIGHT: LIVE VOICE CALL + GROUNDED TOOL DISPATCH */}
        <div className="rounded-2xl border border-slate-200 bg-paper p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className={`grid h-9 w-9 place-items-center rounded-xl ${onCall ? "bg-sky-500 text-white" : "bg-white text-ink-700 ring-1 ring-slate-200"}`}>
                <Phone className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-ink-900">
                  {onCall ? `On call · 00:0${Math.max(0, Math.floor(t - 10))}` : "Voice line ready"}
                </p>
                <p className="font-mono text-[11px] text-ink-500">+91 80 4718 2290</p>
              </div>
            </div>
            <span className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${onCall ? "bg-sky-50 text-sky-700" : "bg-slate-100 text-ink-500"}`}>
              {onCall ? "LIVE" : "IDLE"}
            </span>
          </div>

          {/* Audio Waveform Strip */}
          <div className="my-3 flex h-7 items-center gap-1 rounded-xl bg-white px-3 ring-1 ring-slate-200/70">
            {Array.from({ length: 24 }).map((_, i) => (
              <span
                key={i}
                className={`w-[3px] flex-1 rounded-full ${onCall ? "wave-bar h-full bg-sky-500" : "h-1 bg-ink-300"}`}
                style={onCall ? { animationDelay: `${(i % 7) * 0.1}s` } : undefined}
              />
            ))}
          </div>

          {/* Call Transcript & Tool Pill */}
          <div className="space-y-2">
            {CALL.map((m) => {
              const show = t >= m.at;
              if (!show) return null;
              if (m.who === "tool") {
                return (
                  <div key={m.text} className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 font-mono text-[10.5px] font-medium text-emerald-800">
                    <Terminal className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{m.text}</span>
                  </div>
                );
              }
              return (
                <div
                  key={m.text}
                  className={`rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                    m.who === "caller"
                      ? "rounded-tl-sm bg-white text-ink-800 ring-1 ring-slate-200"
                      : "ml-4 rounded-tr-sm bg-ink-900 text-paper"
                  }`}
                >
                  {typed(m.text, t, m.at, 44)}
                </div>
              );
            })}
            {!onCall && (
              <p className="flex items-center gap-1.5 pt-2 text-[11px] text-ink-500">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                Waiting for all 24 tool tests to pass before answering calls…
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

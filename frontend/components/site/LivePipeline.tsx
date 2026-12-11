"use client";

import { Check, Database, Lock, Phone, Terminal } from "lucide-react";
import { progress, typed, useElapsed } from "./useElapsed";

const CYCLE = 16;
const PHASES = [
  { name: "Connect", sub: "Read-only credentials", from: 0, to: 2.5 },
  { name: "Discover", sub: "Schema, links, PII mask", from: 2.5, to: 6.5 },
  { name: "Verify", sub: "Tools tested on your data", from: 6.5, to: 9.5 },
  { name: "Answer", sub: "Live phone call", from: 9.5, to: CYCLE },
];

const TABLES = [
  { name: "customers", rows: "4,812", note: "phone, email masked", chip: "PII", at: 3.0 },
  { name: "orders", rows: "18,240", note: "cust_ref → customers", chip: "98%", at: 3.8 },
  { name: "shipments", rows: "17,906", note: "order_ref → orders", chip: "97%", at: 4.6 },
  { name: "payments", rows: "18,011", note: "order → orders", chip: "99%", at: 5.4 },
];

const CALL = [
  { who: "caller", text: "Hi, where is my order ORD1025?", at: 10.4 },
  { who: "tool", text: "track_order(ORD1025) · 1 row · 38 ms", at: 11.9 },
  { who: "agent", text: "It shipped yesterday with BlueDart and arrives tomorrow.", at: 12.5 },
] as const;

const STATS = [
  { value: "~10 min", label: "from database to live number" },
  { value: "0", label: "write permissions, ever" },
  { value: "24", label: "automatic tests before go-live" },
  { value: "< 1.2 s", label: "spoken answer latency" },
];

/* ---------- geometry for the engine dial ---------- */
const CX = 230;
const CY = 200;
const R = 98;
const polar = (r: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  // rounded so server and browser trig agree (no hydration mismatch)
  return { x: Math.round((CX + r * Math.sin(a)) * 100) / 100, y: Math.round((CY - r * Math.cos(a)) * 100) / 100 };
};
const arc = (r: number, a0: number, a1: number) => {
  const p0 = polar(r, a0);
  const p1 = polar(r, a1);
  return `M ${p0.x} ${p0.y} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p1.x} ${p1.y}`;
};
const IN_Y = [62, 150, 250, 338];
const inPath = (y: number) => `M 0 ${y} C 70 ${y}, 60 ${CY}, ${CX - 128} ${CY}`;
const OUT_PATH = `M ${CX + 128} ${CY} C 400 ${CY}, 410 ${CY}, 460 ${CY}`;

function EngineDial({ t, phase }: { t: number; phase: number }) {
  const discovering = phase === 1;
  const answering = phase === 3;
  const ticks = 72;
  const lit = Math.round((t / CYCLE) * ticks);

  const tablesKnown = TABLES.filter((x) => t >= x.at).length;
  const tests = Math.round(progress(t, 6.7, 9.2) * 24);
  const center = [
    { k: "CONNECT", big: t < 1.2 ? "…" : "184 ms", sub: "read-only handshake" },
    { k: "DISCOVER", big: `${tablesKnown}/4`, sub: "tables mapped, PII masked" },
    { k: "VERIFY", big: `${tests}/24`, sub: "tool tests passed" },
    { k: "ANSWER", big: t < 12.5 ? "live" : "0.9 s", sub: t < 12.5 ? "call in progress" : "grounded answer" },
  ][phase];

  return (
    <svg viewBox="0 0 460 400" className="h-full w-full" role="img" aria-label="NEXORA engine: data flows in from your tables, is verified in four stages, and flows out to a phone call">
      {/* incoming flows from the tables */}
      {IN_Y.map((y, i) => (
        <g key={y}>
          <path d={inPath(y)} fill="none" stroke={discovering || phase > 1 ? "#fbaf85" : "#d6d3d1"} strokeWidth="1.5" />
          {discovering && t >= TABLES[i].at - 0.6 && (
            <circle r="4" fill="#ea5a1f">
              <animateMotion dur="1.3s" repeatCount="indefinite" begin={`${i * 0.25}s`} path={inPath(y)} />
            </circle>
          )}
        </g>
      ))}

      {/* outgoing flow to the phone */}
      <path d={OUT_PATH} fill="none" stroke={answering ? "#2a8c7e" : "#d6d3d1"} strokeWidth={answering ? 2 : 1.5} />
      {answering &&
        [0, 0.4, 0.8].map((b) => (
          <circle key={b} r="4" fill="#2a8c7e">
            <animateMotion dur="1.2s" repeatCount="indefinite" begin={`${b}s`} path={OUT_PATH} />
          </circle>
        ))}

      {/* orbit + dial ticks (cycle progress) */}
      <circle cx={CX} cy={CY} r="140" fill="none" stroke="#d6d3d1" strokeWidth="1" strokeDasharray="2 7" className="spin-slow" />
      {Array.from({ length: ticks }, (_, i) => {
        const a = (i / ticks) * 360;
        const p0 = polar(116, a);
        const p1 = polar(i % 6 === 0 ? 127 : 122, a);
        return <line key={i} x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke={i < lit ? "#1c1917" : "#d6d3d1"} strokeWidth={i % 6 === 0 ? 1.6 : 1} strokeLinecap="round" />;
      })}

      {/* four stage arcs */}
      {PHASES.map((p, i) => {
        const a0 = i * 90 + 4;
        const a1 = (i + 1) * 90 - 4;
        const f = i < phase ? 1 : i === phase ? progress(t, p.from, p.to) : 0;
        const mid = polar(R, (a0 + a1) / 2);
        return (
          <g key={p.name}>
            <path d={arc(R, a0, a1)} fill="none" stroke="#ece8e1" strokeWidth="12" strokeLinecap="round" />
            {f > 0.01 && (
              <path d={arc(R, a0, a0 + (a1 - a0) * f)} fill="none" stroke={i < phase ? "#1c1917" : i === 3 ? "#2a8c7e" : "#c4410c"} strokeWidth="12" strokeLinecap="round" />
            )}
            <circle cx={mid.x} cy={mid.y} r="11" fill="#fff" stroke={i <= phase ? "#1c1917" : "#d6d3d1"} strokeWidth="1.25" />
            <text x={mid.x} y={mid.y + 3.5} textAnchor="middle" fontSize="9.5" fontWeight="600" fill={i <= phase ? "#1c1917" : "#a8a29e"} fontFamily="var(--font-geist-mono)">
              0{i + 1}
            </text>
          </g>
        );
      })}

      {/* core */}
      <circle cx={CX} cy={CY} r="74" fill="#faf9f6" stroke="#e7e5e4" />
      <text x={CX} y={CY - 26} textAnchor="middle" fontSize="10.5" letterSpacing="2" fill="#c4410c" fontFamily="var(--font-geist-mono)">
        {center.k}
      </text>
      <text x={CX} y={CY + 14} textAnchor="middle" fontSize="38" fill="#1c1917" fontFamily="var(--font-instrument-serif)">
        {center.big}
      </text>
      <text x={CX} y={CY + 34} textAnchor="middle" fontSize="10.5" fill="#78716c">
        {center.sub}
      </text>
    </svg>
  );
}

export function LivePipeline() {
  const [ref, t] = useElapsed<HTMLDivElement>(CYCLE);
  const phase = Math.max(0, PHASES.findIndex((p) => t >= p.from && t < p.to));
  const scanRow = Math.floor((t - 2.7) / 0.8);
  const onCall = t >= 9.6;

  return (
    <div ref={ref} className="overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-lift">
      {/* stepper */}
      <div className="grid grid-cols-2 border-b border-slate-100 sm:grid-cols-4">
        {PHASES.map((p, i) => {
          const cur = i === phase;
          const done = i < phase;
          return (
            <div key={p.name} className={`relative px-5 py-4 ${i > 0 ? "sm:border-l sm:border-slate-100" : ""}`}>
              <div className="flex items-center gap-2">
                <span
                  className={`grid h-5 w-5 place-items-center rounded-full font-mono text-[10px] font-semibold ${
                    cur ? (i === 3 ? "bg-sky-500 text-white" : "bg-brand-600 text-white") : done ? "bg-ink-900 text-paper" : "bg-slate-100 text-ink-500"
                  }`}
                >
                  {done ? <Check className="h-3 w-3" /> : i + 1}
                </span>
                <span className={`text-sm font-semibold ${cur || done ? "text-ink-900" : "text-ink-500"}`}>{p.name}</span>
              </div>
              <p className="mt-1 pl-7 text-[11.5px] text-ink-500">{p.sub}</p>
              <span
                className={`absolute bottom-0 left-0 h-[3px] ${i === 3 ? "bg-sky-500" : "bg-brand-600"}`}
                style={{ width: `${done ? 0 : cur ? progress(t, p.from, p.to) * 100 : 0}%` }}
              />
            </div>
          );
        })}
      </div>

      <div className="grid items-center gap-6 p-5 sm:p-7 lg:grid-cols-[1fr_1.2fr_1fr] lg:gap-0">
        {/* LEFT: database */}
        <div className="rounded-2xl border border-slate-200 bg-paper p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-white text-ink-900 ring-1 ring-slate-200">
                <Database className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold">Your database</p>
                <p className="font-mono text-[10.5px] text-ink-500">postgres · shopkart</p>
              </div>
            </div>
            <span className={`inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 transition-opacity duration-500 ${t > 1.2 ? "opacity-100" : "opacity-0"}`}>
              <Lock className="h-3 w-3" /> read-only
            </span>
          </div>
          <div className="space-y-2">
            {TABLES.map((tb, i) => {
              const lit = phase === 1 && scanRow === i;
              const known = t >= tb.at;
              return (
                <div key={tb.name} className={`rounded-xl border px-3 py-2.5 transition-colors duration-300 ${lit ? "border-brand-300 bg-brand-50" : "border-slate-200 bg-white"}`}>
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className="font-semibold">{tb.name}</span>
                    <span className="text-ink-500">{tb.rows} rows</span>
                  </div>
                  <div className={`mt-1 flex items-center justify-between text-[10.5px] transition-opacity duration-500 ${known ? "opacity-100" : "opacity-0"}`}>
                    <span className="text-ink-500">{tb.note}</span>
                    <span className={`rounded px-1.5 py-0.5 font-mono font-semibold ${tb.chip === "PII" ? "bg-emerald-50 text-emerald-700" : "bg-brand-50 text-brand-700"}`}>{tb.chip}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* CENTRE: engine dial */}
        <div className="mx-auto aspect-[460/400] w-full max-w-[460px]">
          <EngineDial t={t} phase={phase} />
        </div>

        {/* RIGHT: phone */}
        <div className="mx-auto w-full max-w-[300px] rounded-[30px] border-2 border-ink-900 bg-paper p-2.5 lg:ml-0">
          <div className="mx-auto mb-2 h-1.5 w-14 rounded-full bg-ink-300" />
          <div className="min-h-[300px] rounded-[22px] bg-white p-4 ring-1 ring-slate-200">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className={`relative grid h-9 w-9 place-items-center rounded-full ${onCall ? "bg-sky-500 text-white" : "bg-slate-100 text-ink-500"}`}>
                  {onCall && <span className="pulse-ring absolute inset-0 rounded-full bg-sky-200" />}
                  <Phone className="relative h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold">ShopKart agent</p>
                  <p className="font-mono text-[10.5px] text-ink-500">{onCall ? `00:0${Math.min(9, Math.max(0, Math.floor(t - 9.6)))}` : "+91 80 4718 2290"}</p>
                </div>
              </div>
              <span className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${onCall ? "bg-sky-50 text-sky-700" : "bg-slate-100 text-ink-500"}`}>
                {onCall ? "LIVE" : "WAITING"}
              </span>
            </div>

            <div className="my-3 flex h-8 items-center gap-[3px] rounded-xl bg-paper px-3">
              {Array.from({ length: 26 }).map((_, i) => (
                <span
                  key={i}
                  className={`flex-1 rounded-full ${onCall ? "wave-bar h-full bg-sky-500" : "h-1 bg-ink-300"}`}
                  style={onCall ? { animationDelay: `${(i % 7) * 0.1}s` } : undefined}
                />
              ))}
            </div>

            <div className="space-y-2">
              {!onCall && (
                <div className="space-y-2 pt-1">
                  <p className="text-[11.5px] leading-relaxed text-ink-500">The number goes live only after every tool passes its tests.</p>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-brand-600" style={{ width: `${progress(t, 0, 9.6) * 100}%` }} />
                  </div>
                </div>
              )}
              {CALL.map((m) => {
                if (t < m.at) return null;
                if (m.who === "tool")
                  return (
                    <div key={m.text} className="fade-up flex items-center gap-1.5 rounded-lg border border-dashed border-brand-200 bg-brand-50 px-2.5 py-1.5 font-mono text-[10.5px] text-brand-700">
                      <Terminal className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{m.text}</span>
                    </div>
                  );
                return (
                  <p
                    key={m.text}
                    className={`w-fit max-w-[90%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                      m.who === "caller" ? "rounded-tl-sm bg-slate-100 text-ink-900" : "ml-auto rounded-tr-sm bg-sky-500 text-white"
                    }`}
                  >
                    {typed(m.text, t, m.at, 44)}
                  </p>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* outcome stats */}
      <div className="grid grid-cols-2 border-t border-slate-100 bg-paper lg:grid-cols-4">
        {STATS.map((s, i) => (
          <div key={s.label} className={`px-6 py-5 ${i % 2 ? "border-l border-slate-100" : ""} ${i > 1 ? "border-t border-slate-100 lg:border-t-0" : ""} ${i === 2 ? "lg:border-l" : ""}`}>
            <p className="font-display text-4xl text-ink-900">{s.value}</p>
            <p className="mt-1 text-xs text-ink-500">{s.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

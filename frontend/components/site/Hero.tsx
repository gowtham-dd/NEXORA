"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, ArrowLeftRight, Layers, ShieldCheck, Mic, Database } from "lucide-react";

type LayerId = 0 | 1 | 2 | 3;
type Direction = "mic-to-db" | "db-to-mic";

const LAYERS: {
  id: LayerId;
  code: string;
  micTitle: string;
  micSub: string;
  micTag: string;
  bridgeTitle: string;
  bridgeRule: string;
  dbTitle: string;
  dbSub: string;
  dbTag: string;
  detail: string;
}[] = [
  {
    id: 0,
    code: "01",
    micTitle: "Acoustic Capsule",
    micSub: "Caller asks naturally",
    micTag: "\"Where is order ORD-4821?\"",
    bridgeTitle: "Speech-to-Intent",
    bridgeRule: "Twilio 8kHz -> Gemini Live",
    dbTitle: "Read-Only Lock",
    dbSub: "Engine blocks all writes",
    dbTag: "ROLE nexora_reader (SELECT)",
    detail: "Caller audio streams from Twilio into Gemini Live. Meanwhile, NEXORA connects to your DB strictly through a read-only user.",
  },
  {
    id: 1,
    code: "02",
    micTitle: "Caller Identity Gate",
    micSub: "Verified before data",
    micTag: "Caller-ID / Last-4 match",
    bridgeTitle: "Semantic Schema Map",
    bridgeRule: "PII masked before LLM",
    dbTitle: "Inferred Schema",
    dbSub: "Value-overlap links",
    dbTag: "orders.cust_ref -> customers",
    detail: "Before any personal record is queried, the caller is verified and schema relationships are resolved without foreign keys.",
  },
  {
    id: 2,
    code: "03",
    micTitle: "Declarative Tool Call",
    micSub: "JSON spec, never raw SQL",
    micTag: "track_order(ORD-4821)",
    bridgeTitle: "sqlglot Query Firewall",
    bridgeRule: "Allowlist + mandatory LIMIT",
    dbTitle: "Parameterized Query",
    dbSub: "3s timeout · row-capped",
    dbTag: "SELECT status, eta LIMIT 1",
    detail: "The AI never writes SQL at runtime. It triggers a human-approved ToolSpec checked by sqlglot and executed with bound params.",
  },
  {
    id: 3,
    code: "04",
    micTitle: "Grounded Voice Out",
    micSub: "Spoken in <1.2s",
    micTag: "\"With BlueDart, arrives tomorrow.\"",
    bridgeTitle: "PII Redaction & Audit",
    bridgeRule: "Every fact from tool row",
    dbTitle: "Verified Row Result",
    dbSub: "Logged to audit trail",
    dbTag: "{ status: 'Shipped', eta: '1d' }",
    detail: "Only allowlisted fields return from the database. Sensitive PII is redacted, the call is audited, and the agent speaks the verified fact.",
  },
];

export function Hero() {
  const [direction, setDirection] = useState<Direction>("mic-to-db");
  const [exploded, setExploded] = useState(true);
  const [active, setActive] = useState<LayerId | null>(null);

  const spread = exploded ? 1 : 0.15;
  const activeLayer = active !== null ? LAYERS[active] : LAYERS[2];

  return (
    <section className="relative min-h-[calc(100vh-4rem)] overflow-hidden border-b border-slate-200 bg-paper">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-grid opacity-80" />

      <div className="relative mx-auto flex min-h-[calc(100vh-4rem)] max-w-7xl flex-col justify-between px-6 pb-8 pt-10 lg:pt-12">
        {/* TOP ROW: Compact Editorial Headline + Infographic Controls */}
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-ink-700 shadow-soft">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
              Database-to-Voice Agent Compiler
            </p>
            <h1 className="mt-4 text-4xl font-semibold leading-[1.03] tracking-[-0.035em] text-ink-900 sm:text-5xl lg:text-[54px]">
              Your database, now <span className="accent-word pr-1 text-[1.06em]">answers</span> the phone.
            </h1>
            <p className="mt-3 max-w-xl text-base leading-relaxed text-ink-700">
              See the entire architecture in one glance: a caller&apos;s voice breaks down into verified, read-only database layers—and compiles right back into a grounded spoken answer.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/app/connect"
              className="group inline-flex items-center gap-2 rounded-full bg-ink-900 px-5 py-2.5 text-sm font-semibold text-paper transition hover:bg-black"
            >
              Connect your database
              <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
            </Link>
            <Link
              href="/app"
              className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-ink-900 transition hover:border-ink-900"
            >
              Open live console
            </Link>
          </div>
        </div>

        {/* CENTERPIECE: FULL-SCREEN EXPLODED MIC <-> DATABASE INFOGRAPHIC */}
        <div className="my-6 rounded-3xl border border-slate-200 bg-white/95 p-4 shadow-lift backdrop-blur-sm sm:p-6 lg:p-8">
          {/* Diagram Toolbar */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2 text-xs font-medium text-ink-600">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 font-semibold text-brand-700">
                <Mic className="h-3.5 w-3.5" /> Exploded Mic
              </span>
              <ArrowLeftRight className="h-3.5 w-3.5 text-ink-400" />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 font-semibold text-sky-700">
                <Database className="h-3.5 w-3.5" /> Exploded Database
              </span>
              <span className="hidden text-ink-400 md:inline">· Hover or click any layer to inspect</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDirection((d) => (d === "mic-to-db" ? "db-to-mic" : "mic-to-db"))}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-ink-800 transition hover:border-ink-900"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 text-brand-600" />
                {direction === "mic-to-db" ? "Flow: Mic -> Database" : "Flow: Database -> Mic"}
              </button>
              <button
                type="button"
                onClick={() => setExploded((e) => !e)}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-ink-800 transition hover:border-ink-900"
              >
                <Layers className="h-3.5 w-3.5 text-sky-600" />
                {exploded ? "Assemble" : "Explode parts"}
              </button>
            </div>
          </div>

          {/* 3-Column Visual Architecture: Exploded Mic | Animated Signal Bridge | Exploded DB */}
          <div className="grid items-center gap-6 lg:grid-cols-[1.05fr_0.9fr_1.05fr]">
            {/* LEFT POLE: EXPLODED MICROPHONE ASSEMBLY */}
            <div className="relative space-y-2.5">
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-brand-700">
                  Microphone · Voice & Intent
                </span>
                <span className="font-mono text-[10px] text-ink-400">4 exploded layers</span>
              </div>

              {/* Mic Visual Dome Cap */}
              <div
                className="mx-auto flex h-11 w-44 items-center justify-center rounded-t-full border-2 border-ink-900/80 bg-ink-900 text-paper transition-transform duration-500"
                style={{ transform: `translateY(${-4 * spread}px)` }}
              >
                <div className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand-500" />
                  <span className="font-mono text-[10px] tracking-widest uppercase">Live Audio In</span>
                </div>
              </div>

              {LAYERS.map((layer, idx) => {
                const isOn = active === layer.id;
                const yOffset = (idx - 1.5) * 6 * spread;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    onMouseEnter={() => setActive(layer.id)}
                    onClick={() => setActive(layer.id)}
                    style={{ transform: `translateY(${yOffset}px)` }}
                    className={`w-full rounded-2xl border px-4 py-3 text-left transition-all duration-300 ${
                      isOn
                        ? "border-brand-500 bg-brand-50/70 shadow-soft"
                        : "border-slate-200 bg-slate-50/70 hover:border-brand-300 hover:bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-xs font-semibold text-ink-900">
                        <span className="grid h-5 w-5 place-items-center rounded-md bg-brand-600 font-mono text-[10px] text-white">
                          {layer.code}
                        </span>
                        {layer.micTitle}
                      </span>
                      <span className="text-[11px] text-ink-500">{layer.micSub}</span>
                    </div>
                    <p className="mt-1.5 truncate font-mono text-[11px] text-brand-700">{layer.micTag}</p>
                  </button>
                );
              })}

              {/* Mic Base Stand */}
              <div
                className="mx-auto flex h-5 w-28 items-center justify-center rounded-b-xl border border-slate-300 bg-slate-100 font-mono text-[9px] uppercase tracking-widest text-ink-500 transition-transform duration-500"
                style={{ transform: `translateY(${6 * spread}px)` }}
              >
                Twilio Stream
              </div>
            </div>

            {/* CENTER BRIDGE: ANIMATED SVG LEADER LINES + FIREWALL CORE */}
            <div className="relative flex flex-col items-center justify-center py-2">
              <svg viewBox="0 0 280 300" className="hidden h-72 w-full lg:block" aria-hidden="true">
                {LAYERS.map((layer, i) => {
                  const y = 42 + i * 72;
                  const isOn = active === layer.id;
                  const d =
                    direction === "mic-to-db"
                      ? `M 8 ${y} C 95 ${y}, 185 ${y}, 272 ${y}`
                      : `M 272 ${y} C 185 ${y}, 95 ${y}, 8 ${y}`;
                  return (
                    <g key={layer.id}>
                      <path
                        d={d}
                        fill="none"
                        stroke={isOn ? "#c4410c" : "#d6d3d1"}
                        strokeWidth={isOn ? 2.5 : 1.5}
                        className="flow-line"
                      />
                      <circle cx="8" cy={y} r={isOn ? 4.5 : 3} fill={isOn ? "#c4410c" : "#78716c"} />
                      <circle cx="272" cy={y} r={isOn ? 4.5 : 3} fill={isOn ? "#2a8c7e" : "#78716c"} />
                    </g>
                  );
                })}
              </svg>

              {/* Central Firewall Badge */}
              <div className="lg:absolute lg:inset-0 lg:flex lg:flex-col lg:items-center lg:justify-center">
                <div className="rounded-2xl border border-ink-900/15 bg-ink-900 px-4 py-3 text-center text-paper shadow-lift">
                  <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-brand-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {activeLayer.bridgeTitle}
                  </div>
                  <p className="mt-1 font-mono text-xs text-paper/90">{activeLayer.bridgeRule}</p>
                  <p className="mt-1 text-[10px] text-paper/60">
                    {direction === "mic-to-db" ? "Voice -> Verified ToolSpec -> DB" : "DB Schema -> ToolSpec -> Voice"}
                  </p>
                </div>
              </div>
            </div>

            {/* RIGHT POLE: EXPLODED DATABASE CYLINDER */}
            <div className="relative space-y-2.5">
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-sky-700">
                  Database · Verified Data
                </span>
                <span className="font-mono text-[10px] text-ink-400">Postgres · Mongo · SQLite</span>
              </div>

              {/* Cylinder Top Rim */}
              <div
                className="mx-auto flex h-9 w-52 items-center justify-center rounded-[50%] border-2 border-sky-600/70 bg-sky-50 font-mono text-[10px] font-semibold uppercase tracking-widest text-sky-700 transition-transform duration-500"
                style={{ transform: `translateY(${-4 * spread}px)` }}
              >
                Tenant DB Engine
              </div>

              {LAYERS.map((layer, idx) => {
                const isOn = active === layer.id;
                const yOffset = (idx - 1.5) * 6 * spread;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    onMouseEnter={() => setActive(layer.id)}
                    onClick={() => setActive(layer.id)}
                    style={{ transform: `translateY(${yOffset}px)` }}
                    className={`w-full rounded-2xl border px-4 py-3 text-left transition-all duration-300 ${
                      isOn
                        ? "border-sky-500 bg-sky-50/80 shadow-soft"
                        : "border-slate-200 bg-slate-50/70 hover:border-sky-300 hover:bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-xs font-semibold text-ink-900">
                        <span className="grid h-5 w-5 place-items-center rounded-md bg-sky-600 font-mono text-[10px] text-white">
                          {layer.code}
                        </span>
                        {layer.dbTitle}
                      </span>
                      <span className="text-[11px] text-ink-500">{layer.dbSub}</span>
                    </div>
                    <p className="mt-1.5 truncate font-mono text-[11px] text-sky-700">{layer.dbTag}</p>
                  </button>
                );
              })}

              {/* Cylinder Bottom Base */}
              <div
                className="mx-auto flex h-5 w-36 items-center justify-center rounded-b-2xl border border-sky-200 bg-sky-50/60 font-mono text-[9px] uppercase tracking-widest text-sky-700 transition-transform duration-500"
                style={{ transform: `translateY(${6 * spread}px)` }}
              >
                Zero Write Access
              </div>
            </div>
          </div>

          {/* Bottom Live Explanation Strip */}
          <div className="mt-6 flex flex-col items-start justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <span className="rounded-lg bg-ink-900 px-2 py-1 font-mono text-[11px] font-semibold text-paper">
                LAYER {activeLayer.code}
              </span>
              <p className="text-xs leading-relaxed text-ink-700 sm:text-sm">{activeLayer.detail}</p>
            </div>
            <span className="shrink-0 font-mono text-[11px] text-ink-500">
              {direction === "mic-to-db" ? "Caller -> DB" : "DB -> Caller"}
            </span>
          </div>
        </div>

        {/* BOTTOM TRUST BAR */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-500">
          <p className="flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Reads with a read-only database user. Never executes LLM-generated raw SQL.
          </p>
          <p className="font-mono text-[11px]">
            Vertex AI (`gemini-3.5-flash` · `gemini-3.8-live`) · Twilio Media Streams · sqlglot
          </p>
        </div>
      </div>
    </section>
  );
}

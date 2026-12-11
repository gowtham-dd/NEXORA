"use client";

import { useState } from "react";
import { Activity, AlertTriangle, Check, Loader2, PhoneCall, PlugZap, ScanSearch, ShieldCheck, X } from "lucide-react";
import { progress, typed, useElapsed } from "./useElapsed";

const STAGE_SECONDS = 8;

const STAGES = [
  {
    icon: PlugZap,
    name: "Connect",
    line: "A read-only user, checked before we store anything.",
    metrics: ["184 ms handshake", "0 write permissions", "Fernet encrypted"],
  },
  {
    icon: ScanSearch,
    name: "Discover",
    line: "Tables, links and meanings, learned from real values.",
    metrics: ["Value-overlap links", "PII masked pre-LLM", "Ambiguity flagged"],
  },
  {
    icon: ShieldCheck,
    name: "Generate & verify",
    line: "Tools written as specs, tested against your data.",
    metrics: ["sqlglot AST check", "Mandatory LIMIT", "Human approval"],
  },
  {
    icon: PhoneCall,
    name: "Deploy",
    line: "One blueprint, one phone number, live in minutes.",
    metrics: ["Versioned blueprint", "Twilio Media Stream", "Caller verification"],
  },
  {
    icon: Activity,
    name: "Operate",
    line: "Every query logged. Schema changes caught early.",
    metrics: ["15m drift loop", "Full audit trail", "Instant kill switch"],
  },
];

export function StageExplorer() {
  const [ref, t] = useElapsed<HTMLDivElement>();
  const [picked, setPicked] = useState<{ stage: number; at: number } | null>(null);

  const auto = picked === null;
  const active = auto ? Math.floor(t / STAGE_SECONDS) % STAGES.length : picked.stage;
  const local = auto ? t % STAGE_SECONDS : t - picked.at;
  const pick = (i: number) => setPicked({ stage: i, at: t });
  const cur = STAGES[active];
  const CurIcon = cur.icon;

  return (
    <div ref={ref} className="grid items-start gap-10 lg:grid-cols-[360px_1fr] lg:gap-12">
      {/* ARCHITECTURAL METRO SPINE (No boxed cards) */}
      <ol className="relative ml-4 space-y-6 border-l-2 border-slate-200 pl-8">
        {STAGES.map((s, i) => {
          const on = i === active;
          const done = i < active;
          const Icon = s.icon;
          const pct = auto ? progress(local, 0, STAGE_SECONDS) * 100 : 100;
          return (
            <li key={s.name} className="relative">
              {/* Circular Spine Node */}
              <button
                type="button"
                onClick={() => pick(i)}
                className="group w-full text-left"
              >
                <span
                  className={`absolute -left-[45px] top-0.5 grid h-6 w-6 place-items-center rounded-full border-2 font-mono text-[10px] font-semibold transition-all ${
                    on
                      ? "scale-110 border-brand-600 bg-brand-600 text-white shadow-soft"
                      : done
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-slate-300 bg-[#faf9f6] text-ink-500 group-hover:border-ink-900"
                  }`}
                >
                  {done ? <Check className="h-3 w-3" /> : i + 1}
                </span>

                <div className="flex items-center justify-between gap-2">
                  <span className={`flex items-center gap-2 text-base font-semibold transition-colors ${on ? "text-ink-900" : "text-ink-500 group-hover:text-ink-900"}`}>
                    <Icon className={`h-4 w-4 ${on ? "text-brand-600" : "text-ink-400"}`} />
                    {s.name}
                  </span>
                  <span className={`font-mono text-[11px] ${on ? "text-brand-600" : "text-ink-400"}`}>
                    0{i + 1}/05
                  </span>
                </div>

                {on && (
                  <div className="mt-2 space-y-3">
                    <p className="text-sm leading-relaxed text-ink-600">{s.line}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {s.metrics.map((m) => (
                        <span
                          key={m}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 font-mono text-[10.5px] text-ink-700"
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          {m}
                        </span>
                      ))}
                    </div>
                    <div className="h-0.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div className="h-full bg-brand-600" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                )}
              </button>
            </li>
          );
        })}
      </ol>

      {/* DARK-FRAME ENGINEERING HUD */}
      <div className="overflow-hidden rounded-[28px] border border-ink-900 bg-[#1c1917] p-2 shadow-lift">
        <div className="flex items-center justify-between px-4 py-2.5 text-xs text-stone-300">
          <div className="flex items-center gap-2 font-mono text-[11px]">
            <CurIcon className="h-3.5 w-3.5 text-brand-300" />
            <span>STAGE 0{active + 1} · {cur.name.toUpperCase()}</span>
          </div>
          <span className="font-mono text-[10.5px] text-stone-400">
            {auto ? "auto-playing · click any stage" : "pinned"}
          </span>
        </div>

        <div className="min-h-[390px] rounded-[20px] bg-white p-6 text-ink-900">
          {active === 0 && <ConnectPanel t={local} />}
          {active === 1 && <DiscoverPanel t={local} />}
          {active === 2 && <VerifyPanel t={local} />}
          {active === 3 && <DeployPanel t={local} />}
          {active === 4 && <OperatePanel t={local} />}
        </div>
      </div>
    </div>
  );
}

function PanelTitle({ kicker, title }: { kicker: string; title: string }) {
  return (
    <div className="mb-5">
      <p className="font-mono text-[11px] uppercase tracking-wider text-brand-600">{kicker}</p>
      <p className="mt-1 text-lg font-semibold">{title}</p>
    </div>
  );
}

/* 01 · Connect: a terminal running the safety checks */
function ConnectPanel({ t }: { t: number }) {
  const lines = [
    { at: 0.2, text: "$ nexora connect postgresql://nexora_reader@db.seabreeze.in/hotel", cmd: true },
    { at: 1.8, text: "connected in 184 ms" },
    { at: 2.5, text: "privileges: SELECT on 5 tables" },
    { at: 3.2, text: "INSERT, UPDATE, DELETE: denied", ok: true },
    { at: 3.9, text: "superuser: no", ok: true },
    { at: 4.6, text: "statement timeout 3 s · 5 connections max", ok: true },
    { at: 5.3, text: "credentials encrypted and stored", ok: true },
  ];
  return (
    <>
      <PanelTitle kicker="01 · Connect" title="NEXORA refuses any user that can write" />
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-paper">
        <div className="flex items-center gap-1.5 border-b border-slate-200 px-4 py-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          <span className="ml-2 font-mono text-[11px] text-ink-500">connection check</span>
        </div>
        <div className="min-h-[230px] space-y-1.5 p-5 font-mono text-[12.5px]">
          {lines.map((l, i) =>
            t >= l.at ? (
              <p key={i} className={l.cmd ? "text-ink-900" : "text-ink-700"}>
                {l.cmd ? typed(l.text, t, l.at, 55) : (
                  <span className="fade-up inline-flex items-center gap-2">
                    {l.ok ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <span className="text-ink-500">→</span>}
                    {l.text}
                  </span>
                )}
                {l.cmd && t < 1.8 && <span className="caret ml-0.5 inline-block h-3.5 w-1.5 translate-y-0.5 bg-ink-900" />}
              </p>
            ) : null,
          )}
          {t >= 6 && (
            <p className="fade-up mt-3 inline-flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-1.5 font-sans text-sm font-semibold text-emerald-700">
              <ShieldCheck className="h-4 w-4" /> Read-only connection accepted
            </p>
          )}
        </div>
      </div>
    </>
  );
}

/* 02 · Discover: a schema graph drawing itself, with match percentages counting up */
const NODES = [
  { id: "guests", label: "guest_profiles", x: 30, y: 30, at: 0.2, pii: true },
  { id: "res", label: "reservations", x: 250, y: 120, at: 0.5 },
  { id: "rooms", label: "room_inventory", x: 470, y: 30, at: 0.8 },
  { id: "inv", label: "invoices", x: 470, y: 210, at: 1.1 },
  { id: "svc", label: "tbl_svc", x: 30, y: 210, at: 1.4 },
];
const EDGES = [
  { a: "res", b: "guests", label: "guest_id", pct: 100, at: 2.0 },
  { a: "res", b: "rooms", label: "room_id", pct: 100, at: 2.8 },
  { a: "inv", b: "res", label: "reservation_ref", pct: 99, at: 3.6 },
];
const NW = 150;
const NH = 44;
const mid = (id: string) => {
  const n = NODES.find((x) => x.id === id)!;
  return { x: n.x + NW / 2, y: n.y + NH / 2 };
};

function DiscoverPanel({ t }: { t: number }) {
  return (
    <>
      <PanelTitle kicker="02 · Discover" title="Links proven by checking real values, not names" />
      <svg viewBox="0 0 650 270" className="w-full" role="img" aria-label="Discovered hotel schema with inferred relationships">
        {EDGES.map((e) => {
          const a = mid(e.a);
          const b = mid(e.b);
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          const p = progress(t, e.at, e.at + 0.8);
          const pct = Math.round(progress(t, e.at, e.at + 1.2) * e.pct);
          return (
            <g key={e.label}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#1c1917" strokeWidth="1.5" strokeDasharray={len} strokeDashoffset={len * (1 - p)} />
              {p > 0.6 && (
                <g className="fade-up">
                  <rect x={(a.x + b.x) / 2 - 62} y={(a.y + b.y) / 2 - 12} width="124" height="24" rx="12" fill="#fff5ef" stroke="#fdd0b5" />
                  <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 + 4} textAnchor="middle" fontSize="11" fill="#9a330a" fontFamily="var(--font-geist-mono)">
                    {e.label} · {pct}%
                  </text>
                </g>
              )}
            </g>
          );
        })}
        {NODES.map((n) =>
          t >= n.at ? (
            <g key={n.id} className="fade-up">
              <rect x={n.x} y={n.y} width={NW} height={NH} rx="10" fill="white" stroke={n.id === "res" ? "#1c1917" : "#d6d3d1"} strokeWidth={n.id === "res" ? 1.75 : 1.25} />
              <text x={n.x + 14} y={n.y + 27} fontSize="13" fontWeight="600" fill="#1c1917" fontFamily="var(--font-geist-mono)">
                {n.label}
              </text>
              {n.pii && t > 4.4 && (
                <g className="fade-up">
                  <rect x={n.x} y={n.y + NH + 6} width="118" height="20" rx="10" fill="#ecfdf5" />
                  <text x={n.x + 10} y={n.y + NH + 20} fontSize="10.5" fill="#047857">
                    phone, email masked
                  </text>
                </g>
              )}
            </g>
          ) : null,
        )}
      </svg>
      {t > 5 && (
        <div className="fade-up mt-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/60 px-4 py-3">
          <p className="text-sm">
            Not sure: does <span className="rounded bg-white px-1 font-mono text-[12px]">reservations.status = 2</span> mean <b>Checked in</b>?
          </p>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold transition ${t > 6.2 ? "bg-emerald-600 text-white" : "bg-ink-900 text-paper"}`}>
            {t > 6.2 ? "Confirmed" : "Ask the business"}
          </span>
        </div>
      )}
    </>
  );
}

/* 03 · Verify: a tool spec running its tests */
function VerifyPanel({ t }: { t: number }) {
  const tests = [
    { name: "3 real bookings return data", at: 1.2, ms: 41 },
    { name: "Unknown code returns nothing", at: 2.0, ms: 12 },
    { name: "Malformed input rejected", at: 2.8, ms: 0 },
    { name: "Unverified caller refused", at: 3.6, ms: 3 },
    { name: "Another guest sees nothing", at: 4.4, ms: 18 },
  ];
  const passed = tests.filter((x) => t >= x.at + 0.5).length;
  return (
    <>
      <PanelTitle kicker="03 · Generate & verify" title="The AI writes a spec. Your data tests it." />
      <div className="grid gap-5 xl:grid-cols-[1.1fr_1fr]">
        <div className="rounded-2xl border border-slate-200 bg-paper p-4">
          <div className="flex items-center justify-between">
            <p className="font-mono text-sm font-semibold">get_reservation</p>
            <span className="rounded-full bg-white px-2 py-0.5 text-[10.5px] font-medium text-ink-700 ring-1 ring-slate-200">read-only · 1 row</span>
          </div>
          <pre className="mt-3 whitespace-pre-wrap font-mono text-[11.5px] leading-relaxed text-ink-700">
            {typed(
              `SELECT reservation_code, status,\n       check_in, check_out\nFROM reservations\nWHERE reservation_code = :code\n  AND guest_id = :verified_identity\nLIMIT 1`,
              t, 0, 120,
            )}
          </pre>
        </div>
        <ul className="space-y-2.5">
          {tests.map((x) => {
            const done = t >= x.at + 0.5;
            const run = t >= x.at && !done;
            return (
              <li key={x.name} className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-sm transition ${done ? "border-slate-200 bg-white" : "border-dashed border-slate-200 bg-paper text-ink-500"}`}>
                <span className="flex items-center gap-2.5">
                  <span className={`grid h-5 w-5 place-items-center rounded-full ${done ? "bg-emerald-600 text-white" : "bg-slate-100"}`}>
                    {done ? <Check className="h-3 w-3" /> : run ? <Loader2 className="h-3 w-3 animate-spin text-ink-500" /> : null}
                  </span>
                  {x.name}
                </span>
                <span className="font-mono text-xs text-ink-500">{done ? `${x.ms} ms` : ""}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="mt-5 flex items-center justify-between rounded-2xl border-[1.5px] border-ink-900 bg-white px-5 py-3.5 text-ink-900">
        <span className="font-mono text-sm">{passed}/5 tests passed</span>
        <span className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${passed === 5 ? "bg-brand-600 text-white" : "bg-slate-100 text-ink-500"}`}>
          {passed === 5 ? "Approve tool" : "Testing…"}
        </span>
      </div>
    </>
  );
}

/* 04 · Deploy: the blueprint compiles, then the number goes live */
function DeployPanel({ t }: { t: number }) {
  const parts = [
    { name: "Business context: hotel", at: 0.5 },
    { name: "5 approved tools", at: 1.1 },
    { name: "Status meanings confirmed", at: 1.7 },
    { name: "Caller verification rules", at: 2.3 },
    { name: "Greeting in English and Hindi", at: 2.9 },
  ];
  const live = t > 3.8;
  return (
    <>
      <PanelTitle kicker="04 · Deploy" title="One versioned blueprint becomes one phone number" />
      <div className="grid items-center gap-6 md:grid-cols-[1fr_auto_1fr]">
        <div className="rounded-2xl border border-slate-200 bg-paper p-4">
          <p className="font-mono text-xs text-ink-500">Agent Blueprint · v3</p>
          <ul className="mt-3 space-y-2">
            {parts.map((p) => (
              <li key={p.name} className={`flex items-center gap-2 text-sm transition-opacity duration-300 ${t >= p.at ? "opacity-100" : "opacity-25"}`}>
                <Check className={`h-4 w-4 ${t >= p.at ? "text-emerald-600" : "text-ink-300"}`} /> {p.name}
              </li>
            ))}
          </ul>
        </div>
        <div className="hidden h-px w-16 bg-ink-300 md:block" />
        <div className={`rounded-2xl p-6 text-center transition-colors duration-500 ${live ? "border-[1.5px] border-ink-900 bg-white text-ink-900" : "border border-dashed border-slate-300 text-ink-500"}`}>
          <div className="relative mx-auto grid h-14 w-14 place-items-center">
            {live && <span className="pulse-ring absolute inset-0 rounded-full bg-brand-500/40" />}
            <span className={`relative grid h-14 w-14 place-items-center rounded-full ${live ? "bg-brand-500" : "bg-slate-100"}`}>
              <PhoneCall className={`h-6 w-6 ${live ? "ring text-white" : "text-ink-500"}`} />
            </span>
          </div>
          <p className="mt-4 font-mono text-xl font-semibold tracking-wide">+91 22 6120 5518</p>
          <p className="mt-1 text-sm">{live ? "Live · answering calls" : "Compiling blueprint…"}</p>
        </div>
      </div>
    </>
  );
}

/* 05 · Operate: an audit log streaming, then a drift alert */
const LOG_ROWS = [
  ["get_reservation", 1, 38],
  ["check_room_availability", 3, 44],
  ["get_invoice_for_reservation", 1, 29],
  ["get_reservation", 0, 21],
  ["list_room_by_status", 5, 52],
  ["get_latest_reservation", 1, 33],
  ["get_reservation", 1, 36],
] as const;

function OperatePanel({ t }: { t: number }) {
  const shown = Math.min(LOG_ROWS.length, Math.floor(t / 0.7) + 1);
  const drift = t > 5.2;
  return (
    <>
      <PanelTitle kicker="05 · Operate" title="You see every query. Schema changes pause tools." />
      <div className="overflow-hidden rounded-2xl border border-slate-200">
        <div className="grid grid-cols-[80px_1fr_60px_70px] bg-paper px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-ink-500">
          <span>Time</span><span>Tool</span><span className="text-right">Rows</span><span className="text-right">Latency</span>
        </div>
        <ul>
          {LOG_ROWS.slice(0, shown).map(([tool, rows, ms], i) => (
            <li key={i} className="fade-up grid grid-cols-[80px_1fr_60px_70px] border-t border-slate-100 px-4 py-2 font-mono text-[12px]">
              <span className="text-ink-500">10:42:{String(10 + i * 7).padStart(2, "0")}</span>
              <span className="truncate">{tool}</span>
              <span className="text-right">{rows}</span>
              <span className="text-right text-ink-500">{ms} ms</span>
            </li>
          ))}
        </ul>
      </div>
      {drift && (
        <div className="fade-up mt-4 flex gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <div className="flex-1">
            <p className="font-semibold">Schema change detected</p>
            <p className="mt-0.5">
              <span className="font-mono">reservations.check_in</span> was renamed. <span className="font-mono">get_reservation</span> is paused and being retested.
            </p>
          </div>
          <X className="h-4 w-4 opacity-50" />
        </div>
      )}
    </>
  );
}

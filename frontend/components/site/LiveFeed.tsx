"use client";

import { useState } from "react";
import { Ban, PhoneCall, ShieldCheck, Sparkles, UserCheck } from "lucide-react";
import { SectionHeading } from "./SectionHeading";
import { progress, useElapsed } from "./useElapsed";

const TICK = 1.6; // seconds between events

type Ev = { kind: "call" | "tool" | "verify" | "block"; tenant: string; text: string };
const EVENTS: Ev[] = [
  { kind: "call", tenant: "ShopKart", text: "Incoming call from +91 98•••••421" },
  { kind: "verify", tenant: "ShopKart", text: "Caller verified by phone number match" },
  { kind: "tool", tenant: "ShopKart", text: "track_order(ORD1025) → shipped · 38 ms" },
  { kind: "call", tenant: "Sea Breeze", text: "Incoming call from +91 97•••••118" },
  { kind: "tool", tenant: "Sea Breeze", text: "check_room_availability(2026-12-12) → 2 rooms · 44 ms" },
  { kind: "block", tenant: "Sea Breeze", text: "Unverified request for another guest's booking refused" },
  { kind: "call", tenant: "CityCare Clinic", text: "Incoming call from +91 90•••••552" },
  { kind: "verify", tenant: "CityCare Clinic", text: "Verified with booking ID + last 4 digits" },
  { kind: "tool", tenant: "CityCare Clinic", text: "get_appointment(APT-2291) → Fri 11:30 · 31 ms" },
  { kind: "tool", tenant: "ShopKart", text: "get_product_info(\"JBL Go 3\") → in stock · 47 ms" },
  { kind: "block", tenant: "ShopKart", text: "Write attempt blocked by database permissions" },
  { kind: "tool", tenant: "Sea Breeze", text: "get_invoice_for_reservation(RSV-3381) → paid · 29 ms" },
];

const ICON = {
  call: { icon: PhoneCall, cls: "bg-sky-50 text-sky-600" },
  tool: { icon: Sparkles, cls: "bg-brand-50 text-brand-600" },
  verify: { icon: UserCheck, cls: "bg-emerald-50 text-emerald-700" },
  block: { icon: Ban, cls: "bg-rose-50 text-rose-600" },
};

const OUTCOMES = [
  { label: "Answered by agent", value: 86, color: "#2a8c7e" },
  { label: "Handed to your team", value: 9, color: "#ea5a1f" },
  { label: "Refused as unsafe", value: 5, color: "#57534e" },
];

// Deterministic pseudo-random so server and client agree.
const wobble = (n: number) => ((Math.sin(n * 12.9898) * 43758.5453) % 1 + 1) % 1;
const callsAt = (i: number) => 28 + Math.round(wobble(i) * 22 + Math.sin(i / 4) * 10);

function clock(i: number) {
  const s = 10 * 3600 + 42 * 60 + 31 + i * 7;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/* ---------- area chart with hover crosshair ---------- */
const CW = 600;
const CH = 230;
const PAD = { l: 34, r: 12, t: 14, b: 26 };
const YMAX = 80;

function CallsChart({ data }: { data: number[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const n = data.length;
  const x = (i: number) => PAD.l + (i / (n - 1)) * (CW - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - v / YMAX) * (CH - PAD.t - PAD.b);
  const pts = data.map((v, i) => [x(i), y(v)] as const);
  // smooth path (Catmull-Rom → cubic Bézier)
  const line = pts.reduce((d, p, i) => {
    if (i === 0) return `M ${p[0]} ${p[1]}`;
    const p0 = pts[i - 2] ?? pts[i - 1];
    const p1 = pts[i - 1];
    const p2 = p;
    const p3 = pts[i + 1] ?? p;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    return `${d} C ${c1[0]} ${c1[1]}, ${c2[0]} ${c2[1]}, ${p2[0]} ${p2[1]}`;
  }, "");
  const area = `${line} L ${x(n - 1)} ${y(0)} L ${x(0)} ${y(0)} Z`;
  const last = pts[n - 1];
  const hi = hover ?? null;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${CW} ${CH}`}
        className="w-full"
        role="img"
        aria-label={`Calls per minute over the last ${n} minutes, latest ${data[n - 1]}`}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const vx = ((e.clientX - r.left) / r.width) * CW;
          const i = Math.round(((vx - PAD.l) / (CW - PAD.l - PAD.r)) * (n - 1));
          setHover(Math.max(0, Math.min(n - 1, i)));
        }}
        onMouseLeave={() => setHover(null)}
      >
        {[0, 20, 40, 60, 80].map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={CW - PAD.r} y1={y(v)} y2={y(v)} stroke="#ece8e1" strokeWidth="1" />
            <text x={PAD.l - 8} y={y(v) + 3.5} textAnchor="end" fontSize="10" fill="#a8a29e" fontFamily="var(--font-geist-mono)">
              {v}
            </text>
          </g>
        ))}
        <path d={area} fill="#fff5ef" />
        <path d={line} fill="none" stroke="#c4410c" strokeWidth="2" strokeLinejoin="round" />
        <circle cx={last[0]} cy={last[1]} r="9" fill="#ea5a1f" opacity="0.2" className="pulse-ring" style={{ transformOrigin: `${last[0]}px ${last[1]}px` }} />
        <circle cx={last[0]} cy={last[1]} r="4.5" fill="#c4410c" stroke="#fff" strokeWidth="2" />
        <text x={PAD.l} y={CH - 6} fontSize="10" fill="#a8a29e" fontFamily="var(--font-geist-mono)">
          −{n - 1} min
        </text>
        <text x={CW - PAD.r} y={CH - 6} textAnchor="end" fontSize="10" fill="#a8a29e" fontFamily="var(--font-geist-mono)">
          now
        </text>
        {hi !== null && (
          <g pointerEvents="none">
            <line x1={pts[hi][0]} x2={pts[hi][0]} y1={PAD.t} y2={y(0)} stroke="#1c1917" strokeWidth="1" strokeDasharray="3 3" />
            <circle cx={pts[hi][0]} cy={pts[hi][1]} r="5" fill="#fff" stroke="#1c1917" strokeWidth="2" />
          </g>
        )}
      </svg>
      {hi !== null && (
        <div
          className="pointer-events-none absolute top-1 -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs shadow-soft"
          style={{ left: `${(pts[hi][0] / CW) * 100}%` }}
        >
          <p className="font-mono text-[10px] text-ink-500">{hi === n - 1 ? "now" : `${n - 1 - hi} min ago`}</p>
          <p className="font-semibold tabular-nums">{data[hi]} calls/min</p>
        </div>
      )}
    </div>
  );
}

/* ---------- outcomes donut ---------- */
function OutcomeDonut({ grow }: { grow: number }) {
  const r = 62;
  const c = 2 * Math.PI * r;
  const gap = 3;
  const lens = OUTCOMES.map((o) => (o.value / 100) * c * grow);
  const starts = lens.map((_, i) => lens.slice(0, i).reduce((a, b) => a + b, 0));
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row lg:flex-col xl:flex-row">
      <svg viewBox="0 0 160 160" className="h-40 w-40 shrink-0" role="img" aria-label="Call outcomes: 86% answered by agent, 9% handed to your team, 5% refused as unsafe">
        <circle cx="80" cy="80" r={r} fill="none" stroke="#f1ede6" strokeWidth="18" />
        {OUTCOMES.map((o, i) => {
          const len = lens[i];
          return (
            <circle
              key={o.label}
              cx="80"
              cy="80"
              r={r}
              fill="none"
              stroke={o.color}
              strokeWidth="18"
              strokeDasharray={`${Math.max(0, len - gap)} ${c}`}
              strokeDashoffset={-starts[i]}
              transform="rotate(-90 80 80)"
            >
              <title>{`${o.label}: ${o.value}%`}</title>
            </circle>
          );
        })}
        <text x="80" y="82" textAnchor="middle" fontSize="34" fill="#1c1917" fontFamily="var(--font-instrument-serif)">
          {Math.round(86 * grow)}%
        </text>
        <text x="80" y="100" textAnchor="middle" fontSize="9.5" fill="#78716c">
          self-served
        </text>
      </svg>
      <ul className="w-full space-y-2.5">
        {OUTCOMES.map((o) => (
          <li key={o.label} className="flex items-center justify-between gap-3 text-sm">
            <span className="flex items-center gap-2 text-ink-700">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: o.color }} />
              {o.label}
            </span>
            <span className="font-mono font-semibold tabular-nums">{o.value}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Spark({ values, color }: { values: number[]; color: string }) {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const d = values.map((v, i) => `${i === 0 ? "M" : "L"} ${((i / (values.length - 1)) * 100).toFixed(2)} ${(28 - ((v - min) / (max - min || 1)) * 24).toFixed(2)}`).join(" ");
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="h-8 w-full" aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeWidth="1.75" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

export function LiveFeed() {
  const [ref, t] = useElapsed<HTMLDivElement>();
  const n = Math.floor(t / TICK) + 5; // events emitted so far
  const feed = Array.from({ length: 6 }, (_, k) => n - 1 - k).filter((i) => i >= 0);
  const series = Array.from({ length: 30 }, (_, k) => callsAt(n - 29 + k));

  const calls = 1248 + Math.floor(n / 3);
  const verified = 91 + Math.round(wobble(n) * 3);
  const latency = (0.95 + wobble(n + 3) * 0.35).toFixed(2);
  const blocked = 37 + Math.floor(n / 6);
  const hist = (f: (i: number) => number) => Array.from({ length: 14 }, (_, k) => f(n - 13 + k));

  const kpis = [
    { label: "Calls answered today", value: calls.toLocaleString("en-IN"), spark: hist((i) => i * 3 + wobble(i) * 4), color: "#c4410c" },
    { label: "Callers verified", value: `${verified}%`, spark: hist((i) => 91 + wobble(i) * 3), color: "#2a8c7e" },
    { label: "Avg. response time", value: `${latency} s`, spark: hist((i) => 0.95 + wobble(i + 3) * 0.35), color: "#1c1917" },
    { label: "Unsafe requests refused", value: String(blocked), spark: hist((i) => Math.floor(i / 6)), color: "#e11d48" },
  ];

  return (
    <section id="live" className="scroll-mt-16 border-y border-slate-200 bg-sand py-28">
      <div ref={ref} className="mx-auto max-w-7xl px-6">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <SectionHeading
            align="left"
            eyebrow="In operation"
            title={<>Every call, every query, <span className="accent-word">as it happens</span>.</>}
            description="One platform serving many businesses, each with its own isolated agent, tools and number."
          />
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs text-ink-700">
            <span className="relative flex h-2 w-2">
              <span className="pulse-ring absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            Live simulation with demo data
          </span>
        </div>

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {kpis.map((k) => (
            <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
              <p className="text-[13px] text-ink-500">{k.label}</p>
              <p className="mt-1.5 font-mono text-3xl font-semibold tabular-nums tracking-tight">{k.value}</p>
              <div className="mt-3">
                <Spark values={k.spark} color={k.color} />
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-[1.45fr_1fr]">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-soft">
            <div className="flex items-baseline justify-between">
              <p className="font-semibold">Calls per minute</p>
              <p className="font-mono text-xs text-ink-500">hover to inspect</p>
            </div>
            <div className="mt-4">
              <CallsChart data={series} />
            </div>
          </div>
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-soft">
            <div className="flex items-baseline justify-between">
              <p className="font-semibold">How calls end</p>
              <p className="font-mono text-xs text-ink-500">today</p>
            </div>
            <div className="mt-6">
              <OutcomeDonut grow={progress(t, 0.2, 1.6)} />
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-soft">
          <div className="flex items-baseline justify-between">
            <p className="font-semibold">Event stream</p>
            <p className="flex items-center gap-1 font-mono text-xs text-ink-500">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> tenant-isolated
            </p>
          </div>
          <ul className="mt-4 grid gap-x-6 gap-y-1 md:grid-cols-2">
            {feed.map((i, k) => {
              const ev = EVENTS[i % EVENTS.length];
              const I = ICON[ev.kind];
              return (
                <li key={i} className={`flex items-center gap-3 rounded-xl px-2 py-2 ${k === 0 ? "fade-up bg-paper" : ""}`} style={{ opacity: 1 - k * 0.11 }}>
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${I.cls}`}>
                    <I.icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] text-ink-900">{ev.text}</p>
                    <p className="font-mono text-[10.5px] text-ink-500">
                      {clock(i)} · {ev.tenant}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}

"use client";

import { Check, Lock, PhoneCall } from "lucide-react";

/**
 * Front-facing depth stack. Four cards sit one behind another, all facing the viewer.
 * `focus` (0..3) is the camera position: the card at `focus` is sharp and in front,
 * cards behind peek out above it smaller, and cards already passed zoom past the
 * camera and fade out. Scrolling moves the camera deeper.
 */
export function CompilerStack({ focus, tilt }: { focus: number; tilt: { x: number; y: number } }) {
  const step = Math.min(3, Math.round(focus));
  return (
    <div className="relative h-[540px] w-full [perspective:1400px] sm:h-[600px]">
      <div
        className="absolute inset-0"
        style={{ transform: `rotateX(${-tilt.y * 4}deg) rotateY(${tilt.x * 6}deg)` }}
      >
        {PLATES.map((P, i) => {
          const d = i - focus; // 0 = in focus, >0 behind, <0 already passed
          let scale: number, y: number, opacity: number, blur: number;
          if (d >= 0) {
            scale = 1 - 0.1 * d;
            y = 30 - d * 46;
            opacity = d > 3 ? 0 : 1 - d * 0.18;
            blur = 0;
          } else {
            // Hold sharp and opaque briefly, then fly past the camera and fade.
            const p = Math.max(0, -d - 0.12) / 0.88;
            scale = 1 + p * 0.9;
            y = 30 + p * 60;
            opacity = Math.max(0, 1 - p * 2.4);
            blur = p * 10;
          }
          const state = i < step ? "done" : i === step ? "active" : "idle";
          return (
            <div
              key={i}
              className="absolute left-1/2 top-1/2 w-[min(90vw,500px)] will-change-transform"
              style={{
                transform: `translate(-50%, -50%) translate3d(0, ${y}px, 0) scale(${scale})`,
                opacity,
                filter: blur > 0.2 ? `blur(${blur}px)` : undefined,
                zIndex: 10 - i,
                pointerEvents: d < -0.3 ? "none" : undefined,
              }}
            >
              <div
                className={`relative overflow-hidden rounded-[28px] border bg-[#fdfcfa] transition-[border-color,box-shadow] duration-500 ${
                  state === "active"
                    ? "border-ink-900 shadow-[0_40px_80px_-40px_rgba(28,25,23,.55),0_0_0_6px_#fff5ef]"
                    : "border-slate-200 shadow-[0_30px_60px_-40px_rgba(28,25,23,.35)]"
                }`}
              >
                <div className="absolute inset-0 bg-grid opacity-60" />
                <div className="relative min-h-[390px] p-6">
                  <PlateHeader n={i + 1} title={TITLES[i]} state={state} />
                  <P active={state !== "idle"} />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const TITLES = ["Read · your database", "Discover · meaning", "Compile · safe tools", "Speak · and write back"];

function PlateHeader({ n, title, state }: { n: number; title: string; state: string }) {
  return (
    <div className="flex items-center gap-2">
      <span
        className={`grid h-6 w-6 place-items-center rounded-full font-mono text-[11px] font-semibold ${
          state === "active" ? "bg-brand-600 text-white" : state === "done" ? "bg-ink-900 text-paper" : "bg-slate-100 text-ink-500"
        }`}
      >
        {state === "done" ? <Check className="h-3.5 w-3.5" /> : n}
      </span>
      <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-700">{title}</span>
      <span className="ml-auto flex gap-1">
        {[0, 1, 2, 3].map((k) => (
          <span key={k} className={`h-1.5 w-4 rounded-full ${k < n ? "bg-ink-900" : "bg-slate-200"}`} />
        ))}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------- card contents
const TABLES: { n: string; ok: boolean }[] = [
  { n: "orders", ok: true },
  { n: "customers", ok: true },
  { n: "shipments", ok: true },
  { n: "products", ok: true },
  { n: "payments", ok: false },
  { n: "returns", ok: true },
  { n: "admin_users", ok: false },
  { n: "reviews", ok: true },
  { n: "api_keys", ok: false },
];

function DbPlate() {
  return (
    <>
      <div className="mt-5 grid grid-cols-3 gap-2.5">
        {TABLES.map((t) => (
          <div
            key={t.n}
            className={`flex h-[74px] flex-col justify-between rounded-xl border p-2.5 ${
              t.ok ? "border-slate-300 bg-white" : "border-dashed border-slate-300 bg-[repeating-linear-gradient(45deg,#f5f5f4_0_4px,#fff_4px_8px)]"
            }`}
          >
            {t.ok ? <span className="h-2 w-2 rounded-full bg-sky-500" /> : <Lock className="h-3.5 w-3.5 text-ink-500" />}
            <span className={`truncate font-mono text-[11px] ${t.ok ? "text-ink-900" : "text-ink-500 line-through"}`}>{t.n}</span>
          </div>
        ))}
      </div>
      <p className="mt-4 font-mono text-[11px] text-ink-500">6 readable · 3 locked by you · read-only user</p>
    </>
  );
}

function DiscoverPlate({ active }: { active: boolean }) {
  const nodes = [
    { x: 70, y: 60, l: "orders" },
    { x: 260, y: 45, l: "customers" },
    { x: 340, y: 160, l: "shipments" },
    { x: 140, y: 175, l: "products" },
  ];
  const edges = [
    [0, 1],
    [0, 2],
    [0, 3],
  ];
  return (
    <div className="relative mt-2">
      <svg viewBox="0 0 420 230" className="h-[250px] w-full">
        {edges.map(([a, b], k) => (
          <line
            key={k}
            x1={nodes[a].x}
            y1={nodes[a].y}
            x2={nodes[b].x}
            y2={nodes[b].y}
            stroke={active ? "#ea5a1f" : "#d6d3d1"}
            strokeWidth="1.5"
            className={active ? "flow-line" : ""}
          />
        ))}
        {nodes.map((n) => (
          <g key={n.l}>
            <circle cx={n.x} cy={n.y} r="22" fill="#fff" stroke="#1c1917" />
            <circle cx={n.x} cy={n.y} r="4" fill={active ? "#ea5a1f" : "#a8a29e"} />
            <text x={n.x} y={n.y + 38} textAnchor="middle" fontSize="12" className="fill-ink-700 font-mono">
              {n.l}
            </text>
          </g>
        ))}
      </svg>
      <div className="flex flex-wrap gap-1.5">
        <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 font-mono text-[11px] text-ink-700">status 3 = shipped</span>
        <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 font-mono text-[11px] text-ink-700">phone · PII masked</span>
      </div>
    </div>
  );
}

function CompilePlate({ active }: { active: boolean }) {
  const tools = [
    ["track_order", "order_id", "5/5"],
    ["latest_order", "verified", "4/4"],
    ["check_stock", "sku", "5/5"],
  ];
  return (
    <div className="mt-5 space-y-2.5">
      {tools.map(([n, p, t], k) => (
        <div key={n} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-3">
          <span className="font-mono text-[12px] text-ink-900">
            {n}
            <span className="text-ink-500">({p})</span>
          </span>
          <span
            className={`ml-auto flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] transition-colors duration-500 ${
              active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-ink-500"
            }`}
            style={{ transitionDelay: `${k * 150}ms` }}
          >
            <Check className="h-3 w-3" /> {t} tests
          </span>
        </div>
      ))}
      <div className="flex items-center justify-between rounded-xl border border-dashed border-slate-300 px-3.5 py-2.5">
        <span className="font-mono text-[11px] text-ink-500">SELECT only · row limit · caller-scoped</span>
        <span className="rounded-full bg-ink-900 px-2.5 py-0.5 text-[11px] font-semibold text-paper">you approve</span>
      </div>
    </div>
  );
}

function VoicePlate({ active }: { active: boolean }) {
  return (
    <div className="mt-4 space-y-3">
      <div className="flex items-center gap-3">
        <span className="relative grid h-11 w-11 place-items-center rounded-full bg-sky-600 text-white">
          {active && <span className="pulse-ring absolute inset-0 rounded-full bg-sky-500/40" />}
          <PhoneCall className="relative h-5 w-5" />
        </span>
        <span className="flex h-7 items-center gap-[3px]">
          {Array.from({ length: 22 }).map((_, i) => (
            <span
              key={i}
              className={`w-[3px] rounded-full bg-sky-500 ${active ? "wave-bar" : ""}`}
              style={{ height: 6 + ((i * 7) % 20), animationDelay: `${(i % 6) * 0.11}s` }}
            />
          ))}
        </span>
        <span className="ml-auto font-mono text-[11px] text-ink-500">00:42</span>
      </div>
      <p className="w-fit max-w-[85%] rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-3 py-1.5 text-[13px] text-ink-900">Where is my order ORD1025?</p>
      <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-ink-900 px-3 py-1.5 text-[13px] text-paper">Shipped with BlueDart, arriving Friday.</p>
      <div className="overflow-hidden rounded-xl border border-emerald-200 bg-white">
        <div className="flex items-center justify-between border-b border-emerald-100 bg-emerald-50 px-3 py-1.5">
          <span className="font-mono text-[11px] text-emerald-800">Google Sheet · agent log</span>
          <span className="font-mono text-[11px] text-emerald-700">append-only</span>
        </div>
        <div className={`grid grid-cols-[1fr_1.4fr_0.8fr] px-3 py-2 font-mono text-[11px] text-ink-700 ${active ? "row-in" : "opacity-40"}`}>
          <span>callback</span>
          <span>Priya · after 6 pm</span>
          <span className="text-right text-emerald-700">new</span>
        </div>
      </div>
    </div>
  );
}

const PLATES: React.ComponentType<{ active: boolean }>[] = [DbPlate, DiscoverPlate, CompilePlate, VoicePlate];

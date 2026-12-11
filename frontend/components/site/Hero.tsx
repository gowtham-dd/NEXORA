"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Pause, Play, RotateCcw, ShieldCheck } from "lucide-react";

const CALLOUTS = [
  {
    id: 0,
    part: "Acoustic Grille",
    role: "Caller Voice In",
    detail: "Twilio 8kHz audio streams into Gemini Live",
    color: "#c4410c",
  },
  {
    id: 1,
    part: "Capsule & Identity Gate",
    role: "Caller Verified",
    detail: "Caller-ID or last-4 digits matched before data",
    color: "#ea5a1f",
  },
  {
    id: 2,
    part: "Compiler Core Chip",
    role: "ToolSpec (Not SQL)",
    detail: "sqlglot checks SELECT-only, allowlist & LIMIT",
    color: "#1c1917",
  },
  {
    id: 3,
    part: "Read-Only DB Disks",
    role: "Grounded Answer",
    detail: "Postgres / Mongo returns redacted row -> spoken",
    color: "#2a8c7e",
  },
];

export function Hero() {
  // morph: 0 = Assembled Mic, 0.5 = Dismantled Parts + Bridge, 1 = Assembled Database
  const [morph, setMorph] = useState(0.5);
  const [playing, setPlaying] = useState(true);
  const [hovered, setHovered] = useState<number | null>(null);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = ((now - start) / 7000) % 1; // 7s smooth cycle
      // Smooth sine wave 0 -> 1 -> 0
      const wave = 0.5 - 0.5 * Math.cos(t * Math.PI * 2);
      setMorph(wave);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  // Explode factor peaks at morph=0.5 (dismantled), 0 at ends
  const explode = Math.sin(morph * Math.PI); // 0 -> 1 -> 0
  const micOpacity = Math.max(0.22, 1 - morph * 0.78);
  const dbOpacity = Math.max(0.22, 0.22 + morph * 0.78);

  const activeInfo = hovered !== null ? CALLOUTS[hovered] : CALLOUTS[morph < 0.35 ? 0 : morph < 0.7 ? 2 : 3];

  return (
    <section className="relative flex min-h-[calc(100vh-4rem)] items-center overflow-hidden border-b border-slate-200 bg-paper">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-grid opacity-80" />

      <div className="relative mx-auto grid w-full max-w-7xl items-center gap-8 px-6 py-8 lg:grid-cols-[0.88fr_1.12fr] lg:py-6">
        {/* LEFT: SHARP EDITORIAL COPY + MORPH SCRUBBER */}
        <div className="space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-ink-700 shadow-soft">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Database-to-Voice Agent Compiler
          </div>

          <h1 className="text-[40px] font-semibold leading-[1.03] tracking-[-0.035em] text-ink-900 sm:text-[50px] xl:text-[56px]">
            Your database,
            <br />
            now <span className="accent-word pr-1 text-[1.06em]">answers</span> the phone.
          </h1>

          <p className="max-w-md text-base leading-relaxed text-ink-700">
            Watch a live voice call dismantle into verified security layers—and assemble straight into a read-only database query, and back.
          </p>

          <div className="flex flex-wrap gap-3">
            <Link
              href="/app/connect"
              className="group inline-flex items-center gap-2 rounded-full bg-ink-900 px-6 py-3 text-sm font-semibold text-paper transition hover:bg-black"
            >
              Connect your database
              <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
            </Link>
            <Link
              href="/app"
              className="inline-flex items-center rounded-full border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-ink-900 transition hover:border-ink-900"
            >
              Open live console
            </Link>
          </div>

          {/* Interactive Dismantle / Morph Control */}
          <div className="max-w-md space-y-2.5 border-t border-slate-200 pt-5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono font-semibold uppercase tracking-wider text-ink-700">
                {morph < 0.3 ? "01 · Assembled Mic" : morph > 0.7 ? "03 · Formed Database" : "02 · Dismantled Pipeline"}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-ink-700 hover:border-ink-900"
                >
                  {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                  {playing ? "Pause" : "Animate"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setMorph(0.5);
                  }}
                  title="Hold dismantled view"
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-ink-700 hover:border-ink-900"
                >
                  <RotateCcw className="h-3 w-3" />
                  Explode
                </button>
              </div>
            </div>

            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(morph * 100)}
              onChange={(e) => {
                setPlaying(false);
                setMorph(Number(e.target.value) / 100);
              }}
              aria-label="Morph between Microphone and Database"
              className="h-1.5 w-full cursor-pointer accent-brand-600"
            />

            <div className="flex justify-between font-mono text-[10px] uppercase tracking-wider text-ink-500">
              <button type="button" onClick={() => { setPlaying(false); setMorph(0); }} className="hover:text-ink-900">
                Mic (Voice)
              </button>
              <button type="button" onClick={() => { setPlaying(false); setMorph(0.5); }} className="hover:text-brand-600">
                Dismantled Parts
              </button>
              <button type="button" onClick={() => { setPlaying(false); setMorph(1); }} className="hover:text-sky-700">
                Database (Data)
              </button>
            </div>
          </div>

          <p className="flex items-center gap-1.5 text-xs text-ink-500">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Read-only DB credentials enforced. Zero LLM-generated raw SQL.
          </p>
        </div>

        {/* RIGHT: FULL-HEIGHT ARCHITECTURAL SVG — MIC DISMANTLING INTO DATABASE */}
        <div className="relative flex flex-col items-center">
          <svg
            viewBox="0 0 760 520"
            className="h-auto w-full max-w-[760px] select-none"
            role="img"
            aria-label="Exploded architectural diagram of a microphone dismantling into security layers and forming a read-only database"
          >
            <defs>
              <pattern id="micMesh" width="8" height="8" patternUnits="userSpaceOnUse">
                <path d="M 0 4 L 8 4 M 4 0 L 4 8" stroke="#44403c" strokeWidth="0.9" opacity="0.45" />
              </pattern>
            </defs>

            {/* SUBTLE STAGE LABELS */}
            <text x="165" y="28" textAnchor="middle" className="fill-brand-700 font-mono text-[11px] font-semibold uppercase tracking-[0.18em]">
              01 · Voice Mic
            </text>
            <text x="380" y="28" textAnchor="middle" className="fill-ink-500 font-mono text-[11px] font-semibold uppercase tracking-[0.18em]">
              02 · Compiler & Firewall
            </text>
            <text x="595" y="28" textAnchor="middle" className="fill-sky-700 font-mono text-[11px] font-semibold uppercase tracking-[0.18em]">
              03 · Read-Only DB
            </text>

            {/* SOUNDWAVES ENTERING THE MIC */}
            <g opacity={micOpacity}>
              <path d="M 48 135 Q 24 165 48 195" fill="none" stroke="#c4410c" strokeWidth="2.2" strokeLinecap="round" className="flow-line" />
              <path d="M 30 120 Q 2 165 30 210" fill="none" stroke="#ea5a1f" strokeWidth="1.6" strokeLinecap="round" className="flow-line" />
              <text x="14" y="96" className="fill-brand-700 font-mono text-[10px] font-semibold">
                &quot;Where is ORD-4821?&quot;
              </text>
            </g>

            {/* ================= LEFT: DISMANTLING MICROPHONE HARDWARE ================= */}
            <g opacity={micOpacity}>
              {/* Part 1: Acoustic Mesh Grille Dome (lifts up as it dismantles) */}
              <g
                transform={`translate(0, ${-34 * explode})`}
                onMouseEnter={() => setHovered(0)}
                onMouseLeave={() => setHovered(null)}
                className="cursor-pointer transition-opacity"
              >
                <path
                  d="M 110 158 C 110 92, 220 92, 220 158 Z"
                  fill="#1c1917"
                  stroke={hovered === 0 ? "#c4410c" : "#1c1917"}
                  strokeWidth="2.5"
                />
                <path d="M 112 156 C 112 95, 218 95, 218 156 Z" fill="url(#micMesh)" />
                {/* Grille highlight */}
                <path d="M 128 138 C 134 112, 155 104, 175 104" fill="none" stroke="#faf9f6" strokeWidth="2" strokeLinecap="round" opacity="0.35" />
                {/* Callout line */}
                <line x1="165" y1="98" x2="165" y2="62" stroke="#c4410c" strokeWidth="1.2" strokeDasharray="3 3" />
                <circle cx="165" cy="62" r="3" fill="#c4410c" />
                <text x="174" y="60" className="fill-ink-900 text-[11px] font-semibold">Acoustic Grille</text>
                <text x="174" y="74" className="fill-ink-500 font-mono text-[9.5px]">8kHz Twilio Audio In</text>
              </g>

              {/* Part 2: Condenser Capsule + Identity Ring */}
              <g
                transform={`translate(0, ${-10 * explode})`}
                onMouseEnter={() => setHovered(1)}
                onMouseLeave={() => setHovered(null)}
                className="cursor-pointer"
              >
                <rect x="114" y="168" width="102" height="22" rx="11" fill="#c4410c" />
                <rect x="128" y="174" width="74" height="10" rx="5" fill="#faf9f6" opacity="0.25" />
                {/* Leader */}
                <line x1="114" y1="179" x2="62" y2="179" stroke="#ea5a1f" strokeWidth="1.2" strokeDasharray="3 3" />
                <circle cx="62" cy="179" r="3" fill="#ea5a1f" />
                <text x="12" y="162" className="fill-ink-900 text-[10.5px] font-semibold">Identity Gate</text>
                <text x="12" y="174" className="fill-ink-500 font-mono text-[9px]">Caller-ID / Last-4</text>
              </g>

              {/* Part 3: Internal Compiler PCB Chip (slides slightly forward toward bridge) */}
              <g
                transform={`translate(${22 * explode}, ${16 * explode})`}
                onMouseEnter={() => setHovered(2)}
                onMouseLeave={() => setHovered(null)}
                className="cursor-pointer"
              >
                <rect x="122" y="202" width="86" height="62" rx="10" fill="#292524" stroke="#c4410c" strokeWidth="1.8" />
                {/* Microchip pins */}
                {[0, 1, 2, 3].map((p) => (
                  <g key={p}>
                    <line x1={136 + p * 18} y1="196" x2={136 + p * 18} y2="202" stroke="#ea5a1f" strokeWidth="2.5" />
                    <line x1={136 + p * 18} y1="264" x2={136 + p * 18} y2="270" stroke="#ea5a1f" strokeWidth="2.5" />
                  </g>
                ))}
                <text x="165" y="229" textAnchor="middle" className="fill-paper font-mono text-[10px] font-semibold">
                  GEMINI LIVE
                </text>
                <text x="165" y="245" textAnchor="middle" className="fill-brand-300 font-mono text-[9px]">
                  ToolSpec JSON
                </text>
              </g>

              {/* Part 4: Mic Body Cylinder & Stand */}
              <g transform={`translate(0, ${40 * explode})`}>
                <path d="M 132 280 L 198 280 L 190 342 L 140 342 Z" fill="#44403c" />
                <rect x="159" y="342" width="12" height="32" fill="#78716c" />
                <ellipse cx="165" cy="380" rx="52" ry="11" fill="#1c1917" />
                <text x="165" y="408" textAnchor="middle" className="fill-ink-500 font-mono text-[9.5px]">
                  Microphone Body (Dismantled)
                </text>
              </g>
            </g>

            {/* ================= CENTER: ANIMATED VOICE -> SQL BRIDGE ================= */}
            <g>
              {/* Flowing signal curves from Mic layers to DB disks */}
              {[0, 1, 2, 3].map((i) => {
                const yL = 135 + i * 54 + (i - 1.5) * 18 * explode;
                const yR = 148 + i * 52 + (i - 1.5) * 14 * explode;
                const isOn = hovered === i;
                return (
                  <g key={i}>
                    <path
                      d={`M 232 ${yL} C 320 ${yL}, 420 ${yR}, 505 ${yR}`}
                      fill="none"
                      stroke={isOn ? "#c4410c" : i === 3 ? "#2a8c7e" : "#a8a29e"}
                      strokeWidth={isOn ? 2.6 : 1.6}
                      className="flow-line"
                    />
                    <circle cx="232" cy={yL} r="3.5" fill="#c4410c" />
                    <circle cx="505" cy={yR} r="3.5" fill="#2a8c7e" />
                  </g>
                );
              })}

              {/* Central Firewall Shield Node */}
              <g
                onMouseEnter={() => setHovered(2)}
                onMouseLeave={() => setHovered(null)}
                className="cursor-pointer"
              >
                <rect x="308" y="206" width="144" height="72" rx="16" fill="#1c1917" stroke="#c4410c" strokeWidth="1.5" />
                <text x="380" y="229" textAnchor="middle" className="fill-brand-300 font-mono text-[9.5px] font-semibold uppercase tracking-wider">
                  sqlglot Firewall
                </text>
                <text x="380" y="246" textAnchor="middle" className="fill-paper font-mono text-[10.5px]">
                  SELECT · LIMIT 1
                </text>
                <text x="380" y="263" textAnchor="middle" className="fill-slate-400 font-mono text-[9px]">
                  PII Masked · Audited
                </text>
              </g>
            </g>

            {/* ================= RIGHT: ASSEMBLING 3D DATABASE CYLINDER ================= */}
            <g opacity={dbOpacity}>
              {[
                { idx: 0, title: "nexora_reader", sub: "Read-Only Lock", fill: "#eff8f6", stroke: "#2a8c7e" },
                { idx: 1, title: "orders <-> shipments", sub: "Inferred Schema", fill: "#d7efea", stroke: "#1f7266" },
                { idx: 2, title: "track_order()", sub: "Bound Params", fill: "#eff8f6", stroke: "#2a8c7e" },
                { idx: 3, title: "status: Shipped", sub: "Grounded Row", fill: "#1c1917", stroke: "#c4410c", dark: true },
              ].map((disk) => {
                const baseY = 132 + disk.idx * 54 + (disk.idx - 1.5) * 18 * explode;
                const isOn = hovered === disk.idx;
                return (
                  <g
                    key={disk.idx}
                    onMouseEnter={() => setHovered(disk.idx)}
                    onMouseLeave={() => setHovered(null)}
                    className="cursor-pointer"
                  >
                    {/* Cylinder skirt */}
                    <path
                      d={`M 515 ${baseY} L 515 ${baseY + 28} A 80 18 0 0 0 675 ${baseY + 28} L 675 ${baseY} Z`}
                      fill={disk.fill}
                      stroke={isOn ? "#c4410c" : disk.stroke}
                      strokeWidth={isOn ? 2.4 : 1.6}
                    />
                    {/* Cylinder top ellipse */}
                    <ellipse
                      cx="595"
                      cy={baseY}
                      rx="80"
                      ry="18"
                      fill={disk.dark ? "#292524" : "#ffffff"}
                      stroke={isOn ? "#c4410c" : disk.stroke}
                      strokeWidth={isOn ? 2.4 : 1.6}
                    />
                    <text
                      x="595"
                      y={baseY + 4}
                      textAnchor="middle"
                      className={`font-mono text-[10px] font-semibold ${disk.dark ? "fill-paper" : "fill-ink-900"}`}
                    >
                      {disk.title}
                    </text>
                    <text
                      x="595"
                      y={baseY + 34}
                      textAnchor="middle"
                      className={`font-mono text-[8.5px] ${disk.dark ? "fill-brand-300" : "fill-sky-700"}`}
                    >
                      {disk.sub}
                    </text>

                    {/* Right-side architectural callout */}
                    <line x1="675" y1={baseY + 10} x2="696" y2={baseY + 10} stroke={disk.stroke} strokeWidth="1.2" strokeDasharray="2 2" />
                    <circle cx="696" cy={baseY + 10} r="2.5" fill={disk.stroke} />
                    <text x="703" y={baseY + 13} className="fill-ink-600 font-mono text-[9px]">
                      L0{disk.idx + 1}
                    </text>
                  </g>
                );
              })}

              {/* Return Voice Answer Arc */}
              <path
                d="M 595 365 C 595 450, 165 455, 165 422"
                fill="none"
                stroke="#2a8c7e"
                strokeWidth="1.8"
                className="flow-line"
              />
              <rect x="275" y="428" width="210" height="26" rx="13" fill="#eff8f6" stroke="#2a8c7e" strokeWidth="1.2" />
              <text x="380" y="445" textAnchor="middle" className="fill-sky-700 font-mono text-[10px] font-semibold">
                Spoken Reply: &quot;Arriving tomorrow&quot;
              </text>
            </g>

            {/* BOTTOM LIVE CALLOUT BAR INSIDE SVG */}
            <g transform="translate(80, 476)">
              <rect x="0" y="0" width="600" height="34" rx="17" fill="#ffffff" stroke="#e7e5e4" />
              <circle cx="20" cy="17" r="5" fill={activeInfo.color} />
              <text x="34" y="21" className="fill-ink-900 text-[11px] font-semibold">
                {activeInfo.part} ({activeInfo.role}):
              </text>
              <text x="275" y="21" className="fill-ink-600 font-mono text-[10.5px]">
                {activeInfo.detail}
              </text>
            </g>
          </svg>
        </div>
      </div>
    </section>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";

const STAGES = [
  {
    code: "01",
    title: "Voice Capture",
    sub: "Twilio 8kHz stream enters Gemini Live",
    spec: "Acoustic Grille -> Audio PCM",
  },
  {
    code: "02",
    title: "Caller & Schema Gate",
    sub: "Identity verified; tables linked without FKs",
    spec: "Caller-ID -> orders.cust_ref",
  },
  {
    code: "03",
    title: "sqlglot Firewall",
    sub: "Declarative ToolSpec only—never raw LLM SQL",
    spec: "SELECT · Allowlist · LIMIT 1",
  },
  {
    code: "04",
    title: "Read-Only Database",
    sub: "Engine blocks writes; grounded row spoken back",
    spec: "ROLE nexora_reader -> <1.2s reply",
  },
];

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export function Hero() {
  const track = useRef<HTMLElement>(null);
  const [progress, setProgress] = useState(0);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const target = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const cur = { x: 0, y: 0 };

    const onScroll = () => {
      const el = track.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const span = r.height - window.innerHeight;
      setProgress(span > 0 ? clamp(-r.top / span) : 0);
    };

    const onMove = (e: PointerEvent) => {
      if (reduced) return;
      target.current = {
        x: (e.clientX / window.innerWidth) * 2 - 1,
        y: (e.clientY / window.innerHeight) * 2 - 1,
      };
    };

    const loop = () => {
      cur.x += (target.current.x - cur.x) * 0.08;
      cur.y += (target.current.y - cur.y) * 0.08;
      setTilt((t) =>
        Math.abs(t.x - cur.x) + Math.abs(t.y - cur.y) > 0.001 ? { x: cur.x, y: cur.y } : t
      );
      raf = requestAnimationFrame(loop);
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    window.addEventListener("pointermove", onMove, { passive: true });
    if (!reduced) raf = requestAnimationFrame(loop);

    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  // Scroll-driven morph: 0 = Mic, 0.5 = Dismantled Parallax Layers, 1 = Database
  const focus = clamp(progress * 1.12) * 3;
  const activeStep = Math.min(3, Math.round(focus));
  const explode = Math.sin(progress * Math.PI); // peaks cleanly mid-scroll
  const micScale = 1 - progress * 0.14;
  const dbScale = 0.86 + progress * 0.14;

  const scrollToStage = (idx: number) => {
    const el = track.current;
    if (!el) return;
    const span = el.offsetHeight - window.innerHeight;
    const top = el.offsetTop + (idx / 3) * span;
    window.scrollTo({ top, behavior: "smooth" });
  };

  return (
    <section ref={track} className="relative border-b border-slate-200 bg-paper lg:h-[260vh]">
      <div className="relative overflow-hidden lg:sticky lg:top-0 lg:h-screen">
        {/* Parallax Depth Field */}
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            className="absolute inset-[-15%] bg-grid opacity-75"
            style={{
              transform: `translate3d(${tilt.x * -14}px, ${tilt.y * -14}px, 0) scale(${1 + progress * 0.08})`,
            }}
          />
          {/* Subtle architectural watermark numeral */}
          <span
            className="absolute right-[6%] top-[14%] hidden select-none font-display text-[240px] italic leading-none text-ink-900/[0.035] lg:block"
            style={{
              transform: `translate3d(${tilt.x * -24}px, ${tilt.y * -24 - progress * 40}px, 0)`,
            }}
          >
            0{activeStep + 1}
          </span>
        </div>

        {/* Main Viewport Grid */}
        <div className="relative mx-auto grid h-full max-w-7xl items-center gap-10 px-6 pb-10 pt-20 lg:grid-cols-[0.95fr_1.05fr] lg:pt-14">
          {/* LEFT: EDITORIAL COPY + SCROLL-LINKED RAIL */}
          <div className="relative z-10">
            <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-ink-700">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
              Database-to-Voice Agent Compiler
            </p>

            <h1
              className="mt-5 text-[40px] font-semibold leading-[1.03] tracking-[-0.035em] text-ink-900 sm:text-[52px] xl:text-[58px]"
              style={{ transform: `translate3d(0, ${-progress * 14}px, 0)` }}
            >
              Your database,
              <br />
              now <span className="accent-word pr-1 text-[1.06em]">answers</span> the phone.
            </h1>

            <p className="mt-4 max-w-lg text-base leading-relaxed text-ink-700 sm:text-lg">
              Scroll to watch a live voice call dismantle into verified security layers—and compile directly into a read-only database query.
            </p>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/app/connect"
                className="group inline-flex items-center justify-center gap-2 rounded-full bg-ink-900 px-6 py-3 text-sm font-semibold text-paper transition hover:bg-black"
              >
                Connect your database
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </Link>
              <Link
                href="/app/settings"
                className="inline-flex items-center justify-center rounded-full border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-ink-900 transition hover:border-ink-900"
              >
                Set permissions
              </Link>
            </div>

            {/* Scroll-linked 4-stage architectural rail */}
            <ol className="mt-8 hidden max-w-md space-y-1.5 lg:block">
              {STAGES.map((st, i) => {
                const on = i === activeStep;
                const local = clamp(focus - i + 1);
                return (
                  <li key={st.code}>
                    <button
                      type="button"
                      onClick={() => scrollToStage(i)}
                      className={`relative w-full pl-5 text-left transition-opacity duration-300 ${
                        i <= activeStep ? "opacity-100" : "opacity-40 hover:opacity-75"
                      }`}
                    >
                      <span className="absolute left-0 top-1.5 h-[calc(100%-6px)] w-px bg-slate-200">
                        <span className="block w-px bg-brand-600" style={{ height: `${local * 100}%` }} />
                      </span>
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="flex items-baseline gap-2 text-sm font-semibold text-ink-900">
                          <span className="font-mono text-[11px] text-ink-500">{st.code}</span>
                          {st.title}
                        </p>
                        <span className="font-mono text-[10.5px] text-ink-400">{st.spec}</span>
                      </div>
                      <p
                        className={`overflow-hidden text-xs leading-relaxed text-ink-600 transition-[max-height,opacity] duration-300 ${
                          on ? "max-h-12 pb-1.5 pt-0.5 opacity-100" : "max-h-0 opacity-0"
                        }`}
                      >
                        {st.sub}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ol>

            <p className="mt-6 flex items-center gap-1.5 text-xs text-ink-500">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Read-only database credentials enforced. Zero LLM-generated raw SQL.
            </p>
          </div>

          {/* RIGHT: PARALLAX ARCHITECTURAL MIC -> DISMANTLED -> DATABASE */}
          <div className="relative flex items-center justify-center">
            <div
              className="relative w-full max-w-[600px]"
              style={{
                transform: `perspective(1200px) rotateY(${tilt.x * 4}deg) rotateX(${tilt.y * -4}deg)`,
              }}
            >
              <svg
                viewBox="0 0 600 500"
                className="h-auto w-full select-none"
                role="img"
                aria-label="Scroll-parallax architectural illustration showing a microphone dismantling into security layers and forming a read-only database"
              >
                <defs>
                  <pattern id="fineGrid" width="7" height="7" patternUnits="userSpaceOnUse">
                    <path d="M 0 3.5 L 7 3.5 M 3.5 0 L 3.5 7" stroke="#1c1917" strokeWidth="0.6" opacity="0.22" />
                  </pattern>
                </defs>

                {/* Parallax Ambient Depth Rings */}
                <g
                  transform={`translate(${tilt.x * -10}, ${tilt.y * -10})`}
                  opacity={0.55}
                >
                  <circle cx="300" cy="250" r={175 + explode * 32} fill="none" stroke="#e7e5e4" strokeWidth="1" strokeDasharray="3 5" />
                  <circle cx="300" cy="250" r={120 + explode * 18} fill="none" stroke="#e7e5e4" strokeWidth="1" />
                </g>

                {/* ============ MICROPHONE ASSEMBLY (Dismantles & Shifts Left on Scroll) ============ */}
                <g
                  transform={`translate(${-progress * 115 + tilt.x * 8}, ${tilt.y * 6}) scale(${micScale})`}
                  opacity={1 - progress * 0.45}
                >
                  {/* 01: Acoustic Dome */}
                  <g transform={`translate(0, ${-58 * explode})`}>
                    <path d="M 245 162 C 245 96, 355 96, 355 162 Z" fill="#faf9f6" stroke="#1c1917" strokeWidth="1.6" />
                    <path d="M 248 160 C 248 100, 352 100, 352 160 Z" fill="url(#fineGrid)" />
                    <path d="M 262 142 C 268 116, 286 108, 305 108" fill="none" stroke="#c4410c" strokeWidth="1.4" strokeLinecap="round" />
                    {/* Architectural callout */}
                    <line x1="348" y1="120" x2="404" y2="96" stroke="#c4410c" strokeWidth="1" strokeDasharray="2 3" />
                    <circle cx="404" cy="96" r="2.5" fill="#c4410c" />
                    <text x="412" y="99" className="fill-ink-900 font-mono text-[10px] font-medium">
                      01 · Voice Stream
                    </text>
                  </g>

                  {/* 02: Identity Collar */}
                  <g transform={`translate(${-16 * explode}, ${-18 * explode})`}>
                    <rect x="249" y="172" width="102" height="18" rx="9" fill="#c4410c" />
                    <rect x="262" y="177" width="76" height="8" rx="4" fill="#faf9f6" opacity="0.28" />
                    <line x1="249" y1="181" x2="188" y2="181" stroke="#c4410c" strokeWidth="1" strokeDasharray="2 3" />
                    <circle cx="188" cy="181" r="2.5" fill="#c4410c" />
                    <text x="180" y="184" textAnchor="end" className="fill-ink-700 font-mono text-[10px]">
                      02 · Identity Gate
                    </text>
                  </g>

                  {/* 03: ToolSpec Core PCB */}
                  <g transform={`translate(${18 * explode}, ${20 * explode})`}>
                    <rect x="256" y="202" width="88" height="54" rx="8" fill="#1c1917" stroke="#c4410c" strokeWidth="1.2" />
                    {[0, 1, 2, 3].map((p) => (
                      <g key={p}>
                        <line x1={270 + p * 20} y1="196" x2={270 + p * 20} y2="202" stroke="#c4410c" strokeWidth="1.8" />
                        <line x1={270 + p * 20} y1="256" x2={270 + p * 20} y2="262" stroke="#c4410c" strokeWidth="1.8" />
                      </g>
                    ))}
                    <text x="300" y="227" textAnchor="middle" className="fill-paper font-mono text-[9.5px] font-semibold">
                      TOOLSPEC
                    </text>
                    <text x="300" y="241" textAnchor="middle" className="fill-brand-300 font-mono text-[8.5px]">
                      sqlglot · LIMIT 1
                    </text>
                  </g>

                  {/* 04: Mic Chassis & Stand */}
                  <g transform={`translate(0, ${58 * explode})`}>
                    <path d="M 266 270 L 334 270 L 326 326 L 274 326 Z" fill="#f5f5f4" stroke="#1c1917" strokeWidth="1.4" />
                    <line x1="300" y1="326" x2="300" y2="362" stroke="#1c1917" strokeWidth="2" />
                    <ellipse cx="300" cy="366" rx="48" ry="10" fill="none" stroke="#1c1917" strokeWidth="1.5" />
                  </g>
                </g>

                {/* ============ PARALLAX SIGNAL THREADS (Appear Mid-Scroll) ============ */}
                <g opacity={Math.max(0.15, explode)}>
                  {[0, 1, 2, 3].map((i) => {
                    const y = 148 + i * 56;
                    const xStart = 215 - progress * 25;
                    const xEnd = 385 + (1 - progress) * 25;
                    return (
                      <path
                        key={i}
                        d={`M ${xStart} ${y} C 280 ${y - 12 * explode}, 320 ${y + 12 * explode}, ${xEnd} ${y}`}
                        fill="none"
                        stroke={i === activeStep ? "#c4410c" : "#d6d3d1"}
                        strokeWidth={i === activeStep ? 1.8 : 1.1}
                        className="flow-line"
                      />
                    );
                  })}
                </g>

                {/* ============ DATABASE CYLINDER (Assembles on Right as You Scroll) ============ */}
                <g
                  transform={`translate(${(1 - progress) * 115 + tilt.x * -10}, ${tilt.y * -6}) scale(${dbScale})`}
                  opacity={0.25 + progress * 0.75}
                >
                  {[
                    { idx: 0, label: "nexora_reader", tag: "Read-Only", stroke: "#2a8c7e", fill: "#faf9f6" },
                    { idx: 1, label: "orders <-> shipments", tag: "Inferred", stroke: "#1f7266", fill: "#eff8f6" },
                    { idx: 2, label: "track_order()", tag: "Bound SQL", stroke: "#2a8c7e", fill: "#faf9f6" },
                    { idx: 3, label: "status: Shipped", tag: "Grounded", stroke: "#c4410c", fill: "#1c1917", dark: true },
                  ].map((disk) => {
                    const y = 136 + disk.idx * 56 + (disk.idx - 1.5) * 28 * explode;
                    const isOn = activeStep === disk.idx;
                    return (
                      <g key={disk.idx}>
                        <path
                          d={`M 232 ${y} L 232 ${y + 26} A 68 16 0 0 0 368 ${y + 26} L 368 ${y} Z`}
                          fill={disk.fill}
                          stroke={isOn ? "#c4410c" : disk.stroke}
                          strokeWidth={isOn ? 1.8 : 1.3}
                        />
                        <ellipse
                          cx="300"
                          cy={y}
                          rx="68"
                          ry="16"
                          fill={disk.dark ? "#292524" : "#ffffff"}
                          stroke={isOn ? "#c4410c" : disk.stroke}
                          strokeWidth={isOn ? 1.8 : 1.3}
                        />
                        <text
                          x="300"
                          y={y + 4}
                          textAnchor="middle"
                          className={`font-mono text-[9.5px] font-semibold ${disk.dark ? "fill-paper" : "fill-ink-900"}`}
                        >
                          {disk.label}
                        </text>
                        <text
                          x="382"
                          y={y + 12}
                          className="fill-ink-500 font-mono text-[9px]"
                        >
                          {disk.tag}
                        </text>
                      </g>
                    );
                  })}
                </g>
              </svg>

              {/* Scroll cue */}
              <p
                className="mt-2 hidden items-center justify-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.18em] text-ink-500 transition-opacity duration-500 lg:flex"
                style={{ opacity: progress > 0.15 ? 0 : 1 }}
              >
                <span className="relative block h-5 w-3 rounded-full border border-ink-300">
                  <span className="scroll-cue absolute left-1/2 top-1 h-1.5 w-0.5 -translate-x-1/2 rounded-full bg-ink-500" />
                </span>
                scroll to dismantle & compile
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

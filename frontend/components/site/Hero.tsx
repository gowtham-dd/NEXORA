"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Database, Mic, ShieldCheck, Sparkles, Terminal } from "lucide-react";

const STAGES = [
  {
    code: "01",
    title: "Listen & Stream",
    desc: "Caller speaks naturally. Twilio streams 8kHz audio into Gemini Live.",
    badge: "Twilio -> Gemini Live",
    cardLeft: { icon: Mic, label: "Caller Voice", value: "\"Where is order ORD-4821?\"" },
    cardRight: { icon: Sparkles, label: "Intent", value: "track_order · Live Audio" },
    robotPos: { x: 0, y: 0, rot: -2, scale: 1 },
  },
  {
    code: "02",
    title: "Verify & Map Schema",
    desc: "Caller-ID or last-4 digits are verified before any personal record is touched.",
    badge: "PII Masked · No FKs needed",
    cardLeft: { icon: ShieldCheck, label: "Caller Gate", value: "Verified · +91 •••• 0001" },
    cardRight: { icon: Database, label: "Inferred Link", value: "orders.cust_ref -> customers" },
    robotPos: { x: 24, y: -10, rot: 2, scale: 1.04 },
  },
  {
    code: "03",
    title: "sqlglot Query Firewall",
    desc: "The agent calls a human-approved ToolSpec—never raw LLM-generated SQL.",
    badge: "SELECT only · LIMIT 1",
    cardLeft: { icon: Terminal, label: "ToolSpec Call", value: "track_order(ORD-4821)" },
    cardRight: { icon: ShieldCheck, label: "Read-Only DB", value: "ROLE nexora_reader · 41ms" },
    robotPos: { x: -20, y: -16, rot: -3, scale: 1.07 },
  },
  {
    code: "04",
    title: "Speak Grounded Answer",
    desc: "Only allowlisted fields return. The agent speaks the verified fact in under 1.2s.",
    badge: "Audited · <1.2s turn",
    cardLeft: { icon: Database, label: "Verified Row", value: "{ status: 'Shipped', eta: '1d' }" },
    cardRight: { icon: Mic, label: "Agent Reply", value: "\"With BlueDart, arrives tomorrow.\"" },
    robotPos: { x: 10, y: -6, rot: 1, scale: 1.02 },
  },
];

const WAVE_BARS = [
  14, 28, 18, 42, 65, 34, 82, 52, 95, 44, 72, 100, 58, 86, 38, 92, 48, 76, 62, 32, 84, 46, 68, 26, 54, 20, 36, 16,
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

  const focus = clamp(progress * 1.15) * 3;
  const activeIdx = Math.min(3, Math.round(focus));
  const stage = STAGES[activeIdx];
  const LeftIcon = stage.cardLeft.icon;
  const RightIcon = stage.cardRight.icon;

  const scrollToStage = (idx: number) => {
    const el = track.current;
    if (!el) return;
    const span = el.offsetHeight - window.innerHeight;
    window.scrollTo({ top: el.offsetTop + (idx / 3) * span, behavior: "smooth" });
  };

  return (
    <section ref={track} className="relative bg-[#090b0d] text-white lg:h-[260vh]">
      <div className="relative overflow-hidden lg:sticky lg:top-0 lg:h-screen">
        {/* Ambient Radial Glow & Dot Matrix */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(circle at 64% 48%, rgba(45, 212, 191, 0.14), transparent 46%), radial-gradient(circle at 22% 28%, rgba(163, 230, 53, 0.08), transparent 40%)",
          }}
        />
        <div
          aria-hidden
          className="bg-dots pointer-events-none absolute inset-0 opacity-40"
          style={{ transform: `translate3d(${tilt.x * -10}px, ${tilt.y * -10}px, 0)` }}
        />

        {/* Full-Width Animated Audio Waveform Backdrop */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 items-center justify-center gap-2 px-6 opacity-35"
          style={{ transform: `translate3d(${tilt.x * -18}px, calc(-50% + ${tilt.y * -8}px), 0)` }}
        >
          {WAVE_BARS.map((h, i) => {
            const boost = 0.65 + 0.5 * Math.sin(progress * Math.PI * 3 + i * 0.55);
            return (
              <span
                key={i}
                className="w-1.5 rounded-full bg-teal-400/70 transition-all duration-300 sm:w-2"
                style={{ height: `${Math.round(h * 1.45 * boost)}px` }}
              />
            );
          })}
        </div>

        {/* Main Content Grid */}
        <div className="relative mx-auto grid h-full max-w-7xl items-center gap-8 px-6 pb-10 pt-24 lg:grid-cols-[0.95fr_1.05fr] lg:pt-14">
          {/* LEFT: EDITORIAL COPY + SCROLL RAIL */}
          <div className="relative z-10 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-teal-300 backdrop-blur-sm">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#a3e635]" />
              AI Voice Agent · Database Compiler
            </div>

            <h1 className="text-[40px] font-semibold leading-[1.02] tracking-[-0.035em] text-white sm:text-[54px] xl:text-[60px]">
              Your database,
              <br />
              now <span className="font-display italic font-normal text-[#a3e635]">answers</span> the phone.
            </h1>

            <p className="max-w-md text-base leading-relaxed text-slate-300">
              Scroll to watch the NEXORA voice agent listen to a caller, verify identity, query your read-only database through a sqlglot firewall, and speak back a grounded answer.
            </p>

            <div className="flex flex-wrap gap-3">
              <Link
                href="/app/connect"
                className="group inline-flex items-center gap-2 rounded-full bg-[#a3e635] px-6 py-3 text-sm font-semibold text-[#090b0d] transition hover:bg-[#bef264]"
              >
                Connect your database
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </Link>
              <Link
                href="/app"
                className="inline-flex items-center rounded-full border border-white/20 bg-white/5 px-6 py-3 text-sm font-semibold text-white backdrop-blur-sm transition hover:border-white/50"
              >
                Open live console
              </Link>
            </div>

            {/* Interactive 4-Stage Scroll Rail */}
            <ol className="hidden max-w-md space-y-1.5 pt-2 lg:block">
              {STAGES.map((st, i) => {
                const on = i === activeIdx;
                const local = clamp(focus - i + 1);
                return (
                  <li key={st.code}>
                    <button
                      type="button"
                      onClick={() => scrollToStage(i)}
                      className={`relative w-full pl-5 text-left transition-opacity duration-300 ${
                        i <= activeIdx ? "opacity-100" : "opacity-40 hover:opacity-75"
                      }`}
                    >
                      <span className="absolute left-0 top-1.5 h-[calc(100%-6px)] w-px bg-white/15">
                        <span className="block w-px bg-[#a3e635]" style={{ height: `${local * 100}%` }} />
                      </span>
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="flex items-baseline gap-2 text-sm font-semibold text-white">
                          <span className="font-mono text-[11px] text-teal-400">{st.code}</span>
                          {st.title}
                        </p>
                        <span className="font-mono text-[10px] text-slate-400">{st.badge}</span>
                      </div>
                      <p
                        className={`overflow-hidden text-xs leading-relaxed text-slate-300 transition-[max-height,opacity] duration-300 ${
                          on ? "max-h-12 pb-1.5 pt-0.5 opacity-100" : "max-h-0 opacity-0"
                        }`}
                      >
                        {st.desc}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* RIGHT: 3D VOICE AGENT ROBOT + FLOATING HOLOGRAPHIC PARALLAX CARDS */}
          <div className="relative flex min-h-[420px] items-center justify-center lg:min-h-[540px]">
            {/* Glowing Floor Halo */}
            <div
              aria-hidden
              className="pointer-events-none absolute bottom-6 h-20 w-72 rounded-full bg-teal-400/20 blur-2xl"
              style={{ transform: `translate3d(${stage.robotPos.x * 0.5}px, 0, 0) scale(${stage.robotPos.scale})` }}
            />

            {/* Moving 3D Robot */}
            <div
              className="relative z-10 w-[300px] transition-transform duration-500 ease-out sm:w-[370px] lg:w-[430px]"
              style={{
                transform: `translate3d(${stage.robotPos.x + tilt.x * 16}px, ${stage.robotPos.y + tilt.y * 12}px, 0) rotate(${stage.robotPos.rot + tilt.x * 2}deg) scale(${stage.robotPos.scale})`,
              }}
            >
              <img
                src="/hero-agent.jpg"
                alt="NEXORA AI Voice Agent Robot"
                className="h-auto w-full select-none object-contain [mask-image:radial-gradient(ellipse_at_center,black_54%,transparent_82%)]"
              />
            </div>

            {/* Floating Holographic Card — Left */}
            <div
              className="absolute left-0 top-12 z-20 max-w-[220px] rounded-2xl border border-teal-400/30 bg-[#0f171a]/80 p-3.5 backdrop-blur-md transition-all duration-500 sm:left-2 lg:-left-4 lg:top-20"
              style={{
                transform: `translate3d(${tilt.x * -20}px, ${tilt.y * -14 - progress * 24}px, 0)`,
                boxShadow: "0 12px 36px -12px rgba(45, 212, 191, 0.25)",
              }}
            >
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-teal-300">
                <LeftIcon className="h-3.5 w-3.5" />
                {stage.cardLeft.label}
              </div>
              <p className="mt-1.5 font-mono text-xs text-white">{stage.cardLeft.value}</p>
            </div>

            {/* Floating Holographic Card — Right */}
            <div
              className="absolute bottom-14 right-0 z-20 max-w-[235px] rounded-2xl border border-[#a3e635]/35 bg-[#0f171a]/80 p-3.5 backdrop-blur-md transition-all duration-500 sm:right-2 lg:bottom-20"
              style={{
                transform: `translate3d(${tilt.x * 22}px, ${tilt.y * 16 + progress * 16}px, 0)`,
                boxShadow: "0 12px 36px -12px rgba(163, 230, 53, 0.22)",
              }}
            >
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#a3e635]">
                <RightIcon className="h-3.5 w-3.5" />
                {stage.cardRight.label}
              </div>
              <p className="mt-1.5 font-mono text-xs text-white">{stage.cardRight.value}</p>
            </div>

            {/* Scroll Cue */}
            <p
              className="absolute bottom-0 left-1/2 hidden -translate-x-1/2 items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.18em] text-slate-400 transition-opacity duration-500 lg:flex"
              style={{ opacity: progress > 0.2 ? 0 : 1 }}
            >
              <span className="relative block h-5 w-3 rounded-full border border-white/25">
                <span className="scroll-cue absolute left-1/2 top-1 h-1.5 w-0.5 -translate-x-1/2 rounded-full bg-[#a3e635]" />
              </span>
              scroll to animate agent
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

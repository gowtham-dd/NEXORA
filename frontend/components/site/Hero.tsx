"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";

const STAGES = [
  {
    code: "01",
    title: "Listen & Fly to DB",
    desc: "Caller speaks naturally. The voice agent picks up the query and glides to your read-only database.",
    tag: "Twilio -> Gemini Live",
  },
  {
    code: "02",
    title: "Toss Unsafe Writes",
    desc: "Any write or delete request is rejected by the engine and tossed aside.",
    tag: "sqlglot Firewall",
  },
  {
    code: "03",
    title: "Fetch Verified Row",
    desc: "The agent lifts only the allowlisted, PII-masked record (LIMIT 1).",
    tag: "ROLE nexora_reader",
  },
  {
    code: "04",
    title: "Deliver Grounded Answer",
    desc: "It returns with the verified data cube and speaks the answer in under 1.2s.",
    tag: "Grounded · Audited",
  },
];

const FRAME_COUNT = 96;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const frameUrl = (idx: number) => `/hero-frames/frame_${String(idx + 1).padStart(3, "0")}.webp`;

export function Hero() {
  const track = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imagesRef = useRef<(HTMLImageElement | null)[]>([]);
  const [progress, setProgress] = useState(0);
  const [loadedCount, setLoadedCount] = useState(0);

  // Preload all 96 WebP frames into memory for zero-lag scroll scrubbing
  useEffect(() => {
    let cancelled = false;
    const imgs: (HTMLImageElement | null)[] = new Array(FRAME_COUNT).fill(null);
    imagesRef.current = imgs;

    for (let i = 0; i < FRAME_COUNT; i++) {
      const img = new Image();
      img.src = frameUrl(i);
      img.onload = () => {
        if (cancelled) return;
        imgs[i] = img;
        setLoadedCount((c) => c + 1);
      };
    }
    return () => {
      cancelled = true;
    };
  }, []);

  // Track scroll progress within the sticky 320vh section
  useEffect(() => {
    const onScroll = () => {
      const el = track.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const span = r.height - window.innerHeight;
      setProgress(span > 0 ? clamp(-r.top / span) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  // Draw the nearest loaded frame onto the high-DPI canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const targetIdx = Math.min(FRAME_COUNT - 1, Math.max(0, Math.round(progress * (FRAME_COUNT - 1))));
    const imgs = imagesRef.current;

    // Pick exact frame or nearest already-loaded frame
    let img = imgs[targetIdx];
    if (!img) {
      for (let d = 1; d < FRAME_COUNT; d++) {
        if (targetIdx - d >= 0 && imgs[targetIdx - d]) {
          img = imgs[targetIdx - d];
          break;
        }
        if (targetIdx + d < FRAME_COUNT && imgs[targetIdx + d]) {
          img = imgs[targetIdx + d];
          break;
        }
      }
    }
    if (!img) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    // Draw image cleanly centered with cover-fit inside the frame
    const scale = Math.max(rect.width / img.naturalWidth, rect.height / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    const dx = (rect.width - dw) / 2;
    const dy = (rect.height - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);
  }, [progress, loadedCount]);

  const activeIdx = Math.min(3, Math.floor(progress * 3.99));

  const scrollToStage = (idx: number) => {
    const el = track.current;
    if (!el) return;
    const span = el.offsetHeight - window.innerHeight;
    window.scrollTo({ top: el.offsetTop + (idx / 3) * span, behavior: "smooth" });
  };

  return (
    <section
      ref={track}
      className="relative border-b border-slate-200 lg:h-[320vh]"
      style={{
        background: "linear-gradient(180deg, #dcd7cd 0%, #dcd7cd 84%, #faf9f6 100%)",
      }}
    >
      <div className="relative overflow-hidden lg:sticky lg:top-0 lg:h-screen">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background: "radial-gradient(ellipse 65% 60% at 68% 50%, #e1dcd2 0%, #dcd7cd 60%, transparent 100%)",
          }}
        />

        <div className="relative mx-auto grid h-full max-w-7xl items-center gap-8 px-6 pb-10 pt-20 lg:grid-cols-[0.86fr_1.14fr] lg:pt-14">
          {/* LEFT: WARM PAPER EDITORIAL COPY + SCROLL RAIL */}
          <div className="relative z-10 space-y-6">
            <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-ink-700 shadow-soft">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
              Database-to-Voice Agent Compiler
            </p>

            <h1 className="text-[40px] font-semibold leading-[1.03] tracking-[-0.035em] text-ink-900 sm:text-[52px] xl:text-[58px]">
              Your database,
              <br />
              now <span className="accent-word pr-1 text-[1.06em]">answers</span> the phone.
            </h1>

            <p className="max-w-md text-base leading-relaxed text-ink-700">
              Scroll to watch the NEXORA voice bot fly to your database, toss out unsafe writes, fetch the verified row, and speak the answer back to your caller.
            </p>

            <div className="flex flex-col gap-3 sm:flex-row">
              <Link
                href="/app/connect"
                className="group inline-flex items-center justify-center gap-2 rounded-full bg-ink-900 px-6 py-3 text-sm font-semibold text-paper transition hover:bg-black"
              >
                Connect your database
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </Link>
              <Link
                href="/app"
                className="inline-flex items-center justify-center rounded-full border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-ink-900 transition hover:border-ink-900"
              >
                Open live console
              </Link>
            </div>

            <ol className="hidden max-w-md space-y-1.5 pt-2 lg:block">
              {STAGES.map((st, i) => {
                const on = i === activeIdx;
                return (
                  <li key={st.code}>
                    <button
                      type="button"
                      onClick={() => scrollToStage(i)}
                      className={`relative w-full pl-5 text-left transition-opacity duration-200 ${
                        i <= activeIdx ? "opacity-100" : "opacity-40 hover:opacity-75"
                      }`}
                    >
                      <span className="absolute left-0 top-1.5 h-[calc(100%-6px)] w-px bg-slate-200">
                        <span className="block w-px bg-brand-600" style={{ height: on || i < activeIdx ? "100%" : "0%" }} />
                      </span>
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="flex items-baseline gap-2 text-sm font-semibold text-ink-900">
                          <span className="font-mono text-[11px] text-brand-600">{st.code}</span>
                          {st.title}
                        </p>
                        <span className="font-mono text-[10px] text-ink-400">{st.tag}</span>
                      </div>
                      <p
                        className={`overflow-hidden text-xs leading-relaxed text-ink-600 transition-[max-height,opacity] duration-300 ${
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

            <p className="flex items-center gap-1.5 text-xs text-ink-500">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Read-only database user enforced. Writes are blocked by the DB engine.
            </p>
          </div>

          {/* RIGHT: SCROLL-SCRUBBED VIDEO FRAME CANVAS (EXACT #dcd7cd STUDIO BLEND) */}
          <div className="relative flex flex-col items-center">
            <div className="relative w-full">
              <canvas
                ref={canvasRef}
                className="aspect-video w-full"
                style={{
                  maskImage: "radial-gradient(ellipse 48% 46% at 50% 50%, black 48%, rgba(0,0,0,0.5) 76%, transparent 98%)",
                  WebkitMaskImage: "radial-gradient(ellipse 48% 46% at 50% 50%, black 48%, rgba(0,0,0,0.5) 76%, transparent 98%)",
                }}
                aria-label="Scroll-scrubbed animation of the NEXORA flying bot interacting with your database"
              />
            </div>

            <div className="mt-3 flex items-center gap-3">
              <p
                className="hidden items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.18em] text-ink-500 transition-opacity duration-500 lg:flex"
                style={{ opacity: progress > 0.12 ? 0 : 1 }}
              >
                <span className="relative block h-5 w-3 rounded-full border border-ink-300">
                  <span className="scroll-cue absolute left-1/2 top-1 h-1.5 w-0.5 -translate-x-1/2 rounded-full bg-brand-600" />
                </span>
                scroll to scrub animation
              </p>
              {loadedCount < FRAME_COUNT && (
                <span className="font-mono text-[10px] text-ink-400">
                  loading frames {Math.round((loadedCount / FRAME_COUNT) * 100)}%
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

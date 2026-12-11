"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";

const STAGES = [
  {
    code: "01",
    title: "Listen & Walk to DB",
    desc: "Caller asks a question. The voice agent walks to your read-only database.",
    tag: "Twilio -> Gemini Live",
  },
  {
    code: "02",
    title: "Toss Unsafe Writes",
    desc: "Any write/delete request is rejected by the engine and tossed aside.",
    tag: "sqlglot Firewall",
  },
  {
    code: "03",
    title: "Fetch Verified Row",
    desc: "The agent picks up only the allowlisted, PII-masked record (LIMIT 1).",
    tag: "ROLE nexora_reader",
  },
  {
    code: "04",
    title: "Deliver Grounded Answer",
    desc: "It brings the verified data back and speaks the answer in under 1.2s.",
    tag: "Grounded · Audited",
  },
];

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp(t);
const ease = (t: number) => {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawScene(ctx: CanvasRenderingContext2D, w: number, h: number, p: number) {
  ctx.clearRect(0, 0, w, h);

  const floorY = h * 0.78;
  const callerX = w * 0.16;
  const dbX = w * 0.79;

  // Subtle floor baseline
  ctx.strokeStyle = "#e7e5e4";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(w * 0.06, floorY);
  ctx.lineTo(w * 0.94, floorY);
  ctx.stroke();

  // Left Station: Caller Microphone Pedestal
  ctx.save();
  ctx.fillStyle = "#f5f5f4";
  ctx.strokeStyle = "#d6d3d1";
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, callerX - 34, floorY - 12, 68, 12, 6);
  ctx.fill();
  ctx.stroke();

  // Soundwave arcs at caller station (strong at start & end)
  const waveAlpha = p < 0.25 ? 1 - p * 2.5 : p > 0.78 ? (p - 0.78) * 4.5 : 0.15;
  ctx.strokeStyle = `rgba(196, 65, 12, ${clamp(waveAlpha, 0.12, 0.9)})`;
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const r = 18 + i * 11;
    ctx.beginPath();
    ctx.arc(callerX, floorY - 72, r, -Math.PI * 0.35, Math.PI * 0.35);
    ctx.stroke();
  }
  ctx.restore();

  // Right Station: 3D Read-Only Database Cylinder + Sliding Drawer
  const drawerOpen =
    p < 0.22 ? 0 : p < 0.35 ? ease((p - 0.22) / 0.13) : p < 0.72 ? 1 : 1 - ease((p - 0.72) / 0.1);

  ctx.save();
  const dbW = 104;
  const dbH = 128;
  const dbTop = floorY - dbH;

  // DB floor shadow
  ctx.fillStyle = "rgba(28, 25, 23, 0.06)";
  ctx.beginPath();
  ctx.ellipse(dbX, floorY + 3, 62, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // DB cylinder body
  ctx.fillStyle = "#eff8f6";
  ctx.strokeStyle = "#2a8c7e";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(dbX - dbW / 2, dbTop + 18);
  ctx.lineTo(dbX - dbW / 2, floorY - 14);
  ctx.ellipse(dbX, floorY - 14, dbW / 2, 16, 0, Math.PI, 0, true);
  ctx.lineTo(dbX + dbW / 2, dbTop + 18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // DB middle rings
  for (let i = 1; i <= 2; i++) {
    ctx.beginPath();
    ctx.ellipse(dbX, dbTop + 18 + i * 32, dbW / 2, 14, 0, 0, Math.PI);
    ctx.strokeStyle = "rgba(42, 140, 126, 0.35)";
    ctx.stroke();
  }

  // DB top ellipse
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#2a8c7e";
  ctx.beginPath();
  ctx.ellipse(dbX, dbTop + 18, dbW / 2, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#1f7266";
  ctx.font = "600 10px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.fillText("READ-ONLY DB", dbX, dbTop + 21);

  // Sliding Drawer on left side of DB
  if (drawerOpen > 0.02) {
    const dx = dbX - dbW / 2 - 44 * drawerOpen;
    const dy = floorY - 62;
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#2a8c7e";
    ctx.lineWidth = 1.8;
    drawRoundedRect(ctx, dx, dy, 48, 28, 6);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // ================= UNSAFE WRITE BOX (GETS TOSSED AWAY!) =================
  // Visible in DB drawer 0.25..0.38, tossed in parabolic arc 0.38..0.58
  if (p >= 0.25 && p <= 0.62) {
    ctx.save();
    let bx = dbX - 72;
    let by = floorY - 78;
    let rot = 0;
    let alpha = 1;

    if (p > 0.38) {
      const t = clamp((p - 0.38) / 0.22);
      bx = lerp(dbX - 72, w * 0.96, t);
      by = floorY - 78 - Math.sin(t * Math.PI) * 140 + t * 60;
      rot = t * Math.PI * 2.4;
      alpha = 1 - Math.max(0, (t - 0.65) / 0.35);
    }

    ctx.globalAlpha = alpha;
    ctx.translate(bx, by);
    ctx.rotate(rot);
    ctx.fillStyle = "#ffe4e6";
    ctx.strokeStyle = "#e11d48";
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, -17, -17, 34, 34, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#be123c";
    ctx.font = "700 8.5px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.fillText("WRITE", 0, -1);
    ctx.fillText("DENY", 0, 9);
    ctx.restore();
  }

  // ================= ROBOT POSITION, STRIDE & CARRYING STATE =================
  // 0.00..0.28: walks callerX -> dbX - 110
  // 0.28..0.70: stands at dbX - 110 (tosses red box, picks up teal cube)
  // 0.70..0.95: walks back to callerX + 55 carrying teal cube
  let rx = callerX + 55;
  let facing = 1; // 1 = right, -1 = left
  let walkCycle = 0;

  if (p < 0.28) {
    const t = ease(p / 0.28);
    rx = lerp(callerX + 55, dbX - 108, t);
    facing = 1;
    walkCycle = Math.sin(p * 42);
  } else if (p < 0.7) {
    rx = dbX - 108;
    facing = 1;
    walkCycle = 0;
  } else if (p < 0.94) {
    const t = ease((p - 0.7) / 0.24);
    rx = lerp(dbX - 108, callerX + 55, t);
    facing = -1;
    walkCycle = Math.sin(p * 42);
  } else {
    rx = callerX + 55;
    facing = -1;
    walkCycle = 0;
  }

  const carryingCube = p >= 0.62;
  const tossArmLift = p >= 0.35 && p <= 0.48 ? Math.sin(((p - 0.35) / 0.13) * Math.PI) : 0;
  const bob = Math.abs(walkCycle) * -4;
  const ry = floorY + bob;

  // Robot Shadow
  ctx.fillStyle = "rgba(28, 25, 23, 0.09)";
  ctx.beginPath();
  ctx.ellipse(rx, floorY + 3, 28, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Draw Articulated Robot
  ctx.save();
  ctx.translate(rx, ry);

  // Legs
  ctx.strokeStyle = "#1c1917";
  ctx.lineWidth = 5.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-9, -24);
  ctx.lineTo(-9 + walkCycle * 9, -4);
  ctx.moveTo(9, -24);
  ctx.lineTo(9 - walkCycle * 9, -4);
  ctx.stroke();

  // Torso
  ctx.fillStyle = "#292524";
  ctx.strokeStyle = "#1c1917";
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, -20, -64, 40, 42, 12);
  ctx.fill();
  ctx.stroke();

  // Chest core badge
  ctx.fillStyle = carryingCube ? "#2a8c7e" : "#c4410c";
  ctx.beginPath();
  ctx.arc(0, -43, 5, 0, Math.PI * 2);
  ctx.fill();

  // Head
  ctx.fillStyle = "#faf9f6";
  ctx.strokeStyle = "#1c1917";
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, -24, -108, 48, 38, 14);
  ctx.fill();
  ctx.stroke();

  // Studio Headphones
  ctx.strokeStyle = "#c4410c";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, -90, 26, Math.PI, 0);
  ctx.stroke();
  ctx.fillStyle = "#c4410c";
  drawRoundedRect(ctx, -29, -96, 8, 18, 4);
  ctx.fill();
  drawRoundedRect(ctx, 21, -96, 8, 18, 4);
  ctx.fill();

  // Visor & Expressive Eyes
  ctx.fillStyle = "#1c1917";
  drawRoundedRect(ctx, -17 + facing * 2, -98, 34, 18, 7);
  ctx.fill();
  ctx.fillStyle = p >= 0.35 && p <= 0.5 ? "#fb7185" : "#5eead4";
  ctx.beginPath();
  ctx.arc(-6 + facing * 3, -89, 3.2, 0, Math.PI * 2);
  ctx.arc(7 + facing * 3, -89, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Arms
  ctx.strokeStyle = "#44403c";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  // Back arm
  ctx.beginPath();
  ctx.moveTo(-18 * facing, -55);
  ctx.lineTo(-26 * facing - walkCycle * 7, -34);
  ctx.stroke();
  // Front arm (lifts when tossing or carrying)
  const handX = 28 * facing + walkCycle * 6;
  const handY = -36 - tossArmLift * 28 - (carryingCube ? 12 : 0);
  ctx.beginPath();
  ctx.moveTo(18 * facing, -55);
  ctx.lineTo(handX, handY);
  ctx.stroke();

  // Verified Teal Data Cube (when picked up!)
  if (carryingCube) {
    ctx.fillStyle = "#d7efea";
    ctx.strokeStyle = "#2a8c7e";
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, handX - 13, handY - 16, 26, 26, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#1f7266";
    ctx.font = "700 7.5px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.fillText("ROW", handX, handY - 1);
  }

  ctx.restore();

  // Floating Speech / Status Pill above active action
  let pillText = 'Caller: "Where is order ORD-4821?"';
  let pillStroke = "#c4410c";
  if (p >= 0.28 && p < 0.58) {
    pillText = "Tossing unsafe WRITE box -> Read-only enforced!";
    pillStroke = "#e11d48";
  } else if (p >= 0.58 && p < 0.85) {
    pillText = "Fetched verified row: { status: 'Shipped' }";
    pillStroke = "#2a8c7e";
  } else if (p >= 0.85) {
    pillText = 'Agent: "With BlueDart, arriving tomorrow."';
    pillStroke = "#2a8c7e";
  }

  ctx.save();
  ctx.font = "600 11.5px ui-monospace, monospace";
  const tw = ctx.measureText(pillText).width + 28;
  const px = clamp(rx, tw / 2 + 12, w - tw / 2 - 12) - tw / 2;
  const py = floorY - 152;
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = pillStroke;
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, px, py, tw, 30, 15);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#1c1917";
  ctx.textAlign = "center";
  ctx.fillText(pillText, px + tw / 2, py + 19);
  ctx.restore();
}

export function Hero() {
  const track = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [progress, setProgress] = useState(0);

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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawScene(ctx, rect.width, rect.height, progress);
  }, [progress]);

  const activeIdx = Math.min(3, Math.floor(progress * 3.99));

  const scrollToStage = (idx: number) => {
    const el = track.current;
    if (!el) return;
    const span = el.offsetHeight - window.innerHeight;
    window.scrollTo({ top: el.offsetTop + (idx / 3) * span, behavior: "smooth" });
  };

  return (
    <section ref={track} className="relative border-b border-slate-200 bg-paper lg:h-[300vh]">
      <div className="relative overflow-hidden lg:sticky lg:top-0 lg:h-screen">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-grid opacity-75" />

        <div className="relative mx-auto grid h-full max-w-7xl items-center gap-8 px-6 pb-10 pt-20 lg:grid-cols-[0.88fr_1.12fr] lg:pt-14">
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
              Scroll to watch the NEXORA agent walk to your database, toss out unsafe writes, fetch the verified row, and speak the answer back to your caller.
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
                        <span className="block w-px bg-brand-600" style={{ height: on ? "100%" : i < activeIdx ? "100%" : "0%" }} />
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

          {/* RIGHT: 60FPS SCROLL-SCRUBBED ROBOT WORKFLOW CANVAS */}
          <div className="relative flex flex-col items-center">
            <div className="w-full rounded-3xl border border-slate-200 bg-white/80 p-3 shadow-soft backdrop-blur-sm">
              <canvas
                ref={canvasRef}
                className="h-[340px] w-full sm:h-[410px]"
                aria-label="Scroll-scrubbed animation of the NEXORA robot walking to the database, tossing unsafe write requests, and returning verified data"
              />
            </div>

            <p
              className="mt-3 hidden items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.18em] text-ink-500 transition-opacity duration-500 lg:flex"
              style={{ opacity: progress > 0.15 ? 0 : 1 }}
            >
              <span className="relative block h-5 w-3 rounded-full border border-ink-300">
                <span className="scroll-cue absolute left-1/2 top-1 h-1.5 w-0.5 -translate-x-1/2 rounded-full bg-brand-600" />
              </span>
              scroll to move agent
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

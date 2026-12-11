"use client";

import { Check, Headphones, PhoneIncoming } from "lucide-react";
import { useElapsed } from "./useElapsed";

/* Six callers arrive 0.4 s apart. On screen 1 s ≈ 1 min on the phone. */
const LOOP = 12;
const SPAN = 10; // seconds shown on the timeline
const CALLERS = ["Where is my order?", "Is a room free?", "Fee received?", "Appointment time?", "Device repaired?", "Refund status?"];
const ARRIVE = CALLERS.map((_, i) => i * 0.4);
const HUMAN_SERVE = 1.6;
const AI_SERVE = 0.9;
const START_HUMAN = ARRIVE.reduce<number[]>((acc, a, i) => {
  acc.push(i === 0 ? a : Math.max(a, acc[i - 1] + HUMAN_SERVE));
  return acc;
}, []);

const pct = (s: number) => `${(Math.max(0, s) / SPAN) * 100}%`;
const mmss = (min: number) => `${Math.floor(min)}:${String(Math.round((min % 1) * 60)).padStart(2, "0")}`;

function Lanes({ t, mode }: { t: number; mode: "human" | "ai" }) {
  const serve = mode === "human" ? HUMAN_SERVE : AI_SERVE;
  return (
    <div className="space-y-2.5">
      {CALLERS.map((q, i) => {
        const a = ARRIVE[i];
        const s = mode === "human" ? START_HUMAN[i] : a;
        const e = s + serve;
        const arrived = t >= a;
        const holdEnd = Math.min(t, s);
        const serveEnd = Math.min(t, e);
        const done = t >= e;
        const holding = arrived && t < s;
        return (
          <div key={q} className="grid grid-cols-[112px_1fr_44px] items-center gap-3">
            <p className={`truncate text-[11.5px] transition-opacity ${arrived ? "text-ink-700" : "text-ink-300"}`}>{q}</p>
            <div className="relative h-6 overflow-hidden rounded-md bg-paper">
              {arrived && holdEnd > a && (
                <div
                  className="absolute inset-y-1 rounded-sm bg-[repeating-linear-gradient(135deg,#fecdd3_0_4px,#fff1f2_4px_8px)] ring-1 ring-rose-200"
                  style={{ left: pct(a), width: pct(holdEnd - a) }}
                />
              )}
              {t >= s && (
                <div
                  className={`absolute inset-y-1 rounded-sm ${mode === "human" ? "bg-ink-700" : "bg-sky-500"}`}
                  style={{ left: pct(s), width: pct(serveEnd - s) }}
                />
              )}
              {holding && (
                <span className="absolute top-1/2 -translate-y-1/2 whitespace-nowrap rounded bg-rose-600 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-white" style={{ left: `calc(${pct(t)} + 6px)` }}>
                  on hold {mmss(t - a)}
                </span>
              )}
            </div>
            <span className="flex justify-end">
              {done ? (
                <span className={`grid h-5 w-5 place-items-center rounded-full text-white ${mode === "human" ? "bg-ink-700" : "bg-sky-500"}`}>
                  <Check className="h-3 w-3" />
                </span>
              ) : arrived ? (
                <PhoneIncoming className={`h-4 w-4 ${holding ? "text-rose-600" : "text-ink-500"}`} />
              ) : null}
            </span>
          </div>
        );
      })}
      <div className="grid grid-cols-[112px_1fr_44px] gap-3 pt-1 font-mono text-[10px] text-ink-500">
        <span />
        <div className="flex justify-between">
          <span>0 min</span>
          <span>5 min</span>
          <span>10 min</span>
        </div>
        <span />
      </div>
    </div>
  );
}

function stats(t: number, mode: "human" | "ai") {
  const serve = mode === "human" ? HUMAN_SERVE : AI_SERVE;
  let answered = 0;
  let waitSum = 0;
  let waiting = 0;
  ARRIVE.forEach((a, i) => {
    if (t < a) return;
    const s = mode === "human" ? START_HUMAN[i] : a;
    waiting++;
    waitSum += Math.min(t, s) - a;
    if (t >= s + serve) answered++;
  });
  return { answered, avgWait: waiting ? waitSum / waiting : 0 };
}

export function CallLanes() {
  const [ref, t] = useElapsed<HTMLDivElement>(LOOP);
  const h = stats(t, "human");
  const ai = stats(t, "ai");

  return (
    <div ref={ref} className="grid gap-5 lg:grid-cols-2">
      {[
        { mode: "human" as const, title: "Today: one person on the phone", icon: Headphones, s: h, tone: "text-rose-600" },
        { mode: "ai" as const, title: "With NEXORA: every call at once", icon: PhoneIncoming, s: ai, tone: "text-sky-600" },
      ].map((p) => (
        <div key={p.mode} className="rounded-3xl border border-slate-200 bg-white p-6 shadow-soft">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <p.icon className={`h-4 w-4 ${p.tone}`} /> {p.title}
            </p>
            <span className="font-mono text-[10.5px] text-ink-500">6 callers</span>
          </div>
          <div className="mt-5">
            <Lanes t={t} mode={p.mode} />
          </div>
          <div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200">
            <div className="bg-paper px-4 py-3">
              <p className="text-[11px] text-ink-500">Average wait</p>
              <p className={`font-display text-4xl tabular-nums ${p.mode === "human" ? "text-rose-600" : "text-ink-900"}`}>{mmss(p.s.avgWait)}</p>
            </div>
            <div className="bg-paper px-4 py-3">
              <p className="text-[11px] text-ink-500">Answered</p>
              <p className="font-display text-4xl tabular-nums text-ink-900">
                {p.s.answered}
                <span className="text-xl text-ink-500">/6</span>
              </p>
            </div>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11.5px] text-ink-500 lg:col-span-2">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-4 rounded-sm bg-[repeating-linear-gradient(135deg,#fecdd3_0_3px,#fff1f2_3px_6px)] ring-1 ring-rose-200" /> On hold
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-4 rounded-sm bg-ink-700" /> Answered by staff
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-4 rounded-sm bg-sky-500" /> Answered by NEXORA
        </span>
        <span className="ml-auto">Simulation · 1 second on screen ≈ 1 minute on the phone</span>
      </div>
    </div>
  );
}

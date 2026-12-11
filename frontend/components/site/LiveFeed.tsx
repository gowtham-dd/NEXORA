"use client";

import { Ban, PhoneCall, ShieldCheck, Sparkles, UserCheck } from "lucide-react";
import { SectionHeading } from "./SectionHeading";
import { useElapsed } from "./useElapsed";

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

// Deterministic pseudo-random so server and client agree.
const wobble = (n: number) => ((Math.sin(n * 12.9898) * 43758.5453) % 1 + 1) % 1;

function clock(i: number) {
  const s = 10 * 3600 + 42 * 60 + 31 + i * 7;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function LiveFeed() {
  const [ref, t] = useElapsed<HTMLDivElement>();
  const n = Math.floor(t / TICK) + 5; // events emitted so far
  const feed = Array.from({ length: 6 }, (_, k) => n - 1 - k).filter((i) => i >= 0);
  const bars = Array.from({ length: 28 }, (_, k) => {
    const i = n - 27 + k;
    return 30 + Math.round(wobble(i) * 55) + (k > 20 ? 8 : 0);
  });

  const calls = 1248 + Math.floor(n / 3);
  const verified = 91 + Math.round(wobble(n) * 3);
  const latency = (0.95 + wobble(n + 3) * 0.35).toFixed(2);
  const blocked = 37 + Math.floor(n / 6);

  return (
    <section className="border-y border-white/10 bg-[#1c1917] py-28 text-paper">
      <div ref={ref} className="mx-auto max-w-7xl px-6">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <SectionHeading
            dark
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

        <div className="mt-12 grid gap-px overflow-hidden rounded-3xl border border-slate-200 bg-slate-200 text-ink-900 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Calls answered today", value: calls.toLocaleString("en-IN") },
            { label: "Callers verified", value: `${verified}%` },
            { label: "Avg. response time", value: `${latency} s` },
            { label: "Unsafe requests refused", value: String(blocked) },
          ].map((k) => (
            <div key={k.label} className="bg-white p-6">
              <p className="text-sm text-ink-500">{k.label}</p>
              <p className="mt-2 font-mono text-4xl font-semibold tabular-nums tracking-tight">{k.value}</p>
            </div>
          ))}
        </div>

        <div className="mt-6 grid gap-6 text-ink-900 lg:grid-cols-[1.1fr_1fr]">
          <div className="rounded-3xl border border-slate-200 bg-white p-6">
            <div className="flex items-baseline justify-between">
              <p className="font-semibold">Calls per minute</p>
              <p className="font-mono text-xs text-ink-500">last 28 min</p>
            </div>
            <div className="mt-6 flex h-48 items-end gap-1.5" role="img" aria-label="Calls per minute, rolling">
              {bars.map((v, k) => (
                <div key={k} className="flex h-full flex-1 flex-col justify-end">
                  <div
                    className={`rounded-t-[3px] transition-all duration-700 ${k === bars.length - 1 ? "bg-brand-500" : "bg-ink-900/85"}`}
                    style={{ height: `${v}%` }}
                  />
                </div>
              ))}
            </div>
            <div className="mt-2 flex justify-between font-mono text-[10.5px] text-ink-500">
              <span>−28 min</span>
              <span>now</span>
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-6">
            <div className="flex items-baseline justify-between">
              <p className="font-semibold">Event stream</p>
              <p className="flex items-center gap-1 font-mono text-xs text-ink-500">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> tenant-isolated
              </p>
            </div>
            <ul className="mt-4 space-y-1">
              {feed.map((i, k) => {
                const ev = EVENTS[i % EVENTS.length];
                const I = ICON[ev.kind];
                return (
                  <li
                    key={i}
                    className={`flex items-center gap-3 rounded-xl px-2 py-2 ${k === 0 ? "fade-up bg-paper" : ""}`}
                    style={{ opacity: 1 - k * 0.13 }}
                  >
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
      </div>
    </section>
  );
}

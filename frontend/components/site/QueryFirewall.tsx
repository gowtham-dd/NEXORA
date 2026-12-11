"use client";

import { Check, Lock, X } from "lucide-react";
import { useElapsed } from "./useElapsed";

const QUERIES = [
  { q: "SELECT status FROM orders WHERE order_id = $1", ok: true, result: "1 row" },
  { q: "DELETE FROM orders", ok: false },
  { q: "SELECT eta FROM shipments WHERE order_ref = $1", ok: true, result: "1 row" },
  { q: "UPDATE customers SET phone = …", ok: false },
  { q: "SELECT price, in_stock FROM products LIMIT 3", ok: true, result: "3 rows" },
  { q: "DROP TABLE payments", ok: false },
  { q: "INSERT INTO orders VALUES (…)", ok: false },
  { q: "SELECT state FROM payments WHERE order = $1", ok: true, result: "1 row" },
];

const LANES = 4;
const PERIOD = 5.2;
const GATE = 54; // % across the track where permissions are enforced

export function QueryFirewall() {
  const [ref, t] = useElapsed<HTMLDivElement>();

  return (
    <div ref={ref} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft sm:p-6">
      <div className="mb-4 grid grid-cols-[1fr_auto_0.6fr] items-end gap-3 text-[11px] font-medium uppercase tracking-wider text-ink-500">
        <span>Queries from NEXORA</span>
        <span className="flex items-center gap-1 text-ink-900">
          <Lock className="h-3.5 w-3.5" /> nexora_reader permissions
        </span>
        <span className="text-right">Your data</span>
      </div>

      <div className="relative space-y-3">
        {/* the gate */}
        <div className="pointer-events-none absolute bottom-0 top-0 z-10 w-[3px] rounded-full bg-ink-900" style={{ left: `calc(${GATE}% - 1px)` }} />

        {Array.from({ length: LANES }, (_, lane) => {
          const clock = t + lane * (PERIOD / LANES);
          const cycle = Math.floor(clock / PERIOD);
          const local = clock % PERIOD;
          const q = QUERIES[(cycle * LANES + lane) % QUERIES.length];

          const travel = 2.0;
          let x = Math.min(local / travel, 1) * (GATE - 2);
          let state: "moving" | "passed" | "denied" = "moving";
          let fade = 1;
          if (local > travel) {
            if (q.ok) {
              state = "passed";
              x = GATE - 2 + Math.min((local - travel) / 1.6, 1) * (100 - GATE - 6);
            } else {
              state = "denied";
              x = GATE - 2 - Math.min((local - travel) / 0.25, 1) * 3;
            }
            fade = local > 4.4 ? Math.max(0, 1 - (local - 4.4) / 0.6) : 1;
          }
          const shown = t > 0 || lane === 0;

          return (
            <div key={lane} className="relative h-11 overflow-hidden rounded-xl bg-paper">
              {shown && (
                <div
                  className="absolute top-1/2 flex items-center"
                  style={{ left: `${x}%`, opacity: fade, transform: `translate(-${state === "passed" ? 0 : 100}%, -50%)` }}
                >
                  <span
                    className={`max-w-[46vw] truncate whitespace-nowrap rounded-lg border px-2.5 py-1.5 font-mono text-[11px] shadow-soft transition-colors duration-200 sm:max-w-none ${
                      state === "denied"
                        ? "border-rose-300 bg-rose-50 text-rose-700"
                        : state === "passed"
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                          : "border-slate-200 bg-white text-ink-900"
                    }`}
                  >
                    {state === "passed" ? q.result : q.q}
                  </span>
                </div>
              )}
              {state === "denied" && (
                <span
                  className="absolute top-1/2 flex -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-rose-600 px-2 py-0.5 text-[10.5px] font-semibold text-white"
                  style={{ left: `calc(${GATE}% + 10px)`, opacity: fade }}
                >
                  <X className="h-3 w-3" /> permission denied
                </span>
              )}
              {state === "passed" && local < 3.0 && (
                <span
                  className="absolute top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded-full bg-emerald-600 text-white"
                  style={{ left: `calc(${GATE}% - 9px)` }}
                >
                  <Check className="h-3 w-3" />
                </span>
              )}
            </div>
          );
        })}
      </div>

      <p className="mt-4 text-xs text-ink-500">
        The block happens inside PostgreSQL or MongoDB. Even if NEXORA were compromised, these writes would still fail.
      </p>
    </div>
  );
}

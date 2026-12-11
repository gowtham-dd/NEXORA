"use client";

import { useElapsed } from "./useElapsed";

const ROUTES = [
  { number: "+91 80 4718 2290", tenant: "ShopKart", db: "MongoDB · 6 tools · v4", y: 60 },
  { number: "+91 22 6120 5518", tenant: "Sea Breeze Resort", db: "Postgres · 5 tools · v2", y: 150 },
  { number: "+91 44 2811 0934", tenant: "CityCare Clinic", db: "Postgres · 4 tools · v1", y: 240 },
];
const STEP = 2.6;
const RX = 320;
const RY = 150;
const left = (y: number) => `M 172 ${y} C 240 ${y}, 250 ${RY}, ${RX - 36} ${RY}`;
const right = (y: number) => `M ${RX + 36} ${RY} C 390 ${RY}, 400 ${y}, 468 ${y}`;

export function TenantRouter() {
  const [ref, t] = useElapsed<HTMLDivElement>();
  const active = Math.floor(t / STEP) % ROUTES.length;

  return (
    <div ref={ref} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft sm:p-6">
      <div className="mb-2 grid grid-cols-3 font-mono text-[10.5px] uppercase tracking-wider text-ink-500">
        <span>Number dialled</span>
        <span className="text-center">Routing</span>
        <span className="text-right">Isolated tenant</span>
      </div>
      <svg viewBox="0 0 640 300" className="w-full" role="img" aria-label="Each dialled number routes to its own isolated tenant, blueprint and database">
        {ROUTES.map((r, i) => {
          const on = i === active;
          return (
            <g key={r.number}>
              <path d={left(r.y)} fill="none" stroke={on ? "#c4410c" : "#e7e5e4"} strokeWidth={on ? 2 : 1.5} />
              <path d={right(r.y)} fill="none" stroke={on ? "#2a8c7e" : "#e7e5e4"} strokeWidth={on ? 2 : 1.5} />

              <rect x="2" y={r.y - 20} width="170" height="40" rx="20" fill={on ? "#fff5ef" : "#faf9f6"} stroke={on ? "#c4410c" : "#e7e5e4"} />
              <text x="87" y={r.y + 4} textAnchor="middle" fontSize="12" fontWeight="600" fill="#1c1917" fontFamily="var(--font-geist-mono)">
                {r.number}
              </text>

              <rect x="468" y={r.y - 30} width="170" height="60" rx="14" fill={on ? "#eff8f6" : "#faf9f6"} stroke={on ? "#2a8c7e" : "#e7e5e4"} />
              <text x="484" y={r.y - 5} fontSize="13" fontWeight="600" fill="#1c1917">
                {r.tenant}
              </text>
              <text x="484" y={r.y + 14} fontSize="10.5" fill="#78716c" fontFamily="var(--font-geist-mono)">
                {r.db}
              </text>
            </g>
          );
        })}

        {/* packet travelling the active route */}
        <g key={`${active}-${Math.floor(t / (STEP * ROUTES.length))}`}>
          <circle r="5" fill="#c4410c">
            <animateMotion dur="0.9s" fill="freeze" path={left(ROUTES[active].y)} />
          </circle>
          <circle r="5" fill="#2a8c7e" opacity="0">
            <set attributeName="opacity" to="1" begin="0.9s" />
            <animateMotion dur="0.9s" begin="0.9s" fill="freeze" path={right(ROUTES[active].y)} />
          </circle>
        </g>

        <circle cx={RX} cy={RY} r="52" fill="none" stroke="#e7e5e4" strokeDasharray="2 6" className="spin-slow" />
        <circle cx={RX} cy={RY} r="36" fill="#fff" stroke="#1c1917" strokeWidth="1.5" />
        <text x={RX} y={RY - 3} textAnchor="middle" fontSize="11" fontWeight="600" fill="#1c1917">
          NEXORA
        </text>
        <text x={RX} y={RY + 12} textAnchor="middle" fontSize="9" fill="#c4410c" fontFamily="var(--font-geist-mono)">
          router
        </text>
      </svg>
      <p className="mt-2 text-center text-xs text-ink-500">
        Now routing: <span className="font-semibold text-ink-900">{ROUTES[active].tenant}</span> · its own blueprint, tools and session
      </p>
    </div>
  );
}

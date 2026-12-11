"use client";

import { useSyncExternalStore } from "react";

export type MapTable = { name: string; allowed: boolean; rows?: number | null };
export type MapWrite = { kind: "sheets" | "database" | "none"; label: string; sub: string; ready: boolean };

const ROW_H = 40;
const MAX_ROWS = 9;

/** Live infographic: allowed tables flow into the agent, blocked ones stop at a lock, one lane flows out. */
export function PermissionMap({ tables, agentName, voice, write }: { tables: MapTable[]; agentName: string; voice: string; write: MapWrite }) {
  const still = useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(prefers-reduced-motion: reduce)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );

  const shown = tables.slice(0, MAX_ROWS);
  const extra = tables.length - shown.length;
  const allowedCount = tables.filter((t) => t.allowed).length;
  const rows = shown.length + (extra > 0 ? 1 : 0);
  const top = 64;
  const H = Math.max(320, top + rows * ROW_H + 28);
  const cy = top + (rows * ROW_H) / 2 - 6;
  const ax = 500;
  const wy = cy;

  return (
    <svg viewBox={`0 0 1000 ${H}`} className="h-auto w-full" role="img" aria-label="Map of what the agent can read and write">
      <defs>
        <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="#e7e5e4" strokeWidth="2" />
        </pattern>
      </defs>

      {/* column labels */}
      <text x="24" y="30" className="fill-ink-500 font-mono" fontSize="11" letterSpacing="1.5">
        READS FROM · {allowedCount} OF {tables.length}
      </text>
      <text x={ax} y="30" textAnchor="middle" className="fill-ink-500 font-mono" fontSize="11" letterSpacing="1.5">
        VOICE AGENT
      </text>
      <text x="976" y="30" textAnchor="end" className="fill-ink-500 font-mono" fontSize="11" letterSpacing="1.5">
        WRITES TO
      </text>
      <line x1="24" x2="976" y1="44" y2="44" stroke="#e7e5e4" />

      {/* table rows and their lanes */}
      {shown.map((t, i) => {
        const y = top + i * ROW_H;
        const mid = y + 14;
        const path = `M 300 ${mid} C 380 ${mid}, 380 ${cy}, ${ax - 64} ${cy}`;
        return (
          <g key={t.name} style={{ transition: "opacity .3s" }}>
            {t.allowed ? (
              <>
                <path d={path} fill="none" stroke="#d6d3d1" strokeWidth="1.5" className={still ? "" : "flow-line"} />
                {!still && (
                  <circle r="3" fill="#ea5a1f">
                    <animateMotion dur={`${2.2 + (i % 4) * 0.35}s`} repeatCount="indefinite" path={path} begin={`${i * 0.3}s`} />
                  </circle>
                )}
              </>
            ) : (
              <g stroke="#d6d3d1" strokeWidth="1.5">
                <line x1="300" x2="338" y1={mid} y2={mid} strokeDasharray="3 4" />
                <line x1="342" x2="352" y1={mid - 5} y2={mid + 5} stroke="#a8a29e" />
                <line x1="352" x2="342" y1={mid - 5} y2={mid + 5} stroke="#a8a29e" />
              </g>
            )}
            <rect
              x="24"
              y={y}
              width="276"
              height="28"
              rx="8"
              fill={t.allowed ? "#ffffff" : "url(#hatch)"}
              stroke={t.allowed ? "#1c1917" : "#d6d3d1"}
              strokeDasharray={t.allowed ? undefined : "4 3"}
            />
            {t.allowed ? (
              <circle cx="40" cy={mid} r="3.5" fill="#2a8c7e" />
            ) : (
              <g transform={`translate(34 ${mid - 6})`} fill="none" stroke="#a8a29e" strokeWidth="1.4">
                <rect x="0" y="5" width="11" height="8" rx="1.5" />
                <path d="M2.5 5 V3.5 a3 3 0 0 1 6 0 V5" />
              </g>
            )}
            <text
              x="54"
              y={mid + 4}
              fontSize="12.5"
              className={`font-mono ${t.allowed ? "fill-ink-900" : "fill-ink-500"}`}
              textDecoration={t.allowed ? undefined : "line-through"}
            >
              {t.name.length > 24 ? t.name.slice(0, 23) + "…" : t.name}
            </text>
            <text x="288" y={mid + 4} fontSize="10.5" textAnchor="end" className="fill-ink-500 font-mono">
              {t.allowed ? (t.rows != null ? `${t.rows.toLocaleString()} rows` : "read") : "blocked"}
            </text>
          </g>
        );
      })}
      {extra > 0 && (
        <text x="40" y={top + shown.length * ROW_H + 18} fontSize="12" className="fill-ink-500">
          + {extra} more
        </text>
      )}

      {/* agent core */}
      <g>
        {!still &&
          [0, 1].map((k) => (
            <circle key={k} cx={ax} cy={cy} r="64" fill="none" stroke="#ea5a1f" strokeOpacity="0.35">
              <animate attributeName="r" from="62" to="92" dur="2.6s" begin={`${k * 1.3}s`} repeatCount="indefinite" />
              <animate attributeName="stroke-opacity" from="0.35" to="0" dur="2.6s" begin={`${k * 1.3}s`} repeatCount="indefinite" />
            </circle>
          ))}
        <circle cx={ax} cy={cy} r="64" fill="#1c1917" />
        <circle cx={ax} cy={cy} r="54" fill="none" stroke="#44403c" strokeDasharray="2 5" />
        {[-14, -7, 0, 7, 14].map((dx, k) => (
          <rect key={dx} x={ax + dx - 2} y={cy - 22} width="4" height="18" rx="2" fill="#ea5a1f" className={still ? "" : "wave-bar"} style={{ animationDelay: `${k * 0.12}s`, transformBox: "fill-box" }} />
        ))}
        <text x={ax} y={cy + 16} textAnchor="middle" fontSize="15" className="fill-paper" fontWeight="600">
          {agentName || "Agent"}
        </text>
        <text x={ax} y={cy + 32} textAnchor="middle" fontSize="10.5" className="font-mono" fill="#a8a29e">
          voice · {voice}
        </text>
        <text x={ax} y={cy + 96} textAnchor="middle" fontSize="11" className="fill-ink-500">
          only approved, tested tools
        </text>
      </g>

      {/* write lane */}
      {write.kind !== "none" ? (
        <>
          <path
            d={`M ${ax + 64} ${cy} C ${ax + 130} ${cy}, ${ax + 130} ${wy}, 700 ${wy}`}
            fill="none"
            stroke="#ea5a1f"
            strokeWidth="2"
            className={still ? "" : "flow-line"}
          />
          <text x={(ax + 64 + 700) / 2 + 4} y={wy - 12} textAnchor="middle" fontSize="10.5" className="fill-brand-600 font-mono">
            append-only
          </text>
        </>
      ) : (
        <g stroke="#a8a29e" strokeWidth="1.5">
          <line x1={ax + 64} x2={ax + 120} y1={cy} y2={cy} strokeDasharray="3 4" />
          <line x1={ax + 124} x2={ax + 134} y1={cy - 5} y2={cy + 5} />
          <line x1={ax + 134} x2={ax + 124} y1={cy - 5} y2={cy + 5} />
        </g>
      )}
      <g transform={`translate(700 ${wy - 58})`}>
        <rect
          width="276"
          height="116"
          rx="14"
          fill={write.kind === "none" ? "url(#hatch)" : "#ffffff"}
          stroke={write.kind === "none" ? "#d6d3d1" : "#1c1917"}
          strokeDasharray={write.kind === "none" ? "4 3" : undefined}
        />
        {write.kind === "sheets" && (
          <g transform="translate(18 18)">
            <rect width="34" height="40" rx="4" fill="#ecfdf5" stroke="#059669" />
            {[12, 20, 28].map((y) => (
              <line key={y} x1="6" x2="28" y1={y} y2={y} stroke="#059669" strokeWidth="1.2" />
            ))}
            <line x1="15" x2="15" y1="8" y2="34" stroke="#059669" strokeWidth="1.2" />
          </g>
        )}
        {write.kind === "database" && (
          <g transform="translate(18 18)" fill="#fff5ef" stroke="#c4410c" strokeWidth="1.3">
            <path d="M0 6 v28 c0 4 34 4 34 0 v-28" />
            <ellipse cx="17" cy="6" rx="17" ry="5" />
            <path d="M0 18 c0 4 34 4 34 0" fill="none" />
          </g>
        )}
        {write.kind === "none" && (
          <g transform="translate(22 22)" fill="none" stroke="#a8a29e" strokeWidth="1.6">
            <rect x="0" y="12" width="26" height="20" rx="3" />
            <path d="M5 12 V7 a8 8 0 0 1 16 0 V12" />
          </g>
        )}
        <text x="66" y="36" fontSize="14" fontWeight="600" className="fill-ink-900">
          {write.label}
        </text>
        <text x="66" y="54" fontSize="11" className="fill-ink-500 font-mono">
          {write.sub.length > 30 ? write.sub.slice(0, 29) + "…" : write.sub}
        </text>
        <g transform="translate(18 80)">
          <circle cx="5" cy="5" r="4" fill={write.kind === "none" ? "#a8a29e" : write.ready ? "#059669" : "#d97706"} />
          <text x="16" y="9" fontSize="11" className="fill-ink-700">
            {write.kind === "none" ? "Agent is read-only" : write.ready ? "Connected · receiving rows" : "Not connected · rows wait in NEXORA"}
          </text>
        </g>
      </g>
    </svg>
  );
}

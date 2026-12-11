import { Check, CircleHelp, Sparkles, ShieldCheck, UserCheck, FlaskConical, Lock } from "lucide-react";
import { SectionHeading } from "./SectionHeading";

type Node = { id: string; label: string; x: number; y: number; fields: string };
const nodes: Node[] = [
  { id: "customers", label: "customers", x: 12, y: 16, fields: "_id · name · phone" },
  { id: "products", label: "products", x: 360, y: 16, fields: "sku · title · stock" },
  { id: "orders", label: "orders", x: 186, y: 136, fields: "order_id · cust_ref" },
  { id: "payments", label: "payments", x: 12, y: 256, fields: "order · amount" },
  { id: "shipments", label: "shipments", x: 360, y: 256, fields: "order_ref · eta" },
];
const W = 168;
const H = 58;
const center = (id: string) => {
  const n = nodes.find((x) => x.id === id)!;
  return { x: n.x + W / 2, y: n.y + H / 2 };
};
const edges = [
  { from: "orders", to: "customers", label: "cust_ref · 98%" },
  { from: "orders", to: "products", label: "items.sku · 100%" },
  { from: "orders", to: "payments", label: "order · 99%" },
  { from: "orders", to: "shipments", label: "order_ref · 97%" },
];

function SchemaGraph() {
  return (
    <div className="relative rounded-3xl border border-slate-200 bg-white p-5 shadow-lift">
      <div className="mb-2 flex items-center justify-between px-1">
        <p className="text-sm font-semibold">Discovered business model</p>
        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">5 entities · 4 links</span>
      </div>
      <svg viewBox="0 0 540 330" className="w-full" role="img" aria-label="Inferred relationships between collections">
        {edges.map((e) => {
          const a = center(e.from);
          const b = center(e.to);
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          return (
            <g key={e.to}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#d6d3d1" strokeWidth="2" className="flow-line" />
              <rect x={mx - 56} y={my - 11} width="112" height="22" rx="11" fill="white" stroke="#fdd0b5" />
              <text x={mx} y={my + 4} textAnchor="middle" fontSize="10.5" fill="#9a330a" fontFamily="var(--font-geist-mono)">
                {e.label}
              </text>
            </g>
          );
        })}
        {nodes.map((n) => {
          const core = n.id === "orders";
          return (
            <g key={n.id}>
              <rect
                x={n.x}
                y={n.y}
                width={W}
                height={H}
                rx="12"
                fill={core ? "#fff5ef" : "white"}
                stroke={core ? "#1c1917" : "#d6d3d1"}
                strokeWidth={core ? 2 : 1.25}
              />
              <text x={n.x + 14} y={n.y + 24} fontSize="13" fontWeight="600" fill="#1c1917">
                {n.label}
              </text>
              <text x={n.x + 14} y={n.y + 42} fontSize="10.5" fill="#78716c" fontFamily="var(--font-geist-mono)">
                {n.fields}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-700">
            <CircleHelp className="h-4 w-4" /> Needs your confirmation
          </div>
          <p className="mt-1 text-sm text-ink-900">
            Does <span className="rounded bg-white px-1 font-mono text-[12px]">orders.status = 3</span> mean <b>Shipped</b>?
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <span className="rounded-lg bg-ink-900 px-3 py-1.5 text-xs font-medium text-white">Yes, confirm</span>
          <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-ink-700">Change</span>
        </div>
      </div>
    </div>
  );
}

function ToolCard() {
  const tests = [
    { name: "Happy path · 3 real IDs", ms: "41 ms" },
    { name: "Not found returns empty", ms: "12 ms" },
    { name: "Bad input rejected", ms: "0 ms" },
    { name: "Isolation: other caller blocked", ms: "18 ms" },
  ];
  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-lift">
      <div className="flex items-start justify-between">
        <div>
          <p className="font-mono text-[15px] font-semibold text-ink-900">track_order</p>
          <p className="mt-1 text-sm text-ink-500">Get the status and delivery estimate of a caller&apos;s order.</p>
        </div>
        <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
          <Check className="h-3.5 w-3.5" /> 4/4 passed
        </span>
      </div>
      <div className="mt-4 flex flex-wrap gap-2 text-[11px]">
        <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-ink-700">order_id: ^ORD\d+$</span>
        <span className="flex items-center gap-1 rounded-md bg-brand-50 px-2 py-1 font-medium text-brand-700">
          <Lock className="h-3 w-3" /> read-only
        </span>
        <span className="flex items-center gap-1 rounded-md bg-sky-50 px-2 py-1 font-medium text-sky-700">
          <UserCheck className="h-3 w-3" /> caller verified
        </span>
        <span className="rounded-md bg-slate-100 px-2 py-1 font-medium text-ink-700">max 1 row</span>
      </div>
      <pre className="mt-4 overflow-x-auto rounded-xl bg-slate-50 p-4 font-mono text-[11.5px] leading-relaxed text-ink-700">
{`find("orders", {
  order_id: $order_id,
  cust_ref: $verified_customer
})
.lookup("shipments")
.project(["status", "shipment.eta"])
.limit(1)`}
      </pre>
      <ul className="mt-4 space-y-2">
        {tests.map((t) => (
          <li key={t.name} className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2 text-ink-700">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-50">
                <Check className="h-3 w-3 text-emerald-600" />
              </span>
              {t.name}
            </span>
            <span className="font-mono text-xs text-ink-500">{t.ms}</span>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex gap-2">
        <span className="flex-1 rounded-xl bg-brand-600 py-2.5 text-center text-sm font-semibold text-white">Approve tool</span>
        <span className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-ink-700">Edit</span>
      </div>
    </div>
  );
}

function CallTranscript() {
  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-lift">
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="relative grid h-10 w-10 place-items-center rounded-full bg-sky-50">
            <span className="pulse-ring absolute inset-0 rounded-full bg-sky-200" />
            <span className="relative h-2.5 w-2.5 rounded-full bg-sky-500" />
          </div>
          <div>
            <p className="text-sm font-semibold">Sea Breeze Resort · Agent</p>
            <p className="text-xs text-ink-500">Live · English + Hindi · 00:47</p>
          </div>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-ink-700">Gemini Live</span>
      </div>
      <div className="mt-5 space-y-3 text-sm">
        <Bubble who="caller">Hi, do you have a room available for tomorrow night?</Bubble>
        <ToolChip>check_room_availability(date=&quot;2026-12-12&quot;) → 2 rooms</ToolChip>
        <Bubble who="agent">Yes, we have a Deluxe and a Sea View room free tomorrow. Would you like details on either?</Bubble>
        <Bubble who="caller">What about my booking? It&apos;s under this number.</Bubble>
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
          <ShieldCheck className="h-4 w-4" /> Caller verified by phone number match
        </div>
        <ToolChip>get_reservation(verified_guest) → RSV-3381</ToolChip>
        <Bubble who="agent">Your booking RSV-3381 is confirmed for 14 to 16 December in a Deluxe room.</Bubble>
      </div>
    </div>
  );
}

function Bubble({ who, children }: { who: "caller" | "agent"; children: React.ReactNode }) {
  return who === "caller" ? (
    <p className="w-fit max-w-[85%] rounded-2xl rounded-tl-sm bg-slate-100 px-3.5 py-2 text-ink-700">{children}</p>
  ) : (
    <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-tr-sm bg-brand-600 px-3.5 py-2 text-white">{children}</p>
  );
}

function ToolChip({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex w-fit items-center gap-1.5 rounded-lg border border-dashed border-brand-200 bg-brand-50 px-2.5 py-1 font-mono text-[11px] text-brand-700">
      <Sparkles className="h-3 w-3" />
      {children}
    </div>
  );
}

function Feature({
  eyebrow,
  title,
  text,
  points,
  visual,
  flip,
  id,
}: {
  eyebrow: string;
  title: string;
  text: string;
  points: { icon: React.ElementType; text: string }[];
  visual: React.ReactNode;
  flip?: boolean;
  id?: string;
}) {
  return (
    <div id={id} className="grid scroll-mt-24 items-center gap-14 lg:grid-cols-2 lg:gap-20">
      <div className={flip ? "lg:order-2" : ""}>
        <SectionHeading eyebrow={eyebrow} title={title} description={text} align="left" />
        <ul className="mt-8 space-y-4">
          {points.map((p) => (
            <li key={p.text} className="flex gap-3">
              <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600">
                <p.icon className="h-4 w-4" />
              </span>
              <span className="text-[15px] leading-relaxed text-ink-700">{p.text}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className={flip ? "lg:order-1" : ""}>{visual}</div>
    </div>
  );
}

export function Showcase() {
  return (
    <section className="py-28">
      <div className="mx-auto max-w-7xl space-y-36 px-6">
        <Feature
          id="discovery"
          eyebrow="Semantic discovery"
          title="It understands your data, not just your schema."
          text="NEXORA samples your tables, checks real values to find relationships even without foreign keys, and learns what your status codes mean."
          points={[
            { icon: Sparkles, text: "Relationships proven by value overlap, so odd names like cust_ref still connect." },
            { icon: Lock, text: "Personal data is masked before any AI model sees a single row." },
            { icon: CircleHelp, text: "When it isn't sure, it asks you instead of guessing." },
          ]}
          visual={<SchemaGraph />}
        />
        <Feature
          flip
          eyebrow="Verified tool synthesis"
          title="Every tool is tested before a caller can use it."
          text="The AI writes tool specifications, never code. A fixed, trusted executor runs them as read-only, row-limited queries."
          points={[
            { icon: FlaskConical, text: "Automatic tests against your real data: happy path, not found, bad input, isolation." },
            { icon: ShieldCheck, text: "Only SELECT or find, only approved fields, always with a row limit." },
            { icon: Check, text: "Nothing goes live until you click Approve." },
          ]}
          visual={<ToolCard />}
        />
        <Feature
          eyebrow="Trust-by-design voice"
          title="Natural conversations, grounded in your data."
          text="Callers speak naturally in English or Hindi. The agent verifies who they are and only states facts returned by your approved tools."
          points={[
            { icon: UserCheck, text: "Caller verification before any personal information is shared." },
            { icon: Sparkles, text: "Real-time voice with interruptions handled naturally." },
            { icon: ShieldCheck, text: "Unsure or sensitive requests are escalated to your team." },
          ]}
          visual={<CallTranscript />}
        />
      </div>
    </section>
  );
}

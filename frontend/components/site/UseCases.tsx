import {
  ShoppingBag,
  BedDouble,
  Stethoscope,
  GraduationCap,
  Wrench,
  Database,
  Phone,
  Leaf,
  AudioLines,
  Server,
  LayoutDashboard,
} from "lucide-react";
import { SectionHeading } from "./SectionHeading";

const industries = [
  { icon: ShoppingBag, name: "E-commerce", q: "Where is my order?", tools: ["track_order", "check_payment", "get_product_info"], tint: "bg-violet-50 text-violet-600" },
  { icon: BedDouble, name: "Hotels", q: "Is a room free tomorrow?", tools: ["check_room_availability", "get_reservation", "get_invoice"], tint: "bg-sky-50 text-sky-600" },
  { icon: Stethoscope, name: "Clinics", q: "When is my appointment?", tools: ["get_appointment", "doctor_schedule", "get_prescription"], tint: "bg-emerald-50 text-emerald-600" },
  { icon: GraduationCap, name: "Colleges", q: "Has my fee been received?", tools: ["get_fee_status", "exam_schedule", "get_result"], tint: "bg-amber-50 text-amber-600" },
  { icon: Wrench, name: "Service centres", q: "Is my device repaired?", tools: ["get_ticket_status", "service_history", "pickup_slot"], tint: "bg-rose-50 text-rose-600" },
];

const tenants = [
  { label: "Tenant ID", a: "tenant_001", b: "tenant_002" },
  { label: "Database", a: "MongoDB", b: "PostgreSQL" },
  { label: "Tools", a: "6 approved", b: "5 approved" },
  { label: "Blueprint", a: "v4 · active", b: "v2 · active" },
  { label: "Phone number", a: "+91 80 4718 2290", b: "+91 22 6120 5518" },
  { label: "Call sessions", a: "Isolated", b: "Isolated" },
];

export function UseCases() {
  return (
    <section id="use-cases" className="scroll-mt-20 border-y border-white/10 bg-[#1c1917] py-28">
      <div className="mx-auto max-w-7xl px-6">
        <SectionHeading
          dark
          eyebrow="Use cases"
          title="One platform. Every business gets its own agent."
          description="The same engine adapts to each database it connects to and generates tools that fit that business."
        />
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {industries.map((i) => (
            <div key={i.name} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift">
              <span className={`grid h-10 w-10 place-items-center rounded-xl ${i.tint}`}>
                <i.icon className="h-5 w-5" />
              </span>
              <h3 className="mt-4 font-semibold">{i.name}</h3>
              <p className="mt-1 text-sm italic text-ink-500">&ldquo;{i.q}&rdquo;</p>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {i.tools.map((t) => (
                  <span key={t} className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] text-ink-700">
                    {t}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-20 grid items-center gap-10 lg:grid-cols-[1fr_1.3fr]">
          <div>
            <h3 className="text-2xl font-semibold tracking-tight">Built multi-tenant from day one</h3>
            <p className="mt-3 leading-relaxed text-ink-500">
              One shared backend, fully isolated tenants. The number a customer dials decides which organization, blueprint and
              tools are loaded, and every call runs in its own session.
            </p>
            <div className="mt-6 flex items-center gap-2 text-sm text-ink-700">
              <Phone className="h-4 w-4 text-brand-600" /> Called number
              <span className="text-ink-300">→</span> Tenant
              <span className="text-ink-300">→</span> Blueprint
              <span className="text-ink-300">→</span> Agent
            </div>
          </div>
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs uppercase tracking-wider text-ink-500">
                  <th className="px-5 py-3 font-medium">Resource</th>
                  <th className="px-5 py-3 font-medium">
                    <span className="flex items-center gap-1.5"><ShoppingBag className="h-3.5 w-3.5" /> ShopKart</span>
                  </th>
                  <th className="px-5 py-3 font-medium">
                    <span className="flex items-center gap-1.5"><BedDouble className="h-3.5 w-3.5" /> Sea Breeze</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {tenants.map((t) => (
                  <tr key={t.label} className="border-b border-slate-100 last:border-0">
                    <td className="px-5 py-3 text-ink-500">{t.label}</td>
                    <td className="px-5 py-3 font-medium">{t.a}</td>
                    <td className="px-5 py-3 font-medium">{t.b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Stack() {
  const items = [
    { name: "PostgreSQL", text: "Tables, keys, indexes", icon: Database },
    { name: "MongoDB", text: "Collections, nested docs", icon: Leaf },
    { name: "Gemini Live API", text: "Real-time voice + tool calls", icon: AudioLines },
    { name: "Twilio", text: "Phone numbers + media streams", icon: Phone },
    { name: "FastAPI", text: "Python backend", icon: Server },
    { name: "Next.js", text: "Dashboard + website", icon: LayoutDashboard },
  ];
  return (
    <section id="stack" className="scroll-mt-20 bg-[#faf9f6] py-24">
      <div className="mx-auto max-w-7xl px-6">
        <SectionHeading eyebrow="Technology" title="Built on proven infrastructure." />
        <div className="mt-12 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {items.map((i) => (
            <div key={i.name} className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white px-4 py-6 text-center shadow-soft">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-50 text-ink-700">
                <i.icon className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-semibold">{i.name}</p>
              <p className="mt-1 text-xs text-ink-500">{i.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

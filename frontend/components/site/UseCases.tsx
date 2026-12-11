import {
  ShoppingBag,
  BedDouble,
  Stethoscope,
  GraduationCap,
  Wrench,
  Phone,
} from "lucide-react";
import { SectionHeading } from "./SectionHeading";
import { TenantRouter } from "./TenantRouter";

const industries = [
  { icon: ShoppingBag, name: "E-commerce", q: "Where is my order?", tools: ["track_order", "check_payment", "get_product_info"], tint: "bg-violet-50 text-violet-600" },
  { icon: BedDouble, name: "Hotels", q: "Is a room free tomorrow?", tools: ["check_room_availability", "get_reservation", "get_invoice"], tint: "bg-sky-50 text-sky-600" },
  { icon: Stethoscope, name: "Clinics", q: "When is my appointment?", tools: ["get_appointment", "doctor_schedule", "get_prescription"], tint: "bg-emerald-50 text-emerald-600" },
  { icon: GraduationCap, name: "Colleges", q: "Has my fee been received?", tools: ["get_fee_status", "exam_schedule", "get_result"], tint: "bg-amber-50 text-amber-600" },
  { icon: Wrench, name: "Service centres", q: "Is my device repaired?", tools: ["get_ticket_status", "service_history", "pickup_slot"], tint: "bg-rose-50 text-rose-600" },
];

export function UseCases() {
  return (
    <section id="use-cases" className="scroll-mt-20 bg-sand py-28">
      <div className="mx-auto max-w-7xl px-6">
        <SectionHeading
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
          <TenantRouter />
        </div>
      </div>
    </section>
  );
}

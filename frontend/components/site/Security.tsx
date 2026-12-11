import { Ban, EyeOff, FileSearch, Gauge, KeyRound, Power } from "lucide-react";
import { SectionHeading } from "./SectionHeading";
import { QueryFirewall } from "./QueryFirewall";

const guarantees = [
  { icon: KeyRound, title: "Read-only database user", text: "You create it with our script. SELECT or find on approved tables only." },
  { icon: Ban, title: "Write access refused", text: "If credentials can write, NEXORA refuses to connect. A scam would ask for more." },
  { icon: EyeOff, title: "PII masked from AI", text: "Names, phones and emails are masked before any model sees sample data." },
  { icon: Gauge, title: "Load protection", text: "3 s timeout, 5 connections max, row limits, read-replica support." },
  { icon: FileSearch, title: "Full query audit log", text: "Every query, when, for which call and how many rows, visible to you." },
  { icon: Power, title: "One-click kill switch", text: "Pause the agent instantly. Drop the user and access is gone for good." },
];

export function Security() {
  return (
    <section id="security" className="scroll-mt-20 border-y border-slate-200 bg-white py-28">
      <div className="mx-auto max-w-7xl px-6">
        <div className="grid items-center gap-12 lg:grid-cols-[0.9fr_1.1fr]">
          <SectionHeading
            align="left"
            eyebrow="Security"
            title={<>You don&apos;t have to <span className="accent-word">trust</span> our AI.</>}
            description="Your database won't let it do anything except read what you allowed. Safety is enforced by PostgreSQL and MongoDB permissions, not by promises."
          />
          <QueryFirewall />
        </div>

        <div className="mt-16 grid gap-px overflow-hidden rounded-3xl border border-slate-200 bg-slate-200 sm:grid-cols-2 lg:grid-cols-3">
          {guarantees.map((g) => (
            <div key={g.title} className="bg-white p-7">
              <g.icon className="h-5 w-5 text-brand-600" />
              <h3 className="mt-4 font-semibold">{g.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-500">{g.text}</p>
            </div>
          ))}
        </div>

        <div className="mt-6 rounded-3xl border border-slate-200 bg-paper p-6">
          <p className="text-sm font-semibold">Start at the level you are comfortable with</p>
          <div className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {["Schema only", "Sandbox copy", "Read replica", "Scoped live read"].map((l, i) => (
              <div key={l} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
                <span className="font-mono text-xs text-brand-600">L{i}</span>
                <span className="font-medium">{l}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

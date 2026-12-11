import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Logo } from "@/components/Logo";

export function CTA() {
  return (
    <section className="bg-paper px-6 py-24">
      <div className="mx-auto max-w-6xl rounded-[32px] border border-slate-200 bg-white px-8 py-16 sm:px-16">
        <div className="grid items-end gap-10 lg:grid-cols-[1.3fr_1fr]">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-brand-600">Get started</p>
            <h2 className="mt-3 text-4xl font-semibold tracking-[-0.035em] sm:text-6xl">
              Connect. Discover.
              <br />
              <span className="accent-word">Approve.</span> Deploy.
            </h2>
          </div>
          <div>
            <p className="text-ink-700">
              Give your customers a phone agent that knows your business, in minutes instead of months. Start with a
              read-only copy if you prefer.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link href="/app/connect" className="group inline-flex items-center justify-center gap-2 rounded-full bg-brand-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-700">
                Connect your database
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </Link>
              <Link href="/app" className="inline-flex items-center justify-center rounded-full border border-slate-300 px-6 py-3 text-sm font-semibold text-ink-900 transition hover:border-ink-900">
                View dashboard
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  const cols = [
    { title: "Product", links: ["How it works", "Security", "Use cases", "Live demo"] },
    { title: "Platform", links: ["Dashboard", "Connect a database", "Tool review", "Call logs"] },
    { title: "Company", links: ["About", "Contact", "Privacy", "Terms"] },
  ];
  return (
    <footer className="border-t border-slate-200 bg-sand">
      <div className="mx-auto grid max-w-7xl gap-10 px-6 py-14 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-ink-500">
            The database-to-voice agent compiler. Your data. Your rules. A voice agent in minutes.
          </p>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <p className="text-sm font-semibold">{c.title}</p>
            <ul className="mt-4 space-y-2.5">
              {c.links.map((l) => (
                <li key={l} className="text-sm text-ink-500 hover:text-ink-900">
                  {l}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-slate-200 py-6 text-center text-xs text-ink-500">© 2026 NEXORA · Built for Smart India Hackathon</div>
    </footer>
  );
}

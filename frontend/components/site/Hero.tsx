import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { LivePipeline } from "./LivePipeline";

export function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div className="relative mx-auto max-w-7xl px-6 pb-24 pt-14 lg:pt-20">
        <div className="grid items-end gap-10 lg:grid-cols-[1.25fr_1fr]">
          <div>
            <p className="fade-up inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-ink-700">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
              Database-to-voice agent compiler
            </p>
            <h1
              className="fade-up mt-6 text-[44px] font-semibold leading-[1.02] tracking-[-0.035em] text-ink-900 sm:text-7xl"
              style={{ animationDelay: "0.05s" }}
            >
              Your database,
              <br />
              now <span className="accent-word pr-1 text-[1.08em]">answers</span> the phone.
            </h1>
          </div>
          <div className="fade-up pb-2" style={{ animationDelay: "0.1s" }}>
            <p className="text-lg leading-relaxed text-ink-700">
              NEXORA reads your PostgreSQL or MongoDB database, writes safe, tested tools, lets you approve them, and puts a
              voice agent on a phone number your customers can call.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/app/connect"
                className="group inline-flex items-center justify-center gap-2 rounded-full bg-ink-900 px-6 py-3 text-sm font-semibold text-paper transition hover:bg-black"
              >
                Connect your database
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </Link>
              <Link
                href="/app"
                className="inline-flex items-center justify-center rounded-full border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-ink-900 transition hover:border-ink-900"
              >
                See the dashboard
              </Link>
            </div>
            <p className="mt-5 flex items-center gap-1.5 text-xs text-ink-500">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Read-only by design. Your database blocks every write, not just our code.
            </p>
          </div>
        </div>

        <div className="mt-14">
          <LivePipeline />
          <p className="mt-3 text-center text-xs text-ink-500">Live walkthrough · an e-commerce database becomes a phone agent in four steps</p>
        </div>
      </div>
    </section>
  );
}

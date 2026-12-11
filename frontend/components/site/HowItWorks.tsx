import { SectionHeading } from "./SectionHeading";
import { StageExplorer } from "./StageExplorer";
import { CallLanes } from "./CallLanes";

const problems = [
  { stat: "1 call", title: "at a time", text: "Staff answer the same questions, one caller at a time, while the rest wait on hold." },
  { stat: "Months", title: "per integration", text: "Wiring a voice bot to real business data means custom development for every company." },
  { stat: "Zero", title: "guarantees", text: "Handing an AI your production database without hard limits is a risk few will take." },
];

export function Problem() {
  return (
    <section id="problem" className="scroll-mt-16 border-y border-slate-200 bg-sand py-24">
      <div className="mx-auto max-w-7xl px-6">
        <div className="grid items-end gap-8 lg:grid-cols-[1.1fr_1fr]">
          <SectionHeading
            align="left"
            eyebrow="The problem"
            title={<>The answers are already in your database. Callers <span className="accent-word">wait</span> anyway.</>}
          />
          <p className="text-base leading-relaxed text-ink-500 sm:text-lg">
            Every &ldquo;where is my order?&rdquo; call needs a person to look up a row. Watch the same six calls handled both ways.
          </p>
        </div>
        <div className="mt-12">
          <CallLanes />
        </div>
        <div className="mt-10 grid gap-px overflow-hidden rounded-3xl border border-slate-200 bg-slate-200 sm:grid-cols-3">
          {problems.map((p) => (
            <div key={p.title} className="bg-white p-7">
              <p className="font-display text-5xl text-ink-900">{p.stat}</p>
              <p className="mt-1 text-sm font-semibold text-brand-600">{p.title}</p>
              <p className="mt-3 text-sm leading-relaxed text-ink-500">{p.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-20 bg-paper py-28 text-ink-900">
      <div className="mx-auto max-w-7xl px-6">
        <SectionHeading
          eyebrow="How it works"
          title={
            <>
              Five stages from database to <span className="accent-word">phone number</span>.
            </>
          }
          description="Watch each stage run, or pick one. AI does the heavy lifting; you approve what goes live."
        />
        <div className="mt-14">
          <StageExplorer />
        </div>
      </div>
    </section>
  );
}

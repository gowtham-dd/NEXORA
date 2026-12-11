import { SectionHeading } from "./SectionHeading";
import { StageExplorer } from "./StageExplorer";

const problems = [
  { stat: "1 call", title: "at a time", text: "Where is my order? Is a room free? Staff answer the same questions, one caller at a time." },
  { stat: "Months", title: "per integration", text: "Connecting a voice bot to real business data means custom development for every company." },
  { stat: "Zero", title: "guarantees", text: "Handing an AI your production database without hard limits is a risk most businesses won't take." },
];

export function Problem() {
  return (
    <section className="border-y border-white/10 bg-[#1c1917] py-24 text-paper">
      <div className="mx-auto max-w-7xl px-6">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading
            dark
            align="left"
            eyebrow="The problem"
            title={<>The answers are already in your database.</>}
            description="Your customers just can't reach them by phone without a person in the middle."
          />
          <div className="grid gap-px overflow-hidden rounded-3xl border border-white/10 bg-white/10 sm:grid-cols-3">
            {problems.map((p) => (
              <div key={p.title} className="bg-[#292524] p-7">
                <p className="font-display text-5xl text-paper">{p.stat}</p>
                <p className="mt-1 text-sm font-semibold text-brand-300">{p.title}</p>
                <p className="mt-4 text-sm leading-relaxed text-stone-300">{p.text}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-20 bg-[#faf9f6] py-28 text-ink-900">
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

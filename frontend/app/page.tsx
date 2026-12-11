import { Navbar } from "@/components/site/Navbar";
import { Hero } from "@/components/site/Hero";
import { LivePipeline } from "@/components/site/LivePipeline";
import { SectionHeading } from "@/components/site/SectionHeading";
import { Problem, HowItWorks } from "@/components/site/HowItWorks";
import { LiveFeed } from "@/components/site/LiveFeed";
import { Security } from "@/components/site/Security";
import { UseCases } from "@/components/site/UseCases";
import { CTA, Footer } from "@/components/site/Footer";

export default function Home() {
  return (
    <>
      <Navbar />
      <main className="flex-1">
        <Hero />
        <section id="product" className="scroll-mt-16 border-t border-slate-200 bg-paper py-24">
          <div className="mx-auto max-w-7xl px-6">
            <SectionHeading
              eyebrow="The product in 16 seconds"
              title={<>From tables to a <span className="accent-word">talking</span> phone line.</>}
              description="Watch an e-commerce database get connected, understood, tested and put on a live call."
            />
            <div className="mt-12">
              <LivePipeline />
            </div>
          </div>
        </section>
        <Problem />
        <HowItWorks />
        <LiveFeed />
        <Security />
        <UseCases />
        <CTA />
      </main>
      <Footer />
    </>
  );
}

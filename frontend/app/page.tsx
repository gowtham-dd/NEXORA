import { Navbar } from "@/components/site/Navbar";
import { Hero } from "@/components/site/Hero";
import { Problem, HowItWorks } from "@/components/site/HowItWorks";
import { Showcase } from "@/components/site/Showcase";
import { LiveFeed } from "@/components/site/LiveFeed";
import { Security } from "@/components/site/Security";
import { UseCases, Stack } from "@/components/site/UseCases";
import { CTA, Footer } from "@/components/site/Footer";

export default function Home() {
  return (
    <>
      <Navbar />
      <main className="flex-1">
        <Hero />
        <Problem />
        <HowItWorks />
        <Showcase />
        <LiveFeed />
        <Security />
        <UseCases />
        <Stack />
        <CTA />
      </main>
      <Footer />
    </>
  );
}

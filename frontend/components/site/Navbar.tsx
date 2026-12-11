"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Menu, X, ArrowRight } from "lucide-react";
import { Logo } from "@/components/Logo";

const links = [
  { href: "#how", label: "How it works" },
  { href: "#discovery", label: "Product" },
  { href: "#security", label: "Security" },
  { href: "#use-cases", label: "Use cases" },
  { href: "#stack", label: "Technology" },
];

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [pastHero, setPastHero] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 8);
      setPastHero(window.scrollY > window.innerHeight * 2.15);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-colors duration-300 ${
        pastHero
          ? "border-b border-slate-200 bg-paper/90 backdrop-blur-xl"
          : scrolled
            ? "bg-[#dcd7cd]/85 backdrop-blur-md"
            : "bg-transparent"
      }`}
    >
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
        <Logo />
        <div className="hidden items-center gap-8 md:flex">
          {links.map((l) => (
            <a key={l.href} href={l.href} className="text-sm text-ink-700 transition hover:text-ink-900">
              {l.label}
            </a>
          ))}
        </div>
        <div className="hidden items-center gap-3 md:flex">
          <Link href="/app" className="rounded-full px-4 py-2 text-sm font-medium text-ink-700 hover:bg-slate-100">
            Sign in
          </Link>
          <Link
            href="/app/connect"
            className="group inline-flex items-center gap-1.5 rounded-full bg-ink-900 px-4 py-2 text-sm font-medium text-paper transition hover:bg-black"
          >
            Connect your database
            <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
          </Link>
        </div>
        <button
          className="rounded-lg p-2 text-ink-700 md:hidden"
          onClick={() => setOpen(!open)}
          aria-label="Toggle menu"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </nav>
      {open && (
        <div className="border-t border-slate-200 bg-white px-6 py-4 md:hidden">
          <div className="flex flex-col gap-3">
            {links.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="text-sm text-ink-700">
                {l.label}
              </a>
            ))}
            <Link href="/app/connect" className="mt-2 rounded-lg bg-ink-900 px-4 py-2.5 text-center text-sm font-medium text-white">
              Connect your database
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

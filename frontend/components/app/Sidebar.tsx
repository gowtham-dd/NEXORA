"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutGrid,
  PlugZap,
  ScanSearch,
  Wrench,
  Bot,
  PhoneCall,
  ShieldCheck,
  Gauge,
  SlidersHorizontal,
  UserRound,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { api } from "@/lib/api";
import { useMe } from "./AuthGuard";

const nav = [
  { href: "/app", label: "Overview", icon: LayoutGrid },
  { section: "Setup" },
  { href: "/app/connect", label: "Connect database", icon: PlugZap, step: 1 },
  { href: "/app/discovery", label: "Discovery", icon: ScanSearch, step: 2 },
  { href: "/app/tools", label: "Tools", icon: Wrench, step: 3 },
  { href: "/app/agent", label: "Voice agent", icon: Bot, step: 4 },
  { href: "/app/settings", label: "Access & settings", icon: SlidersHorizontal },
  { section: "Operate" },
  { href: "/app/calls", label: "Calls", icon: PhoneCall },
  { href: "/app/credits", label: "Credits & usage", icon: Gauge },
  { href: "/app/security", label: "Security & audit", icon: ShieldCheck },
  { section: "Account" },
  { href: "/app/profile", label: "Profile & account", icon: UserRound },
] as const;

type Num = { number: string; active: boolean };

export function Sidebar() {
  const path = usePathname();
  const { me } = useMe();
  const [numbers, setNumbers] = useState<Num[] | null>(null);
  useEffect(() => {
    api<Num[]>("/numbers").then(setNumbers).catch(() => setNumbers([]));
  }, []);
  const live = numbers?.find((n) => n.active);
  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
      <div className="flex h-16 items-center px-5">
        <Logo href="/" />
      </div>

      <Link
        href="/app/profile"
        title="Profile & account"
        className="mx-3 mb-4 flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5 transition hover:border-ink-900"
      >
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-sm font-semibold uppercase text-brand-700">
          {(me?.name || "?").slice(0, 1)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{me?.name ?? "Your workspace"}</span>
          <span className="block truncate text-[11px] capitalize text-ink-500">{me?.business_type || "Business"}</span>
        </span>
      </Link>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {nav.map((item, i) => {
          if ("section" in item) {
            return (
              <p key={i} className="px-3 pb-1.5 pt-5 text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                {item.section}
              </p>
            );
          }
          const active = item.href === "/app" ? path === "/app" : path.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`group flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${
                active ? "bg-brand-50 font-semibold text-brand-700" : "text-ink-700 hover:bg-slate-50"
              }`}
            >
              <Icon className={`h-[18px] w-[18px] ${active ? "text-brand-600" : "text-ink-500 group-hover:text-ink-700"}`} />
              <span className="flex-1">{item.label}</span>
              {"step" in item && <span className="font-mono text-[10px] text-ink-500">{item.step}</span>}
            </Link>
          );
        })}
      </nav>

      {me?.paused ? (
        <div className="m-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-800">Agent paused</p>
          <p className="mt-1 text-xs text-amber-700">Resume it from Security &amp; audit.</p>
        </div>
      ) : live ? (
        <div className="m-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="pulse-ring absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </span>
            <span className="text-sm font-semibold text-emerald-800">Phone line active</span>
          </div>
          <p className="mt-1 font-mono text-xs text-emerald-700">{live.number}</p>
        </div>
      ) : (
        <Link href="/app/agent" className="m-3 block rounded-2xl border border-dashed border-slate-300 p-4 hover:border-ink-900">
          <p className="text-sm font-semibold">No phone number yet</p>
          <p className="mt-1 text-xs text-ink-500">Publish your agent and attach a number.</p>
        </Link>
      )}
    </aside>
  );
}

export function MobileNav() {
  const path = usePathname();
  const items = nav.filter((n) => !("section" in n)) as Extract<(typeof nav)[number], { href: string }>[];
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 lg:hidden">
      {items.map((item) => {
        const active = item.href === "/app" ? path === "/app" : path.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs ${active ? "bg-brand-50 font-semibold text-brand-700" : "text-ink-700"}`}
          >
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}

import { Bell, Search, HelpCircle } from "lucide-react";
import { Sidebar, MobileNav } from "@/components/app/Sidebar";

export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <div className="flex min-h-screen bg-slate-50/70">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b border-slate-200 bg-white/85 px-6 backdrop-blur-xl">
          <div className="relative max-w-md flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" />
            <input
              placeholder="Search calls, tools, tables…"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none transition placeholder:text-ink-500 focus:border-brand-200 focus:bg-white focus:ring-4 focus:ring-brand-50"
            />
          </div>
          <div className="ml-auto flex items-center gap-1">
            <button className="rounded-xl p-2 text-ink-500 hover:bg-slate-100" aria-label="Help">
              <HelpCircle className="h-5 w-5" />
            </button>
            <button className="relative rounded-xl p-2 text-ink-500 hover:bg-slate-100" aria-label="Notifications">
              <Bell className="h-5 w-5" />
              <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white" />
            </button>
            <div className="ml-2 grid h-9 w-9 place-items-center rounded-full bg-ink-900 text-sm font-semibold text-paper">
              A
            </div>
          </div>
        </header>
        <MobileNav />
        <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-8">{children}</main>
      </div>
    </div>
  );
}

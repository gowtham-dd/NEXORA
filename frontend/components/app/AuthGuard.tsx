"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronDown, Loader2, LogOut, UserRound } from "lucide-react";
import { api, ApiError, tokenSecondsLeft } from "@/lib/api";
import { sessionUser, signOut, supabaseEnabled, syncSession } from "@/lib/auth";

export type Me = {
  id: string;
  name: string;
  business_type: string;
  email: string;
  paused: boolean;
  credit_limit_usd: number;
  escalation_number?: string;
  auth_provider?: "supabase" | "local";
  created_at?: string | null;
};

type Ctx = { me: Me | null; refresh: () => Promise<void> };
const MeContext = createContext<Ctx>({ me: null, refresh: async () => {} });
export const useMe = () => useContext(MeContext);

/** Protects every /app page: no session → /login. Provides the signed-in organization to children. */
export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [state, setState] = useState<"checking" | "ok">("checking");

  const refresh = useCallback(async () => {
    try {
      setMe(await api<Me>("/auth/me"));
      setState("ok");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        await signOut();
        router.replace(`/login?expired=1&reason=${encodeURIComponent(e.message.slice(0, 120))}&next=${encodeURIComponent(path)}`);
      } else {
        // backend unreachable: still show who is signed in (from the Supabase session), pages show their own errors
        const u = await sessionUser();
        if (u) setMe((prev) => prev ?? { id: "", name: u.name, email: u.email, business_type: "", paused: false, credit_limit_usd: 0 });
        setState("ok");
      }
    }
  }, [router, path]);

  useEffect(
    () =>
      syncSession((signedIn) => {
        if (!signedIn) router.replace(`/login?next=${encodeURIComponent(path)}`);
        else void refresh();
      }),
    // only on mount: route changes inside /app keep the session
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Session ended (expired/revoked token on any API call, or local token reaching its exp): back to /login.
  useEffect(() => {
    const expire = async () => {
      await signOut();
      router.replace(`/login?expired=1&next=${encodeURIComponent(window.location.pathname)}`);
    };
    window.addEventListener("nexora-unauthorized", expire);
    let timer: number | undefined;
    if (!supabaseEnabled) {
      // Supabase refreshes its own tokens; local tokens just end at their exp
      const left = tokenSecondsLeft();
      if (left !== null) timer = window.setTimeout(expire, Math.max(0, left * 1000));
    }
    return () => {
      window.removeEventListener("nexora-unauthorized", expire);
      window.clearTimeout(timer);
    };
  }, [router, me]);

  if (state === "checking") {
    return (
      <div className="grid min-h-[60vh] place-items-center text-sm text-ink-500">
        <span className="flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Checking your session…
        </span>
      </div>
    );
  }
  return <MeContext.Provider value={{ me, refresh }}>{children}</MeContext.Provider>;
}

export function UserMenu() {
  const { me } = useMe();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // close the menu on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onClick);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const initial = (me?.name || me?.email || "?").slice(0, 1);
  return (
    <div ref={box} className="relative ml-2">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 rounded-xl py-1 pl-1 pr-2 transition hover:bg-slate-100"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="grid h-9 w-9 place-items-center rounded-full bg-ink-900 text-sm font-semibold uppercase text-paper">{initial}</span>
        <span className="hidden text-left sm:block">
          <span className="block max-w-[180px] truncate text-xs font-semibold text-ink-900">{me?.name ?? "Loading…"}</span>
          <span className="block max-w-[180px] truncate text-[11px] text-ink-500">{me?.email ?? ""}</span>
        </span>
        <ChevronDown className={`h-4 w-4 text-ink-500 transition ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lift">
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="truncate text-sm font-semibold">{me?.name ?? "Your workspace"}</p>
            <p className="truncate text-xs text-ink-500">{me?.email}</p>
          </div>
          <Link
            href="/app/profile"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-ink-700 hover:bg-paper"
          >
            <UserRound className="h-4 w-4" /> Profile &amp; account
          </Link>
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setConfirm(true);
            }}
            className="flex w-full items-center gap-2.5 border-t border-slate-100 px-4 py-2.5 text-left text-sm text-rose-700 hover:bg-rose-50"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      )}

      {confirm && <SignOutDialog onClose={() => setConfirm(false)} />}
    </div>
  );
}

/** Asks before ending the session. `everywhere` also revokes sessions on other devices (Supabase). */
export function SignOutDialog({ onClose, everywhere = false }: { onClose: () => void; everywhere?: boolean }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  // Portal to <body>: the header's backdrop-blur would otherwise trap this fixed overlay inside the header
  return createPortal(
    <div className="fixed inset-0 z-[60] grid place-items-center bg-ink-900/30 p-4" onClick={() => !busy && onClose()}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="signout-title"
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-lift"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="grid h-10 w-10 place-items-center rounded-full bg-rose-50 text-rose-600">
          <LogOut className="h-5 w-5" />
        </span>
        <h2 id="signout-title" className="mt-4 text-lg font-semibold">
          {everywhere ? "Sign out of all devices?" : "Sign out of NEXORA?"}
        </h2>
        <p className="mt-1.5 text-sm text-ink-500">
          {everywhere
            ? "You'll be signed out here and on every other browser or device using this account."
            : "You'll need to sign in again to manage your agent. Your agent keeps answering calls."}
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <button
            autoFocus
            disabled={busy}
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-ink-700 hover:border-ink-900"
          >
            Cancel
          </button>
          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await signOut(everywhere);
              window.location.replace("/login?signedout=1"); // full reload: no state from the old session survives
            }}
            className="flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Sign out
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

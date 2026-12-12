"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { KeyRound, Loader2, LogOut } from "lucide-react";
import { api, ApiError, tokenSecondsLeft } from "@/lib/api";
import { signOut, supabaseEnabled, syncSession } from "@/lib/auth";

export type Me = {
  id: string;
  name: string;
  business_type: string;
  email: string;
  paused: boolean;
  credit_limit_usd: number;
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
        router.replace(`/login?expired=1&next=${encodeURIComponent(path)}`);
      } else {
        setState("ok"); // backend unreachable: let pages show their own errors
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
  const router = useRouter();
  return (
    <div className="ml-2 flex items-center gap-2">
      <span className="hidden text-right sm:block">
        <span className="block text-xs font-semibold text-ink-900">{me?.name ?? ""}</span>
        <span className="block text-[11px] text-ink-500">{me?.email ?? ""}</span>
      </span>
      <span className="grid h-9 w-9 place-items-center rounded-full bg-ink-900 text-sm font-semibold uppercase text-paper">
        {(me?.name || me?.email || "?").slice(0, 1)}
      </span>
      {supabaseEnabled && (
        <Link
          href="/reset-password"
          className="rounded-xl p-2 text-ink-500 hover:bg-slate-100 hover:text-ink-900"
          aria-label="Change password"
          title="Change password"
        >
          <KeyRound className="h-4 w-4" />
        </Link>
      )}
      <button
        onClick={async () => {
          await signOut();
          router.replace("/login");
        }}
        className="rounded-xl p-2 text-ink-500 hover:bg-slate-100 hover:text-ink-900"
        aria-label="Sign out"
        title="Sign out"
      >
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );
}

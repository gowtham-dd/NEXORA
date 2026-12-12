"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, Check, Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import { Logo } from "@/components/Logo";
import { passwordProblems, supabase, supabaseEnabled, updatePassword } from "@/lib/auth";

const input =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition placeholder:text-ink-500 focus:border-brand-300 focus:ring-4 focus:ring-brand-50";

type Phase = "checking" | "ready" | "invalid" | "done";

/**
 * Opened from the "Reset your password" email (Supabase puts a one-time recovery session in the URL),
 * or from the console's "Change password" while signed in.
 */
export default function ResetPasswordPage() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("checking");
  const [reason, setReason] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const sb = supabase();
    if (!sb) {
      /* eslint-disable-next-line react-hooks/set-state-in-effect -- one-time capability check after mount */
      setPhase("invalid");
      setReason("Password reset by email isn't available because Supabase is not configured.");
      return;
    }
    // Supabase reports bad/expired links in the URL fragment or query, e.g. #error_code=otp_expired
    const params = new URLSearchParams(window.location.hash.slice(1) || window.location.search);
    const err = params.get("error_description") || params.get("error");
    if (err) {
      setPhase("invalid");
      setReason(
        params.get("error_code") === "otp_expired"
          ? "This reset link has expired or was already used. Request a new one."
          : err.replace(/\+/g, " "),
      );
      return;
    }
    let settled = false;
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      if (session && (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN" || event === "INITIAL_SESSION")) {
        settled = true;
        setPhase("ready");
      }
    });
    sb.auth.getSession().then(({ data: s }) => {
      if (s.session) {
        settled = true;
        setPhase("ready");
      }
    });
    // No recovery session arrived: the link was opened without its token, or it was invalid
    const t = window.setTimeout(() => {
      if (!settled) {
        setPhase("invalid");
        setReason("This page needs the link from your reset email. Request a new one if it has expired.");
      }
    }, 4000);
    return () => {
      data.subscription.unsubscribe();
      window.clearTimeout(t);
    };
  }, []);

  const problems = passwordProblems(pw);
  const mismatch = pw2.length > 0 && pw !== pw2;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (problems.length || pw !== pw2) return;
    setBusy(true);
    setError("");
    try {
      await updatePassword(pw);
      // remove the one-time token from the address bar
      window.history.replaceState(null, "", "/reset-password");
      setPhase("done");
      window.setTimeout(() => router.replace("/app"), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the password");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-paper px-6 py-8 sm:px-12">
      <Logo />
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
        {phase === "checking" && (
          <p className="flex items-center justify-center gap-2 text-sm text-ink-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Checking your reset link…
          </p>
        )}

        {phase === "invalid" && (
          <div className="text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-amber-50 text-amber-600">
              <AlertTriangle className="h-6 w-6" />
            </span>
            <h1 className="mt-5 text-2xl font-semibold tracking-tight">Link not valid</h1>
            <p className="mt-2 text-sm text-ink-500">{reason}</p>
            <Link href="/login?forgot=1" className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600">
              Send a new reset link <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        )}

        {phase === "ready" && (
          <>
            <span className="grid h-12 w-12 place-items-center rounded-full bg-brand-50 text-brand-600">
              <KeyRound className="h-6 w-6" />
            </span>
            <h1 className="mt-5 text-3xl font-semibold tracking-[-0.03em]">
              Set a new <span className="accent-word">password</span>
            </h1>
            <p className="mt-2 text-sm text-ink-500">Choose a password you don&apos;t use anywhere else.</p>
            <form onSubmit={submit} className="mt-7 space-y-3">
              <div className="relative">
                <input
                  className={`${input} pr-10`}
                  type={show ? "text" : "password"}
                  placeholder="New password"
                  autoComplete="new-password"
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                  required
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShow(!show)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-500 hover:text-ink-900"
                  aria-label={show ? "Hide password" : "Show password"}
                >
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <input
                className={input}
                type={show ? "text" : "password"}
                placeholder="Confirm new password"
                autoComplete="new-password"
                value={pw2}
                onChange={(e) => setPw2(e.target.value)}
                required
              />
              <ul className="space-y-1 text-xs">
                {["at least 8 characters", "upper and lower case letters", "a number"].map((rule) => {
                  const ok = pw.length > 0 && !problems.includes(rule);
                  return (
                    <li key={rule} className={`flex items-center gap-1.5 ${ok ? "text-emerald-700" : "text-ink-500"}`}>
                      <Check className={`h-3.5 w-3.5 ${ok ? "" : "opacity-30"}`} /> {rule}
                    </li>
                  );
                })}
                {mismatch && <li className="text-rose-600">The two passwords don&apos;t match</li>}
              </ul>
              {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
              <button
                disabled={busy || problems.length > 0 || pw !== pw2}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-ink-900 py-2.5 text-sm font-semibold text-paper transition hover:bg-black disabled:opacity-50"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Update password
              </button>
            </form>
          </>
        )}

        {phase === "done" && (
          <div className="text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-600">
              <Check className="h-6 w-6" />
            </span>
            <h1 className="mt-5 text-2xl font-semibold tracking-tight">Password updated</h1>
            <p className="mt-2 text-sm text-ink-500">You&apos;re signed in. Taking you to your console…</p>
          </div>
        )}
      </div>
      {!supabaseEnabled && <p className="text-xs text-ink-500">Supabase is not configured on this deployment.</p>}
    </div>
  );
}

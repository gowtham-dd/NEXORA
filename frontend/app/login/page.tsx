"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Loader2, Lock, MailCheck } from "lucide-react";
import { Logo } from "@/components/Logo";
import { githubEnabled, googleEnabled, sendMagicLink, sendPasswordReset, signIn, signInWithProvider, signUp, supabaseEnabled, syncSession } from "@/lib/auth";

const socialEnabled = googleEnabled || githubEnabled;

const input =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition placeholder:text-ink-500 focus:border-brand-300 focus:ring-4 focus:ring-brand-50";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [org, setOrg] = useState("");
  const [biz, setBiz] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [linkSent, setLinkSent] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const [expiredNote, setExpiredNote] = useState(false);
  const [signedOutNote, setSignedOutNote] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [reason, setReason] = useState("");
  const [next, setNext] = useState("/app");

  // Read ?expired=1&next=/app/... after mount (no search params during prerender).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const n = q.get("next") || "";
    // only same-site console paths: never redirect to another origin after login
    /* eslint-disable react-hooks/set-state-in-effect -- one-time read of the URL after mount */
    if (/^\/app(\/[\w-]*)*$/.test(n)) setNext(n);
    setExpiredNote(q.get("expired") === "1");
    setSignedOutNote(q.get("signedout") === "1");
    setLinkError((q.get("linkerror") || "").slice(0, 200));
    setReason((q.get("reason") || "").slice(0, 120));
    if (q.get("forgot") === "1" && supabaseEnabled) setMode("forgot");
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  // Already signed in (or just returned from Google / an email link)? Go straight to the console.
  useEffect(
    () =>
      syncSession((ok) => {
        if (!ok) return;
        if (new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery") return; // AuthLinkRouter handles it
        router.replace(next);
      }),
    [router, next],
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (mode === "forgot") {
        await sendPasswordReset(email);
        setResetSent(true);
        setSent(true);
      } else if (mode === "signin") {
        await signIn(email, password);
        router.replace(next);
      } else {
        const r = await signUp(email, password, org, biz);
        if (r === "confirm-email") setSent(true);
        else router.replace("/app/connect");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen bg-paper lg:grid-cols-[1fr_1.05fr]">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Logo />
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          {sent ? (
            <div className="text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-sky-50 text-sky-600">
                <MailCheck className="h-6 w-6" />
              </span>
              <h1 className="mt-5 text-2xl font-semibold tracking-tight">Check your inbox</h1>
              <p className="mt-2 text-sm text-ink-500">
                {resetSent
                  ? "If an account exists for "
                  : linkSent
                    ? "We sent a sign-in link to "
                    : "We sent a confirmation link to "}
                <b className="text-ink-900">{email}</b>
                {resetSent ? ", we sent it a password reset link. " : ". "}
                {resetSent
                  ? "The link works once and expires in 1 hour. Check spam if you don't see it."
                  : linkSent
                    ? "Open it on this device to sign in."
                    : "Open it to finish creating your account."}
              </p>
              <button className="mt-6 text-sm font-semibold text-brand-600" onClick={() => { setSent(false); setLinkSent(false); setResetSent(false); setMode("signin"); }}>
                Back to sign in
              </button>
            </div>
          ) : (
            <>
              <h1 className="text-3xl font-semibold tracking-[-0.03em]">
                {mode === "signin" ? (
                  "Welcome back"
                ) : mode === "forgot" ? (
                  <>Reset your <span className="accent-word">password</span></>
                ) : (
                  <>Create your <span className="accent-word">workspace</span></>
                )}
              </h1>
              {linkError && (
                <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  {linkError}. Request a new link below.
                </p>
              )}
              {signedOutNote && mode === "signin" && (
                <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                  You&apos;ve been signed out.
                </p>
              )}
              {expiredNote && mode === "signin" && (
                <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  {reason && reason !== "Session expired, please sign in again"
                    ? <>The server didn&apos;t accept your sign-in: <b>{reason}</b>. Try again; if it repeats, the API&apos;s Supabase settings need checking.</>
                    : "Your session expired. Please sign in again."}
                </p>
              )}
              <p className="mt-2 text-sm text-ink-500">
                {mode === "signin"
                  ? "Sign in to manage your voice agent."
                  : mode === "forgot"
                    ? "Enter your account email and we'll send you a link to choose a new password."
                    : "One workspace per business. You can connect a database next."}
              </p>

              {socialEnabled && mode !== "forgot" && (
                <>
                  {googleEnabled && (
                  <button
                    type="button"
                    onClick={() => signInWithProvider("google").catch((e) => setError(e.message))}
                    className="mt-7 flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-semibold transition hover:border-ink-900"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
                      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z" />
                      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
                      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z" />
                      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
                    </svg>
                    Continue with Google
                  </button>
                  )}
                  {githubEnabled && (
                    <button
                      type="button"
                      onClick={() => signInWithProvider("github").catch((e) => setError(e.message))}
                      className={`${googleEnabled ? "mt-2.5" : "mt-7"} flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-semibold transition hover:border-ink-900`}
                    >
                      <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
                        <path fill="#1c1917" d="M12 .5a11.5 11.5 0 0 0-3.6 22.4c.6.1.8-.3.8-.6v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.4 11.4 0 0 1 6 0C17.6 4.6 18.6 5 18.6 5c.6 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.2c0 .3.2.7.8.6A11.5 11.5 0 0 0 12 .5z" />
                      </svg>
                      Continue with GitHub
                    </button>
                  )}
                  <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wider text-ink-500">
                    <span className="h-px flex-1 bg-slate-200" /> or <span className="h-px flex-1 bg-slate-200" />
                  </div>
                </>
              )}

              <form onSubmit={submit} className={`space-y-3 ${socialEnabled && mode !== "forgot" ? "" : "mt-7"}`}>
                {mode === "signup" && (
                  <>
                    <input className={input} placeholder="Business name" value={org} onChange={(e) => setOrg(e.target.value)} required minLength={2} />
                    <select className={input} value={biz} onChange={(e) => setBiz(e.target.value)}>
                      <option value="">Business type (optional)</option>
                      {["E-commerce", "Hotel", "Clinic", "College", "Service centre", "Other"].map((b) => (
                        <option key={b} value={b.toLowerCase()}>{b}</option>
                      ))}
                    </select>
                  </>
                )}
                <input className={input} type="email" placeholder="Work email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                {mode !== "forgot" && (
                  <input
                    className={input}
                    type="password"
                    placeholder={mode === "signup" ? "Password (8+ characters)" : "Password"}
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={mode === "signup" ? 8 : 1}
                  />
                )}
                {mode === "signin" && supabaseEnabled && (
                  <div className="-mt-1 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setMode("forgot");
                        setError("");
                      }}
                      className="text-xs font-semibold text-brand-600 hover:text-brand-700"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}
                {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
                <button
                  disabled={busy}
                  className="group flex w-full items-center justify-center gap-2 rounded-xl bg-ink-900 py-2.5 text-sm font-semibold text-paper transition hover:bg-black disabled:opacity-60"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {mode === "signin" ? "Sign in" : mode === "forgot" ? "Send reset link" : "Create workspace"}
                  {!busy && <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />}
                </button>
              </form>

              {supabaseEnabled && mode === "signin" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (!email) return setError("Enter your email first, then we'll send you a sign-in link.");
                    setBusy(true);
                    setError("");
                    try {
                      await sendMagicLink(email);
                      setLinkSent(true);
                      setSent(true);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Could not send the link");
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="mt-3 w-full rounded-xl py-2 text-sm font-medium text-ink-700 transition hover:bg-sand"
                >
                  Email me a sign-in link instead
                </button>
              )}

              <p className="mt-6 text-center text-sm text-ink-500">
                {mode === "signin" ? "New to NEXORA? " : mode === "forgot" ? "Remembered it? " : "Already have an account? "}
                <button
                  className="font-semibold text-brand-600"
                  onClick={() => {
                    setMode(mode === "signin" ? "signup" : "signin");
                    setError("");
                  }}
                >
                  {mode === "signin" ? "Create a workspace" : "Sign in"}
                </button>
              </p>
            </>
          )}
        </div>
        <p className="flex items-center gap-1.5 text-xs text-ink-500">
          <Lock className="h-3.5 w-3.5" /> {supabaseEnabled ? "Accounts secured by Supabase Auth." : "Local accounts (Supabase not configured)."}{" "}
          <Link href="/" className="ml-auto hover:text-ink-900">Back to site</Link>
        </p>
      </div>

      <div className="hidden border-l border-slate-200 bg-sand p-12 lg:flex lg:flex-col lg:justify-center">
        <div className="mx-auto max-w-md">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-brand-600">What happens next</p>
          <ol className="mt-6 space-y-5">
            {[
              ["Connect", "Paste a read-only database URL. Write access is refused."],
              ["Discover", "NEXORA maps your tables and asks when it is unsure."],
              ["Approve", "Review every tool and its test results."],
              ["Go live", "Publish and attach a phone number."],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-4">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-slate-300 bg-white font-mono text-xs">{i + 1}</span>
                <div>
                  <p className="font-semibold">{t}</p>
                  <p className="text-sm text-ink-500">{d}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}

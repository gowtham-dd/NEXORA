"use client";

// Sign-in for the operator console.
// With NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY set, accounts live in Supabase Auth
// (email/password, magic links, Google). Without them, the backend's own /auth/login is used.
// Either way the current access token is mirrored into localStorage("nexora_token") so `api()` can send it.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { API_BASE } from "./api";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
export const supabaseEnabled = Boolean(URL && ANON);
// Set to "true" after enabling Google under Supabase → Authentication → Providers
export const googleEnabled = supabaseEnabled && process.env.NEXT_PUBLIC_SUPABASE_GOOGLE === "true";
// Set to "true" after enabling GitHub under Supabase → Authentication → Providers
export const githubEnabled = supabaseEnabled && process.env.NEXT_PUBLIC_SUPABASE_GITHUB === "true";

const TOKEN_KEY = "nexora_token";
let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient | null {
  if (!supabaseEnabled) return null;
  if (!client) client = createClient(URL, ANON, { auth: { persistSession: true, autoRefreshToken: true } });
  return client;
}

function setToken(token: string) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
  window.dispatchEvent(new Event("nexora-token"));
}

/** Keep localStorage in step with Supabase (token refreshes every hour). Returns an unsubscribe fn. */
export function syncSession(onChange?: (signedIn: boolean) => void): () => void {
  const sb = supabase();
  if (!sb) {
    onChange?.(Boolean(localStorage.getItem(TOKEN_KEY)));
    return () => {};
  }
  sb.auth.getSession().then(({ data }) => {
    setToken(data.session?.access_token || "");
    onChange?.(Boolean(data.session));
  });
  const { data } = sb.auth.onAuthStateChange((_event, session) => {
    setToken(session?.access_token || "");
    onChange?.(Boolean(session));
  });
  return () => data.subscription.unsubscribe();
}

async function backend(path: string, body: unknown) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Request failed (${res.status})`);
  return data as { token: string };
}

export async function signIn(email: string, password: string) {
  const sb = supabase();
  if (sb) {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    setToken(data.session?.access_token || "");
    return;
  }
  setToken((await backend("/auth/login", { email, password })).token);
}

/** Returns "signed-in", or "confirm-email" when Supabase sends a confirmation link first. */
export async function signUp(email: string, password: string, orgName: string, businessType: string) {
  const sb = supabase();
  if (sb) {
    const { data, error } = await sb.auth.signUp({
      email,
      password,
      options: {
        data: { org_name: orgName, business_type: businessType },
        emailRedirectTo: `${window.location.origin}/app`,
      },
    });
    if (error) throw new Error(error.message);
    if (!data.session) return "confirm-email" as const;
    setToken(data.session.access_token);
    return "signed-in" as const;
  }
  setToken((await backend("/auth/register", { email, password, org_name: orgName, business_type: businessType })).token);
  return "signed-in" as const;
}

export async function signInWithProvider(provider: "google" | "github") {
  const sb = supabase();
  if (!sb) throw new Error("Social sign-in needs Supabase to be configured");
  const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: `${window.location.origin}/app` } });
  if (error) throw new Error(error.message);
}

/** Passwordless: Supabase emails a one-click sign-in link (creates the account on first use). */
export async function sendMagicLink(email: string) {
  const sb = supabase();
  if (!sb) throw new Error("Email links need Supabase to be configured");
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${window.location.origin}/app` } });
  if (error) throw new Error(error.message);
}

/** Step 1 of "forgot password": Supabase emails a one-time link that opens /reset-password. */
export async function sendPasswordReset(email: string) {
  const sb = supabase();
  if (!sb) throw new Error("Password reset by email needs Supabase to be configured");
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
  if (error) throw new Error(error.message);
}

/** Step 2: with the recovery session from that link (or while signed in), set a new password. */
export async function updatePassword(password: string) {
  const sb = supabase();
  if (!sb) throw new Error("Changing passwords needs Supabase to be configured");
  const { data, error } = await sb.auth.updateUser({ password });
  if (error) throw new Error(error.message);
  if (data.user) {
    const { data: s } = await sb.auth.getSession();
    setToken(s.session?.access_token || "");
  }
}

/** Rules shown to the user and enforced before calling Supabase. */
export function passwordProblems(pw: string): string[] {
  const out: string[] = [];
  if (pw.length < 8) out.push("at least 8 characters");
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw)) out.push("upper and lower case letters");
  if (!/\d/.test(pw)) out.push("a number");
  return out;
}

/** The signed-in Supabase user (from the local session, no network), for showing identity even if the API is down. */
export async function sessionUser(): Promise<{ email: string; name: string } | null> {
  const sb = supabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  const u = data.session?.user;
  if (!u) return null;
  const meta = (u.user_metadata || {}) as { org_name?: string };
  return { email: u.email || "", name: meta.org_name || (u.email || "").split("@")[0] };
}

/**
 * Always ends the session, even if Supabase is slow or unreachable: the server-side revoke gets 3 s,
 * then every local trace (Supabase session + our mirrored token) is removed regardless.
 */
export async function signOut(everywhere = false) {
  const sb = supabase();
  if (sb) {
    await Promise.race([
      sb.auth.signOut({ scope: everywhere ? "global" : "local" }).catch(() => undefined),
      new Promise((r) => setTimeout(r, 3000)),
    ]);
    for (const k of Object.keys(localStorage)) if (k.startsWith("sb-") && k.includes("-auth-token")) localStorage.removeItem(k);
  }
  setToken("");
}

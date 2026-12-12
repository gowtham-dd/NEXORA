"use client";

import { useEffect } from "react";

/**
 * Supabase email links (reset password, confirm sign-up, magic link) put their result in the URL fragment.
 * If Supabase falls back to the Site URL (redirect not allow-listed), a reset link could land on any page and
 * silently sign the user in without ever setting a new password. This sends every link to the right place.
 */
export function AuthLinkRouter() {
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (!hash) return;
    const p = new URLSearchParams(hash);
    const path = window.location.pathname;
    if (p.get("type") === "recovery" && path !== "/reset-password") {
      window.location.replace(`/reset-password#${hash}`);
    } else if (p.get("error_code") && path !== "/reset-password" && path !== "/login") {
      // expired/used link that landed elsewhere: explain it on the login page
      const msg = (p.get("error_description") || "This link is invalid or has expired").replace(/\+/g, " ");
      window.location.replace(`/login?linkerror=${encodeURIComponent(msg)}`);
    }
  }, []);
  return null;
}

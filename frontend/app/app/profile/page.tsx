"use client";

import { useEffect, useState } from "react";
import { Check, Eye, EyeOff, KeyRound, Loader2, LogOut, Mail, ShieldCheck, UserRound } from "lucide-react";
import { PageHeader } from "@/components/app/ui";
import { SignOutDialog, useMe } from "@/components/app/AuthGuard";
import { api, ApiError } from "@/lib/api";
import { passwordProblems, supabaseEnabled, updatePassword } from "@/lib/auth";

const input =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition placeholder:text-ink-500 focus:border-brand-300 focus:ring-4 focus:ring-brand-50 disabled:bg-paper disabled:text-ink-500";
const BUSINESS_TYPES = ["E-commerce", "Hotel", "Clinic", "College", "Service centre", "Restaurant", "Other"];

type Notice = { tone: "ok" | "err"; text: string } | null;

function Card({ icon: Icon, title, sub, children }: { icon: React.ElementType; title: string; sub: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-soft">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
          <Icon className="h-4 w-4" />
        </span>
        <div>
          <h2 className="font-semibold">{title}</h2>
          <p className="text-sm text-ink-500">{sub}</p>
        </div>
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function NoticeLine({ n }: { n: Notice }) {
  if (!n) return null;
  return (
    <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${n.tone === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>
      {n.text}
    </p>
  );
}

export default function ProfilePage() {
  const { me, refresh } = useMe();

  // workspace details
  const [name, setName] = useState("");
  const [biz, setBiz] = useState("");
  const [escalation, setEscalation] = useState("");
  const [saving, setSaving] = useState(false);
  const [profileNote, setProfileNote] = useState<Notice>(null);

  // password
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwNote, setPwNote] = useState<Notice>(null);

  const [signOutAll, setSignOutAll] = useState(false);

  // fill the form once the profile arrives
  useEffect(() => {
    if (!me) return;
    /* eslint-disable react-hooks/set-state-in-effect -- seed editable fields from the loaded profile */
    setName(me.name || "");
    setBiz(me.business_type || "");
    setEscalation(me.escalation_number || "");
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [me]);

  const dirty = !!me && (name.trim() !== me.name || biz !== (me.business_type || "") || escalation !== (me.escalation_number || ""));
  const nameError = name.trim().length < 2 ? "At least 2 characters" : "";
  const phoneError = escalation && !/^\+\d{8,15}$/.test(escalation) ? "Use international format, e.g. +919876543210" : "";

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (nameError || phoneError) return;
    setSaving(true);
    setProfileNote(null);
    try {
      await api("/auth/me", { method: "PATCH", json: { name: name.trim(), business_type: biz, escalation_number: escalation } });
      await refresh();
      setProfileNote({ tone: "ok", text: "Profile saved." });
    } catch (err) {
      setProfileNote({ tone: "err", text: err instanceof ApiError ? err.message : "Could not save" });
    } finally {
      setSaving(false);
    }
  }

  const problems = passwordProblems(pw);
  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (problems.length || pw !== pw2) return;
    setPwBusy(true);
    setPwNote(null);
    try {
      await updatePassword(pw);
      setPw("");
      setPw2("");
      setPwNote({ tone: "ok", text: "Password changed. Use it next time you sign in." });
    } catch (err) {
      setPwNote({ tone: "err", text: err instanceof Error ? err.message : "Could not change the password" });
    } finally {
      setPwBusy(false);
    }
  }

  const since = me?.created_at ? new Date(me.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";

  return (
    <div className="space-y-6">
      <PageHeader title="Profile & account" description="Your workspace details, sign-in and security." />

      {/* identity strip */}
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-ink-900 text-xl font-semibold uppercase text-paper">
          {(me?.name || me?.email || "?").slice(0, 1)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-semibold">{me?.name ?? "Loading…"}</p>
          <p className="truncate text-sm text-ink-500">{me?.email}</p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          {me?.business_type && <span className="rounded-full bg-paper px-2.5 py-1 capitalize text-ink-700 ring-1 ring-slate-200">{me.business_type}</span>}
          <span className="rounded-full bg-paper px-2.5 py-1 text-ink-700 ring-1 ring-slate-200">
            {me?.auth_provider === "supabase" ? "Supabase account" : "Local account"}
          </span>
          {since && <span className="rounded-full bg-paper px-2.5 py-1 text-ink-700 ring-1 ring-slate-200">Member since {since}</span>}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card icon={UserRound} title="Workspace details" sub="Shown in the console and used by your voice agent.">
          <form onSubmit={saveProfile} className="space-y-4">
            <label className="block">
              <span className="text-sm font-medium">Business name</span>
              <input className={`${input} mt-1.5`} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} disabled={!me} />
              {nameError && name && <span className="mt-1 block text-xs text-rose-600">{nameError}</span>}
            </label>
            <label className="block">
              <span className="text-sm font-medium">Business type</span>
              <select className={`${input} mt-1.5`} value={biz} onChange={(e) => setBiz(e.target.value)} disabled={!me}>
                <option value="">Not set</option>
                {BUSINESS_TYPES.map((b) => (
                  <option key={b} value={b.toLowerCase()}>
                    {b}
                  </option>
                ))}
                {biz && !BUSINESS_TYPES.some((b) => b.toLowerCase() === biz) && <option value={biz}>{biz}</option>}
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-medium">Escalation phone number</span>
              <input
                className={`${input} mt-1.5 font-mono`}
                placeholder="+919876543210"
                value={escalation}
                onChange={(e) => setEscalation(e.target.value.replace(/[^\d+]/g, ""))}
                disabled={!me}
              />
              <span className={`mt-1 block text-xs ${phoneError ? "text-rose-600" : "text-ink-500"}`}>
                {phoneError || "Callers who ask for a person, or when the agent is paused, are transferred here."}
              </span>
            </label>
            <label className="block">
              <span className="flex items-center gap-1.5 text-sm font-medium">
                <Mail className="h-3.5 w-3.5" /> Email
              </span>
              <input className={`${input} mt-1.5`} value={me?.email ?? ""} disabled />
              <span className="mt-1 block text-xs text-ink-500">This is your sign-in identity and can&apos;t be changed here.</span>
            </label>
            <button
              disabled={!dirty || saving || !!nameError || !!phoneError}
              className="flex items-center gap-2 rounded-xl bg-ink-900 px-4 py-2.5 text-sm font-semibold text-paper transition hover:bg-black disabled:opacity-40"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save changes
            </button>
            <NoticeLine n={profileNote} />
          </form>
        </Card>

        <div className="space-y-6">
          <Card icon={KeyRound} title="Password" sub="Change the password you sign in with.">
            {supabaseEnabled ? (
              <form onSubmit={changePassword} className="space-y-3">
                <div className="relative">
                  <input
                    className={`${input} pr-10`}
                    type={show ? "text" : "password"}
                    placeholder="New password"
                    autoComplete="new-password"
                    value={pw}
                    onChange={(e) => setPw(e.target.value)}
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
                  {pw2 && pw !== pw2 && <li className="text-rose-600">The two passwords don&apos;t match</li>}
                </ul>
                <button
                  disabled={pwBusy || !pw || problems.length > 0 || pw !== pw2}
                  className="flex items-center gap-2 rounded-xl bg-ink-900 px-4 py-2.5 text-sm font-semibold text-paper transition hover:bg-black disabled:opacity-40"
                >
                  {pwBusy && <Loader2 className="h-4 w-4 animate-spin" />} Change password
                </button>
                <NoticeLine n={pwNote} />
              </form>
            ) : (
              <p className="text-sm text-ink-500">Password changes are handled by Supabase, which isn&apos;t configured on this deployment.</p>
            )}
          </Card>

          <Card icon={ShieldCheck} title="Sessions" sub="Where you're signed in.">
            <p className="text-sm text-ink-500">
              Sessions stay signed in and refresh automatically. Lost a device or shared a computer? Sign out everywhere.
            </p>
            <button
              onClick={() => setSignOutAll(true)}
              className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-50"
            >
              <LogOut className="h-4 w-4" /> {supabaseEnabled ? "Sign out of all devices" : "Sign out"}
            </button>
          </Card>
        </div>
      </div>

      {signOutAll && <SignOutDialog everywhere={supabaseEnabled} onClose={() => setSignOutAll(false)} />}
    </div>
  );
}

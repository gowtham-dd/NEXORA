"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  Copy,
  Layers,
  LogIn,
  Phone,
  PhoneForwarded,
  RefreshCw,
  RotateCcw,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { PageHeader, Card, CardHeader, Badge, btn } from "@/components/app/ui";
import { api, ApiError } from "@/lib/api";
import type { AgentConfig, Blueprint, ChatResponse, NumberAssignResult, PhoneNumber, Tool } from "@/lib/types";

type Msg = { who: "caller" | "agent" | "tool" | "system" | "error"; text: string };
type Notice = { tone: "ok" | "err" | "info"; text: string };
type Confirmation = { id: string; answer: string | null };

const E164 = /^\+\d{8,15}$/;
const isAuthError = (e: unknown) => e instanceof ApiError && e.status === 401;
const suggestions = ["What can you help me with?", "I'd like to check on my booking", "Can I speak to a person?"];

export default function AgentPage() {
  const [phase, setPhase] = useState<"loading" | "signed-out" | "ready">("loading");
  const [blueprints, setBlueprints] = useState<Blueprint[]>([]);
  const [tools, setTools] = useState<Tool[]>([]);
  const [numbers, setNumbers] = useState<PhoneNumber[]>([]);
  const [config, setConfig] = useState<AgentConfig | null>(null);
  const [pendingQuestions, setPendingQuestions] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [numberInput, setNumberInput] = useState("");
  const [assigned, setAssigned] = useState<NumberAssignResult | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [callerNumber, setCallerNumber] = useState("");
  const [verified, setVerified] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const flash = (tone: Notice["tone"], text: string) => {
    setNotice({ tone, text });
    window.setTimeout(() => setNotice((n) => (n?.text === text ? null : n)), 6000);
  };

  const load = useCallback(async () => {
    const results = await Promise.allSettled([
      api<Blueprint[]>("/blueprints"),
      api<Tool[]>("/tools"),
      api<PhoneNumber[]>("/numbers"),
      api<AgentConfig>("/agent/config"),
      api<Confirmation[]>("/confirmations"),
    ]);
    if (results.some((r) => r.status === "rejected" && isAuthError(r.reason))) {
      setPhase("signed-out");
      return;
    }
    const [b, t, n, c, q] = results;
    setBlueprints(b.status === "fulfilled" ? b.value : []);
    setTools(t.status === "fulfilled" ? t.value : []);
    setNumbers(n.status === "fulfilled" ? n.value : []);
    setConfig(c.status === "fulfilled" ? c.value : null); // 409 "Run discovery first" before any blueprint exists
    setPendingQuestions(q.status === "fulfilled" ? q.value.filter((x) => x.answer === null).length : 0);
    const failed = [b, t, n].find((r) => r.status === "rejected");
    if (failed && failed.status === "rejected") flash("err", (failed.reason as Error).message);
    setPhase("ready");
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, typing]);

  function handleError(e: unknown) {
    if (isAuthError(e)) setPhase("signed-out");
    else flash("err", (e as Error).message);
  }

  // ------------------------------------------------ derived state
  const active = blueprints.find((b) => b.status === "active") ?? null;
  const draft = blueprints.find((b) => b.status === "draft") ?? null;
  const approved = tools.filter((t) => t.status === "approved");
  const nextVersion = draft ? draft.version : (blueprints[0]?.version ?? 0) + 1;
  const activeToolNames = new Set((active?.agent_config?.tools ?? []).map((t) => t.name));
  const approvedNames = new Set(approved.map((t) => t.name));
  const toolsChanged =
    !!active && (activeToolNames.size !== approvedNames.size || [...approvedNames].some((n) => !activeToolNames.has(n)));
  const liveNumber = numbers.find((n) => n.active) ?? null;

  let publishBlock: React.ReactNode = null;
  if (blueprints.length === 0)
    publishBlock = (
      <>
        Run discovery first. <Link href="/app/discovery" className="font-semibold text-brand-700 hover:underline">Go to discovery</Link>
      </>
    );
  else if (draft && pendingQuestions > 0)
    publishBlock = (
      <>
        Answer the {pendingQuestions} open discovery question{pendingQuestions > 1 ? "s" : ""} first.{" "}
        <Link href="/app/discovery" className="font-semibold text-brand-700 hover:underline">Answer them</Link>
      </>
    );
  else if (approved.length === 0)
    publishBlock = (
      <>
        Approve at least one tool first. <Link href="/app/tools" className="font-semibold text-brand-700 hover:underline">Review tools</Link>
      </>
    );

  // ------------------------------------------------ actions
  async function publish() {
    setBusy("publish");
    try {
      const bp = await api<Blueprint>("/blueprints/publish", { method: "POST" });
      await load();
      flash("ok", `Blueprint v${bp.version} is live with ${bp.agent_config?.tools?.length ?? 0} tool(s). New calls and chats use it now.`);
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(null);
    }
  }

  async function assign() {
    const num = numberInput.trim().replace(/[\s()-]/g, "");
    if (!E164.test(num)) {
      flash("err", "Use E.164 format: a plus sign, country code and number, e.g. +14155550123.");
      return;
    }
    setBusy("assign");
    try {
      const r = await api<NumberAssignResult>("/numbers/assign", { json: { e164_number: num } });
      setAssigned(r);
      setNumberInput("");
      setNumbers(await api<PhoneNumber[]>("/numbers"));
      flash("ok", r.twilio_configured ? `${r.number} now rings your agent.` : `${r.number} saved. Point its Twilio voice webhook at the URL below.`);
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(null);
    }
  }

  function copy(text: string) {
    navigator.clipboard?.writeText(text);
    setCopied(text);
    window.setTimeout(() => setCopied((c) => (c === text ? null : c)), 1500);
  }

  async function send(text: string) {
    const message = text.trim();
    if (!message || typing) return;
    setMsgs((m) => [...m, { who: "caller", text: message }]);
    setInput("");
    setTyping(true);
    try {
      const payload: { message: string; session_id?: string; caller_number?: string } = { message };
      if (sessionId) payload.session_id = sessionId;
      else if (callerNumber.trim()) payload.caller_number = callerNumber.trim();
      const r = await api<ChatResponse>("/chat", { json: payload });
      setSessionId(r.session_id);
      setVerified(r.verified);
      setMsgs((m) => [...m, ...r.events.map((e) => ({ who: e.who, text: e.text }) as Msg), { who: "agent", text: r.reply }]);
    } catch (e) {
      if (isAuthError(e)) setPhase("signed-out");
      setMsgs((m) => [...m, { who: "error", text: (e as Error).message }]);
    } finally {
      setTyping(false);
    }
  }

  function resetChat() {
    setMsgs([]);
    setSessionId(null);
    setVerified(false);
  }

  // ------------------------------------------------ render
  const noticeBar = notice && (
    <div
      className={`fade-up flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${
        notice.tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : notice.tone === "err" ? "border-rose-200 bg-rose-50 text-rose-800" : "border-slate-200 bg-white text-ink-700"
      }`}
    >
      {notice.tone === "err" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <Check className="mt-0.5 h-4 w-4 shrink-0" />}
      {notice.text}
    </div>
  );

  if (phase !== "ready") {
    return (
      <div className="space-y-6">
        <PageHeader title="Voice agent" description="Your Agent Blueprint: which tools the agent can use, the number callers dial, and a live test console." />
        <Card className="p-10 text-center">
          {phase === "loading" ? (
            <p className="flex items-center justify-center gap-2 text-sm text-ink-500">
              <RefreshCw className="h-4 w-4 animate-spin" /> Loading your agent…
            </p>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-ink-700">Please sign in to manage your agent.</p>
              <Link href="/login" className={btn.primary}>
                <LogIn className="h-4 w-4" /> Sign in
              </Link>
            </div>
          )}
        </Card>
      </div>
    );
  }

  const greeting = active?.agent_config?.greeting;
  const rules = config?.rules ?? [];
  const verification = config?.verification ?? {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Voice agent"
        description="Your Agent Blueprint: which tools the agent can use, the number callers dial, and a live test console."
        actions={
          <div className="flex flex-col items-end gap-1.5">
            <button className={btn.primary} onClick={publish} disabled={!!publishBlock || busy === "publish"}>
              {busy === "publish" ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Layers className="h-4 w-4" />} Publish blueprint v{nextVersion}
            </button>
            {publishBlock && <p className="max-w-xs text-right text-xs text-ink-500">{publishBlock}</p>}
          </div>
        }
      />

      {noticeBar}

      <Card className="relative overflow-hidden p-6">
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className={`relative grid h-14 w-14 place-items-center rounded-full text-white ${active && liveNumber ? "bg-brand-500" : "bg-ink-300"}`}>
              {active && liveNumber && <span className="pulse-ring absolute inset-0 rounded-full bg-brand-500/40" />}
              <Phone className="relative h-6 w-6" />
            </div>
            <div>
              <p className="text-sm text-ink-500">Customers call</p>
              <p className="font-mono text-2xl font-semibold tracking-wide">{liveNumber?.number ?? "No number yet"}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 text-xs text-ink-700">
            <span className={`rounded-full px-3 py-1.5 ${active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100"}`}>
              {active ? `Blueprint v${active.version} · active` : "Not published yet"}
            </span>
            <span className="rounded-full bg-slate-100 px-3 py-1.5">{active ? `${activeToolNames.size} tools in blueprint` : `${approved.length} tools approved`}</span>
            {toolsChanged && <span className="rounded-full bg-amber-50 px-3 py-1.5 text-amber-800">Approved tools changed since v{active?.version}</span>}
            {draft && active && <span className="rounded-full bg-amber-50 px-3 py-1.5 text-amber-800">Draft v{draft.version} not published</span>}
            {liveNumber && (
              <button onClick={() => copy(liveNumber.number)} className="flex items-center gap-1.5 rounded-full bg-ink-900 px-3 py-1.5 font-semibold text-paper">
                {copied === liveNumber.number ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{" "}
                {copied === liveNumber.number ? "Copied" : "Copy number"}
              </button>
            )}
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_420px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Blueprint versions" subtitle="Each publish freezes tools and settings into a new version" />
            {blueprints.length === 0 ? (
              <p className="p-5 text-sm text-ink-500">
                No blueprint yet. <Link href="/app/discovery" className="font-semibold text-brand-700 hover:underline">Run discovery</Link> to create the first draft.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {blueprints.map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-sm font-semibold">v{b.version}</span>
                      <Badge tone={b.status === "active" ? "green" : b.status === "draft" ? "amber" : "gray"}>{b.status}</Badge>
                      <span className="text-xs text-ink-500">
                        {b.status === "draft" ? "Working copy" : `${b.agent_config?.tools?.length ?? 0} tools`}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-ink-500">
                      <span className="font-mono" title="Schema hash">{b.schema_hash.slice(0, 8)}</span>
                      <span>{new Date(b.created_at).toLocaleString()}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {active && (active.agent_config?.tools?.length ?? 0) > 0 && (
              <div className="flex flex-wrap gap-1.5 border-t border-slate-100 px-5 py-4">
                {active.agent_config!.tools!.map((t) => (
                  <span key={t.name} className="rounded-md bg-brand-50 px-2 py-1 font-mono text-[11.5px] text-brand-700">
                    {t.name}
                  </span>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader title="Phone number" subtitle="Map a Twilio number you own to this agent" />
            <div className="space-y-4 p-5">
              {numbers.length > 0 && (
                <ul className="space-y-2">
                  {numbers.map((n) => (
                    <li key={n.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
                      <span className="font-mono">{n.number}</span>
                      <span className="flex gap-1.5">
                        <Badge tone={n.active ? "green" : "gray"}>{n.active ? "Active" : "Inactive"}</Badge>
                        <Badge tone={n.twilio_sid ? "sky" : "amber"}>{n.twilio_sid ? "Twilio linked" : "Webhook not set by NEXORA"}</Badge>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  assign();
                }}
                className="flex flex-col gap-2 sm:flex-row"
              >
                <input
                  value={numberInput}
                  onChange={(e) => setNumberInput(e.target.value)}
                  placeholder="+14155550123"
                  inputMode="tel"
                  className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-sm outline-none focus:border-brand-300 focus:ring-4 focus:ring-brand-50"
                />
                <button type="submit" className={btn.dark} disabled={!numberInput.trim() || busy === "assign"}>
                  {busy === "assign" ? <RefreshCw className="h-4 w-4 animate-spin" /> : <PhoneForwarded className="h-4 w-4" />} Assign number
                </button>
              </form>
              <p className="text-xs text-ink-500">E.164 format: plus sign, country code, number. No spaces.</p>
              {assigned && (
                <div className={`rounded-xl border p-4 text-sm ${assigned.twilio_configured ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
                  <p className="font-semibold">
                    {assigned.twilio_configured
                      ? `${assigned.number} is linked. Twilio now sends calls to:`
                      : `Twilio isn't configured on the server. In the Twilio console, set ${assigned.number}'s voice webhook (HTTP POST) to:`}
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <code className="flex-1 break-all rounded-lg bg-white px-2.5 py-1.5 font-mono text-[12px] text-ink-700">{assigned.webhook}</code>
                    <button className={`${btn.secondary} !px-3 !py-1.5 text-xs`} onClick={() => copy(assigned.webhook)}>
                      {copied === assigned.webhook ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Agent settings"
              subtitle="Name, voice, greeting, languages and escalation"
              action={
                <Link href="/app/settings" className={`${btn.secondary} !px-3 !py-1.5 text-xs`}>
                  <Settings2 className="h-3.5 w-3.5" /> Edit in Settings
                </Link>
              }
            />
            {config ? (
              <div className="space-y-4 p-5 text-sm">
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded-full bg-slate-100 px-3 py-1.5">{config.agent_name || "Unnamed"}</span>
                  <span className="rounded-full bg-sky-50 px-3 py-1.5 text-sky-700">Voice · {config.voice}</span>
                  <span className="rounded-full bg-slate-100 px-3 py-1.5">Tone · {config.tone}</span>
                  <span className="rounded-full bg-slate-100 px-3 py-1.5">{config.languages.join(", ")}</span>
                </div>
                <p className="rounded-xl bg-slate-50 p-3 text-ink-700">&ldquo;{config.greeting}&rdquo;</p>
                <div className="space-y-2">
                  {rules.map((r) => (
                    <p key={r} className="flex items-start gap-2.5">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> {r}
                    </p>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  {verification.caller_id && <Badge tone="sky">Caller ID match</Badge>}
                  {verification.phone_last4 && <Badge tone="sky">Last 4 digits</Badge>}
                  <span className="flex items-center gap-1.5 text-ink-500">
                    <PhoneForwarded className="h-3.5 w-3.5" /> Escalates to <span className="font-mono">{config.escalation_number || "not set"}</span>
                  </span>
                </div>
                {draft && active && <p className="text-xs text-amber-700">Settings changes are saved to draft v{draft.version} and reach callers after you publish.</p>}
              </div>
            ) : (
              <p className="p-5 text-sm text-ink-500">Available after discovery creates your first blueprint.</p>
            )}
          </Card>
        </div>

        <Card className="flex h-[720px] flex-col lg:sticky lg:top-24">
          <CardHeader
            title="Test your agent"
            subtitle="Same tools, rules and verification as the phone line"
            action={
              <div className="flex items-center gap-2">
                {sessionId && (
                  <Badge tone={verified ? "green" : "gray"}>
                    <UserCheck className="h-3 w-3" /> {verified ? "Verified" : "Not verified"}
                  </Badge>
                )}
                <button className={`${btn.ghost} !px-2 !py-1 text-xs`} onClick={resetChat} disabled={!msgs.length && !sessionId} title="New conversation">
                  <RotateCcw className="h-3.5 w-3.5" /> New
                </button>
              </div>
            }
          />
          <div className="border-b border-slate-100 px-5 py-3">
            <label className="flex items-center gap-2 text-xs text-ink-500">
              <span className="shrink-0">Simulate caller ID</span>
              <input
                value={callerNumber}
                onChange={(e) => setCallerNumber(e.target.value)}
                disabled={!!sessionId}
                placeholder="optional, e.g. +919876500001"
                className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs outline-none focus:border-brand-300 disabled:bg-slate-50 disabled:text-ink-500"
              />
            </label>
            {sessionId && <p className="mt-1 text-[11px] text-ink-500">Caller ID is fixed for this conversation. Start a new one to change it.</p>}
          </div>
          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-slate-50/50 p-5">
            {!active && (
              <p className="rounded-xl border border-dashed border-slate-200 bg-white p-4 text-center text-sm text-ink-500">
                Publish a blueprint to test your agent here.
              </p>
            )}
            {active && greeting && msgs.length === 0 && (
              <div className="flex max-w-[90%] gap-2 opacity-70">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-sky-100 text-sky-700">
                  <Bot className="h-4 w-4" />
                </span>
                <p className="rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-3.5 py-2 text-sm text-ink-700">{greeting}</p>
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className="fade-up">
                {m.who === "caller" && (
                  <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-tr-sm bg-ink-900 px-3.5 py-2 text-sm text-white">{m.text}</p>
                )}
                {m.who === "agent" && (
                  <div className="flex max-w-[90%] gap-2">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-sky-100 text-sky-700">
                      <Bot className="h-4 w-4" />
                    </span>
                    <p className="whitespace-pre-wrap rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-3.5 py-2 text-sm text-ink-700">{m.text}</p>
                  </div>
                )}
                {m.who === "tool" && (
                  <div className="ml-9 flex w-fit max-w-[90%] items-start gap-1.5 break-all rounded-lg border border-dashed border-brand-200 bg-brand-50 px-2.5 py-1 font-mono text-[11px] text-brand-700">
                    <Sparkles className="mt-0.5 h-3 w-3 shrink-0" /> {m.text}
                  </div>
                )}
                {m.who === "system" && (
                  <p className="ml-9 flex w-fit items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
                    <ShieldCheck className="h-3 w-3" /> {m.text}
                  </p>
                )}
                {m.who === "error" && (
                  <p className="ml-9 flex w-fit items-center gap-1.5 rounded-lg bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700">
                    <AlertTriangle className="h-3 w-3" /> {m.text}
                  </p>
                )}
              </div>
            ))}
            {typing && (
              <div className="ml-9 flex w-fit gap-1 rounded-2xl border border-slate-200 bg-white px-3 py-2.5">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-300" style={{ animationDelay: `${i * 0.15}s` }} />
                ))}
              </div>
            )}
          </div>
          <div className="border-t border-slate-100 p-4">
            <div className="mb-3 flex flex-wrap gap-1.5">
              {suggestions.map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  disabled={!active || typing}
                  className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] text-ink-700 transition hover:border-brand-200 hover:text-brand-700 disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send(input);
              }}
              className="flex gap-2"
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={!active}
                placeholder={active ? "Type what a caller would say…" : "Publish a blueprint first"}
                maxLength={1000}
                className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-brand-300 focus:ring-4 focus:ring-brand-50 disabled:bg-slate-50"
              />
              <button type="submit" className={btn.primary} aria-label="Send" disabled={!active || typing || !input.trim()}>
                <Send className="h-4 w-4" />
              </button>
            </form>
            {!active && (
              <p className="mt-2 flex items-center gap-1 text-xs text-ink-500">
                <ArrowRight className="h-3 w-3" /> The test console talks to the active blueprint.
              </p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

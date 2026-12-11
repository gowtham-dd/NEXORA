"use client";

import { useRef, useState } from "react";
import { Phone, Mic, Send, Sparkles, ShieldCheck, Globe, PhoneForwarded, Copy, Check, Bot } from "lucide-react";
import { PageHeader, Card, CardHeader, Badge, btn } from "@/components/app/ui";
import { tenant, tools } from "@/lib/data";

type Msg = { who: "caller" | "agent" | "tool" | "system"; text: string };

// Scripted demo replies. In production this calls POST /chat on the backend.
function reply(input: string): Msg[] {
  const q = input.toLowerCase();
  const id = input.match(/ord\s*-?\s*\d{3,}/i)?.[0].replace(/[\s-]/g, "").toUpperCase();
  if (id) {
    return [
      { who: "system", text: "Caller verified by phone number match" },
      { who: "tool", text: `track_order(order_id="${id}") → shipped · BlueDart · ETA 12 Dec · 38 ms` },
      { who: "agent", text: `Your order ${id} has shipped with BlueDart and should arrive on 12 December.` },
    ];
  }
  if (q.includes("latest") || q.includes("my order") || q.includes("last order")) {
    return [
      { who: "system", text: "Caller verified by phone number match" },
      { who: "tool", text: "get_latest_order() → ORD1188 · packed · 29 ms" },
      { who: "agent", text: "Your latest order, ORD1188, has been packed and will ship tomorrow." },
    ];
  }
  if (q.includes("stock") || q.includes("price") || q.includes("available")) {
    return [
      { who: "tool", text: 'get_product_info(query="…") → in stock · ₹1,299 · 47 ms' },
      { who: "agent", text: "Yes, that item is in stock at 1,299 rupees." },
    ];
  }
  if (q.includes("address") || q.includes("someone") || q.includes("other")) {
    return [
      { who: "system", text: "Request refused: personal details of another customer" },
      { who: "agent", text: "I can only share order details with the account holder. Would you like me to connect you to our team?" },
    ];
  }
  return [{ who: "agent", text: "I can help with order status, payments and product availability. What would you like to know?" }];
}

const suggestions = ["Where is my order ORD1025?", "When will my last order arrive?", "Is boAt Airdopes in stock?", "Tell me the address on someone else's order"];

export default function AgentPage() {
  const [greeting, setGreeting] = useState("Welcome to ShopKart. How can I help you today?");
  const [langs, setLangs] = useState({ en: true, hi: true, ta: false });
  const [verify, setVerify] = useState({ callerId: true, last4: true, otp: false });
  const [copied, setCopied] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([{ who: "agent", text: "Welcome to ShopKart. How can I help you today?" }]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const send = (text: string) => {
    if (!text.trim() || typing) return;
    setMsgs((m) => [...m, { who: "caller", text }]);
    setInput("");
    setTyping(true);
    const out = reply(text);
    out.forEach((m, i) =>
      setTimeout(() => {
        setMsgs((prev) => [...prev, m]);
        if (i === out.length - 1) setTyping(false);
        requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: 99999, behavior: "smooth" }));
      }, 500 + i * 550),
    );
  };

  const live = tools.filter((t) => t.status === "approved");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Voice agent"
        description="Your Agent Blueprint: what the agent says, which tools it can use and how it verifies callers."
        actions={<button className={btn.primary}>Publish blueprint v5</button>}
      />

      <Card className="relative overflow-hidden p-6">
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="relative grid h-14 w-14 place-items-center rounded-full bg-brand-500 text-white">
              <span className="pulse-ring absolute inset-0 rounded-full bg-brand-500/40" />
              <Phone className="relative h-6 w-6" />
            </div>
            <div>
              <p className="text-sm text-ink-500">Customers call</p>
              <p className="font-mono text-2xl font-semibold tracking-wide">{tenant.number}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 text-xs text-ink-700">
            <span className="rounded-full bg-slate-100 px-3 py-1.5">Blueprint {tenant.blueprint} · active</span>
            <span className="rounded-full bg-slate-100 px-3 py-1.5">Gemini Live</span>
            <span className="rounded-full bg-slate-100 px-3 py-1.5">{live.length} tools live</span>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(tenant.number);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="flex items-center gap-1.5 rounded-full bg-ink-900 px-3 py-1.5 font-semibold text-paper"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "Copied" : "Copy number"}
            </button>
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_420px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Conversation" subtitle="How the agent greets and speaks" />
            <div className="space-y-5 p-5">
              <div>
                <label className="text-sm font-medium">Greeting</label>
                <textarea
                  value={greeting}
                  onChange={(e) => setGreeting(e.target.value)}
                  rows={2}
                  className="mt-2 w-full resize-none rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-brand-300 focus:ring-4 focus:ring-brand-50"
                />
              </div>
              <div>
                <p className="flex items-center gap-2 text-sm font-medium">
                  <Globe className="h-4 w-4 text-ink-500" /> Languages
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(
                    [
                      ["en", "English (India)"],
                      ["hi", "Hindi"],
                      ["ta", "Tamil"],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      onClick={() => setLangs({ ...langs, [k]: !langs[k] })}
                      className={`rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
                        langs[k] ? "border-brand-500 bg-brand-50 text-brand-700" : "border-slate-200 text-ink-700 hover:bg-slate-50"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Caller verification" subtitle="Required before any personal data is shared" />
            <div className="divide-y divide-slate-100">
              {(
                [
                  ["callerId", "Match caller's phone number", "Silent check against customers.phone"],
                  ["last4", "Ask for last 4 digits", "When calling from a different number"],
                  ["otp", "SMS one-time code", "Strongest; adds about 20 seconds"],
                ] as const
              ).map(([k, title, text]) => (
                <label key={k} className="flex cursor-pointer items-center justify-between px-5 py-4">
                  <div>
                    <p className="text-sm font-medium">{title}</p>
                    <p className="text-xs text-ink-500">{text}</p>
                  </div>
                  <button
                    role="switch"
                    aria-checked={verify[k]}
                    onClick={() => setVerify({ ...verify, [k]: !verify[k] })}
                    className={`relative h-6 w-11 rounded-full transition ${verify[k] ? "bg-brand-600" : "bg-slate-200"}`}
                  >
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${verify[k] ? "left-[22px]" : "left-0.5"}`} />
                  </button>
                </label>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader title="Rules and escalation" />
            <div className="space-y-3 p-5 text-sm">
              {[
                "Only state facts returned by a tool",
                "Read back IDs before looking them up",
                "Never read full addresses or payment details",
                "Keep answers under two sentences",
              ].map((r) => (
                <p key={r} className="flex items-center gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" /> {r}
                </p>
              ))}
              <div className="mt-4 flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                <PhoneForwarded className="h-4 w-4 text-ink-500" />
                <span className="text-ink-700">Escalate to</span>
                <span className="font-mono">+91 80 4718 0000</span>
                <Badge>Support desk</Badge>
              </div>
            </div>
          </Card>
        </div>

        <Card className="flex h-[720px] flex-col lg:sticky lg:top-24">
          <CardHeader
            title="Test your agent"
            subtitle="Same tools and rules as the phone line"
            action={
              <button className={`${btn.secondary} !px-3 !py-1.5 text-xs`}>
                <Mic className="h-3.5 w-3.5" /> Voice
              </button>
            }
          />
          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-slate-50/50 p-5">
            {msgs.map((m, i) => (
              <div key={i} className="fade-up">
                {m.who === "caller" && (
                  <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-tr-sm bg-ink-900 px-3.5 py-2 text-sm text-white">{m.text}</p>
                )}
                {m.who === "agent" && (
                  <div className="flex max-w-[90%] gap-2">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-100 text-brand-700">
                      <Bot className="h-4 w-4" />
                    </span>
                    <p className="rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-3.5 py-2 text-sm text-ink-700">{m.text}</p>
                  </div>
                )}
                {m.who === "tool" && (
                  <div className="ml-9 flex w-fit items-center gap-1.5 rounded-lg border border-dashed border-brand-200 bg-brand-50 px-2.5 py-1 font-mono text-[11px] text-brand-700">
                    <Sparkles className="h-3 w-3" /> {m.text}
                  </div>
                )}
                {m.who === "system" && (
                  <p className="ml-9 flex w-fit items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
                    <ShieldCheck className="h-3 w-3" /> {m.text}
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
                  className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] text-ink-700 transition hover:border-brand-200 hover:text-brand-700"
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
                placeholder="Type what a caller would say…"
                className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-brand-300 focus:ring-4 focus:ring-brand-50"
              />
              <button type="submit" className={btn.primary} aria-label="Send">
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </Card>
      </div>
    </div>
  );
}

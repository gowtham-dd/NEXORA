"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy, Database, Leaf, Loader2, ShieldAlert, ShieldCheck, ArrowRight, ArrowLeft, Lock } from "lucide-react";
import { PageHeader, Card, btn } from "@/components/app/ui";

type DbType = "postgres" | "mongo";

const scripts: Record<DbType, string> = {
  postgres: `-- Run as an admin on your database. Review every line first.
CREATE ROLE nexora_reader LOGIN PASSWORD 'gT9#vQ2m!xL7';
GRANT CONNECT ON DATABASE shop TO nexora_reader;
GRANT USAGE ON SCHEMA public TO nexora_reader;
GRANT SELECT ON orders, customers, shipments, payments, products TO nexora_reader;
ALTER ROLE nexora_reader SET default_transaction_read_only = on;
ALTER ROLE nexora_reader SET statement_timeout = '3s';
ALTER ROLE nexora_reader CONNECTION LIMIT 5;`,
  mongo: `// Run in mongosh as an admin. Review every line first.
use shop
db.createRole({ role: "nexoraRead", roles: [], privileges: [
  { resource: { db: "shop", collection: "" }, actions: ["listCollections", "listIndexes"] },
  { resource: { db: "shop", collection: "orders" },    actions: ["find"] },
  { resource: { db: "shop", collection: "customers" }, actions: ["find"] },
  { resource: { db: "shop", collection: "shipments" }, actions: ["find"] },
  { resource: { db: "shop", collection: "payments" },  actions: ["find"] },
  { resource: { db: "shop", collection: "products" },  actions: ["find"] }
]})
db.createUser({ user: "nexora_reader", pwd: "gT9#vQ2m!xL7", roles: ["nexoraRead"] })`,
};

const steps = ["Choose database", "Create read-only user", "Connect", "Safety checks"];

const checks = [
  "Connecting with a 5 second timeout",
  "Checking user privileges",
  "Confirming no write, update or delete access",
  "Listing visible tables and collections",
  "Encrypting and storing credentials",
];

export default function ConnectPage() {
  const [step, setStep] = useState(0);
  const [db, setDb] = useState<DbType>("mongo");
  const [copied, setCopied] = useState(false);
  const [url, setUrl] = useState("mongodb+srv://nexora_reader:••••••@cluster0.shopkart.mongodb.net/shop");
  const [progress, setProgress] = useState(0);
  const refused = /admin|root|postgres:postgres/i.test(url);

  useEffect(() => {
    if (step !== 3) return;
    const limit = refused ? 3 : checks.length;
    const id = setInterval(() => {
      setProgress((p) => {
        if (p >= limit) {
          clearInterval(id);
          return p;
        }
        return p + 1;
      });
    }, 650);
    return () => clearInterval(id);
  }, [step, refused]);

  const finished = step === 3 && progress >= (refused ? 3 : checks.length);

  return (
    <div className="space-y-6">
      <PageHeader title="Connect your database" description="NEXORA only ever needs read-only access. Your database enforces it." />

      <Card className="p-2">
        <ol className="grid grid-cols-2 gap-1 sm:grid-cols-4">
          {steps.map((s, i) => (
            <li
              key={s}
              className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm ${i === step ? "bg-brand-50 font-semibold text-brand-700" : "text-ink-500"}`}
            >
              <span
                className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                  i < step ? "bg-emerald-500 text-white" : i === step ? "bg-brand-600 text-white" : "bg-slate-100 text-ink-500"
                }`}
              >
                {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </span>
              {s}
            </li>
          ))}
        </ol>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card className="p-6 sm:p-8">
          {step === 0 && (
            <div className="fade-up">
              <h2 className="text-lg font-semibold">Which database do you use?</h2>
              <p className="mt-1 text-sm text-ink-500">We generate the right access script for it.</p>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                {(
                  [
                    { id: "postgres", name: "PostgreSQL", text: "Tables, keys and indexes", icon: Database, tint: "bg-sky-50 text-sky-600" },
                    { id: "mongo", name: "MongoDB", text: "Collections and nested documents", icon: Leaf, tint: "bg-emerald-50 text-emerald-600" },
                  ] as const
                ).map((o) => (
                  <button
                    key={o.id}
                    onClick={() => setDb(o.id)}
                    className={`rounded-2xl border-2 p-5 text-left transition ${
                      db === o.id ? "border-brand-500 bg-brand-50/40 ring-4 ring-brand-50" : "border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <span className={`grid h-11 w-11 place-items-center rounded-xl ${o.tint}`}>
                      <o.icon className="h-5 w-5" />
                    </span>
                    <p className="mt-4 font-semibold">{o.name}</p>
                    <p className="text-sm text-ink-500">{o.text}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="fade-up">
              <h2 className="text-lg font-semibold">Create a read-only user</h2>
              <p className="mt-1 text-sm text-ink-500">
                Run this script on your database. It grants read access to the listed {db === "mongo" ? "collections" : "tables"} only. Remove any you don&apos;t want shared.
              </p>
              <div className="relative mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2">
                  <span className="font-mono text-xs text-ink-500">{db === "mongo" ? "mongosh" : "psql"}</span>
                  <button
                    onClick={() => {
                      navigator.clipboard?.writeText(scripts[db]);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }}
                    className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-ink-700 hover:bg-slate-100"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <pre className="overflow-x-auto p-4 font-mono text-[12px] leading-relaxed text-ink-700">{scripts[db]}</pre>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="fade-up">
              <h2 className="text-lg font-semibold">Paste the connection URL</h2>
              <p className="mt-1 text-sm text-ink-500">Use the read-only user you just created. It is encrypted before it is stored.</p>
              <label className="mt-6 block text-sm font-medium">Connection URL</label>
              <div className="relative mt-2">
                <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" />
                <input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-3 font-mono text-[13px] outline-none transition focus:border-brand-300 focus:ring-4 focus:ring-brand-50"
                />
              </div>
              <p className="mt-3 text-xs text-ink-500">
                Tip for the demo: put <span className="font-mono">admin</span> in the URL to see NEXORA refuse a write-capable user.
              </p>
            </div>
          )}

          {step === 3 && (
            <div className="fade-up">
              <h2 className="text-lg font-semibold">Running safety checks</h2>
              <ul className="mt-6 space-y-3">
                {checks.map((c, i) => {
                  const failedHere = refused && i === 2;
                  const done = i < progress && !(refused && i >= 2) ? true : false;
                  const running = i === progress && !finished;
                  const skipped = refused && i > 2;
                  return (
                    <li key={c} className={`flex items-center gap-3 text-sm ${skipped ? "opacity-40" : ""}`}>
                      <span
                        className={`grid h-7 w-7 place-items-center rounded-full ${
                          failedHere && progress > 2
                            ? "bg-rose-500 text-white"
                            : done
                              ? "bg-emerald-500 text-white"
                              : "bg-slate-100 text-ink-500"
                        }`}
                      >
                        {failedHere && progress > 2 ? (
                          <ShieldAlert className="h-4 w-4" />
                        ) : done ? (
                          <Check className="h-4 w-4" />
                        ) : running ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />
                        )}
                      </span>
                      {c}
                    </li>
                  );
                })}
              </ul>

              {finished && refused && (
                <div className="fade-up mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-5">
                  <p className="flex items-center gap-2 font-semibold text-rose-700">
                    <ShieldAlert className="h-5 w-5" /> Connection refused for your safety
                  </p>
                  <p className="mt-1 text-sm text-rose-700/90">
                    This user can INSERT, UPDATE or DELETE. NEXORA only accepts read-only access. Please use the generated script.
                  </p>
                  <button onClick={() => setStep(1)} className={`${btn.secondary} mt-4`}>
                    <ArrowLeft className="h-4 w-4" /> Back to script
                  </button>
                </div>
              )}
              {finished && !refused && (
                <div className="fade-up mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
                  <p className="flex items-center gap-2 font-semibold text-emerald-800">
                    <ShieldCheck className="h-5 w-5" /> Connected safely
                  </p>
                  <p className="mt-1 text-sm text-emerald-800/90">
                    Read-only access confirmed. 5 collections visible. Credentials encrypted.
                  </p>
                  <Link href="/app/discovery" className={`${btn.primary} mt-4`}>
                    Run discovery <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              )}
            </div>
          )}

          {step < 3 && (
            <div className="mt-8 flex justify-between border-t border-slate-100 pt-6">
              <button onClick={() => setStep(Math.max(0, step - 1))} className={btn.ghost} disabled={step === 0}>
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
              <button onClick={() => { if (step + 1 === 3) setProgress(0); setStep(step + 1); }} className={btn.primary}>
                {step === 2 ? "Connect and check" : "Continue"} <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck className="h-4 w-4 text-emerald-600" /> Why this is safe
            </p>
            <ul className="mt-4 space-y-3 text-sm text-ink-700">
              {[
                "Your database itself blocks every write.",
                "Only the tables you grant are visible.",
                "Queries time out after 3 seconds.",
                "Personal data is masked before AI sees it.",
                "Revoke anytime: DROP the user.",
              ].map((t) => (
                <li key={t} className="flex gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  {t}
                </li>
              ))}
            </ul>
          </Card>
          <Card className="bg-brand-50/60 p-5">
            <p className="text-sm font-semibold">Prefer to start smaller?</p>
            <p className="mt-1 text-sm text-ink-500">Connect a read replica or an anonymized copy first. Production is never touched.</p>
          </Card>
        </div>
      </div>
    </div>
  );
}

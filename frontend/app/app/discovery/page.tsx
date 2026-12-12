"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CircleHelp,
  Database,
  EyeOff,
  Link2,
  Loader2,
  LogIn,
  Play,
  RefreshCw,
  Sparkles,
  Table2,
  UserRound,
} from "lucide-react";
import { Badge, Card, CardHeader, PageHeader, btn } from "@/components/app/ui";
import { ApiError, api } from "@/lib/api";

// ---------------------------------------------------------------- backend shapes (backend/app/api/setup.py, discovery/service.py)
type Field = { name: string; type?: string; pii?: string | null; primary_key?: boolean; enum?: boolean };
type Obj = { name: string; row_count: number | null; fields: Field[] };
type Rel = {
  from_object: string;
  from_field: string;
  to_object: string;
  to_field: string;
  overlap: number;
  evidence: string;
  status: "accepted" | "review" | "rejected";
};
type Identity = { object: string; key: string | null; phone_field: string | null; name_field: string | null } | null;
type Discovery = {
  blueprint_id: string;
  version: number;
  status: string;
  business: { type: string; summary: string } | null;
  identity: Identity;
  objects: Obj[];
  relationships: Rel[];
  enum_meanings: Record<string, Record<string, { meaning?: string; confidence?: number; confirmed?: boolean }>>;
};
type JobResult = {
  blueprint_id: string;
  objects: number;
  fields: number;
  relationships: number;
  pii_fields: number;
  questions: number;
  business_type: string;
};
type Job = {
  job_id: string;
  status: "queued" | "running" | "done" | "failed";
  progress: string[];
  result: Partial<JobResult>;
  error: string;
};
type Confirmation = {
  id: string;
  kind: "enum_meaning" | "relationship" | string;
  question: string;
  context: string;
  options: string[];
  suggested: string;
  answer: string | null;
};
type Conn = { connected: boolean; db_type?: string; url?: string };

const PHASES = [
  { key: "structure", name: "Structure", detail: "Reading tables and fields" },
  { key: "profiling", name: "Profiling", detail: "Sampling real values" },
  { key: "relationships", name: "Relationships", detail: "Testing value overlap" },
  { key: "pii_masking", name: "PII masking", detail: "Hiding personal data" },
  { key: "meaning", name: "Meaning", detail: "Naming the business" },
];
const POLL_MS = 1200;
const JOB_KEY = "nexora_discovery_job";

export default function DiscoveryPage() {
  const [loading, setLoading] = useState(true);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [conn, setConn] = useState<Conn | null>(null);
  const [disc, setDisc] = useState<Discovery | null>(null);
  const [questions, setQuestions] = useState<Confirmation[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [answering, setAnswering] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const timer = useRef<number | null>(null);
  const startedAt = useRef<number | null>(null);
  const alive = useRef(true);
  const pollToken = useRef(0);

  const handle = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) setNeedsLogin(true);
    else setNotice({ tone: "err", text: (e as Error).message || "Something went wrong" });
  }, []);

  const loadResults = useCallback(async () => {
    const [d, q] = await Promise.allSettled([api<Discovery>("/discovery"), api<Confirmation[]>("/confirmations")]);
    if (!alive.current) return;
    if (d.status === "fulfilled") setDisc(d.value);
    else if (d.reason instanceof ApiError && d.reason.status === 404) setDisc(null);
    else handle(d.reason);
    if (q.status === "fulfilled") setQuestions(q.value);
    else handle(q.reason);
  }, [handle]);

  const poll = useCallback(
    async (jobId: string) => {
      const token = ++pollToken.current; // a newer poll (or unmount) stops this one
      try {
        while (alive.current && token === pollToken.current) {
          const j = await api<Job>(`/discovery/${jobId}`);
          if (!alive.current || token !== pollToken.current) return;
          setJob(j);
          if (j.status === "done" || j.status === "failed") {
            sessionStorage.removeItem(JOB_KEY);
            if (startedAt.current !== null) setElapsed(Math.max(1, Math.round((Date.now() - startedAt.current) / 1000)));
            startedAt.current = null;
            if (j.status === "done") {
              await loadResults();
              setNotice({ tone: "ok", text: "Discovery finished. Review the results and answer any questions below." });
            }
            return;
          }
          await new Promise<void>((resolve) => {
            timer.current = window.setTimeout(resolve, POLL_MS);
          });
        }
      } catch (e) {
        if (!alive.current) return;
        if (e instanceof ApiError && e.status === 404) sessionStorage.removeItem(JOB_KEY);
        handle(e);
      }
    },
    [handle, loadResults],
  );

  const loadAll = useCallback(async () => {
    try {
      const c = await api<Conn>("/connections");
      if (!alive.current) return;
      setConn(c);
      if (c.connected) {
        await loadResults();
        const pending = sessionStorage.getItem(JOB_KEY);
        if (pending) poll(pending); // resume a job started before the page was left
      }
    } catch (e) {
      if (alive.current) handle(e);
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [handle, loadResults, poll]);

  useEffect(() => {
    alive.current = true;
    // loadAll awaits the API before setting any state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadAll();
    return () => {
      alive.current = false;
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, [loadAll]);

  async function run() {
    if (timer.current !== null) window.clearTimeout(timer.current);
    setNotice(null);
    setElapsed(null);
    startedAt.current = Date.now();
    try {
      const r = await api<{ job_id: string; status: Job["status"] }>("/discovery/run", { method: "POST" });
      sessionStorage.setItem(JOB_KEY, r.job_id);
      setJob({ job_id: r.job_id, status: r.status, progress: [], result: {}, error: "" });
      poll(r.job_id);
    } catch (e) {
      startedAt.current = null;
      handle(e);
    }
  }

  async function answer(c: Confirmation, value: string) {
    const v = value.trim();
    if (!v) return;
    setAnswering(c.id);
    try {
      await api(`/confirmations/${c.id}`, { json: { answer: v.slice(0, 200) } });
      await loadResults();
    } catch (e) {
      handle(e);
    } finally {
      setAnswering(null);
    }
  }

  const running = job?.status === "queued" || job?.status === "running";
  const remaining = questions.filter((q) => !q.answer).length;
  const unit = conn?.db_type === "mongo" ? "Collections" : "Tables";

  // ---------------------------------------------------------------- states before results
  if (needsLogin) {
    return (
      <div className="space-y-6">
        <PageHeader title="Discovery" description="What NEXORA learned about your database." />
        <Card className="flex flex-col items-start gap-3 p-6">
          <p className="flex items-center gap-2 font-semibold">
            <LogIn className="h-5 w-5 text-brand-600" /> Please sign in
          </p>
          <p className="text-sm text-ink-500">Your session has ended or you are not signed in.</p>
          <Link href="/login" className={btn.primary}>
            Sign in <ArrowRight className="h-4 w-4" />
          </Link>
        </Card>
      </div>
    );
  }

  const runButton = (
    <button className={disc ? btn.secondary : btn.primary} onClick={run} disabled={running || loading || !conn?.connected}>
      {running ? <Loader2 className="h-4 w-4 animate-spin" /> : disc ? <RefreshCw className="h-4 w-4" /> : <Play className="h-4 w-4" />}
      {running ? "Discovering…" : disc ? "Re-run discovery" : "Run discovery"}
    </button>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Discovery"
        description="What NEXORA learned about your database. Confirm anything it wasn't sure about."
        actions={conn?.connected ? runButton : undefined}
      />

      {notice && (
        <div
          className={`fade-up flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${
            notice.tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {notice.tone === "err" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <Check className="mt-0.5 h-4 w-4 shrink-0" />}
          <span className="flex-1">{notice.text}</span>
          {notice.tone === "err" && /connect a database/i.test(notice.text) && (
            <Link href="/app/connect" className="font-semibold underline">
              Connect now
            </Link>
          )}
        </div>
      )}

      {loading && (
        <Card className="flex items-center gap-3 p-6 text-sm text-ink-500">
          <Loader2 className="h-4 w-4 animate-spin text-brand-600" /> Loading discovery…
        </Card>
      )}

      {!loading && conn && !conn.connected && (
        <Card className="flex flex-col items-start gap-3 p-6">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-sky-50 text-sky-600">
            <Database className="h-5 w-5" />
          </span>
          <p className="font-semibold">No database connected yet</p>
          <p className="text-sm text-ink-500">Connect a read-only database first. Discovery reads its structure and a small sample of values.</p>
          <Link href="/app/connect" className={btn.primary}>
            Connect a database <ArrowRight className="h-4 w-4" />
          </Link>
        </Card>
      )}

      {!loading && conn?.connected && (job || !disc) && (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">
              {!job
                ? "Ready to discover "
                : running
                  ? "Discovery is running…"
                  : job.status === "failed"
                    ? "Discovery failed"
                    : elapsed
                      ? `Discovery finished in ${elapsed} second${elapsed === 1 ? "" : "s"}`
                      : "Discovery finished"}
              {!job && <span className="font-mono font-normal text-ink-500">{conn.url || "your database"}</span>}
            </p>
            {job &&
              (running ? (
                <Badge tone="blue">
                  <Loader2 className="h-3 w-3 animate-spin" /> {job.status === "queued" ? "Queued" : "Running"}
                </Badge>
              ) : job.status === "failed" ? (
                <Badge tone="red">Failed</Badge>
              ) : (
                <Badge tone="green">
                  <Check className="h-3 w-3" /> Complete
                </Badge>
              ))}
          </div>
          <ol className="mt-5 grid gap-3 sm:grid-cols-5">
            {PHASES.map((p, i) => {
              const done = job?.status === "done" || !!job?.progress.includes(p.key);
              const active = running && !done && (job?.progress.length ?? 0) === i;
              return (
                <li key={p.key}>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className={`h-full rounded-full transition-all duration-500 ${done ? "w-full bg-ink-900" : active ? "w-1/2 animate-pulse bg-brand-500" : "w-0"}`} />
                  </div>
                  <p className={`mt-3 flex items-center gap-1 text-xs font-semibold ${done || active ? "text-brand-700" : "text-ink-500"}`}>
                    {i + 1}. {p.name}
                    {active && <Loader2 className="h-3 w-3 animate-spin" />}
                  </p>
                  <p className="text-xs text-ink-500">{phaseDetail(p.key, p.detail, job?.status === "done" ? job.result : undefined)}</p>
                </li>
              );
            })}
          </ol>
          {job?.status === "failed" && (
            <p className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {job.error || "The job failed without a message."}
            </p>
          )}
          {!job && !disc && (
            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
              {runButton}
              <p className="text-xs text-ink-500">Usually takes under a minute. Personal data is masked before any AI sees it.</p>
            </div>
          )}
        </Card>
      )}

      {!loading && conn?.connected && disc && <Results disc={disc} unit={unit} remaining={remaining} />}

      {!loading && conn?.connected && disc && (
        <Card>
          <CardHeader
            title="Confirm what NEXORA wasn't sure about"
            subtitle={`Your answers are saved to Agent Blueprint v${disc.version}`}
            action={
              questions.length === 0 ? (
                <Badge tone="green">Nothing to confirm</Badge>
              ) : remaining === 0 ? (
                <Badge tone="green">All confirmed</Badge>
              ) : (
                <Badge tone="amber">{remaining} remaining</Badge>
              )
            }
          />
          {questions.length === 0 ? (
            <p className="px-5 py-6 text-sm text-ink-500">NEXORA was confident about everything it found. No questions for you.</p>
          ) : (
            <div className="grid gap-4 p-5 md:grid-cols-2 xl:grid-cols-3">
              {questions.map((c) => {
                const chosen = c.answer;
                const isBusy = answering === c.id;
                const custom = drafts[c.id] ?? "";
                return (
                  <div
                    key={c.id}
                    className={`rounded-2xl border p-5 transition ${chosen ? "border-emerald-200 bg-emerald-50/40" : "border-amber-200 bg-amber-50/30"}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold">{c.question}</p>
                      {isBusy && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand-600" />}
                    </div>
                    <p className="mt-1 text-xs text-ink-500">{c.context}</p>
                    {c.suggested && (
                      <p className="mt-3 flex items-center gap-1 text-[11px] font-medium text-brand-700">
                        <Sparkles className="h-3 w-3" /> AI suggests: {c.suggested}
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {c.options.map((o) => (
                        <button
                          key={o}
                          disabled={isBusy}
                          onClick={() => answer(c, o)}
                          className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:opacity-60 ${
                            chosen === o
                              ? "border-emerald-500 bg-emerald-500 text-white"
                              : "border-slate-200 bg-white text-ink-700 hover:border-slate-300"
                          }`}
                        >
                          {o}
                        </button>
                      ))}
                      {chosen && !c.options.includes(chosen) && (
                        <span className="rounded-lg border border-emerald-500 bg-emerald-500 px-3 py-1.5 text-xs font-medium text-white">{chosen}</span>
                      )}
                    </div>
                    {c.kind === "enum_meaning" && (
                      <form
                        className="mt-3 flex gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          answer(c, custom).then(() => setDrafts((d) => ({ ...d, [c.id]: "" })));
                        }}
                      >
                        <input
                          value={custom}
                          maxLength={200}
                          onChange={(e) => setDrafts((d) => ({ ...d, [c.id]: e.target.value }))}
                          placeholder="Or type your own meaning"
                          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-50"
                        />
                        <button type="submit" disabled={isBusy || !custom.trim()} className="rounded-lg bg-ink-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40">
                          Save
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-4">
            <p className="text-sm text-ink-500">
              {remaining === 0 ? "Everything is confirmed. Ready to generate tools." : "Answer the questions above to continue."}
            </p>
            {remaining === 0 ? (
              <Link href="/app/tools" className={btn.primary}>
                Generate tools <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <button className={btn.primary} disabled>
                Generate tools <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}

function phaseDetail(key: string, fallback: string, r?: Partial<JobResult>): string {
  if (!r || r.objects === undefined) return fallback;
  switch (key) {
    case "structure":
      return `${r.objects} objects, ${r.fields} fields`;
    case "relationships":
      return `${r.relationships} links accepted`;
    case "pii_masking":
      return `${r.pii_fields} fields masked`;
    case "meaning":
      return r.business_type ? `Business type: ${r.business_type}` : fallback;
    default:
      return fallback;
  }
}

// ---------------------------------------------------------------- results
function Results({ disc, unit, remaining }: { disc: Discovery; unit: string; remaining: number }) {
  const rels = disc.relationships;
  const accepted = rels.filter((r) => r.status === "accepted").length;
  const piiFields = disc.objects.reduce((n, o) => n + o.fields.filter((f) => f.pii).length, 0);
  const meanings = Object.entries(disc.enum_meanings || {});

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { icon: Table2, label: unit, value: disc.objects.length, tint: "bg-sky-50 text-sky-600" },
          { icon: Link2, label: "Relationships accepted", value: accepted, tint: "bg-violet-50 text-violet-600" },
          { icon: EyeOff, label: "PII fields masked", value: piiFields, tint: "bg-emerald-50 text-emerald-600" },
          { icon: CircleHelp, label: "Questions for you", value: remaining, tint: "bg-amber-50 text-amber-600" },
        ].map((s) => (
          <Card key={s.label} className="flex items-center gap-4 p-5">
            <span className={`grid h-11 w-11 place-items-center rounded-xl ${s.tint}`}>
              <s.icon className="h-5 w-5" />
            </span>
            <div>
              <p className="text-2xl font-semibold">{s.value}</p>
              <p className="text-xs text-ink-500">{s.label}</p>
            </div>
          </Card>
        ))}
      </div>

      {(disc.business || disc.identity) && (
        <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          {disc.business && (
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Business</p>
              <p className="mt-0.5 font-semibold capitalize">{disc.business.type}</p>
              <p className="text-sm text-ink-500">{disc.business.summary}</p>
            </div>
          )}
          {disc.identity && (
            <div className="flex items-center gap-3 rounded-xl bg-brand-50/60 px-4 py-3">
              <UserRound className="h-5 w-5 text-brand-600" />
              <div className="text-sm">
                <p className="font-semibold">
                  Callers are <span className="font-mono">{disc.identity.object}</span>
                </p>
                <p className="text-xs text-ink-500">
                  Verified by {disc.identity.phone_field ? <span className="font-mono">{disc.identity.phone_field}</span> : "phone"}
                  {disc.identity.key ? (
                    <>
                      {" "}· key <span className="font-mono">{disc.identity.key}</span>
                    </>
                  ) : null}
                </p>
              </div>
            </div>
          )}
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader title="Inferred relationships" subtitle="Proven by checking real values, not just names" />
          {rels.length === 0 ? (
            <p className="px-5 py-6 text-sm text-ink-500">No links between {unit.toLowerCase()} were found.</p>
          ) : (
            <>
              <RelGraph objects={disc.objects} rels={rels} />
              <ul className="divide-y divide-slate-100 border-t border-slate-100">
                {rels.map((r) => {
                  const pct = Math.round(r.overlap * 100);
                  return (
                    <li key={`${r.from_object}.${r.from_field}->${r.to_object}.${r.to_field}`} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                      <div className="flex flex-1 flex-wrap items-center gap-2 font-mono text-[12.5px]">
                        <span className="rounded-md bg-slate-100 px-2 py-1">
                          {r.from_object}.{r.from_field}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-ink-500" />
                        <span className="rounded-md bg-slate-100 px-2 py-1">
                          {r.to_object}.{r.to_field}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="w-28">
                          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                            <div className={`h-full rounded-full ${pct >= 95 ? "bg-emerald-500" : pct >= 80 ? "bg-amber-400" : "bg-rose-400"}`} style={{ width: `${pct}%` }} />
                          </div>
                          <p className="mt-1 text-[11px] text-ink-500" title={r.evidence}>
                            {pct}% · {r.evidence}
                          </p>
                        </div>
                        <Badge tone={r.status === "accepted" ? "green" : r.status === "review" ? "amber" : "gray"}>
                          {r.status === "accepted" ? "Accepted" : r.status === "review" ? "Review" : "Rejected"}
                        </Badge>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title={unit} subtitle="Read through your read-only user" />
            {disc.objects.length === 0 ? (
              <p className="px-5 py-6 text-sm text-ink-500">Nothing was visible to the read-only user.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {disc.objects.map((o) => {
                  const pii = o.fields.filter((f) => f.pii).length;
                  return (
                    <li key={o.name} className="flex items-center justify-between px-5 py-3.5">
                      <div>
                        <p className="font-mono text-sm font-medium">{o.name}</p>
                        <p className="text-xs text-ink-500">
                          {o.row_count == null ? "rows unknown" : `${o.row_count.toLocaleString("en-IN")} rows`} · {o.fields.length} fields
                        </p>
                      </div>
                      {pii > 0 ? (
                        <Badge tone="green">
                          <EyeOff className="h-3 w-3" /> {pii} masked
                        </Badge>
                      ) : (
                        <Badge>No PII</Badge>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {meanings.length > 0 && (
            <Card>
              <CardHeader title="Value meanings" subtitle="What coded values stand for" />
              <ul className="divide-y divide-slate-100">
                {meanings.map(([field, values]) => (
                  <li key={field} className="px-5 py-3.5">
                    <p className="font-mono text-xs font-medium text-ink-900">{field}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {Object.entries(values).map(([raw, m]) => (
                        <span
                          key={raw}
                          className={`rounded-md px-2 py-0.5 text-[11px] ring-1 ring-inset ${
                            m.confirmed ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : (m.confidence ?? 0) >= 0.8 ? "bg-slate-50 text-ink-700 ring-slate-200" : "bg-amber-50 text-amber-800 ring-amber-200"
                          }`}
                        >
                          <span className="font-mono">{raw}</span> = {m.meaning || "?"}
                        </span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- relationship graph (SVG, laid out on an ellipse)
function RelGraph({ objects, rels }: { objects: Obj[]; rels: Rel[] }) {
  const linked = new Set(rels.flatMap((r) => [r.from_object, r.to_object]));
  const names = objects.map((o) => o.name).filter((n) => linked.has(n));
  for (const n of linked) if (!names.includes(n)) names.push(n);
  if (names.length < 2) return null;

  const W = 640;
  const H = 300;
  const cx = W / 2;
  const cy = H / 2;
  const rx = names.length <= 3 ? 190 : 235;
  const ry = names.length <= 3 ? 80 : 105;
  const BOX_H = 28;
  const pos = new Map(
    names.map((n, i) => {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / names.length;
      const w = Math.min(150, 20 + n.length * 7.2);
      return [n, { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a), w }];
    }),
  );

  // Clip a segment end to the target box so the arrow head is visible.
  const clip = (from: { x: number; y: number }, to: { x: number; y: number; w: number }) => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const f = Math.min(dx ? to.w / 2 / Math.abs(dx) : Infinity, dy ? BOX_H / 2 / Math.abs(dy) : Infinity);
    return { x: to.x - dx * (f + 0.02), y: to.y - dy * (f + 0.02) };
  };

  const stroke = { accepted: "#10b981", review: "#f59e0b", rejected: "#cbd5e1" } as const;

  return (
    <div className="px-3 pt-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Relationship graph">
        <defs>
          {(Object.keys(stroke) as (keyof typeof stroke)[]).map((k) => (
            <marker key={k} id={`arrow-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill={stroke[k]} />
            </marker>
          ))}
        </defs>
        {rels.map((r) => {
          const a = pos.get(r.from_object);
          const b = pos.get(r.to_object);
          if (!a || !b || a === b) return null;
          const start = clip(b, a);
          const end = clip(a, b);
          return (
            <g key={`${r.from_object}.${r.from_field}->${r.to_object}.${r.to_field}`}>
              <title>{`${r.from_object}.${r.from_field} → ${r.to_object}.${r.to_field} (${Math.round(r.overlap * 100)}% match, ${r.status})`}</title>
              <line
                x1={start.x}
                y1={start.y}
                x2={end.x}
                y2={end.y}
                stroke={stroke[r.status] ?? stroke.rejected}
                strokeWidth={1 + 2 * r.overlap}
                strokeDasharray={r.status === "accepted" ? undefined : r.status === "review" ? "6 4" : "2 4"}
                markerEnd={`url(#arrow-${r.status in stroke ? r.status : "rejected"})`}
              />
            </g>
          );
        })}
        {names.map((n) => {
          const p = pos.get(n)!;
          return (
            <g key={n}>
              <rect x={p.x - p.w / 2} y={p.y - BOX_H / 2} width={p.w} height={BOX_H} rx={8} fill="#ffffff" stroke="#1c1917" strokeOpacity={0.18} />
              <text x={p.x} y={p.y + 4} textAnchor="middle" className="fill-ink-900 font-mono" fontSize={12}>
                {n}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="flex flex-wrap gap-4 px-2 pb-3 text-[11px] text-ink-500">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-5 bg-emerald-500" /> Accepted
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-5 border-t-2 border-dashed border-amber-500" /> Needs review
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-5 border-t-2 border-dotted border-slate-300" /> Rejected
        </span>
        <span>Thicker line = stronger value match</span>
      </div>
    </div>
  );
}

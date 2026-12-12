"use client";

// Drag-and-drop editor for the joins NEXORA inferred between tables / collections.
// Each field row has a target handle (left) and a source handle (right): drag from the CHILD column to the PARENT key.

import "@xyflow/react/dist/style.css";
import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  getBezierPath,
  useInternalNode,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  useUpdateNodeInternals,
  type Connection,
  type Edge,
  type EdgeProps,
  type FinalConnectionState,
  type InternalNode,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Check,
  CircleHelp,
  Info,
  KeyRound,
  LayoutGrid,
  Loader2,
  Lock,
  Maximize2,
  MonitorSmartphone,
  MousePointerClick,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import { Badge, Card, CardHeader, btn } from "@/components/app/ui";
import { ApiError, api } from "@/lib/api";
import type {
  DiscoveryField,
  DiscoveryObject,
  Relationship,
  RelationshipCheck,
  RelationshipDraft,
  RelationshipMutation,
  RelationshipStatus,
} from "@/lib/types";
import {
  HEADER_H,
  MAX_ROWS,
  NODE_W,
  ROW_H,
  autoLayout,
  draftProblem,
  relKey,
  shortType,
  sourceLabel,
  sourceMeta,
  withReferencedFields,
  type XY,
} from "./relationshipLayout";

// ---------------------------------------------------------------- graph types
type TableData = { name: string; rowCount: number | null; fields: DiscoveryField[]; linked: string[] };
type TableNode = Node<TableData, "table">;
type RelEdgeData = { rel?: Relationship; pending?: boolean; label?: string };
type RelEdge = Edge<RelEdgeData, "rel">;

const COLORS = {
  accepted: "#059669", // emerald-600
  review: "#d97706", // amber-600
  rejected: "#a8a29e", // stone-400
  pending: "#c4410c", // brand-600
  selected: "#c4410c",
} as const;

const PENDING_ID = "__pending__";
const layoutKey = (blueprintId: string) => `nexora_rel_layout_${blueprintId}`;

/** Lets the custom edge labels (rendered as HTML outside the SVG) select their edge. */
const SelectCtx = createContext<(id: string) => void>(() => {});

// ---------------------------------------------------------------- small hooks
function subscribeWide(cb: () => void) {
  const m = window.matchMedia("(min-width: 768px)");
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}
function useWideScreen() {
  return useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia("(min-width: 768px)").matches,
    () => true,
  );
}

function readSaved(key: string): Record<string, XY> {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "{}");
    const out: Record<string, XY> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const p = v as Partial<XY>;
      if (typeof p?.x === "number" && typeof p?.y === "number" && Number.isFinite(p.x) && Number.isFinite(p.y)) out[k] = { x: p.x, y: p.y };
    }
    return out;
  } catch {
    return {};
  }
}

function errText(e: unknown): string {
  return (e as Error)?.message || "Something went wrong";
}

const pctOf = (n: number) => Math.round(Math.max(0, Math.min(1, n || 0)) * 100);
const fmt = (n: number) => n.toLocaleString("en-IN");

// ---------------------------------------------------------------- table node
const TableNodeView = memo(function TableNodeView({ id, data, selected, isConnectable }: NodeProps<TableNode>) {
  const updateInternals = useUpdateNodeInternals();
  const frame = useRef<number | null>(null);
  const scrollable = data.fields.length > MAX_ROWS;
  const linked = useMemo(() => new Set(data.linked), [data.linked]);

  // Handle positions move when the field list scrolls; re-measure so edges follow.
  const onScroll = useCallback(() => {
    if (frame.current !== null) return;
    frame.current = window.requestAnimationFrame(() => {
      frame.current = null;
      updateInternals(id);
    });
  }, [id, updateInternals]);
  useEffect(
    () => () => {
      if (frame.current !== null) window.cancelAnimationFrame(frame.current);
    },
    [],
  );

  const handleStyle = (side: "left" | "right", on: boolean) => ({
    width: 10,
    height: 10,
    [side]: 3,
    transform: "translate(0, -50%)",
    background: on ? "#1c1917" : "#ffffff",
    border: `1.5px solid ${on ? "#1c1917" : "#a8a29e"}`,
  });

  return (
    <div
      className={`rounded-2xl border bg-white shadow-soft transition-shadow ${selected ? "border-brand-300 ring-2 ring-brand-100" : "border-slate-200"}`}
      style={{ width: NODE_W }}
    >
      <div className="flex items-center gap-2 rounded-t-2xl border-b border-slate-100 bg-paper px-3" style={{ height: HEADER_H }}>
        <Table2 className="h-4 w-4 shrink-0 text-ink-500" />
        <p className="truncate font-mono text-[13px] font-semibold text-ink-900" title={data.name}>
          {data.name}
        </p>
        <span className="ml-auto shrink-0 text-[11px] text-ink-500">{data.rowCount == null ? "" : `${fmt(data.rowCount)} rows`}</span>
      </div>
      <ul
        className={`py-1 ${scrollable ? "nowheel nodrag overflow-y-auto" : ""}`}
        style={{ maxHeight: MAX_ROWS * ROW_H + 8 }}
        onScroll={scrollable ? onScroll : undefined}
      >
        {data.fields.length === 0 && <li className="px-4 py-1 text-[11px] text-ink-500">No fields</li>}
        {data.fields.map((f) => {
          const on = linked.has(f.name);
          return (
            <li
              key={f.name}
              className={`relative flex items-center gap-1.5 px-5 text-[12px] ${on ? "bg-sand/80 font-semibold text-ink-900" : "text-ink-700"}`}
              style={{ height: ROW_H }}
              title={`${data.name}.${f.name}${f.type ? ` · ${f.type}` : ""}${f.primary_key ? " · primary key" : ""}${f.pii ? ` · personal data (${f.pii})` : ""}`}
            >
              <Handle type="target" position={Position.Left} id={`t:${f.name}`} isConnectable={isConnectable} style={handleStyle("left", on)} />
              {f.primary_key && <KeyRound className="h-3 w-3 shrink-0 text-brand-600" aria-label="Primary key" />}
              <span className="min-w-0 truncate font-mono">{f.name}</span>
              {f.pii && (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-slate-100 px-1 text-[9.5px] font-medium text-ink-700" title={`Personal data: ${f.pii}`}>
                  <Lock className="h-2.5 w-2.5" /> PII
                </span>
              )}
              <span className="ml-auto shrink-0 rounded bg-slate-50 px-1 font-mono text-[10px] font-normal text-ink-500 ring-1 ring-inset ring-slate-200">
                {shortType(f.type)}
              </span>
              <Handle type="source" position={Position.Right} id={`s:${f.name}`} isConnectable={isConnectable} style={handleStyle("right", on)} />
            </li>
          );
        })}
      </ul>
    </div>
  );
});

// ---------------------------------------------------------------- relationship edge
function clampY(y: number, n: InternalNode | undefined): number {
  if (!n) return y;
  const top = n.internals.positionAbsolute.y;
  const h = n.measured.height ?? 0;
  if (!h) return y;
  return Math.min(Math.max(y, top + HEADER_H + 8), top + h - 8);
}

const RelEdgeView = memo(function RelEdgeView(props: EdgeProps<RelEdge>) {
  const { id, source, target, sourceX, sourceY, targetX, targetY, data, selected, markerEnd } = props;
  const select = useContext(SelectCtx);
  const s = useInternalNode(source);
  const t = useInternalNode(target);
  const rel = data?.rel;

  // Field rows hidden by scrolling: pin the end to the visible part of the card.
  let sx = sourceX;
  let tx = targetX;
  let sPos = Position.Right;
  let tPos = Position.Left;
  const sy = clampY(sourceY, s);
  const ty = clampY(targetY, t);
  // Parent to the left of the child: leave from the child's left side and enter the parent's right side.
  if (s && t && source !== target) {
    const sLeft = s.internals.positionAbsolute.x;
    const tRight = t.internals.positionAbsolute.x + (t.measured.width ?? NODE_W);
    if (tRight < sLeft) {
      sx = sLeft + 3;
      tx = tRight - 3;
      sPos = Position.Left;
      tPos = Position.Right;
    }
  }
  const [path, lx, ly] = getBezierPath({ sourceX: sx, sourceY: sy, sourcePosition: sPos, targetX: tx, targetY: ty, targetPosition: tPos });

  const status = rel?.status ?? "review";
  const color = data?.pending ? COLORS.pending : selected ? COLORS.selected : COLORS[status];
  const width = data?.pending ? 2 : (status === "rejected" ? 1.25 : 1.25 + 2.75 * (rel?.overlap ?? 0)) + (selected ? 1 : 0);
  const dash = data?.pending ? "6 4" : status === "review" ? "6 4" : status === "rejected" ? "2 4" : undefined;
  const meta = sourceMeta(rel?.source);

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        interactionWidth={18}
        style={{ stroke: color, strokeWidth: width, strokeDasharray: dash, opacity: status === "rejected" && !selected && !data?.pending ? 0.55 : 1 }}
      />
      <EdgeLabelRenderer>
        <div
          className="nodrag nopan absolute"
          style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)`, pointerEvents: "all", zIndex: selected ? 10 : undefined }}
        >
          {data?.pending ? (
            <span className="rounded-full border border-brand-200 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-brand-700 shadow-soft">
              {data.label || "new link"}
            </span>
          ) : rel ? (
            <button
              type="button"
              onClick={() => select(id)}
              title={`${rel.from_object}.${rel.from_field} → ${rel.to_object}.${rel.to_field} · ${status} · ${meta.long}`}
              className={`flex items-center gap-1 rounded-full border bg-white px-1.5 py-0.5 text-[10.5px] font-semibold shadow-soft transition ${
                selected ? "border-brand-600 text-brand-700" : status === "rejected" ? "border-slate-200 text-ink-500 opacity-70" : "border-slate-200 text-ink-900 hover:border-slate-300"
              }`}
            >
              {pctOf(rel.overlap)}%
              <span className="rounded-full bg-slate-100 px-1 text-[9px] font-medium uppercase tracking-wide text-ink-500">{meta.short}</span>
            </button>
          ) : null}
        </div>
      </EdgeLabelRenderer>
    </>
  );
});

const nodeTypes = { table: TableNodeView };
const edgeTypes = { rel: RelEdgeView };

// ---------------------------------------------------------------- public component
export type RelationshipEditorProps = {
  blueprintId: string;
  /** Status of the blueprint the page is showing ("active" / "draft"). */
  blueprintStatus: string;
  objects: DiscoveryObject[];
  relationships: Relationship[];
  unit: string;
  /** Called with the server's answer after every saved change. */
  onChange: (m: RelationshipMutation) => void;
  /** Called for 401s so the page can ask the user to sign in again. */
  onUnauthorized?: () => void;
};

export default function RelationshipEditor(props: RelationshipEditorProps) {
  return (
    <ReactFlowProvider>
      <Editor {...props} />
    </ReactFlowProvider>
  );
}

type Pending = { draft: RelationshipDraft; loading: boolean; check?: RelationshipCheck; error?: string };

function Editor({ blueprintId, blueprintStatus, objects, relationships: rels, unit, onChange, onUnauthorized }: RelationshipEditorProps) {
  const rf = useReactFlow<TableNode, RelEdge>();
  const wide = useWideScreen();
  const storageKey = layoutKey(blueprintId);
  const allObjects = useMemo(() => withReferencedFields(objects, rels), [objects, rels]);

  const [nodes, setNodes, onNodesChange] = useNodesState<TableNode>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState(false);
  const checkToken = useRef(0);
  const lastKey = useRef<string | null>(null);
  const fitted = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const selected = selectedId ? rels.find((r) => relKey(r) === selectedId) ?? null : null;
  const editable = wide && !busy;

  // ------------------------------------------------ nodes: keep positions, refresh contents
  useEffect(() => {
    const linkedBy = new Map<string, Set<string>>();
    for (const r of rels) {
      if (r.status === "rejected") continue;
      linkedBy.set(r.from_object, (linkedBy.get(r.from_object) ?? new Set()).add(r.from_field));
      linkedBy.set(r.to_object, (linkedBy.get(r.to_object) ?? new Set()).add(r.to_field));
    }
    const sameBlueprint = lastKey.current === storageKey;
    if (!sameBlueprint) fitted.current = false;
    lastKey.current = storageKey;
    const saved = readSaved(storageKey);
    const auto = autoLayout(allObjects, rels);
    // Positions only come from previous state / localStorage / the layout; nothing here reads the DOM.
    setNodes((prev) => {
      const prevById = new Map(sameBlueprint ? prev.map((n) => [n.id, n]) : []);
      return allObjects.map((o) => {
        const old = prevById.get(o.name);
        return {
          id: o.name,
          type: "table" as const,
          position: old?.position ?? saved[o.name] ?? auto[o.name] ?? { x: 0, y: 0 },
          selected: old?.selected ?? false,
          data: { name: o.name, rowCount: o.row_count, fields: o.fields, linked: [...(linkedBy.get(o.name) ?? [])] },
        };
      });
    });
  }, [allObjects, rels, storageKey, setNodes]);

  // fit once per blueprint, after React Flow has measured the cards
  const initialized = useNodesInitialized();
  useEffect(() => {
    if (!initialized || fitted.current || nodes.length === 0) return;
    fitted.current = true;
    rf.fitView({ padding: 0.12 });
  }, [initialized, nodes.length, rf]);

  // ------------------------------------------------ edges are derived from the relationships
  const edges = useMemo<RelEdge[]>(() => {
    const list: RelEdge[] = rels.map((r) => {
      const id = relKey(r);
      const isSel = id === selectedId;
      const color = isSel ? COLORS.selected : COLORS[r.status] ?? COLORS.rejected;
      return {
        id,
        type: "rel",
        source: r.from_object,
        target: r.to_object,
        sourceHandle: `s:${r.from_field}`,
        targetHandle: `t:${r.to_field}`,
        selected: isSel,
        animated: r.status === "review",
        zIndex: isSel ? 10 : r.status === "rejected" ? 0 : 1,
        markerEnd: { type: MarkerType.ArrowClosed, color, width: 14, height: 14 },
        data: { rel: r },
        ariaLabel: `${r.from_object}.${r.from_field} references ${r.to_object}.${r.to_field}, ${r.status}`,
      } satisfies RelEdge;
    });
    if (pending) {
      const d = pending.draft;
      list.push({
        id: PENDING_ID,
        type: "rel",
        source: d.from_object,
        target: d.to_object,
        sourceHandle: `s:${d.from_field}`,
        targetHandle: `t:${d.to_field}`,
        selectable: false,
        zIndex: 20,
        markerEnd: { type: MarkerType.ArrowClosed, color: COLORS.pending, width: 14, height: 14 },
        data: { pending: true, label: pending.loading ? "checking…" : pending.check ? `${pctOf(pending.check.overlap)}%?` : "new link" },
      });
    }
    return list;
  }, [rels, selectedId, pending]);

  // ------------------------------------------------ actions
  const select = useCallback((id: string | null) => {
    setSelectedId(id);
    setConfirmDelete(null);
    if (id) {
      checkToken.current++;
      setPending(null);
    }
  }, []);

  const failed = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) onUnauthorized?.();
      return errText(e);
    },
    [onUnauthorized],
  );

  const runCheck = useCallback(
    async (draft: RelationshipDraft) => {
      setHint(null);
      setError(null);
      setConfirmDelete(null);
      const problem = draftProblem(draft, rels);
      if (problem) {
        checkToken.current++;
        if (problem.existing) {
          setPending(null);
          setSelectedId(relKey(problem.existing));
          setHint(problem.message);
        } else {
          setPending({ draft, loading: false, error: problem.message });
          setSelectedId(null);
        }
        return;
      }
      const token = ++checkToken.current;
      setSelectedId(null);
      setPending({ draft, loading: true });
      try {
        const check = await api<RelationshipCheck>("/discovery/relationships/check", { json: draft });
        if (alive.current && token === checkToken.current) setPending({ draft, loading: false, check });
      } catch (e) {
        if (alive.current && token === checkToken.current) setPending({ draft, loading: false, error: failed(e) });
      }
    },
    [rels, failed],
  );

  const onConnect = useCallback(
    (c: Connection) => {
      if (!c.source || !c.target || !c.sourceHandle || !c.targetHandle) return;
      runCheck({ from_object: c.source, from_field: c.sourceHandle.slice(2), to_object: c.target, to_field: c.targetHandle.slice(2) });
    },
    [runCheck],
  );

  const onConnectEnd = useCallback((_: MouseEvent | TouchEvent, state: FinalConnectionState) => {
    if (!state.isValid && state.fromNode && state.toNode && state.fromNode.id === state.toNode.id) {
      setHint("A table can't link to itself. Drop on a column in another table.");
    }
  }, []);

  const mutate = useCallback(
    async (label: string, call: () => Promise<RelationshipMutation>): Promise<RelationshipMutation | null> => {
      setBusy(label);
      setError(null);
      setHint(null);
      const wasActive = blueprintStatus === "active";
      try {
        const res = await call();
        if (!alive.current) return null;
        if (wasActive && res.blueprint_status === "draft") setDraftNote(true);
        onChange(res);
        return res;
      } catch (e) {
        if (alive.current) setError(failed(e));
        return null;
      } finally {
        if (alive.current) setBusy(null);
      }
    },
    [blueprintStatus, onChange, failed],
  );

  const save = useCallback(async () => {
    if (!pending) return;
    const d = pending.draft;
    const res = await mutate("Saving link…", () => api<RelationshipMutation>("/discovery/relationships", { json: d }));
    if (!res) return;
    setPending(null);
    const made = res.relationships.find(
      (r) => r.from_object === d.from_object && r.from_field === d.from_field && r.to_object === d.to_object && r.to_field === d.to_field,
    );
    setSelectedId(made ? relKey(made) : null);
  }, [pending, mutate]);

  const patch = useCallback(
    (r: Relationship, body: { status?: RelationshipStatus; reverse?: boolean }) =>
      mutate(body.reverse ? "Reversing…" : "Updating…", () =>
        api<RelationshipMutation>(`/discovery/relationships/${encodeURIComponent(r.id)}`, { method: "PATCH", json: body }),
      ),
    [mutate],
  );

  const remove = useCallback(
    async (r: Relationship) => {
      const res = await mutate("Deleting…", () =>
        api<RelationshipMutation>(`/discovery/relationships/${encodeURIComponent(r.id)}`, { method: "DELETE" }),
      );
      if (res) {
        setConfirmDelete(null);
        setSelectedId(null);
      }
    },
    [mutate],
  );

  const swapPending = useCallback(() => {
    if (!pending) return;
    const d = pending.draft;
    runCheck({ from_object: d.to_object, from_field: d.to_field, to_object: d.from_object, to_field: d.from_field });
  }, [pending, runCheck]);

  const cancelPending = useCallback(() => {
    checkToken.current++;
    setPending(null);
  }, []);

  const relayout = useCallback(() => {
    const auto = autoLayout(allObjects, rels);
    setNodes((ns) => ns.map((n) => ({ ...n, position: auto[n.id] ?? n.position })));
    try {
      localStorage.removeItem(storageKey);
    } catch {
      /* storage unavailable */
    }
    window.setTimeout(() => rf.fitView({ padding: 0.12, duration: 300 }), 30);
  }, [allObjects, rels, setNodes, storageKey, rf]);

  const savePositions = useCallback(() => {
    const out: Record<string, XY> = {};
    for (const n of rf.getNodes()) out[n.id] = { x: Math.round(n.position.x), y: Math.round(n.position.y) };
    try {
      localStorage.setItem(storageKey, JSON.stringify(out));
    } catch {
      /* storage full or blocked: positions just won't persist */
    }
  }, [rf, storageKey]);

  const focusRel = useCallback(
    (r: Relationship) => {
      select(relKey(r));
      if (wide) rf.fitView({ nodes: [{ id: r.from_object }, { id: r.to_object }], padding: 0.3, duration: 300, maxZoom: 1.2 });
    },
    [rf, select, wide],
  );

  const askDelete = useCallback(
    (r: Relationship) => {
      setSelectedId(relKey(r));
      setConfirmDelete(relKey(r));
      checkToken.current++;
      setPending(null);
    },
    [],
  );

  // Delete / Backspace on a selected edge asks for confirmation
  useEffect(() => {
    if (!selectedId || !wide) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable='true']")) return;
      e.preventDefault();
      setConfirmDelete(selectedId);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId, wide]);

  // ------------------------------------------------ render
  const counts = {
    accepted: rels.filter((r) => r.status === "accepted").length,
    review: rels.filter((r) => r.status === "review").length,
    rejected: rels.filter((r) => r.status === "rejected").length,
  };
  const actions = { patch, askDelete, remove, cancelDelete: () => setConfirmDelete(null) };

  return (
    <Card className="relative">
      <CardHeader
        title="Relationships"
        subtitle={`${rels.length} link${rels.length === 1 ? "" : "s"} · ${counts.accepted} accepted · ${counts.review} to review · ${counts.rejected} rejected`}
        action={
          wide ? (
            <div className="flex items-center gap-2">
              {busy && (
                <span className="flex items-center gap-1.5 text-xs text-ink-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-600" /> {busy}
                </span>
              )}
              <button type="button" className={btn.ghost} onClick={relayout} disabled={!!busy || nodes.length === 0}>
                <LayoutGrid className="h-4 w-4" /> Re-layout
              </button>
              <button type="button" className={btn.ghost} onClick={() => rf.fitView({ padding: 0.12, duration: 300 })} disabled={nodes.length === 0}>
                <Maximize2 className="h-4 w-4" /> Fit view
              </button>
            </div>
          ) : undefined
        }
      />

      {wide ? (
        <p className="flex items-center gap-2 border-b border-slate-100 px-5 py-2.5 text-xs text-ink-500">
          <MousePointerClick className="h-3.5 w-3.5 shrink-0 text-brand-600" />
          Drag from a column to the matching column in another table to define a join. Start at the child column (the one that refers), drop on the parent key.
        </p>
      ) : (
        <p className="flex items-center gap-2 border-b border-slate-100 bg-paper px-5 py-3 text-sm text-ink-700">
          <MonitorSmartphone className="h-4 w-4 shrink-0 text-ink-500" /> Use a larger screen to edit links. Here is the list of what NEXORA found.
        </p>
      )}

      {(draftNote || error || hint) && (
        <div className="space-y-2 border-b border-slate-100 px-5 py-3">
          {draftNote && (
            <p className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-700">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="flex-1">
                Changes are saved to a new draft — publish again on the{" "}
                <Link href="/app/agent" className="font-semibold underline">
                  Voice agent page
                </Link>
                .
              </span>
              <button type="button" aria-label="Dismiss" onClick={() => setDraftNote(false)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </p>
          )}
          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="flex-1">{error}</span>
              <button type="button" aria-label="Dismiss" onClick={() => setError(null)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </p>
          )}
          {hint && (
            <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <CircleHelp className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="flex-1">{hint}</span>
              <button type="button" aria-label="Dismiss" onClick={() => setHint(null)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </p>
          )}
        </div>
      )}

      {wide && (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="relative h-[560px] bg-paper" aria-label={`Relationship graph of ${unit.toLowerCase()}`}>
            {allObjects.length === 0 ? (
              <p className="grid h-full place-items-center text-sm text-ink-500">No {unit.toLowerCase()} to show.</p>
            ) : (
              <SelectCtx.Provider value={select}>
                <ReactFlow<TableNode, RelEdge>
                  nodes={nodes}
                  edges={edges}
                  nodeTypes={nodeTypes}
                  edgeTypes={edgeTypes}
                  onNodesChange={onNodesChange}
                  onNodeDragStop={savePositions}
                  onConnect={onConnect}
                  onConnectEnd={onConnectEnd}
                  isValidConnection={(c) => c.source !== c.target}
                  onEdgeClick={(_, e) => (e.id === PENDING_ID ? undefined : select(e.id))}
                  onPaneClick={() => select(null)}
                  nodesConnectable={editable}
                  deleteKeyCode={null}
                  minZoom={0.2}
                  maxZoom={2}
                  connectionRadius={24}
                  connectionLineStyle={{ stroke: COLORS.pending, strokeWidth: 2, strokeDasharray: "6 4" }}
                  defaultEdgeOptions={{ type: "rel" }}
                  proOptions={{ hideAttribution: false }}
                >
                  <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="#d6d3d1" bgColor="#faf9f6" />
                  <Controls showInteractive={false} position="bottom-left" fitViewOptions={{ padding: 0.12, duration: 300 }} />
                  <MiniMap
                    position="bottom-right"
                    pannable
                    zoomable
                    nodeColor="#f1ede6"
                    nodeStrokeColor="#d6d3d1"
                    nodeBorderRadius={8}
                    maskColor="rgba(250, 249, 246, 0.7)"
                    bgColor="#ffffff"
                    className="!rounded-xl !border !border-slate-200 !shadow-soft"
                    style={{ width: 150, height: 100 }}
                  />
                </ReactFlow>
              </SelectCtx.Provider>
            )}
          </div>

          <aside className="max-h-[560px] overflow-y-auto border-t border-slate-100 lg:border-l lg:border-t-0">
            {pending ? (
              <ConfirmPanel pending={pending} busy={!!busy} onSave={save} onSwap={swapPending} onCancel={cancelPending} />
            ) : selected ? (
              <DetailsPanel
                rel={selected}
                busy={!!busy}
                confirming={confirmDelete === relKey(selected)}
                onClose={() => select(null)}
                {...actions}
              />
            ) : (
              <HelpPanel unit={unit} />
            )}
          </aside>
        </div>
      )}

      <RelationshipList
        rels={rels}
        unit={unit}
        editable={editable}
        busy={!!busy}
        selectedId={selectedId}
        confirmDelete={confirmDelete}
        onFocus={focusRel}
        {...actions}
      />
    </Card>
  );
}

// ---------------------------------------------------------------- side panels
function Endpoints({ d }: { d: RelationshipDraft }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[12px]">
      <span className="rounded-md bg-slate-100 px-1.5 py-0.5" title="Child column (refers)">
        {d.from_object}.{d.from_field}
      </span>
      <ArrowRight className="h-3.5 w-3.5 text-ink-500" />
      <span className="rounded-md bg-slate-100 px-1.5 py-0.5" title="Parent key">
        {d.to_object}.{d.to_field}
      </span>
    </div>
  );
}

function OverlapBar({ value }: { value: number }) {
  const pct = pctOf(value);
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
      <div className={`h-full rounded-full ${pct >= 95 ? "bg-emerald-500" : pct >= 80 ? "bg-amber-400" : "bg-rose-400"}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function Examples({ title, values, tone }: { title: string; values: string[]; tone: "ok" | "bad" }) {
  if (!values?.length) return null;
  return (
    <div>
      <p className="text-[11px] font-medium text-ink-500">{title}</p>
      <div className="mt-1 flex flex-wrap gap-1">
        {values.slice(0, 8).map((v, i) => (
          <span
            key={`${v}-${i}`}
            className={`max-w-full truncate rounded px-1.5 py-0.5 font-mono text-[10.5px] ring-1 ring-inset ${
              tone === "ok" ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-rose-50 text-rose-800 ring-rose-200"
            }`}
          >
            {v}
          </span>
        ))}
      </div>
    </div>
  );
}

const verdictTone = { strong: "green", partial: "amber", weak: "red", none: "red" } as const;

function ConfirmPanel({
  pending,
  busy,
  onSave,
  onSwap,
  onCancel,
}: {
  pending: Pending;
  busy: boolean;
  onSave: () => void;
  onSwap: () => void;
  onCancel: () => void;
}) {
  const { draft: d, check, loading, error } = pending;
  const selfLink = d.from_object === d.to_object;
  return (
    <div className="space-y-4 p-5" aria-live="polite">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-brand-700">New link</p>
        <p className="mt-1 text-sm font-semibold text-ink-900">Check before saving</p>
      </div>
      <Endpoints d={d} />
      {loading && (
        <p className="flex items-center gap-2 text-sm text-ink-500">
          <Loader2 className="h-4 w-4 animate-spin text-brand-600" /> Checking real values…
        </p>
      )}
      {check && (
        <div className="space-y-3">
          <p className="text-sm text-ink-700">
            <span className="font-mono">
              {d.from_object}.{d.from_field} → {d.to_object}.{d.to_field}
            </span>{" "}
            · {pctOf(check.overlap)}% of {fmt(check.child_distinct)} values found{" "}
            <Badge tone={verdictTone[check.verdict] ?? "gray"}>{check.verdict}</Badge>
          </p>
          <OverlapBar value={check.overlap} />
          <p className="text-[11px] text-ink-500">
            {fmt(check.matched)} of {fmt(check.child_distinct)} distinct child values exist in the parent column.
          </p>
          <Examples title="Found in parent" values={check.examples_matched} tone="ok" />
          <Examples title="Not found in parent" values={check.examples_unmatched} tone="bad" />
          {check.warnings?.length > 0 && (
            <ul className="space-y-1">
              {check.warnings.map((w) => (
                <li key={w} className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-2 py-1.5 text-[11.5px] text-amber-800">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" /> {w}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {error && (
        <p className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
        <button type="button" className={btn.primary} onClick={onSave} disabled={busy || loading || selfLink}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Save link
        </button>
        <button type="button" className={btn.secondary} onClick={onSwap} disabled={busy || loading || selfLink}>
          <ArrowLeftRight className="h-4 w-4" /> Swap direction
        </button>
        <button type="button" className={btn.ghost} onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </div>
  );
}

type RelActions = {
  patch: (r: Relationship, body: { status?: RelationshipStatus; reverse?: boolean }) => void;
  askDelete: (r: Relationship) => void;
  remove: (r: Relationship) => void;
  cancelDelete: () => void;
};

const statusBadge = (s: RelationshipStatus) =>
  s === "accepted" ? <Badge tone="green">Accepted</Badge> : s === "review" ? <Badge tone="amber">Review</Badge> : <Badge tone="gray">Rejected</Badge>;

function DeleteConfirm({ rel, busy, remove, cancelDelete }: { rel: Relationship; busy: boolean } & Pick<RelActions, "remove" | "cancelDelete">) {
  return (
    <div role="alertdialog" aria-label="Confirm delete" className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
      <span className="flex-1">Delete this link? NEXORA will stop using it for joins.</span>
      <button type="button" className="rounded-lg bg-rose-600 px-2.5 py-1 font-semibold text-white disabled:opacity-50" onClick={() => remove(rel)} disabled={busy}>
        Delete
      </button>
      <button type="button" className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 font-medium text-ink-700" onClick={cancelDelete} disabled={busy}>
        Keep
      </button>
    </div>
  );
}

function DetailsPanel({
  rel,
  busy,
  confirming,
  onClose,
  patch,
  askDelete,
  remove,
  cancelDelete,
}: { rel: Relationship; busy: boolean; confirming: boolean; onClose: () => void } & RelActions) {
  const meta = sourceMeta(rel.source);
  const action = "inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-50";
  return (
    <div className="space-y-4 p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-brand-700">Selected link</p>
          <div className="mt-1 flex items-center gap-2">
            {statusBadge(rel.status)}
            <Badge tone="sky">{meta.short}</Badge>
          </div>
        </div>
        <button type="button" aria-label="Close details" className="rounded-lg p-1 text-ink-500 hover:bg-slate-100" onClick={onClose}>
          <X className="h-4 w-4" />
        </button>
      </div>
      <Endpoints d={rel} />
      <p className="text-[11px] text-ink-500">
        Child <span className="font-mono">{rel.from_object}</span> refers to parent <span className="font-mono">{rel.to_object}</span>.
      </p>
      <div>
        <div className="mb-1 flex items-center justify-between text-xs">
          <span className="text-ink-500">Values matched</span>
          <span className="font-semibold text-ink-900">{pctOf(rel.overlap)}%</span>
        </div>
        <OverlapBar value={rel.overlap} />
      </div>
      {rel.evidence && (
        <div>
          <p className="text-[11px] font-medium text-ink-500">Evidence</p>
          <p className="mt-0.5 text-xs text-ink-700">{rel.evidence}</p>
        </div>
      )}
      <p className="text-[11px] text-ink-500">Source: {meta.long}</p>

      <div className="grid grid-cols-3 gap-2 border-t border-slate-100 pt-4">
        <button
          type="button"
          className={`${action} ${rel.status === "accepted" ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-200 bg-white text-ink-900 hover:border-emerald-300"}`}
          disabled={busy || rel.status === "accepted"}
          onClick={() => patch(rel, { status: "accepted" })}
        >
          <Check className="h-3.5 w-3.5" /> Accept
        </button>
        <button
          type="button"
          className={`${action} ${rel.status === "review" ? "border-amber-400 bg-amber-400 text-white" : "border-slate-200 bg-white text-ink-900 hover:border-amber-300"}`}
          disabled={busy || rel.status === "review"}
          onClick={() => patch(rel, { status: "review" })}
        >
          <CircleHelp className="h-3.5 w-3.5" /> Review
        </button>
        <button
          type="button"
          className={`${action} ${rel.status === "rejected" ? "border-slate-400 bg-slate-400 text-white" : "border-slate-200 bg-white text-ink-900 hover:border-slate-300"}`}
          disabled={busy || rel.status === "rejected"}
          onClick={() => patch(rel, { status: "rejected" })}
        >
          <X className="h-3.5 w-3.5" /> Reject
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn.secondary} disabled={busy} onClick={() => patch(rel, { reverse: true })}>
          <ArrowLeftRight className="h-4 w-4" /> Reverse direction
        </button>
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
          disabled={busy}
          onClick={() => askDelete(rel)}
        >
          <Trash2 className="h-4 w-4" /> Delete
        </button>
      </div>
      {confirming && <DeleteConfirm rel={rel} busy={busy} remove={remove} cancelDelete={cancelDelete} />}
      <p className="text-[11px] text-ink-500">Tip: press Delete to remove the selected link.</p>
    </div>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-ink-500">
      <span className="flex items-center gap-1.5">
        <span className="h-0.5 w-5 bg-emerald-600" /> Accepted
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-0 w-5 border-t-2 border-dashed border-amber-600" /> Needs review
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-0 w-5 border-t-2 border-dotted border-slate-400" /> Rejected
      </span>
      <span>Thicker line = stronger value match</span>
      {Object.values(sourceLabel).map((s) => (
        <span key={s.short} className="flex items-center gap-1">
          <span className="rounded-full bg-slate-100 px-1 text-[9px] font-medium uppercase tracking-wide">{s.short}</span> {s.long}
        </span>
      ))}
    </div>
  );
}

function HelpPanel({ unit }: { unit: string }) {
  return (
    <div className="space-y-4 p-5 text-sm text-ink-700">
      <p className="text-xs font-medium uppercase tracking-wide text-ink-500">How to edit</p>
      <ol className="space-y-2.5 text-[13px]">
        <li className="flex gap-2">
          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-50 text-[11px] font-semibold text-brand-700">1</span>
          Drag from the dot on the right of a child column (e.g. <span className="font-mono">orders.cust_ref</span>) to the dot on the left of the
          parent key in another {unit === "Collections" ? "collection" : "table"}.
        </li>
        <li className="flex gap-2">
          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-50 text-[11px] font-semibold text-brand-700">2</span>
          NEXORA checks how many child values really exist in the parent, then you save or swap the direction.
        </li>
        <li className="flex gap-2">
          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-50 text-[11px] font-semibold text-brand-700">3</span>
          Click a line or its % label to accept, reject, reverse or delete it.
        </li>
      </ol>
      <p className="flex items-center gap-1.5 text-[12px] text-ink-500">
        <KeyRound className="h-3 w-3 text-brand-600" /> primary key · <Lock className="h-3 w-3" /> personal data
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- accessible list
function RelationshipList({
  rels,
  unit,
  editable,
  busy,
  selectedId,
  confirmDelete,
  onFocus,
  patch,
  askDelete,
  remove,
  cancelDelete,
}: {
  rels: Relationship[];
  unit: string;
  editable: boolean;
  busy: boolean;
  selectedId: string | null;
  confirmDelete: string | null;
  onFocus: (r: Relationship) => void;
} & RelActions) {
  const icon = "grid h-7 w-7 place-items-center rounded-lg border border-slate-200 bg-white text-ink-700 transition hover:border-slate-300 disabled:opacity-40";
  return (
    <div className="border-t border-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
        <p className="text-sm font-semibold">All links</p>
        <Legend />
      </div>
      {rels.length === 0 ? (
        <p className="border-t border-slate-100 px-5 py-6 text-sm text-ink-500">
          No links between {unit.toLowerCase()} yet.{editable ? " Drag between two columns above to add one." : ""}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 border-t border-slate-100" aria-label="Relationships">
          {rels.map((r) => {
            const key = relKey(r);
            const pct = pctOf(r.overlap);
            const meta = sourceMeta(r.source);
            const isSel = key === selectedId;
            return (
              <li key={key} className={`px-5 py-3 ${isSel ? "bg-brand-50/50" : ""}`}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    className="flex flex-1 flex-wrap items-center gap-2 text-left font-mono text-[12.5px]"
                    onClick={() => onFocus(r)}
                    aria-pressed={isSel}
                    title="Show in graph"
                  >
                    <span className="rounded-md bg-slate-100 px-2 py-1">
                      {r.from_object}.{r.from_field}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-ink-500" aria-label="references" />
                    <span className="rounded-md bg-slate-100 px-2 py-1">
                      {r.to_object}.{r.to_field}
                    </span>
                  </button>
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="w-24" title={r.evidence}>
                      <OverlapBar value={r.overlap} />
                      <p className="mt-1 text-[11px] text-ink-500">{pct}% match</p>
                    </div>
                    {statusBadge(r.status)}
                    <span title={meta.long} className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-ink-500">
                      {meta.short}
                    </span>
                    {editable || busy ? (
                      <div className="flex items-center gap-1">
                        <button type="button" className={icon} aria-label="Accept" title="Accept" disabled={busy || r.status === "accepted"} onClick={() => patch(r, { status: "accepted" })}>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        </button>
                        <button type="button" className={icon} aria-label="Mark for review" title="Mark for review" disabled={busy || r.status === "review"} onClick={() => patch(r, { status: "review" })}>
                          <CircleHelp className="h-3.5 w-3.5 text-amber-600" />
                        </button>
                        <button type="button" className={icon} aria-label="Reject" title="Reject" disabled={busy || r.status === "rejected"} onClick={() => patch(r, { status: "rejected" })}>
                          <X className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" className={icon} aria-label="Reverse direction" title="Reverse direction" disabled={busy} onClick={() => patch(r, { reverse: true })}>
                          <ArrowLeftRight className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" className={icon} aria-label="Delete" title="Delete" disabled={busy} onClick={() => askDelete(r)}>
                          <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
                {r.evidence && <p className="mt-1 truncate text-[11px] text-ink-500" title={r.evidence}>{r.evidence}</p>}
                {confirmDelete === key && (
                  <div className="mt-2">
                    <DeleteConfirm rel={r} busy={busy} remove={remove} cancelDelete={cancelDelete} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

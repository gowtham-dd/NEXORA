// Pure helpers for the relationship editor: node sizing, automatic layout and labels. No React, no browser APIs.
import type { DiscoveryObject, Relationship, RelationshipDraft, RelationshipSource } from "@/lib/types";

export const NODE_W = 248;
export const HEADER_H = 44;
export const ROW_H = 26;
export const MAX_ROWS = 10;
const COL_GAP = 130;
const ROW_GAP = 36;

export type XY = { x: number; y: number };

/** Stable key for a relationship (the backend id; a composite fallback for older payloads without one). */
export function relKey(r: Relationship): string {
  return r.id || `${r.from_object}.${r.from_field}->${r.to_object}.${r.to_field}`;
}

export function nodeHeight(fieldCount: number): number {
  return HEADER_H + Math.min(Math.max(fieldCount, 1), MAX_ROWS) * ROW_H + 10;
}

export const sourceLabel: Record<RelationshipSource, { short: string; long: string }> = {
  ai: { short: "AI", long: "Suggested by AI" },
  user: { short: "You", long: "Added by you" },
  declared: { short: "DB", long: "Declared in the database (foreign key)" },
  inferred: { short: "auto", long: "Found by matching real values" },
};

export function sourceMeta(s: RelationshipSource | undefined) {
  return sourceLabel[s ?? "inferred"] ?? sourceLabel.inferred;
}

/** Client-side guard before calling the server: self links and duplicates (in either direction). */
export function draftProblem(d: RelationshipDraft, rels: Relationship[]): { message: string; existing?: Relationship } | null {
  if (d.from_object === d.to_object) return { message: "A table can't link to itself. Pick a column in another table." };
  const existing = rels.find(
    (r) =>
      (r.from_object === d.from_object && r.from_field === d.from_field && r.to_object === d.to_object && r.to_field === d.to_field) ||
      (r.from_object === d.to_object && r.from_field === d.to_field && r.to_object === d.from_object && r.to_field === d.from_field),
  );
  if (existing) return { message: "That link already exists. It is selected so you can change it.", existing };
  return null;
}

/** Objects plus anything a relationship mentions that discovery didn't list, so every edge has both of its handles. */
export function withReferencedFields(objects: DiscoveryObject[], rels: Relationship[]): DiscoveryObject[] {
  const byName = new Map(objects.map((o) => [o.name, { ...o, fields: [...o.fields] }]));
  const ensure = (obj: string, field: string) => {
    let o = byName.get(obj);
    if (!o) {
      o = { name: obj, row_count: null, fields: [] };
      byName.set(obj, o);
    }
    if (!o.fields.some((f) => f.name === field)) o.fields.push({ name: field });
  };
  for (const r of rels) {
    ensure(r.from_object, r.from_field);
    ensure(r.to_object, r.to_field);
  }
  return [...byName.values()];
}

/**
 * Hub layout. Tables nobody points away from (parents) sit in the middle column; their children fan out to the
 * left and right, one column per hop. Within a column the busiest table (most incoming links) is vertically centred.
 * Tables without any link are laid out in a grid underneath.
 */
export function autoLayout(objects: DiscoveryObject[], rels: Relationship[]): Record<string, XY> {
  const names = objects.map((o) => o.name);
  const height = new Map(objects.map((o) => [o.name, nodeHeight(o.fields.length)]));
  const live = rels.filter((r) => r.status !== "rejected" && r.from_object !== r.to_object);
  const parents = new Map<string, Set<string>>(names.map((n) => [n, new Set()]));
  const incoming = new Map<string, number>(names.map((n) => [n, 0]));
  const linked = new Set<string>();
  for (const r of live) {
    parents.get(r.from_object)?.add(r.to_object);
    incoming.set(r.to_object, (incoming.get(r.to_object) ?? 0) + 1);
    linked.add(r.from_object);
    linked.add(r.to_object);
  }

  // hops to a table with no parent (cycle-safe)
  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  const hops = (n: string): number => {
    const known = depth.get(n);
    if (known !== undefined) return known;
    if (visiting.has(n)) return 0;
    visiting.add(n);
    let d = 0;
    for (const p of parents.get(n) ?? []) d = Math.max(d, 1 + hops(p));
    visiting.delete(n);
    depth.set(n, d);
    return d;
  };

  const columns = new Map<number, string[]>();
  const byDepth = new Map<number, string[]>();
  for (const n of names) {
    if (!linked.has(n)) continue;
    const d = hops(n);
    byDepth.set(d, [...(byDepth.get(d) ?? []), n]);
  }
  for (const [d, list] of byDepth) {
    list.sort((a, b) => (incoming.get(b) ?? 0) - (incoming.get(a) ?? 0) || a.localeCompare(b));
    if (d === 0) {
      columns.set(0, list);
      continue;
    }
    // alternate sides so the hub stays in the middle
    list.forEach((n, i) => {
      const col = i % 2 === 0 ? -d : d;
      columns.set(col, [...(columns.get(col) ?? []), n]);
    });
  }

  const pos: Record<string, XY> = {};
  let bottom = 0;
  let minCol = 0;
  for (const [col, list] of columns) {
    minCol = Math.min(minCol, col);
    // middle-out: busiest table in the vertical centre
    const ordered: string[] = [];
    list.forEach((n, i) => (i % 2 === 0 ? ordered.push(n) : ordered.unshift(n)));
    const total = ordered.reduce((s, n) => s + (height.get(n) ?? 0), 0) + ROW_GAP * (ordered.length - 1);
    let y = -total / 2;
    for (const n of ordered) {
      pos[n] = { x: col * (NODE_W + COL_GAP), y };
      y += (height.get(n) ?? 0) + ROW_GAP;
    }
    bottom = Math.max(bottom, y);
  }

  const loose = names.filter((n) => !linked.has(n));
  if (loose.length) {
    const perRow = Math.max(3, columns.size);
    const startX = minCol * (NODE_W + COL_GAP);
    let y = linked.size ? bottom + 60 : 0;
    for (let i = 0; i < loose.length; i += perRow) {
      const row = loose.slice(i, i + perRow);
      row.forEach((n, j) => (pos[n] = { x: startX + j * (NODE_W + COL_GAP), y }));
      y += Math.max(...row.map((n) => height.get(n) ?? 0)) + ROW_GAP;
    }
  }
  return pos;
}

export function shortType(t?: string): string {
  if (!t) return "";
  const s = t.toLowerCase().replace(/\(.*\)/, "").trim();
  const map: Record<string, string> = {
    "character varying": "text",
    varchar: "text",
    "timestamp without time zone": "timestamp",
    "timestamp with time zone": "timestamptz",
    "double precision": "float",
    objectid: "id",
  };
  const v = map[s] ?? s.split(" ")[0];
  return v.length > 10 ? `${v.slice(0, 9)}…` : v;
}

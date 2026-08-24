/**
 * What changed between two publication payloads — this library's version and the one the
 * registry serves — as rows a person can read before pressing Publish.
 *
 * Entities compare BY ID: same id with a different field is an EDIT (the registry's copy gets
 * updated in place), an id only on one side is an ADD or a REMOVE. Where the id is derived
 * from the content — a concept's name, a snippet's text — a change reads as a remove plus an
 * add, which is exactly what the engine does: mint the new, retract the old.
 */
export type DiffKind = 'source' | 'concept' | 'question' | 'snippet';
export type DiffOp = 'add' | 'remove' | 'edit';

export interface DiffRow {
  kind: DiffKind;
  op: DiffOp;
  id: string;
  label: string;
  /** For an edit: which field, from what, to what. */
  detail?: string;
}

export interface DiffPayload {
  sources: { id: string; title: string; author?: string; modality?: string; directUrl?: string }[];
  concepts: { id: string; name: string; description?: string }[];
  questions: { id: string; text: string }[];
  snippets?: { id: string; sourceId: string; text: string }[];
}

const OP_ORDER: Record<DiffOp, number> = { add: 0, edit: 1, remove: 2 };

/** The first field that differs, as "field: before → after" — or undefined when none do. */
function changed<T extends object>(before: T, after: T, fields: (keyof T & string)[]): string | undefined {
  const diffs = fields.filter((f) => (before[f] ?? '') !== (after[f] ?? ''));
  if (diffs.length === 0) return undefined;
  const f = diffs[0]!;
  const show = (v: unknown): string => (v === undefined || v === '' ? '—' : String(v));
  const head = `${f === 'directUrl' ? 'url' : f}: ${show(before[f])} → ${show(after[f])}`;
  return diffs.length > 1 ? `${head} (+${diffs.length - 1} more)` : head;
}

function diffKind<T extends { id: string }>(
  kind: DiffKind,
  local: T[],
  remote: T[],
  label: (e: T) => string,
  fields: (keyof T & string)[],
): DiffRow[] {
  const rows: DiffRow[] = [];
  const remoteById = new Map(remote.map((e) => [e.id, e]));
  const localIds = new Set(local.map((e) => e.id));
  for (const e of local) {
    const r = remoteById.get(e.id);
    if (r === undefined) rows.push({ kind, op: 'add', id: e.id, label: label(e) });
    else {
      const detail = changed(r, e, fields);
      if (detail !== undefined) rows.push({ kind, op: 'edit', id: e.id, label: label(e), detail });
    }
  }
  for (const r of remote) if (!localIds.has(r.id)) rows.push({ kind, op: 'remove', id: r.id, label: label(r) });
  return rows.sort((a, b) => OP_ORDER[a.op] - OP_ORDER[b.op]);
}

const clip = (s: string, n = 80): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Rows in reading order: sources, concepts, questions, snippets; adds, edits, removes within each. */
export function publicationDiff(local: DiffPayload, remote: DiffPayload): DiffRow[] {
  return [
    ...diffKind('source', local.sources, remote.sources, (s) => s.title, ['title', 'author', 'modality', 'directUrl']),
    ...diffKind('concept', local.concepts, remote.concepts, (c) => c.name, ['name', 'description']),
    ...diffKind('question', local.questions, remote.questions, (q) => clip(q.text), ['text']),
    ...diffKind('snippet', local.snippets ?? [], remote.snippets ?? [], (sn) => clip(sn.text), ['text']),
  ];
}

/** The registry has nothing yet: every entity is an add. */
export const EMPTY_PAYLOAD: DiffPayload = { sources: [], concepts: [], questions: [], snippets: [] };

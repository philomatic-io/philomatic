/**
 * A change list, one row per entity: the operation as a glyph (green plus, red minus, purple
 * pencil), the entity's kind as its icon, then the name — and for an edit, which field moved
 * from what to what. A row may carry a note ("stays here") where the list shows a change the
 * act it previews will NOT carry.
 */
import { Minus, PencilSimple, Plus } from '@phosphor-icons/react';
import { Icon } from './Icon';
import type { DiffOp, DiffRow } from '../lib/publication-diff';

const OP_TITLE: Record<DiffOp, string> = { add: 'added', remove: 'removed', edit: 'edited' };

export function DiffRows({ rows }: { rows: (DiffRow & { note?: string })[] }) {
  if (rows.length === 0) return null;
  return (
    <ul className="diff-rows">
      {rows.map((r) => (
        <li key={`${r.op}:${r.kind}:${r.id}`} className={`diff-row ${r.op}${r.note !== undefined ? ' stays' : ''}`}>
          <span className={`diff-op ${r.op}`} title={OP_TITLE[r.op]}>
            {r.op === 'add' ? <Plus size={12} weight="bold" /> : r.op === 'remove' ? <Minus size={12} weight="bold" /> : <PencilSimple size={12} weight="bold" />}
          </span>
          <span className="diff-kind" style={{ color: `var(--k-${r.kind})` }} title={r.kind}>
            <Icon name={r.kind} size={13} />
          </span>
          <span className="diff-label">{r.label}</span>
          {r.detail !== undefined && <em className="diff-detail">{r.detail}</em>}
          {r.note !== undefined && <span className="diff-note">{r.note}</span>}
        </li>
      ))}
    </ul>
  );
}

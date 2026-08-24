/**
 * The publish box's change list: this library's publication against the registry's copy, by id.
 */
import { describe, expect, it } from 'vitest';
import { EMPTY_PAYLOAD, publicationDiff } from '../ui/src/lib/publication-diff';

const remote = {
  sources: [
    { id: 'src_a', title: 'A', author: 'Ann', modality: 'text' },
    { id: 'src_b', title: 'B', modality: 'text' },
  ],
  concepts: [{ id: 'cpt_x', name: 'X' }],
  questions: [{ id: 'q_1', text: 'Why?' }],
  snippets: [{ id: 'snp_1', sourceId: 'src_a', text: 'a passage' }],
};

describe('publicationDiff', () => {
  it('reads adds, edits (field: before → after), and removes, by id, in kind order', () => {
    const local = {
      sources: [
        { id: 'src_a', title: 'A (2nd ed.)', author: 'Ann', modality: 'text' },
        { id: 'src_c', title: 'C', modality: 'video' },
      ],
      concepts: [{ id: 'cpt_x', name: 'X' }, { id: 'cpt_y', name: 'Y' }],
      questions: [],
      snippets: [{ id: 'snp_1', sourceId: 'src_a', text: 'a passage' }],
    };
    expect(publicationDiff(local, remote)).toEqual([
      { kind: 'source', op: 'add', id: 'src_c', label: 'C' },
      { kind: 'source', op: 'edit', id: 'src_a', label: 'A (2nd ed.)', detail: 'title: A → A (2nd ed.)' },
      { kind: 'source', op: 'remove', id: 'src_b', label: 'B' },
      { kind: 'concept', op: 'add', id: 'cpt_y', label: 'Y' },
      { kind: 'question', op: 'remove', id: 'q_1', label: 'Why?' },
    ]);
  });

  it('counts further changed fields on one edit row, and shows a cleared field as —', () => {
    const local = { ...remote, sources: [{ id: 'src_a', title: 'A2', modality: 'video' }, remote.sources[1]!] };
    const [row] = publicationDiff(local, remote);
    expect(row).toMatchObject({ op: 'edit', id: 'src_a', detail: 'title: A → A2 (+2 more)' });
    const cleared = publicationDiff({ ...remote, sources: [{ id: 'src_a', title: 'A', modality: 'text' }, remote.sources[1]!] }, remote);
    expect(cleared[0]?.detail).toBe('author: Ann → —');
  });

  it('against nothing on the registry, everything is an add; identical payloads diff to nothing', () => {
    const rows = publicationDiff(remote, EMPTY_PAYLOAD);
    expect(rows.every((r) => r.op === 'add')).toBe(true);
    expect(rows).toHaveLength(5);
    expect(publicationDiff(remote, remote)).toEqual([]);
  });
});

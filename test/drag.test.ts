/**
 * resolveDrop — the track view's whole drag matrix, as a truth table.
 *
 * Drag rules are bug-prone, so every gesture is a pure (item, target) → Plan and the rules
 * can be wrong here loudly instead of in a browser quietly. The browser tests that follow
 * only have to prove the wiring produces the right (item, target).
 *
 * The model: a drop MOVES. The strip states the resulting relation; the move retracts the
 * dragged source's other IN-CONTEXT ordering, bridges the hole it leaves, and asserts the
 * statement — context-free edges (the source page's) stay, and contradictions with them are
 * the engine's cycle guard's to refuse, not these rules'.
 */
import { describe, expect, it } from 'vitest';
import { resolveDrop, wouldCycle, type DragItem, type DropTarget } from '../ui/src/lib/drag';
import { invert, isEmpty, planCutPrecedes, planPlace, type Plan } from '../ui/src/lib/reorder';

/** a → b → c ordered IN THIS TRACK's context; `loose` is a member no edge touches;
 *  `outside` is not a member. */
const TRACK = {
  id: 'syl',
  sourceIds: ['a', 'b', 'c', 'loose'],
  sourceLevels: [['a'], ['b'], ['c']],
  precedes: [
    { srcId: 'a', dstId: 'b', trackContextId: 'syl' },
    { srcId: 'b', dstId: 'c', trackContextId: 'syl' },
  ],
};

const ctx = (aboutOf: (id: string) => string[] = () => []) => ({ track: TRACK, aboutFlavour: 'EXPLAINS', aboutOf });
const drop = (item: DragItem, target: DropTarget, c = ctx()): Plan => resolveDrop(item, target, c);

const src = (id: string, from: 'spine' | 'group' = 'spine'): DragItem => ({ kind: 'source', id, from });
const gap = (aboveId?: string, belowId?: string): DropTarget => ({ kind: 'gap', ...(aboveId !== undefined ? { aboveId } : {}), ...(belowId !== undefined ? { belowId } : {}) });

/** The PRECEDES pairs a plan ends up asserting, as "x>y". */
const asserted = (p: Plan) => p.link.filter((e) => e.type === 'PRECEDES').map((e) => `${e.srcId}>${e.dstId}`);

describe('resolveDrop — gap strips (a drop MOVES — the additive era retired with the badges)', () => {
  /** The in-context pairs a plan retracts, as "x>y". */
  const retracted = (p: Plan) => p.unlink.filter((e) => e.type === 'PRECEDES').map((e) => `${e.srcId}>${e.dstId}`);

  it('an untouched source is a pure addition: the AFTER strip asserts its one pair', () => {
    const p = drop(src('loose'), gap('a'));
    expect(asserted(p)).toEqual(['a>loose']);
    expect(p.unlink).toHaveLength(0);
  });

  it('the BEFORE strip, likewise; the BETWEEN strip asserts both pairs', () => {
    expect(asserted(drop(src('loose'), gap(undefined, 'a')))).toEqual(['loose>a']);
    expect(asserted(drop(src('loose'), gap('a', 'b')))).toEqual(['a>loose', 'loose>b']);
  });

  it('a MOVE takes the old in-context relations with it and BRIDGES the hole it leaves', () => {
    // b out of the middle, to after c: a>b and b>c go, c>b lands, and a>c bridges — without
    // the bridge, c would fall out of the order and sink to the unordered tail.
    const p = drop(src('b'), gap('c'));
    expect(retracted(p).sort()).toEqual(['a>b', 'b>c']);
    expect(asserted(p)).toEqual(['c>b', 'a>c']);
  });

  it('the bridge is skipped where the remaining order already says it', () => {
    // b dropped between a and c is exactly where it is: the statement holds, nothing moves.
    expect(isEmpty(drop(src('b'), gap('a', 'c')))).toBe(true);
  });

  it('a drop whose statement already holds is a no-op — it must not strip other relations', () => {
    expect(isEmpty(drop(src('b'), gap('a')))).toBe(true); // a>b already stored
    expect(isEmpty(drop(src('c'), gap('b')))).toBe(true);
  });

  it('CONTEXT-FREE relations are not this view’s to retract — they stay through a move', () => {
    // b is ordered in-context (a>b) and globally (b>g). Moving b before a cuts only the
    // in-context pair; the every-track one is the source page's to manage.
    const T2 = { ...TRACK, sourceIds: ['a', 'b', 'g'], precedes: [{ srcId: 'a', dstId: 'b', trackContextId: 'syl' }, { srcId: 'b', dstId: 'g' }] };
    const p = resolveDrop(src('b'), gap(undefined, 'a'), { ...ctx(), track: T2 });
    expect(p.unlink).toEqual([{ srcType: 'source', srcId: 'a', type: 'PRECEDES', dstType: 'source', dstId: 'b', trackContextId: 'syl' }]);
    expect(asserted(p)).toEqual(['b>a']);
  });

  it('an UNORDERED neighbour is a legal partner — the pair places both ends', () => {
    const p = drop(src('a'), gap('loose'));
    expect(asserted(p)).toEqual(['loose>a']);
    expect(retracted(p)).toEqual(['a>b']); // a moved: its old place goes with it
  });

  it('self-drops: a one-sided self gap is nothing; a BETWEEN keeps the other half as the move', () => {
    expect(isEmpty(drop(src('a'), gap('a')))).toBe(true);
    expect(isEmpty(drop(src('a'), gap(undefined, 'a')))).toBe(true);
    const p = drop(src('a'), gap('a', 'loose'));
    expect(asserted(p)).toEqual(['a>loose']);
    expect(retracted(p)).toEqual(['a>b']);
  });

  it('a move up past an ancestor is legal — the retraction frees what the old model refused', () => {
    // c before a: c>a plus the bridge-free cuts of b>c; a>b survives untouched.
    const p = drop(src('c'), gap(undefined, 'a'));
    expect(retracted(p)).toEqual(['b>c']);
    expect(asserted(p)).toEqual(['c>a']);
  });
});

describe('resolveDrop — a source dragged OUT of a concept group onto a strip', () => {
  const outside = src('outside', 'group');

  it('joins the track AND takes the strip meaning — one gesture, one undo', () => {
    // "Adding is not placing" guards ambiguous palette drags under chain conscription;
    // an explicit labeled strip IS the placement intent, stated.
    const plan = drop(outside, gap('a', 'b'));
    expect(plan.link.filter((e) => e.type === 'INCLUDES').map((e) => e.dstId)).toEqual(['outside']);
    expect(asserted(plan)).toEqual(['a>outside', 'outside>b']);
  });

  it('KEEPS its concepts — the drag is purely additive, stripping them is the ×', () => {
    const plan = drop(outside, gap('a', 'b'));
    expect(plan.unlink).toHaveLength(0);
  });
});

describe('resolveDrop — concepts', () => {
  it('a source dropped on a concept becomes ABOUT it', () => {
    const plan = drop(src('a'), { kind: 'concept', id: 'cpt_x' });
    expect(plan.link).toEqual([
      { srcType: 'source', srcId: 'a', type: 'ABOUT', dstType: 'concept', dstId: 'cpt_x', tags: [{ name: 'EXPLAINS' }] },
    ]);
  });

  it('a chip is the same target as a group heading — that is how INTERMEDIATE concepts are reachable', () => {
    expect(drop(src('a'), { kind: 'concept', id: 'cpt_intermediate' }).link[0]!.dstId).toBe('cpt_intermediate');
  });

  it('a CONCEPT dragged down onto a source row does the same write, from the other end', () => {
    const plan = drop({ kind: 'concept', id: 'cpt_x' }, { kind: 'source-row', id: 'a' });
    expect(plan.link).toEqual([
      { srcType: 'source', srcId: 'a', type: 'ABOUT', dstType: 'concept', dstId: 'cpt_x', tags: [{ name: 'EXPLAINS' }] },
    ]);
  });

  it('repeating a tie the source already has is a no-op — no toast, no undo entry', () => {
    expect(isEmpty(drop(src('a'), { kind: 'concept', id: 'cpt_x' }, ctx(() => ['cpt_x'])))).toBe(true);
  });

  it('a concept dropped on another concept does nothing — this view does not author prerequisites', () => {
    expect(isEmpty(drop({ kind: 'concept', id: 'cpt_x' }, { kind: 'concept', id: 'cpt_y' }))).toBe(true);
  });

  it('a source dropped on a source ROW does nothing — sources order via gap strips', () => {
    expect(isEmpty(drop(src('a'), { kind: 'source-row', id: 'b' }))).toBe(true);
  });
});

describe('planCutPrecedes — the single-relation cut (now the source page\'s affordance)', () => {
  // Context-free fixture on purpose: real libraries hold global PRECEDES (see engine read
  // ordersTrack), and a cut pinned to this track's context would miss them, retracting
  // nothing while reporting success — the retraction must match the pair AS STORED.
  const GLOBAL = { ...TRACK, precedes: [{ srcId: 'a', dstId: 'b' }, { srcId: 'b', dstId: 'c' }] };

  it('retracts the pair AS STORED, and no-ops when absent', () => {
    const cut = planCutPrecedes(GLOBAL, 'a', 'b');
    expect(cut.unlink).toEqual([
      { srcType: 'source', srcId: 'a', type: 'PRECEDES', dstType: 'source', dstId: 'b' },
    ]);
    expect(cut.link).toHaveLength(0);
    expect(isEmpty(planCutPrecedes(GLOBAL, 'b', 'a'))).toBe(true);
  });

  it('a pair stored BOTH context-free and in-context cuts as two shaped retractions', () => {
    const twin = { ...GLOBAL, precedes: [...GLOBAL.precedes, { srcId: 'a', dstId: 'b', trackContextId: 'syl' }] };
    const cut = planCutPrecedes(twin, 'a', 'b');
    expect(cut.unlink).toEqual([
      { srcType: 'source', srcId: 'a', type: 'PRECEDES', dstType: 'source', dstId: 'b' },
      { srcType: 'source', srcId: 'a', type: 'PRECEDES', dstType: 'source', dstId: 'b', trackContextId: 'syl' },
    ]);
  });

  it('planPlace is the pure move: retractions and the bridge in one plan', () => {
    const p = planPlace(TRACK, 'b', { aboveId: 'c' });
    expect(p.unlink.map((e) => `${e.srcId}>${e.dstId}`).sort()).toEqual(['a>b', 'b>c']);
    expect(p.link.map((e) => `${e.srcId}>${e.dstId}`)).toEqual(['c>b', 'a>c']);
    expect(p.link.every((e) => e.trackContextId === 'syl'), 'a move writes in-context pairs').toBe(true);
  });
});

describe('wouldCycle — the inert-strip courtesy (engine stays the authority)', () => {
  const PRE = TRACK.precedes; // a>b, b>c
  it('detects the direct and the transitive loop', () => {
    expect(wouldCycle(PRE, 'b', 'a')).toBe(true); // a already reaches b
    expect(wouldCycle(PRE, 'c', 'a')).toBe(true); // transitively
  });
  it('a self-pair is a loop by definition', () => {
    expect(wouldCycle(PRE, 'a', 'a')).toBe(true);
  });
  it('forward and unrelated pairs are clean', () => {
    expect(wouldCycle(PRE, 'a', 'c')).toBe(false); // shortcut edge, legal in a DAG
    expect(wouldCycle(PRE, 'loose', 'a')).toBe(false);
    expect(wouldCycle(PRE, 'c', 'loose')).toBe(false);
  });
});

describe('every gesture is undoable as ONE thing', () => {
  const gestures: [string, Plan][] = [
    ['after strip', drop(src('loose'), gap('a'))],
    ['between strip', drop(src('loose'), gap('a', 'b'))],
    ['join from a group', drop(src('outside', 'group'), gap('a', 'b'))],
    ['anchor to a concept', drop(src('a'), { kind: 'concept', id: 'cpt_x' })],
    ['single-relation cut', planCutPrecedes(TRACK, 'a', 'b')],
    ['move', planPlace(TRACK, 'b', { aboveId: 'c' })],
  ];
  for (const [name, plan] of gestures) {
    it(`${name}: the inverse retracts everything it asserted, and vice versa`, () => {
      expect(invert(plan).unlink).toEqual(plan.link);
      expect(invert(plan).link).toEqual(plan.unlink);
      expect(invert(invert(plan))).toEqual(plan);
    });
  }
});

/**
 * The track header's standing, in one probe and two rows.
 *
 * Row one wears the registry's tallies — how many forked this publication, how many follow
 * it. The status row says where the library stands against the registry: not published,
 * up to date, N unpublished changes (the same diff the publish box lists), or the registry
 * being newer — each pill the opener of the publishing section, so the standing and the act
 * share a glance. A fork's lineage chip and its propose opener sit beside, after a hairline.
 *
 * One hook, one answer object: every value the header shows comes from a single probe of the
 * selected track, re-run on the engine's epoch. There is no per-row cache to keep coherent.
 */
import { CaretRight, GitFork, PaperPlaneTilt, UploadSimple, UsersThree } from '@phosphor-icons/react';
import { useEffect, useState, type ReactNode } from 'react';
import { useEngine } from '../engine-context';
import { EMPTY_PAYLOAD, publicationDiff, type DiffPayload } from '../lib/publication-diff';
import { ForkChip } from './ForkChip';

export type SyncState = 'unpublished' | 'current' | 'ahead' | 'behind';

export interface TrackStatus {
  trackId: string;
  state: SyncState;
  /** Entities the push would change, once known (ahead/behind only). */
  changes?: number;
  followers?: number;
  forks?: number;
}

/** The probe: publication meta → registry meta → (when the two differ) the change count. */
async function probe(
  client: { publicationMeta(ref: string): Promise<{ contentHash: string; trackId: string } | undefined>; publication(ref: string): Promise<unknown | undefined>; getRegistry(): Promise<{ registry: string } | undefined> },
  trackId: string,
  published: boolean,
): Promise<TrackStatus> {
  if (!published) return { trackId, state: 'unpublished' };
  const meta = await client.publicationMeta(trackId);
  const registry = (await client.getRegistry().catch(() => undefined))?.registry;
  if (meta === undefined || registry === undefined) return { trackId, state: 'unpublished' };
  const r = await fetch(`${registry}/t/${encodeURIComponent(meta.trackId)}.json?meta=1`).catch(() => undefined);
  const reg = r !== undefined && r.ok ? ((await r.json()) as { contentHash: string; followers?: number; forks?: number }) : undefined;
  const counts = reg !== undefined ? { ...(reg.followers !== undefined ? { followers: reg.followers } : {}), ...(reg.forks !== undefined ? { forks: reg.forks } : {}) } : {};
  if (reg !== undefined && reg.contentHash === meta.contentHash) return { trackId, state: 'current', ...counts };
  // Behind = the registry moved past us (our hash is in its archive); ahead = we moved past it,
  // or it has nothing yet.
  let state: SyncState = 'ahead';
  if (reg !== undefined) {
    const mine = await fetch(`${registry}/t/${encodeURIComponent(meta.trackId)}.json?version=${meta.contentHash}`).catch(() => undefined);
    if (mine !== undefined && mine.ok) state = 'behind';
  }
  const local = (await client.publication(trackId)) as { payload: DiffPayload } | undefined;
  let changes: number | undefined;
  if (local !== undefined) {
    let remote: DiffPayload = EMPTY_PAYLOAD;
    if (reg !== undefined) {
      const b = await fetch(`${registry}/t/${encodeURIComponent(meta.trackId)}.json`, { headers: { accept: 'application/json' } }).catch(() => undefined);
      if (b !== undefined && b.ok) remote = ((await b.json()) as { payload: DiffPayload }).payload;
    }
    changes = publicationDiff(local.payload, remote).length;
  }
  return { trackId, state, ...(changes !== undefined ? { changes } : {}), ...counts };
}

/** The selected track's standing; undefined until the probe answers for THIS track. */
export function useTrackStatus(trackId: string | undefined, published: boolean): TrackStatus | undefined {
  const { client, epoch } = useEngine();
  const [status, setStatus] = useState<TrackStatus | undefined>();
  useEffect(() => {
    if (trackId === undefined) return;
    let live = true;
    void probe(client, trackId, published).then((s) => live && setStatus(s));
    return () => {
      live = false;
    };
  }, [client, trackId, published, epoch]);
  return status?.trackId === trackId ? status : undefined;
}

/** Row one: the tallies, where the registry has any. */
export function TrackCounters({ status }: { status: TrackStatus | undefined }) {
  if (status === undefined || status.state === 'unpublished') return null;
  return (
    <>
      {status.forks !== undefined && status.forks > 0 && (
        <span className="count-pill" title={`${status.forks} ${status.forks === 1 ? 'person has' : 'people have'} forked this publication`}>
          <GitFork size={12} /> {status.forks} fork{status.forks === 1 ? '' : 's'}
        </span>
      )}
      {status.followers !== undefined && (
        <span className="count-pill" title={`${status.followers} ${status.followers === 1 ? 'person follows' : 'people follow'} this track`}>
          <UsersThree size={12} /> {status.followers} following
        </span>
      )}
    </>
  );
}

const LABEL: Record<SyncState, string> = {
  unpublished: 'not published',
  current: 'published',
  ahead: 'unpublished changes',
  behind: 'published · registry is newer',
};
const TITLE: Record<SyncState, string> = {
  unpublished: 'only in your library — not on the registry',
  current: 'your library and the published version match',
  ahead: 'your library has changes the published version does not',
  behind: 'the registry has a newer version than this library — pushed from somewhere else',
};

/** The status row: the sync pill and publish opener, then a fork's lineage and propose opener. */
export function TrackStatusRow({
  status,
  origin,
  open,
  onToggle,
}: {
  status: TrackStatus | undefined;
  origin?: { trackId: string; url?: string };
  open?: 'publish' | 'propose';
  onToggle: (mode: 'publish' | 'propose') => void;
}) {
  const changes = status?.changes;
  // A hash that moved with nothing in the diff (an ordering nudge, a tag) reads as
  // published — "0 unpublished changes" is a number where a word belongs.
  const state: SyncState = status?.state === 'ahead' && changes === 0 ? 'current' : (status?.state ?? 'unpublished');
  const label =
    state === 'ahead' && changes !== undefined ? `${changes} unpublished change${changes === 1 ? '' : 's'}` : LABEL[state];
  const openerLabel = state === 'current' ? 'publishing' : state === 'unpublished' ? 'publish' : 'publish changes';
  const chip: ReactNode = (
    <button
      type="button"
      className={`status-pill sync ${state}${open === 'publish' ? ' on' : ''}`}
      title={`${TITLE[state]} — open publishing`}
      onClick={() => onToggle('publish')}
    >
      <span className="status-dot" />
      {label}
      {(state === 'ahead' || state === 'behind') && <CaretRight size={10} className="status-caret" />}
    </button>
  );
  return (
    <div className="track-chips">
      {chip}
      <button className={open === 'publish' ? 'pub-head-btn on' : 'pub-head-btn'} title="open publishing — the public copy, the registry, the community" onClick={() => onToggle('publish')}>
        <UploadSimple size={12} /> {openerLabel}
      </button>
      {origin !== undefined && (
        <ForkChip key={origin.trackId} origin={origin} divider>
          {origin.url !== undefined && (
            <button className={open === 'propose' ? 'pub-head-btn on' : 'pub-head-btn'} title="pull what upstream changed, or propose your changes to its owner" onClick={() => onToggle('propose')}>
              <PaperPlaneTilt size={12} /> propose changes
            </button>
          )}
        </ForkChip>
      )}
    </div>
  );
}

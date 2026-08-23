/**
 * A fork's lineage as a chip — "forked from <owner>" — linking to the original, with the
 * fork's own act (propose) beside it. Your OWN published track, re-imported, is not a fork of
 * anyone: where this origin's registry says the upstream is yours, nothing renders, button
 * included. The owner's public handle comes from the registry's meta probe; until it answers
 * (or where the origin is a file, not a registry) the chip names the track id instead.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { communityOf } from '../lib/community';

export function ForkChip({ origin, children }: { origin: { trackId: string; url?: string }; children?: ReactNode }) {
  const [owner, setOwner] = useState<string | undefined>();
  const [mine, setMine] = useState(false);
  useEffect(() => {
    if (origin.url === undefined) return;
    let live = true;
    void fetch(`${origin.url}.json?meta=1`, { headers: { accept: 'application/json' } })
      .then((r) => (r.ok ? (r.json() as Promise<{ owner?: string; author?: string }>) : undefined))
      .then((m) => live && m !== undefined && setOwner(m.owner ?? m.author))
      .catch(() => undefined);
    if (origin.url.startsWith(window.location.origin + '/')) {
      void communityOf(origin.trackId).then((v) => live && v?.owner === true && setMine(true));
    }
    return () => {
      live = false;
    };
  }, [origin.url, origin.trackId]);
  if (mine) return null;
  const label = `forked from ${owner ?? origin.trackId}`;
  return (
    <span className="track-chip-pair">
      {origin.url !== undefined ? (
        <a className="chip fork-chip" href={origin.url} target="_blank" rel="noreferrer" title={`the track this was forked from (${origin.trackId}) — open its public page`}>
          {label}
        </a>
      ) : (
        <span className="chip fork-chip" title={`the track this was forked from (${origin.trackId})`}>{label}</span>
      )}
      {children}
    </span>
  );
}

/**
 * A fork's lineage as a chip — "forked from <owner>" — linking to the original, with the
 * fork's own act (propose) beside it. Your OWN published track, re-imported, is not a fork of
 * anyone: where the upstream turns out to be yours, nothing renders, button included.
 *
 * The owner's public handle comes from the registry's meta probe. A lineage recorded without
 * a URL (older imports) is resolved against the registry that served this page. An upstream
 * the registry no longer has is said so, by id, with nowhere to link.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { communityOf } from '../lib/community';
import { hostedIdentity } from '../lib/hosted';

export function ForkChip({ origin, children }: { origin: { trackId: string; url?: string }; children?: ReactNode }) {
  const [owner, setOwner] = useState<string | undefined>();
  const [mine, setMine] = useState(false);
  const [gone, setGone] = useState(false);
  const url = origin.url ?? `${window.location.origin}/t/${encodeURIComponent(origin.trackId)}`;
  useEffect(() => {
    let live = true;
    // Two ways to learn it is yours, because the recorded origin may name this registry by a
    // different host than the page (localhost vs 127.0.0.1): the upstream's owner handle
    // against your own, and — same-origin — the community view's direct answer.
    void Promise.all([
      fetch(`${url}.json?meta=1`, { headers: { accept: 'application/json' } })
        .then((r) => (r.ok ? (r.json() as Promise<{ owner?: string; author?: string }>) : r.status === 404 ? null : undefined))
        .catch(() => undefined),
      hostedIdentity().catch(() => undefined),
    ]).then(([m, me]) => {
      if (!live) return;
      if (m === null) {
        setGone(true);
        return;
      }
      if (m === undefined) return;
      setOwner(m.owner ?? m.author);
      if (m.owner !== undefined && me?.account?.username !== undefined && m.owner === me.account.username) setMine(true);
    });
    if (url.startsWith(window.location.origin + '/')) {
      void communityOf(origin.trackId).then((v) => live && v?.owner === true && setMine(true));
    }
    return () => {
      live = false;
    };
  }, [url, origin.trackId]);
  if (mine) return null;
  const label = `forked from ${owner ?? origin.trackId}`;
  return (
    <span className="track-chip-pair">
      {gone ? (
        <span className="chip fork-chip gone" title={`forked from ${origin.trackId} — the original is no longer on the registry`}>
          {label} · gone
        </span>
      ) : (
        <a className="chip fork-chip" href={url} target="_blank" rel="noreferrer" title={`the track this was forked from (${origin.trackId}) — open its public page`}>
          {label}
        </a>
      )}
      {children}
    </span>
  );
}

/**
 * A fork's lineage as a chip — "forked from <owner>" — linking to the original, with the
 * fork's own act (propose) beside it. Your OWN published track, re-imported, is not a fork of
 * anyone: where the upstream turns out to be yours, nothing renders, button included.
 *
 * The owner's public handle comes from the registry's meta probe. A lineage recorded without
 * a URL (older imports) is resolved against the registry that served this page. An upstream
 * the registry no longer has is said so, by id, with nowhere to link.
 *
 * ONE answer per upstream URL, held together: the chip renders from the answer for the URL it
 * is showing and from nothing else, so a result for the previous track can never leak onto
 * this one (three separate flags did exactly that — "gone" outlived the track it was true of).
 */
import { useEffect, useState, type ReactNode } from 'react';
import { communityOf } from '../lib/community';
import { hostedIdentity } from '../lib/hosted';

interface Upstream {
  url: string;
  state: 'gone' | 'mine' | 'theirs' | 'unknown';
  owner?: string;
}

async function probe(url: string, trackId: string): Promise<Upstream> {
  const sameOrigin = url.startsWith(window.location.origin + '/');
  const [meta, me, community] = await Promise.all([
    fetch(`${url}.json?meta=1`, { headers: { accept: 'application/json' } })
      .then((r) => (r.ok ? (r.json() as Promise<{ owner?: string; author?: string }>) : r.status === 404 ? null : undefined))
      .catch(() => undefined),
    hostedIdentity().catch(() => undefined),
    sameOrigin ? communityOf(trackId).catch(() => undefined) : Promise.resolve(undefined),
  ]);
  if (meta === null) return { url, state: 'gone' };
  const owner = meta?.owner ?? meta?.author;
  // Yours by the registry's direct answer (same-origin) or by handle — the recorded origin may
  // name this registry by a different host than the page (localhost vs 127.0.0.1).
  const mine = community?.owner === true || (meta?.owner !== undefined && meta.owner === me?.account?.username);
  return { url, state: mine ? 'mine' : meta === undefined ? 'unknown' : 'theirs', ...(owner !== undefined ? { owner } : {}) };
}

export function ForkChip({ origin, children }: { origin: { trackId: string; url?: string }; children?: ReactNode }) {
  const url = origin.url ?? `${window.location.origin}/t/${encodeURIComponent(origin.trackId)}`;
  const [answer, setAnswer] = useState<Upstream | undefined>();
  useEffect(() => {
    let live = true;
    void probe(url, origin.trackId).then((a) => live && setAnswer(a));
    return () => {
      live = false;
    };
  }, [url, origin.trackId]);

  // Not yet answered for THIS url: show the plain lineage, never a previous track's verdict.
  const a = answer?.url === url ? answer : undefined;
  if (a?.state === 'mine') return null;
  const label = `forked from ${a?.owner ?? origin.trackId}`;
  return (
    <span className="track-chip-pair">
      {a?.state === 'gone' ? (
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

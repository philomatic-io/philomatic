/**
 * A fork's lineage as a chip: "forked from <owner>/<trackId>", linking to the original. The
 * owner's public handle comes from the registry's meta probe; until it answers (or where the
 * origin is a file, not a registry) the chip shows the track id alone.
 */
import { useEffect, useState } from 'react';

export function ForkChip({ origin }: { origin: { trackId: string; url?: string } }) {
  const [owner, setOwner] = useState<string | undefined>();
  useEffect(() => {
    if (origin.url === undefined) return;
    let live = true;
    void fetch(`${origin.url}.json?meta=1`, { headers: { accept: 'application/json' } })
      .then((r) => (r.ok ? (r.json() as Promise<{ owner?: string; author?: string }>) : undefined))
      .then((m) => live && m !== undefined && setOwner(m.owner ?? m.author))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [origin.url]);
  const label = `forked from ${owner !== undefined ? `${owner}/` : ''}${origin.trackId}`;
  return origin.url !== undefined ? (
    <a className="chip fork-chip" href={origin.url} target="_blank" rel="noreferrer" title="the track this was forked from — open its public page">
      {label}
    </a>
  ) : (
    <span className="chip fork-chip" title="the track this was forked from">{label}</span>
  );
}

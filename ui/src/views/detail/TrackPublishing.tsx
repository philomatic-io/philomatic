import { useAction, useEngine } from '../../engine-context';
import { Copy, GitBranch } from '@phosphor-icons/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { currentBackend, serverBase } from '../../lib/backend-pref';
import { unavailable } from '../../lib/capabilities';
import { hostedIdentity, signInHere, type HostedIdentity } from '../../lib/hosted';
import { communityOf, setCommunity } from '../../lib/community';
import { diffUpstream, proposeUpstream, type UpstreamDiff } from '../../lib/propose-upstream';
import { EMPTY_PAYLOAD, publicationDiff, type DiffPayload, type DiffRow } from '../../lib/publication-diff';
import { DiffRows } from '../../components/DiffRows';
import { VisibilitySwitch } from '../../components/VisibilitySwitch';
import { TrackCommunity } from './TrackCommunity';

/** Which header button opened the section: the publish box, or a fork's upstream row. */
export type PublishingMode = 'publish' | 'propose';

/** The publishing section of a track — opened from the header's publish/propose buttons,
 *  closed by a click anywhere outside it. Publish/unpublish, the public link, the registry
 *  push, the community panel; for a fork, pull and propose. */
export function TrackPublishing({
  track,
  mode,
  onClose,
}: {
  track: {
    id: string;
    title: string;
    published?: { at: number; license: string };
    /** Fork lineage: where this track came from, and the base version last seen. */
    origin?: { trackId: string; contentHash: string; url?: string };
  };
  mode: PublishingMode;
  onClose: () => void;
}) {
  const { client, refresh, notify } = useEngine();
  const act = useAction();
  const [license, setLicense] = useState('CC-BY-SA-4.0');
  // Visibility is part of the publishing DECISION, not a setting discovered
  // later: public (the default, the commons) or unlisted (off the listing, reachable by link).
  const [unlisted, setUnlisted] = useState(false);
  /** Local copy vs the registry's: 'absent' (never pushed), 'behind' (edited since), 'current'. */
  const [syncState, setSyncState] = useState<'absent' | 'behind' | 'current' | undefined>();
  /** The PUBLISHED identity — differs from track.id when published AS your own version.
   *  Every registry-side lookup (meta, community, the public link) keys on THIS. */
  const [pubId, setPubId] = useState<string | undefined>();
  /** The registry refused the name (it belongs to someone else) — offer publishing YOUR version. */
  const [collision, setCollision] = useState(false);
  const [ownTitle, setOwnTitle] = useState('');
  /** Upstream, for a FORK: has the track this came from moved past our base? */
  const [upstream, setUpstream] = useState<'current' | 'updates' | undefined>();
  const [pulling, setPulling] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [epochNudge, setEpochNudge] = useState(0);
  /** A fork of a track SOMEONE ELSE owns on this registry — a push under its name can only be
   *  refused, so the box offers what can work (your own version) instead of the refusal. */
  const [foreign, setForeign] = useState<boolean | undefined>();

  // It sits directly under the frozen header, so bringing it into view is scrolling the pane
  // to its top — `scrollIntoView` would tuck it under the sticky bar.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    rootRef.current?.closest('.pane.detail')?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [mode]);

  // CAN this page publish? The in-browser engine can — same-origin, with the session cookie —
  // whenever the page was served by a registry. The old gate asked only which BACKEND
  // was in use and so hid publishing from every browser library, including a signed-in one on
  // philomatic.io. The honest question is about the ORIGIN, and only
  // the server can answer it, so it is asked rather than assumed.
  const [registryHere, setRegistryHere] = useState<string | null | undefined>(undefined);
  // WHO is publishing: where this registry has accounts, a publication
  // needs one — so a signed-out person gets a sign-in ask HERE, not a Publish button that
  // "succeeds" locally and lands nowhere. A self-hosted server (hosted false) is left alone.
  const [identity, setIdentity] = useState<HostedIdentity | undefined>();
  useEffect(() => {
    let live = true;
    void client
      .getRegistry()
      .then((r) => live && setRegistryHere(r?.registry ?? null))
      .catch(() => live && setRegistryHere(null));
    void hostedIdentity().then((i) => live && setIdentity(i));
    return () => {
      live = false;
    };
  }, [client]);

  // IS the public copy the current one? (a source added after
  // publishing never reached the registry, and nothing said so — the page just showed the old
  // version.) Compare content hashes: the local publication's against the registry entry's.
  useEffect(() => {
    if (track.published === undefined || registryHere === undefined || registryHere === null) {
      setSyncState(undefined);
      setPubId(undefined);
      return;
    }
    let live = true;
    void (async () => {
      const local = await client.publicationMeta(track.id);
      if (local === undefined) return;
      if (live) setPubId(local.trackId);
      try {
        const r = await fetch(`${registryHere}/t/${encodeURIComponent(local.trackId)}.json?meta=1`);
        if (!live) return;
        if (r.status === 404 || r.status === 410) setSyncState('absent');
        else if (r.ok) setSyncState(((await r.json()) as { contentHash: string }).contentHash === local.contentHash ? 'current' : 'behind');
      } catch {
        /* registry unreachable — claim nothing */
      }
    })();
    return () => {
      live = false;
    };
  }, [client, track.id, track.published, registryHere, epochNudge]);

  // WHAT the push would change: this library's bundle against the registry's current copy,
  // so "Publish the update" is never a blind press. Nothing on the registry yet → all adds.
  const [changes, setChanges] = useState<DiffRow[] | undefined>();
  useEffect(() => {
    if (mode !== 'publish' || pubId === undefined || registryHere === undefined || registryHere === null || syncState === undefined || syncState === 'current') {
      setChanges(undefined);
      return;
    }
    let live = true;
    void (async () => {
      const local = (await client.publication(track.id)) as { payload: DiffPayload } | undefined;
      if (local === undefined) return;
      let remote: DiffPayload = EMPTY_PAYLOAD;
      if (syncState === 'behind') {
        const r = await fetch(`${registryHere}/t/${encodeURIComponent(pubId)}.json`, { headers: { accept: 'application/json' } });
        if (!r.ok) return;
        remote = ((await r.json()) as { payload: DiffPayload }).payload;
      }
      if (live) setChanges(publicationDiff(local.payload, remote));
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [client, track.id, mode, pubId, registryHere, syncState]);

  const originUrl = track.origin?.url;
  const originId = track.origin?.trackId;
  const originHere = originUrl !== undefined && originUrl.startsWith(window.location.origin + '/');
  // A fork checks its upstream: one meta probe against the RECORDED origin — the same
  // hash comparison as sync-state, pointed the other way. Quiet unless it can answer.
  useEffect(() => {
    if (originUrl === undefined || track.origin === undefined) {
      setUpstream(undefined);
      return;
    }
    const base = track.origin.contentHash;
    let live = true;
    void fetch(`${originUrl}.json?meta=1`)
      .then((r) => (r.ok ? (r.json() as Promise<{ contentHash: string }>) : undefined))
      .then((m) => live && m !== undefined && setUpstream(m.contentHash === base ? 'current' : 'updates'))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [originUrl, track.origin, epochNudge]);
  // Whose track is upstream? Forked from this registry, the community view answers — and the
  // answer decides which publish the box offers, before any click can be refused.
  useEffect(() => {
    if (!originHere || originId === undefined) {
      setForeign(false);
      return;
    }
    let live = true;
    void communityOf(originId).then((v) => live && setForeign(v === undefined ? undefined : v.owner !== true));
    return () => {
      live = false;
    };
  }, [originHere, originId, epochNudge]);

  // The proposal, previewed: the same diff the send will use, so what the list shows is what
  // goes — and what it cannot carry is said here, before the press, not discovered after.
  const [preview, setPreview] = useState<UpstreamDiff | { error: string } | undefined>();
  useEffect(() => {
    if (mode !== 'propose' || originUrl === undefined) {
      setPreview(undefined);
      return;
    }
    let live = true;
    void diffUpstream(client, track.id)
      .then((d) => live && setPreview(d))
      .catch((e: unknown) => live && setPreview({ error: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [client, track.id, mode, originUrl, epochNudge]);

  const [proposing, setProposing] = useState(false);
  const doPropose = async () => {
    setProposing(true);
    try {
      const r = await proposeUpstream(client, track.id);
      notify(
        r.nothing
          ? 'Nothing to propose — upstream already has everything your fork adds'
          : `Proposed ${r.sent} addition${r.sent === 1 ? '' : 's'} ✓ — waiting on the owner${r.alreadyPending > 0 ? ` (${r.alreadyPending} already pending)` : ''}${r.skipped > 0 ? `; ${r.skipped} question${r.skipped === 1 ? '' : 's'} skipped (anchored only to your own new material)` : ''}`,
      );
      setEpochNudge((n) => n + 1);
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e));
    } finally {
      setProposing(false);
    }
  };

  const doPull = async () => {
    setPulling(true);
    try {
      const r = await client.pullFork(track.id);
      notify(
        r.took === 0 && r.edgesAdded === 0
          ? 'Already up to date with upstream ✓'
          : `Pulled ✓ — took ${r.took}${r.keptYours > 0 ? `, kept ${r.keptYours} of yours` : ''}${r.upstreamDeleted > 0 ? `, upstream removed ${r.upstreamDeleted} (kept here)` : ''}`,
      );
      setEpochNudge((n) => n + 1);
      refresh();
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e));
    } finally {
      setPulling(false);
    }
  };

  // The name belongs to someone else (a fork pushing upstream, or a plain clash): not a dead
  // end — the way through is publishing YOUR version under YOUR name.
  const refusedName = (e: unknown): boolean => e instanceof Error && e.message.includes('belongs to someone else');
  /** The name offered for YOUR version until one is typed. */
  const ownName = ownTitle !== '' ? ownTitle : `${track.title} (my version)`;

  // Push to a registry: the server does the outbound POST; the
  // registry URL is a workbench setting, remembered once entered.
  const [registry, setRegistry] = useState(() => localStorage.getItem('pm.registry') ?? '');
  const doPush = async (target?: string) => {
    const url = (target ?? registry).trim().replace(/\/$/, '');
    if (!url) return;
    localStorage.setItem('pm.registry', url);
    const applyUnlisted = unlisted && url === window.location.origin;
    setPushing(true);
    try {
      // Outward-facing: the bundle is on someone else's server now. `unpush` is the act.
      await act(
        async () => {
          try {
            const r = await client.pushToRegistry(track.id, url);
            // Registry-side acts key on the PUBLISHED identity, which the fresh meta names.
            const meta = await client.publicationMeta(track.id);
            if (applyUnlisted) await setCommunity(meta?.trackId ?? track.id, { unlisted: true });
            setCollision(false);
            setEpochNudge((n) => n + 1);
            notify(`${r.updated ? 'Updated on' : 'Published to'} the registry ✓ — ${r.url}`);
          } catch (e) {
            if (refusedName(e)) {
              setCollision(true);
              throw new Error('that name belongs to someone else on the registry — publish your own version below');
            }
            throw e;
          }
        },
        '',
        { irreversible: true },
      );
    } finally {
      setPushing(false);
    }
  };

  // Publishing is OUTWARD-FACING: copies made while public persist, so it is not undoable by
  // a stack pop — unpublish is the explicit, separate act.
  //
  // Publish is ONE act ("hit publish once, no update; hit publish again, it's there" — the mint
  // and the push had split into two presses in browser mode). Where this origin's registry is
  // the destination, the same click pushes the copy there: the browser holds the session either
  // way — a hosted instance deferred to it, and the in-browser engine pushes same-origin itself.
  // And a push the registry refuses takes the stamp back with it: a track marked public with
  // nothing of yours on the registry is a lie the box would then keep telling ("has an older
  // version", "Publish the update") — every later press refused for the same reason.
  const doPublish = async (as?: string) => {
    await act(
      async () => {
        const wasPublished = track.published !== undefined;
        await client.publish(track.id, license.trim(), as);
        if (registryHere === window.location.origin) {
          try {
            await client.pushToRegistry(track.id, registryHere);
          } catch (e) {
            if (!wasPublished) await client.unpublish(track.id).catch(() => undefined);
            if (refusedName(e)) {
              setForeign(true);
              setCollision(true);
              throw new Error('that name belongs to someone else on the registry — publish your own version');
            }
            throw e;
          }
          // The visibility chosen at publish time reaches the entry the moment it exists.
          if (unlisted) {
            const meta = await client.publicationMeta(track.id);
            await setCommunity(meta?.trackId ?? track.id, { unlisted: true });
          }
          setCollision(false);
          setEpochNudge((n) => n + 1);
        }
      },
      'Published ✓ — the public page is live',
      { irreversible: true },
    );
  };

  /** Adopt the new name (the alias rides the publish stamp), then push — now as a NEW entry. */
  const doPublishOwn = async () => {
    const title = ownName.trim();
    if (title === '') return;
    if (track.published !== undefined && registryHere === window.location.origin) {
      await client.publish(track.id, undefined, title);
      await doPush(registryHere);
      return;
    }
    await doPublish(title);
  };

  const doUnpublish = async () => {
    await act(() => client.unpublish(track.id), 'Unpublished — distribution stopped; copies made while public persist', { irreversible: true });
  };

  // Publishing from the browser needs the registry to BE this origin — anywhere else the cookie
  // is not sent. A server-backed library publishes either way (same-origin here, token push
  // otherwise), so it is never gated.
  const canPublishHere = currentBackend() !== 'browser' || registryHere === window.location.origin;
  // WHERE the public page actually is ("no such track"). Two answers,
  // and the origin root is neither: on the one-origin deploy `/t/<id>` there is the REGISTRY's
  // page, which has nothing until the track is pushed.
  //   server library — the page THIS engine serves, under its mount prefix: `<base>/t/<id>`.
  //   browser library — there is no server to serve one; the only public page is the registry's,
  //                     and only once pushed.
  const base = serverBase();
  //   hosted library — the instance 302s every /t/* to the registry BY THE PATH IT WAS GIVEN,
  //                    knowing no library; so the link must already name the PUBLISHED identity,
  //                    or a track published as your own version links to the track it was
  //                    forked from. Where the registry is this origin, the page is its.
  const selfUrl = `${base.startsWith('http') ? base : `${window.location.origin}${base}`}/t/${track.id}`;
  const registryPage = registryHere !== null && registryHere !== undefined && (currentBackend() === 'browser' || registryHere === window.location.origin);
  const publicUrl = registryPage ? `${registryHere}/t/${pubId ?? track.id}` : selfUrl;
  // The registry that served this page is the one to publish to; fill it in rather than making
  // someone type their own address back to themselves.
  useEffect(() => {
    if (registryHere !== null && registryHere !== undefined && registry.trim() === '') setRegistry(registryHere);
  }, [registryHere, registry]);

  const section = (body: ReactNode) => (
    <div ref={rootRef} className="publishing-section">
      <div className="detail-section">{mode === 'propose' ? 'Upstream' : 'Publishing'}</div>
      {body}
    </div>
  );

  if (mode === 'propose') {
    if (originUrl === undefined || originId === undefined) return section(<p className="settings-meta">This track is not a fork — there is no upstream to propose to.</p>);
    const nothingToPropose = preview === undefined || !('fresh' in preview) || preview.fresh.length === 0;
    return section(
      <div className="publish-box upstream-row">
        <span className="settings-meta">
          {upstream === 'current' ? 'Up to date with upstream ✓' : upstream === 'updates' ? 'Upstream has updates' : 'Checking upstream…'}
        </span>
        <span className="upstream-actions">
          {upstream === 'updates' && (
            <button className="pm-btn" disabled={pulling} onClick={() => void doPull()}>
              {pulling ? 'Pulling…' : 'Pull the update'}
            </button>
          )}
          {/* The pull-request half: my fork's ADDITIONS go back as mailbox
              contributions — proposed, attributed, accepted piecewise by the owner. Never a
              push; the inbox is the merge tool. Lit when there is something to send. */}
          <button
            className={`pm-btn publish-push${nothingToPropose || proposing ? '' : ' ready'}`}
            disabled={proposing || nothingToPropose}
            title={nothingToPropose ? 'nothing your fork adds is missing upstream' : "send what your fork adds to the owner's inbox"}
            onClick={() => void doPropose()}
          >
            {proposing ? 'Proposing…' : 'Propose my additions'}
          </button>
        </span>
        {preview === undefined ? (
          <p className="settings-meta upstream-note">Comparing with upstream…</p>
        ) : 'error' in preview ? (
          <p className="settings-meta upstream-note">{preview.error}</p>
        ) : (
          <div className="propose-preview upstream-note">
            {preview.fresh.length === 0 ? (
              <p className="settings-meta">
                Nothing new to propose
                {preview.alreadyPending > 0 ? ` — ${preview.alreadyPending} already waiting on the owner` : ' — upstream has everything your fork adds'}.
              </p>
            ) : (
              <>
                <div className="diff-head">
                  Goes to the owner's inbox · {preview.fresh.length}
                  {preview.alreadyPending > 0 ? ` (+${preview.alreadyPending} already waiting)` : ''}
                </div>
                <DiffRows
                  rows={preview.fresh.map((i) => ({
                    kind: i.kind,
                    op: 'add' as const,
                    id: i.url ?? i.text,
                    label: i.text,
                    ...(i.aboutTitle !== undefined ? { detail: `${i.kind === 'question' ? 'on' : 'about'} ${i.aboutTitle}` } : {}),
                  }))}
                />
              </>
            )}
            {preview.omissions.length + preview.skippedTexts.length > 0 && (
              <>
                <div className="diff-head">Stays here — a proposal only adds · {preview.omissions.length + preview.skippedTexts.length}</div>
                <DiffRows
                  rows={[
                    ...preview.omissions.map((o) => ({
                      kind: 'source' as const,
                      op: o.op,
                      id: o.id,
                      label: o.title,
                      ...(o.detail !== undefined ? { detail: o.detail } : {}),
                      note: o.op === 'edit' ? 'edits do not travel' : 'removals do not travel',
                    })),
                    ...preview.skippedTexts.map((t) => ({ kind: 'question' as const, op: 'add' as const, id: t, label: t, note: 'anchored only to your new material' })),
                  ]}
                />
              </>
            )}
          </div>
        )}
      </div>,
    );
  }

  // An engine that cannot publish says why HERE, where the button would be —
  // rather than offering the button and failing after the click. Nothing is claimed until the
  // answer is in: `undefined` is still-asking, and shows neither controls nor a refusal.
  if (registryHere === undefined && currentBackend() === 'browser') return section(null);
  const cannot = canPublishHere ? undefined : unavailable('publish', currentBackend());
  if (cannot !== undefined) return section(<p className="needs-server-note">{cannot}</p>);
  // Publishing here means publishing AS someone — greyed out with the way in, not a button that
  // mints locally, toasts success, and puts nothing where the link points.
  if (registryHere === window.location.origin && identity?.hosted === true && identity.signedIn !== true) {
    return section(
      <div className="publish-box publish-signedout">
        <p className="publish-terms">
          Publishing puts this track on <strong>{registryHere.replace(/^https?:\/\//, '')}</strong> under your
          account, like a repository belongs to its owner. Sign in to publish.
        </p>
        <div className="publish-actions">
          <button className="link-btn publish-go" onClick={signInHere}>Sign in to publish</button>
        </div>
      </div>,
    );
  }

  // A stamp that names the UPSTREAM's identity on a fork of someone else's track: nothing of
  // this library is on the registry under it, whatever the stamp says. Until the published
  // identity is known, say nothing rather than the wrong thing.
  const stale = track.published !== undefined && foreign === true && pubId === originId;
  if (track.published !== undefined && foreign === true && pubId === undefined) return section(null);

  const ownVersionForm = (
    <div className="publish-actions">
      <input
        className="detail-field publish-own-title"
        value={ownName}
        placeholder="a name for your version"
        onChange={(e) => setOwnTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void doPublishOwn();
        }}
      />
      <button className="link-btn publish-go" disabled={pushing || ownName.trim() === ''} onClick={() => void doPublishOwn()}>
        Publish my version
      </button>
    </div>
  );
  const visibility = registryHere === window.location.origin && <VisibilitySwitch unlisted={unlisted} onChange={setUnlisted} />;
  const licenseField = (
    <input
      className="detail-field publish-license"
      value={license}
      onChange={(e) => setLicense(e.target.value)}
      title="the license stamped on this publication"
    />
  );

  if (foreign === true && (track.published === undefined || stale)) {
    // Someone else's track, forked: the only publish that can land is YOUR version, beside the
    // original under its own name — offered up front, not as the recovery from a refusal.
    return section(
      <div className="publish-box">
        <p className="publish-terms">
          This track belongs to someone else on <strong>{registryHere?.replace(/^https?:\/\//, '')}</strong>
          {stale ? ' — it was marked published here, but nothing of yours is on the registry.' : '.'} Publishing
          puts <strong>your version</strong> beside it under its own name; lineage to the original travels with it.
          To send your changes to the original instead, propose them from the header.
        </p>
        {visibility}
        <div className="publish-actions">{licenseField}</div>
        {ownVersionForm}
        <div className="publish-actions">
          {stale && (
            <button className="pm-btn danger publish-stop" title="clear the local publish mark — nothing is on the registry to withdraw" onClick={() => void doUnpublish()}>
              Clear the mark
            </button>
          )}
          <button className="link-btn" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>,
    );
  }

  if (track.published !== undefined) {
    return section(
      <div className="publish-box">
        <div className="publish-state">
          <span className="publish-live">● public</span>
          <span>{track.published.license}</span>
          <span>since {new Date(track.published.at).toISOString().slice(0, 10)}</span>
        </div>
        <div className="publish-actions">
          <a className="link-btn" href={publicUrl} target="_blank" rel="noreferrer">
            Open public page ↗
          </a>
          <button className="link-btn" title="copy the public link" onClick={() => void navigator.clipboard.writeText(publicUrl).then(() => notify('Link copied ✓'))}>
            <Copy size={14} />
          </button>
        </div>
        {/* WHERE this publishes is a fact, not a preference, wherever a registry served the
            page: it is that registry, and it is the only one this browser can authenticate to
            — the header chip already says whether it is current, so the button carries only
            the act: lit when there is something to send, grey when there is not. The free-text
            field remains for a page NO registry served: the self-hoster pushing outward, whose
            credential is REGISTRY_TOKEN on their server. */}
        <div className="publish-actions registry-row">
          {registryHere !== null && registryHere !== undefined ? (
            <button
              className={`pm-btn publish-push${syncState === 'current' || pushing ? '' : ' ready'}`}
              data-sync={syncState}
              disabled={pushing || syncState === 'current'}
              title={syncState === 'current' ? 'the registry serves exactly this content' : 'send this library’s version to the registry'}
              onClick={() => void doPush(registryHere)}
            >
              {pushing ? 'Publishing…' : syncState === 'behind' ? 'Publish the update' : 'Publish to the registry'}
            </button>
          ) : (
            <>
              <input
                className="detail-field registry-url"
                value={registry}
                placeholder="registry URL (https://…)"
                title="a track registry to push this publication to — the public commons"
                onChange={(e) => setRegistry(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void doPush();
                }}
              />
              <button className="pm-btn publish-push ready" disabled={registry.trim() === '' || pushing} onClick={() => void doPush()}>
                {pushing ? 'Pushing…' : 'Push to registry'}
              </button>
            </>
          )}
          <button className="pm-btn danger publish-stop" title="stops distribution; copies made while public persist" onClick={() => void doUnpublish()}>
            Unpublish
          </button>
        </div>
        {changes !== undefined && changes.length > 0 && (
          <div className="publish-changes">
            <div className="diff-head">
              {syncState === 'absent' ? 'Goes to the registry' : "Changed since the registry's version"} · {changes.length}
            </div>
            <DiffRows rows={changes} />
          </div>
        )}
        {collision && (
          <div className="publish-own">
            <p className="settings-meta">
              The first publisher owns a track&rsquo;s name. Yours can live beside it under its own name — lineage to
              the original travels with it.
            </p>
            {ownVersionForm}
          </div>
        )}
        {/* Community sharing: shown only when this track is published to THIS origin's
            registry and owned by the signed-in account. Invisible otherwise. */}
        <TrackCommunity trackId={pubId ?? track.id} notify={notify} />
      </div>,
    );
  }

  // Unpublished: the confirm panel, open the moment the section is — the act stays explicit
  // and informed (license, visibility, what is and is not included) without a second press.
  return section(
    <div className="publish-box">
      <p className="publish-terms">
        Publishing puts this track's <strong>content</strong> — its concepts, sources, snippets, and questions — on a
        public page under the license below. Your private world stays home: notes, sentiments, progress, and personal
        links are never included. Unpublishing later stops distribution, but copies made while public persist.
      </p>
      {visibility}
      <div className="publish-actions">
        {licenseField}
        <button className="link-btn publish-go" disabled={pushing} onClick={() => void doPublish()}>
          <GitBranch size={14} /> Publish
        </button>
        <button className="link-btn" onClick={onClose}>
          Cancel
        </button>
      </div>
      {collision && (
        <div className="publish-own">
          <p className="settings-meta">
            The first publisher owns a track&rsquo;s name. Yours can live beside it under its own name — lineage to
            the original travels with it.
          </p>
          {ownVersionForm}
        </div>
      )}
    </div>,
  );
}

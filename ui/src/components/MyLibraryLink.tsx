/**
 * The way from a public page back to YOUR workbench — shown only where this origin serves one
 * (`/app` on the one-origin deploy). A registry running alone has no library to link to, and
 * a link that 404s is worse than none, so the page asks before it offers.
 */
import { Books } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';

export function MyLibraryLink() {
  const [present, setPresent] = useState(false);
  useEffect(() => {
    let live = true;
    void fetch('/app/health')
      .then((r) => (r.ok ? (r.json() as Promise<{ ok?: boolean }>) : undefined))
      .then((j) => live && j?.ok === true && setPresent(true))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!present) return null;
  return (
    <a className="reg-mylib" href="/app" title="your workbench — the library on this account">
      <Books size={15} /> My Library
    </a>
  );
}

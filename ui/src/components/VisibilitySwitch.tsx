/**
 * Public or unlisted — a published track's visibility on the registry, as ONE switch. On is
 * public: listed on the commons, where anyone can find it. Off is unlisted: off the listing,
 * but still reachable by its link — and anyone holding the link can read it and fork it. Not
 * "private": a published track is licensed and copyable; the switch only governs discovery.
 */
export function VisibilitySwitch({
  unlisted,
  disabled,
  onChange,
}: {
  unlisted: boolean;
  disabled?: boolean;
  onChange: (unlisted: boolean) => void;
}) {
  const isPublic = !unlisted;
  return (
    <div className="vis-row">
      <button
        type="button"
        role="switch"
        aria-checked={isPublic}
        className={`pm-switch${isPublic ? ' on' : ''}`}
        disabled={disabled}
        title={isPublic ? 'public — switch to unlisted' : 'unlisted — switch to public'}
        onClick={() => onChange(isPublic)}
      >
        <span className="pm-knob" />
      </button>
      <span className="vis-text">
        <strong>{isPublic ? 'Public' : 'Unlisted'}</strong>
        {isPublic
          ? ' — listed on the registry: anyone can find it, read it, and fork it.'
          : ' — off the registry listing. Anyone with the link can still read it and fork it; it is not private.'}
      </span>
    </div>
  );
}

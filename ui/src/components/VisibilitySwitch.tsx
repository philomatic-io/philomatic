/**
 * Public or private — a published track's visibility on the registry, as ONE switch. On is
 * public: listed on the commons, where anyone can find it. Off is private: off the listing,
 * reachable only by its link and by the people invited to it. The wire field underneath stays
 * `unlisted`; the words here are the reader's, not the protocol's.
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
        title={isPublic ? 'public — switch to private' : 'private — switch to public'}
        onClick={() => onChange(isPublic)}
      >
        <span className="pm-knob" />
      </button>
      <span className="vis-text">
        <strong>{isPublic ? 'Public' : 'Private'}</strong>
        {isPublic
          ? ' — listed on the registry: anyone can find it, read it, and fork it.'
          : ' — off the registry listing: reachable only by its link and by the people you invite.'}
      </span>
    </div>
  );
}

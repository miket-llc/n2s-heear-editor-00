import { useEffect } from "react";
import { useCurrentUser, useExitImpersonation } from "../lib/hooks";

/**
 * Fixed-position red banner shown while an admin is impersonating a
 * reviewer. The exit button drops the impersonation marker server-side
 * and clears the query cache so the admin immediately sees their own
 * identity again.
 *
 * Layout offset: while mounted, toggles `html.impersonating` so globals.
 * css can push every .app-shell / .auth-shell top-level layout down by
 * the banner height (44px). The cleanup on unmount removes the class so
 * the next page load (or the post-exit refetch) returns to normal.
 */
export function ImpersonationBanner() {
  const { data: me } = useCurrentUser();
  const exit = useExitImpersonation();
  const impersonatedBy = me?.impersonated_by ?? null;

  useEffect(() => {
    if (!impersonatedBy) return;
    const root = document.documentElement;
    root.classList.add("impersonating");
    return () => {
      root.classList.remove("impersonating");
    };
  }, [impersonatedBy]);

  if (!me || !impersonatedBy) return null;

  return (
    <div className="impersonation-banner" role="status" aria-live="polite">
      <span className="impersonation-banner-icon" aria-hidden="true">⚠</span>
      <span className="impersonation-banner-text">
        Viewing as <strong>{me.display_name}</strong> — impersonated by{" "}
        <strong>{impersonatedBy.display_name}</strong>
      </span>
      <button
        type="button"
        className="impersonation-banner-exit"
        onClick={() => {
          exit.mutate();
        }}
        disabled={exit.isPending}
      >
        {exit.isPending ? "Exiting…" : "Exit impersonation"}
      </button>
    </div>
  );
}

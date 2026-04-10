import { useEffect, useRef } from "react";
import { useImpersonate, useImpersonateTargets } from "../lib/hooks";
import { ApiError } from "../lib/api";
import type { User } from "@heear/shared";

interface Props {
  onClose: () => void;
}

/**
 * Admin-only modal that lists reviewers an admin may impersonate. Click
 * a reviewer → POST /api/auth/impersonate → cache clear + /auth/me prime
 * → banner mounts, modal closes.
 *
 * Only rendered by UserMenu when the current user is an admin. The server
 * is the source of truth for the role gate (the GET returns 403 for any
 * non-admin), but the client-side check avoids showing an empty modal on
 * a forbidden page load.
 */
export function ImpersonatePickerModal({ onClose }: Props) {
  const { data, isLoading, error } = useImpersonateTargets();
  const impersonate = useImpersonate();
  const dialogRef = useRef<HTMLDivElement>(null);

  // Escape-key dismissal + focus trap start.
  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handle);
    dialogRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", handle);
    };
  }, [onClose]);

  function handlePick(user: User) {
    impersonate.mutate(
      { user_id: user.id },
      {
        onSuccess: () => {
          onClose();
        },
      },
    );
  }

  return (
    <div
      className="impersonate-modal-backdrop"
      onClick={onClose}
      role="presentation"
    >
      <div
        ref={dialogRef}
        className="impersonate-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="impersonate-modal-title"
        tabIndex={-1}
        onClick={(e) => {
          e.stopPropagation();
        }}
      >
        <div className="impersonate-modal-header">
          <h2 id="impersonate-modal-title" className="impersonate-modal-title">
            Impersonate a reviewer
          </h2>
          <button
            type="button"
            className="impersonate-modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </div>
        <p className="impersonate-modal-subtitle">
          You&apos;ll see what this reviewer sees. All writes are disabled
          until you exit impersonation.
        </p>

        {isLoading && (
          <div className="impersonate-modal-loading" aria-busy="true">
            Loading reviewers…
          </div>
        )}

        {error && (
          <div className="impersonate-modal-error" role="alert">
            {error instanceof ApiError && error.status === 403
              ? "Only admins can impersonate."
              : "Could not load the reviewer list."}
          </div>
        )}

        {data && data.users.length === 0 && (
          <div className="impersonate-modal-empty">
            No reviewers available to impersonate.
          </div>
        )}

        {data && data.users.length > 0 && (
          <ul className="impersonate-modal-list" aria-label="Reviewers">
            {data.users.map((u) => (
              <li key={u.id}>
                <button
                  type="button"
                  className="impersonate-modal-row"
                  onClick={() => {
                    handlePick(u);
                  }}
                  disabled={impersonate.isPending}
                  data-testid={`impersonate-pick-${u.id}`}
                >
                  <span className="impersonate-modal-avatar">
                    {initials(u.display_name)}
                  </span>
                  <span className="impersonate-modal-meta">
                    <span className="impersonate-modal-name">
                      {u.display_name}
                    </span>
                    <span className="impersonate-modal-email">{u.email}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {impersonate.error && (
          <div className="impersonate-modal-error" role="alert">
            {impersonate.error instanceof ApiError &&
            impersonate.error.status === 409
              ? "Already impersonating — exit the current session first."
              : "Impersonation failed. Try again."}
          </div>
        )}
      </div>
    </div>
  );
}

function initials(name: string): string {
  return name
    .split(" ")
    .map((w) => w[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

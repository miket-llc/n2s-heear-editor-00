import type { User, AssignmentStatus } from "@heear/shared";

/**
 * R-04 — Toolbar above the assignments table. Holds:
 *
 *   - Reviewer filter dropdown (populated from useImpersonateTargets,
 *     which is the canonical reviewer whitelist locked by R-02b).
 *   - Status filter dropdown (also bound to the Pulse header status
 *     pills via shared parent state — clicking a pill or picking from
 *     this dropdown writes to the same activeStatusFilter).
 *   - "Bulk assign…" button. Disabled while impersonating with a
 *     read-only tooltip (the auth plugin will 403 the mutation; the UI
 *     stops it before the network call).
 *   - "Read-only" pill that surfaces the impersonation state inline so
 *     admins debugging a reviewer's view know why their buttons are off.
 *
 * The component is intentionally a thin flex row — every piece of state
 * is owned by AssignmentsPage and passed through props.
 */
interface Props {
  reviewers: User[] | undefined;
  activeReviewerId: string | "all";
  onReviewerChange: (reviewerId: string | "all") => void;
  activeStatus: AssignmentStatus | "all";
  onStatusChange: (status: AssignmentStatus | "all") => void;
  onOpenBulkAssign: () => void;
  isImpersonating: boolean;
}

export function AssignmentsToolbar({
  reviewers,
  activeReviewerId,
  onReviewerChange,
  activeStatus,
  onStatusChange,
  onOpenBulkAssign,
  isImpersonating,
}: Props) {
  return (
    <div className="assignments-toolbar">
      <div className="assignments-toolbar-filters">
        <label className="assignments-toolbar-label">
          Reviewer
          <select
            className="assignments-toolbar-select"
            value={activeReviewerId}
            onChange={(e) => {
              onReviewerChange(e.target.value as string | "all");
            }}
            data-testid="assignments-filter-reviewer"
          >
            <option value="all">All reviewers</option>
            {reviewers?.map((r) => (
              <option key={r.id} value={r.id}>
                {r.display_name}
              </option>
            ))}
          </select>
        </label>

        <label className="assignments-toolbar-label">
          Status
          <select
            className="assignments-toolbar-select"
            value={activeStatus}
            onChange={(e) => {
              onStatusChange(e.target.value as AssignmentStatus | "all");
            }}
            data-testid="assignments-filter-status"
          >
            <option value="all">All statuses</option>
            <option value="not_started">Not started</option>
            <option value="in_progress">In progress</option>
            <option value="complete">Complete</option>
          </select>
        </label>
      </div>

      <div className="assignments-toolbar-actions">
        {isImpersonating && (
          <span
            className="assignments-toolbar-readonly"
            title="Mutations are disabled while impersonating. Exit impersonation to continue."
            data-testid="assignments-readonly-pill"
          >
            Read-only — impersonating
          </span>
        )}
        <button
          type="button"
          className="assignments-toolbar-bulk"
          onClick={onOpenBulkAssign}
          disabled={isImpersonating}
          title={
            isImpersonating
              ? "Read-only while impersonating. Exit to bulk assign."
              : "Assign every OC under a value stream or business capability to one reviewer."
          }
          data-testid="assignments-open-bulk"
        >
          + Bulk assign…
        </button>
      </div>
    </div>
  );
}

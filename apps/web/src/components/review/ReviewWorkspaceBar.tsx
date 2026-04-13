import type { ReviewableField } from "../../lib/use-reviewable-fields";

/**
 * R-05 — Sticky bottom strip for the Review Workspace. Always visible
 * while a reviewer is inside an OC. Answers three questions at a
 * glance: where am I, how much is left, and is there anything one key
 * away from finishing the assignment.
 */

interface Props {
  /** "14 of 87 reviewed" — whatever the reviewable field list yields. */
  progress: { total: number; confirmed: number; flagged: number; unreviewed: number };
  /** Current focused field (for "you are here") — null if nothing seeded. */
  currentField: ReviewableField | null;
  /** When the assignment is eligible for `d` mark-done (100% + 0 flagged). */
  canComplete: boolean;
  /** When true the reviewer can't mutate (impersonation, no assignment). */
  readOnly: boolean;
  /** Reason to show next to the read-only badge (e.g., "impersonating"). */
  readOnlyReason?: string;
  /** Mutation in-flight — disable the done button to avoid double-fires. */
  marking?: boolean;
  onMarkDone: () => void;
  onOpenHelp: () => void;
}

export function ReviewWorkspaceBar({
  progress,
  currentField,
  canComplete,
  readOnly,
  readOnlyReason,
  marking,
  onMarkDone,
  onOpenHelp,
}: Props) {
  const reviewed = progress.confirmed + progress.flagged;
  const pct =
    progress.total > 0 ? Math.round((progress.confirmed / progress.total) * 100) : 0;

  return (
    <div
      className="review-workspace-bar"
      role="status"
      aria-live="polite"
      data-testid="review-workspace-bar"
    >
      <div className="review-workspace-bar-progress">
        <div className="review-workspace-bar-progress-track">
          <div
            className="review-workspace-bar-progress-fill"
            style={{ width: `${String(pct)}%` }}
          />
        </div>
        <div className="review-workspace-bar-progress-label">
          <strong>{reviewed}</strong>
          <span className="review-workspace-bar-sep">/</span>
          <span>{progress.total}</span>
          <span className="review-workspace-bar-suffix">reviewed</span>
          {progress.flagged > 0 && (
            <span className="review-workspace-bar-flagged">
              &bull; {progress.flagged} flagged
            </span>
          )}
        </div>
      </div>

      <div className="review-workspace-bar-cursor">
        {currentField ? (
          <>
            <span className="review-workspace-bar-cursor-label">Field:</span>
            <span className="review-workspace-bar-cursor-value">
              {currentField.bp_title} &rsaquo; {currentField.label}
            </span>
          </>
        ) : (
          <span className="review-workspace-bar-cursor-empty">
            Nothing focused. Press <kbd>j</kbd> to start.
          </span>
        )}
      </div>

      <div className="review-workspace-bar-actions">
        {readOnly && (
          <span
            className="review-workspace-bar-readonly"
            data-testid="review-workspace-readonly"
          >
            {readOnlyReason ?? "Read-only"}
          </span>
        )}
        <div className="review-workspace-bar-legend">
          <span>
            <kbd>j</kbd>/<kbd>k</kbd> next
          </span>
          <span>
            <kbd>c</kbd> confirm
          </span>
          <span>
            <kbd>f</kbd> flag
          </span>
          <span>
            <kbd>?</kbd> help
          </span>
        </div>
        <button
          type="button"
          className="review-workspace-bar-help-btn"
          onClick={onOpenHelp}
          aria-label="Open keyboard shortcut help"
        >
          ?
        </button>
        {canComplete && !readOnly && (
          <button
            type="button"
            className="review-workspace-bar-done-btn"
            onClick={onMarkDone}
            disabled={marking}
            data-testid="review-workspace-done"
            aria-label="Mark assignment complete"
          >
            <span className="review-workspace-bar-done-label">
              Mark done
            </span>
            <kbd>d</kbd>
          </button>
        )}
      </div>
    </div>
  );
}

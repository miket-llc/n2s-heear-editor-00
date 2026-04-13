import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useReviewQueue, useMyAssignments } from "../../lib/hooks";
import type { OCSummary } from "../../lib/hooks";
import type { ReviewAssignment } from "@heear/shared";

/**
 * R-05 — Review Workspace queue pane. Distinct from the legacy
 * QueueNavigator: consumes `useReviewQueue()` (acting user's grouped
 * OCs) AND `useMyAssignments()` (started_at / completed_at metadata)
 * and merges them so each card shows both progress and assignment
 * age. No hierarchy-mode toggle — this is the review workspace, not
 * exploration.
 *
 * Clicking a card navigates to `/queue/:ocId`. The parent workspace
 * reads the OC id from the URL; we don't mutate selectedNode here.
 */

interface Props {
  activeOcId: string | null;
}

type QueueCard = OCSummary & {
  assignment: ReviewAssignment | null;
};

function progressClass(pct: number): string {
  if (pct >= 80) return "fill-high";
  if (pct >= 30) return "fill-mid";
  return "fill-low";
}

function relativeAge(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 0) return null;
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${String(mins)}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${String(hours)}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${String(days)}d ago`;
  const weeks = Math.floor(days / 7);
  return `${String(weeks)}w ago`;
}

function mergeAssignments(
  items: OCSummary[],
  byOcId: Map<string, ReviewAssignment>,
): QueueCard[] {
  return items.map((item) => ({
    ...item,
    assignment: byOcId.get(item.id) ?? null,
  }));
}

export function ReviewQueue({ activeOcId }: Props) {
  const navigate = useNavigate();
  const { data: queue, isLoading: queueLoading } = useReviewQueue();
  const { data: assignments, isLoading: assignmentsLoading } = useMyAssignments();

  const byOcId = useMemo(() => {
    const map = new Map<string, ReviewAssignment>();
    for (const a of assignments?.assignments ?? []) {
      map.set(a.oc_id, a);
    }
    return map;
  }, [assignments]);

  if (queueLoading || assignmentsLoading || !queue) {
    return (
      <div className="review-queue-skeleton" data-testid="review-queue-loading">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="skeleton-card" />
        ))}
      </div>
    );
  }

  const sections: {
    key: string;
    label: string;
    colorClass: string;
    items: QueueCard[];
  }[] = [
    {
      key: "flagged",
      label: "Flagged",
      colorClass: "rose",
      items: mergeAssignments(queue.flagged, byOcId),
    },
    {
      key: "in_progress",
      label: "In Progress",
      colorClass: "amber",
      items: mergeAssignments(queue.in_progress, byOcId),
    },
    {
      key: "not_started",
      label: "Not Started",
      colorClass: "ghost",
      items: mergeAssignments(queue.not_started, byOcId),
    },
    {
      key: "complete",
      label: "Complete",
      colorClass: "emerald",
      items: mergeAssignments(queue.complete, byOcId),
    },
  ];

  const total = sections.reduce((sum, s) => sum + s.items.length, 0);

  if (total === 0) {
    return (
      <div className="review-queue-empty" data-testid="review-queue-empty">
        <div className="review-queue-empty-title">No assignments</div>
        <div className="review-queue-empty-hint">
          Your queue is clear. Check back after an admin routes new OCs
          to you, or switch to Explore mode.
        </div>
      </div>
    );
  }

  return (
    <div
      className="review-queue"
      role="navigation"
      aria-label="Review assignments"
      data-testid="review-queue"
    >
      {sections.map((section) => (
        <div
          key={section.key}
          role="region"
          aria-label={`${section.label} queue`}
        >
          <div
            className="review-queue-section-label"
            id={`review-queue-section-${section.key}`}
          >
            {section.label}{" "}
            <span
              className={`review-queue-section-count count-${section.colorClass}`}
            >
              {section.items.length}
            </span>
          </div>

          {section.items.length === 0 && (
            <div className="review-queue-empty-section">
              No OCs in this category
            </div>
          )}

          <ul
            role="list"
            aria-labelledby={`review-queue-section-${section.key}`}
            className="review-queue-list"
          >
            {section.items.map((item) => {
              const isActive = item.id === activeOcId;
              const started = item.assignment?.started_at
                ? relativeAge(item.assignment.started_at)
                : null;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`review-queue-item${
                      item.flag_count > 0 ? " has-flags" : ""
                    }${isActive ? " active" : ""}${
                      section.key === "complete" ? " completed" : ""
                    }`}
                    onClick={() => navigate(`/queue/${item.id}`)}
                    aria-current={isActive ? "true" : undefined}
                    aria-label={`${item.title}, ${String(item.progress_pct)}% complete${item.flag_count > 0 ? `, ${String(item.flag_count)} flags` : ""}`}
                    data-testid={`review-queue-item-${item.id}`}
                  >
                    <div className="review-queue-item-title">{item.title}</div>
                    <div className="review-queue-item-context">
                      {item.breadcrumb.vs} &rsaquo; {item.breadcrumb.bc}
                    </div>
                    <div className="review-queue-item-meta">
                      <div
                        className="review-queue-progress"
                        role="progressbar"
                        aria-valuenow={item.progress_pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${String(item.progress_pct)}% reviewed`}
                      >
                        <div
                          className={`review-queue-progress-fill ${progressClass(item.progress_pct)}`}
                          style={{ width: `${String(item.progress_pct)}%` }}
                        />
                      </div>
                      <span className="review-queue-pct" aria-hidden="true">
                        {item.progress_pct}%
                      </span>
                      {item.flag_count > 0 && (
                        <span className="review-queue-flags">
                          <span
                            className="review-queue-flag-dot"
                            aria-hidden="true"
                          />
                          {item.flag_count}
                        </span>
                      )}
                    </div>
                    {started && (
                      <div className="review-queue-item-age">
                        started {started}
                      </div>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

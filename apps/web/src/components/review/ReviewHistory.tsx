import { useMemo } from "react";
import { useReviewHistory } from "../../lib/hooks";
import type { ReviewHistoryEntry } from "@heear/shared";

interface Props {
  entityType: string | null;
  entityId: string | null;
  fieldName: string | null;
  fieldLabel?: string | null;
}

function formatRelative(iso: string): string {
  const then = new Date(iso).getTime();
  const now = Date.now();
  const seconds = Math.round((now - then) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${String(minutes)}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${String(hours)}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${String(days)}d ago`;
  return new Date(iso).toLocaleDateString();
}

function describeEntry(entry: ReviewHistoryEntry): string {
  const newState = entry.new_state ?? "unreviewed";
  if (newState === "confirmed") return "confirmed";
  if (newState === "flagged") return "flagged";
  if (newState === "unreviewed") {
    if (entry.old_state === "flagged") return "resolved flag";
    return "unmarked";
  }
  return newState;
}

export function ReviewHistory({ entityType, entityId, fieldName, fieldLabel }: Props) {
  const { data, isLoading, isError } = useReviewHistory(entityType, entityId, fieldName);

  const entries = useMemo(() => data?.entries ?? [], [data]);

  if (!entityType || !entityId || !fieldName) {
    return (
      <div className="review-history-empty">
        <div className="review-history-empty-title">Identity trail</div>
        <div className="review-history-empty-hint">
          Focus a field to see who last touched it.
        </div>
      </div>
    );
  }

  return (
    <div className="review-history" data-testid="review-history">
      <div className="review-history-header">
        <div className="review-history-title">Identity trail</div>
        {fieldLabel && (
          <div className="review-history-subtitle">{fieldLabel}</div>
        )}
      </div>
      {isLoading && (
        <div className="review-history-hint">Loading...</div>
      )}
      {isError && (
        <div className="review-history-hint review-history-error">
          Failed to load history
        </div>
      )}
      {!isLoading && !isError && entries.length === 0 && (
        <div className="review-history-hint">No activity yet</div>
      )}
      {!isLoading && entries.length > 0 && (
        <ol className="review-history-list">
          {entries.map((entry) => (
            <li key={entry.id} className={`review-history-entry state-${entry.new_state ?? "unknown"}`}>
              <div className="review-history-entry-head">
                <span className="review-history-who">
                  {entry.display_name ?? "Unknown user"}
                </span>
                <span className="review-history-when" title={entry.created_at}>
                  {formatRelative(entry.created_at)}
                </span>
              </div>
              <div className="review-history-entry-body">
                <span className={`review-history-verb verb-${entry.new_state ?? "unknown"}`}>
                  {describeEntry(entry)}
                </span>
                {entry.flag_note && (
                  <div className="review-history-note">"{entry.flag_note}"</div>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

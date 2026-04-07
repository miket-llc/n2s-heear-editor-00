import { useState } from "react";
import { useSetReviewState, useFlagContent, useResolveFlag } from "../lib/hooks";
import { useAppStore } from "../store/app-store";
import type { ContentReview } from "../lib/hooks";

interface Props {
  entityType: string;
  entityId: string;
  fieldName: string;
  label: string;
  content: string;
  review: ContentReview | null;
}

export function ContentBlock({
  entityType,
  entityId,
  fieldName,
  label,
  content,
  review,
}: Props) {
  const state = review?.state ?? "unreviewed";
  const [showFlagInput, setShowFlagInput] = useState(false);
  const [flagNote, setFlagNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const user = useAppStore((s) => s.user);

  const setReviewState = useSetReviewState();
  const flagContent = useFlagContent();
  const resolveFlag = useResolveFlag();

  const handleConfirm = () => {
    setError(null);
    setReviewState.mutate(
      { entity_type: entityType, entity_id: entityId, field_name: fieldName, state: "confirmed" },
      { onError: (e) => setError(e.message) },
    );
  };

  const handleUnmark = () => {
    setError(null);
    setReviewState.mutate(
      { entity_type: entityType, entity_id: entityId, field_name: fieldName, state: "unreviewed" },
      { onError: (e) => setError(e.message) },
    );
  };

  const handleFlag = () => {
    if (!flagNote.trim()) return;
    setError(null);
    flagContent.mutate(
      { entity_type: entityType, entity_id: entityId, field_name: fieldName, flag_note: flagNote },
      {
        onSuccess: () => {
          setShowFlagInput(false);
          setFlagNote("");
        },
        onError: (e) => setError(e.message),
      },
    );
  };

  const handleResolve = () => {
    setError(null);
    resolveFlag.mutate(
      { entity_type: entityType, entity_id: entityId, field_name: fieldName },
      { onError: (e) => setError(e.message) },
    );
  };

  return (
    <div className={`content-block state-${state}`}>
      <div className="content-block-header">
        <span className="section-label">{label}</span>
        <span className={`state-chip ${state}`}>{state}</span>
        <div className="state-actions">
          {state === "unreviewed" && (
            <>
              <button type="button" className="state-btn confirm" onClick={handleConfirm}>
                Confirm
              </button>
              <button
                type="button"
                className="state-btn flag"
                onClick={() => setShowFlagInput(true)}
              >
                Flag
              </button>
            </>
          )}
          {state === "confirmed" && (
            <button type="button" className="state-btn" onClick={handleUnmark}>
              Unmark
            </button>
          )}
          {state === "flagged" && (
            <button type="button" className="state-btn confirm" onClick={handleResolve}>
              Resolve
            </button>
          )}
        </div>
      </div>

      <div className="description-content">{content}</div>

      {/* Flag input */}
      {showFlagInput && (
        <div className="flag-input-area">
          <textarea
            className="flag-textarea"
            placeholder="Describe the issue or correction needed..."
            value={flagNote}
            onChange={(e) => setFlagNote(e.target.value)}
            rows={3}
          />
          <div className="flag-input-actions">
            <button type="button" className="state-btn flag" onClick={handleFlag}>
              Submit Flag
            </button>
            <button
              type="button"
              className="state-btn"
              onClick={() => {
                setShowFlagInput(false);
                setFlagNote("");
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Flag note display */}
      {state === "flagged" && review?.flag_note && (
        <div className="flag-note">
          <span className="flag-note-icon">&#x2691;</span>
          <div className="flag-note-content">
            <span className="flag-note-author">
              {user?.display_name ?? "Reviewer"}:
            </span>{" "}
            &ldquo;{review.flag_note}&rdquo;
          </div>
        </div>
      )}

      {/* Error toast */}
      {error && (
        <div className="error-toast">{error}</div>
      )}
    </div>
  );
}

import { useState, useEffect } from "react";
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
  // Optimistic local state — updates instantly, syncs from server on refetch
  const [localState, setLocalState] = useState<"unreviewed" | "confirmed" | "flagged">(
    review?.state ?? "unreviewed",
  );
  const [localFlagNote, setLocalFlagNote] = useState<string | null>(review?.flag_note ?? null);
  const [showFlagInput, setShowFlagInput] = useState(false);
  const [flagNoteInput, setFlagNoteInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const user = useAppStore((s) => s.user);

  // Sync from server when review prop changes (after refetch)
  useEffect(() => {
    setLocalState(review?.state ?? "unreviewed");
    setLocalFlagNote(review?.flag_note ?? null);
  }, [review?.state, review?.flag_note]);

  // Clear error after 3 seconds
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 3000);
    return () => clearTimeout(t);
  }, [error]);

  const setReviewState = useSetReviewState();
  const flagContent = useFlagContent();
  const resolveFlag = useResolveFlag();

  const handleConfirm = () => {
    setLocalState("confirmed");
    setError(null);
    setReviewState.mutate(
      { entity_type: entityType, entity_id: entityId, field_name: fieldName, state: "confirmed" },
      {
        onError: (e) => {
          setLocalState(review?.state ?? "unreviewed");
          setError(e.message);
        },
      },
    );
  };

  const handleUnmark = () => {
    setLocalState("unreviewed");
    setError(null);
    setReviewState.mutate(
      { entity_type: entityType, entity_id: entityId, field_name: fieldName, state: "unreviewed" },
      {
        onError: (e) => {
          setLocalState(review?.state ?? "confirmed");
          setError(e.message);
        },
      },
    );
  };

  const handleFlag = () => {
    if (!flagNoteInput.trim()) return;
    setLocalState("flagged");
    setLocalFlagNote(flagNoteInput);
    setShowFlagInput(false);
    setError(null);
    const note = flagNoteInput;
    setFlagNoteInput("");
    flagContent.mutate(
      { entity_type: entityType, entity_id: entityId, field_name: fieldName, flag_note: note },
      {
        onError: (e) => {
          setLocalState(review?.state ?? "unreviewed");
          setLocalFlagNote(review?.flag_note ?? null);
          setError(e.message);
        },
      },
    );
  };

  const handleResolve = () => {
    const prevState = localState;
    const prevNote = localFlagNote;
    setLocalState("unreviewed");
    setLocalFlagNote(null);
    setError(null);
    resolveFlag.mutate(
      { entity_type: entityType, entity_id: entityId, field_name: fieldName },
      {
        onError: (e) => {
          setLocalState(prevState);
          setLocalFlagNote(prevNote);
          setError(e.message);
        },
      },
    );
  };

  return (
    <div className={`content-block state-${localState}`}>
      <div className="content-block-header">
        <span className="section-label">{label}</span>
        <span className={`state-chip ${localState}`}>{localState}</span>
        <div className="state-actions">
          {localState === "unreviewed" && (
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
          {localState === "confirmed" && (
            <button type="button" className="state-btn" onClick={handleUnmark}>
              Unmark
            </button>
          )}
          {localState === "flagged" && (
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
            value={flagNoteInput}
            onChange={(e) => setFlagNoteInput(e.target.value)}
            rows={3}
            autoFocus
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
                setFlagNoteInput("");
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Flag note display */}
      {localState === "flagged" && localFlagNote && (
        <div className="flag-note">
          <span className="flag-note-icon">&#x2691;</span>
          <div className="flag-note-content">
            <span className="flag-note-author">
              {user?.display_name ?? "Reviewer"}:
            </span>{" "}
            &ldquo;{localFlagNote}&rdquo;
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

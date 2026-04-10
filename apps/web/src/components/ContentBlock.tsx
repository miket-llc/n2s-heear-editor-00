import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useSetReviewState, useFlagContent, useResolveFlag, useUpdateContent, useCurrentUser } from "../lib/hooks";
import { renderMarkdown } from "../lib/markdown";
import type { ContentReview } from "../lib/hooks";

interface Props {
  entityType: string;
  entityId: string;
  fieldName: string;
  label: string;
  content: string;
  review: ContentReview | null;
  onContentSaved?: (fieldName: string, newValue: string) => void;
}

export function ContentBlock({
  entityType,
  entityId,
  fieldName,
  label,
  content,
  review,
  onContentSaved,
}: Props) {
  // Optimistic local state — updates instantly, syncs from server on refetch
  const [localState, setLocalState] = useState<"unreviewed" | "confirmed" | "flagged">(
    review?.state ?? "unreviewed",
  );
  const [localFlagNote, setLocalFlagNote] = useState<string | null>(review?.flag_note ?? null);
  const [showFlagInput, setShowFlagInput] = useState(false);
  const [flagNoteInput, setFlagNoteInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { data: user } = useCurrentUser();

  // Editing state
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(content);
  const [localContent, setLocalContent] = useState(content);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [previewHtml, setPreviewHtml] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();

  // Sync from server when review prop changes (after refetch)
  useEffect(() => {
    setLocalState(review?.state ?? "unreviewed");
    setLocalFlagNote(review?.flag_note ?? null);
  }, [review?.state, review?.flag_note]);

  // Sync content from server
  useEffect(() => {
    setLocalContent(content);
    if (!isEditing) {
      setEditValue(content);
    }
  }, [content, isEditing]);

  // Clear error after 3 seconds
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 3000);
    return () => clearTimeout(t);
  }, [error]);

  // Fade saved indicator
  useEffect(() => {
    if (saveStatus !== "saved") return;
    const t = setTimeout(() => setSaveStatus("idle"), 2000);
    return () => clearTimeout(t);
  }, [saveStatus]);

  // Auto-resize textarea
  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${String(textareaRef.current.scrollHeight)}px`;
      textareaRef.current.focus();
    }
  }, [isEditing]);

  // Debounced preview update
  useEffect(() => {
    if (!isEditing) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setPreviewHtml(renderMarkdown(editValue));
    }, 150);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [editValue, isEditing]);

  // Render markdown for display mode
  const displayHtml = useMemo(() => renderMarkdown(localContent), [localContent]);

  const setReviewState = useSetReviewState();
  const flagContent = useFlagContent();
  const resolveFlag = useResolveFlag();
  const updateContent = useUpdateContent();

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

  // --- Editing ---
  const handleStartEdit = () => {
    setEditValue(localContent);
    setPreviewHtml(renderMarkdown(localContent));
    setIsEditing(true);
  };

  const handleSave = useCallback(() => {
    const trimmed = editValue;
    if (trimmed === localContent) {
      setIsEditing(false);
      return;
    }

    // Optimistic update
    const prevContent = localContent;
    const prevState = localState;
    setLocalContent(trimmed);
    setIsEditing(false);
    setSaveStatus("saving");

    // If was confirmed, reset to unreviewed immediately
    if (localState === "confirmed") {
      setLocalState("unreviewed");
    }

    updateContent.mutate(
      { entityType, entityId, fields: { [fieldName]: trimmed } },
      {
        onSuccess: () => {
          setSaveStatus("saved");
          onContentSaved?.(fieldName, trimmed);
        },
        onError: (e) => {
          // Rollback
          setLocalContent(prevContent);
          setEditValue(prevContent);
          setLocalState(prevState);
          setSaveStatus("idle");
          setError(e.message);
        },
      },
    );
  }, [editValue, localContent, localState, entityType, entityId, fieldName, updateContent, onContentSaved]);

  const handleCancel = () => {
    setEditValue(localContent);
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      handleCancel();
    }
  };

  const handleBlur = (e: React.FocusEvent) => {
    // Don't save on blur if clicking Save or Cancel buttons
    const related = e.relatedTarget as HTMLElement | null;
    if (related?.closest(".edit-actions")) return;
    // Don't save on blur if clicking within the preview pane
    if (related?.closest(".md-preview")) return;
    if (editValue !== localContent) {
      handleSave();
    } else {
      setIsEditing(false);
    }
  };

  return (
    <div className={`content-block state-${localState}`} role="region" aria-label={`${label}, review state: ${localState}`}>
      <div className="content-block-header">
        <span className="section-label">{label}</span>
        <div className="content-block-header-right">
          <span aria-live="polite" className="save-indicator-region">
            {saveStatus === "saving" && <span className="save-indicator saving">Saving...</span>}
            {saveStatus === "saved" && <span className="save-indicator saved">Saved</span>}
          </span>
          <span className={`state-chip ${localState}`} aria-label={`Review state: ${localState}`}>{localState}</span>
          {!isEditing && (
            <button
              type="button"
              className="edit-pencil"
              onClick={handleStartEdit}
              aria-label={`Edit ${label}`}
            >
              &#x270E;
            </button>
          )}
          <div className="state-actions">
            {localState === "unreviewed" && (
              <>
                <button type="button" className="state-btn confirm" onClick={handleConfirm} aria-label={`Confirm ${label}`}>
                  Confirm
                </button>
                <button
                  type="button"
                  className="state-btn flag"
                  onClick={() => setShowFlagInput(true)}
                  aria-label={`Flag ${label}`}
                >
                  Flag
                </button>
              </>
            )}
            {localState === "confirmed" && (
              <button type="button" className="state-btn" onClick={handleUnmark} aria-label={`Unmark ${label}`}>
                Unmark
              </button>
            )}
            {localState === "flagged" && (
              <button type="button" className="state-btn confirm" onClick={handleResolve} aria-label={`Resolve flag on ${label}`}>
                Resolve
              </button>
            )}
          </div>
        </div>
      </div>

      {isEditing ? (
        <div className="md-editor">
          <div className="md-editor-panes">
            <textarea
              ref={textareaRef}
              className="md-source"
              title={`Edit ${label}`}
              aria-label={`Edit ${label}`}
              value={editValue}
              onChange={(e) => {
                setEditValue(e.target.value);
                // Auto-resize
                e.target.style.height = "auto";
                e.target.style.height = `${String(e.target.scrollHeight)}px`;
              }}
              onKeyDown={handleKeyDown}
              onBlur={handleBlur}
            />
            <div
              className="md-preview"
              tabIndex={-1}
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          </div>
          <div className="edit-actions">
            <button type="button" className="state-btn confirm" onClick={handleSave}>
              Save
            </button>
            <button type="button" className="state-btn" onClick={handleCancel}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div
          className="md-rendered"
          dangerouslySetInnerHTML={{ __html: displayHtml }}
        />
      )}

      {/* Flag input */}
      {showFlagInput && (
        <div className="flag-input-area">
          <textarea
            className="flag-textarea"
            placeholder="Describe the issue or correction needed..."
            aria-label={`Flag note for ${label}`}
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
        <div className="error-toast" role="alert">{error}</div>
      )}
    </div>
  );
}

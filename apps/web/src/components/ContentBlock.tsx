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
  /**
   * R-05 — When true the Review Workspace cursor is on this field.
   * Renders a focus ring; scrolls into view on entry. Explore mode
   * never passes this prop so default behavior is unchanged.
   */
  isFocused?: boolean;
}

export function ContentBlock({
  entityType,
  entityId,
  fieldName,
  label,
  content,
  review,
  onContentSaved,
  isFocused = false,
}: Props) {
  // R-05: review state is read directly from the joined `review` prop.
  // Optimistic updates live inside the mutation hooks (they patch the
  // `["oc", id]` cache on `onMutate`), so by the time this component
  // re-renders the prop already reflects the intended next state and
  // a local shadow would drift. Dropping state also removes the
  // need for ContentBlock to handle rollback on error — the hook's
  // snapshot/restore pair owns that.
  const state: "unreviewed" | "confirmed" | "flagged" = review?.state ?? "unreviewed";
  const flagNote: string | null = review?.flag_note ?? null;

  const [showFlagInput, setShowFlagInput] = useState(false);
  const [flagNoteInput, setFlagNoteInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { data: user } = useCurrentUser();
  const blockRef = useRef<HTMLDivElement>(null);

  // Editing state
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(content);
  const [localContent, setLocalContent] = useState(content);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [previewHtml, setPreviewHtml] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();

  // Sync content from server
  useEffect(() => {
    setLocalContent(content);
    if (!isEditing) {
      setEditValue(content);
    }
  }, [content, isEditing]);

  // R-05: when the cursor enters this field, scroll it into view so
  // the reviewer's eye is always where their keyboard is. `block: center`
  // avoids the "jumped to the top of a long BP" jank. Guarded by a
  // typeof check because jsdom (and some older embedded browsers)
  // don't implement Element.scrollIntoView.
  useEffect(() => {
    if (!isFocused) return;
    const el = blockRef.current;
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [isFocused]);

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

  // R-05: the mutation hooks own optimistic patch + rollback. These
  // handlers fire the mutation and surface the error message; no
  // client-side state shadow to babysit.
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
    if (!flagNoteInput.trim()) return;
    const note = flagNoteInput;
    setShowFlagInput(false);
    setFlagNoteInput("");
    setError(null);
    flagContent.mutate(
      { entity_type: entityType, entity_id: entityId, field_name: fieldName, flag_note: note },
      { onError: (e) => setError(e.message) },
    );
  };

  const handleResolve = () => {
    setError(null);
    resolveFlag.mutate(
      { entity_type: entityType, entity_id: entityId, field_name: fieldName },
      { onError: (e) => setError(e.message) },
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
    setLocalContent(trimmed);
    setIsEditing(false);
    setSaveStatus("saving");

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
          setSaveStatus("idle");
          setError(e.message);
        },
      },
    );
  }, [editValue, localContent, entityType, entityId, fieldName, updateContent, onContentSaved]);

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
    <div
      ref={blockRef}
      className={`content-block state-${state}${isFocused ? " review-focused" : ""}`}
      role="region"
      aria-label={`${label}, review state: ${state}`}
    >
      <div className="content-block-header">
        <span className="section-label">{label}</span>
        <div className="content-block-header-right">
          <span aria-live="polite" className="save-indicator-region">
            {saveStatus === "saving" && <span className="save-indicator saving">Saving...</span>}
            {saveStatus === "saved" && <span className="save-indicator saved">Saved</span>}
          </span>
          <span className={`state-chip ${state}`} aria-label={`Review state: ${state}`}>{state}</span>
          <div className="state-actions">
            {state === "unreviewed" && (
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
            {state === "confirmed" && (
              <button type="button" className="state-btn" onClick={handleUnmark} aria-label={`Unmark ${label}`}>
                Unmark
              </button>
            )}
            {state === "flagged" && (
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
        // Click anywhere in the rendered content to start editing —
        // matches the Workflow Steps / CI title behavior. Clicks on
        // rendered links, checkboxes, or anything else interactive
        // inside the markdown short-circuit so they still work.
        localContent ? (
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
          <div
            className="md-rendered md-rendered--editable"
            onClick={(e) => {
              const el = e.target as HTMLElement;
              if (el.closest("a, button, input, textarea, select, label")) return;
              handleStartEdit();
            }}
            title={`Click to edit ${label}`}
            dangerouslySetInnerHTML={{ __html: displayHtml }}
          />
        ) : (
          <button
            type="button"
            className="md-rendered md-rendered--editable md-rendered--empty"
            onClick={handleStartEdit}
            aria-label={`Click to edit ${label}`}
          >
            <span className="md-rendered-empty-hint">
              Click to add {label.toLowerCase()}…
            </span>
          </button>
        )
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
      {state === "flagged" && flagNote && (
        <div className="flag-note">
          <span className="flag-note-icon">&#x2691;</span>
          <div className="flag-note-content">
            <span className="flag-note-author">
              {user?.display_name ?? "Reviewer"}:
            </span>{" "}
            &ldquo;{flagNote}&rdquo;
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

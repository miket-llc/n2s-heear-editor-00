import { useState, useEffect, useRef, useCallback } from "react";
import { useUpdateContent } from "../lib/hooks";
import type { ContentReview } from "../lib/hooks";

interface Props {
  entityType: string;
  entityId: string;
  steps: string[];
  review: ContentReview | null;
  label: string;
}

const STEP_SEPARATOR = " → ";

function parseSteps(raw: string | null): string[] {
  if (!raw) return [];
  return raw.split("→").map((s) => s.trim()).filter(Boolean);
}

function serializeSteps(steps: string[]): string {
  return steps.join(STEP_SEPARATOR);
}

export { parseSteps };

export function WorkflowStepsEditor({ entityType, entityId, steps: initialSteps, review, label }: Props) {
  const [steps, setSteps] = useState<string[]>(initialSteps);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editValue, setEditValue] = useState("");
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const updateContent = useUpdateContent();

  const localState = review?.state ?? "unreviewed";

  useEffect(() => {
    setSteps(initialSteps);
  }, [initialSteps]);

  useEffect(() => {
    if (saveStatus !== "saved") return;
    const t = setTimeout(() => setSaveStatus("idle"), 2000);
    return () => clearTimeout(t);
  }, [saveStatus]);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 3000);
    return () => clearTimeout(t);
  }, [error]);

  useEffect(() => {
    if (editingIdx !== null && inputRef.current) {
      inputRef.current.focus();
    }
  }, [editingIdx]);

  const saveSteps = useCallback((newSteps: string[]) => {
    const prevSteps = steps;
    setSteps(newSteps);
    setSaveStatus("saving");

    updateContent.mutate(
      { entityType, entityId, fields: { workflow_steps: serializeSteps(newSteps) } },
      {
        onSuccess: () => setSaveStatus("saved"),
        onError: (e) => {
          setSteps(prevSteps);
          setSaveStatus("idle");
          setError(e.message);
        },
      },
    );
  }, [steps, entityType, entityId, updateContent]);

  const handleStartEdit = (idx: number) => {
    setEditingIdx(idx);
    setEditValue(steps[idx] ?? "");
  };

  const handleSaveEdit = () => {
    if (editingIdx === null) return;
    const trimmed = editValue.trim();
    if (!trimmed || trimmed === steps[editingIdx]) {
      setEditingIdx(null);
      return;
    }
    const newSteps = [...steps];
    newSteps[editingIdx] = trimmed;
    setEditingIdx(null);
    saveSteps(newSteps);
  };

  const handleEditKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      handleSaveEdit();
    } else if (e.key === "Escape") {
      setEditingIdx(null);
    }
  };

  const handleEditBlur = (e: React.FocusEvent) => {
    const related = e.relatedTarget as HTMLElement | null;
    if (related?.closest(".step-actions")) return;
    handleSaveEdit();
  };

  // Drag and drop
  const handleDragStart = (idx: number) => {
    setDragIdx(idx);
  };

  const handleDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    setDragOverIdx(idx);
  };

  const handleDrop = (idx: number) => {
    if (dragIdx === null || dragIdx === idx) {
      setDragIdx(null);
      setDragOverIdx(null);
      return;
    }
    const newSteps = [...steps];
    const [moved] = newSteps.splice(dragIdx, 1);
    newSteps.splice(idx, 0, moved!);
    setDragIdx(null);
    setDragOverIdx(null);
    saveSteps(newSteps);
  };

  const handleDragEnd = () => {
    setDragIdx(null);
    setDragOverIdx(null);
  };

  return (
    <div className={`content-block state-${localState}`}>
      <div className="content-block-header">
        <span className="section-label">{label}</span>
        <div className="content-block-header-right">
          <span aria-live="polite">
            {saveStatus === "saving" && <span className="save-indicator saving">Saving...</span>}
            {saveStatus === "saved" && <span className="save-indicator saved">Saved</span>}
          </span>
          <span className={`state-chip ${localState}`} aria-label={`Review state: ${localState}`}>{localState}</span>
        </div>
      </div>

      <ol className="workflow-steps-list">
        {steps.map((step, idx) => (
          <li
            key={`step-${String(idx)}`}
            className={`workflow-step${dragOverIdx === idx ? " drag-over" : ""}${dragIdx === idx ? " dragging" : ""}`}
            draggable={editingIdx !== idx}
            onDragStart={() => handleDragStart(idx)}
            onDragOver={(e) => handleDragOver(e, idx)}
            onDrop={() => handleDrop(idx)}
            onDragEnd={handleDragEnd}
          >
            <span className="step-drag-handle" title="Drag to reorder" aria-label="Drag to reorder" aria-hidden="true">&#x2630;</span>
            <span className="step-number">{idx + 1}.</span>
            {editingIdx === idx ? (
              <input
                ref={inputRef}
                className="step-edit-input"
                title={`Edit step ${String(idx + 1)}`}
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                onKeyDown={handleEditKeyDown}
                onBlur={handleEditBlur}
              />
            ) : (
              <span
                className="step-text"
                onClick={() => handleStartEdit(idx)}
                role="button"
                tabIndex={0}
                aria-label={`Edit step ${String(idx + 1)}: ${step}`}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handleStartEdit(idx); } }}
              >
                {step}
              </span>
            )}
          </li>
        ))}
      </ol>

      {steps.length === 0 && (
        <div className="tab-placeholder">No workflow steps defined.</div>
      )}

      {error && <div className="error-toast" role="alert">{error}</div>}
    </div>
  );
}

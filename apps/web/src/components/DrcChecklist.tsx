import { useEffect, useMemo, useRef, useState } from "react";
import type { DrcWithReviews } from "../lib/hooks";
import { useUpdateContent } from "../lib/hooks";
import { ContentBlock } from "./ContentBlock";
import { AddNodeRow } from "./AddNodeRow";
import { DeleteNodeButton } from "./DeleteNodeButton";

interface Props {
  drcs: DrcWithReviews[];
  /** When provided, renders the "+ Add DRC" affordance and per-row Delete. */
  bpId?: string;
}

type SortMode = "order" | "title" | "state";

function getAggState(reviews: DrcWithReviews["reviews"]): "unreviewed" | "confirmed" | "flagged" {
  if (reviews.some((r) => r.state === "flagged")) return "flagged";
  if (reviews.length > 0 && reviews.every((r) => r.state === "confirmed")) return "confirmed";
  return "unreviewed";
}

const STATE_RANK: Record<string, number> = { flagged: 0, unreviewed: 1, confirmed: 2 };

export function DrcChecklist({ drcs, bpId }: Props) {
  const updateContent = useUpdateContent();
  const [sortMode, setSortMode] = useState<SortMode>("order");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingId !== null && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingId]);

  const sortedDrcs = useMemo(() => {
    const copy = [...drcs];
    if (sortMode === "title") {
      copy.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortMode === "state") {
      copy.sort((a, b) => {
        const rankDiff = (STATE_RANK[getAggState(a.reviews)] ?? 99) - (STATE_RANK[getAggState(b.reviews)] ?? 99);
        if (rankDiff !== 0) return rankDiff;
        return a.display_order - b.display_order;
      });
    } else {
      copy.sort((a, b) => a.display_order - b.display_order);
    }
    return copy;
  }, [drcs, sortMode]);

  function handleStartEdit(drc: DrcWithReviews) {
    setEditingId(drc.id);
    setEditValue(drc.title);
  }

  function handleSaveTitle() {
    if (editingId === null) return;
    const target = drcs.find((d) => d.id === editingId);
    if (!target) {
      setEditingId(null);
      return;
    }
    const trimmed = editValue.trim();
    if (!trimmed || trimmed === target.title) {
      setEditingId(null);
      return;
    }
    const id = editingId;
    setEditingId(null);
    setSavingId(id);
    updateContent.mutate(
      { entityType: "delivery_readiness_checkpoint", entityId: id, fields: { title: trimmed } },
      {
        onSettled: () => setSavingId((curr) => (curr === id ? null : curr)),
      },
    );
  }

  function handleEditKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") handleSaveTitle();
    else if (e.key === "Escape") setEditingId(null);
  }

  function handleDrop(targetId: string) {
    if (dragId === null || dragId === targetId || sortMode !== "order") {
      setDragId(null);
      setDragOverId(null);
      return;
    }
    const next = [...sortedDrcs];
    const fromIdx = next.findIndex((d) => d.id === dragId);
    const toIdx = next.findIndex((d) => d.id === targetId);
    if (fromIdx === -1 || toIdx === -1) {
      setDragId(null);
      setDragOverId(null);
      return;
    }
    const [moved] = next.splice(fromIdx, 1);
    if (!moved) {
      setDragId(null);
      setDragOverId(null);
      return;
    }
    next.splice(toIdx, 0, moved);
    setDragId(null);
    setDragOverId(null);

    for (let i = 0; i < next.length; i++) {
      const row = next[i];
      if (!row) continue;
      if (row.display_order !== i) {
        updateContent.mutate({
          entityType: "delivery_readiness_checkpoint",
          entityId: row.id,
          fields: { display_order: i },
        });
      }
    }
  }

  const sectionHeader = (
    <div className="doc-section-header ci-section-header">
      <span className="doc-section-label">DELIVERY READINESS CHECKPOINTS</span>
      <span className="doc-section-count">{drcs.length}</span>
      <div className="ci-section-spacer" />
      {drcs.length > 1 && (
        <label className="ci-sort-label">
          <span className="ci-sort-label-text">Sort</span>
          <select
            className="ci-sort-select"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            aria-label="Sort delivery readiness checkpoints"
          >
            <option value="order">Order</option>
            <option value="title">Title</option>
            <option value="state">Review state</option>
          </select>
        </label>
      )}
    </div>
  );

  if (drcs.length === 0) {
    return (
      <div className="doc-section">
        {sectionHeader}
        {bpId ? (
          <AddNodeRow
            type="drc"
            label="Add DRC"
            parentFields={{ business_process_id: bpId }}
            titlePlaceholder="New checkpoint title…"
          />
        ) : (
          <div className="tab-placeholder tab-placeholder--compact">No checkpoints.</div>
        )}
      </div>
    );
  }

  return (
    <div className="doc-section">
      {sectionHeader}
      <ul className="ci-list">
        {sortedDrcs.map((drc) => {
          const state = getAggState(drc.reviews);
          const isExpanded = expandedId === drc.id;
          const isEditing = editingId === drc.id;
          const isDragOver = dragOverId === drc.id;
          const isDragging = dragId === drc.id;
          const isSaving = savingId === drc.id;
          const questionReview = drc.reviews.find((r) => r.field_name === "checkpoint_question") ?? null;
          const hintReview = drc.reviews.find((r) => r.field_name === "remediation_hint") ?? null;

          return (
            <li
              key={drc.id}
              className={`ci-list-item state-border-${state}${isExpanded ? " expanded" : ""}${isDragging ? " dragging" : ""}${isDragOver ? " drag-over" : ""}`}
              draggable={!isEditing && sortMode === "order"}
              onDragStart={() => setDragId(drc.id)}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverId(drc.id);
              }}
              onDrop={() => handleDrop(drc.id)}
              onDragEnd={() => {
                setDragId(null);
                setDragOverId(null);
              }}
            >
              <div className="ci-row-compact">
                <span
                  className="ci-drag-handle"
                  title={sortMode === "order" ? "Drag to reorder" : "Change sort to Order to drag"}
                  aria-hidden="true"
                >
                  &#x2630;
                </span>
                <button
                  type="button"
                  className={`ci-expand-toggle${isExpanded ? " open" : ""}`}
                  onClick={() => setExpandedId(isExpanded ? null : drc.id)}
                  aria-label={isExpanded ? `Collapse ${drc.title}` : `Expand ${drc.title}`}
                  aria-expanded={isExpanded}
                >
                  <svg width="10" height="10" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="M7 4l6 6-6 6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <input
                  type="checkbox"
                  className="drc-checkbox-input"
                  checked={state === "confirmed"}
                  readOnly
                  aria-label={`${drc.title} — ${state}`}
                />
                {isEditing ? (
                  <input
                    ref={inputRef}
                    className="ci-title-input"
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onKeyDown={handleEditKeyDown}
                    onBlur={handleSaveTitle}
                    aria-label={`Edit title for ${drc.title}`}
                  />
                ) : (
                  <button
                    type="button"
                    className="ci-title-button"
                    onClick={() => handleStartEdit(drc)}
                    title="Click to edit title"
                  >
                    {drc.title}
                  </button>
                )}
                {drc.external_id && <span className="ci-row-id">{drc.external_id}</span>}
                {isSaving && <span className="save-indicator saving">Saving...</span>}
                {bpId && (
                  <span className="ci-row-actions">
                    <DeleteNodeButton type="drc" id={drc.id} label={drc.title} />
                  </span>
                )}
              </div>

              {isExpanded && (
                <div className="ci-row-detail">
                  <ContentBlock
                    entityType="delivery_readiness_checkpoint"
                    entityId={drc.id}
                    fieldName="checkpoint_question"
                    label="Checkpoint Question"
                    content={drc.checkpoint_question ?? ""}
                    review={questionReview}
                  />
                  <ContentBlock
                    entityType="delivery_readiness_checkpoint"
                    entityId={drc.id}
                    fieldName="remediation_hint"
                    label="Remediation"
                    content={drc.remediation_hint ?? ""}
                    review={hintReview}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {bpId && (
        <AddNodeRow
          type="drc"
          label="Add DRC"
          parentFields={{ business_process_id: bpId }}
          titlePlaceholder="New checkpoint title…"
        />
      )}
    </div>
  );
}

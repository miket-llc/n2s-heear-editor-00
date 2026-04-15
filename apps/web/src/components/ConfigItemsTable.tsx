import { useEffect, useMemo, useRef, useState } from "react";
import type { CiWithReviews } from "../lib/hooks";
import { useUpdateContent } from "../lib/hooks";
import { ContentBlock } from "./ContentBlock";
import { AddNodeRow } from "./AddNodeRow";
import { DeleteNodeButton } from "./DeleteNodeButton";

interface Props {
  cis: CiWithReviews[];
  /** When provided, renders the "+ Add CI" affordance and per-row Delete. */
  bpId?: string;
}

type SortMode = "order" | "title" | "state";

function getAggState(reviews: CiWithReviews["reviews"]): "unreviewed" | "confirmed" | "flagged" {
  if (reviews.some((r) => r.state === "flagged")) return "flagged";
  if (reviews.length > 0 && reviews.every((r) => r.state === "confirmed")) return "confirmed";
  return "unreviewed";
}

const STATE_RANK: Record<string, number> = { flagged: 0, unreviewed: 1, confirmed: 2 };

// Ported from WorkflowStepsEditor pattern (drag handle + inline click-to-edit
// title + expand-to-edit-detail). The CI list at 23 rows on a dense BP used
// to be a wall of stacked ContentBlock cards; this surface matches the
// Workflow Steps editing affordances per user feedback.
export function ConfigItemsTable({ cis, bpId }: Props) {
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

  const sortedCis = useMemo(() => {
    const copy = [...cis];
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
  }, [cis, sortMode]);

  function handleStartEdit(ci: CiWithReviews) {
    setEditingId(ci.id);
    setEditValue(ci.title);
  }

  function handleSaveTitle() {
    if (editingId === null) return;
    const target = cis.find((c) => c.id === editingId);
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
      { entityType: "configuration_item", entityId: id, fields: { title: trimmed } },
      {
        onSettled: () => setSavingId((curr) => (curr === id ? null : curr)),
      },
    );
  }

  function handleEditKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      handleSaveTitle();
    } else if (e.key === "Escape") {
      setEditingId(null);
    }
  }

  function handleEditBlur() {
    handleSaveTitle();
  }

  // Drag-reorder. Persists display_order on every CI whose position
  // changed so the order is stable across reloads. If any write fails
  // the UI stays visually consistent because we invalidate the cache
  // on settle — the server state wins.
  function handleDrop(targetId: string) {
    if (dragId === null || dragId === targetId) {
      setDragId(null);
      setDragOverId(null);
      return;
    }
    if (sortMode !== "order") {
      // Disallow reorder when the view is sorted; sort-reorder would be
      // a confusing write against a synthetic view. Re-enable the natural
      // sort first.
      setDragId(null);
      setDragOverId(null);
      return;
    }
    const next = [...sortedCis];
    const fromIdx = next.findIndex((c) => c.id === dragId);
    const toIdx = next.findIndex((c) => c.id === targetId);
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

    // Persist display_order for every row whose index changed.
    for (let i = 0; i < next.length; i++) {
      const row = next[i];
      if (!row) continue;
      if (row.display_order !== i) {
        updateContent.mutate({
          entityType: "configuration_item",
          entityId: row.id,
          fields: { display_order: i },
        });
      }
    }
  }

  const sectionHeader = (
    <div className="doc-section-header ci-section-header">
      <span className="doc-section-label">CONFIGURATION ITEMS</span>
      <span className="doc-section-count">{cis.length}</span>
      <div className="ci-section-spacer" />
      {cis.length > 1 && (
        <label className="ci-sort-label">
          <span className="ci-sort-label-text">Sort</span>
          <select
            className="ci-sort-select"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            aria-label="Sort configuration items"
          >
            <option value="order">Order</option>
            <option value="title">Title</option>
            <option value="state">Review state</option>
          </select>
        </label>
      )}
    </div>
  );

  if (cis.length === 0) {
    return (
      <div className="doc-section">
        {sectionHeader}
        {bpId ? (
          <AddNodeRow
            type="ci"
            label="Add CI"
            parentFields={{ business_process_id: bpId }}
            titlePlaceholder="New configuration item title…"
          />
        ) : (
          <div className="tab-placeholder tab-placeholder--compact">No configuration items.</div>
        )}
      </div>
    );
  }

  return (
    <div className="doc-section">
      {sectionHeader}
      <ul className="ci-list">
        {sortedCis.map((ci) => {
          const state = getAggState(ci.reviews);
          const isExpanded = expandedId === ci.id;
          const isEditing = editingId === ci.id;
          const isDragOver = dragOverId === ci.id;
          const isDragging = dragId === ci.id;
          const isSaving = savingId === ci.id;
          const configObjReview = ci.reviews.find((r) => r.field_name === "configuration_object") ?? null;
          const notesReview = ci.reviews.find((r) => r.field_name === "notes") ?? null;

          return (
            <li
              key={ci.id}
              className={`ci-list-item state-border-${state}${isExpanded ? " expanded" : ""}${isDragging ? " dragging" : ""}${isDragOver ? " drag-over" : ""}`}
              draggable={!isEditing && sortMode === "order"}
              onDragStart={() => setDragId(ci.id)}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverId(ci.id);
              }}
              onDrop={() => handleDrop(ci.id)}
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
                  onClick={() => setExpandedId(isExpanded ? null : ci.id)}
                  aria-label={isExpanded ? `Collapse ${ci.title}` : `Expand ${ci.title}`}
                  aria-expanded={isExpanded}
                >
                  <svg width="10" height="10" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="M7 4l6 6-6 6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <span className={`child-state-dot ${state}`} aria-label={`Review state: ${state}`} />
                {isEditing ? (
                  <input
                    ref={inputRef}
                    className="ci-title-input"
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onKeyDown={handleEditKeyDown}
                    onBlur={handleEditBlur}
                    aria-label={`Edit title for ${ci.title}`}
                  />
                ) : (
                  <button
                    type="button"
                    className="ci-title-button"
                    onClick={() => handleStartEdit(ci)}
                    title="Click to edit title"
                  >
                    {ci.title}
                  </button>
                )}
                {ci.product_labels?.map((label) => (
                  <span key={label} className="ci-product-badge">{label}</span>
                ))}
                {ci.external_id && <span className="ci-row-id">{ci.external_id}</span>}
                {isSaving && <span className="save-indicator saving">Saving...</span>}
                {bpId && (
                  <span className="ci-row-actions">
                    <DeleteNodeButton type="ci" id={ci.id} label={ci.title} />
                  </span>
                )}
              </div>

              {isExpanded && (
                <div className="ci-row-detail">
                  <ContentBlock
                    entityType="configuration_item"
                    entityId={ci.id}
                    fieldName="configuration_object"
                    label="Configuration Object"
                    content={ci.configuration_object ?? ""}
                    review={configObjReview}
                  />
                  <ContentBlock
                    entityType="configuration_item"
                    entityId={ci.id}
                    fieldName="notes"
                    label="Notes"
                    content={ci.notes ?? ""}
                    review={notesReview}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {bpId && (
        <AddNodeRow
          type="ci"
          label="Add CI"
          parentFields={{ business_process_id: bpId }}
          titlePlaceholder="New configuration item title…"
        />
      )}
    </div>
  );
}

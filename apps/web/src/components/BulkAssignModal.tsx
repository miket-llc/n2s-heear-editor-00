import { useEffect, useMemo, useRef, useState } from "react";
import type { ReviewAssignment, User } from "@heear/shared";
import {
  useBulkCreateAssignments,
  type OcHealth,
  type TreeNode,
} from "../lib/hooks";
import { ApiError } from "../lib/api";

/**
 * R-04 — Bulk-assign modal. Mirrors `ImpersonatePickerModal.tsx` for the
 * shell (backdrop, dialog role, escape key, focus trap start, click-
 * outside-to-close) and lays out two side-by-side panels:
 *
 *   LEFT  — Reviewer picker. Each reviewer rendered as a row with their
 *           current open load (not_started + in_progress) and completion
 *           rate (complete / total). Sorted lightest-loaded first so the
 *           least-burdened reviewer is the default visual choice.
 *
 *   RIGHT — Scope picker (VS or BC) plus a live scope preview. Preview
 *           computes from useFullTree() ∩ useQualityHealth():
 *             - OC count in scope
 *             - Aggregate density (sum BPs, mean CIs/BP, mean DRCs/BP)
 *             - Total flag count
 *             - "N already assigned to ANY reviewer" warning so the
 *               admin sees the conflict before submission
 *
 * Submit fires POST /api/assignments/bulk via `useBulkCreateAssignments`.
 * The R-03 contract returns `{ created, skipped, skipped_oc_ids }`; on
 * success the modal switches to a result panel showing both lists with
 * OC titles resolved client-side from the same tree we already have.
 *
 * Specialty matching is intentionally absent (no signal in the data).
 * The brief calls for capacity + shape only — that's what's here.
 */

interface Props {
  reviewers: User[];
  tree: TreeNode[];
  health: OcHealth[];
  assignments: ReviewAssignment[];
  onClose: () => void;
}

interface ScopeOption {
  kind: "vs" | "bc";
  id: string;
  label: string;
  /** OC ids inside this scope. */
  ocIds: string[];
}

export function BulkAssignModal({
  reviewers,
  tree,
  health,
  assignments,
  onClose,
}: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const bulkAssign = useBulkCreateAssignments();

  const [selectedReviewerId, setSelectedReviewerId] = useState<string | null>(
    null,
  );
  const [selectedScopeKey, setSelectedScopeKey] = useState<string>(""); // "vs:<id>" or "bc:<id>"

  // Escape key + initial focus.
  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handle);
    dialogRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", handle);
    };
  }, [onClose]);

  // Build the flat scope option list (every VS, every BC) from the tree.
  const scopeOptions = useMemo<ScopeOption[]>(() => {
    const out: ScopeOption[] = [];
    for (const vs of tree) {
      const vsOcIds: string[] = [];
      const bcChildren = vs.children ?? [];
      for (const bc of bcChildren) {
        const ocChildren = bc.children ?? [];
        const bcOcIds = ocChildren.map((oc) => oc.id);
        vsOcIds.push(...bcOcIds);
        out.push({
          kind: "bc",
          id: bc.id,
          label: `${vs.title} › ${bc.title}`,
          ocIds: bcOcIds,
        });
      }
      out.push({
        kind: "vs",
        id: vs.id,
        label: `${vs.title} (entire value stream)`,
        ocIds: vsOcIds,
      });
    }
    // VSs first (alphabetical), then BCs grouped by VS — already in tree
    // order. The synthetic VS rows go at the end of each VS group; pull
    // them to the top of the dropdown.
    out.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "vs" ? -1 : 1;
      return a.label.localeCompare(b.label);
    });
    return out;
  }, [tree]);

  const selectedScope = useMemo<ScopeOption | null>(() => {
    if (!selectedScopeKey) return null;
    const [kind, id] = selectedScopeKey.split(":");
    return (
      scopeOptions.find((s) => s.kind === kind && s.id === id) ?? null
    );
  }, [scopeOptions, selectedScopeKey]);

  // Reviewer load + completion rate, sorted lightest-loaded first.
  const reviewerLoads = useMemo(() => {
    return reviewers
      .map((r) => {
        const mine = assignments.filter((a) => a.reviewer_id === r.id);
        const open = mine.filter(
          (a) => a.status === "not_started" || a.status === "in_progress",
        ).length;
        const complete = mine.filter((a) => a.status === "complete").length;
        const total = mine.length;
        const completionRate = total > 0 ? Math.round((complete / total) * 100) : 0;
        return { reviewer: r, open, complete, total, completionRate };
      })
      .sort((a, b) => a.open - b.open);
  }, [reviewers, assignments]);

  // Scope preview metrics (joined from health by OC id).
  const scopePreview = useMemo(() => {
    if (!selectedScope) return null;
    const ocIdSet = new Set(selectedScope.ocIds);
    const inScope = health.filter((h) => ocIdSet.has(h.id));
    const ocCount = selectedScope.ocIds.length;
    const sumBp = inScope.reduce((acc, h) => acc + h.bp_count, 0);
    const meanCi =
      inScope.length > 0
        ? inScope.reduce((acc, h) => acc + h.avg_ci_per_bp, 0) / inScope.length
        : 0;
    const meanDrc =
      inScope.length > 0
        ? inScope.reduce((acc, h) => acc + h.avg_drc_per_bp, 0) / inScope.length
        : 0;
    const flagTotal = inScope.reduce((acc, h) => acc + h.flag_count, 0);

    // Already-assigned warning: any OC in scope already has a row.
    const assignedOcIds = new Set(assignments.map((a) => a.oc_id));
    const alreadyAssigned = selectedScope.ocIds.filter((id) =>
      assignedOcIds.has(id),
    ).length;

    return {
      ocCount,
      sumBp,
      meanCi: Math.round(meanCi * 10) / 10,
      meanDrc: Math.round(meanDrc * 10) / 10,
      flagTotal,
      alreadyAssigned,
    };
  }, [selectedScope, health, assignments]);

  // OC title resolver for the result dialog.
  const ocTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const vs of tree) {
      for (const bc of vs.children ?? []) {
        for (const oc of bc.children ?? []) {
          map.set(oc.id, oc.title);
        }
      }
    }
    return map;
  }, [tree]);

  function handleSubmit() {
    if (!selectedReviewerId || !selectedScope) return;
    bulkAssign.mutate({
      reviewer_id: selectedReviewerId,
      scope:
        selectedScope.kind === "vs"
          ? { vs_id: selectedScope.id }
          : { bc_id: selectedScope.id },
    });
  }

  const result = bulkAssign.data;
  const submitting = bulkAssign.isPending;
  const canSubmit =
    !submitting &&
    !result &&
    selectedReviewerId !== null &&
    selectedScope !== null;

  return (
    <div
      className="bulk-assign-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className="bulk-assign-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-assign-title"
        tabIndex={-1}
        onClick={(e) => {
          e.stopPropagation();
        }}
      >
        <div className="bulk-assign-header">
          <h2 id="bulk-assign-title" className="bulk-assign-title">
            Bulk assign reviewers
          </h2>
          <button
            type="button"
            className="bulk-assign-close"
            aria-label="Close"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <p className="bulk-assign-subtitle">
          Route every Operational Capability under a value stream or
          business capability to one reviewer. Already-assigned OCs are
          skipped — the action is safe to re-run.
        </p>

        {result ? (
          <ResultPanel
            result={result}
            ocTitleById={ocTitleById}
            onClose={onClose}
          />
        ) : (
          <div className="bulk-assign-body">
            <div className="bulk-assign-pane">
              <h3 className="bulk-assign-pane-title">1. Pick a reviewer</h3>
              <ul className="bulk-assign-reviewer-list" aria-label="Reviewers">
                {reviewerLoads.map(({ reviewer, open, complete, total, completionRate }) => (
                  <li key={reviewer.id}>
                    <button
                      type="button"
                      className={`bulk-assign-reviewer-row${
                        selectedReviewerId === reviewer.id ? " selected" : ""
                      }`}
                      onClick={() => {
                        setSelectedReviewerId(reviewer.id);
                      }}
                      data-testid={`bulk-assign-reviewer-${reviewer.id}`}
                    >
                      <div className="bulk-assign-reviewer-name">
                        {reviewer.display_name}
                      </div>
                      <div className="bulk-assign-reviewer-load">
                        <span>{open} open</span>
                        <span className="bulk-assign-reviewer-sep">·</span>
                        <span>{complete}/{total} done</span>
                        <span className="bulk-assign-reviewer-sep">·</span>
                        <span>{completionRate}%</span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bulk-assign-pane">
              <h3 className="bulk-assign-pane-title">2. Pick a scope</h3>
              <select
                className="bulk-assign-scope-select"
                value={selectedScopeKey}
                onChange={(e) => {
                  setSelectedScopeKey(e.target.value);
                }}
                data-testid="bulk-assign-scope-select"
              >
                <option value="">— Select a value stream or BC —</option>
                {scopeOptions.map((s) => (
                  <option key={`${s.kind}:${s.id}`} value={`${s.kind}:${s.id}`}>
                    {s.label}
                  </option>
                ))}
              </select>

              {scopePreview && (
                <div
                  className="bulk-assign-preview"
                  data-testid="bulk-assign-preview"
                >
                  <div className="bulk-assign-preview-title">Scope preview</div>
                  <div className="bulk-assign-preview-grid">
                    <div className="bulk-assign-preview-cell">
                      <div className="bulk-assign-preview-num">
                        {scopePreview.ocCount}
                      </div>
                      <div className="bulk-assign-preview-lbl">OCs</div>
                    </div>
                    <div className="bulk-assign-preview-cell">
                      <div className="bulk-assign-preview-num">
                        {scopePreview.sumBp}
                      </div>
                      <div className="bulk-assign-preview-lbl">BPs</div>
                    </div>
                    <div className="bulk-assign-preview-cell">
                      <div className="bulk-assign-preview-num">
                        {scopePreview.meanCi}
                      </div>
                      <div className="bulk-assign-preview-lbl">avg CI/BP</div>
                    </div>
                    <div className="bulk-assign-preview-cell">
                      <div className="bulk-assign-preview-num">
                        {scopePreview.meanDrc}
                      </div>
                      <div className="bulk-assign-preview-lbl">avg DRC/BP</div>
                    </div>
                    <div className="bulk-assign-preview-cell">
                      <div
                        className="bulk-assign-preview-num"
                        style={{
                          color:
                            scopePreview.flagTotal > 0
                              ? "var(--rose)"
                              : "var(--text-primary)",
                        }}
                      >
                        {scopePreview.flagTotal}
                      </div>
                      <div className="bulk-assign-preview-lbl">flags</div>
                    </div>
                    <div className="bulk-assign-preview-cell">
                      <div
                        className="bulk-assign-preview-num"
                        style={{
                          color:
                            scopePreview.alreadyAssigned > 0
                              ? "var(--amber)"
                              : "var(--text-primary)",
                        }}
                      >
                        {scopePreview.alreadyAssigned}
                      </div>
                      <div className="bulk-assign-preview-lbl">
                        already assigned
                      </div>
                    </div>
                  </div>
                  {scopePreview.alreadyAssigned > 0 && (
                    <div className="bulk-assign-preview-note">
                      {scopePreview.alreadyAssigned} of{" "}
                      {scopePreview.ocCount} OCs in this scope already have a
                      reviewer. They will be skipped — the result dialog will
                      list them.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {bulkAssign.error && !result && (
          <div className="bulk-assign-error" role="alert">
            {bulkAssign.error instanceof ApiError &&
            bulkAssign.error.status === 404
              ? "That scope resolved to zero OCs. Pick a different value stream or business capability."
              : "Bulk assignment failed. Try again."}
          </div>
        )}

        {!result && (
          <div className="bulk-assign-footer">
            <button
              type="button"
              className="bulk-assign-cancel"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="button"
              className="bulk-assign-submit"
              onClick={handleSubmit}
              disabled={!canSubmit}
              data-testid="bulk-assign-submit"
            >
              {submitting ? "Assigning…" : "Assign reviewer"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ResultPanel({
  result,
  ocTitleById,
  onClose,
}: {
  result: { created: ReviewAssignment[]; skipped: number; skipped_oc_ids: string[] };
  ocTitleById: Map<string, string>;
  onClose: () => void;
}) {
  return (
    <div className="bulk-assign-result" data-testid="bulk-assign-result">
      <div className="bulk-assign-result-summary">
        <span className="bulk-assign-result-created">
          ✓ {result.created.length} created
        </span>
        {result.skipped > 0 && (
          <span className="bulk-assign-result-skipped">
            ↻ {result.skipped} already assigned (skipped)
          </span>
        )}
      </div>

      {result.created.length > 0 && (
        <div className="bulk-assign-result-section">
          <div className="bulk-assign-result-section-title">Newly assigned</div>
          <ul className="bulk-assign-result-list">
            {result.created.map((a) => (
              <li key={a.id}>
                {ocTitleById.get(a.oc_id) ?? a.oc_id}
              </li>
            ))}
          </ul>
        </div>
      )}

      {result.skipped_oc_ids.length > 0 && (
        <div className="bulk-assign-result-section">
          <div className="bulk-assign-result-section-title">Skipped</div>
          <ul className="bulk-assign-result-list">
            {result.skipped_oc_ids.map((id) => (
              <li key={id}>{ocTitleById.get(id) ?? id}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="bulk-assign-footer">
        <button
          type="button"
          className="bulk-assign-submit"
          onClick={onClose}
        >
          Done
        </button>
      </div>
    </div>
  );
}

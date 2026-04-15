import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { AssignmentStatus, ReviewAssignment } from "@heear/shared";
import {
  useAssignments,
  useCreateAssignment,
  useCurrentUser,
  useDeleteAssignment,
  useFullTree,
  useImpersonateTargets,
  useQualityHealth,
  useUpdateAssignmentStatus,
  type OcHealth,
  type TreeNode,
} from "../lib/hooks";
import { PulseHeader } from "./PulseHeader";
import { AssignmentsToolbar } from "./AssignmentsToolbar";
import { AssignmentsTable, type EnrichedAssignment } from "./AssignmentsTable";
import { BulkAssignModal } from "./BulkAssignModal";
import { UndoToast, type UndoToastSpec } from "./UndoToast";

/**
 * R-04 — The admin Completion Control Tower at /admin/assignments.
 *
 * Owns the data flow for the entire screen:
 *
 *   1. Fetches the four canonical reads (assignments, impersonate-targets,
 *      quality health, full hierarchy tree) — every visual on this page
 *      is a join of these four.
 *   2. Builds an `EnrichedAssignment[]` that joins each row to its OC
 *      lineage, reviewer display name, and quality-health shape.
 *   3. Owns the inline-undo state machine for delete:
 *        - Stores the deleted assignment in the toast slot.
 *        - On undo, fires POST then (if the original was not "not_started")
 *          immediately fires PUT to restore status. Timestamp drift is
 *          bounded by the 10-second toast window; the audit_log preserves
 *          the truth.
 *   4. Owns the optimistic status edit (rollback on error via mutation
 *      onMutate / onError).
 *   5. Renders the impersonation read-only state by passing
 *      `isImpersonating` to children — every disabled mutation surface
 *      knows the answer without re-checking.
 */
export function AssignmentsPage() {
  // ── Data fetch ────────────────────────────────────────────────────────
  const { data: me } = useCurrentUser();
  const assignments = useAssignments();
  const targets = useImpersonateTargets();
  const tree = useFullTree();
  const health = useQualityHealth();

  // ── Mutations ─────────────────────────────────────────────────────────
  const updateStatus = useUpdateAssignmentStatus();
  const deleteAssignment = useDeleteAssignment();
  const createAssignment = useCreateAssignment();

  // ── UI state ──────────────────────────────────────────────────────────
  const [reviewerFilter, setReviewerFilter] = useState<string | "all">("all");
  const [statusFilter, setStatusFilter] = useState<AssignmentStatus | "all">(
    "all",
  );
  const [bulkOpen, setBulkOpen] = useState(false);
  const [undoToast, setUndoToast] = useState<UndoToastSpec | null>(null);

  const isImpersonating = me?.impersonated_by != null;

  // ── Joins ─────────────────────────────────────────────────────────────
  const reviewerById = useMemo(() => {
    const map = new Map<string, { id: string; display_name: string }>();
    for (const u of targets.data?.users ?? []) {
      map.set(u.id, { id: u.id, display_name: u.display_name });
    }
    return map;
  }, [targets.data]);

  const ocLineageById = useMemo(() => {
    const map = new Map<
      string,
      { id: string; external_id: string | null; title: string; vs_title: string; bc_title: string }
    >();
    for (const vs of tree.data ?? []) {
      for (const bc of vs.children ?? []) {
        for (const oc of bc.children ?? []) {
          map.set(oc.id, {
            id: oc.id,
            external_id: oc.external_id,
            title: oc.title,
            vs_title: vs.title,
            bc_title: bc.title,
          });
        }
      }
    }
    return map;
  }, [tree.data]);

  const healthByOcId = useMemo(() => {
    const map = new Map<string, OcHealth>();
    for (const h of health.data?.ocs ?? []) {
      map.set(h.id, h);
    }
    return map;
  }, [health.data]);

  const enriched = useMemo<EnrichedAssignment[]>(() => {
    const rows = assignments.data?.assignments ?? [];
    return rows.map((a) => ({
      assignment: a,
      oc: ocLineageById.get(a.oc_id) ?? null,
      reviewer: reviewerById.get(a.reviewer_id) ?? null,
      health: healthByOcId.get(a.oc_id) ?? null,
    }));
  }, [assignments.data, ocLineageById, reviewerById, healthByOcId]);

  // ── Filter ────────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    return enriched.filter((row) => {
      if (
        reviewerFilter !== "all" &&
        row.assignment.reviewer_id !== reviewerFilter
      ) {
        return false;
      }
      if (statusFilter !== "all" && row.assignment.status !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [enriched, reviewerFilter, statusFilter]);

  // ── Status edit (optimistic) ──────────────────────────────────────────
  function handleStatusChange(id: string, newStatus: AssignmentStatus) {
    updateStatus.mutate({ id, status: newStatus });
  }

  // ── Inline-undo delete state machine ──────────────────────────────────
  function handleDelete(row: EnrichedAssignment) {
    const a = row.assignment;
    const ocLabel = row.oc?.title ?? "this assignment";
    const reviewerLabel = row.reviewer?.display_name ?? "(unknown reviewer)";
    const hadProgress = a.status !== "not_started";

    deleteAssignment.mutate(
      { id: a.id },
      {
        onSuccess: () => {
          setUndoToast({
            id: `${a.id}-${String(Date.now())}`,
            message: hadProgress
              ? `Removed (had progress): "${ocLabel}" from ${reviewerLabel}`
              : `Removed: "${ocLabel}" from ${reviewerLabel}`,
            hadProgress,
            onUndo: () => {
              recreateAssignment(a);
            },
          });
        },
      },
    );
  }

  /**
   * Restore a deleted assignment. Fires POST to recreate (idempotent on
   * the unique constraint, but the row has just been deleted so it lands
   * fresh), then if the original status was anything other than
   * `not_started`, fires PUT to restore the status. The R-03 service
   * `computeTimestamps` will set started_at/completed_at to "now" — the
   * drift is bounded by the 10s toast window and is functionally
   * meaningless. The audit_log preserves the original delete and
   * re-create timestamps for any forensic recovery.
   */
  function recreateAssignment(original: ReviewAssignment) {
    createAssignment.mutate(
      { oc_id: original.oc_id, reviewer_id: original.reviewer_id },
      {
        onSuccess: (response) => {
          if (original.status === "not_started") return;
          updateStatus.mutate({
            id: response.assignment.id,
            status: original.status,
          });
        },
      },
    );
  }

  // ── Render ────────────────────────────────────────────────────────────
  const isLoading =
    assignments.isLoading ||
    targets.isLoading ||
    tree.isLoading ||
    health.isLoading;

  return (
    <div className="app-shell" data-testid="assignments-page">
      <div className="topbar">
        <div className="topbar-logo">
          Consulting Toolkit <span className="topbar-logo-dim">Editor</span>
        </div>
        <div className="breadcrumb">
          <Link to="/queue" className="breadcrumb-item breadcrumb-btn">
            Queue
          </Link>
          <span className="breadcrumb-sep">›</span>
          <span className="breadcrumb-current">Assignments</span>
        </div>
        <div className="topbar-spacer" />
      </div>

      <main className="editor-panel" style={{ flex: 1 }}>
        <div className="assignments-page">
          <div className="assignments-page-header">
            <div>
              <h1 className="assignments-page-title">Completion Control Tower</h1>
              <p className="assignments-page-subtitle">
                Route reviewers, watch progress against the 87-OC SME bar,
                and mutate without losing work.
              </p>
            </div>
          </div>

          <PulseHeader
            health={health.data}
            assignments={assignments.data?.assignments ?? []}
            onStatusClick={(s) => {
              setStatusFilter(s);
            }}
            activeStatusFilter={statusFilter}
          />

          <AssignmentsToolbar
            reviewers={targets.data?.users}
            activeReviewerId={reviewerFilter}
            onReviewerChange={setReviewerFilter}
            activeStatus={statusFilter}
            onStatusChange={setStatusFilter}
            onOpenBulkAssign={() => {
              setBulkOpen(true);
            }}
            isImpersonating={isImpersonating}
          />

          {isLoading ? (
            <div className="assignments-loading">
              <div className="quality-skeleton" />
              <div className="quality-skeleton" />
              <div className="quality-skeleton" />
            </div>
          ) : (
            <AssignmentsTable
              rows={filtered}
              isImpersonating={isImpersonating}
              onStatusChange={handleStatusChange}
              onDelete={handleDelete}
            />
          )}
        </div>
      </main>

      {bulkOpen && targets.data && tree.data && health.data && (
        <BulkAssignModal
          reviewers={targets.data.users}
          tree={tree.data as TreeNode[]}
          health={health.data.ocs}
          assignments={assignments.data?.assignments ?? []}
          onClose={() => {
            setBulkOpen(false);
          }}
        />
      )}

      <UndoToast
        spec={undoToast}
        onExpire={() => {
          setUndoToast(null);
        }}
      />
    </div>
  );
}

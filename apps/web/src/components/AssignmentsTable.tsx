import { useMemo, useState } from "react";
import type {
  ReviewAssignment,
  AssignmentStatus,
} from "@heear/shared";
import type { OcHealth } from "../lib/hooks";

/**
 * R-04 — Sortable assignment table for the admin Completion Control
 * Tower. Pure renderer: receives `rows` already joined to the OC,
 * reviewer, and quality health rows by the parent page. Mutations are
 * delegated to the page via the `onStatusChange` and `onDelete` callbacks
 * so the page owns the optimistic-update + undo-toast state machine.
 *
 * Sorting:
 *   - Default sort is reviewer display_name ascending, then status (so
 *     each reviewer's queue groups visually).
 *   - Click any column header to swap sort. Clicking the active column
 *     toggles direction.
 *
 * Read-only state (impersonating):
 *   - The status `<select>` and the trash button render disabled, with
 *     a tooltip explaining the read-only guard. The auth plugin is the
 *     trust boundary; this is the affordance.
 */

export interface EnrichedAssignment {
  assignment: ReviewAssignment;
  oc: {
    id: string;
    external_id: string | null;
    title: string;
    vs_title: string;
    bc_title: string;
  } | null;
  reviewer: { id: string; display_name: string } | null;
  health: OcHealth | null;
}

interface Props {
  rows: EnrichedAssignment[];
  isImpersonating: boolean;
  onStatusChange: (
    assignmentId: string,
    newStatus: AssignmentStatus,
  ) => void;
  onDelete: (row: EnrichedAssignment) => void;
}

type SortKey =
  | "oc"
  | "reviewer"
  | "status"
  | "assigned_at"
  | "started_at"
  | "completed_at"
  | "density";

const STATUS_LABEL: Record<AssignmentStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  complete: "Complete",
};

const STATUS_RANK: Record<AssignmentStatus, number> = {
  not_started: 0,
  in_progress: 1,
  complete: 2,
};

function densityScore(h: OcHealth | null): number {
  if (!h) return 0;
  // Compact "shape" score: BPs weighted, plus avg density. Higher = denser
  // OC. Sort key only — never displayed.
  return h.bp_count * 100 + h.avg_ci_per_bp * 5 + h.avg_drc_per_bp * 5;
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function AssignmentsTable({
  rows,
  isImpersonating,
  onStatusChange,
  onDelete,
}: Props) {
  const [sortKey, setSortKey] = useState<SortKey>("reviewer");
  const [sortAsc, setSortAsc] = useState(true);

  const sorted = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      const cmp = compareRows(a, b, sortKey);
      return sortAsc ? cmp : -cmp;
    });
    return copy;
  }, [rows, sortKey, sortAsc]);

  function handleSort(key: SortKey) {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  }

  const indicator = (key: SortKey) =>
    sortKey === key ? (sortAsc ? " ▲" : " ▼") : "";

  if (rows.length === 0) {
    return (
      <div className="assignments-empty" data-testid="assignments-empty">
        <div className="assignments-empty-icon" aria-hidden="true">
          ◇
        </div>
        <div className="assignments-empty-title">No assignments to show</div>
        <div className="assignments-empty-subtitle">
          Try changing the filters above, or use <strong>Bulk assign</strong>{" "}
          to route a value stream to a reviewer.
        </div>
      </div>
    );
  }

  return (
    <table className="assignments-table" data-testid="assignments-table">
      <thead>
        <tr>
          <th className="sortable">
            <button
              type="button"
              className="assignments-table-sort"
              onClick={() => {
                handleSort("oc");
              }}
            >
              Operational Capability{indicator("oc")}
            </button>
          </th>
          <th className="sortable">
            <button
              type="button"
              className="assignments-table-sort"
              onClick={() => {
                handleSort("reviewer");
              }}
            >
              Reviewer{indicator("reviewer")}
            </button>
          </th>
          <th className="sortable">
            <button
              type="button"
              className="assignments-table-sort"
              onClick={() => {
                handleSort("density")
              }}
              title="OC shape: BP count plus average CIs and DRCs per BP."
            >
              Shape{indicator("density")}
            </button>
          </th>
          <th className="sortable">
            <button
              type="button"
              className="assignments-table-sort"
              onClick={() => {
                handleSort("status");
              }}
            >
              Status{indicator("status")}
            </button>
          </th>
          <th className="sortable">
            <button
              type="button"
              className="assignments-table-sort"
              onClick={() => {
                handleSort("assigned_at");
              }}
            >
              Assigned{indicator("assigned_at")}
            </button>
          </th>
          <th className="sortable">
            <button
              type="button"
              className="assignments-table-sort"
              onClick={() => {
                handleSort("started_at");
              }}
            >
              Started{indicator("started_at")}
            </button>
          </th>
          <th className="sortable">
            <button
              type="button"
              className="assignments-table-sort"
              onClick={() => {
                handleSort("completed_at");
              }}
            >
              Completed{indicator("completed_at")}
            </button>
          </th>
          <th className="assignments-table-actions-header">Actions</th>
        </tr>
      </thead>
      <tbody>
        {sorted.map((row) => (
          <Row
            key={row.assignment.id}
            row={row}
            isImpersonating={isImpersonating}
            onStatusChange={onStatusChange}
            onDelete={onDelete}
          />
        ))}
      </tbody>
    </table>
  );
}

function Row({
  row,
  isImpersonating,
  onStatusChange,
  onDelete,
}: {
  row: EnrichedAssignment;
  isImpersonating: boolean;
  onStatusChange: (id: string, status: AssignmentStatus) => void;
  onDelete: (row: EnrichedAssignment) => void;
}) {
  const a = row.assignment;
  const oc = row.oc;
  const reviewer = row.reviewer;
  const h = row.health;

  return (
    <tr data-testid={`assignments-row-${a.id}`}>
      <td className="assignments-table-oc">
        <div className="assignments-table-oc-title">
          {oc?.external_id && (
            <span className="assignments-table-oc-id">{oc.external_id}</span>
          )}
          <span className="assignments-table-oc-name">
            {oc?.title ?? "(unknown OC)"}
          </span>
        </div>
        {oc && (
          <div className="assignments-table-oc-breadcrumb">
            {oc.vs_title} <span aria-hidden="true">›</span> {oc.bc_title}
          </div>
        )}
      </td>
      <td className="assignments-table-reviewer">
        {reviewer?.display_name ?? (
          <span className="assignments-table-unknown">(unknown reviewer)</span>
        )}
      </td>
      <td className="assignments-table-shape">
        {h ? (
          <div className="assignments-shape-chips">
            <span
              className="assignments-shape-chip"
              title="Business processes"
            >
              {h.bp_count} BP
            </span>
            <span
              className="assignments-shape-chip"
              title="Average configuration items per BP"
            >
              {h.avg_ci_per_bp.toFixed(1)} CI
            </span>
            <span
              className="assignments-shape-chip"
              title="Average delivery readiness checkpoints per BP"
            >
              {h.avg_drc_per_bp.toFixed(1)} DRC
            </span>
            {h.flag_count > 0 && (
              <span
                className="assignments-shape-chip assignments-shape-chip-flag"
                title="Flagged content blocks"
              >
                {h.flag_count} ⚑
              </span>
            )}
          </div>
        ) : (
          <span className="assignments-table-unknown">—</span>
        )}
      </td>
      <td className="assignments-table-status">
        <select
          className={`assignments-status-select assignments-status-${a.status}`}
          value={a.status}
          disabled={isImpersonating}
          title={
            isImpersonating
              ? "Read-only while impersonating. Exit to edit."
              : undefined
          }
          onChange={(e) => {
            onStatusChange(a.id, e.target.value as AssignmentStatus);
          }}
          data-testid={`assignments-status-select-${a.id}`}
        >
          <option value="not_started">{STATUS_LABEL.not_started}</option>
          <option value="in_progress">{STATUS_LABEL.in_progress}</option>
          <option value="complete">{STATUS_LABEL.complete}</option>
        </select>
      </td>
      <td className="assignments-table-date">{formatDate(a.assigned_at)}</td>
      <td className="assignments-table-date">{formatDate(a.started_at)}</td>
      <td className="assignments-table-date">{formatDate(a.completed_at)}</td>
      <td className="assignments-table-actions">
        <button
          type="button"
          className="assignments-trash"
          onClick={() => {
            onDelete(row);
          }}
          disabled={isImpersonating}
          title={
            isImpersonating
              ? "Read-only while impersonating. Exit to delete."
              : "Delete this assignment (10-second undo)"
          }
          aria-label="Delete assignment"
          data-testid={`assignments-trash-${a.id}`}
        >
          🗑
        </button>
      </td>
    </tr>
  );
}

function compareRows(
  a: EnrichedAssignment,
  b: EnrichedAssignment,
  key: SortKey,
): number {
  switch (key) {
    case "oc": {
      const av = a.oc?.title ?? "";
      const bv = b.oc?.title ?? "";
      return av.localeCompare(bv);
    }
    case "reviewer": {
      const av = a.reviewer?.display_name ?? "~";
      const bv = b.reviewer?.display_name ?? "~";
      const primary = av.localeCompare(bv);
      if (primary !== 0) return primary;
      // Secondary sort: status rank (so each reviewer's group is ordered).
      return STATUS_RANK[a.assignment.status] - STATUS_RANK[b.assignment.status];
    }
    case "status":
      return (
        STATUS_RANK[a.assignment.status] - STATUS_RANK[b.assignment.status]
      );
    case "density":
      return densityScore(a.health) - densityScore(b.health);
    case "assigned_at":
      return (
        new Date(a.assignment.assigned_at).getTime() -
        new Date(b.assignment.assigned_at).getTime()
      );
    case "started_at":
      return dateOrZero(a.assignment.started_at) - dateOrZero(b.assignment.started_at);
    case "completed_at":
      return dateOrZero(a.assignment.completed_at) - dateOrZero(b.assignment.completed_at);
    default:
      return 0;
  }
}

function dateOrZero(iso: string | null): number {
  return iso ? new Date(iso).getTime() : 0;
}

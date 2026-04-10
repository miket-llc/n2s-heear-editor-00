import { useMemo } from "react";
import type { ReviewAssignment, AssignmentStatus } from "@heear/shared";
import type { OcHealth, HealthResponse } from "../lib/hooks";

/**
 * R-04 — Program-visibility KPI strip across the top of the admin
 * Completion Control Tower. Three big-number cards, all derived
 * client-side from existing API surface (`/api/quality/health` and
 * `/api/assignments`):
 *
 *   1. **OCs at SME bar.** Count of OCs that meet the CLAUDE.md success
 *      criteria simultaneously: ≥3 BPs, avg ≥10 CIs per BP, avg ≥5 DRCs
 *      per BP, zero flagged content blocks, lineage populated. Numerator
 *      / 87. This is the program-completion meter.
 *   2. **Assignment status mix.** Live counts in each of the three
 *      buckets (not_started / in_progress / complete). Click handlers
 *      route to a filtered table view via the `onStatusClick` callback.
 *   3. **Completed this week.** Count of assignments whose `completed_at`
 *      timestamp is within the past 7 days. Single scalar with a
 *      methodology tooltip — graduates to a velocity trend in Wave 5
 *      once production reviewer history fills the dataset.
 *
 * Visual language matches `MetricCard` from `QualityPage.tsx` so the two
 * dashboards feel like the same product. Border-left color rules:
 *   - emerald = good (target met or zero gap)
 *   - cyan    = informational scalar
 *   - amber   = work in progress / partial
 *   - rose    = no progress yet
 */

interface Props {
  health: HealthResponse | undefined;
  assignments: ReviewAssignment[];
  onStatusClick: (status: AssignmentStatus | "all") => void;
  activeStatusFilter: AssignmentStatus | "all";
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function meetsSmeBar(oc: OcHealth): boolean {
  return (
    oc.bp_count >= 3 &&
    oc.avg_ci_per_bp >= 10 &&
    oc.avg_drc_per_bp >= 5 &&
    oc.flag_count === 0 &&
    oc.has_lineage
  );
}

export function PulseHeader({
  health,
  assignments,
  onStatusClick,
  activeStatusFilter,
}: Props) {
  const smeBar = useMemo(() => {
    if (!health) return { count: 0, total: 0 };
    const total = health.summary.total_ocs;
    const count = health.ocs.filter(meetsSmeBar).length;
    return { count, total };
  }, [health]);

  const statusCounts = useMemo(() => {
    const out: Record<AssignmentStatus, number> = {
      not_started: 0,
      in_progress: 0,
      complete: 0,
    };
    for (const a of assignments) out[a.status]++;
    return out;
  }, [assignments]);

  const completedThisWeek = useMemo(() => {
    const cutoff = Date.now() - SEVEN_DAYS_MS;
    return assignments.filter(
      (a) => a.completed_at !== null && new Date(a.completed_at).getTime() >= cutoff,
    ).length;
  }, [assignments]);

  const smeBarPct =
    smeBar.total > 0 ? Math.round((smeBar.count / smeBar.total) * 100) : 0;
  const smeBarColor =
    smeBar.count === 0
      ? "var(--rose)"
      : smeBarPct < 50
        ? "var(--amber)"
        : "var(--emerald)";

  return (
    <div className="pulse-header">
      <div
        className="pulse-card"
        style={{ borderLeftColor: smeBarColor }}
        data-testid="pulse-sme-bar"
      >
        <div className="pulse-card-count" style={{ color: smeBarColor }}>
          {smeBar.count}
          <span className="pulse-card-total">/ {smeBar.total || 87}</span>
        </div>
        <div className="pulse-card-label">OCs at SME bar</div>
        <div
          className="pulse-card-detail"
          title="≥3 BPs, avg ≥10 CIs/BP, avg ≥5 DRCs/BP, 0 flags, lineage populated. Source: /api/quality/health computed client-side."
        >
          {smeBarPct}% — meets ≥3 BPs / ≥10 CIs / ≥5 DRCs / 0 flags
        </div>
      </div>

      <div
        className="pulse-card pulse-card-status"
        data-testid="pulse-status-mix"
      >
        <div className="pulse-card-label pulse-card-label-top">
          Assignment status
        </div>
        <div className="pulse-status-row">
          <StatusPill
            label="Not started"
            count={statusCounts.not_started}
            color="var(--text-muted)"
            active={activeStatusFilter === "not_started"}
            onClick={() => {
              onStatusClick(
                activeStatusFilter === "not_started" ? "all" : "not_started",
              );
            }}
          />
          <StatusPill
            label="In progress"
            count={statusCounts.in_progress}
            color="var(--amber)"
            active={activeStatusFilter === "in_progress"}
            onClick={() => {
              onStatusClick(
                activeStatusFilter === "in_progress" ? "all" : "in_progress",
              );
            }}
          />
          <StatusPill
            label="Complete"
            count={statusCounts.complete}
            color="var(--emerald)"
            active={activeStatusFilter === "complete"}
            onClick={() => {
              onStatusClick(
                activeStatusFilter === "complete" ? "all" : "complete",
              );
            }}
          />
        </div>
      </div>

      <div
        className="pulse-card"
        style={{ borderLeftColor: "var(--cyan)" }}
        data-testid="pulse-velocity"
      >
        <div className="pulse-card-count" style={{ color: "var(--cyan)" }}>
          {completedThisWeek}
        </div>
        <div className="pulse-card-label">Completed this week</div>
        <div
          className="pulse-card-detail"
          title="Assignments whose completed_at is within the past 7 days. Single scalar today; graduates to a velocity trend once production reviewer history is dense enough to chart."
        >
          7-day rolling count — methodology firms with real data
        </div>
      </div>
    </div>
  );
}

function StatusPill({
  label,
  count,
  color,
  active,
  onClick,
}: {
  label: string;
  count: number;
  color: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`pulse-status-pill${active ? " active" : ""}`}
      onClick={onClick}
      style={{ borderColor: active ? color : "transparent" }}
      data-testid={`pulse-status-pill-${label.toLowerCase().replace(/\s/g, "-")}`}
    >
      <span className="pulse-status-pill-count" style={{ color }}>
        {count}
      </span>
      <span className="pulse-status-pill-label">{label}</span>
    </button>
  );
}

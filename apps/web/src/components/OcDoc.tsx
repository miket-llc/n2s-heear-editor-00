import { useState, useRef, useEffect, useCallback } from "react";
import type { OcDetail, BpWithReviews } from "../lib/hooks";
import { useUpdateContent, useCisByOc, useDrcsByOc, useAiFeatureEnabled } from "../lib/hooks";
import { useAppStore } from "../store/app-store";
import { LineageField } from "./LineageField";
import { RegionTab } from "./RegionTab";
import { ContentBlock } from "./ContentBlock";
import { WorkflowStepsEditor, parseSteps } from "./WorkflowStepsEditor";
import { ConfigItemsTable } from "./ConfigItemsTable";
import { DrcChecklist } from "./DrcChecklist";
import { ReferencesSection } from "./ReferencesSection";
import { AiGenerateButton } from "./AiGenerateButton";
import { DocumentationTab } from "./DocumentationTab";
import { UserStoriesTab } from "./UserStoriesTab";
import { DiagramsTab } from "./DiagramsTab";

function getOcStatus(summary: OcDetail["review_summary"]): {
  label: string;
  className: string;
} {
  if (summary.total === 0)
    return { label: "PENDING REVIEW", className: "status-pending" };
  if (summary.confirmed === summary.total)
    return { label: "COMPLETE", className: "status-complete" };
  if (summary.confirmed > 0 || summary.flagged > 0)
    return { label: "IN REVIEW", className: "status-in-review" };
  return { label: "PENDING REVIEW", className: "status-pending" };
}

function getBpState(reviews: BpWithReviews["reviews"]): string {
  if (reviews.some((r) => r.state === "flagged")) return "flagged";
  if (reviews.length > 0 && reviews.every((r) => r.state === "confirmed"))
    return "confirmed";
  return "unreviewed";
}

export function OcDoc({ detail }: { detail: OcDetail }) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleValue, setTitleValue] = useState(detail.title);
  const [localTitle, setLocalTitle] = useState(detail.title);
  const [expandedBps, setExpandedBps] = useState<Set<string>>(new Set());
  const [bottomTab, setBottomTab] = useState<"region" | "docs" | "stories" | "diagrams" | null>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const updateContent = useUpdateContent();
  const setSelectedNode = useAppStore((s) => s.setSelectedNode);
  const setNavigatorMode = useAppStore((s) => s.setNavigatorMode);
  const { review_summary: rs, child_counts: cc } = detail;
  const status = getOcStatus(rs);

  // Fetch CIs and DRCs for inline BP expansion
  const { data: allCis } = useCisByOc(detail.id);
  const { data: allDrcs } = useDrcsByOc(detail.id);

  // AI generation feature flag
  const { data: aiStatus } = useAiFeatureEnabled();
  const aiEnabled = aiStatus?.enabled ?? false;

  useEffect(() => {
    setLocalTitle(detail.title);
    setTitleValue(detail.title);
  }, [detail.title]);

  useEffect(() => {
    if (editingTitle && titleInputRef.current) {
      titleInputRef.current.focus();
      titleInputRef.current.select();
    }
  }, [editingTitle]);

  const handleSaveTitle = useCallback(() => {
    const trimmed = titleValue.trim();
    if (!trimmed || trimmed === localTitle) {
      setEditingTitle(false);
      setTitleValue(localTitle);
      return;
    }
    const prev = localTitle;
    setLocalTitle(trimmed);
    setEditingTitle(false);
    updateContent.mutate(
      { entityType: "operational_capability", entityId: detail.id, fields: { title: trimmed } },
      {
        onError: () => {
          setLocalTitle(prev);
          setTitleValue(prev);
        },
      },
    );
  }, [titleValue, localTitle, detail.id, updateContent]);

  const toggleBp = (bpId: string) => {
    setExpandedBps((prev) => {
      const next = new Set(prev);
      if (next.has(bpId)) next.delete(bpId);
      else next.add(bpId);
      return next;
    });
  };

  return (
    <div className="document">
      {/* Header */}
      <div className="doc-header">
        <span className="tree-badge badge-oc">OC</span>
        {detail.external_id && <span className="doc-id">{detail.external_id}</span>}
        <span className={`oc-status ${status.className}`}>{status.label}</span>
        <div className="doc-header-actions">
          <button
            type="button"
            className="state-btn"
            onClick={() => {
              void (async () => {
                const res = await fetch("/api/export", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    scope: { type: "operational_capability", id: detail.id },
                    region: "all",
                  }),
                });
                if (!res.ok) return;
                const blob = await res.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `heear_export_oc_${detail.external_id ?? detail.id}.xlsx`;
                a.click();
                URL.revokeObjectURL(url);
              })();
            }}
          >
            Export OC
          </button>
        </div>
      </div>

      {/* Title */}
      {editingTitle ? (
        <input
          ref={titleInputRef}
          className="oc-title-input"
          title="Edit OC title"
          value={titleValue}
          onChange={(e) => setTitleValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleSaveTitle();
            if (e.key === "Escape") {
              setEditingTitle(false);
              setTitleValue(localTitle);
            }
          }}
          onBlur={handleSaveTitle}
        />
      ) : (
        <h1
          className="doc-title doc-title-editable"
          onClick={() => setEditingTitle(true)}
          role="button"
          tabIndex={0}
          aria-label={`Edit title: ${localTitle}`}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setEditingTitle(true); } }}
        >
          {localTitle}
        </h1>
      )}

      {/* Breadcrumb */}
      <div className="doc-breadcrumb-row">
        <button
          type="button"
          className="doc-breadcrumb"
          onClick={() => {
            setSelectedNode({ type: "value_stream", id: detail.vs_id });
            setNavigatorMode("hierarchy");
          }}
        >
          {detail.vs_title}
        </button>
        <span className="breadcrumb-sep">&rsaquo;</span>
        <button
          type="button"
          className="doc-breadcrumb"
          onClick={() => {
            setSelectedNode({ type: "business_capability", id: detail.bc_id });
            setNavigatorMode("hierarchy");
          }}
        >
          {detail.bc_title}
        </button>
      </div>

      {/* Lineage */}
      <div className="lineage">
        <div className="lineage-title">CAPABILITY LINEAGE</div>
        <div className="lineage-grid">
          <LineageField
            label="HEEAR 2.0"
            colorClass="heear2"
            value={detail.heear_v2_name}
            fieldName="heear_v2_name"
            entityId={detail.id}
          />
          <LineageField
            label="Product Team"
            colorClass="product"
            value={detail.product_team_name}
            fieldName="product_team_name"
            entityId={detail.id}
          />
          <LineageField
            label="EDUCAUSE"
            colorClass="educause"
            value={detail.educause_name}
            fieldName="educause_name"
            entityId={detail.id}
          />
        </div>
      </div>

      {/* Stats + Review bar */}
      <div className="stats-strip">
        <div className="stat-item">
          <div className="stat-value">{cc.business_processes}</div>
          <div className="stat-label">BPs</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">{cc.configuration_items}</div>
          <div className="stat-label">CIs</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">{cc.delivery_readiness_checkpoints}</div>
          <div className="stat-label">DRCs</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">{cc.screens_objects}</div>
          <div className="stat-label">S&amp;Os</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">
            {rs.total > 0 ? Math.round((rs.confirmed / rs.total) * 100) : 0}%
          </div>
          <div className="stat-label">Complete</div>
        </div>
      </div>

      <div className="oc-review-summary" role="region" aria-label="Review progress">
        <div className="review-bar" role="img" aria-label={`${String(rs.confirmed)} confirmed, ${String(rs.flagged)} flagged, ${String(rs.unreviewed)} unreviewed out of ${String(rs.total)} total`}>
          {rs.total > 0 && (
            <>
              <div className="review-bar-seg seg-confirmed" style={{ width: `${String(Math.round((rs.confirmed / rs.total) * 100))}%` }} />
              <div className="review-bar-seg seg-flagged" style={{ width: `${String(Math.round((rs.flagged / rs.total) * 100))}%` }} />
              <div className="review-bar-seg seg-unreviewed" style={{ width: `${String(Math.round((rs.unreviewed / rs.total) * 100))}%` }} />
            </>
          )}
        </div>
        <div className="review-legend">
          <span className="legend-item"><span className="legend-dot confirmed" aria-hidden="true" /> {rs.confirmed} confirmed</span>
          <span className="legend-item"><span className="legend-dot flagged" aria-hidden="true" /> {rs.flagged} flagged</span>
          <span className="legend-item"><span className="legend-dot unreviewed" aria-hidden="true" /> {rs.unreviewed} unreviewed</span>
        </div>
      </div>

      {/* Document body */}

      {/* OC Description */}
      {detail.description && (
        <div className="doc-section">
          <ContentBlock
            entityType="operational_capability"
            entityId={detail.id}
            fieldName="description"
            label="DESCRIPTION"
            content={detail.description}
            review={null}
          />
        </div>
      )}

      {/* Business Processes */}
      <div className="doc-section">
        <div className="doc-section-header">
          <span className="doc-section-label">BUSINESS PROCESSES</span>
          <span className="doc-section-count">{detail.business_processes.length}</span>
        </div>
        <div className="bp-list">
          {detail.business_processes.map((bp) => {
            const state = getBpState(bp.reviews);
            const isExpanded = expandedBps.has(bp.id);
            const descReview = bp.reviews.find((r) => r.field_name === "description") ?? null;
            const notesReview = bp.reviews.find((r) => r.field_name === "notes") ?? null;
            const workflowReview = bp.reviews.find((r) => r.field_name === "workflow_steps") ?? null;

            // Filter CIs and DRCs for this BP
            const bpCis = (allCis ?? []).filter((ci) => ci.business_process_id === bp.id);
            const bpDrcs = (allDrcs ?? []).filter((drc) => drc.business_process_id === bp.id);

            return (
              <div key={bp.id} className="bp-list-item">
                <div className="bp-list-row">
                  <button
                    type="button"
                    className="bp-expand-toggle"
                    onClick={() => toggleBp(bp.id)}
                    aria-expanded={isExpanded}
                    aria-label={isExpanded ? `Collapse ${bp.title}` : `Expand ${bp.title}`}
                  >
                    <svg className={`bp-chevron-icon${isExpanded ? " open" : ""}`} width="14" height="14" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                      <path d="M7 4l6 6-6 6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </button>
                  <span className={`child-state-dot ${state}`} aria-label={`Review state: ${state}`} />
                  <button
                    type="button"
                    className="bp-list-title"
                    onClick={() => {
                      setSelectedNode({ type: "business_process", id: bp.id });
                      setNavigatorMode("hierarchy");
                    }}
                  >
                    {bp.title}
                  </button>
                  <span className="bp-list-meta">
                    {bp.external_id && <span className="bp-list-id">{bp.external_id}</span>}
                    <span className="child-stat">{bp.ci_count} CI</span>
                    <span className="child-stat">{bp.drc_count} DRC</span>
                  </span>
                </div>

                {/* Collapsed preview */}
                {!isExpanded && bp.description && (
                  <div className="bp-preview">{bp.description.slice(0, 120)}{bp.description.length > 120 ? "..." : ""}</div>
                )}

                {/* Expanded inline document */}
                {isExpanded && (
                  <div className="bp-expanded">
                    {bp.description && (
                      <ContentBlock
                        entityType="business_process"
                        entityId={bp.id}
                        fieldName="description"
                        label="Description"
                        content={bp.description}
                        review={descReview}
                      />
                    )}
                    {bp.workflow_steps && (
                      <WorkflowStepsEditor
                        entityType="business_process"
                        entityId={bp.id}
                        steps={parseSteps(bp.workflow_steps)}
                        label="Workflow Steps"
                        review={workflowReview}
                      />
                    )}
                    <ConfigItemsTable cis={bpCis} />
                    <DrcChecklist drcs={bpDrcs} />
                    {aiEnabled && (
                      <AiGenerateButton
                        bpId={bp.id}
                        bpTitle={bp.title}
                        existingCiCount={bpCis.length}
                        existingDrcCount={bpDrcs.length}
                      />
                    )}
                    {bp.notes && (
                      <ContentBlock
                        entityType="business_process"
                        entityId={bp.id}
                        fieldName="notes"
                        label="Notes"
                        content={bp.notes}
                        review={notesReview}
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {detail.business_processes.length === 0 && (
            <div className="tab-placeholder">No business processes under this OC.</div>
          )}
        </div>
      </div>

      {/* References */}
      <ReferencesSection entityType="operational_capability" entityId={detail.id} />

      {/* Bottom tabs: Region, Documentation, Stories, Diagrams */}
      <div className="doc-bottom-tabs">
        <div className="doc-bottom-tab-bar">
          {(["region", "docs", "stories", "diagrams"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              className={`doc-bottom-tab${bottomTab === tab ? " active" : ""}`}
              onClick={() => setBottomTab(bottomTab === tab ? null : tab)}
            >
              {tab === "region" ? "Region" : tab === "docs" ? "Documentation" : tab === "stories" ? "Stories" : "Diagrams"}
            </button>
          ))}
        </div>
        {bottomTab === "region" && (
          <RegionTab
            entityType="operational_capability"
            entityId={detail.id}
            canonicalTitle={localTitle}
            canonicalDescription={detail.description}
          />
        )}
        {bottomTab === "docs" && (
          <DocumentationTab entityType="operational_capability" entityId={detail.id} />
        )}
        {bottomTab === "stories" && (
          <UserStoriesTab entityType="operational_capability" entityId={detail.id} />
        )}
        {bottomTab === "diagrams" && (
          <DiagramsTab entityType="operational_capability" entityId={detail.id} />
        )}
      </div>
    </div>
  );
}

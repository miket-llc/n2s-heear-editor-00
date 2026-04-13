import { useState, useRef, useEffect, useCallback, useMemo } from "react";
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
import { HistoryTab } from "./HistoryTab";
import { AddNodeRow } from "./AddNodeRow";
import { DeleteNodeButton } from "./DeleteNodeButton";
import { DocTabs, DocTabPanel } from "./doc/DocTabs";
import { useActiveTab } from "./doc/useActiveTab";

function getOcStatus(summary: OcDetail["review_summary"]): {
  label: string;
  className: string;
} {
  // Map to the 4-state readiness model: DRAFT → IN REVIEW → REVIEWED → BLESSED
  if (summary.total === 0)
    return { label: "DRAFT", className: "readiness-badge-draft" };
  if (summary.confirmed === summary.total)
    return { label: "REVIEWED", className: "readiness-badge-reviewed" };
  if (summary.confirmed > 0 || summary.flagged > 0)
    return { label: "IN REVIEW", className: "readiness-badge-in-review" };
  return { label: "DRAFT", className: "readiness-badge-draft" };
}

function getBpState(reviews: BpWithReviews["reviews"]): string {
  if (reviews.some((r) => r.state === "flagged")) return "flagged";
  if (reviews.length > 0 && reviews.every((r) => r.state === "confirmed"))
    return "confirmed";
  return "unreviewed";
}

interface SectionInfo {
  id: string;
  letter: string;
  label: string;
  confirmed: number;
  flagged: number;
  total: number;
}

function scrollToSection(sectionId: string) {
  const el = document.getElementById(`section-${sectionId}`);
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

function SectionReviewBar({ detail }: { detail: OcDetail }) {
  // Build all 11 sections (A-K)
  let descConfirmed = 0, descFlagged = 0, descTotal = 0;
  let wfConfirmed = 0, wfFlagged = 0, wfTotal = 0;
  let ciConfirmed = 0, ciFlagged = 0, ciTotal = 0;
  let drcConfirmed = 0, drcFlagged = 0, drcTotal = 0;
  let notesConfirmed = 0, notesFlagged = 0, notesTotal = 0;

  for (const bp of detail.business_processes) {
    for (const r of bp.reviews) {
      const field = r.field_name;
      if (field === "description") {
        descTotal++; if (r.state === "confirmed") descConfirmed++; if (r.state === "flagged") descFlagged++;
      } else if (field === "workflow_steps") {
        wfTotal++; if (r.state === "confirmed") wfConfirmed++; if (r.state === "flagged") wfFlagged++;
      } else if (field === "notes") {
        notesTotal++; if (r.state === "confirmed") notesConfirmed++; if (r.state === "flagged") notesFlagged++;
      }
    }
    ciTotal += bp.ci_count;
    drcTotal += bp.drc_count;
  }

  // Approximate CI/DRC review counts from the aggregate
  const fieldReviewedConfirmed = descConfirmed + wfConfirmed + notesConfirmed;
  const fieldReviewedFlagged = descFlagged + wfFlagged + notesFlagged;
  const remainingConfirmed = Math.max(0, detail.review_summary.confirmed - fieldReviewedConfirmed);
  const remainingFlagged = Math.max(0, detail.review_summary.flagged - fieldReviewedFlagged);
  const ciRatio = ciTotal > 0 && (ciTotal + drcTotal) > 0 ? ciTotal / (ciTotal + drcTotal) : 0.5;
  ciConfirmed = Math.round(remainingConfirmed * ciRatio);
  ciFlagged = Math.round(remainingFlagged * ciRatio);
  drcConfirmed = remainingConfirmed - ciConfirmed;
  drcFlagged = remainingFlagged - ciFlagged;

  const sections: SectionInfo[] = [
    { id: "oc-desc", letter: "A", label: "OC Description", confirmed: 0, flagged: 0, total: detail.description ? 1 : 0 },
    { id: "bp-desc", letter: "B", label: "BP Descriptions", confirmed: descConfirmed, flagged: descFlagged, total: descTotal },
    { id: "bp-wf", letter: "C", label: "Workflow Steps", confirmed: wfConfirmed, flagged: wfFlagged, total: wfTotal },
    { id: "bp-ci", letter: "D", label: "Configuration Items", confirmed: ciConfirmed, flagged: ciFlagged, total: ciTotal },
    { id: "bp-drc", letter: "E", label: "DRC Checkpoints", confirmed: drcConfirmed, flagged: drcFlagged, total: drcTotal },
    { id: "bp-notes", letter: "F", label: "BP Notes", confirmed: notesConfirmed, flagged: notesFlagged, total: notesTotal },
    { id: "lineage", letter: "G", label: "Capability Lineage", confirmed: detail.heear_v2_name ? 1 : 0, flagged: 0, total: 1 },
    { id: "so", letter: "H", label: "Screens & Objects", confirmed: 0, flagged: 0, total: detail.child_counts.screens_objects },
    { id: "ip", letter: "I", label: "Integration Points", confirmed: 0, flagged: 0, total: detail.child_counts.integration_points },
    { id: "test-cases", letter: "J", label: "Test Cases", confirmed: 0, flagged: 0, total: 0 },
    { id: "docs", letter: "K", label: "Documentation", confirmed: 0, flagged: 0, total: 0 },
  ];

  return (
    <div className="section-review-bar" role="region" aria-label="Section review progress">
      <div className="section-segments">
        {sections.map((sec) => {
          let segClass = "seg-empty";
          if (sec.total > 0) {
            segClass = "seg-untouched";
            if (sec.flagged > 0) segClass = "seg-flagged";
            else if (sec.confirmed === sec.total) segClass = "seg-complete";
            else if (sec.confirmed > 0) segClass = "seg-partial";
          }

          return (
            <button
              key={sec.id}
              type="button"
              className={`section-segment ${segClass}`}
              aria-label={`Section ${sec.letter}: ${sec.label}. ${String(sec.confirmed)} of ${String(sec.total)} reviewed${sec.flagged > 0 ? `, ${String(sec.flagged)} flagged` : ""}`}
              title={`Section ${sec.letter}: ${sec.label} — ${String(sec.confirmed)} of ${String(sec.total)} reviewed${sec.flagged > 0 ? `, ${String(sec.flagged)} flagged` : ""}`}
              onClick={() => scrollToSection(sec.id)}
            >
              <span className="section-segment-label">{sec.letter}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface OcDocFocusedField {
  entity_type: "business_process" | "configuration_item" | "delivery_readiness_checkpoint";
  entity_id: string;
  field_name: string;
}

interface OcDocProps {
  detail: OcDetail;
  /**
   * R-05 — Review Workspace forces specific BPs expanded so the cursor
   * can enter a collapsed BP's fields without a separate "expand"
   * gesture. Unioned with the local toggle state so manual expansion
   * still works in parallel.
   */
  forceExpandedBpIds?: Set<string>;
  /**
   * R-05 — The field the Review Workspace cursor is currently on.
   * Threaded down to ContentBlock to render the focus ring. Default
   * null is the Explore-mode behavior (no ring, nothing forced).
   */
  focusedField?: OcDocFocusedField | null;
}

const OC_TAB_IDS = ["overview", "docs", "work", "region", "history"] as const;

export function OcDoc({ detail, forceExpandedBpIds, focusedField }: OcDocProps) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleValue, setTitleValue] = useState(detail.title);
  const [localTitle, setLocalTitle] = useState(detail.title);
  const [expandedBps, setExpandedBps] = useState<Set<string>>(new Set());
  const [storedActiveTab, setActiveTab] = useActiveTab(
    "operational_capability",
    detail.id,
    "overview",
    OC_TAB_IDS,
  );
  const titleInputRef = useRef<HTMLInputElement>(null);
  const updateContent = useUpdateContent();
  const setSelectedNode = useAppStore((s) => s.setSelectedNode);
  const setNavigatorMode = useAppStore((s) => s.setNavigatorMode);
  const { review_summary: rs, child_counts: cc } = detail;
  const status = getOcStatus(rs);

  // R-05 escape hatch: when the Review Workspace is driving the doc,
  // force Overview so the BP list (and its expanded content) is reachable
  // by the keyboard cursor regardless of the user's persisted tab choice.
  const reviewActive =
    (forceExpandedBpIds && forceExpandedBpIds.size > 0) || focusedField != null;
  const activeTab = reviewActive ? "overview" : storedActiveTab;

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

  const tabs = useMemo(
    () => [
      { id: "overview", label: "Overview", count: detail.business_processes.length },
      { id: "docs", label: "Docs & Media" },
      { id: "work", label: "Work" },
      { id: "region", label: "Region" },
      { id: "history", label: "History" },
    ],
    [detail.business_processes.length],
  );

  return (
    <div className="document">
      {/* Breadcrumb — contextual "you are here" above everything */}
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

      {/* Header: dominant readiness state badge + slug */}
      <div className="doc-header-dominant">
        <span className={`oc-readiness-badge ${status.className}`}>{status.label}</span>
        {detail.external_id && <span className="doc-id">{detail.external_id}</span>}
      </div>

      {/* Title + export action */}
      <div className="doc-title-row">
        {editingTitle ? (
          <input
            ref={titleInputRef}
            className="oc-title-input"
            title="Edit OC title"
            aria-label="Edit OC title"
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
          <button
            type="button"
            className="doc-title doc-title-editable"
            aria-label={`Edit title: ${localTitle}`}
            onClick={() => setEditingTitle(true)}
          >
            {localTitle}
          </button>
        )}
        <button
          type="button"
          className="state-btn doc-export-btn"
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

      {/* Lineage */}
      <div id="section-lineage" className="lineage">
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

      <SectionReviewBar detail={detail} />
      <div className="review-legend-secondary">
        <span className="legend-item"><span className="legend-dot confirmed" aria-hidden="true" /> {rs.confirmed} confirmed</span>
        <span className="legend-item"><span className="legend-dot flagged" aria-hidden="true" /> {rs.flagged} flagged</span>
        <span className="legend-item"><span className="legend-dot unreviewed" aria-hidden="true" /> {rs.unreviewed} unreviewed</span>
      </div>

      <DocTabs
        tabs={tabs}
        activeId={activeTab}
        onChange={setActiveTab}
        ariaLabel="Operational capability views"
      />

      <DocTabPanel tabId="overview" activeId={activeTab}>
        {/* OC Description */}
        {detail.description && (
          <div id="section-oc-desc" className="doc-section">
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
        <div id="section-bp-desc" className="doc-section">
          <div className="doc-section-header">
            <span className="doc-section-label">BUSINESS PROCESSES</span>
            <span className="doc-section-count">{detail.business_processes.length}</span>
          </div>
          <div className="bp-list">
            {detail.business_processes.map((bp) => {
              const state = getBpState(bp.reviews);
              const isExpanded = expandedBps.has(bp.id) || (forceExpandedBpIds?.has(bp.id) ?? false);
              const descReview = bp.reviews.find((r) => r.field_name === "description") ?? null;
              const notesReview = bp.reviews.find((r) => r.field_name === "notes") ?? null;
              const workflowReview = bp.reviews.find((r) => r.field_name === "workflow_steps") ?? null;
              const isFocusedOnBp = (field: string) =>
                focusedField?.entity_type === "business_process" &&
                focusedField.entity_id === bp.id &&
                focusedField.field_name === field;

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
                      <DeleteNodeButton type="bp" id={bp.id} label={bp.title} />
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
                          isFocused={isFocusedOnBp("description")}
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
                      <ConfigItemsTable cis={bpCis} bpId={bp.id} />
                      <DrcChecklist drcs={bpDrcs} bpId={bp.id} />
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
                          isFocused={isFocusedOnBp("notes")}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {detail.business_processes.length === 0 && (
              <div className="tab-placeholder tab-placeholder--compact">No business processes under this OC.</div>
            )}
            <AddNodeRow
              type="bp"
              label="Add Business Process"
              parentFields={{ operational_capability_id: detail.id }}
              titlePlaceholder="New business process title…"
            />
          </div>
        </div>
      </DocTabPanel>

      <DocTabPanel tabId="docs" activeId={activeTab}>
        <DocumentationTab entityType="operational_capability" entityId={detail.id} />
        <DiagramsTab entityType="operational_capability" entityId={detail.id} />
        <ReferencesSection entityType="operational_capability" entityId={detail.id} />
      </DocTabPanel>

      <DocTabPanel tabId="work" activeId={activeTab}>
        <UserStoriesTab entityType="operational_capability" entityId={detail.id} />
      </DocTabPanel>

      <DocTabPanel tabId="region" activeId={activeTab}>
        <RegionTab
          entityType="operational_capability"
          entityId={detail.id}
          canonicalTitle={localTitle}
          canonicalDescription={detail.description}
        />
      </DocTabPanel>

      <DocTabPanel tabId="history" activeId={activeTab}>
        <HistoryTab entityType="operational_capability" entityId={detail.id} />
      </DocTabPanel>
    </div>
  );
}

import { useState, useRef, useEffect, useCallback } from "react";
import type { OcDetail } from "../lib/hooks";
import { useUpdateContent } from "../lib/hooks";
import { ContentBlock } from "./ContentBlock";
import { BpChildrenTab } from "./BpChildrenTab";
import { ConfigTab } from "./ConfigTab";
import { DrcTab } from "./DrcTab";

type Tab = "description" | "children" | "drcs" | "config";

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

export function OcEditor({ detail }: { detail: OcDetail }) {
  const [activeTab, setActiveTab] = useState<Tab>("description");
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleValue, setTitleValue] = useState(detail.title);
  const [localTitle, setLocalTitle] = useState(detail.title);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const updateContent = useUpdateContent();
  const { review_summary: rs, child_counts: cc } = detail;
  const status = getOcStatus(rs);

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

  // Compute tab state dots from BP reviews
  const descReviews = detail.business_processes.flatMap((bp) =>
    bp.reviews.filter((r) => r.field_name === "description"),
  );
  const descState = descReviews.some((r) => r.state === "flagged")
    ? "flagged"
    : descReviews.length > 0 && descReviews.every((r) => r.state === "confirmed")
      ? "confirmed"
      : "unreviewed";

  const childReviews = detail.business_processes.flatMap((bp) => bp.reviews);
  const childrenState = childReviews.some((r) => r.state === "flagged")
    ? "flagged"
    : childReviews.length > 0 && childReviews.every((r) => r.state === "confirmed")
      ? "confirmed"
      : "unreviewed";

  const tabs: { key: Tab; label: string; count?: number; state: string }[] = [
    { key: "description", label: "Description", state: descState },
    {
      key: "children",
      label: "Children",
      count: cc.business_processes,
      state: childrenState,
    },
    { key: "drcs", label: "DRCs", count: cc.delivery_readiness_checkpoints, state: "unreviewed" },
    { key: "config", label: "Config", count: cc.configuration_items, state: "unreviewed" },
  ];

  return (
    <div className="oc-editor">
      {/* Header */}
      <div className="oc-header">
        <div className="oc-header-top">
          {detail.external_id && (
            <span className="oc-id">{detail.external_id}</span>
          )}
          <span className={`oc-status ${status.className}`}>{status.label}</span>
          <div className="oc-header-actions">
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
            className="oc-title oc-title-editable"
            aria-label={`Edit title: ${localTitle}`}
            onClick={() => setEditingTitle(true)}
          >
            {localTitle}
          </button>
        )}

        {/* Review progress bar */}
        <div className="oc-review-summary">
          <div className="review-bar">
            {rs.total > 0 && (
              <>
                <div
                  className="review-bar-seg seg-confirmed"
                  style={{ width: `${String(Math.round((rs.confirmed / rs.total) * 100))}%` }}
                />
                <div
                  className="review-bar-seg seg-flagged"
                  style={{ width: `${String(Math.round((rs.flagged / rs.total) * 100))}%` }}
                />
                <div
                  className="review-bar-seg seg-unreviewed"
                  style={{ width: `${String(Math.round((rs.unreviewed / rs.total) * 100))}%` }}
                />
              </>
            )}
          </div>
          <div className="review-legend">
            <span className="legend-item">
              <span className="legend-dot confirmed" /> {rs.confirmed} confirmed
            </span>
            <span className="legend-item">
              <span className="legend-dot flagged" /> {rs.flagged} flagged
            </span>
            <span className="legend-item">
              <span className="legend-dot unreviewed" /> {rs.unreviewed} unreviewed
            </span>
          </div>
        </div>
      </div>

      {/* Lineage bar */}
      <div className="lineage">
        <div className="lineage-title">
          CAPABILITY LINEAGE
        </div>
        <div className="lineage-grid">
          <div className="lineage-item">
            <div className="lineage-label heear2">
              <span className="lineage-dot heear2" />
              HEEAR 2.0
            </div>
            <div className="lineage-value">
              {detail.heear_v2_name ?? "\u2014"}
            </div>
          </div>
          <div className="lineage-item">
            <div className="lineage-label product">
              <span className="lineage-dot product" />
              Product Team
            </div>
            <div className="lineage-value">
              {detail.product_team_name ?? "\u2014"}
            </div>
          </div>
          <div className="lineage-item">
            <div className="lineage-label educause">
              <span className="lineage-dot educause" />
              EDUCAUSE
            </div>
            <div className="lineage-value">
              {detail.educause_name ?? "\u2014"}
            </div>
          </div>
        </div>
      </div>

      {/* Stats strip */}
      <div className="stats-strip">
        <div className="stat-item">
          <div className="stat-value">{cc.business_processes}</div>
          <div className="stat-label">Business Processes</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">{cc.configuration_items}</div>
          <div className="stat-label">Config Items</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">{cc.delivery_readiness_checkpoints}</div>
          <div className="stat-label">DRC Checkpoints</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">{cc.screens_objects}</div>
          <div className="stat-label">Screens &amp; Objects</div>
        </div>
        <div className="stat-item">
          <div className="quality-bar-container">
            <div className="stat-value">
              {rs.total > 0 ? Math.round((rs.confirmed / rs.total) * 100) : 0}%
            </div>
          </div>
          <div className="stat-label">Completeness</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="editor-tabs" role="tablist" aria-label="Operational capability sections">
        {tabs.map((tab) => (
          <button
            type="button"
            key={tab.key}
            className={`tab${activeTab === tab.key ? " active" : ""}`}
            id={`oc-editor-tab-${tab.key}`}
            role="tab"
            aria-selected={activeTab === tab.key}
            aria-controls={`oc-editor-panel-${tab.key}`}
            tabIndex={activeTab === tab.key ? 0 : -1}
            onClick={() => setActiveTab(tab.key)}
          >
            <span className={`tab-state ${tab.state}`} />
            {tab.label}
            {tab.count !== undefined && (
              <span className="tab-count">{tab.count}</span>
            )}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div
        className="tab-content"
        id={`oc-editor-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`oc-editor-tab-${activeTab}`}
      >
        {activeTab === "description" && (
          <DescriptionTab detail={detail} />
        )}
        {activeTab === "children" && (
          <BpChildrenTab bps={detail.business_processes} />
        )}
        {activeTab === "drcs" && (
          <DrcTab ocId={detail.id} />
        )}
        {activeTab === "config" && (
          <ConfigTab ocId={detail.id} />
        )}
      </div>
    </div>
  );
}

function DescriptionTab({ detail }: { detail: OcDetail }) {
  // Show OC-level description and the first few BP descriptions
  return (
    <div>
      {detail.description && (
        <ContentBlock
          entityType="operational_capability"
          entityId={detail.id}
          fieldName="description"
          label="OC Description"
          content={detail.description}
          review={null}
        />
      )}
      {detail.business_processes.slice(0, 5).map((bp) => {
        const descReview = bp.reviews.find((r) => r.field_name === "description") ?? null;
        const notesReview = bp.reviews.find((r) => r.field_name === "notes") ?? null;
        return (
          <div key={bp.id}>
            {bp.description && (
              <ContentBlock
                entityType="business_process"
                entityId={bp.id}
                fieldName="description"
                label={`${bp.title} — Description`}
                content={bp.description}
                review={descReview}
              />
            )}
            {bp.notes && (
              <ContentBlock
                entityType="business_process"
                entityId={bp.id}
                fieldName="notes"
                label={`${bp.title} — Notes`}
                content={bp.notes}
                review={notesReview}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

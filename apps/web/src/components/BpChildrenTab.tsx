import { useState } from "react";
import type { BpWithReviews } from "../lib/hooks";
import { ContentBlock } from "./ContentBlock";
import { WorkflowStepsEditor, parseSteps } from "./WorkflowStepsEditor";

interface Props {
  bps: BpWithReviews[];
}

function getBpState(reviews: BpWithReviews["reviews"]): string {
  if (reviews.some((r) => r.state === "flagged")) return "flagged";
  if (reviews.length > 0 && reviews.every((r) => r.state === "confirmed"))
    return "confirmed";
  return "unreviewed";
}

export function BpChildrenTab({ bps }: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Group by group_label
  const grouped = new Map<string | null, BpWithReviews[]>();
  for (const bp of bps) {
    const key = bp.group_label;
    const arr = grouped.get(key);
    if (arr) arr.push(bp);
    else grouped.set(key, [bp]);
  }

  return (
    <div className="children-section">
      {Array.from(grouped.entries()).map(([label, items]) => (
        <div key={label ?? "__ungrouped"}>
          {label && <div className="children-group-label">{label}</div>}
          {items.map((bp) => {
            const state = getBpState(bp.reviews);
            const isExpanded = expandedId === bp.id;

            return (
              <div key={bp.id}>
                <button
                  type="button"
                  className={`child-row child-${state}`}
                  onClick={() => setExpandedId(isExpanded ? null : bp.id)}
                >
                  <span className="child-id">{bp.external_id ?? ""}</span>
                  <span className="child-title">{bp.title}</span>
                  {bp.group_label && (
                    <span className="child-group-badge">{bp.group_label}</span>
                  )}
                  <span className="child-meta">
                    <span className="child-stat">{bp.ci_count} CI</span>
                    <span className="child-stat">{bp.drc_count} DRC</span>
                    <span className={`child-state-dot ${state}`} />
                  </span>
                </button>

                {isExpanded && (
                  <div className="child-expanded">
                    {bp.description && (
                      <ContentBlock
                        entityType="business_process"
                        entityId={bp.id}
                        fieldName="description"
                        label="Description"
                        content={bp.description}
                        review={bp.reviews.find((r) => r.field_name === "description") ?? null}
                      />
                    )}
                    {bp.workflow_steps && (
                      <WorkflowStepsEditor
                        entityType="business_process"
                        entityId={bp.id}
                        steps={parseSteps(bp.workflow_steps)}
                        label="Workflow Steps"
                        review={bp.reviews.find((r) => r.field_name === "workflow_steps") ?? null}
                      />
                    )}
                    {bp.notes && (
                      <ContentBlock
                        entityType="business_process"
                        entityId={bp.id}
                        fieldName="notes"
                        label="Notes"
                        content={bp.notes}
                        review={bp.reviews.find((r) => r.field_name === "notes") ?? null}
                      />
                    )}
                    {!bp.description && !bp.workflow_steps && !bp.notes && (
                      <div className="tab-placeholder">No reviewable content for this BP.</div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
      {bps.length === 0 && (
        <div className="tab-placeholder">No business processes under this OC.</div>
      )}
    </div>
  );
}

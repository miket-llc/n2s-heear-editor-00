import type { DrcWithReviews } from "../lib/hooks";
import { ContentBlock } from "./ContentBlock";
import { AddNodeRow } from "./AddNodeRow";
import { DeleteNodeButton } from "./DeleteNodeButton";

interface Props {
  drcs: DrcWithReviews[];
  /** When provided, renders the "+ Add DRC" affordance and per-row Delete. */
  bpId?: string;
}

function getAggState(reviews: DrcWithReviews["reviews"]): string {
  if (reviews.some((r) => r.state === "flagged")) return "flagged";
  if (reviews.length > 0 && reviews.every((r) => r.state === "confirmed")) return "confirmed";
  return "unreviewed";
}

export function DrcChecklist({ drcs, bpId }: Props) {
  if (drcs.length === 0) {
    return (
      <div className="doc-section">
        <div className="doc-section-header">
          <span className="doc-section-label">DELIVERY READINESS CHECKPOINTS</span>
          <span className="doc-section-count">0</span>
        </div>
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
      <div className="doc-section-header">
        <span className="doc-section-label">DELIVERY READINESS CHECKPOINTS</span>
        <span className="doc-section-count">{drcs.length}</span>
      </div>
      <div className="drc-checklist">
        {drcs.map((drc) => {
          const state = getAggState(drc.reviews);
          const questionReview = drc.reviews.find((r) => r.field_name === "checkpoint_question") ?? null;
          const hintReview = drc.reviews.find((r) => r.field_name === "remediation_hint") ?? null;

          return (
            <div key={drc.id} className={`drc-item state-border-${state}`}>
              <div className="drc-item-header">
                <input
                  type="checkbox"
                  className="drc-checkbox-input"
                  checked={state === "confirmed"}
                  readOnly
                  aria-label={`${drc.title} — ${state}`}
                />
                {drc.external_id && (
                  <span className="drc-item-id">{drc.external_id}</span>
                )}
                <span className="drc-item-title">{drc.title}</span>
                {bpId && (
                  <span className="drc-item-actions">
                    <DeleteNodeButton type="drc" id={drc.id} label={drc.title} />
                  </span>
                )}
              </div>
              {drc.checkpoint_question && (
                <ContentBlock
                  entityType="delivery_readiness_checkpoint"
                  entityId={drc.id}
                  fieldName="checkpoint_question"
                  label="Checkpoint Question"
                  content={drc.checkpoint_question}
                  review={questionReview}
                />
              )}
              {drc.remediation_hint && (
                <div className="drc-remediation">
                  <ContentBlock
                    entityType="delivery_readiness_checkpoint"
                    entityId={drc.id}
                    fieldName="remediation_hint"
                    label="Remediation"
                    content={drc.remediation_hint}
                    review={hintReview}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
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

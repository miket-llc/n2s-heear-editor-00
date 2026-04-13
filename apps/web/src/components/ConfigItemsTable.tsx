import type { CiWithReviews } from "../lib/hooks";
import { ContentBlock } from "./ContentBlock";
import { AddNodeRow } from "./AddNodeRow";
import { DeleteNodeButton } from "./DeleteNodeButton";

interface Props {
  cis: CiWithReviews[];
  /** When provided, renders the "+ Add CI" affordance and per-row Delete. */
  bpId?: string;
}

function getAggState(reviews: CiWithReviews["reviews"]): string {
  if (reviews.some((r) => r.state === "flagged")) return "flagged";
  if (reviews.length > 0 && reviews.every((r) => r.state === "confirmed")) return "confirmed";
  return "unreviewed";
}

export function ConfigItemsTable({ cis, bpId }: Props) {
  if (cis.length === 0) {
    return (
      <div className="doc-section">
        <div className="doc-section-header">
          <span className="doc-section-label">CONFIGURATION ITEMS</span>
          <span className="doc-section-count">0</span>
        </div>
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
      <div className="doc-section-header">
        <span className="doc-section-label">CONFIGURATION ITEMS</span>
        <span className="doc-section-count">{cis.length}</span>
      </div>
      <div className="ci-table-wrapper">
        {cis.map((ci) => {
          const state = getAggState(ci.reviews);
          const configObjReview = ci.reviews.find((r) => r.field_name === "configuration_object") ?? null;
          const notesReview = ci.reviews.find((r) => r.field_name === "notes") ?? null;

          return (
            <div key={ci.id} className={`ci-row state-border-${state}`}>
              <div className="ci-row-header">
                <span className="ci-row-title">{ci.title}</span>
                {ci.product_labels?.map((label) => (
                  <span key={label} className="ci-product-badge">{label}</span>
                ))}
                {ci.external_id && (
                  <span className="ci-row-id">{ci.external_id}</span>
                )}
                {bpId && (
                  <span className="ci-row-actions">
                    <DeleteNodeButton type="ci" id={ci.id} label={ci.title} />
                  </span>
                )}
              </div>
              {ci.configuration_object && (
                <ContentBlock
                  entityType="configuration_item"
                  entityId={ci.id}
                  fieldName="configuration_object"
                  label="Configuration Object"
                  content={ci.configuration_object}
                  review={configObjReview}
                />
              )}
              {ci.notes && (
                <ContentBlock
                  entityType="configuration_item"
                  entityId={ci.id}
                  fieldName="notes"
                  label="Notes"
                  content={ci.notes}
                  review={notesReview}
                />
              )}
            </div>
          );
        })}
      </div>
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

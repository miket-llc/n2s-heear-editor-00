import { useDrcsByOc } from "../lib/hooks";
import { ContentBlock } from "./ContentBlock";

interface Props {
  ocId: string;
}

export function DrcTab({ ocId }: Props) {
  const { data: drcs, isLoading } = useDrcsByOc(ocId);

  if (isLoading) {
    return <div className="tab-placeholder">Loading delivery readiness checkpoints...</div>;
  }

  if (!drcs || drcs.length === 0) {
    return <div className="tab-placeholder">No DRCs under this OC.</div>;
  }

  // Group by BP
  const grouped = new Map<string, typeof drcs>();
  for (const drc of drcs) {
    const key = drc.bp_title;
    const arr = grouped.get(key);
    if (arr) arr.push(drc);
    else grouped.set(key, [drc]);
  }

  return (
    <div className="drc-section">
      {Array.from(grouped.entries()).map(([bpTitle, items]) => (
        <div key={bpTitle}>
          <div className="children-group-label">{bpTitle}</div>
          {items.map((drc) => {
            const questionReview = drc.reviews.find((r) => r.field_name === "checkpoint_question") ?? null;
            const hintReview = drc.reviews.find((r) => r.field_name === "remediation_hint") ?? null;
            return (
              <div key={drc.id} className="drc-card">
                <div className="drc-card-title">{drc.title}</div>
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
                  <ContentBlock
                    entityType="delivery_readiness_checkpoint"
                    entityId={drc.id}
                    fieldName="remediation_hint"
                    label="Remediation Hint"
                    content={drc.remediation_hint}
                    review={hintReview}
                  />
                )}
                {!drc.checkpoint_question && !drc.remediation_hint && (
                  <div className="tab-placeholder">No editable content for this DRC.</div>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

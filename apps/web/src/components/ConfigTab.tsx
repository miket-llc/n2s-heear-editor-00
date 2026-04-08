import { useCisByOc } from "../lib/hooks";
import { ContentBlock } from "./ContentBlock";

interface Props {
  ocId: string;
}

export function ConfigTab({ ocId }: Props) {
  const { data: cis, isLoading } = useCisByOc(ocId);

  if (isLoading) {
    return <div className="tab-placeholder">Loading configuration items...</div>;
  }

  if (!cis || cis.length === 0) {
    return <div className="tab-placeholder">No configuration items under this OC.</div>;
  }

  // Group by BP
  const grouped = new Map<string, typeof cis>();
  for (const ci of cis) {
    const key = ci.bp_title;
    const arr = grouped.get(key);
    if (arr) arr.push(ci);
    else grouped.set(key, [ci]);
  }

  return (
    <div className="config-section">
      {Array.from(grouped.entries()).map(([bpTitle, items]) => (
        <div key={bpTitle}>
          <div className="children-group-label">{bpTitle}</div>
          {items.map((ci) => {
            const notesReview = ci.reviews.find((r) => r.field_name === "notes") ?? null;
            const configObjReview = ci.reviews.find((r) => r.field_name === "configuration_object") ?? null;
            return (
              <div key={ci.id} className="ci-card">
                <div className="ci-card-title">{ci.title}</div>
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
                {!ci.configuration_object && !ci.notes && (
                  <div className="tab-placeholder">No editable content for this CI.</div>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

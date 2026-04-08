import { useVsDocument } from "../lib/hooks";
import { ChildrenList } from "./ChildrenList";
import { ReferencesSection } from "./ReferencesSection";

interface Props {
  id: string;
}

export function ValueStreamDoc({ id }: Props) {
  const { data: doc, isLoading, error } = useVsDocument(id);

  if (isLoading) {
    return <div className="editor-empty"><div className="editor-empty-hint">Loading...</div></div>;
  }
  if (error || !doc) {
    return <div className="editor-empty"><div className="editor-empty-hint">Failed to load value stream.</div></div>;
  }

  return (
    <div className="document">
      <div className="doc-header">
        <span className="tree-badge badge-vs">VS</span>
        {doc.external_id && <span className="doc-id">{doc.external_id}</span>}
      </div>
      <h1 className="doc-title">{doc.title}</h1>

      {doc.description && (
        <div className="doc-section">
          <div className="doc-section-label">DESCRIPTION</div>
          <div className="doc-content-text">{doc.description}</div>
        </div>
      )}

      <ChildrenList
        label="BUSINESS CAPABILITIES"
        count={doc.business_capabilities.length}
        children={doc.business_capabilities.map((bc) => ({
          id: bc.id,
          external_id: bc.external_id,
          title: bc.title,
          count: bc.oc_count,
          countLabel: "OCs",
          completeness_pct: bc.completeness_pct,
          targetType: "business_capability" as const,
        }))}
      />

      <ReferencesSection entityType="value_stream" entityId={doc.id} />
    </div>
  );
}

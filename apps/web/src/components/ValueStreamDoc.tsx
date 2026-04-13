import { useState } from "react";
import { useVsDocument } from "../lib/hooks";
import { ChildrenList } from "./ChildrenList";
import { ReferencesSection } from "./ReferencesSection";
import { DocumentationTab } from "./DocumentationTab";
import { HistoryTab } from "./HistoryTab";
import { DiagramsTab } from "./DiagramsTab";

interface Props {
  id: string;
}

export function ValueStreamDoc({ id }: Props) {
  const { data: doc, isLoading, error } = useVsDocument(id);
  const [bottomTab, setBottomTab] = useState<"docs" | "diagrams" | "history" | null>(null);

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

      <div className="doc-bottom-tabs">
        <div className="doc-bottom-tab-bar">
          {(["docs", "diagrams", "history"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              className={`doc-bottom-tab${bottomTab === tab ? " active" : ""}`}
              onClick={() => setBottomTab(bottomTab === tab ? null : tab)}
            >
              {tab === "docs" ? "Documentation" : tab === "diagrams" ? "Diagrams" : "History"}
            </button>
          ))}
        </div>
        {bottomTab === "docs" && (
          <DocumentationTab entityType="value_stream" entityId={doc.id} />
        )}
        {bottomTab === "diagrams" && (
          <DiagramsTab entityType="value_stream" entityId={doc.id} />
        )}
        {bottomTab === "history" && (
          <HistoryTab entityType="value_stream" entityId={doc.id} />
        )}
      </div>
    </div>
  );
}

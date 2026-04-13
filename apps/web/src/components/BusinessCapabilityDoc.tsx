import { useState } from "react";
import { useBcDocument } from "../lib/hooks";
import { useAppStore } from "../store/app-store";
import { ChildrenList } from "./ChildrenList";
import { ReferencesSection } from "./ReferencesSection";
import { DocumentationTab } from "./DocumentationTab";
import { HistoryTab } from "./HistoryTab";
import { DiagramsTab } from "./DiagramsTab";

interface Props {
  id: string;
}

export function BusinessCapabilityDoc({ id }: Props) {
  const { data: doc, isLoading, error } = useBcDocument(id);
  const setSelectedNode = useAppStore((s) => s.setSelectedNode);
  const setNavigatorMode = useAppStore((s) => s.setNavigatorMode);
  const [bottomTab, setBottomTab] = useState<"docs" | "diagrams" | "history" | null>(null);

  if (isLoading) {
    return <div className="editor-empty"><div className="editor-empty-hint">Loading...</div></div>;
  }
  if (error || !doc) {
    return <div className="editor-empty"><div className="editor-empty-hint">Failed to load business capability.</div></div>;
  }

  return (
    <div className="document">
      <div className="doc-header">
        <span className="tree-badge badge-bc">BC</span>
        {doc.external_id && <span className="doc-id">{doc.external_id}</span>}
      </div>
      <h1 className="doc-title">{doc.title}</h1>
      <button
        type="button"
        className="doc-breadcrumb"
        onClick={() => {
          setSelectedNode({ type: "value_stream", id: doc.vs_id });
          setNavigatorMode("hierarchy");
        }}
      >
        {doc.vs_title}
      </button>

      {doc.description && (
        <div className="doc-section">
          <div className="doc-section-label">DESCRIPTION</div>
          <div className="doc-content-text">{doc.description}</div>
        </div>
      )}

      <ChildrenList
        label="OPERATIONAL CAPABILITIES"
        count={doc.operational_capabilities.length}
        children={doc.operational_capabilities.map((oc) => ({
          id: oc.id,
          external_id: oc.external_id,
          title: oc.title,
          count: oc.bp_count,
          countLabel: "BPs",
          completeness_pct: oc.completeness_pct,
          flag_count: oc.flag_count,
          targetType: "operational_capability" as const,
        }))}
      />

      <ReferencesSection entityType="business_capability" entityId={doc.id} />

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
          <DocumentationTab entityType="business_capability" entityId={doc.id} />
        )}
        {bottomTab === "diagrams" && (
          <DiagramsTab entityType="business_capability" entityId={doc.id} />
        )}
        {bottomTab === "history" && (
          <HistoryTab entityType="business_capability" entityId={doc.id} />
        )}
      </div>
    </div>
  );
}

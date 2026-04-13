import { useMemo } from "react";
import { useVsDocument } from "../lib/hooks";
import { ChildrenList } from "./ChildrenList";
import { ReferencesSection } from "./ReferencesSection";
import { DocumentationTab } from "./DocumentationTab";
import { HistoryTab } from "./HistoryTab";
import { DiagramsTab } from "./DiagramsTab";
import { DocTabs, DocTabPanel } from "./doc/DocTabs";
import { useActiveTab } from "./doc/useActiveTab";

interface Props {
  id: string;
}

const VS_TAB_IDS = ["overview", "docs", "history"] as const;

export function ValueStreamDoc({ id }: Props) {
  const { data: doc, isLoading, error } = useVsDocument(id);
  const [activeTab, setActiveTab] = useActiveTab(
    "value_stream",
    id,
    "overview",
    VS_TAB_IDS,
  );

  const tabs = useMemo(
    () => [
      {
        id: "overview",
        label: "Overview",
        count: doc?.business_capabilities.length ?? 0,
      },
      { id: "docs", label: "Docs & Media" },
      { id: "history", label: "History" },
    ],
    [doc?.business_capabilities.length],
  );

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

      <DocTabs
        tabs={tabs}
        activeId={activeTab}
        onChange={setActiveTab}
        ariaLabel="Value stream views"
      />

      <DocTabPanel tabId="overview" activeId={activeTab}>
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
      </DocTabPanel>

      <DocTabPanel tabId="docs" activeId={activeTab}>
        <DocumentationTab entityType="value_stream" entityId={doc.id} />
        <DiagramsTab entityType="value_stream" entityId={doc.id} />
        <ReferencesSection entityType="value_stream" entityId={doc.id} />
      </DocTabPanel>

      <DocTabPanel tabId="history" activeId={activeTab}>
        <HistoryTab entityType="value_stream" entityId={doc.id} />
      </DocTabPanel>
    </div>
  );
}

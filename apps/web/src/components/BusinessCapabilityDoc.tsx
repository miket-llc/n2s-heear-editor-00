import { useMemo } from "react";
import { useBcDocument } from "../lib/hooks";
import { useAppStore } from "../store/app-store";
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

const BC_TAB_IDS = ["overview", "docs", "history"] as const;

export function BusinessCapabilityDoc({ id }: Props) {
  const { data: doc, isLoading, error } = useBcDocument(id);
  const setSelectedNode = useAppStore((s) => s.setSelectedNode);
  const setNavigatorMode = useAppStore((s) => s.setNavigatorMode);
  const [activeTab, setActiveTab] = useActiveTab(
    "business_capability",
    id,
    "overview",
    BC_TAB_IDS,
  );

  const tabs = useMemo(
    () => [
      {
        id: "overview",
        label: "Overview",
        count: doc?.operational_capabilities.length ?? 0,
      },
      { id: "docs", label: "Docs & Media" },
      { id: "history", label: "History" },
    ],
    [doc?.operational_capabilities.length],
  );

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

      <DocTabs
        tabs={tabs}
        activeId={activeTab}
        onChange={setActiveTab}
        ariaLabel="Business capability views"
      />

      <DocTabPanel tabId="overview" activeId={activeTab}>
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
      </DocTabPanel>

      <DocTabPanel tabId="docs" activeId={activeTab}>
        <DocumentationTab entityType="business_capability" entityId={doc.id} />
        <DiagramsTab entityType="business_capability" entityId={doc.id} />
        <ReferencesSection entityType="business_capability" entityId={doc.id} />
      </DocTabPanel>

      <DocTabPanel tabId="history" activeId={activeTab}>
        <HistoryTab entityType="business_capability" entityId={doc.id} />
      </DocTabPanel>
    </div>
  );
}

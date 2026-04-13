import { useMemo } from "react";
import { useBpDocument } from "../lib/hooks";
import { useAppStore } from "../store/app-store";
import { ContentBlock } from "./ContentBlock";
import { WorkflowStepsEditor, parseSteps } from "./WorkflowStepsEditor";
import { ConfigItemsTable } from "./ConfigItemsTable";
import { DrcChecklist } from "./DrcChecklist";
import { ScreensObjectsList } from "./ScreensObjectsList";
import { IntegrationPointsList } from "./IntegrationPointsList";
import { ReferencesSection } from "./ReferencesSection";
import { DocumentationTab } from "./DocumentationTab";
import { UserStoriesTab } from "./UserStoriesTab";
import { DiagramsTab } from "./DiagramsTab";
import { TestCasesTab } from "./TestCasesTab";
import { HistoryTab } from "./HistoryTab";
import { DocTabs, DocTabPanel } from "./doc/DocTabs";
import { useActiveTab } from "./doc/useActiveTab";

interface Props {
  id: string;
}

const BP_TAB_IDS = ["overview", "docs", "work", "history"] as const;

export function BPDoc({ id }: Props) {
  const { data: doc, isLoading, error } = useBpDocument(id);
  const setSelectedNode = useAppStore((s) => s.setSelectedNode);
  const setNavigatorMode = useAppStore((s) => s.setNavigatorMode);
  const [activeTab, setActiveTab] = useActiveTab(
    "business_process",
    id,
    "overview",
    BP_TAB_IDS,
  );

  const tabs = useMemo(() => {
    if (!doc) {
      return BP_TAB_IDS.map((tab) => ({ id: tab, label: tab }));
    }
    const overviewCount =
      doc.configuration_items.length +
      doc.delivery_readiness_checkpoints.length +
      doc.screens_objects.length +
      doc.integration_points.length;
    return [
      { id: "overview", label: "Overview", count: overviewCount },
      { id: "docs", label: "Docs & Media" },
      { id: "work", label: "Work" },
      { id: "history", label: "History" },
    ];
  }, [doc]);

  if (isLoading) {
    return <div className="editor-empty"><div className="editor-empty-hint">Loading...</div></div>;
  }
  if (error || !doc) {
    return <div className="editor-empty"><div className="editor-empty-hint">Failed to load business process.</div></div>;
  }

  const descReview = doc.reviews.find((r) => r.field_name === "description") ?? null;
  const notesReview = doc.reviews.find((r) => r.field_name === "notes") ?? null;
  const workflowReview = doc.reviews.find((r) => r.field_name === "workflow_steps") ?? null;

  const states = doc.reviews.map((r) => r.state);
  const bpState = states.some((s) => s === "flagged")
    ? "flagged"
    : states.length > 0 && states.every((s) => s === "confirmed")
      ? "confirmed"
      : "unreviewed";

  return (
    <div className="document">
      <div className="doc-header">
        <span className="tree-badge badge-bp">BP</span>
        {doc.external_id && <span className="doc-id">{doc.external_id}</span>}
        <span className={`child-state-dot ${bpState}`} />
      </div>
      <h1 className="doc-title">{doc.title}</h1>
      <div className="doc-breadcrumb-row">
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
        <span className="breadcrumb-sep">&rsaquo;</span>
        <button
          type="button"
          className="doc-breadcrumb"
          onClick={() => {
            setSelectedNode({ type: "business_capability", id: doc.bc_id });
            setNavigatorMode("hierarchy");
          }}
        >
          {doc.bc_title}
        </button>
        <span className="breadcrumb-sep">&rsaquo;</span>
        <button
          type="button"
          className="doc-breadcrumb"
          onClick={() => {
            setSelectedNode({ type: "operational_capability", id: doc.oc_id });
            setNavigatorMode("hierarchy");
          }}
        >
          {doc.oc_title}
        </button>
      </div>

      <DocTabs
        tabs={tabs}
        activeId={activeTab}
        onChange={setActiveTab}
        ariaLabel="Business process views"
      />

      <DocTabPanel tabId="overview" activeId={activeTab}>
        <div className="doc-section">
          <ContentBlock
            entityType="business_process"
            entityId={doc.id}
            fieldName="description"
            label="DESCRIPTION"
            content={doc.description ?? ""}
            review={descReview}
          />
        </div>

        <div className="doc-section">
          <WorkflowStepsEditor
            entityType="business_process"
            entityId={doc.id}
            steps={parseSteps(doc.workflow_steps)}
            label="WORKFLOW STEPS"
            review={workflowReview}
          />
        </div>

        <ConfigItemsTable cis={doc.configuration_items} bpId={doc.id} />
        <DrcChecklist drcs={doc.delivery_readiness_checkpoints} bpId={doc.id} />
        <ScreensObjectsList items={doc.screens_objects} bpId={doc.id} />
        <IntegrationPointsList items={doc.integration_points} bpId={doc.id} />
      </DocTabPanel>

      <DocTabPanel tabId="docs" activeId={activeTab}>
        <DocumentationTab entityType="business_process" entityId={doc.id} />
        <DiagramsTab entityType="business_process" entityId={doc.id} />
        <ReferencesSection entityType="business_process" entityId={doc.id} />
      </DocTabPanel>

      <DocTabPanel tabId="work" activeId={activeTab}>
        <UserStoriesTab entityType="business_process" entityId={doc.id} />
        <TestCasesTab bpId={doc.id} />
        <div className="doc-section">
          <ContentBlock
            entityType="business_process"
            entityId={doc.id}
            fieldName="notes"
            label="NOTES"
            content={doc.notes ?? ""}
            review={notesReview}
          />
        </div>
      </DocTabPanel>

      <DocTabPanel tabId="history" activeId={activeTab}>
        <HistoryTab entityType="business_process" entityId={doc.id} />
      </DocTabPanel>
    </div>
  );
}

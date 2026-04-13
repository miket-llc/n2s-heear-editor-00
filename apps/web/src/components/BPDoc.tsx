import { useState } from "react";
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

interface Props {
  id: string;
}

type BpBottomTab = "docs" | "stories" | "diagrams" | "test-cases" | "history" | null;

export function BPDoc({ id }: Props) {
  const { data: doc, isLoading, error } = useBpDocument(id);
  const setSelectedNode = useAppStore((s) => s.setSelectedNode);
  const setNavigatorMode = useAppStore((s) => s.setNavigatorMode);
  const [bottomTab, setBottomTab] = useState<BpBottomTab>(null);

  if (isLoading) {
    return <div className="editor-empty"><div className="editor-empty-hint">Loading...</div></div>;
  }
  if (error || !doc) {
    return <div className="editor-empty"><div className="editor-empty-hint">Failed to load business process.</div></div>;
  }

  const descReview = doc.reviews.find((r) => r.field_name === "description") ?? null;
  const notesReview = doc.reviews.find((r) => r.field_name === "notes") ?? null;
  const workflowReview = doc.reviews.find((r) => r.field_name === "workflow_steps") ?? null;

  // Aggregate state for the BP header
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

      {/* Description */}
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

      {/* Workflow Steps */}
      <div className="doc-section">
        <WorkflowStepsEditor
          entityType="business_process"
          entityId={doc.id}
          steps={parseSteps(doc.workflow_steps)}
          label="WORKFLOW STEPS"
          review={workflowReview}
        />
      </div>

      {/* Configuration Items */}
      <ConfigItemsTable cis={doc.configuration_items} bpId={doc.id} />

      {/* Delivery Readiness Checkpoints */}
      <DrcChecklist drcs={doc.delivery_readiness_checkpoints} bpId={doc.id} />

      {/* Screens & Objects */}
      <ScreensObjectsList items={doc.screens_objects} bpId={doc.id} />

      {/* Integration Points */}
      <IntegrationPointsList items={doc.integration_points} bpId={doc.id} />

      {/* Notes */}
      {doc.notes && (
        <div className="doc-section">
          <ContentBlock
            entityType="business_process"
            entityId={doc.id}
            fieldName="notes"
            label="NOTES"
            content={doc.notes}
            review={notesReview}
          />
        </div>
      )}

      {/* References */}
      <ReferencesSection entityType="business_process" entityId={doc.id} />

      {/* Bottom tabs: Documentation, Stories, Diagrams, Test Cases */}
      <div className="doc-bottom-tabs">
        <div className="doc-bottom-tab-bar">
          {(["docs", "stories", "diagrams", "test-cases", "history"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              className={`doc-bottom-tab${bottomTab === tab ? " active" : ""}`}
              onClick={() => setBottomTab(bottomTab === tab ? null : tab)}
            >
              {tab === "docs"
                ? "Documentation"
                : tab === "stories"
                  ? "Stories"
                  : tab === "diagrams"
                    ? "Diagrams"
                    : tab === "test-cases"
                      ? "Test Cases"
                      : "History"}
            </button>
          ))}
        </div>
        {bottomTab === "docs" && (
          <DocumentationTab entityType="business_process" entityId={doc.id} />
        )}
        {bottomTab === "stories" && (
          <UserStoriesTab entityType="business_process" entityId={doc.id} />
        )}
        {bottomTab === "diagrams" && (
          <DiagramsTab entityType="business_process" entityId={doc.id} />
        )}
        {bottomTab === "test-cases" && (
          <TestCasesTab bpId={doc.id} />
        )}
        {bottomTab === "history" && (
          <HistoryTab entityType="business_process" entityId={doc.id} />
        )}
      </div>
    </div>
  );
}

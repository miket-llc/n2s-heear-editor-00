import { useState, useRef } from "react";
import { useDiagrams, useCreateDiagram, useDeleteDiagram } from "../lib/hooks";
import type { NodeDiagram } from "../lib/hooks";

interface Props {
  entityType: string;
  entityId: string;
}

const EXPECTED_DIAGRAM_TYPES: Record<string, { type: string; label: string; viewpoint: string }> = {
  value_stream: {
    type: "capability_map",
    label: "Capability Map",
    viewpoint: "ArchiMate Capability Map Viewpoint",
  },
  business_capability: {
    type: "function_cooperation",
    label: "Function Cooperation Diagram",
    viewpoint: "ArchiMate Business Function Cooperation Viewpoint",
  },
  operational_capability: {
    type: "process_cooperation",
    label: "Process Cooperation Diagram",
    viewpoint: "ArchiMate Business Process Cooperation Viewpoint",
  },
  business_process: {
    type: "bpmn_process",
    label: "BPMN Process Diagram",
    viewpoint: "BPMN 2.0",
  },
};

const ENTITY_LABELS: Record<string, string> = {
  value_stream: "Value Stream",
  business_capability: "Business Capability",
  operational_capability: "Operational Capability",
  business_process: "Business Process",
};

function DiagramViewer({ diagram }: { diagram: NodeDiagram }) {
  const [zoom, setZoom] = useState(1);

  return (
    <div className="diagram-viewer">
      <div className="diagram-toolbar">
        <span className="diagram-title">{diagram.title}</span>
        <div className="diagram-zoom-controls">
          <button type="button" onClick={() => setZoom((z) => Math.max(0.25, z - 0.25))}>-</button>
          <span>{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={() => setZoom((z) => Math.min(3, z + 0.25))}>+</button>
          <button type="button" onClick={() => setZoom(1)}>Reset</button>
        </div>
      </div>
      {diagram.svg_content ? (
        <div
          className="diagram-svg-container"
          style={{ transform: `scale(${String(zoom)})`, transformOrigin: "top left" }}
          dangerouslySetInnerHTML={{ __html: diagram.svg_content }}
        />
      ) : (
        <div className="diagram-no-svg">
          No SVG content available.
          {diagram.bpmn_xml && <span> BPMN XML is stored but no SVG rendering.</span>}
        </div>
      )}
      <div className="diagram-meta">
        {diagram.diagram_type && <span className="diagram-meta-tag">{diagram.diagram_type.replace(/_/g, " ")}</span>}
        {diagram.archimate_viewpoint && <span className="diagram-meta-tag">{diagram.archimate_viewpoint}</span>}
        {diagram.source_tool && <span className="diagram-meta-tag">Source: {diagram.source_tool}</span>}
      </div>
    </div>
  );
}

export function DiagramsTab({ entityType, entityId }: Props) {
  const { data: diagrams, isLoading } = useDiagrams(entityType, entityId);
  const createDiagram = useCreateDiagram();
  const deleteDiagram = useDeleteDiagram();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeDiagram, setActiveDiagram] = useState(0);

  const expected = EXPECTED_DIAGRAM_TYPES[entityType];
  const entityLabel = ENTITY_LABELS[entityType] ?? entityType;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const text = await file.text();
    const isBpmn = file.name.endsWith(".bpmn") || file.name.endsWith(".xml");
    const isSvg = file.name.endsWith(".svg");

    if (!isBpmn && !isSvg) {
      return; // Only accept SVG and BPMN files
    }

    createDiagram.mutate({
      entityType,
      entityId,
      diagram_type: expected?.type ?? "custom",
      title: file.name.replace(/\.(svg|bpmn|xml)$/, ""),
      svg_content: isSvg ? text : null,
      bpmn_xml: isBpmn ? text : null,
      source_tool: "file_upload",
      archimate_viewpoint: expected?.viewpoint ?? null,
    });

    // Reset file input
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  if (isLoading) {
    return <div className="tab-placeholder">Loading diagrams...</div>;
  }

  if (!diagrams || diagrams.length === 0) {
    return (
      <div className="diagrams-empty">
        <div className="diagrams-empty-text">
          This {entityLabel} expects a <strong>{expected?.label ?? "Diagram"}</strong>
          {expected?.viewpoint ? ` (${expected.viewpoint})` : ""}.
        </div>
        <div className="diagrams-empty-text">Upload an SVG{entityType === "business_process" ? " or BPMN" : ""} file.</div>
        <input
          ref={fileInputRef}
          type="file"
          accept={entityType === "business_process" ? ".svg,.bpmn,.xml" : ".svg"}
          aria-label="Upload diagram file"
          onChange={(e) => { void handleFileUpload(e); }}
          className="diagrams-upload-input"
        />
        <button
          type="button"
          className="diagrams-upload-btn"
          onClick={() => fileInputRef.current?.click()}
        >
          Upload Diagram
        </button>
      </div>
    );
  }

  const current = diagrams[activeDiagram];

  return (
    <div className="diagrams-tab">
      {/* Tab strip for multiple diagrams */}
      {diagrams.length > 1 && (
        <div className="diagrams-tab-strip">
          {diagrams.map((d, i) => (
            <button
              key={d.id}
              type="button"
              className={`diagrams-tab-btn${i === activeDiagram ? " active" : ""}`}
              onClick={() => setActiveDiagram(i)}
            >
              {d.title}
            </button>
          ))}
        </div>
      )}

      {current && <DiagramViewer diagram={current} />}

      <div className="diagrams-actions">
        <input
          ref={fileInputRef}
          type="file"
          accept={entityType === "business_process" ? ".svg,.bpmn,.xml" : ".svg"}
          aria-label="Upload new diagram file"
          onChange={(e) => { void handleFileUpload(e); }}
          className="diagrams-upload-input"
        />
        <button
          type="button"
          className="state-btn"
          onClick={() => fileInputRef.current?.click()}
        >
          Upload New Diagram
        </button>
        {current && (
          <button
            type="button"
            className="state-btn flag-btn"
            onClick={() => deleteDiagram.mutate(current.id)}
          >
            Delete
          </button>
        )}
      </div>
    </div>
  );
}

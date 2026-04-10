import { useState, useCallback } from "react";
import { useDocuments, useSaveDocument } from "../lib/hooks";
import type { NodeDocument } from "../lib/hooks";
import { renderMarkdown } from "../lib/markdown";

interface Props {
  entityType: string;
  entityId: string;
}

const DOC_SECTIONS_BY_LEVEL: Record<string, Array<{ type: string; label: string }>> = {
  value_stream: [
    { type: "description", label: "Description" },
    { type: "archimate_context", label: "Strategic Context" },
  ],
  business_capability: [
    { type: "description", label: "Description" },
    { type: "notes", label: "Notes" },
    { type: "implementation_guidance", label: "Implementation Guidance" },
  ],
  operational_capability: [
    { type: "description", label: "Description" },
    { type: "notes", label: "Notes" },
    { type: "pro_tips", label: "Pro Tips" },
    { type: "gotchas", label: "Gotchas" },
    { type: "risks", label: "Risks" },
    { type: "migration_notes", label: "Migration Notes" },
    { type: "testing_guidance", label: "Testing Guidance" },
  ],
  business_process: [
    { type: "description", label: "Description" },
    { type: "notes", label: "Notes" },
  ],
};

function DocField({ doc, entityType, entityId, docType, label }: {
  doc: NodeDocument | undefined;
  entityType: string;
  entityId: string;
  docType: string;
  label: string;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(doc?.content ?? "");
  const saveDoc = useSaveDocument();

  const handleSave = useCallback(() => {
    setEditing(false);
    saveDoc.mutate({
      entityType,
      entityId,
      docType,
      content: value,
    });
  }, [entityType, entityId, docType, value, saveDoc]);

  const content = doc?.content ?? "";
  const hasContent = content.trim().length > 0;

  return (
    <div className="doc-field">
      <div className="doc-field-header">
        <span className="doc-field-label">{label}</span>
        <button
          type="button"
          className="doc-field-edit-btn"
          onClick={() => {
            if (editing) {
              handleSave();
            } else {
              setValue(content);
              setEditing(true);
            }
          }}
        >
          {editing ? "Save" : "Edit"}
        </button>
        {editing && (
          <button
            type="button"
            className="doc-field-cancel-btn"
            onClick={() => { setEditing(false); setValue(content); }}
          >
            Cancel
          </button>
        )}
      </div>
      {editing ? (
        <textarea
          className="doc-field-textarea"
          aria-label={label}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          rows={8}
          placeholder={`Enter ${label.toLowerCase()} (markdown supported)...`}
        />
      ) : hasContent ? (
        <div
          className="doc-field-rendered markdown-body"
          dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }}
        />
      ) : (
        <div className="doc-field-empty">No {label.toLowerCase()} yet. Click Edit to add.</div>
      )}
    </div>
  );
}

export function DocumentationTab({ entityType, entityId }: Props) {
  const { data: documents, isLoading } = useDocuments(entityType, entityId);
  const sections = DOC_SECTIONS_BY_LEVEL[entityType] ?? [{ type: "description", label: "Description" }];

  if (isLoading) {
    return <div className="tab-placeholder">Loading documentation...</div>;
  }

  const docMap = new Map<string, NodeDocument>();
  if (documents) {
    for (const d of documents) {
      docMap.set(d.doc_type, d);
    }
  }

  return (
    <div className="documentation-tab">
      {sections.map((section) => (
        <DocField
          key={section.type}
          doc={docMap.get(section.type)}
          entityType={entityType}
          entityId={entityId}
          docType={section.type}
          label={section.label}
        />
      ))}
    </div>
  );
}

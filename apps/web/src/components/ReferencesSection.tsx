import { useState } from "react";
import { useReferences, useCreateReference, useDeleteReference } from "../lib/hooks";
import type { EntityReference } from "../lib/hooks";

const SOURCE_TYPES = [
  "EDUCAUSE", "CAUDIT", "HERM", "ELLUCIAN",
  "REGULATORY", "STANDARD", "OTHER",
] as const;

const SOURCE_COLORS: Record<string, string> = {
  EDUCAUSE: "var(--accent)",
  CAUDIT: "var(--violet)",
  HERM: "var(--emerald)",
  ELLUCIAN: "var(--amber)",
  REGULATORY: "var(--rose)",
  STANDARD: "var(--text-secondary)",
  OTHER: "var(--text-muted)",
};

interface Props {
  entityType: string;
  entityId: string;
}

export function ReferencesSection({ entityType, entityId }: Props) {
  const { data: refs, isLoading } = useReferences(entityType, entityId);
  const createRef = useCreateReference();
  const deleteRef = useDeleteReference();
  const [showForm, setShowForm] = useState(false);
  const [formTitle, setFormTitle] = useState("");
  const [formUrl, setFormUrl] = useState("");
  const [formSource, setFormSource] = useState<string>("OTHER");
  const [formDesc, setFormDesc] = useState("");

  const handleAdd = () => {
    if (!formTitle.trim()) return;
    createRef.mutate(
      {
        entity_type: entityType,
        entity_id: entityId,
        title: formTitle.trim(),
        url: formUrl.trim() || null,
        source_type: formSource,
        description: formDesc.trim() || null,
      },
      {
        onSuccess: () => {
          setFormTitle("");
          setFormUrl("");
          setFormSource("OTHER");
          setFormDesc("");
          setShowForm(false);
        },
      },
    );
  };

  const handleDelete = (ref: EntityReference) => {
    deleteRef.mutate(ref.id);
  };

  return (
    <div className="doc-section">
      <div className="doc-section-header">
        <span className="doc-section-label">REFERENCES</span>
        <span className="doc-section-count">{refs?.length ?? 0}</span>
      </div>

      {isLoading && <div className="tab-placeholder">Loading references...</div>}

      {refs && refs.length > 0 && (
        <div className="ref-list">
          {refs.map((ref) => (
            <div key={ref.id} className="ref-item">
              <span
                className="ref-source-badge"
                style={{ color: SOURCE_COLORS[ref.source_type] ?? "var(--text-muted)" }}
              >
                {ref.source_type}
              </span>
              <div className="ref-item-body">
                <div className="ref-item-title">
                  {ref.url ? (
                    <a href={ref.url} target="_blank" rel="noopener noreferrer" className="ref-link">
                      {ref.title}
                    </a>
                  ) : (
                    ref.title
                  )}
                </div>
                {ref.description && (
                  <div className="ref-item-desc">{ref.description}</div>
                )}
              </div>
              <button
                type="button"
                className="ref-delete-btn"
                onClick={() => handleDelete(ref)}
                title="Remove reference"
              >
                &times;
              </button>
            </div>
          ))}
        </div>
      )}

      {refs && refs.length === 0 && !showForm && (
        <div className="tab-placeholder tab-placeholder--compact">No references.</div>
      )}

      {showForm ? (
        <div className="ref-form">
          <input
            className="ref-form-input"
            placeholder="Title *"
            aria-label="Reference title"
            value={formTitle}
            onChange={(e) => setFormTitle(e.target.value)}
            autoFocus
          />
          <input
            className="ref-form-input"
            placeholder="URL (optional)"
            aria-label="Reference URL"
            value={formUrl}
            onChange={(e) => setFormUrl(e.target.value)}
          />
          <select
            className="ref-form-select"
            value={formSource}
            aria-label="Reference source type"
            onChange={(e) => setFormSource(e.target.value)}
          >
            {SOURCE_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <input
            className="ref-form-input"
            placeholder="Description (optional)"
            aria-label="Reference description"
            value={formDesc}
            onChange={(e) => setFormDesc(e.target.value)}
          />
          <div className="ref-form-actions">
            <button type="button" className="state-btn confirm" onClick={handleAdd} disabled={!formTitle.trim()}>
              Add
            </button>
            <button type="button" className="state-btn" onClick={() => setShowForm(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="ref-add-btn"
          onClick={() => setShowForm(true)}
        >
          + Add reference
        </button>
      )}
    </div>
  );
}

import { useState, useRef, useEffect } from "react";
import { useUpdateContent, useCurrentUser } from "../lib/hooks";

interface Props {
  label: string;
  colorClass: string;
  value: string | null;
  fieldName: string;
  entityId: string;
}

export function LineageField({ label, colorClass, value, fieldName, entityId }: Props) {
  const { data: user } = useCurrentUser();
  const isAdmin = user?.role === "admin";
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState(value ?? "");
  const [localValue, setLocalValue] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);
  const updateContent = useUpdateContent();

  useEffect(() => {
    setLocalValue(value);
    if (!editing) setEditValue(value ?? "");
  }, [value, editing]);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const handleSave = () => {
    const trimmed = editValue.trim();
    const newVal = trimmed || null;
    if (newVal === localValue) {
      setEditing(false);
      return;
    }
    const prev = localValue;
    setLocalValue(newVal);
    setEditing(false);
    updateContent.mutate(
      { entityType: "operational_capability", entityId, fields: { [fieldName]: newVal } },
      {
        onError: () => {
          setLocalValue(prev);
          setEditValue(prev ?? "");
        },
      },
    );
  };

  return (
    <div className="lineage-item">
      <div className={`lineage-label ${colorClass}`}>
        <span className={`lineage-dot ${colorClass}`} />{label}
      </div>
      {editing ? (
        <input
          ref={inputRef}
          className="lineage-edit-input"
          aria-label={`Edit ${label}`}
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleSave();
            if (e.key === "Escape") { setEditing(false); setEditValue(localValue ?? ""); }
          }}
          onBlur={handleSave}
        />
      ) : (
        <div className="lineage-value-row">
          <div className="lineage-value">{localValue ?? "\u2014"}</div>
          {isAdmin && (
            <button
              type="button"
              className="lineage-edit-btn"
              onClick={() => { setEditValue(localValue ?? ""); setEditing(true); }}
              title={`Edit ${label}`}
            >
              &#x270E;
            </button>
          )}
        </div>
      )}
    </div>
  );
}

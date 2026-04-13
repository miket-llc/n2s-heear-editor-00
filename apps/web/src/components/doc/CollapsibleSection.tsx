import type { ReactNode } from "react";
import { useSectionCollapse } from "./useSectionCollapse";

interface CollapsibleSectionProps {
  entityType: string;
  entityId: string;
  sectionId: string;
  label: string;
  count?: number;
  defaultOpen?: boolean;
  // Overrides storage — used by the review workspace so that review mode
  // can force a section open regardless of what the user collapsed
  // during their prior session.
  forceOpen?: boolean;
  headerActions?: ReactNode;
  // Rendered as a compact single-line strip when the section is empty
  // and collapsed — e.g. "No configuration items. + Add CI".
  emptyAffordance?: ReactNode;
  isEmpty?: boolean;
  children?: ReactNode;
}

export function CollapsibleSection({
  entityType,
  entityId,
  sectionId,
  label,
  count,
  defaultOpen = true,
  forceOpen,
  headerActions,
  emptyAffordance,
  isEmpty,
  children,
}: CollapsibleSectionProps) {
  // Default rule (per plan §Default-open rules): empty sections start
  // collapsed unless the caller overrides. Populated sections start open.
  const storageDefault = isEmpty ? false : defaultOpen;
  const [storedOpen, toggle] = useSectionCollapse(
    entityType,
    entityId,
    sectionId,
    storageDefault,
  );
  const open = forceOpen === true ? true : storedOpen;
  const panelId = `doc-section-${sectionId}-${entityId}`;

  return (
    <section className={`doc-section doc-section--collapsible${open ? "" : " collapsed"}`}>
      <div className="doc-section-header doc-section-header--collapsible">
        <button
          type="button"
          className="doc-section-toggle"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={toggle}
          disabled={forceOpen === true}
        >
          <span className={`doc-section-chevron${open ? " open" : ""}`} aria-hidden="true">
            &rsaquo;
          </span>
          <span className="doc-section-label">{label}</span>
          {typeof count === "number" && count > 0 && (
            <span className="doc-section-count">{count}</span>
          )}
        </button>
        {headerActions && <div className="doc-section-actions">{headerActions}</div>}
      </div>
      {open && (
        <div id={panelId} className="doc-section-body">
          {isEmpty && emptyAffordance ? (
            <div className="tab-placeholder tab-placeholder--compact">{emptyAffordance}</div>
          ) : (
            children
          )}
        </div>
      )}
    </section>
  );
}

import { useEffect, useRef } from "react";
import type { KeyboardEvent, ReactNode } from "react";

export interface DocTabSpec {
  id: string;
  label: string;
  count?: number;
  hidden?: boolean;
}

interface DocTabsProps {
  tabs: DocTabSpec[];
  activeId: string;
  onChange: (id: string) => void;
  ariaLabel?: string;
}

// W5-01: top-level tab bar for document surfaces. Exclusive selection —
// one tab always active. Replaces the per-doc `.doc-bottom-tab` bars
// that used toggle-closed semantics.
export function DocTabs({ tabs, activeId, onChange, ariaLabel }: DocTabsProps) {
  const visibleTabs = tabs.filter((t) => !t.hidden);
  const listRef = useRef<HTMLDivElement>(null);

  // If the active tab disappears (e.g. `hidden` flipped to true), fall
  // forward to the first visible one. Callers can avoid this by keeping
  // tabs in a stable order.
  useEffect(() => {
    if (visibleTabs.length === 0) return;
    if (!visibleTabs.some((t) => t.id === activeId)) {
      const first = visibleTabs[0];
      if (first) onChange(first.id);
    }
  }, [visibleTabs, activeId, onChange]);

  function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") {
      return;
    }
    e.preventDefault();
    const last = visibleTabs.length - 1;
    let nextIndex = index;
    if (e.key === "ArrowLeft") nextIndex = index === 0 ? last : index - 1;
    else if (e.key === "ArrowRight") nextIndex = index === last ? 0 : index + 1;
    else if (e.key === "Home") nextIndex = 0;
    else if (e.key === "End") nextIndex = last;
    const next = visibleTabs[nextIndex];
    if (!next) return;
    onChange(next.id);
    const nextButton = listRef.current?.querySelectorAll("button")[nextIndex];
    (nextButton as HTMLButtonElement | undefined)?.focus();
  }

  return (
    <div
      ref={listRef}
      className="doc-tab-bar"
      role="tablist"
      aria-label={ariaLabel ?? "Document sections"}
    >
      {visibleTabs.map((tab, index) => {
        const selected = tab.id === activeId;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`doc-tabpanel-${tab.id}`}
            id={`doc-tab-${tab.id}`}
            tabIndex={selected ? 0 : -1}
            className={`doc-tab${selected ? " active" : ""}`}
            onClick={() => onChange(tab.id)}
            onKeyDown={(e) => handleKeyDown(e, index)}
          >
            <span className="doc-tab-label">{tab.label}</span>
            {typeof tab.count === "number" && tab.count > 0 && (
              <span className="doc-tab-count">{tab.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface DocTabPanelProps {
  tabId: string;
  activeId: string;
  children: ReactNode;
}

export function DocTabPanel({ tabId, activeId, children }: DocTabPanelProps) {
  const hidden = tabId !== activeId;
  return (
    <div
      role="tabpanel"
      id={`doc-tabpanel-${tabId}`}
      aria-labelledby={`doc-tab-${tabId}`}
      hidden={hidden}
      className="doc-tab-panel"
    >
      {!hidden && children}
    </div>
  );
}

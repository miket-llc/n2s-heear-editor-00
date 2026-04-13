import { useCallback, useEffect, useState } from "react";

// W5-01: per-session, per-entity, per-section collapse state.
// Storage shape lets us share one key across every CollapsibleSection
// in the app without namespacing noise at the call site.
// sectionId "_tab" is reserved for the active top-level tab on a doc.

const STORAGE_KEY = "heear.doc.collapse.v1";

type SectionState = "open" | "closed";
type EntityMap = Record<string, Record<string, SectionState>>;
type Store = Record<string, EntityMap>;

function readStore(): Store {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object") return parsed as Store;
    return {};
  } catch {
    return {};
  }
}

function writeStore(store: Store): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Quota or privacy-mode failures: silently drop. Collapse state is
    // ephemeral UX, not load-bearing data.
  }
}

function readSection(
  entityType: string,
  entityId: string,
  sectionId: string,
): SectionState | undefined {
  const store = readStore();
  return store[entityType]?.[entityId]?.[sectionId];
}

function writeSection(
  entityType: string,
  entityId: string,
  sectionId: string,
  state: SectionState,
): void {
  const store = readStore();
  const byEntity = store[entityType] ?? {};
  const bySection = byEntity[entityId] ?? {};
  bySection[sectionId] = state;
  byEntity[entityId] = bySection;
  store[entityType] = byEntity;
  writeStore(store);
}

export function useSectionCollapse(
  entityType: string,
  entityId: string,
  sectionId: string,
  defaultOpen: boolean,
): [boolean, () => void, (open: boolean) => void] {
  const [open, setOpenState] = useState<boolean>(() => {
    const stored = readSection(entityType, entityId, sectionId);
    if (stored === "open") return true;
    if (stored === "closed") return false;
    return defaultOpen;
  });

  // Re-sync when the entity changes (e.g. navigating between docs while
  // the same component tree stays mounted).
  useEffect(() => {
    const stored = readSection(entityType, entityId, sectionId);
    if (stored === "open") setOpenState(true);
    else if (stored === "closed") setOpenState(false);
    else setOpenState(defaultOpen);
  }, [entityType, entityId, sectionId, defaultOpen]);

  const setOpen = useCallback(
    (next: boolean) => {
      setOpenState(next);
      writeSection(entityType, entityId, sectionId, next ? "open" : "closed");
    },
    [entityType, entityId, sectionId],
  );

  const toggle = useCallback(() => {
    setOpenState((prev) => {
      const next = !prev;
      writeSection(entityType, entityId, sectionId, next ? "open" : "closed");
      return next;
    });
  }, [entityType, entityId, sectionId]);

  return [open, toggle, setOpen];
}

// Exposed for tests + for DocTabs to reuse the same storage key for the
// persisted-active-tab case.
export const __collapseStorage = {
  key: STORAGE_KEY,
  read: readSection,
  write: writeSection,
};

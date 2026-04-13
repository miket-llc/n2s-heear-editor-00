import { useCallback, useEffect, useState } from "react";

// Small sibling of useSectionCollapse — persists the active top-level
// tab per (entityType, entityId) in sessionStorage under its own key.
// Separate from the collapse store so a tab id isn't forced through an
// open/closed enum.

const STORAGE_KEY = "heear.doc.activeTab.v1";
type Store = Record<string, Record<string, string>>;

function read(): Store {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Store) : {};
  } catch {
    return {};
  }
}

function write(store: Store): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota or privacy failures.
  }
}

export function useActiveTab(
  entityType: string,
  entityId: string,
  defaultId: string,
  validIds: readonly string[],
): [string, (id: string) => void] {
  const [active, setActive] = useState<string>(() => {
    const stored = read()[entityType]?.[entityId];
    if (stored && validIds.includes(stored)) return stored;
    return defaultId;
  });

  useEffect(() => {
    const stored = read()[entityType]?.[entityId];
    if (stored && validIds.includes(stored)) setActive(stored);
    else setActive(defaultId);
  }, [entityType, entityId, defaultId, validIds]);

  const set = useCallback(
    (id: string) => {
      setActive(id);
      const store = read();
      const byEntity = store[entityType] ?? {};
      byEntity[entityId] = id;
      store[entityType] = byEntity;
      write(store);
    },
    [entityType, entityId],
  );

  return [active, set];
}

export const __activeTabStorage = { key: STORAGE_KEY, read };

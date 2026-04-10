import { useState } from "react";
import { useAppStore } from "../store/app-store";
import { QueueNavigator } from "./QueueNavigator";
import { HierarchyNavigator } from "./HierarchyNavigator";

export function Navigator({ activeOcId }: { activeOcId: string | null }) {
  const mode = useAppStore((s) => s.navigatorMode);
  const [filter, setFilter] = useState("");

  return (
    <aside className="navigator">
      <div className="nav-header">
        <input
          className="nav-search"
          type="search"
          aria-label={mode === "queue" ? "Filter assignments" : "Search hierarchy"}
          placeholder={mode === "queue" ? "Filter assignments..." : "Search hierarchy..."}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      <div className="nav-content">
        {mode === "queue" ? (
          <QueueNavigator filter={filter} activeOcId={activeOcId} />
        ) : (
          <HierarchyNavigator filter={filter} activeOcId={activeOcId} />
        )}
      </div>
    </aside>
  );
}

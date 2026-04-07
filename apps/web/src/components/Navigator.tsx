import { useState } from "react";
import { useAppStore } from "../store/app-store";
import { QueueNavigator } from "./QueueNavigator";
import { HierarchyNavigator } from "./HierarchyNavigator";

export function Navigator({ activeOcId }: { activeOcId: string | null }) {
  const mode = useAppStore((s) => s.navigatorMode);
  const setMode = useAppStore((s) => s.setNavigatorMode);
  const [filter, setFilter] = useState("");

  return (
    <aside className="navigator">
      <div className="nav-modes">
        <button
          type="button"
          className={`nav-mode ${mode === "queue" ? "active" : ""}`}
          onClick={() => setMode("queue")}
        >
          My Queue
        </button>
        <button
          type="button"
          className={`nav-mode ${mode === "hierarchy" ? "active" : ""}`}
          onClick={() => setMode("hierarchy")}
        >
          Hierarchy
        </button>
      </div>
      <div className="nav-header">
        <input
          className="nav-search"
          type="text"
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

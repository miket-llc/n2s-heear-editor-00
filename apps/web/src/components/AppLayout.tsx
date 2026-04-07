import { useParams } from "react-router-dom";
import { useEffect } from "react";
import { useAppStore } from "../store/app-store";
import { useOcDetail } from "../lib/hooks";
import { TopBar } from "./TopBar";
import { Navigator } from "./Navigator";
import { OcEditor } from "./OcEditor";

export function AppLayout() {
  const { id } = useParams<{ id: string }>();
  const activeOcId = useAppStore((s) => s.activeOcId);
  const setActiveOcId = useAppStore((s) => s.setActiveOcId);

  useEffect(() => {
    if (id) setActiveOcId(id);
  }, [id, setActiveOcId]);

  const ocId = id ?? activeOcId;
  const { data: ocDetail } = useOcDetail(ocId);

  return (
    <div className="app-shell">
      <TopBar ocDetail={ocDetail ?? null} />
      <div className="app-body">
        <Navigator activeOcId={ocId} />
        <main className="editor-panel">
          {ocDetail ? (
            <OcEditor detail={ocDetail} />
          ) : (
            <div className="editor-empty">
              <div className="editor-empty-title">HEEAR Editor</div>
              <div className="editor-empty-hint">
                Select an Operational Capability from the navigator to begin reviewing.
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

import { useParams } from "react-router-dom";
import { useEffect, useMemo } from "react";
import { useAppStore } from "../store/app-store";
import { useOcDetail } from "../lib/hooks";
import { ErrorBoundary } from "./ErrorBoundary";
import { ResizeHandle } from "./ResizeHandle";
import { TopBar } from "./TopBar";
import { Navigator } from "./Navigator";
import { OcEditor } from "./OcEditor";

export function AppLayout() {
  const { id } = useParams<{ id: string }>();
  const activeOcId = useAppStore((s) => s.activeOcId);
  const setActiveOcId = useAppStore((s) => s.setActiveOcId);
  const navigatorWidth = useAppStore((s) => s.navigatorWidth);
  const setNavigatorWidth = useAppStore((s) => s.setNavigatorWidth);

  useEffect(() => {
    if (id) setActiveOcId(id);
  }, [id, setActiveOcId]);

  const ocId = id ?? activeOcId;
  const { data: ocDetail, error: ocError, isLoading: ocLoading } = useOcDetail(ocId);

  const bodyStyle = useMemo(
    () => ({ "--nav-width": `${String(navigatorWidth)}px` }) as React.CSSProperties,
    [navigatorWidth],
  );

  return (
    <div className="app-shell">
      <TopBar ocDetail={ocDetail ?? null} />
      <div className="app-body" style={bodyStyle}>
        <ErrorBoundary fallbackLabel="Navigator failed to load">
          <Navigator activeOcId={ocId} />
        </ErrorBoundary>
        <ResizeHandle onResize={setNavigatorWidth} />
        <main className="editor-panel">
          <ErrorBoundary fallbackLabel="Editor failed to load">
            {ocLoading && ocId && (
              <div className="editor-empty">
                <div className="editor-empty-hint">Loading...</div>
              </div>
            )}
            {ocError && (
              <div className="error-boundary">
                <div className="error-boundary-icon">!</div>
                <div className="error-boundary-label">Failed to load OC</div>
                <div className="error-boundary-detail">{ocError.message}</div>
              </div>
            )}
            {ocDetail && !ocError && (
              <OcEditor detail={ocDetail} />
            )}
            {!ocDetail && !ocLoading && !ocError && (
              <div className="editor-empty">
                <div className="editor-empty-title">HEEAR Editor</div>
                <div className="editor-empty-hint">
                  Select an Operational Capability from the navigator to begin reviewing.
                </div>
              </div>
            )}
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}

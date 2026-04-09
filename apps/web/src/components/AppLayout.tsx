import { useParams } from "react-router-dom";
import { useEffect, useMemo } from "react";
import { useAppStore } from "../store/app-store";
import { useOcDetail } from "../lib/hooks";
import { ErrorBoundary } from "./ErrorBoundary";
import { ResizeHandle } from "./ResizeHandle";
import { TopBar } from "./TopBar";
import { Navigator } from "./Navigator";
import { ValueStreamDoc } from "./ValueStreamDoc";
import { BusinessCapabilityDoc } from "./BusinessCapabilityDoc";
import { OcDoc } from "./OcDoc";
import { BPDoc } from "./BPDoc";

export function AppLayout() {
  const { id } = useParams<{ id: string }>();
  const activeOcId = useAppStore((s) => s.activeOcId);
  const selectedNode = useAppStore((s) => s.selectedNode);
  const setActiveOcId = useAppStore((s) => s.setActiveOcId);
  const setSelectedNode = useAppStore((s) => s.setSelectedNode);
  const navigatorWidth = useAppStore((s) => s.navigatorWidth);
  const setNavigatorWidth = useAppStore((s) => s.setNavigatorWidth);

  // URL param sync: /oc/:id sets the selected node to an OC
  useEffect(() => {
    if (id) {
      setActiveOcId(id);
      setSelectedNode({ type: "operational_capability", id });
    }
  }, [id, setActiveOcId, setSelectedNode]);

  // Determine what to show — URL param OC takes priority, then selectedNode
  const ocId = selectedNode?.type === "operational_capability"
    ? selectedNode.id
    : (id ?? activeOcId);
  const { data: ocDetail, error: ocError, isLoading: ocLoading } = useOcDetail(
    selectedNode?.type === "operational_capability" ? selectedNode.id : (id ?? null),
  );

  const bodyStyle = useMemo(
    () => ({ "--nav-width": `${String(navigatorWidth)}px` }) as React.CSSProperties,
    [navigatorWidth],
  );

  const renderDocument = () => {
    // If we have a selectedNode, render its document
    if (selectedNode) {
      switch (selectedNode.type) {
        case "value_stream":
          return <ValueStreamDoc id={selectedNode.id} />;
        case "business_capability":
          return <BusinessCapabilityDoc id={selectedNode.id} />;
        case "operational_capability":
          if (ocLoading) {
            return <div className="editor-empty"><div className="editor-empty-hint">Loading...</div></div>;
          }
          if (ocError) {
            return (
              <div className="error-boundary">
                <div className="error-boundary-icon">!</div>
                <div className="error-boundary-label">Failed to load OC</div>
                <div className="error-boundary-detail">{ocError.message}</div>
              </div>
            );
          }
          if (ocDetail) return <OcDoc detail={ocDetail} />;
          return <div className="editor-empty"><div className="editor-empty-hint">Loading...</div></div>;
        case "business_process":
          return <BPDoc id={selectedNode.id} />;
      }
    }

    // Legacy: URL-based OC loading (from /oc/:id or queue click)
    if (ocId && !selectedNode) {
      if (ocLoading) {
        return <div className="editor-empty"><div className="editor-empty-hint">Loading...</div></div>;
      }
      if (ocError) {
        return (
          <div className="error-boundary">
            <div className="error-boundary-icon">!</div>
            <div className="error-boundary-label">Failed to load OC</div>
            <div className="error-boundary-detail">{ocError.message}</div>
          </div>
        );
      }
      if (ocDetail) return <OcDoc detail={ocDetail} />;
    }

    // Empty state
    return (
      <div className="editor-empty">
        <div className="editor-empty-title">Ellucian HEEAR</div>
        <div className="editor-empty-hint">
          Select a capability from the navigator to begin reviewing.
        </div>
      </div>
    );
  };

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-nav">Skip to main content</a>
      <TopBar ocDetail={selectedNode?.type === "operational_capability" ? (ocDetail ?? null) : null} />
      <div className="app-body" style={bodyStyle}>
        <nav className="navigator-landmark" aria-label="Document navigation">
          <ErrorBoundary fallbackLabel="Navigator failed to load">
            <Navigator activeOcId={ocId ?? null} />
          </ErrorBoundary>
        </nav>
        <ResizeHandle onResize={setNavigatorWidth} />
        <main id="main-content" className="editor-panel">
          <ErrorBoundary fallbackLabel="Document failed to load">
            {renderDocument()}
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}

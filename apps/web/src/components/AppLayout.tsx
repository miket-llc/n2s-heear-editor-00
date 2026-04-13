import { useParams, useLocation } from "react-router-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "../store/app-store";
import { useOcDetail } from "../lib/hooks";
import { ErrorBoundary } from "./ErrorBoundary";
import { ResizeHandle } from "./ResizeHandle";
import { TopBar } from "./TopBar";
import { Navigator } from "./Navigator";
import { ActivityBar } from "./ActivityBar";
import { HealSidebar } from "./HealSidebar";
import { HealMode } from "./HealMode";
import { AmplifyNavigatorPanel } from "./AmplifyNavigatorPanel";
import { AmplifyDocPlaceholder } from "./AmplifyDocPlaceholder";
import { ValueStreamDoc } from "./ValueStreamDoc";
import { BusinessCapabilityDoc } from "./BusinessCapabilityDoc";
import { OcDoc } from "./OcDoc";
import { BPDoc } from "./BPDoc";
import { ReviewWorkspace } from "./review/ReviewWorkspace";

const ACTIVITY_BAR_WIDTH = 64;

export function AppLayout() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const activeOcId = useAppStore((s) => s.activeOcId);
  const selectedNode = useAppStore((s) => s.selectedNode);
  const setActiveOcId = useAppStore((s) => s.setActiveOcId);
  const setSelectedNode = useAppStore((s) => s.setSelectedNode);
  const navigatorWidth = useAppStore((s) => s.navigatorWidth);
  const setNavigatorWidth = useAppStore((s) => s.setNavigatorWidth);
  const activeMode = useAppStore((s) => s.activeMode);
  const setActiveMode = useAppStore((s) => s.setActiveMode);

  // Infer mode from URL on mount
  const didInferMode = useRef(false);
  useEffect(() => {
    if (didInferMode.current) return;
    didInferMode.current = true;
    if (location.pathname.startsWith("/queue")) {
      setActiveMode("review");
    } else if (location.pathname.startsWith("/oc/")) {
      setActiveMode("explore");
    }
  }, [location.pathname, setActiveMode]);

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

  const [healTab, setHealTab] = useState("orphans");
  const [healScope, setHealScope] = useState<{ type: "all" | "vs" | "bc"; id?: string; title?: string }>({ type: "all" });

  const renderDocument = () => {
    // Mode-specific views
    if (activeMode === "heal") return <HealMode activeTab={healTab} scope={healScope} />;
    if (activeMode === "amplify") return <AmplifyDocPlaceholder />;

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

  // R-05 — Review mode mounts its own distinct workspace; it does NOT
  // share the Navigator with Explore. This cut is the regression
  // fence for R-10 ("Review mode does not mount the generic
  // <Navigator> component"). Explore is the only mode left that
  // renders <Navigator>.
  if (activeMode === "review") {
    return (
      <div className="app-shell">
        <a href="#main-content" className="skip-nav">Skip to main content</a>
        <TopBar />
        <div className="app-body review-shell">
          <ActivityBar />
          <ErrorBoundary fallbackLabel="Review workspace failed to load">
            <ReviewWorkspace />
          </ErrorBoundary>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-nav">Skip to main content</a>
      <TopBar />
      <div className="app-body" style={bodyStyle}>
        <ActivityBar />
        <nav className="navigator-landmark" aria-label="Document navigation">
          <ErrorBoundary fallbackLabel="Navigator failed to load">
            {activeMode === "explore" ? (
              <Navigator activeOcId={ocId ?? null} />
            ) : activeMode === "heal" ? (
              <HealSidebar onScopeChange={setHealScope} activeTab={healTab} onTabChange={setHealTab} />
            ) : (
              <AmplifyNavigatorPanel />
            )}
          </ErrorBoundary>
        </nav>
        <ResizeHandle onResize={setNavigatorWidth} offsetLeft={ACTIVITY_BAR_WIDTH} />
        <main id="main-content" className="editor-panel">
          <ErrorBoundary fallbackLabel="Document failed to load">
            {renderDocument()}
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}

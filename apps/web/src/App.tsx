import { useEffect } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useCurrentUser } from "./lib/hooks";
import { useAppStore } from "./store/app-store";
import { AppLayout } from "./components/AppLayout";
import { ImportPage } from "./components/ImportPage";
import { ExportPage } from "./components/ExportPage";
import { QualityPage } from "./components/QualityPage";

export function App() {
  const { data: user, isLoading, error } = useCurrentUser();
  const setUser = useAppStore((s) => s.setUser);

  useEffect(() => {
    if (user) setUser(user);
  }, [user, setUser]);

  if (isLoading) {
    return (
      <div className="app-loading">Loading...</div>
    );
  }

  if (error || !user) {
    return (
      <div className="app-login">
        <div className="app-login-logo">Ellucian</div>
        <div className="app-login-subtitle">HEEAR Editor</div>
        <div className="app-login-tagline">Unified Capability Model</div>
        <button type="button" className="app-login-btn">
          Sign In
        </button>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<Navigate to="/queue" replace />} />
      <Route path="/queue" element={<AppLayout />} />
      <Route path="/oc/:id" element={<AppLayout />} />
      <Route path="/import" element={<ImportPage />} />
      <Route path="/export" element={<ExportPage />} />
      <Route path="/quality" element={<QualityPage />} />
      <Route path="/settings" element={<AppLayout />} />
    </Routes>
  );
}

import { useEffect } from "react";
import {
  Routes,
  Route,
  Navigate,
  useNavigate,
} from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { setOnUnauthorized } from "./lib/api";
import { AppLayout } from "./components/AppLayout";
import { ImportPage } from "./components/ImportPage";
import { ExportPage } from "./components/ExportPage";
import { QualityPage } from "./components/QualityPage";
import { LoginPage } from "./components/LoginPage";
import { RequireAuth } from "./components/RequireAuth";
import { RequireAdmin } from "./components/RequireAdmin";
import { AssignmentsPage } from "./components/AssignmentsPage";

export function App() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  // R-02: register the 401 interceptor exactly once. apiFetch fires this
  // before throwing UnauthorizedError so the redirect happens even when a
  // caller swallows the error. Cache is cleared so the next /auth/me runs
  // against a fresh session and the login page can re-fetch users.
  useEffect(() => {
    setOnUnauthorized(() => {
      queryClient.clear();
      navigate("/login", { replace: true });
    });
    return () => {
      setOnUnauthorized(null);
    };
  }, [queryClient, navigate]);

  return (
    <Routes>
      {/* Public route — must render before there is a session. */}
      <Route path="/login" element={<LoginPage />} />

      {/* Layout route: every nested child requires a valid session. */}
      <Route element={<RequireAuth />}>
        <Route path="/" element={<Navigate to="/queue" replace />} />
        <Route path="/queue" element={<AppLayout />} />
        {/* R-05 — Review Workspace nested OC state. The AppLayout
            branches on activeMode === "review" and mounts
            ReviewWorkspace, which reads :ocId via useParams. */}
        <Route path="/queue/:ocId" element={<AppLayout />} />
        <Route path="/oc/:id" element={<AppLayout />} />
        <Route path="/import" element={<ImportPage />} />
        <Route path="/export" element={<ExportPage />} />
        <Route path="/quality" element={<QualityPage />} />
        <Route path="/settings" element={<AppLayout />} />

        {/* R-04 — Admin subtree. RequireAdmin renders an inline panel
            (not a redirect) when the current user is impersonating or
            lacks the admin role, so the URL is preserved across an
            impersonation round-trip. The /admin/* namespace is reserved
            for Phase 4 user management and the audit log viewer. */}
        <Route element={<RequireAdmin />}>
          <Route
            path="/admin/assignments"
            element={<AssignmentsPage />}
          />
        </Route>
      </Route>
    </Routes>
  );
}

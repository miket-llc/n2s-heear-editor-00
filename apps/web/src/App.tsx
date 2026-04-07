import { useEffect } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useCurrentUser } from "./lib/hooks";
import { useAppStore } from "./store/app-store";
import { AppLayout } from "./components/AppLayout";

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
        <div className="app-login-logo">HEEAR Editor</div>
        <button type="button" className="app-login-btn">
          Sign in with your Ellucian account
        </button>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<Navigate to="/queue" replace />} />
      <Route path="/queue" element={<AppLayout />} />
      <Route path="/oc/:id" element={<AppLayout />} />
    </Routes>
  );
}

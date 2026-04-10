import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useCurrentUser } from "../lib/hooks";
import { UnauthorizedError } from "../lib/api";
import { AppShell } from "./AppShell";
import { ImpersonationBanner } from "./ImpersonationBanner";

/**
 * Layout route that gates every authenticated route in App.tsx.
 *
 * Behavior:
 *   - Loading      → AppShell skeleton (no flash of unstyled text)
 *   - 401          → redirect to /login with `from` state so the login page
 *                    can return the user to the originally requested URL
 *   - Other errors → render an error panel; do NOT redirect (a transient
 *                    network blip should not throw the user back to /login)
 *   - Success      → render <Outlet /> for the matched child route
 *
 * Used as `<Route element={<RequireAuth />}>...</Route>` in App.tsx so
 * every nested child inherits the gate without per-route wrapping.
 */
export function RequireAuth() {
  const location = useLocation();
  const { data: user, isLoading, error } = useCurrentUser();

  if (isLoading) {
    return <AppShell />;
  }

  if (error instanceof UnauthorizedError || (error && !user)) {
    // 401-only redirect: pass `from` so LoginPage can navigate back after
    // a successful login. The api.ts interceptor has already cleared the
    // cache by this point.
    if (error instanceof UnauthorizedError) {
      return <Navigate to="/login" replace state={{ from: location }} />;
    }
    // Non-401 error path: render an inline failure rather than bouncing.
    return (
      <div className="app-error" role="alert">
        <div className="app-error-title">Could not load your session</div>
        <div className="app-error-message">{(error as Error).message}</div>
      </div>
    );
  }

  if (!user) {
    // Loading finished, no error, no data — race condition shield.
    return <AppShell />;
  }

  // Banner no-ops when user.impersonated_by is null, so unimpersonated
  // users render the Outlet alone. When impersonating, the banner mounts
  // + adds `html.impersonating`, which globals.css uses to push every
  // top-level .app-shell / .auth-shell layout down by the banner height.
  return (
    <>
      <ImpersonationBanner />
      <Outlet />
    </>
  );
}

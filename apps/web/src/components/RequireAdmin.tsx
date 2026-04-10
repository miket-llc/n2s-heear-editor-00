import { Navigate, Outlet } from "react-router-dom";
import { useCurrentUser, useExitImpersonation } from "../lib/hooks";

/**
 * R-04 — Admin-only layout route. Sits as a child of <RequireAuth> in
 * App.tsx so the auth gate runs first; this gate runs second and decides
 * how to handle the admin subtree.
 *
 * Behavior:
 *   - role === "admin" AND not impersonating → render <Outlet />.
 *   - Impersonating (acting reviewer, regardless of underlying admin) →
 *     render the **acting-as-reviewer** panel with a one-click exit.
 *     This is intentionally NOT a redirect: forcing a navigate would
 *     erase the admin's location across the impersonation round-trip.
 *     The whole point of impersonation is "see what they see on this
 *     URL"; the panel preserves the URL and surfaces the read-only state
 *     instead of looking like a generic 403.
 *   - Not admin (no impersonation) → redirect to /. The link in UserMenu
 *     is admin-gated so this is defensive against a bookmarked URL or a
 *     manual address-bar entry; the redirect lands the reviewer back on
 *     their queue rather than parking them at a 403.
 *
 * Reuses `useCurrentUser()` from RequireAuth — TanStack Query dedupes the
 * underlying GET /api/auth/me request, so this gate adds zero network
 * cost.
 */
export function RequireAdmin() {
  const { data: user } = useCurrentUser();
  const exit = useExitImpersonation();

  if (!user) {
    // RequireAuth has already gated this — render nothing while it
    // resolves rather than flash an empty panel.
    return null;
  }

  // While impersonating, the acting role IS reviewer (by design — every
  // mutation downstream uses request.user, which is the acting reviewer).
  // The admin's identity is in user.impersonated_by.
  if (user.impersonated_by) {
    return (
      <div className="admin-gate-shell" role="region">
        <div className="admin-gate-panel" data-testid="require-admin-impersonating">
          <div className="admin-gate-icon" aria-hidden="true">
            ⚠
          </div>
          <h2 className="admin-gate-title">This page requires admin role</h2>
          <p className="admin-gate-message">
            You are currently viewing as <strong>{user.display_name}</strong>.
            Exit impersonation to continue managing assignments.
          </p>
          <button
            type="button"
            className="admin-gate-cta"
            onClick={() => {
              exit.mutate();
            }}
            disabled={exit.isPending}
          >
            {exit.isPending ? "Exiting…" : "Exit impersonation"}
          </button>
        </div>
      </div>
    );
  }

  if (user.role !== "admin") {
    return <Navigate to="/" replace data-testid="require-admin-forbidden" />;
  }

  return <Outlet />;
}

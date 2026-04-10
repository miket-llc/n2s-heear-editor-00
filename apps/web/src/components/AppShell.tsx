/**
 * AppShell — minimal chrome skeleton shown while RequireAuth is verifying
 * the session (the brief window between mount and the first /auth/me
 * resolution). Visually consistent with the post-login layout so the user
 * does not see a flash of unstyled "Loading..." text.
 *
 * Pure presentation; no hooks, no state. CSS classes are namespaced
 * `auth-shell-*` to avoid collision with the post-login `.app-shell`
 * layout grid in globals.css.
 */
export function AppShell() {
  return (
    <div className="auth-shell" aria-busy="true" aria-live="polite">
      <div className="auth-shell-topbar">
        <div className="auth-shell-logo">Ellucian</div>
      </div>
      <div className="auth-shell-body">
        <div className="auth-shell-nav">
          <div className="auth-shell-skel auth-shell-skel-nav-item" />
          <div className="auth-shell-skel auth-shell-skel-nav-item" />
          <div className="auth-shell-skel auth-shell-skel-nav-item" />
          <div className="auth-shell-skel auth-shell-skel-nav-item" />
        </div>
        <div className="auth-shell-doc">
          <div className="auth-shell-skel auth-shell-skel-title" />
          <div className="auth-shell-skel auth-shell-skel-line" />
          <div className="auth-shell-skel auth-shell-skel-line" />
          <div className="auth-shell-skel auth-shell-skel-line auth-shell-skel-line-short" />
        </div>
      </div>
      <span className="sr-only">Loading session</span>
    </div>
  );
}

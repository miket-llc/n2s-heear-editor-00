import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useLogin, useUsers } from "../lib/hooks";
import { ApiError } from "../lib/api";
import type { User } from "@heear/shared";

interface LocationState {
  from?: { pathname?: string };
}

/**
 * /login — dev mode user picker. Hits GET /api/auth/users to render every
 * seeded account, click → POST /api/auth/login. On success, navigate back
 * to the `from` location passed by RequireAuth (or `/` if none).
 *
 * No password field. SAML SSO is the production target; this picker is
 * gated by DEV_LOGIN_ENABLED on the API, which returns 404 in production.
 */
export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as LocationState | null)?.from?.pathname ?? "/";

  const { data, isLoading, error: usersError } = useUsers();
  const login = useLogin();
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);

  function handlePick(user: User) {
    setPendingEmail(user.email);
    login.mutate(
      { email: user.email },
      {
        onSuccess: () => {
          navigate(from, { replace: true });
        },
        onSettled: () => {
          setPendingEmail(null);
        },
      },
    );
  }

  return (
    <div className="login-page" role="main">
      <div className="login-card">
        <div className="login-header">
          <div className="login-brand">Ellucian</div>
          <div className="login-title">Consulting Toolkit</div>
          <div className="login-subtitle">Choose a profile to sign in</div>
        </div>

        {isLoading && (
          <div className="login-loading" aria-busy="true">
            Loading accounts…
          </div>
        )}

        {usersError && (
          <div className="login-error" role="alert">
            {usersError instanceof ApiError && usersError.status === 404
              ? "Dev login is disabled in this environment."
              : "Could not load the user list. Try refreshing."}
          </div>
        )}

        {data && (
          <ul className="login-list" aria-label="Available accounts">
            {data.users.map((u) => {
              const isPending = pendingEmail === u.email;
              return (
                <li key={u.id}>
                  <button
                    type="button"
                    className="login-card-btn"
                    onClick={() => {
                      handlePick(u);
                    }}
                    disabled={login.isPending}
                    aria-busy={isPending}
                    data-testid={`login-pick-${u.email}`}
                  >
                    <span className="login-avatar">{initials(u.display_name)}</span>
                    <span className="login-meta">
                      <span className="login-name">{u.display_name}</span>
                      <span className="login-email">{u.email}</span>
                    </span>
                    <span className={`login-role login-role-${u.role}`}>
                      {u.role}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {login.error && (
          <div className="login-error" role="alert">
            {login.error instanceof ApiError && login.error.status === 401
              ? "That account is no longer recognized."
              : "Login failed. Try again."}
          </div>
        )}
      </div>
    </div>
  );
}

function initials(name: string): string {
  return name
    .split(" ")
    .map((w) => w[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

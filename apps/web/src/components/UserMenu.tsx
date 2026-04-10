import { useEffect, useRef, useState } from "react";
import { useCurrentUser, useLogout } from "../lib/hooks";

/**
 * TopBar dropdown for the current user. R-02 ships with a single action
 * (Log out); R-02b adds the Impersonate reviewer entry for admins. The
 * "Switch user" item the original prompt drafted was deliberately dropped
 * to avoid leaking session state across role boundaries.
 *
 * The dropdown also surfaces the user's email and role inside the popover
 * so the avatar+name in the trigger stays compact.
 */
export function UserMenu() {
  const { data: user } = useCurrentUser();
  const logout = useLogout();
  const [open, setOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    function handle(event: MouseEvent) {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handle);
    return () => {
      document.removeEventListener("mousedown", handle);
    };
  }, [open]);

  // Close on Escape.
  useEffect(() => {
    if (!open) return;
    function handle(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", handle);
    return () => {
      document.removeEventListener("keydown", handle);
    };
  }, [open]);

  if (!user) return null;

  const name = user.display_name;
  const initials = name
    .split(" ")
    .map((w) => w[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="user-menu" ref={popoverRef}>
      <button
        type="button"
        className="user-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => !v);
        }}
      >
        <span className="avatar">{initials}</span>
        <span className="user-menu-name">{name}</span>
      </button>
      {open && (
        <div className="user-menu-popover" role="menu">
          <div className="user-menu-header">
            <div className="user-menu-header-name">{name}</div>
            <div className="user-menu-header-email">{user.email}</div>
            <div className={`user-menu-header-role user-menu-header-role-${user.role}`}>
              {user.role}
            </div>
          </div>
          <button
            type="button"
            role="menuitem"
            className="user-menu-item"
            onClick={() => {
              setOpen(false);
              logout.mutate();
            }}
            disabled={logout.isPending}
          >
            Log out
          </button>
        </div>
      )}
    </div>
  );
}

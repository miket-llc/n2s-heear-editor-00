import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCurrentUser, useLogout } from "../lib/hooks";
import { ImpersonatePickerModal } from "./ImpersonatePickerModal";

/**
 * TopBar dropdown for the current user. Items:
 *
 *   - Log out                     (always)
 *   - Impersonate reviewer…       (R-02b, admins only, hidden while already
 *                                  impersonating because the acting user is
 *                                  a reviewer at that point)
 *
 * The original prompt drafted a "Switch user" item; it was dropped on
 * review to avoid leaking session state across role boundaries.
 */
export function UserMenu() {
  const { data: user } = useCurrentUser();
  const logout = useLogout();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click. The impersonate modal is a sibling
  // of the popover, so clicking into it correctly does NOT count as an
  // outside click against the popoverRef (the popover is already closed
  // by the time the modal opens).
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

  // Show the Impersonate item only to admins who are NOT currently
  // impersonating. While impersonating, `user.role === "reviewer"` (the
  // acting user), so the check naturally fails — but the explicit
  // `impersonated_by === null` check keeps intent obvious.
  const canImpersonate =
    user.role === "admin" && user.impersonated_by === null;

  return (
    <div className="user-menu" ref={popoverRef}>
      <button
        type="button"
        className="user-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open ? "true" : "false"}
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
          {canImpersonate && (
            <>
              <button
                type="button"
                role="menuitem"
                className="user-menu-item"
                onClick={() => {
                  setOpen(false);
                  navigate("/admin/assignments");
                }}
                data-testid="user-menu-assignments"
              >
                Assignments
              </button>
              <button
                type="button"
                role="menuitem"
                className="user-menu-item"
                onClick={() => {
                  setOpen(false);
                  setPickerOpen(true);
                }}
              >
                Impersonate reviewer…
              </button>
            </>
          )}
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
      {pickerOpen && (
        <ImpersonatePickerModal
          onClose={() => {
            setPickerOpen(false);
          }}
        />
      )}
    </div>
  );
}

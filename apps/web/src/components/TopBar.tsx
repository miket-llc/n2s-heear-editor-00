import { useAppStore } from "../store/app-store";
import type { OcDetail } from "../lib/hooks";

export function TopBar({ ocDetail }: { ocDetail: OcDetail | null }) {
  const user = useAppStore((s) => s.user);
  const initials = user
    ? user.display_name
        .split(" ")
        .map((w) => w[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "";

  return (
    <div className="topbar">
      <div className="topbar-logo">
        HEEAR <span className="topbar-logo-dim">Editor</span>
      </div>
      {ocDetail && (
        <div className="breadcrumb">
          <span className="breadcrumb-item">{ocDetail.vs_title}</span>
          <span className="breadcrumb-sep">&rsaquo;</span>
          <span className="breadcrumb-item">{ocDetail.bc_title}</span>
          <span className="breadcrumb-sep">&rsaquo;</span>
          <span className="breadcrumb-current">{ocDetail.title}</span>
        </div>
      )}
      <div className="topbar-spacer" />
      {user && (
        <div className="topbar-user">
          <div className="avatar">{initials}</div>
          {user.display_name}
        </div>
      )}
    </div>
  );
}

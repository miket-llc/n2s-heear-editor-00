import { Link } from "react-router-dom";
import { useAppStore } from "../store/app-store";
import type { OcDetail } from "../lib/hooks";

export function TopBar({ ocDetail }: { ocDetail: OcDetail | null }) {
  const user = useAppStore((s) => s.user);
  const setNavigatorMode = useAppStore((s) => s.setNavigatorMode);

  const initials = user
    ? user.display_name
        .split(" ")
        .map((w) => w[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "";

  const handleBreadcrumbClick = () => {
    setNavigatorMode("hierarchy");
  };

  return (
    <div className="topbar">
      <div className="topbar-logo">
        HEEAR <span className="topbar-logo-dim">Editor</span>
      </div>
      {ocDetail && (
        <div className="breadcrumb">
          <Link to="/queue" className="breadcrumb-item breadcrumb-btn" onClick={handleBreadcrumbClick}>
            {ocDetail.vs_title}
          </Link>
          <span className="breadcrumb-sep">&rsaquo;</span>
          <Link to="/queue" className="breadcrumb-item breadcrumb-btn" onClick={handleBreadcrumbClick}>
            {ocDetail.bc_title}
          </Link>
          <span className="breadcrumb-sep">&rsaquo;</span>
          <span className="breadcrumb-current">{ocDetail.title}</span>
        </div>
      )}
      <div className="topbar-spacer" />
      <div className="topbar-nav">
        <Link to="/import" className="topbar-nav-link">Import</Link>
        <Link to="/export" className="topbar-nav-link">Export</Link>
        {user?.role === "admin" && (
          <Link to="/quality" className="topbar-nav-link">Quality</Link>
        )}
      </div>
      {user && (
        <div className="topbar-user">
          <div className="avatar">{initials}</div>
          {user.display_name}
        </div>
      )}
    </div>
  );
}

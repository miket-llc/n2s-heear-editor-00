import { Link, useLocation } from "react-router-dom";
import { useAppStore } from "../store/app-store";
import type { OcDetail } from "../lib/hooks";

function SunIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="5" />
      <line x1="12" y1="1" x2="12" y2="3" />
      <line x1="12" y1="21" x2="12" y2="23" />
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
      <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
      <line x1="1" y1="12" x2="3" y2="12" />
      <line x1="21" y1="12" x2="23" y2="12" />
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
      <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

export function TopBar({ ocDetail }: { ocDetail: OcDetail | null }) {
  const user = useAppStore((s) => s.user);
  const setNavigatorMode = useAppStore((s) => s.setNavigatorMode);
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const location = useLocation();

  const isLight = theme === "light";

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
        Ellucian
        <span className="topbar-logo-sep">|</span>
        <span className="topbar-logo-dim">HEEAR</span>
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
      <nav className="topbar-nav" aria-label="Main navigation">
        <Link to="/import" className="topbar-nav-link" aria-current={location.pathname === "/import" ? "page" : undefined}>Import</Link>
        <Link to="/export" className="topbar-nav-link" aria-current={location.pathname === "/export" ? "page" : undefined}>Export</Link>
        {user?.role === "admin" && (
          <Link to="/quality" className="topbar-nav-link" aria-current={location.pathname === "/quality" ? "page" : undefined}>Quality</Link>
        )}
      </nav>
      <button
        type="button"
        className="theme-toggle-btn"
        onClick={toggleTheme}
        aria-label={isLight ? "Switch to dark mode" : "Switch to light mode"}
        title={isLight ? "Switch to dark mode" : "Switch to light mode"}
      >
        {isLight ? <MoonIcon /> : <SunIcon />}
      </button>
      {user && (
        <div className="topbar-user">
          <div className="avatar">{initials}</div>
          {user.display_name}
        </div>
      )}
    </div>
  );
}

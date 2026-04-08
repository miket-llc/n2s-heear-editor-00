import { useNavigate } from "react-router-dom";
import { useAppStore } from "../store/app-store";
import type { OcDetail } from "../lib/hooks";

export function TopBar({ ocDetail }: { ocDetail: OcDetail | null }) {
  const user = useAppStore((s) => s.user);
  const setNavigatorMode = useAppStore((s) => s.setNavigatorMode);
  const navigate = useNavigate();

  const initials = user
    ? user.display_name
        .split(" ")
        .map((w) => w[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "";

  const handleVsClick = () => {
    setNavigatorMode("hierarchy");
    navigate("/queue");
  };

  const handleBcClick = () => {
    if (!ocDetail) return;
    setNavigatorMode("hierarchy");
    navigate("/queue");
  };

  return (
    <div className="topbar">
      <div className="topbar-logo">
        HEEAR <span className="topbar-logo-dim">Editor</span>
      </div>
      {ocDetail && (
        <div className="breadcrumb">
          <button type="button" className="breadcrumb-item breadcrumb-btn" onClick={handleVsClick}>
            {ocDetail.vs_title}
          </button>
          <span className="breadcrumb-sep">&rsaquo;</span>
          <button type="button" className="breadcrumb-item breadcrumb-btn" onClick={handleBcClick}>
            {ocDetail.bc_title}
          </button>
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

import React from "react";
import { ChevronDown, GraduationCap, LogOut, Settings, ShieldCheck } from "lucide-react";

export default function PortalSidebar({
  institution,
  user,
  role,
  allowedNav,
  section,
  appsCount,
  unreadCount,
  onSelectSection,
  onRequestLogout,
}) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-icon">
          <GraduationCap />
        </span>
        Campus<span>Exam</span>
      </div>

      <div className="workspace-label">INSTITUTION</div>
      <div className="workspace">
        <div className="college-mark">{(institution?.institutionName || "C")[0]}</div>
        <div>
          <b>{institution?.institutionName || "Campus University"}</b>
          <small>{user.department || institution?.cellName || "Examination Cell"}</small>
        </div>
        <ChevronDown size={15} />
      </div>

      <div className="nav-label">MENU</div>
      <nav aria-label="Dashboard sections">
        {allowedNav.map(([name, Icon]) => (
          <button
            key={name}
            className={"nav-item " + (section === name ? "active" : "")}
            onClick={() => onSelectSection(name)}
          >
            <Icon size={18} />
            <span>{name}</span>
            {name === "Revaluation" && appsCount > 0 && <i>{appsCount}</i>}
            {name === "Notifications" && unreadCount > 0 && <i>{unreadCount}</i>}
          </button>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <button
          className={"nav-item " + (section === "Settings" ? "active" : "")}
          onClick={() => onSelectSection("Settings")}
        >
          <Settings size={18} />
          Account security
        </button>
        <button
          className={"nav-item " + (section === "Help" ? "active" : "")}
          onClick={() => onSelectSection("Help")}
        >
          <ShieldCheck size={18} />
          Help &amp; guidance
        </button>

        <div className="sidebar-profile">
          <div className="avatar">{user.name?.[0] || role[0]}</div>
          <div className="profile-copy">
            <b>{user.name || role}</b>
            <small>{role}</small>
          </div>
          <button className="signout-button" onClick={onRequestLogout} title="Sign out of CampusExam">
            <LogOut size={16} />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </aside>
  );
}

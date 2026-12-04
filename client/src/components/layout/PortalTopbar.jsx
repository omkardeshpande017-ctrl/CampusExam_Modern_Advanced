import React from "react";
import {
  ArrowUpRight,
  Bell,
  BookOpen,
  ChevronDown,
  LogOut,
  Menu,
  Search,
  Settings,
  Users,
} from "lucide-react";

export default function PortalTopbar({
  section,
  searchQuery,
  onSearchChange,
  allowedNav,
  exams,
  unreadCount,
  user,
  role,
  showUserMenu,
  onToggleUserMenu,
  onToggleMobileNav,
  onSelectSection,
  onRequestLogout,
}) {
  const query = searchQuery.trim().toLowerCase();
  const matchingPages = query ? allowedNav.filter((x) => x[0].toLowerCase().includes(query)).slice(0, 5) : [];
  const matchingExams = query
    ? exams
        .filter(
          (x) =>
            (x.title || "").toLowerCase().includes(query) || (x.subject || "").toLowerCase().includes(query)
        )
        .slice(0, 4)
    : [];

  return (
    <header className="topbar">
      <button className="mobile-menu" onClick={onToggleMobileNav} aria-label="Toggle navigation menu">
        <Menu />
      </button>

      <div className="breadcrumbs">
        Workspace <span>/</span> <b>{section}</b>
      </div>

      <div className="top-actions">
        <div className="search-wrap">
          <div className="searchbox">
            <Search size={16} />
            <input
              value={searchQuery}
              placeholder="Search pages or exams…"
              onChange={(e) => onSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  if (matchingPages[0]) {
                    onSelectSection(matchingPages[0][0]);
                    onSearchChange("");
                  } else if (matchingExams[0]) {
                    onSelectSection("Examinations");
                    onSearchChange("");
                  }
                }
                if (e.key === "Escape") onSearchChange("");
              }}
            />
          </div>

          {query && (
            <div className="search-results">
              <small className="search-results-label">PAGES</small>
              {matchingPages.map(([name, Icon]) => (
                <button
                  key={name}
                  onClick={() => {
                    onSelectSection(name);
                    onSearchChange("");
                  }}
                >
                  <Icon size={15} />
                  {name}
                  <ArrowUpRight size={13} />
                </button>
              ))}
              {matchingExams.map((exam) => (
                <button
                  key={exam._id}
                  onClick={() => {
                    onSelectSection("Examinations");
                    onSearchChange("");
                  }}
                >
                  <BookOpen size={15} />
                  <span>
                    {exam.title || "Examination"}
                    <small>{exam.subject || "Exam schedule"}</small>
                  </span>
                  <ArrowUpRight size={13} />
                </button>
              ))}
              {!matchingPages.length && !matchingExams.length && <p>No matching pages or examinations.</p>}
            </div>
          )}
        </div>

        <button
          className="notification"
          onClick={() => onSelectSection("Notifications")}
          aria-label="Notifications"
        >
          <Bell size={19} />
          {unreadCount > 0 && <i />}
        </button>

        <div className="user-menu-wrap">
          <button className="top-user" onClick={onToggleUserMenu} aria-expanded={showUserMenu}>
            <div className="avatar">{user.name?.[0] || role[0]}</div>
            <div>
              <b>{user.name || role}</b>
              <small>
                {role}
                {user.department ? ` · ${user.department}` : ""}
              </small>
            </div>
            <ChevronDown size={15} />
          </button>

          {showUserMenu && (
            <div className="user-dropdown">
              <div className="dropdown-heading">
                <b>{user.name || role}</b>
                <small>{user.email || `${role} account`}</small>
              </div>
              <button
                onClick={() => {
                  onSelectSection("Profile");
                  onToggleUserMenu(false);
                }}
              >
                <Users size={16} /> My profile
              </button>
              <button
                onClick={() => {
                  onSelectSection("Notifications");
                  onToggleUserMenu(false);
                }}
              >
                <Bell size={16} /> Notifications ({unreadCount})
              </button>
              <button
                onClick={() => {
                  onSelectSection("Settings");
                  onToggleUserMenu(false);
                }}
              >
                <Settings size={16} /> Account security
              </button>
              <button
                className="dropdown-signout"
                onClick={() => {
                  onToggleUserMenu(false);
                  onRequestLogout();
                }}
              >
                <LogOut size={16} /> Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

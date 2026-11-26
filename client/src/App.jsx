import React, { Suspense, lazy, useEffect, useState } from "react";
import LandingPage from "./features/public/LandingPage.jsx";
import AuthScreens from "./features/auth/AuthScreens.jsx";
import {
  AccessDeniedPage,
  AuthErrorPage,
  LegalInfoPage,
  NotFoundPage,
  SessionExpiredPage,
} from "./features/public/StatusPages.jsx";
import LoadingState from "./components/common/LoadingState.jsx";
import { authApi } from "./api/auth.api.js";
import { clearStoredToken, getStoredToken, setStoredToken } from "./api/http.js";
import axios from "axios";
import {
  BookOpen,
  Building2,
  CalendarDays,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  Users,
  Bell,
  ArrowUpRight,
  RefreshCw,
  PenLine,
  History,
} from "lucide-react";

const AccountSecurity = lazy(() => import("./features/auth/AccountSecurity.jsx"));
const OperationsCenter = lazy(() => import("./features/engineering/OperationsCenter.jsx"));
const FacultyAllocation = lazy(() =>
  import("./features/engineering/EngineeringWorkflows.jsx").then((m) => ({ default: m.FacultyAllocation }))
);
const PaperSubmission = lazy(() =>
  import("./features/engineering/EngineeringWorkflows.jsx").then((m) => ({ default: m.PaperSubmission }))
);
const PaperReview = lazy(() =>
  import("./features/engineering/EngineeringWorkflows.jsx").then((m) => ({ default: m.PaperReview }))
);
const ExamRunner = lazy(() => import("./features/exams/pages/ExamRunner.jsx"));
const ExamSchedule = lazy(() => import("./features/student/pages/ExamSchedule.jsx"));
const StudentOverview = lazy(() => import("./features/student/pages/StudentOverview.jsx"));
const EvaluationQueue = lazy(() => import("./features/teacher/pages/EvaluationQueue.jsx"));
const TeacherOverview = lazy(() => import("./features/teacher/pages/TeacherOverview.jsx"));
const ExamControl = lazy(() => import("./features/admin/pages/ExamControl.jsx"));
const ResultApproval = lazy(() => import("./features/admin/pages/ResultApproval.jsx"));
const ResultHistory = lazy(() => import("./features/student/pages/ResultHistory.jsx"));
const AdminOverview = lazy(() => import("./features/admin/pages/AdminOverview.jsx"));
const AcademicStructure = lazy(() => import("./features/admin/pages/AcademicStructure.jsx"));
const UserManagement = lazy(() => import("./features/admin/pages/UserManagement.jsx"));
const QuestionBank = lazy(() => import("./features/admin/pages/QuestionBank.jsx"));
const RevaluationControl = lazy(() => import("./features/admin/pages/RevaluationControl.jsx"));
const AuditLogViewer = lazy(() => import("./features/admin/pages/AuditLogViewer.jsx"));
const HodOverview = lazy(() => import("./features/hod/pages/HodOverview.jsx"));
const DepartmentExams = lazy(() => import("./features/hod/pages/DepartmentExams.jsx"));
const FacultyWorkload = lazy(() => import("./features/hod/pages/FacultyWorkload.jsx"));
const DepartmentReports = lazy(() => import("./features/hod/pages/DepartmentReports.jsx"));
const ReportCenter = lazy(() => import("./features/reports/pages/ReportCenter.jsx"));
const NotificationCenter = lazy(() => import("./features/notifications/pages/NotificationCenter.jsx"));
const RevaluationApplications = lazy(() => import("./features/student/pages/RevaluationApplications.jsx"));
const RevaluationReviews = lazy(() => import("./features/teacher/pages/RevaluationReviews.jsx"));

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || "/api" });

const nav = [
  ["Overview", LayoutDashboard],
  ["Academic structure", Building2],
  ["Examinations", BookOpen],
  ["Exam operations", CalendarDays],
  ["Faculty allocation", Users],
  ["Faculty workload", ClipboardList],
  ["Submit question paper", FileText],
  ["Paper approval", ShieldCheck],
  ["Tablet exam", PenLine],
  ["Question bank", ClipboardList],
  ["Evaluation", PenLine],
  ["Results", BarChart3],
  ["Revaluation", RefreshCw],
  ["Reports", FileText],
  ["Notifications", Bell],
  ["Audit logs", History],
  ["User management", Users],
];

const ROLE_MENUS = {
  Admin: [
    "Overview",
    "Academic structure",
    "Faculty allocation",
    "Question bank",
    "Paper approval",
    "Examinations",
    "Exam operations",
    "Evaluation",
    "Results",
    "Revaluation",
    "Reports",
    "Notifications",
    "Audit logs",
    "User management",
  ],
  HOD: [
    "Overview",
    "Examinations",
    "Exam operations",
    "Faculty workload",
    "Paper approval",
    "Evaluation",
    "Results",
    "Revaluation",
    "Reports",
    "Notifications",
  ],
  Teacher: [
    "Overview",
    "Examinations",
    "Exam operations",
    "Submit question paper",
    "Question bank",
    "Evaluation",
    "Results",
    "Revaluation",
    "Notifications",
  ],
  Student: ["Overview", "Examinations", "Tablet exam", "Results", "Revaluation", "Notifications"],
};

function resolveInitialPublicView() {
  const params = new URLSearchParams(window.location.search);
  if (params.has("token")) return "reset";
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, "") || "/";
  if (path === "/") return "landing";
  if (path === "/login" || path === "/signin") return "login";
  if (path === "/forgot-password") return "forgot";
  if (path === "/reset-password") return "reset";
  if (path === "/register") return "register";
  if (path === "/privacy") return "privacy";
  if (path === "/terms") return "terms";
  if (path === "/session-expired") return "session-expired";
  return "not-found";
}

function App() {
  const [token, setToken] = useState(() => getStoredToken());
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(() => Boolean(getStoredToken()));
  const [publicView, setPublicView] = useState(() => resolveInitialPublicView());
  const [authFatalError, setAuthFatalError] = useState("");
  const [institution, setInstitution] = useState(null);

  const [section, setSection] = useState("Overview");
  const [exams, setExams] = useState([]);
  const [apps, setApps] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toast, setToast] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [examName, setExamName] = useState("");
  const [subject, setSubject] = useState("");
  const [department, setDepartment] = useState("");
  const [course, setCourse] = useState("");
  const [semester, setSemester] = useState("");
  const [date, setDate] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedExamId, setSelectedExamId] = useState("");

  useEffect(() => {
    authApi
      .getInstitution()
      .then((res) => setInstitution(res))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onExpired = () => {
      clearStoredToken();
      delete api.defaults.headers.common.Authorization;
      setToken(null);
      setUser(null);
      setPublicView("session-expired");
      window.history.replaceState({}, "", "/session-expired");
    };
    window.addEventListener("ce:session-expired", onExpired);
    return () => window.removeEventListener("ce:session-expired", onExpired);
  }, []);

  useEffect(() => {
    if (!token) {
      setCheckingAuth(false);
      return;
    }
    setCheckingAuth(true);
    api.defaults.headers.common.Authorization = "Bearer " + token;
    api
      .get("/auth/me")
      .then((r) => {
        setUser(r.data.user);
      })
      .catch(() => {
        clearStoredToken();
        delete api.defaults.headers.common.Authorization;
        setToken(null);
        setUser(null);
        setPublicView("session-expired");
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  useEffect(() => {
    if (!token) return;
    api.defaults.headers.common.Authorization = "Bearer " + token;
    load();
  }, [token]);

  async function load() {
    try {
      const [e, a, n] = await Promise.all([
        api.get("/exams"),
        api.get("/revaluation/applications").catch(() => ({ data: [] })),
        api.get("/notifications?unread=true").catch(() => ({ data: [] })),
      ]);
      setExams(Array.isArray(e.data) ? e.data : []);
      setApps(Array.isArray(a.data) ? a.data : []);
      setUnreadCount(Array.isArray(n.data) ? n.data.length : 0);
    } catch {
      // handled per module
    }
  }

  function navigatePublic(view) {
    setAuthFatalError("");
    setPublicView(view);
    const pathMap = {
      landing: "/",
      login: "/login",
      forgot: "/forgot-password",
      register: "/register",
      privacy: "/privacy",
      terms: "/terms",
      "session-expired": "/session-expired",
    };
    if (pathMap[view]) {
      window.history.replaceState({}, "", pathMap[view]);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function login(t, u, rememberMe = true) {
    setStoredToken(t, rememberMe);
    api.defaults.headers.common.Authorization = "Bearer " + t;
    setToken(t);
    setUser(u);
    setSection("Overview");
    window.history.replaceState({}, "", "/");
  }

  async function logout() {
    try {
      if (api.defaults.headers.common.Authorization) {
        await api.post("/auth/logout").catch(() => {});
      }
    } finally {
      clearStoredToken();
      delete api.defaults.headers.common.Authorization;
      setToken(null);
      setUser(null);
      navigatePublic("landing");
    }
  }

  function notify(s) {
    setToast(s);
    setTimeout(() => setToast(""), 3200);
  }

  async function createExam(e) {
    e.preventDefault();
    try {
      await api.post("/exams", {
        title: examName,
        subject,
        department: department || undefined,
        course: course || undefined,
        semester: semester ? Number(semester) : undefined,
        scheduledAt: date,
        durationMinutes: 60,
        status: "Scheduled",
        autoAssignEligible: true,
      });
      setShowCreate(false);
      setExamName("");
      setSubject("");
      setDepartment("");
      setCourse("");
      setSemester("");
      setDate("");
      await load();
      notify("Examination created successfully.");
    } catch (err) {
      notify(err.response?.data?.message || "Could not create examination.");
    }
  }

  if (checkingAuth) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#f7f8fb" }}>
        <LoadingState label="Verifying your CampusExam session…" />
      </div>
    );
  }

  if (!user) {
    if (publicView === "auth-error") {
      return (
        <AuthErrorPage
          message={authFatalError}
          onRetry={() => navigatePublic("login")}
          onHome={() => navigatePublic("landing")}
        />
      );
    }
    if (publicView === "session-expired") {
      return (
        <SessionExpiredPage
          onSignIn={() => navigatePublic("login")}
          onHome={() => navigatePublic("landing")}
        />
      );
    }
    if (publicView === "privacy" || publicView === "terms") {
      return (
        <LegalInfoPage mode={publicView} institution={institution} onBack={() => navigatePublic("landing")} />
      );
    }
    if (publicView === "not-found") {
      return (
        <NotFoundPage
          authenticated={false}
          onHome={() => navigatePublic("landing")}
          onSignIn={() => navigatePublic("login")}
        />
      );
    }
    if (["login", "forgot", "reset", "register"].includes(publicView)) {
      return (
        <AuthScreens
          initialScreen={publicView}
          institution={institution}
          onLogin={login}
          onHome={() => navigatePublic("landing")}
          onAuthFatal={(msg) => {
            setAuthFatalError(msg);
            setPublicView("auth-error");
          }}
        />
      );
    }
    return (
      <LandingPage
        institution={institution}
        onOpenAuth={(screen = "login") => navigatePublic(screen)}
        onOpenLegal={(doc) => navigatePublic(doc)}
      />
    );
  }

  const role = user.role || "Student";
  const allowedKeys = ROLE_MENUS[role] || ROLE_MENUS.Student;
  const allowed = nav.filter(([key]) => allowedKeys.includes(key));

  const renderSection = () => {
    if (section === "Overview") {
      if (role === "Admin") {
        return <AdminOverview onNavigate={setSection} onInstitutionUpdated={setInstitution} />;
      }
      if (role === "HOD") return <HodOverview user={user} onNavigate={setSection} />;
      if (role === "Teacher") return <TeacherOverview onNavigate={setSection} />;
      return (
        <StudentOverview
          onNavigate={setSection}
          onOpenExam={(id) => {
            setSelectedExamId(id);
            setSection("Tablet exam");
          }}
        />
      );
    }
    if (section === "Academic structure") {
      return role === "Admin" ? (
        <AcademicStructure />
      ) : (
        <AccessDeniedPage role={role} onReturn={() => setSection("Overview")} onSignOut={logout} />
      );
    }
    if (section === "Faculty allocation") {
      return role === "Admin" ? (
        <FacultyAllocation />
      ) : (
        <AccessDeniedPage role={role} onReturn={() => setSection("Overview")} onSignOut={logout} />
      );
    }
    if (section === "Faculty workload") {
      return ["Admin", "HOD"].includes(role) ? (
        <FacultyWorkload user={user} />
      ) : (
        <AccessDeniedPage role={role} onReturn={() => setSection("Overview")} onSignOut={logout} />
      );
    }
    if (section === "Submit question paper") {
      return role === "Teacher" ? (
        <PaperSubmission />
      ) : (
        <AccessDeniedPage role={role} onReturn={() => setSection("Overview")} onSignOut={logout} />
      );
    }
    if (section === "Paper approval") {
      return ["Admin", "HOD"].includes(role) ? (
        <PaperReview />
      ) : (
        <AccessDeniedPage role={role} onReturn={() => setSection("Overview")} onSignOut={logout} />
      );
    }
    if (section === "Question bank") {
      return ["Admin", "Teacher"].includes(role) ? (
        <QuestionBank />
      ) : (
        <AccessDeniedPage role={role} onReturn={() => setSection("Overview")} onSignOut={logout} />
      );
    }
    if (section === "Examinations") {
      if (role === "Student") {
        return (
          <ExamSchedule
            onOpenExam={(id) => {
              setSelectedExamId(id);
              setSection("Tablet exam");
            }}
          />
        );
      }
      if (role === "HOD") return <DepartmentExams />;
      return <ExamControl role={role} onCreateExam={role === "Admin" ? () => setShowCreate(true) : null} />;
    }
    if (section === "Exam operations") {
      return ["Admin", "HOD", "Teacher"].includes(role) ? (
        <OperationsCenter role={role} />
      ) : (
        <AccessDeniedPage role={role} onReturn={() => setSection("Overview")} onSignOut={logout} />
      );
    }
    if (section === "Tablet exam") {
      return role === "Student" ? (
        <ExamRunner
          user={user}
          initialExamId={selectedExamId}
          onExit={() => {
            setSelectedExamId("");
            setSection("Examinations");
            load();
          }}
        />
      ) : (
        <AccessDeniedPage role={role} onReturn={() => setSection("Overview")} onSignOut={logout} />
      );
    }
    if (section === "Evaluation") {
      return ["Teacher", "Admin", "HOD"].includes(role) ? (
        <EvaluationQueue />
      ) : (
        <AccessDeniedPage role={role} onReturn={() => setSection("Overview")} onSignOut={logout} />
      );
    }
    if (section === "Results") {
      return role === "Student" ? <ResultHistory /> : <ResultApproval role={role} />;
    }
    if (section === "Revaluation") {
      if (role === "Student") return <RevaluationApplications />;
      if (role === "Teacher") return <RevaluationReviews />;
      return <RevaluationControl role={role} />;
    }
    if (section === "Reports") {
      return ["Admin", "HOD"].includes(role) ? (
        role === "HOD" ? (
          <DepartmentReports />
        ) : (
          <ReportCenter role="Admin" />
        )
      ) : (
        <AccessDeniedPage role={role} onReturn={() => setSection("Overview")} onSignOut={logout} />
      );
    }
    if (section === "Notifications") return <NotificationCenter role={role} user={user} onChanged={load} />;
    if (section === "Audit logs") {
      return role === "Admin" ? (
        <AuditLogViewer />
      ) : (
        <AccessDeniedPage role={role} onReturn={() => setSection("Overview")} onSignOut={logout} />
      );
    }
    if (section === "User management" || section === "People & roles") {
      return role === "Admin" ? (
        <UserManagement />
      ) : (
        <AccessDeniedPage role={role} onReturn={() => setSection("Overview")} onSignOut={logout} />
      );
    }
    if (section === "Settings") return <AccountSecurity onDone={logout} />;
    if (section === "Profile") {
      return (
        <section className="panel full-panel profile-page">
          <div className="panel-head">
            <div>
              <h3>My profile</h3>
              <p>Your CampusExam institutional account details</p>
            </div>
            <button className="secondary" onClick={() => setSection("Settings")}>
              <Settings size={15} /> Security settings
            </button>
          </div>
          <div className="profile-summary">
            <div className="profile-avatar-large">{user.name?.[0] || role[0]}</div>
            <div>
              <h2>{user.name || "CampusExam user"}</h2>
              <p>{user.email || "Email not available"}</p>
              <span className="status blue-status">{role}</span>
            </div>
          </div>
          <div className="profile-detail-grid">
            <div>
              <small>Full name</small>
              <b>{user.name || "Not provided"}</b>
            </div>
            <div>
              <small>Email address</small>
              <b>{user.email || "Not provided"}</b>
            </div>
            <div>
              <small>Role</small>
              <b>{role}</b>
            </div>
            <div>
              <small>Department</small>
              <b>{user.department || "Not assigned"}</b>
            </div>
            {user.studentId && (
              <div>
                <small>Student ID</small>
                <b>{user.studentId}</b>
              </div>
            )}
            {user.course && (
              <div>
                <small>Course / Semester</small>
                <b>
                  {user.course?.name || user.course}
                  {user.semester ? ` · Sem ${user.semester}` : ""}
                  {user.section ? ` (${user.section})` : ""}
                </b>
              </div>
            )}
          </div>
        </section>
      );
    }
    if (section === "Help") {
      return (
        <section className="panel full-panel help-page">
          <div className="panel-head">
            <div>
              <h3>Help &amp; guidance</h3>
              <p>Quick answers for everyday examination tasks</p>
            </div>
          </div>
          <div className="help-grid">
            <article>
              <BookOpen size={20} />
              <h4>Examinations</h4>
              <p>
                Use Examinations and Exam Operations to monitor schedules, check readiness, or start tests.
              </p>
              <button className="text-action" onClick={() => setSection("Examinations")}>
                Open examinations <ArrowUpRight size={14} />
              </button>
            </article>
            <article>
              <ShieldCheck size={20} />
              <h4>Account access</h4>
              <p>Keep your password private and review security settings regularly.</p>
              <button className="text-action" onClick={() => setSection("Settings")}>
                Account security <ArrowUpRight size={14} />
              </button>
            </article>
            <article>
              <BarChart3 size={20} />
              <h4>Results &amp; revaluation</h4>
              <p>Check Results and Revaluation for published marks, windows and revised results.</p>
              <button className="text-action" onClick={() => setSection("Results")}>
                View results <ArrowUpRight size={14} />
              </button>
            </article>
          </div>
        </section>
      );
    }
    return <NotFoundPage authenticated onHome={() => setSection("Overview")} />;
  };

  return (
    <div className={"app-shell " + (mobileNavOpen ? "mobile-nav-open" : "")}>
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
        <nav>
          {allowed.map(([name, Icon]) => (
            <button
              key={name}
              className={"nav-item " + (section === name ? "active" : "")}
              onClick={() => {
                setSection(name);
                setMobileNavOpen(false);
                if (name !== "Tablet exam") setSelectedExamId("");
              }}
            >
              <Icon size={18} />
              <span>{name}</span>
              {name === "Revaluation" && apps.length > 0 && <i>{apps.length}</i>}
              {name === "Notifications" && unreadCount > 0 && <i>{unreadCount}</i>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button
            className={"nav-item " + (section === "Settings" ? "active" : "")}
            onClick={() => {
              setSection("Settings");
              setMobileNavOpen(false);
            }}
          >
            <Settings size={18} />
            Account security
          </button>
          <button
            className={"nav-item " + (section === "Help" ? "active" : "")}
            onClick={() => {
              setSection("Help");
              setMobileNavOpen(false);
            }}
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
            <button
              className="signout-button"
              onClick={() => setConfirmLogout(true)}
              title="Sign out of CampusExam"
            >
              <LogOut size={16} />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </aside>
      {mobileNavOpen && <div className="mobile-nav-backdrop" onClick={() => setMobileNavOpen(false)} />}

      <main className="main">
        <header className="topbar">
          <button
            className="mobile-menu"
            onClick={() => setMobileNavOpen((v) => !v)}
            aria-label="Toggle navigation menu"
          >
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
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      const match = allowed.find((x) =>
                        x[0].toLowerCase().includes(searchQuery.trim().toLowerCase())
                      );
                      if (match) {
                        setSection(match[0]);
                        setSearchQuery("");
                      } else if (
                        exams.some((x) =>
                          (x.title || "").toLowerCase().includes(searchQuery.trim().toLowerCase())
                        )
                      ) {
                        setSection("Examinations");
                        setSearchQuery("");
                      }
                    }
                    if (e.key === "Escape") setSearchQuery("");
                  }}
                />
              </div>
              {searchQuery.trim() && (
                <div className="search-results">
                  <small className="search-results-label">PAGES</small>
                  {allowed
                    .filter((x) => x[0].toLowerCase().includes(searchQuery.trim().toLowerCase()))
                    .slice(0, 5)
                    .map(([name, Icon]) => (
                      <button
                        key={name}
                        onClick={() => {
                          setSection(name);
                          setSearchQuery("");
                        }}
                      >
                        <Icon size={15} />
                        {name}
                        <ArrowUpRight size={13} />
                      </button>
                    ))}
                  {exams
                    .filter(
                      (x) =>
                        (x.title || "").toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
                        (x.subject || "").toLowerCase().includes(searchQuery.trim().toLowerCase())
                    )
                    .slice(0, 4)
                    .map((exam) => (
                      <button
                        key={exam._id}
                        onClick={() => {
                          setSection("Examinations");
                          setSearchQuery("");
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
                </div>
              )}
            </div>

            <button
              className="notification"
              onClick={() => setSection("Notifications")}
              aria-label="Notifications"
            >
              <Bell size={19} />
              {unreadCount > 0 && <i />}
            </button>

            <div className="user-menu-wrap">
              <button
                className="top-user"
                onClick={() => setShowUserMenu((v) => !v)}
                aria-expanded={showUserMenu}
              >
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
                    <small>{user.email || role + " account"}</small>
                  </div>
                  <button
                    onClick={() => {
                      setSection("Profile");
                      setShowUserMenu(false);
                    }}
                  >
                    <Users size={16} /> My profile
                  </button>
                  <button
                    onClick={() => {
                      setSection("Notifications");
                      setShowUserMenu(false);
                    }}
                  >
                    <Bell size={16} /> Notifications ({unreadCount})
                  </button>
                  <button
                    onClick={() => {
                      setSection("Settings");
                      setShowUserMenu(false);
                    }}
                  >
                    <Settings size={16} /> Account security
                  </button>
                  <button
                    className="dropdown-signout"
                    onClick={() => {
                      setShowUserMenu(false);
                      setConfirmLogout(true);
                    }}
                  >
                    <LogOut size={16} /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="content">
          <Suspense fallback={<LoadingState label="Loading workspace module…" />}>{renderSection()}</Suspense>
          <footer>
            © 2026 CampusExam · {institution?.institutionName || "University Examination Portal"}{" "}
            <span>
              {institution?.supportEmail
                ? `Support: ${institution.supportEmail}`
                : "Institutional Examination Control Platform"}
            </span>
          </footer>
        </div>
      </main>

      {showCreate && (
        <div className="modal-backdrop" onClick={() => setShowCreate(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">EXAM MANAGEMENT</div>
                <h2>Create examination</h2>
              </div>
              <button className="icon-button" onClick={() => setShowCreate(false)}>
                ×
              </button>
            </div>
            <form onSubmit={createExam}>
              <label>Examination title</label>
              <input
                value={examName}
                onChange={(e) => setExamName(e.target.value)}
                placeholder="e.g. Semester III — DBMS"
                required
              />
              <label>Subject</label>
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Database Management Systems"
                required
              />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label>Department (optional)</label>
                  <input
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Computer Science"
                  />
                </div>
                <div>
                  <label>Semester (optional)</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={semester}
                    onChange={(e) => setSemester(e.target.value)}
                    placeholder="3"
                  />
                </div>
              </div>
              <label>Course (optional)</label>
              <input value={course} onChange={(e) => setCourse(e.target.value)} placeholder="B.Tech CS" />
              <label>Scheduled date and time</label>
              <input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} required />
              <div className="modal-actions">
                <button type="button" className="secondary" onClick={() => setShowCreate(false)}>
                  Cancel
                </button>
                <button className="primary" type="submit">
                  Create exam <ArrowUpRight size={16} />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {confirmLogout && (
        <div className="dialog-backdrop" role="presentation" onClick={() => setConfirmLogout(false)}>
          <section
            className="dialog signout-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="signout-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="signout-icon">
              <LogOut size={21} />
            </div>
            <h2 id="signout-title">Sign out of CampusExam?</h2>
            <p>You will return to the portal home. Any saved exam work remains safely persisted.</p>
            <div className="modal-actions">
              <button className="secondary" onClick={() => setConfirmLogout(false)}>
                Stay signed in
              </button>
              <button
                className="danger-button"
                onClick={() => {
                  setConfirmLogout(false);
                  logout();
                }}
              >
                Sign out
              </button>
            </div>
          </section>
        </div>
      )}

      {toast && (
        <div className="toast">
          <CheckCircle2 size={18} />
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;

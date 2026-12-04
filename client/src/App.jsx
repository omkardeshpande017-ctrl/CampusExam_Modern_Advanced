import React, { Suspense, lazy, useEffect, useState } from "react";
import axios from "axios";
import { CheckCircle2, LogOut } from "lucide-react";
import LandingPage from "./features/public/LandingPage.jsx";
import AuthScreens from "./features/auth/AuthScreens.jsx";
import {
  AccessDeniedPage,
  AuthErrorPage,
  LegalInfoPage,
  NotFoundPage,
  SessionExpiredPage,
} from "./features/public/StatusPages.jsx";
import { HelpCenterPage, ProfilePage } from "./features/auth/ProfileHelpPages.jsx";
import LoadingState from "./components/common/LoadingState.jsx";
import PortalSidebar from "./components/layout/PortalSidebar.jsx";
import PortalTopbar from "./components/layout/PortalTopbar.jsx";
import CreateExamModal from "./components/layout/CreateExamModal.jsx";
import { NAV_ITEMS, ROLE_MENUS } from "./config/navigation.js";
import { authApi } from "./api/auth.api.js";
import { clearStoredToken, getStoredToken, setStoredToken } from "./api/http.js";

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

  async function createExam(payload) {
    try {
      await api.post("/exams", payload);
      setShowCreate(false);
      await load();
      notify("Examination created successfully.");
      return true;
    } catch (err) {
      notify(err.response?.data?.message || "Could not create examination.");
      return false;
    }
  }

  function openStudentExam(examId) {
    setSelectedExamId(examId);
    setSection("Tablet exam");
  }

  function handleSelectSection(name) {
    setSection(name);
    setMobileNavOpen(false);
    setShowUserMenu(false);
    if (name !== "Tablet exam") setSelectedExamId("");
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
  const allowedNav = NAV_ITEMS.filter(([key]) => allowedKeys.includes(key));

  const renderDenied = () => (
    <AccessDeniedPage role={role} onReturn={() => setSection("Overview")} onSignOut={logout} />
  );

  const renderSection = () => {
    switch (section) {
      case "Overview":
        if (role === "Admin") {
          return <AdminOverview onNavigate={setSection} onInstitutionUpdated={setInstitution} />;
        }
        if (role === "HOD") return <HodOverview user={user} onNavigate={setSection} />;
        if (role === "Teacher") return <TeacherOverview onNavigate={setSection} />;
        return <StudentOverview onNavigate={setSection} onOpenExam={openStudentExam} />;
      case "Academic structure":
        return role === "Admin" ? <AcademicStructure /> : renderDenied();
      case "Faculty allocation":
        return role === "Admin" ? <FacultyAllocation /> : renderDenied();
      case "Faculty workload":
        return ["Admin", "HOD"].includes(role) ? <FacultyWorkload user={user} /> : renderDenied();
      case "Submit question paper":
        return role === "Teacher" ? <PaperSubmission /> : renderDenied();
      case "Paper approval":
        return ["Admin", "HOD"].includes(role) ? <PaperReview /> : renderDenied();
      case "Question bank":
        return ["Admin", "Teacher"].includes(role) ? <QuestionBank /> : renderDenied();
      case "Examinations":
        if (role === "Student") return <ExamSchedule onOpenExam={openStudentExam} />;
        if (role === "HOD") return <DepartmentExams />;
        return <ExamControl role={role} onCreateExam={role === "Admin" ? () => setShowCreate(true) : null} />;
      case "Exam operations":
        return ["Admin", "HOD", "Teacher"].includes(role) ? <OperationsCenter role={role} /> : renderDenied();
      case "Tablet exam":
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
          renderDenied()
        );
      case "Evaluation":
        return ["Teacher", "Admin", "HOD"].includes(role) ? <EvaluationQueue /> : renderDenied();
      case "Results":
        return role === "Student" ? <ResultHistory /> : <ResultApproval role={role} />;
      case "Revaluation":
        if (role === "Student") return <RevaluationApplications />;
        if (role === "Teacher") return <RevaluationReviews />;
        return <RevaluationControl role={role} />;
      case "Reports":
        if (!["Admin", "HOD"].includes(role)) return renderDenied();
        return role === "HOD" ? <DepartmentReports /> : <ReportCenter role="Admin" />;
      case "Notifications":
        return <NotificationCenter role={role} user={user} onChanged={load} />;
      case "Audit logs":
        return role === "Admin" ? <AuditLogViewer /> : renderDenied();
      case "User management":
      case "People & roles":
        return role === "Admin" ? <UserManagement /> : renderDenied();
      case "Settings":
        return <AccountSecurity onDone={logout} />;
      case "Profile":
        return <ProfilePage user={user} role={role} onNavigate={setSection} />;
      case "Help":
        return <HelpCenterPage onNavigate={setSection} />;
      default:
        return <NotFoundPage authenticated onHome={() => setSection("Overview")} />;
    }
  };

  return (
    <div className={"app-shell " + (mobileNavOpen ? "mobile-nav-open" : "")}>
      <PortalSidebar
        institution={institution}
        user={user}
        role={role}
        allowedNav={allowedNav}
        section={section}
        appsCount={apps.length}
        unreadCount={unreadCount}
        onSelectSection={handleSelectSection}
        onRequestLogout={() => setConfirmLogout(true)}
      />
      {mobileNavOpen && <div className="mobile-nav-backdrop" onClick={() => setMobileNavOpen(false)} />}

      <main className="main">
        <PortalTopbar
          section={section}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          allowedNav={allowedNav}
          exams={exams}
          unreadCount={unreadCount}
          user={user}
          role={role}
          showUserMenu={showUserMenu}
          onToggleUserMenu={() => setShowUserMenu((v) => !v)}
          onToggleMobileNav={() => setMobileNavOpen((v) => !v)}
          onSelectSection={handleSelectSection}
          onRequestLogout={() => {
            setShowUserMenu(false);
            setConfirmLogout(true);
          }}
        />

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

      <CreateExamModal open={showCreate} onClose={() => setShowCreate(false)} onSubmit={createExam} />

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

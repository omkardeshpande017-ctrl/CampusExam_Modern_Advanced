import React from "react";
import { AlertTriangle, ArrowLeft, Clock3, FileQuestion, GraduationCap, ShieldAlert } from "lucide-react";

function StatusShell({ icon: Icon, badge, title, description, actions, tone = "blue" }) {
  return (
    <div className="status-page-shell">
      <header className="status-page-header">
        <div className="brand" style={{ color: "#0f172a" }}>
          <span className="brand-icon">
            <GraduationCap />
          </span>
          Campus<span>Exam</span>
        </div>
      </header>
      <main className="status-page-card" role="main">
        <div className={`status-page-icon tone-${tone}`}>
          <Icon size={28} />
        </div>
        <div className="portal-eyebrow">{badge}</div>
        <h1>{title}</h1>
        <p>{description}</p>
        <div className="status-page-actions">{actions}</div>
      </main>
    </div>
  );
}

export function SessionExpiredPage({ onSignIn, onHome }) {
  return (
    <StatusShell
      icon={Clock3}
      tone="amber"
      badge="SESSION EXPIRED · 401"
      title="Your session has expired"
      description="For account and examination security, your sign-in session is no longer active. Sign in again to resume where you left off. Any unsynced handwriting drafts remain saved locally in your browser."
      actions={
        <>
          <button type="button" className="portal-btn portal-btn-primary" onClick={onSignIn}>
            Sign In Again
          </button>
          <button type="button" className="portal-btn portal-btn-secondary" onClick={onHome}>
            <ArrowLeft size={15} /> Back to Home
          </button>
        </>
      }
    />
  );
}

export function AuthErrorPage({ message, onRetry, onHome }) {
  return (
    <StatusShell
      icon={AlertTriangle}
      tone="red"
      badge="AUTHENTICATION ERROR"
      title="We could not verify your sign-in"
      description={
        message ||
        "An error occurred while verifying your credentials or recovery link. Check your network connection and try signing in again."
      }
      actions={
        <>
          <button type="button" className="portal-btn portal-btn-primary" onClick={onRetry}>
            Return to Sign In
          </button>
          <button type="button" className="portal-btn portal-btn-secondary" onClick={onHome}>
            <ArrowLeft size={15} /> Back to Home
          </button>
        </>
      }
    />
  );
}

export function AccessDeniedPage({ role, onReturn, onSignOut }) {
  return (
    <StatusShell
      icon={ShieldAlert}
      tone="red"
      badge="ACCESS DENIED · 403"
      title="Permission required for this workspace"
      description={`Your current role (${role || "Account"}) is not authorized to open this resource. Return to your assigned workspace or contact your CampusExam administrator.`}
      actions={
        <>
          <button type="button" className="portal-btn portal-btn-primary" onClick={onReturn}>
            Return to My Dashboard
          </button>
          {onSignOut && (
            <button type="button" className="portal-btn portal-btn-secondary" onClick={onSignOut}>
              Switch Account
            </button>
          )}
        </>
      }
    />
  );
}

export function NotFoundPage({ onHome, onSignIn, authenticated = false }) {
  return (
    <StatusShell
      icon={FileQuestion}
      tone="blue"
      badge="PAGE NOT FOUND · 404"
      title="This portal page does not exist"
      description="The URL or workspace section you requested could not be found. Check the address or return to CampusExam."
      actions={
        <>
          <button type="button" className="portal-btn portal-btn-primary" onClick={onHome}>
            {authenticated ? "Return to Dashboard" : "Return to Home"}
          </button>
          {!authenticated && onSignIn && (
            <button type="button" className="portal-btn portal-btn-secondary" onClick={onSignIn}>
              Sign In
            </button>
          )}
        </>
      }
    />
  );
}

export function LegalInfoPage({ mode = "privacy", institution, onBack }) {
  const isPrivacy = mode === "privacy";
  return (
    <div className="status-page-shell">
      <header className="status-page-header">
        <button type="button" className="portal-btn portal-btn-secondary" onClick={onBack}>
          <ArrowLeft size={15} /> Back to Portal
        </button>
      </header>
      <main className="status-page-card legal-card" role="main">
        <div className="portal-eyebrow">CAMPUSEXAM · INSTITUTIONAL POLICY</div>
        <h1>{isPrivacy ? "Privacy & Examination Data Policy" : "Terms of Institutional Use"}</h1>
        {isPrivacy ? (
          <div className="legal-copy">
            <p>
              <strong>Data Purpose:</strong> CampusExam processes student, faculty, and administrator records
              strictly to conduct academic examinations, handwritten digital assessments, faculty evaluation,
              result publication, and revaluation workflows for{" "}
              {institution?.institutionName || "the subscribing university"}.
            </p>
            <p>
              <strong>Data Integrity &amp; Isolation:</strong> Examination question papers remain confidential
              prior to scheduled access. Submitted answer booklets and finalized evaluations are preserved
              with full audit history and role-based access enforcement.
            </p>
            <p>
              <strong>Credentials &amp; Security:</strong> Passwords are stored using salted bcrypt hashes and
              password-reset tokens are stored strictly as short-lived SHA-256 digests.
            </p>
          </div>
        ) : (
          <div className="legal-copy">
            <p>
              <strong>Authorized Access Only:</strong> This platform is reserved for authorized students,
              faculty evaluators, department heads, and examination cell administrators of{" "}
              {institution?.institutionName || "your institution"}.
            </p>
            <p>
              <strong>Academic Integrity:</strong> Examination deadlines are enforced server-side. Attempting
              to tamper with answer sheets, unauthorized endpoints, or another user&apos;s session violates
              institutional examination regulations and is logged in the security audit trail.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}

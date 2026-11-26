import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Mail,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { authApi } from "../../api/auth.api";

function Brand({ onHome }) {
  return (
    <button type="button" className="brand auth-brand-btn" onClick={onHome}>
      <span className="brand-icon">
        <GraduationCap />
      </span>
      Campus<span>Exam</span>
    </button>
  );
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete = "current-password",
  required = true,
  minLength,
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="auth-field">
      <label htmlFor={id}>{label}</label>
      <div className="auth-password-wrap">
        <input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          required={required}
          minLength={minLength}
        />
        <button
          type="button"
          className="password-toggle"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
        >
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
    </div>
  );
}

export default function AuthScreens({
  initialScreen = "login",
  institution = null,
  onLogin,
  onHome,
  onAuthFatal,
}) {
  const urlResetToken = useMemo(() => new URLSearchParams(window.location.search).get("token") || "", []);
  const [screen, setScreen] = useState(() => (urlResetToken ? "reset" : initialScreen || "login"));
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("Student");
  const [department, setDepartment] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [verifyingToken, setVerifyingToken] = useState(false);
  const [tokenValid, setTokenValid] = useState(Boolean(urlResetToken));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [devResetUrl, setDevResetUrl] = useState("");
  const [activeResetToken, setActiveResetToken] = useState(urlResetToken);

  useEffect(() => {
    if (!urlResetToken && initialScreen && ["login", "forgot", "register", "reset"].includes(initialScreen)) {
      setScreen(initialScreen);
    }
  }, [initialScreen, urlResetToken]);

  // Verify reset token validity immediately when reset screen opens
  useEffect(() => {
    if (screen !== "reset") return;
    if (!activeResetToken) {
      setTokenValid(false);
      setError("Password reset link is missing its token. Request a new reset link.");
      return;
    }
    let cancelled = false;
    setVerifyingToken(true);
    setError("");
    authApi
      .verifyResetToken(activeResetToken)
      .then((res) => {
        if (cancelled) return;
        setTokenValid(Boolean(res?.valid));
      })
      .catch((err) => {
        if (cancelled) return;
        setTokenValid(false);
        setError(err?.message || "This password reset link is invalid or has expired. Request a new link.");
      })
      .finally(() => {
        if (!cancelled) setVerifyingToken(false);
      });
    return () => {
      cancelled = true;
    };
  }, [screen, activeResetToken]);

  function go(next) {
    setError("");
    setNotice("");
    setDevResetUrl("");
    setScreen(next);
    if (next !== "reset") {
      window.history.replaceState(
        {},
        "",
        next === "login" ? "/login" : next === "forgot" ? "/forgot-password" : "/"
      );
    }
  }

  async function requestAccount(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    if (newPassword !== confirmPassword) {
      setError("The passwords do not match.");
      setBusy(false);
      return;
    }
    try {
      const response = await authApi.registerRequest({
        name,
        email,
        password: newPassword,
        role,
        department,
      });
      setNotice(response.message || "Your account request has been sent to an Admin for approval.");
      setPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError(err.message || "Could not submit the account request. Please check your details.");
    } finally {
      setBusy(false);
    }
  }

  async function signIn(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await authApi.login({ email, password, rememberMe });
      onLogin(response.token, response.user, rememberMe);
    } catch (err) {
      if (err.status === 503 && onAuthFatal) {
        onAuthFatal(err.message);
        return;
      }
      setError(err.message || "Unable to sign in. Check your credentials and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function requestReset(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    setDevResetUrl("");
    const trimmed = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError("Please enter a valid institutional email address.");
      setBusy(false);
      return;
    }
    try {
      const response = await authApi.requestPasswordReset(trimmed);
      setNotice(
        response.message ||
          "If an active account matches that email, password-reset instructions will be sent."
      );
      if (response.developmentResetUrl && import.meta.env.DEV) {
        setDevResetUrl(response.developmentResetUrl);
      }
    } catch (err) {
      setError(err.message || "Unable to submit password recovery request right now. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    if (newPassword !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    if (!activeResetToken) {
      setError("This reset link is missing its token. Request a new link.");
      return;
    }
    setBusy(true);
    try {
      const response = await authApi.resetPassword(activeResetToken, newPassword);
      setNotice(response.message || "Password updated successfully. You can now sign in.");
      setPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setActiveResetToken("");
      window.history.replaceState({}, "", "/login");
      setScreen("login");
    } catch (err) {
      setError(err.message || "This reset link may be invalid or expired. Request another link.");
    } finally {
      setBusy(false);
    }
  }

  const openDevReset = (e, url) => {
    e.preventDefault();
    try {
      const parsed = new URL(url, window.location.origin);
      const tok = parsed.searchParams.get("token") || "";
      if (tok) {
        setActiveResetToken(tok);
        setTokenValid(true);
        setDevResetUrl("");
        setNotice("");
        setError("");
        window.history.replaceState({}, "", `/reset-password?token=${encodeURIComponent(tok)}`);
        setScreen("reset");
        return;
      }
    } catch {}
    window.location.href = url;
  };

  const isLogin = screen === "login";
  const isForgot = screen === "forgot";
  const isRegister = screen === "register";

  const title = isLogin
    ? "Welcome back"
    : isForgot
      ? "Reset your password"
      : isRegister
        ? "Request an account"
        : "Create a new password";

  const subtitle = isLogin
    ? "Sign in with your institution-issued account to access examinations and evaluations."
    : isForgot
      ? "Enter your institutional email. If the account exists, we will send password-reset instructions."
      : isRegister
        ? "Submit your details. An Admin reviews requests before accounts are activated."
        : "Choose a strong password you have not used previously.";

  return (
    <div className="login-shell auth-shell">
      <section className="login-art auth-art">
        <Brand onHome={onHome} />
        <div className="art-copy">
          <div className="eyebrow">{institution?.institutionName || "DIGITAL UNIVERSITY PORTAL"}</div>
          <h1>
            One campus.
            <br />
            Every exam,
            <br />
            <span>in sync.</span>
          </h1>
          <p>
            Manage question-paper approvals, tablet-based handwritten answer booklets, faculty evaluations and
            official results in one connected examination platform.
          </p>
          <div className="auth-feature-list">
            <div>
              <ShieldCheck size={18} />
              <span>
                <b>Role-based access</b>
                <small>Admin, HOD, Teacher, and Student workspaces</small>
              </span>
            </div>
            <div>
              <KeyRound size={18} />
              <span>
                <b>Secure examination management</b>
                <small>Audited approvals, timers, and encrypted sessions</small>
              </span>
            </div>
            <div>
              <Sparkles size={18} />
              <span>
                <b>Digital examination lifecycle</b>
                <small>From syllabus planning to published transcripts</small>
              </span>
            </div>
          </div>
        </div>
        <div className="art-foot">
          <span>CAMPUSEXAM EXAMINATION PLATFORM</span>
          <span>● INSTITUTIONAL ACCESS</span>
        </div>
      </section>

      <section className="login-panel auth-panel">
        <div className="login-card auth-card">
          <div className="auth-topbar-row">
            <div className="mobile-brand">
              <GraduationCap /> CampusExam
            </div>
            {onHome && (
              <button type="button" className="auth-back" style={{ marginTop: 0 }} onClick={onHome}>
                <ArrowLeft size={14} /> Portal Home
              </button>
            )}
          </div>

          <div className="auth-step-icon">
            {isLogin ? <ShieldCheck /> : isForgot ? <Mail /> : isRegister ? <GraduationCap /> : <KeyRound />}
          </div>
          <div className="eyebrow">
            {isLogin
              ? "INSTITUTIONAL SIGN IN"
              : isForgot
                ? "ACCOUNT RECOVERY"
                : isRegister
                  ? "ADMIN-APPROVED REGISTRATION"
                  : "PASSWORD RESET"}
          </div>
          <h2>{title}</h2>
          <p className="muted">{subtitle}</p>

          {isRegister && (
            <form onSubmit={requestAccount}>
              <div className="auth-field">
                <label htmlFor="register-name">Full name</label>
                <input
                  id="register-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  minLength={2}
                  maxLength={120}
                  required
                />
              </div>
              <div className="auth-field">
                <label htmlFor="register-email">Institutional email</label>
                <input
                  id="register-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  placeholder="you@university.edu"
                  required
                />
              </div>
              <div className="auth-field">
                <label htmlFor="register-role">Requested role</label>
                <select id="register-role" value={role} onChange={(e) => setRole(e.target.value)} required>
                  <option value="Student">Student</option>
                  <option value="Teacher">Teacher</option>
                  <option value="HOD">HOD</option>
                </select>
                <small>Admin accounts can only be provisioned by an existing Admin.</small>
              </div>
              <div className="auth-field">
                <label htmlFor="register-department">Department</label>
                <input
                  id="register-department"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  maxLength={120}
                  placeholder="e.g. Computer Science"
                />
              </div>
              <PasswordField
                id="register-password"
                label="Create password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                minLength={10}
              />
              <PasswordField
                id="register-confirm"
                label="Confirm password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                minLength={10}
              />
              <p className="password-guidance">
                Use 10+ characters including uppercase, lowercase, a number, and a symbol.
              </p>
              <button className="primary full auth-submit" disabled={busy}>
                {busy ? "Submitting request…" : "Submit Registration Request"} <ArrowUpRight size={17} />
              </button>
              <button type="button" className="auth-back" onClick={() => go("login")}>
                <ArrowLeft size={15} /> Back to sign in
              </button>
            </form>
          )}

          {isLogin && (
            <form onSubmit={signIn}>
              <div className="auth-field">
                <label htmlFor="login-email">Institutional email</label>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="username"
                  placeholder="you@university.edu"
                  required
                />
              </div>
              <PasswordField
                id="login-password"
                label="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <div className="auth-inline">
                <label className="auth-remember">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />
                  <span>Keep me signed in</span>
                </label>
                <button type="button" className="auth-link" onClick={() => go("forgot")}>
                  Forgot password?
                </button>
              </div>
              <button className="primary full auth-submit" disabled={busy}>
                {busy ? "Signing in…" : "Sign in to CampusExam"} <ArrowUpRight size={17} />
              </button>
              <button type="button" className="auth-back" onClick={() => go("register")}>
                Request an institutional account
              </button>
            </form>
          )}

          {isForgot && (
            <form onSubmit={requestReset}>
              <div className="auth-field">
                <label htmlFor="reset-email">Institutional email</label>
                <input
                  id="reset-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  placeholder="you@university.edu"
                  required
                />
              </div>
              <button className="primary full auth-submit" disabled={busy}>
                {busy ? "Sending recovery instructions…" : "Send reset instructions"}{" "}
                <ArrowUpRight size={17} />
              </button>
              <button type="button" className="auth-back" onClick={() => go("login")}>
                <ArrowLeft size={15} /> Back to sign in
              </button>
            </form>
          )}

          {screen === "reset" && (
            <form onSubmit={handleResetPassword}>
              {verifyingToken ? (
                <p className="muted">Verifying your reset link…</p>
              ) : (
                <>
                  <PasswordField
                    id="new-password"
                    label="New password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={10}
                  />
                  <p className="password-guidance">
                    Use 10+ characters including uppercase, lowercase, a number, and a symbol.
                  </p>
                  <PasswordField
                    id="confirm-new-password"
                    label="Confirm new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={10}
                  />
                  <button className="primary full auth-submit" disabled={busy || !tokenValid}>
                    {busy ? "Updating password…" : "Update password"} <CheckCircle2 size={17} />
                  </button>
                </>
              )}
              <button type="button" className="auth-back" onClick={() => go("forgot")}>
                <ArrowLeft size={15} /> Request a new reset link
              </button>
            </form>
          )}

          {error && (
            <div className="error auth-message" role="alert">
              {error}
            </div>
          )}

          {notice && (
            <div className="success-message" role="status">
              <CheckCircle2 size={17} />
              <span>{notice}</span>
            </div>
          )}

          {devResetUrl && (
            <div className="dev-reset-box">
              <b>Development Mode Recovery Link</b>
              <p>
                SMTP email delivery is not configured in development. Use this one-time link (15-minute
                expiry) to complete password reset testing.
              </p>
              <a href={devResetUrl} onClick={(e) => openDevReset(e, devResetUrl)}>
                Open password reset <ArrowUpRight size={14} />
              </a>
            </div>
          )}

          <div className="auth-bottom-note">
            <ShieldCheck size={15} />
            <span>
              Protected institutional portal.{" "}
              {institution?.supportEmail
                ? `Need help? ${institution.supportEmail}`
                : "Contact your examination administrator if your account is locked."}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}

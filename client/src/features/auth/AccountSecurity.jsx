import React, { useState } from "react";
import { KeyRound, ShieldCheck, LogOut, CheckCircle2 } from "lucide-react";
import { authApi } from "../../api/auth.api";

export default function AccountSecurity({ onDone }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (newPassword !== confirmPassword) {
      setError("The new passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const response = await authApi.changePassword(currentPassword, newPassword);
      setSuccess(response.message || "Password changed. Please sign in again.");
      setTimeout(() => onDone?.(), 1200);
    } catch (err) {
      setError(err.message || "Unable to change password. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="security-page">
      <div className="security-intro">
        <div className="security-large-icon">
          <ShieldCheck size={25} />
        </div>
        <div>
          <div className="eyebrow">ACCOUNT PROTECTION</div>
          <h2>Security & access</h2>
          <p>
            Keep your CampusExam account protected. Password changes sign out active sessions so you can sign
            in again with the new password.
          </p>
        </div>
      </div>
      <div className="security-grid">
        <section className="panel security-form-panel">
          <div className="panel-head">
            <div>
              <h3>Change password</h3>
              <p>Choose a unique password that you do not use on other sites.</p>
            </div>
            <KeyRound size={20} />
          </div>
          <form onSubmit={submit} className="security-form">
            <label>
              Current password
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </label>
            <label>
              New password
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                minLength={10}
                required
              />
              <small>At least 10 characters, including uppercase, lowercase, a number and a symbol.</small>
            </label>
            <label>
              Confirm new password
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                minLength={10}
                required
              />
            </label>
            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}
            {success && (
              <div className="success-message">
                <CheckCircle2 size={17} />
                {success}
              </div>
            )}
            <button className="primary" disabled={busy}>
              {busy ? "Updating password…" : "Update password"}
            </button>
          </form>
        </section>
        <section className="panel security-checklist">
          <div className="panel-head">
            <div>
              <h3>Security checklist</h3>
              <p>Recommended for college accounts</p>
            </div>
          </div>
          <div className="security-check">
            <span>
              <ShieldCheck size={17} />
            </span>
            <div>
              <b>Use a unique password</b>
              <small>Avoid reusing personal or college portal passwords.</small>
            </div>
          </div>
          <div className="security-check">
            <span>
              <KeyRound size={17} />
            </span>
            <div>
              <b>Never share sign-in details</b>
              <small>Administrators should never ask for your current password.</small>
            </div>
          </div>
          <div className="security-check">
            <span>
              <LogOut size={17} />
            </span>
            <div>
              <b>Sign out on shared devices</b>
              <small>Always end your session on lab or library computers.</small>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

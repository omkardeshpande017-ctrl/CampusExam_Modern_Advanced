import React from "react";
import { ArrowUpRight, BarChart3, BookOpen, Settings, ShieldCheck } from "lucide-react";

export function ProfilePage({ user, role, onNavigate }) {
  return (
    <section className="panel full-panel profile-page">
      <div className="panel-head">
        <div>
          <h3>My profile</h3>
          <p>Your CampusExam institutional account details</p>
        </div>
        <button className="secondary" onClick={() => onNavigate("Settings")}>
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

export function HelpCenterPage({ onNavigate }) {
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
          <p>Use Examinations and Exam Operations to monitor schedules, check readiness, or start tests.</p>
          <button className="text-action" onClick={() => onNavigate("Examinations")}>
            Open examinations <ArrowUpRight size={14} />
          </button>
        </article>
        <article>
          <ShieldCheck size={20} />
          <h4>Account access</h4>
          <p>Keep your password private and review security settings regularly.</p>
          <button className="text-action" onClick={() => onNavigate("Settings")}>
            Account security <ArrowUpRight size={14} />
          </button>
        </article>
        <article>
          <BarChart3 size={20} />
          <h4>Results &amp; revaluation</h4>
          <p>Check Results and Revaluation for published marks, windows and revised results.</p>
          <button className="text-action" onClick={() => onNavigate("Results")}>
            View results <ArrowUpRight size={14} />
          </button>
        </article>
      </div>
    </section>
  );
}

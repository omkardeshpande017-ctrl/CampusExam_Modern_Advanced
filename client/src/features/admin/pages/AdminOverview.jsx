import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Building2,
  CalendarDays,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import PageHeader from "../../../components/common/PageHeader";
import StatCard from "../../../components/common/StatCard";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";
import { reportsApi } from "../../../api/reports.api";
import { operationsApi, paperSubmissionsApi } from "../../../api/exams.api";
import { authApi } from "../../../api/auth.api";

export default function AdminOverview({ onNavigate, onInstitutionUpdated }) {
  const [data, setData] = useState(null);
  const [auditItems, setAuditItems] = useState([]);
  const [pendingPapers, setPendingPapers] = useState([]);
  const [instForm, setInstForm] = useState(null);
  const [savingInst, setSavingInst] = useState(false);
  const [instNotice, setInstNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [inst, audit, papers, brand] = await Promise.all([
        reportsApi.institutional(),
        operationsApi.audit({ limit: 8 }),
        paperSubmissionsApi.list(),
        authApi.getInstitution().catch(() => null),
      ]);
      setData(inst);
      setAuditItems(audit?.items || []);
      setPendingPapers(
        (Array.isArray(papers) ? papers : []).filter((p) =>
          ["Submitted", "Under Review", "Changes Requested"].includes(p.status)
        )
      );
      if (brand) setInstForm(brand);
    } catch (err) {
      setError(err.message || "Could not load institutional overview.");
    } finally {
      setLoading(false);
    }
  }, []);

  const saveInstitution = async (e) => {
    e.preventDefault();
    if (!instForm) return;
    setSavingInst(true);
    setInstNotice("");
    setError("");
    try {
      const updated = await authApi.updateInstitution(instForm);
      setInstForm(updated);
      onInstitutionUpdated?.(updated);
      setInstNotice("Institution branding and support contact details updated.");
    } catch (err) {
      setError(err.message || "Could not save institution configuration.");
    } finally {
      setSavingInst(false);
    }
  };

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading institutional examination overview…" />;

  const kpis = data?.kpis || {};
  const totalExams = Number(kpis.totalExams || 0);
  const examReport = data?.examinations || [];
  const evalDoneExams = examReport.filter(
    (e) => e.evaluatedCount > 0 && e.submittedCount === e.evaluatedCount
  ).length;
  const readinessPct = totalExams ? Math.round(((kpis.scheduledExams || 0) / totalExams) * 100) : 0;
  const evaluationPct = totalExams ? Math.round((evalDoneExams / totalExams) * 100) : 0;
  const publishPct = Number(kpis.passPercentage || 0);

  return (
    <section className="feature-page">
      <PageHeader
        eyebrow="INSTITUTIONAL ADMINISTRATION · SYSTEM OVERVIEW"
        title="Institutional examination control"
        description="Monitor academic structures, faculty allocations, question paper approvals, examination schedules, and result publication across the college."
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="secondary" onClick={load}>
              <RefreshCw size={15} /> Refresh
            </button>
            {onNavigate && (
              <button type="button" className="primary" onClick={() => onNavigate("Examinations")}>
                <CalendarDays size={15} /> Open Exam Control
              </button>
            )}
          </div>
        }
      />

      {error && (
        <div className="error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      <div className="stat-grid">
        <StatCard
          label="Departments & Courses"
          value={`${kpis.totalDepartments ?? 0} / ${kpis.totalCourses ?? 0}`}
          detail={`${kpis.totalSubjects ?? 0} active subjects`}
          icon={<Building2 size={18} />}
        />
        <StatCard
          label="Students & Faculty"
          value={`${kpis.totalStudents ?? 0} / ${kpis.totalFaculty ?? kpis.totalTeachers ?? 0}`}
          detail="Active institutional users"
          icon={<Users size={18} />}
        />
        <StatCard
          label="Examinations"
          value={totalExams}
          detail={`${kpis.scheduledExams ?? 0} live/scheduled · ${kpis.publishedResults ?? 0} results`}
          icon={<BookOpen size={18} />}
        />
        <StatCard
          label="Pending Approvals & Evals"
          value={(kpis.pendingPaperApprovals ?? 0) + (kpis.pendingEvaluations ?? 0)}
          detail={`${kpis.pendingPaperApprovals ?? 0} paper approvals · ${kpis.pendingEvaluations ?? 0} pending evals`}
          icon={<ShieldCheck size={18} />}
        />
      </div>

      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Pending Question Paper Approvals</h2>
              <p>Faculty papers awaiting Admin or HOD verification before exam scheduling.</p>
            </div>
            {onNavigate && (
              <button type="button" className="text-action" onClick={() => onNavigate("Paper approval")}>
                Review queue <ArrowUpRight size={14} />
              </button>
            )}
          </div>
          {pendingPapers.length === 0 ? (
            <EmptyState
              title="No pending paper submissions"
              description="All submitted question papers have been processed."
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>PAPER TITLE</th>
                    <th>DEPARTMENT</th>
                    <th>FACULTY</th>
                    <th>STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingPapers.slice(0, 6).map((p) => (
                    <tr key={p._id}>
                      <td>
                        <b>{p.examTitle || p.title}</b>
                        <div>
                          <small>
                            {p.subject?.name || p.subject?.code || ""} ({p.examType}) · Sem {p.semester}
                          </small>
                        </div>
                      </td>
                      <td>{p.course?.name || "—"}</td>
                      <td>{p.teacher?.name || "Faculty"}</td>
                      <td>
                        <span className="status gray-status">{p.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel activity-panel">
          <div className="panel-heading">
            <div>
              <h2>Institutional Cycle Metrics</h2>
              <p>Completion indicators across exams and results</p>
            </div>
            <Activity size={18} />
          </div>
          <div className="activity-chart">
            <div className="chart-label">
              <span>Live & Scheduled Exams</span>
              <b>{readinessPct}%</b>
            </div>
            <div className="progress">
              <span style={{ width: `${Math.min(100, readinessPct)}%` }} />
            </div>

            <div className="chart-label">
              <span>Fully Evaluated Exams</span>
              <b>{evaluationPct}%</b>
            </div>
            <div className="progress purple-progress">
              <span style={{ width: `${Math.min(100, evaluationPct)}%` }} />
            </div>

            <div className="chart-label">
              <span>Institutional Pass Rate</span>
              <b>{publishPct}%</b>
            </div>
            <div className="progress green-progress">
              <span style={{ width: `${Math.min(100, publishPct)}%` }} />
            </div>
          </div>

          <div className="quick-actions" style={{ marginTop: 18 }}>
            {onNavigate && (
              <>
                <button type="button" onClick={() => onNavigate("Academic structure")}>
                  <span className="quick-icon blue-bg">
                    <Building2 />
                  </span>
                  <span>
                    <b>Academic Structure</b>
                    <small>Departments, courses, semesters & subjects</small>
                  </span>
                  <ArrowUpRight size={15} />
                </button>
                <button type="button" onClick={() => onNavigate("User management")}>
                  <span className="quick-icon purple-bg">
                    <Users />
                  </span>
                  <span>
                    <b>User & CSV Management</b>
                    <small>Create, edit, reset passwords & bulk import</small>
                  </span>
                  <ArrowUpRight size={15} />
                </button>
                <button type="button" onClick={() => onNavigate("Reports")}>
                  <span className="quick-icon green-bg">
                    <BarChart3 />
                  </span>
                  <span>
                    <b>Institutional Reports</b>
                    <small>Performance analytics & CSV exports</small>
                  </span>
                  <ArrowUpRight size={15} />
                </button>
              </>
            )}
          </div>
        </section>
      </div>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Recent Institutional Audit Trail</h2>
            <p>Accountable record of administrative, scheduling, approval and publication actions.</p>
          </div>
          {onNavigate && (
            <button type="button" className="text-action" onClick={() => onNavigate("Audit logs")}>
              Full audit log <ArrowUpRight size={14} />
            </button>
          )}
        </div>
        {auditItems.length === 0 ? (
          <EmptyState
            title="No audit activity yet"
            description="Actions across modules appear here automatically."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>TIMESTAMP</th>
                  <th>ACTOR</th>
                  <th>ACTION</th>
                  <th>RESOURCE</th>
                  <th>NOTES</th>
                </tr>
              </thead>
              <tbody>
                {auditItems.map((log) => (
                  <tr key={log._id}>
                    <td>{new Date(log.createdAt).toLocaleString()}</td>
                    <td>
                      <b>{log.actor?.name || "System"}</b>
                      <div>
                        <small>{log.actor?.role || "—"}</small>
                      </div>
                    </td>
                    <td>
                      <span className="status blue-status">{log.action}</span>
                    </td>
                    <td>{log.resourceType}</td>
                    <td>{log.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {instForm && (
        <section className="panel" style={{ marginTop: 18 }}>
          <div className="panel-heading">
            <div>
              <h2>Institution Portal Branding &amp; Contact Settings</h2>
              <p>
                Configure official university details and support contact information shown on public portal
                pages.
              </p>
            </div>
          </div>
          {instNotice && (
            <div className="success-message" role="status" style={{ marginBottom: 12 }}>
              {instNotice}
            </div>
          )}
          <form onSubmit={saveInstitution} className="people-form">
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 12,
              }}
            >
              <label>
                Institution Name
                <input
                  value={instForm.institutionName || ""}
                  onChange={(e) => setInstForm({ ...instForm, institutionName: e.target.value })}
                  required
                />
              </label>
              <label>
                Examination Cell Title
                <input
                  value={instForm.cellName || ""}
                  onChange={(e) => setInstForm({ ...instForm, cellName: e.target.value })}
                />
              </label>
              <label>
                Support Email
                <input
                  type="email"
                  value={instForm.supportEmail || ""}
                  onChange={(e) => setInstForm({ ...instForm, supportEmail: e.target.value })}
                  placeholder="exams@university.edu"
                />
              </label>
              <label>
                Support Phone
                <input
                  value={instForm.supportPhone || ""}
                  onChange={(e) => setInstForm({ ...instForm, supportPhone: e.target.value })}
                  placeholder="+91 ..."
                />
              </label>
              <label>
                Office Address
                <input
                  value={instForm.officeAddress || ""}
                  onChange={(e) => setInstForm({ ...instForm, officeAddress: e.target.value })}
                />
              </label>
              <label>
                Office Hours
                <input
                  value={instForm.officeHours || ""}
                  onChange={(e) => setInstForm({ ...instForm, officeHours: e.target.value })}
                  placeholder="Mon–Sat, 9:00 AM – 5:00 PM"
                />
              </label>
            </div>
            <div>
              <button type="submit" className="primary" disabled={savingInst}>
                {savingInst ? "Saving settings…" : "Save Portal Branding"}
              </button>
            </div>
          </form>
        </section>
      )}
    </section>
  );
}

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  FileText,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import PageHeader from "../../../components/common/PageHeader";
import StatCard from "../../../components/common/StatCard";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";
import { reportsApi } from "../../../api/reports.api";
import { paperSubmissionsApi } from "../../../api/exams.api";

export default function HodOverview({ user, onNavigate }) {
  const [data, setData] = useState(null);
  const [pendingPapers, setPendingPapers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [inst, papers] = await Promise.all([reportsApi.institutional(), paperSubmissionsApi.list()]);
      setData(inst);
      setPendingPapers(
        (Array.isArray(papers) ? papers : []).filter((p) =>
          ["Submitted", "Under Review", "Changes Requested"].includes(p.status)
        )
      );
    } catch (err) {
      setError(err.message || "Could not load department overview.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading department overview…" />;

  const kpis = data?.kpis || {};
  const examReport = data?.examinations || [];
  const deptLabel = user?.department || "Assigned Department";

  return (
    <section className="feature-page">
      <PageHeader
        eyebrow={`HOD WORKSPACE · ${deptLabel.toUpperCase()}`}
        title={`${deptLabel} overview`}
        description="Supervise department examinations, faculty workload, question paper approvals, and student performance strictly within your department."
        actions={
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="secondary" onClick={load}>
              <RefreshCw size={15} /> Refresh
            </button>
            {onNavigate && (
              <button type="button" className="primary" onClick={() => onNavigate("Paper approval")}>
                <ShieldCheck size={15} /> Review Department Papers
              </button>
            )}
          </div>
        }
      />

      {error && (
        <div className="error" role="alert" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      <div className="stat-grid">
        <StatCard
          label="Department Exams"
          value={kpis.totalExams ?? 0}
          detail={`${kpis.scheduledExams ?? 0} live/upcoming`}
          icon={<BookOpen size={18} />}
        />
        <StatCard
          label="Pending Paper Reviews"
          value={pendingPapers.length}
          detail="Awaiting HOD / Admin approval"
          icon={<FileText size={18} />}
        />
        <StatCard
          label="Department Faculty"
          value={kpis.totalFaculty ?? 0}
          detail={`${kpis.totalStudents ?? 0} students`}
          icon={<Users size={18} />}
        />
        <StatCard
          label="Department Pass Rate"
          value={`${kpis.passPercentage ?? 0}%`}
          detail={`Avg score: ${kpis.averagePercentage ?? 0}%`}
          icon={<CheckCircle2 size={18} />}
        />
      </div>

      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Department Question Papers Pending Approval</h2>
              <p>Only papers submitted for courses in {deptLabel} appear here.</p>
            </div>
            {onNavigate && (
              <button type="button" className="text-action" onClick={() => onNavigate("Paper approval")}>
                Open approval queue <ArrowUpRight size={14} />
              </button>
            )}
          </div>
          {pendingPapers.length === 0 ? (
            <EmptyState
              title="No pending papers"
              description="Your department has no unreviewed question papers."
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>PAPER</th>
                    <th>FACULTY</th>
                    <th>SEMESTER</th>
                    <th>STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingPapers.slice(0, 6).map((p) => (
                    <tr key={p._id}>
                      <td>
                        <b>{p.examTitle}</b>
                        <div>
                          <small>
                            {p.subject?.code} · {p.subject?.name}
                          </small>
                        </div>
                      </td>
                      <td>{p.teacher?.name || "—"}</td>
                      <td>
                        Sem {p.semester} / {p.section}
                      </td>
                      <td>
                        <span className="status blue-status">{p.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Department Shortcuts</h2>
              <p>Quick governance & academic oversight</p>
            </div>
          </div>
          <div className="quick-actions">
            {onNavigate && (
              <>
                <button type="button" onClick={() => onNavigate("Examinations")}>
                  <span className="quick-icon blue-bg">
                    <CalendarDays />
                  </span>
                  <span>
                    <b>Department Exams</b>
                    <small>Monitor participation and schedules</small>
                  </span>
                  <ArrowUpRight size={15} />
                </button>
                <button type="button" onClick={() => onNavigate("Faculty workload")}>
                  <span className="quick-icon purple-bg">
                    <ClipboardList />
                  </span>
                  <span>
                    <b>Faculty Workload</b>
                    <small>Allocated subjects & evaluation queue</small>
                  </span>
                  <ArrowUpRight size={15} />
                </button>
                <button type="button" onClick={() => onNavigate("Reports")}>
                  <span className="quick-icon green-bg">
                    <CheckCircle2 />
                  </span>
                  <span>
                    <b>Department Reports</b>
                    <small>Subject pass rates & CSV export</small>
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
            <h2>Recent Department Examinations</h2>
            <p>Live participation and evaluation readiness</p>
          </div>
        </div>
        {examReport.length === 0 ? (
          <EmptyState
            title="No department exams scheduled"
            description="Approve a department paper to schedule an examination."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>EXAMINATION</th>
                  <th>SCHEDULE</th>
                  <th>ASSIGNED</th>
                  <th>STARTED</th>
                  <th>EVALUATED</th>
                  <th>STATUS</th>
                </tr>
              </thead>
              <tbody>
                {examReport.slice(0, 8).map((ex) => (
                  <tr key={ex._id}>
                    <td>
                      <b>{ex.title}</b>
                      <div>
                        <small>{ex.subject}</small>
                      </div>
                    </td>
                    <td>{ex.scheduledAt ? new Date(ex.scheduledAt).toLocaleString() : "—"}</td>
                    <td>{ex.assignedCount}</td>
                    <td>{ex.startedCount}</td>
                    <td>{ex.evaluatedCount}</td>
                    <td>
                      <span className="status blue-status">{ex.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}

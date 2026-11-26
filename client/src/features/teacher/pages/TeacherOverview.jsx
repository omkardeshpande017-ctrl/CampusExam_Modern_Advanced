import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock3,
  FileCheck2,
  PenLine,
  RefreshCw,
  Send,
  Users,
} from "lucide-react";
import PageHeader from "../../../components/common/PageHeader";
import StatCard from "../../../components/common/StatCard";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";
import SearchInput from "../../../components/common/SearchInput";
import { evaluationsApi } from "../../../api/evaluations.api";
import { examsApi } from "../../../api/exams.api";

export default function TeacherOverview({ onNavigate }) {
  const [dashboard, setDashboard] = useState(null);
  const [monitoring, setMonitoring] = useState([]);
  const [pendingScripts, setPendingScripts] = useState([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [expandedExamId, setExpandedExamId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [dashRes, monRes, pendRes] = await Promise.all([
        evaluationsApi.dashboard(),
        examsApi.monitoring(),
        evaluationsApi.pending(),
      ]);
      setDashboard(dashRes);
      setMonitoring(monRes?.exams || []);
      setPendingScripts(Array.isArray(pendRes) ? pendRes : []);
    } catch (err) {
      setError(err.message || "Could not load teacher evaluation dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const monByExamId = useMemo(() => new Map(monitoring.map((m) => [String(m._id), m])), [monitoring]);

  const filteredExams = useMemo(() => {
    const exams = dashboard?.exams || [];
    const q = search.trim().toLowerCase();
    return exams.filter((ex) => {
      if (statusFilter !== "all") {
        const st = ex.evaluationStatus.toLowerCase();
        if (statusFilter === "pending" && st !== "pending") return false;
        if (statusFilter === "in_progress" && st !== "in progress") return false;
        if (statusFilter === "completed" && st !== "completed") return false;
        if (statusFilter === "published" && st !== "published") return false;
      }
      if (!q) return true;
      const mon = monByExamId.get(String(ex.examId));
      const studentMatch = (mon?.participants || []).some(
        (p) => p.student?.name?.toLowerCase().includes(q) || p.student?.email?.toLowerCase().includes(q)
      );
      return (
        ex.title?.toLowerCase().includes(q) ||
        ex.subject?.toLowerCase().includes(q) ||
        ex.subjectCode?.toLowerCase().includes(q) ||
        studentMatch
      );
    });
  }, [dashboard?.exams, statusFilter, search, monByExamId]);

  if (loading) return <LoadingState label="Loading teacher evaluation dashboard…" />;

  const summary = dashboard?.summary || {
    assignedExams: 0,
    pendingEvaluations: 0,
    inProgressEvaluations: 0,
    completedEvaluations: 0,
    publishedResults: 0,
    totalAssignedSheets: 0,
    totalEvaluatedSheets: 0,
    remainingEvaluations: 0,
  };

  return (
    <section className="feature-page">
      <PageHeader
        eyebrow="TEACHER WORKSPACE · EVALUATION & MONITORING"
        title="Teacher evaluation dashboard"
        description="Track assigned examinations, pending scripts, evaluation progress, and result publication."
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="secondary" onClick={load}>
              <RefreshCw size={15} /> Refresh
            </button>
            <button type="button" className="primary" onClick={() => onNavigate?.("Evaluation")}>
              <PenLine size={15} /> Open Evaluation Queue ({summary.remainingEvaluations})
            </button>
          </div>
        }
      />

      {error && (
        <div className="error" role="alert" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      {/* 8 Core Evaluation Dashboard KPIs */}
      <div className="stat-grid">
        <StatCard
          label="Assigned Exams"
          value={summary.assignedExams}
          detail="Allocated to you"
          icon={<BookOpen size={18} />}
        />
        <StatCard
          label="Pending Evaluations"
          value={summary.pendingEvaluations}
          detail="Not yet started"
          icon={<Clock3 size={18} />}
        />
        <StatCard
          label="In Progress"
          value={summary.inProgressEvaluations}
          detail="Saved evaluation drafts"
          icon={<PenLine size={18} />}
        />
        <StatCard
          label="Completed Evaluations"
          value={summary.completedEvaluations}
          detail="Finalized & locked"
          icon={<CheckCircle2 size={18} />}
        />
        <StatCard
          label="Published Results"
          value={summary.publishedResults}
          detail="Visible to students"
          icon={<Send size={18} />}
        />
        <StatCard
          label="Total Assigned Sheets"
          value={summary.totalAssignedSheets}
          detail="Submitted scripts"
          icon={<ClipboardList size={18} />}
        />
        <StatCard
          label="Evaluated Sheets"
          value={summary.totalEvaluatedSheets}
          detail="Scored & verified"
          icon={<FileCheck2 size={18} />}
        />
        <StatCard
          label="Remaining Evaluations"
          value={summary.remainingEvaluations}
          detail="Pending + In Progress"
          icon={<Clock3 size={18} />}
        />
      </div>

      <section className="panel" style={{ marginBottom: 18 }}>
        <div className="panel-heading" style={{ flexWrap: "wrap", gap: 12 }}>
          <div>
            <h2>Assigned Examinations & Evaluation Status</h2>
            <p>Filter by evaluation stage or search by examination, subject, or student.</p>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search exam, subject, or student…"
            />
            <div className="filter-pills">
              {[
                ["all", "All"],
                ["pending", "Pending"],
                ["in_progress", "In Progress"],
                ["completed", "Completed"],
                ["published", "Published"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`filter-pill ${statusFilter === key ? "active" : ""}`}
                  onClick={() => setStatusFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredExams.length === 0 ? (
          <EmptyState
            title="No assigned examinations match"
            description="Examinations scheduled from your approved papers or allocated subjects will appear here."
          />
        ) : (
          <div style={{ display: "grid", gap: 12 }}>
            {filteredExams.map((ex) => {
              const mon = monByExamId.get(String(ex.examId));
              const isExpanded = expandedExamId === String(ex.examId);
              const badgeTone =
                ex.evaluationStatus === "Published" || ex.evaluationStatus === "Completed"
                  ? "green-status"
                  : ex.evaluationStatus === "In Progress"
                    ? "blue-status"
                    : "gray-status";

              return (
                <article key={ex.examId} className="monitor-exam-card">
                  <div className="monitor-exam-head">
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <h3 style={{ margin: 0 }}>{ex.title}</h3>
                        <span className={`status ${badgeTone}`}>{ex.evaluationStatus}</span>
                      </div>
                      <small style={{ color: "#64748b" }}>
                        {ex.subject} {ex.subjectCode ? `(${ex.subjectCode})` : ""} ·{" "}
                        <Calendar size={12} style={{ verticalAlign: "middle" }} />{" "}
                        {ex.scheduledAt ? new Date(ex.scheduledAt).toLocaleDateString() : "TBA"} · Max{" "}
                        {ex.maxMarks} marks
                      </small>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="secondary small-button"
                        onClick={() => setExpandedExamId(isExpanded ? "" : String(ex.examId))}
                      >
                        <Users size={14} />{" "}
                        {isExpanded ? "Hide Roster" : `Participants (${mon?.participants?.length || 0})`}
                      </button>
                      <button
                        type="button"
                        className="primary small-button"
                        onClick={() => onNavigate?.("Evaluation")}
                      >
                        Evaluate <ArrowUpRight size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="monitor-metrics-row">
                    <span>
                      Total Students: <strong>{ex.totalStudents}</strong>
                    </span>
                    <span>
                      Submitted: <strong>{ex.submittedCount}</strong>
                    </span>
                    <span>
                      Pending: <strong>{ex.pendingCount}</strong>
                    </span>
                    <span>
                      In Progress: <strong>{ex.inProgressCount}</strong>
                    </span>
                    <span>
                      Completed: <strong>{ex.completedCount}</strong>
                    </span>
                    <span>
                      Published: <strong>{ex.publishedCount}</strong>
                    </span>
                    <span>
                      Eval Deadline:{" "}
                      <strong>
                        {ex.evaluationDeadline ? new Date(ex.evaluationDeadline).toLocaleDateString() : "—"}
                      </strong>
                    </span>
                  </div>

                  {isExpanded && mon && (
                    <div className="table-wrap" style={{ marginTop: 12 }}>
                      {mon.participants?.length === 0 ? (
                        <p style={{ color: "#64748b", fontSize: 13 }}>No student attempts recorded yet.</p>
                      ) : (
                        <table>
                          <thead>
                            <tr>
                              <th>STUDENT</th>
                              <th>ATTEMPT STATUS</th>
                              <th>PAGES</th>
                              <th>SUBMITTED AT</th>
                            </tr>
                          </thead>
                          <tbody>
                            {mon.participants.map((p) => {
                              const script = pendingScripts.find(
                                (s) => String(s._id) === String(p.attemptId)
                              );
                              return (
                                <tr key={p.attemptId}>
                                  <td>
                                    <b>{p.student?.name || "Student"}</b>
                                    <div style={{ fontSize: 11, color: "#64748b" }}>{p.student?.email}</div>
                                  </td>
                                  <td>
                                    <span
                                      className={`status ${p.status === "Evaluated" || p.status === "Submitted" ? "green-status" : "blue-status"}`}
                                    >
                                      {script?.evaluation?.status || p.status}
                                    </span>
                                  </td>
                                  <td>{p.pageCount} page(s)</td>
                                  <td>
                                    {p.submittedAt ? new Date(p.submittedAt).toLocaleString() : "In Progress"}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </section>
  );
}

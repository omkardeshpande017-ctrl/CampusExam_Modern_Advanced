import React, { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Filter,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import PageHeader from "../../../components/common/PageHeader";
import StatCard from "../../../components/common/StatCard";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";
import { examsApi, paperSubmissionsApi } from "../../../api/exams.api";

const NEXT_STATUSES = {
  Draft: ["Scheduled"],
  Scheduled: ["Active", "Draft"],
  Active: ["Submitted", "Completed"],
  Submitted: ["Completed"],
  Completed: ["Published"],
  Published: [],
};

export default function ExamControl({ role = "Admin", onCreateExam }) {
  const [exams, setExams] = useState([]);
  const [approvedPapers, setApprovedPapers] = useState([]);
  const [students, setStudents] = useState([]);
  const [filters, setFilters] = useState({
    department: "",
    course: "",
    semester: "",
    subject: "",
    status: "",
    date: "",
  });
  const [viewMode, setViewMode] = useState("table"); // table | day | week | month
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Student assignment modal
  const [assignModalExam, setAssignModalExam] = useState(null);
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [savingAssign, setSavingAssign] = useState(false);

  // Schedule from approved paper modal
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [schedulePaperId, setSchedulePaperId] = useState("");
  const [scheduleAt, setScheduleAt] = useState("");
  const [scheduleDuration, setScheduleDuration] = useState(60);
  const [autoAssignEligible, setAutoAssignEligible] = useState(true);
  const [eligiblePreview, setEligiblePreview] = useState(null);

  // Reschedule modal
  const [rescheduleExam, setRescheduleExam] = useState(null);
  const [rescheduleAt, setRescheduleAt] = useState("");
  const [rescheduleDuration, setRescheduleDuration] = useState(60);
  const [rescheduleReason, setRescheduleReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [monRes, studRes, papersRes] = await Promise.all([
        examsApi.monitoring(filters),
        ["Admin", "HOD"].includes(role) ? examsApi.studentDirectory() : Promise.resolve([]),
        ["Admin", "HOD"].includes(role)
          ? paperSubmissionsApi.list({ status: "Approved" })
          : Promise.resolve([]),
      ]);
      setExams(monRes?.exams || []);
      setStudents(Array.isArray(studRes) ? studRes : []);
      const papers = Array.isArray(papersRes) ? papersRes : [];
      setApprovedPapers(papers);
      if (papers[0]) setSchedulePaperId((p) => p || papers[0]._id);
    } catch (err) {
      setError(err.message || "Could not load examination control.");
    } finally {
      setLoading(false);
    }
  }, [role, filters]);

  useEffect(() => {
    load();
  }, [load]);

  const handleStatusChange = async (examId, status) => {
    setError("");
    setMessage("");
    try {
      await examsApi.setStatus(examId, { status });
      setMessage(`Examination status updated to ${status}.`);
      await load();
    } catch (err) {
      setError(err.message || "Could not update status.");
    }
  };

  const openAssignModal = async (exam) => {
    setAssignModalExam(exam);
    try {
      const detail = await examsApi.getById(exam._id);
      const ids = (detail.assignedStudents || []).map((s) => String(s._id || s));
      setSelectedStudentIds(ids);
    } catch {
      setSelectedStudentIds([]);
    }
  };

  const saveStudentAssignments = async () => {
    if (!assignModalExam) return;
    setSavingAssign(true);
    setError("");
    setMessage("");
    try {
      const res = await examsApi.assignStudents(assignModalExam._id, selectedStudentIds);
      setMessage(`Updated student assignment (${res.assignedCount} assigned).`);
      setAssignModalExam(null);
      await load();
    } catch (err) {
      setError(err.message || "Could not save student assignments.");
    } finally {
      setSavingAssign(false);
    }
  };

  const previewCohortForPaper = async (paperId) => {
    const p = approvedPapers.find((x) => x._id === paperId);
    if (!p) return;
    try {
      const res = await examsApi.eligibleStudentsPreview({
        department: p.course?.department?.name || "",
        course: p.course?.name || "",
        semester: p.semester,
        section: p.section,
      });
      setEligiblePreview(res);
    } catch {
      setEligiblePreview(null);
    }
  };

  const submitScheduleFromPaper = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");
    try {
      const res = await examsApi.fromApprovedPaper(schedulePaperId, {
        scheduledAt: scheduleAt,
        durationMinutes: Number(scheduleDuration || 60),
        autoAssignEligible,
      });
      setMessage(`Scheduled "${res.title}" (${res.assignedStudents?.length || 0} student(s) allocated).`);
      setShowScheduleModal(false);
      await load();
    } catch (err) {
      setError(err.message || "Could not schedule approved paper.");
    }
  };

  const submitReschedule = async (e) => {
    e.preventDefault();
    if (!rescheduleExam) return;
    setError("");
    setMessage("");
    try {
      await examsApi.reschedule(rescheduleExam._id, {
        scheduledAt: rescheduleAt,
        durationMinutes: Number(rescheduleDuration || 60),
        reason: rescheduleReason,
      });
      setMessage(`Rescheduled "${rescheduleExam.title}" and notified assigned cohort.`);
      setRescheduleExam(null);
      setRescheduleReason("");
      await load();
    } catch (err) {
      setError(err.message || "Could not reschedule examination.");
    }
  };

  if (loading) return <LoadingState label="Loading examination monitoring & control…" />;

  const activeAttempts = exams.reduce((s, e) => s + (e.activeCount || 0), 0);
  const submittedTotal = exams.reduce((s, e) => s + (e.submittedCount || 0) + (e.evaluatedCount || 0), 0);
  const liveExams = exams.filter((e) => ["Scheduled", "Active"].includes(e.status)).length;

  // Calendar grouping helpers
  const nowDate = new Date();
  const calendarExams = exams.filter((e) => {
    if (!e.scheduledAt) return false;
    const dt = new Date(e.scheduledAt);
    if (viewMode === "day") return dt.toDateString() === nowDate.toDateString();
    if (viewMode === "week") {
      const diff = (dt - nowDate) / 86400000;
      return diff >= -1 && diff <= 7;
    }
    if (viewMode === "month")
      return dt.getMonth() === nowDate.getMonth() && dt.getFullYear() === nowDate.getFullYear();
    return true;
  });

  return (
    <section className="feature-page">
      <PageHeader
        eyebrow={`${role.toUpperCase()} WORKSPACE · EXAMINATION CONTROL`}
        title="Examinations, timetable & live monitoring"
        description="Schedule examinations from approved papers, check cohort clashes, reschedule with notifications and monitor live participation."
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="secondary" onClick={load}>
              <RefreshCw size={15} /> Refresh
            </button>
            {["Admin", "HOD"].includes(role) && approvedPapers.length > 0 && (
              <button
                type="button"
                className="primary"
                onClick={() => {
                  setShowScheduleModal(true);
                  if (schedulePaperId) previewCohortForPaper(schedulePaperId);
                }}
              >
                <CalendarClock size={15} /> Schedule Approved Paper
              </button>
            )}
            {role === "Admin" && onCreateExam && (
              <button type="button" className="secondary" onClick={onCreateExam}>
                <Plus size={15} /> Direct Exam
              </button>
            )}
          </div>
        }
      />

      {message && (
        <div className="success-message" role="status" style={{ marginBottom: 14 }}>
          <CheckCircle2 size={16} /> <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="error" role="alert" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      <div className="stat-grid">
        <StatCard
          label="Total Exams"
          value={exams.length}
          detail="Matching current filters"
          icon={<BookOpen size={18} />}
        />
        <StatCard
          label="Scheduled / Active"
          value={liveExams}
          detail="Open or upcoming"
          icon={<Clock3 size={18} />}
        />
        <StatCard
          label="Active Attempts"
          value={activeAttempts}
          detail="Students writing now"
          icon={<Users size={18} />}
        />
        <StatCard
          label="Submitted Scripts"
          value={submittedTotal}
          detail="Submitted + evaluated"
          icon={<ShieldCheck size={18} />}
        />
      </div>

      <section className="panel" style={{ marginBottom: 16 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <Filter size={15} color="#64748b" />
            {role === "Admin" && (
              <input
                placeholder="Department…"
                value={filters.department}
                onChange={(e) => setFilters((p) => ({ ...p, department: e.target.value }))}
                style={{ border: "1px solid #d0d5dd", borderRadius: 8, padding: "6px 10px", fontSize: 12 }}
              />
            )}
            <input
              placeholder="Course…"
              value={filters.course}
              onChange={(e) => setFilters((p) => ({ ...p, course: e.target.value }))}
              style={{ border: "1px solid #d0d5dd", borderRadius: 8, padding: "6px 10px", fontSize: 12 }}
            />
            <input
              type="number"
              min={1}
              max={12}
              placeholder="Sem"
              value={filters.semester}
              onChange={(e) => setFilters((p) => ({ ...p, semester: e.target.value }))}
              style={{
                border: "1px solid #d0d5dd",
                borderRadius: 8,
                padding: "6px 10px",
                fontSize: 12,
                width: 72,
              }}
            />
            <input
              placeholder="Subject / code…"
              value={filters.subject}
              onChange={(e) => setFilters((p) => ({ ...p, subject: e.target.value }))}
              style={{ border: "1px solid #d0d5dd", borderRadius: 8, padding: "6px 10px", fontSize: 12 }}
            />
            <input
              type="date"
              value={filters.date}
              onChange={(e) => setFilters((p) => ({ ...p, date: e.target.value }))}
              style={{ border: "1px solid #d0d5dd", borderRadius: 8, padding: "6px 10px", fontSize: 12 }}
            />
            <select
              value={filters.status}
              onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value }))}
              style={{ border: "1px solid #d0d5dd", borderRadius: 8, padding: "6px 10px", fontSize: 12 }}
            >
              <option value="">All Statuses</option>
              {["Draft", "Scheduled", "Active", "Submitted", "Completed", "Published"].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            {[
              ["table", "All / List"],
              ["day", "Today"],
              ["week", "7-Day Timetable"],
              ["month", "Monthly Calendar"],
            ].map(([m, label]) => (
              <button
                key={m}
                type="button"
                className={viewMode === m ? "primary small-button" : "secondary small-button"}
                onClick={() => setViewMode(m)}
              >
                <Calendar size={13} /> {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>
              {viewMode === "table"
                ? "Examination Schedule & Participation Monitor"
                : `Timetable (${viewMode.toUpperCase()} View)`}
            </h2>
            <p>
              Track completion, student cohort allocations, rescheduling and lifecycle status transitions.
            </p>
          </div>
        </div>

        {(viewMode === "table" ? exams : calendarExams).length === 0 ? (
          <EmptyState
            title="No examinations in this view"
            description="Adjust filters, change timetable horizon, or schedule an approved paper."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>EXAMINATION</th>
                  <th>COHORT</th>
                  <th>SCHEDULE</th>
                  <th>PARTICIPATION</th>
                  <th>STATUS</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {(viewMode === "table" ? exams : calendarExams).map((exam) => (
                  <tr key={exam._id}>
                    <td>
                      <div className="exam-title">
                        <span className="exam-mini">
                          <BookOpen size={15} />
                        </span>
                        <span>
                          <b>{exam.title}</b>
                          <small>
                            {exam.subject}
                            {exam.subjectCode ? ` (${exam.subjectCode})` : ""}
                          </small>
                        </span>
                      </div>
                    </td>
                    <td>
                      <div>{exam.department || "General"}</div>
                      <small>
                        {[
                          exam.course,
                          exam.semester ? `Sem ${exam.semester}` : "",
                          exam.section ? `Sec ${exam.section}` : "",
                        ]
                          .filter(Boolean)
                          .join(" · ") || "All cohorts"}
                      </small>
                    </td>
                    <td>
                      <div className="date-cell">
                        {exam.scheduledAt ? new Date(exam.scheduledAt).toLocaleString() : "Not set"}
                        <small>{exam.durationMinutes} min</small>
                      </div>
                    </td>
                    <td>
                      <div style={{ fontSize: 11, lineHeight: 1.5 }}>
                        <strong>
                          {exam.assignedCount ? `${exam.assignedCount} assigned` : "Open cohort"} (
                          {exam.participationPct ?? 0}% started)
                        </strong>
                        <div style={{ color: "#64748b" }}>
                          {exam.activeCount} active · {exam.submittedCount + exam.evaluatedCount} submitted ·{" "}
                          {exam.missingCount} missing
                        </div>
                      </div>
                    </td>
                    <td>
                      <span
                        className={`status ${exam.status === "Published" || exam.status === "Completed" ? "green-status" : exam.status === "Active" ? "blue-status" : "gray-status"}`}
                      >
                        {exam.status}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {["Admin", "HOD"].includes(role) && (
                          <>
                            <button
                              type="button"
                              className="secondary small-button"
                              onClick={() => openAssignModal(exam)}
                            >
                              <Users size={13} /> Assign
                            </button>
                            <button
                              type="button"
                              className="secondary small-button"
                              onClick={() => {
                                setRescheduleExam(exam);
                                setRescheduleAt(
                                  exam.scheduledAt
                                    ? new Date(exam.scheduledAt).toISOString().slice(0, 16)
                                    : ""
                                );
                                setRescheduleDuration(exam.durationMinutes || 60);
                              }}
                            >
                              <CalendarClock size={13} /> Reschedule
                            </button>
                          </>
                        )}
                        {role === "Admin" &&
                          (NEXT_STATUSES[exam.status] || []).map((nextSt) => (
                            <button
                              key={nextSt}
                              type="button"
                              className="secondary small-button"
                              onClick={() => handleStatusChange(exam._id, nextSt)}
                            >
                              → {nextSt}
                            </button>
                          ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {assignModalExam && (
        <div className="dialog-backdrop" role="presentation" onClick={() => setAssignModalExam(null)}>
          <section
            className="dialog assign-students-dialog"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h2>Assign Students — {assignModalExam.title}</h2>
            <p>Select students eligible for this examination. Leave empty for open cohort access.</p>
            <div className="assign-student-list">
              {students.length === 0 ? (
                <p>No active student accounts found.</p>
              ) : (
                students.map((st) => {
                  const sid = String(st._id);
                  const checked = selectedStudentIds.includes(sid);
                  return (
                    <label key={sid} className="assign-student-row">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedStudentIds((prev) =>
                            e.target.checked ? [...prev, sid] : prev.filter((id) => id !== sid)
                          )
                        }
                      />
                      <span>
                        <strong>{st.name}</strong>
                        <small>
                          {st.studentId ? `${st.studentId} · ` : ""}
                          {st.email} · {st.department || "No dept"} {st.semester ? `Sem ${st.semester}` : ""}
                        </small>
                      </span>
                    </label>
                  );
                })
              )}
            </div>
            <div className="dialog-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setSelectedStudentIds([])}
              >
                Clear All
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setAssignModalExam(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button button-primary"
                disabled={savingAssign}
                onClick={saveStudentAssignments}
              >
                {savingAssign ? "Saving…" : `Save (${selectedStudentIds.length})`}
              </button>
            </div>
          </section>
        </div>
      )}

      {showScheduleModal && (
        <div className="dialog-backdrop" role="presentation" onClick={() => setShowScheduleModal(false)}>
          <section className="dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h2>Schedule from Approved Paper</h2>
            <p>
              Select an approved question paper, verify cohort size, and set the examination timetable slot
              (clash checks run automatically).
            </p>
            <form onSubmit={submitScheduleFromPaper} className="people-form">
              <label>
                Approved Paper
                <select
                  value={schedulePaperId}
                  onChange={(e) => {
                    setSchedulePaperId(e.target.value);
                    previewCohortForPaper(e.target.value);
                  }}
                  required
                >
                  {approvedPapers.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.examTitle} — {p.subject?.code} (Sem {p.semester} / {p.section})
                    </option>
                  ))}
                </select>
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label>
                  Date & Time
                  <input
                    type="datetime-local"
                    value={scheduleAt}
                    onChange={(e) => setScheduleAt(e.target.value)}
                    required
                  />
                </label>
                <label>
                  Duration (min)
                  <input
                    type="number"
                    min={10}
                    max={600}
                    value={scheduleDuration}
                    onChange={(e) => setScheduleDuration(e.target.value)}
                  />
                </label>
              </div>
              <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <input
                  type="checkbox"
                  style={{ width: 16, minHeight: 16 }}
                  checked={autoAssignEligible}
                  onChange={(e) => setAutoAssignEligible(e.target.checked)}
                />
                Auto-allocate matched students in cohort
              </label>
              {eligiblePreview && (
                <div style={{ fontSize: 12, padding: 10, background: "#f8fafc", borderRadius: 8 }}>
                  Eligible cohort match: <strong>{eligiblePreview.count} student(s)</strong>
                </div>
              )}
              <div className="dialog-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setShowScheduleModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="button button-primary">
                  Schedule Exam
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {rescheduleExam && (
        <div className="dialog-backdrop" role="presentation" onClick={() => setRescheduleExam(null)}>
          <section className="dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h2>Reschedule — {rescheduleExam.title}</h2>
            <p>
              Updating the schedule validates cohort conflicts, logs an audit entry, and notifies assigned
              students and faculty.
            </p>
            <form onSubmit={submitReschedule} className="people-form">
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label>
                  New Date & Time
                  <input
                    type="datetime-local"
                    value={rescheduleAt}
                    onChange={(e) => setRescheduleAt(e.target.value)}
                    required
                  />
                </label>
                <label>
                  Duration (min)
                  <input
                    type="number"
                    min={10}
                    max={600}
                    value={rescheduleDuration}
                    onChange={(e) => setRescheduleDuration(e.target.value)}
                    required
                  />
                </label>
              </div>
              <label>
                Reason for Reschedule
                <input
                  value={rescheduleReason}
                  onChange={(e) => setRescheduleReason(e.target.value)}
                  placeholder="e.g. Lab clash resolved"
                  required
                />
              </label>
              <div className="dialog-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setRescheduleExam(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="button button-primary">
                  Confirm Reschedule
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}

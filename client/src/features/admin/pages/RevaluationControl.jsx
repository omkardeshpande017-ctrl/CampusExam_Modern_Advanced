import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, FileText, Plus, RefreshCw, ShieldCheck, Users } from "lucide-react";
import PageHeader from "../../../components/common/PageHeader";
import StatCard from "../../../components/common/StatCard";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";
import { revaluationApi } from "../../../api/revaluation.api";
import { examsApi } from "../../../api/exams.api";
import { usersApi } from "../../../api/users.api";

export default function RevaluationControl({ role = "Admin" }) {
  const [windows, setWindows] = useState([]);
  const [apps, setApps] = useState([]);
  const [exams, setExams] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [winForm, setWinForm] = useState({ title: "", exam: "", startDate: "", deadline: "", fee: 500 });
  const [reviewerMap, setReviewerMap] = useState({});
  const [decisionMap, setDecisionMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [w, a, e, u] = await Promise.all([
        revaluationApi.windows(),
        revaluationApi.applications(),
        examsApi.list().catch(() => []),
        usersApi.list({ limit: 100, role: "Teacher" }).catch(() => ({ items: [] })),
      ]);
      setWindows(Array.isArray(w) ? w : []);
      setApps(Array.isArray(a) ? a : []);
      setExams(Array.isArray(e) ? e : []);
      setTeachers((u?.items || []).filter((t) => t.active !== false));
    } catch (err) {
      setError(err.message || "Could not load revaluation workspace.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const createWindow = async (e) => {
    e.preventDefault();
    setMessage("");
    setError("");
    try {
      await revaluationApi.createWindow({
        title: winForm.title.trim(),
        exam: winForm.exam || undefined,
        startDate: winForm.startDate || undefined,
        deadline: winForm.deadline,
        fee: Number(winForm.fee || 0),
        status: "Open",
      });
      setMessage("Revaluation window opened.");
      setWinForm({ title: "", exam: "", startDate: "", deadline: "", fee: 500 });
      await load();
    } catch (err) {
      setError(err.message || "Could not create revaluation window.");
    }
  };

  const toggleWindow = async (w) => {
    setMessage("");
    setError("");
    try {
      const nextStatus = w.status === "Open" ? "Closed" : "Open";
      await revaluationApi.setWindowStatus(w._id, nextStatus);
      setMessage(`Window marked ${nextStatus}.`);
      await load();
    } catch (err) {
      setError(err.message || "Could not update window status.");
    }
  };

  const assignReviewer = async (appId) => {
    const reviewerId = reviewerMap[appId];
    if (!reviewerId) return;
    setMessage("");
    setError("");
    try {
      await revaluationApi.assignReviewer(appId, reviewerId);
      setMessage("Faculty reviewer assigned.");
      await load();
    } catch (err) {
      setError(err.message || "Could not assign reviewer.");
    }
  };

  const finalizeDecision = async (app, status) => {
    const d = decisionMap[app._id] || {};
    setMessage("");
    setError("");
    try {
      await revaluationApi.decide(app._id, {
        status,
        revisedMarks:
          d.revisedMarks !== undefined && d.revisedMarks !== ""
            ? Number(d.revisedMarks)
            : app.recommendedMarks,
        resolutionNote: d.resolutionNote || "",
      });
      setMessage(`Application ${status} and student notified.`);
      await load();
    } catch (err) {
      setError(err.message || "Could not record revaluation decision.");
    }
  };

  if (loading) return <LoadingState label="Loading revaluation control…" />;

  return (
    <section className="feature-page">
      <PageHeader
        eyebrow={`${role.toUpperCase()} WORKSPACE · REVALUATION CONTROL`}
        title="Revaluation windows & mark revisions"
        description="Open exam revaluation windows, assign faculty reviewers, and approve mark revisions while preserving original marks history."
        actions={
          <button type="button" className="secondary" onClick={load}>
            <RefreshCw size={15} /> Refresh
          </button>
        }
      />

      {message && (
        <div className="success-message" style={{ marginBottom: 14 }}>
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
          label="Open Windows"
          value={windows.filter((w) => w.status === "Open").length}
          detail={`${windows.length} total windows`}
          icon={<RefreshCw size={18} />}
        />
        <StatCard
          label="Applications"
          value={apps.length}
          detail="Submitted across exams"
          icon={<FileText size={18} />}
        />
        <StatCard
          label="Under Review"
          value={apps.filter((a) => ["Submitted", "Under Review"].includes(a.status)).length}
          detail="Pending final decision"
          icon={<Users size={18} />}
        />
        <StatCard
          label="Resolved"
          value={apps.filter((a) => ["Approved", "Rejected"].includes(a.status)).length}
          detail="Completed requests"
          icon={<ShieldCheck size={18} />}
        />
      </div>

      <div className="people-grid">
        {role === "Admin" && (
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>Open Revaluation Window</h2>
                <p>Configure deadline and application fee for published exams.</p>
              </div>
            </div>
            <form className="people-form" onSubmit={createWindow}>
              <label>
                Window Title
                <input
                  value={winForm.title}
                  onChange={(e) => setWinForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g. Semester III Revaluation Window"
                  required
                />
              </label>
              <label>
                Target Exam (optional)
                <select
                  value={winForm.exam}
                  onChange={(e) => setWinForm((p) => ({ ...p, exam: e.target.value }))}
                >
                  <option value="">All published exams</option>
                  {exams.map((ex) => (
                    <option key={ex._id} value={ex._id}>
                      {ex.title} ({ex.subject})
                    </option>
                  ))}
                </select>
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label>
                  Start Date
                  <input
                    type="datetime-local"
                    value={winForm.startDate}
                    onChange={(e) => setWinForm((p) => ({ ...p, startDate: e.target.value }))}
                  />
                </label>
                <label>
                  Deadline
                  <input
                    type="datetime-local"
                    value={winForm.deadline}
                    onChange={(e) => setWinForm((p) => ({ ...p, deadline: e.target.value }))}
                    required
                  />
                </label>
              </div>
              <label>
                Fee (INR)
                <input
                  type="number"
                  min={0}
                  value={winForm.fee}
                  onChange={(e) => setWinForm((p) => ({ ...p, fee: e.target.value }))}
                />
              </label>
              <button type="submit" className="primary">
                <Plus size={15} /> Create & Open Window
              </button>
            </form>
          </section>
        )}

        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Configured Revaluation Windows</h2>
              <p>Active and closed application periods.</p>
            </div>
          </div>
          {windows.length === 0 ? (
            <EmptyState
              title="No revaluation windows yet"
              description="Create a window to accept student revaluation requests."
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>TITLE</th>
                    <th>EXAM</th>
                    <th>DEADLINE</th>
                    <th>FEE</th>
                    <th>STATUS</th>
                    {role === "Admin" && <th>ACTION</th>}
                  </tr>
                </thead>
                <tbody>
                  {windows.map((w) => (
                    <tr key={w._id}>
                      <td>
                        <b>{w.title}</b>
                      </td>
                      <td>{w.exam?.title || "General"}</td>
                      <td>{w.deadline ? new Date(w.deadline).toLocaleString() : "—"}</td>
                      <td>Rs. {w.fee || 0}</td>
                      <td>
                        <span className={`status ${w.status === "Open" ? "green-status" : "gray-status"}`}>
                          {w.status}
                        </span>
                      </td>
                      {role === "Admin" && (
                        <td>
                          <button
                            type="button"
                            className="secondary small-button"
                            onClick={() => toggleWindow(w)}
                          >
                            {w.status === "Open" ? "Close Window" : "Reopen"}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="panel" style={{ marginTop: 18 }}>
        <div className="panel-heading">
          <div>
            <h2>Revaluation Applications Queue</h2>
            <p>Assign faculty reviewers, view teacher mark recommendations, and publish revised results.</p>
          </div>
        </div>
        {apps.length === 0 ? (
          <EmptyState
            title="No revaluation applications"
            description="Student applications will appear here once submitted."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>STUDENT & EXAM</th>
                  <th>MARKS</th>
                  <th>REVIEWER</th>
                  <th>STATUS</th>
                  <th>DECISION</th>
                </tr>
              </thead>
              <tbody>
                {apps.map((app) => {
                  const d = decisionMap[app._id] || {};
                  return (
                    <tr key={app._id}>
                      <td style={{ whiteSpace: "normal", minWidth: 210 }}>
                        <b>{app.student?.name || app.studentName}</b>
                        <div>
                          <small>
                            {app.subject} · {app.exam?.title || "Exam"}
                          </small>
                        </div>
                        {app.reason && (
                          <div style={{ fontSize: 11, color: "#475569", marginTop: 3 }}>
                            Reason: {app.reason}
                          </div>
                        )}
                      </td>
                      <td>
                        <div>
                          Original: <b>{app.originalMarks ?? "—"}</b> / {app.maxMarks ?? 100}
                        </div>
                        {app.recommendedMarks !== null && app.recommendedMarks !== undefined && (
                          <div style={{ color: "#4338ca" }}>
                            Recommended: <b>{app.recommendedMarks}</b>
                          </div>
                        )}
                        {app.revisedMarks !== null && app.revisedMarks !== undefined && (
                          <div style={{ color: "#15803d" }}>
                            Revised: <b>{app.revisedMarks}</b>
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <select
                            value={reviewerMap[app._id] ?? app.reviewer?._id ?? ""}
                            onChange={(e) => setReviewerMap((p) => ({ ...p, [app._id]: e.target.value }))}
                            style={{
                              border: "1px solid #d0d5dd",
                              borderRadius: 8,
                              padding: "5px 8px",
                              fontSize: 12,
                            }}
                          >
                            <option value="">Assign reviewer…</option>
                            {teachers.map((t) => (
                              <option key={t._id} value={t._id}>
                                {t.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="secondary small-button"
                            onClick={() => assignReviewer(app._id)}
                          >
                            Assign
                          </button>
                        </div>
                        {app.reviewerNote && (
                          <small style={{ display: "block", marginTop: 4 }}>{app.reviewerNote}</small>
                        )}
                      </td>
                      <td>
                        <span
                          className={`status ${app.status === "Approved" ? "green-status" : app.status === "Rejected" ? "gray-status" : "blue-status"}`}
                        >
                          {app.status}
                        </span>
                      </td>
                      <td>
                        {role === "Admin" && !["Approved", "Rejected", "Completed"].includes(app.status) ? (
                          <div style={{ display: "grid", gap: 6, minWidth: 190 }}>
                            <div style={{ display: "flex", gap: 6 }}>
                              <input
                                type="number"
                                placeholder={
                                  app.recommendedMarks !== null && app.recommendedMarks !== undefined
                                    ? String(app.recommendedMarks)
                                    : "Revised marks"
                                }
                                value={d.revisedMarks ?? ""}
                                onChange={(e) =>
                                  setDecisionMap((p) => ({
                                    ...p,
                                    [app._id]: { ...d, revisedMarks: e.target.value },
                                  }))
                                }
                                style={{
                                  width: 95,
                                  border: "1px solid #d0d5dd",
                                  borderRadius: 6,
                                  padding: "4px 6px",
                                  fontSize: 12,
                                }}
                              />
                              <input
                                placeholder="Decision note"
                                value={d.resolutionNote ?? ""}
                                onChange={(e) =>
                                  setDecisionMap((p) => ({
                                    ...p,
                                    [app._id]: { ...d, resolutionNote: e.target.value },
                                  }))
                                }
                                style={{
                                  flex: 1,
                                  border: "1px solid #d0d5dd",
                                  borderRadius: 6,
                                  padding: "4px 6px",
                                  fontSize: 12,
                                }}
                              />
                            </div>
                            <div style={{ display: "flex", gap: 6 }}>
                              <button
                                type="button"
                                className="approve-button"
                                style={{ padding: "5px 9px", fontSize: 11 }}
                                onClick={() => finalizeDecision(app, "Approved")}
                              >
                                Approve & Revise
                              </button>
                              <button
                                type="button"
                                className="reject-button"
                                style={{ padding: "5px 9px", fontSize: 11 }}
                                onClick={() => finalizeDecision(app, "Rejected")}
                              >
                                Reject
                              </button>
                            </div>
                          </div>
                        ) : (
                          <small>{app.decisionReason || app.resolutionNote || "—"}</small>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}

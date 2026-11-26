import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, FileText, Plus, RefreshCw } from "lucide-react";
import PageHeader from "../../../components/common/PageHeader";
import StatCard from "../../../components/common/StatCard";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";
import { revaluationApi } from "../../../api/revaluation.api";
import { resultsApi } from "../../../api/results.api";

export default function RevaluationApplications() {
  const [windows, setWindows] = useState([]);
  const [apps, setApps] = useState([]);
  const [results, setResults] = useState([]);
  const [form, setForm] = useState({ windowId: "", resultId: "", reason: "" });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [w, a, r] = await Promise.all([
        revaluationApi.windows(),
        revaluationApi.applications(),
        resultsApi.list(),
      ]);
      const winList = Array.isArray(w) ? w : [];
      const resList = Array.isArray(r) ? r : r?.items || [];
      setWindows(winList);
      setApps(Array.isArray(a) ? a : []);
      setResults(resList);
      const openW = winList.find((x) => x.status === "Open");
      setForm((p) => ({
        ...p,
        windowId: p.windowId || openW?._id || "",
        resultId: p.resultId || resList[0]?._id || "",
      }));
    } catch (err) {
      setError(err.message || "Could not load revaluation requests.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submitApplication = async (e) => {
    e.preventDefault();
    const resObj = results.find((r) => r._id === form.resultId);
    if (!resObj) {
      setError("Select a published result first.");
      return;
    }
    setSubmitting(true);
    setMessage("");
    setError("");
    try {
      await revaluationApi.apply({
        windowId: form.windowId || undefined,
        resultId: resObj._id,
        examId: resObj.exam?._id || resObj.exam,
        subject: resObj.subject || resObj.exam?.subject || "Subject",
        reason: form.reason.trim(),
      });
      setMessage("Revaluation request submitted.");
      setForm((p) => ({ ...p, reason: "" }));
      await load();
    } catch (err) {
      setError(err.message || "Could not submit revaluation application.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingState label="Loading revaluation applications…" />;

  const openWindows = windows.filter((w) => w.status === "Open");

  return (
    <section className="feature-page">
      <PageHeader
        eyebrow="STUDENT WORKSPACE · REVALUATION"
        title="Revaluation requests"
        description="Apply for answer-sheet re-evaluation within open institutional windows and track revised marks."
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
          value={openWindows.length}
          detail="Accepting applications"
          icon={<RefreshCw size={18} />}
        />
        <StatCard
          label="Published Results"
          value={results.length}
          detail="Eligible for review"
          icon={<FileText size={18} />}
        />
        <StatCard
          label="My Applications"
          value={apps.length}
          detail="Total submitted"
          icon={<CheckCircle2 size={18} />}
        />
        <StatCard
          label="Marks Revised"
          value={apps.filter((a) => a.status === "Approved").length}
          detail="Updated scripts"
          icon={<CheckCircle2 size={18} />}
        />
      </div>

      <div className="people-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Submit Revaluation Application</h2>
              <p>Select your published examination result and explain what should be re-checked.</p>
            </div>
          </div>
          {openWindows.length === 0 || results.length === 0 ? (
            <EmptyState
              title={openWindows.length === 0 ? "No open revaluation window" : "No published results yet"}
              description="Applications are available once results are published and an admin opens a revaluation window."
            />
          ) : (
            <form className="people-form" onSubmit={submitApplication}>
              <label>
                Revaluation Window
                <select
                  value={form.windowId}
                  onChange={(e) => setForm((p) => ({ ...p, windowId: e.target.value }))}
                  required
                >
                  {openWindows.map((w) => (
                    <option key={w._id} value={w._id}>
                      {w.title} (Deadline: {new Date(w.deadline).toLocaleDateString()} · Fee Rs.{w.fee || 0})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Published Examination Result
                <select
                  value={form.resultId}
                  onChange={(e) => setForm((p) => ({ ...p, resultId: e.target.value }))}
                  required
                >
                  {results.map((r) => (
                    <option key={r._id} value={r._id}>
                      {r.exam?.title || "Exam"} · {r.subject} — {r.marksObtained}/{r.maxMarks} ({r.grade})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Reason / Questions to Recheck
                <textarea
                  rows={4}
                  value={form.reason}
                  onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
                  placeholder="Specify question numbers or totaling discrepancy…"
                  required
                  style={{ width: "100%", border: "1px solid #dfe5ef", borderRadius: 9, padding: 10 }}
                />
              </label>
              <button type="submit" className="primary" disabled={submitting}>
                <Plus size={15} /> {submitting ? "Submitting…" : "Apply for Revaluation"}
              </button>
            </form>
          )}
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>My Revaluation History</h2>
              <p>Track status from submission through mark revision.</p>
            </div>
          </div>
          {apps.length === 0 ? (
            <EmptyState
              title="No applications submitted"
              description="Your submitted revaluation requests will appear here."
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>SUBJECT</th>
                    <th>MARKS</th>
                    <th>STATUS</th>
                    <th>DECISION NOTE</th>
                  </tr>
                </thead>
                <tbody>
                  {apps.map((a) => (
                    <tr key={a._id}>
                      <td>
                        <b>{a.subject}</b>
                        <div>
                          <small>{a.exam?.title || "Examination"}</small>
                        </div>
                      </td>
                      <td>
                        <div>
                          Original: {a.originalMarks ?? "—"} / {a.maxMarks ?? 100}
                        </div>
                        {a.revisedMarks !== null && a.revisedMarks !== undefined && (
                          <div style={{ color: "#15803d" }}>
                            <b>Revised: {a.revisedMarks}</b>
                          </div>
                        )}
                      </td>
                      <td>
                        <span
                          className={`status ${a.status === "Approved" ? "green-status" : a.status === "Rejected" ? "gray-status" : "blue-status"}`}
                        >
                          {a.status}
                        </span>
                      </td>
                      <td>{a.decisionReason || a.reviewerNote || "Pending review"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </section>
  );
}

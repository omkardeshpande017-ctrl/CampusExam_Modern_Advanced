import React, { useCallback, useEffect, useState } from "react";
import {
  Award,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  RefreshCw,
} from "lucide-react";
import PageHeader from "../../../components/common/PageHeader";
import StatCard from "../../../components/common/StatCard";
import EmptyState from "../../../components/common/EmptyState";
import LoadingState from "../../../components/common/LoadingState";
import { resultsApi } from "../../../api/results.api";

export default function ResultHistory() {
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expandedId, setExpandedId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await resultsApi.list();
      setResults(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || "Could not load published results.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading your published results…" />;

  const avgPct = results.length
    ? Math.round(
        (results.reduce(
          (s, r) => s + (r.percentage ?? (r.marksObtained / Math.max(1, r.maxMarks)) * 100),
          0
        ) /
          results.length) *
          10
      ) / 10
    : 0;
  const passCount = results.filter(
    (r) => (r.resultStatus || (r.marksObtained / Math.max(1, r.maxMarks) >= 0.4 ? "Pass" : "Fail")) === "Pass"
  ).length;

  return (
    <section className="feature-page">
      <PageHeader
        eyebrow="STUDENT WORKSPACE · PUBLISHED RESULTS"
        title="Examination results & feedback"
        description="View published marks, percentages, grades, question-wise breakdown, and teacher feedback."
        actions={
          <button type="button" className="secondary" onClick={load}>
            <RefreshCw size={15} /> Refresh
          </button>
        }
      />

      {error && (
        <div className="error" role="alert" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      <div className="stat-grid">
        <StatCard
          label="Published Results"
          value={results.length}
          detail="Officially released"
          icon={<BarChart3 size={18} />}
        />
        <StatCard
          label="Passed"
          value={passCount}
          detail="Meeting pass threshold"
          icon={<CheckCircle2 size={18} />}
        />
        <StatCard
          label="Average Score"
          value={`${avgPct}%`}
          detail="Across published exams"
          icon={<Award size={18} />}
        />
        <StatCard
          label="Revisions"
          value={results.filter((r) => r.status === "Revised").length}
          detail="Updated post re-eval"
          icon={<MessageSquare size={18} />}
        />
      </div>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Official Marksheet & Feedback</h2>
            <p>Only officially published or revised examination results appear here.</p>
          </div>
        </div>

        {results.length === 0 ? (
          <EmptyState
            title="No published results yet"
            description="Your marks and teacher feedback will appear here once evaluation and publication are completed."
          />
        ) : (
          <div style={{ display: "grid", gap: 12 }}>
            {results.map((r) => {
              const pct =
                r.percentage ?? Math.round((r.marksObtained / Math.max(1, r.maxMarks)) * 10000) / 100;
              const passState =
                r.resultStatus && r.resultStatus !== "Pending" ? r.resultStatus : pct >= 40 ? "Pass" : "Fail";
              const isOpen = expandedId === r._id;

              return (
                <article key={r._id} className="result-detail-card">
                  <div className="result-card-top">
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <h3 style={{ margin: 0 }}>{r.exam?.title || r.subject}</h3>
                        <span className={`status ${passState === "Pass" ? "green-status" : "gray-status"}`}>
                          {passState} · Grade {r.grade || "—"}
                        </span>
                        <span className="status blue-status">
                          {r.status} (v{r.version || 1})
                        </span>
                      </div>
                      <small style={{ color: "#64748b" }}>
                        Subject: {r.subject} {r.exam?.subjectCode ? `(${r.exam.subjectCode})` : ""} ·
                        Published: {r.publishedAt ? new Date(r.publishedAt).toLocaleString() : "—"}
                      </small>
                    </div>

                    <div className="result-score-pill">
                      <strong>
                        {r.marksObtained} / {r.maxMarks}
                      </strong>
                      <small>{pct}%</small>
                    </div>
                  </div>

                  {(r.teacherFeedback ||
                    r.structuredFeedback?.overallRemarks ||
                    r.structuredFeedback?.strengths) && (
                    <div className="result-feedback-box">
                      <h4>
                        <MessageSquare size={14} /> Teacher Feedback
                      </h4>
                      {r.structuredFeedback?.overallRemarks && (
                        <p>
                          <strong>Overall:</strong> {r.structuredFeedback.overallRemarks}
                        </p>
                      )}
                      {r.structuredFeedback?.strengths && (
                        <p>
                          <strong>Strengths:</strong> {r.structuredFeedback.strengths}
                        </p>
                      )}
                      {r.structuredFeedback?.improvements && (
                        <p>
                          <strong>Improvements:</strong> {r.structuredFeedback.improvements}
                        </p>
                      )}
                      {r.structuredFeedback?.suggestions && (
                        <p>
                          <strong>Suggestions:</strong> {r.structuredFeedback.suggestions}
                        </p>
                      )}
                      {!r.structuredFeedback?.overallRemarks && r.teacherFeedback && (
                        <p>{r.teacherFeedback}</p>
                      )}
                    </div>
                  )}

                  {Array.isArray(r.questionWiseMarks) && r.questionWiseMarks.length > 0 && (
                    <div style={{ marginTop: 10 }}>
                      <button
                        type="button"
                        className="text-action"
                        onClick={() => setExpandedId(isOpen ? "" : r._id)}
                      >
                        {isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        {isOpen
                          ? "Hide Question-wise Marks"
                          : `View Question-wise Marks (${r.questionWiseMarks.length})`}
                      </button>

                      {isOpen && (
                        <div className="table-wrap" style={{ marginTop: 8 }}>
                          <table>
                            <thead>
                              <tr>
                                <th>QUESTION</th>
                                <th>SECTION</th>
                                <th>AWARDED</th>
                                <th>MAX</th>
                                <th>FEEDBACK</th>
                              </tr>
                            </thead>
                            <tbody>
                              {r.questionWiseMarks.map((q, idx) => (
                                <tr key={idx}>
                                  <td>
                                    <strong>{q.questionLabel}</strong>
                                  </td>
                                  <td>{q.section || "General"}</td>
                                  <td>
                                    <strong>{q.awardedMarks}</strong>
                                  </td>
                                  <td>{q.maxMarks}</td>
                                  <td>{q.note || "—"}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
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

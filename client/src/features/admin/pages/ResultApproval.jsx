import React, { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, CheckCircle2, Clock3, RefreshCw, Send, ShieldCheck } from "lucide-react";
import PageHeader from "../../../components/common/PageHeader";
import StatCard from "../../../components/common/StatCard";
import EmptyState from "../../../components/common/EmptyState";
import LoadingState from "../../../components/common/LoadingState";
import SearchInput from "../../../components/common/SearchInput";
import { resultsApi } from "../../../api/results.api";

export default function ResultApproval({ role = "Admin" }) {
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await resultsApi.list();
      setResults(Array.isArray(res) ? res : []);
    } catch (err) {
      setError(err.message || "Could not load results.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleApprove = async (id) => {
    setBusyId(id);
    setError("");
    setMessage("");
    try {
      await resultsApi.approve(id);
      setMessage("Result approved for publication.");
      await load();
    } catch (err) {
      setError(err.message || "Approval failed.");
    } finally {
      setBusyId("");
    }
  };

  const handlePublish = async (id) => {
    setBusyId(id);
    setError("");
    setMessage("");
    try {
      await resultsApi.publish(id, { showQuestionWiseMarks: true });
      setMessage("Result published. It is now visible to the student.");
      await load();
    } catch (err) {
      setError(err.message || "Publication failed.");
    } finally {
      setBusyId("");
    }
  };

  const handleBulkPublish = async (examId) => {
    setBusyId(examId);
    setError("");
    setMessage("");
    try {
      const res = await resultsApi.publishExam(examId);
      setMessage(`Published ${res.publishedCount} result(s) for this examination.`);
      await load();
    } catch (err) {
      setError(err.message || "Bulk publication failed.");
    } finally {
      setBusyId("");
    }
  };

  const examIdsWithUnpublished = useMemo(() => {
    const map = new Map();
    for (const r of results) {
      if (["Draft", "Approved"].includes(r.status) && r.exam?._id) {
        map.set(String(r.exam._id), r.exam.title);
      }
    }
    return [...map.entries()];
  }, [results]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return results.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.student?.name?.toLowerCase().includes(q) ||
        r.student?.email?.toLowerCase().includes(q) ||
        r.exam?.title?.toLowerCase().includes(q) ||
        r.subject?.toLowerCase().includes(q)
      );
    });
  }, [results, search, statusFilter]);

  if (loading) return <LoadingState label="Loading evaluation results…" />;

  const draftCount = results.filter((r) => r.status === "Draft").length;
  const approvedCount = results.filter((r) => r.status === "Approved").length;
  const publishedCount = results.filter((r) => ["Published", "Revised"].includes(r.status)).length;

  return (
    <section className="feature-page">
      <PageHeader
        eyebrow={`${role.toUpperCase()} WORKSPACE · RESULT MANAGEMENT`}
        title="Result approval & publication"
        description="Review evaluated marks, approve drafts, and publish final results to students."
        actions={
          <button type="button" className="secondary" onClick={load}>
            <RefreshCw size={15} /> Refresh
          </button>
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
          label="Total Results"
          value={results.length}
          detail="Across evaluated scripts"
          icon={<BarChart3 size={18} />}
        />
        <StatCard label="Drafts" value={draftCount} detail="Awaiting approval" icon={<Clock3 size={18} />} />
        <StatCard
          label="Approved"
          value={approvedCount}
          detail="Ready to publish"
          icon={<ShieldCheck size={18} />}
        />
        <StatCard
          label="Published"
          value={publishedCount}
          detail="Visible to students"
          icon={<Send size={18} />}
        />
      </div>

      {examIdsWithUnpublished.length > 0 && (
        <div
          className="panel"
          style={{
            marginBottom: 16,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div>
            <strong>Bulk Exam Result Publication</strong>
            <div style={{ fontSize: 12, color: "#64748b" }}>
              Publish all Draft/Approved results for an examination together.
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {examIdsWithUnpublished.map(([exId, title]) => (
              <button
                key={exId}
                type="button"
                className="primary small-button"
                disabled={busyId === exId}
                onClick={() => handleBulkPublish(exId)}
              >
                <Send size={13} /> Publish All: {title}
              </button>
            ))}
          </div>
        </div>
      )}

      <section className="panel">
        <div className="panel-heading" style={{ flexWrap: "wrap", gap: 12 }}>
          <div>
            <h2>Evaluated Results ({filtered.length})</h2>
            <p>Students cannot view Draft or Approved results until published.</p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <SearchInput value={search} onChange={setSearch} placeholder="Search student, exam or subject…" />
            <div className="filter-pills">
              {["all", "Draft", "Approved", "Published", "Revised"].map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`filter-pill ${statusFilter === st ? "active" : ""}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {st === "all" ? "All" : st}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title="No result records yet"
            description="Finalized teacher evaluations automatically create Draft results here for approval and publication."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>STUDENT</th>
                  <th>EXAMINATION</th>
                  <th>MARKS</th>
                  <th>GRADE / RESULT</th>
                  <th>VERSION</th>
                  <th>STATUS</th>
                  <th>PUBLISHED AT</th>
                  <th>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const pct =
                    r.percentage ?? Math.round((r.marksObtained / Math.max(1, r.maxMarks)) * 10000) / 100;
                  const isPub = ["Published", "Revised"].includes(r.status);
                  return (
                    <tr key={r._id}>
                      <td>
                        <b>{r.student?.name || "Student"}</b>
                        <div style={{ fontSize: 11, color: "#64748b" }}>{r.student?.email}</div>
                      </td>
                      <td>
                        <b>{r.exam?.title || "Examination"}</b>
                        <div style={{ fontSize: 11, color: "#64748b" }}>{r.subject}</div>
                      </td>
                      <td>
                        <strong>
                          {r.marksObtained} / {r.maxMarks}
                        </strong>{" "}
                        ({pct}%)
                      </td>
                      <td>
                        {r.grade || "—"} · {r.resultStatus || (pct >= 40 ? "Pass" : "Fail")}
                      </td>
                      <td>v{r.version || 1}</td>
                      <td>
                        <span
                          className={`status ${isPub ? "green-status" : r.status === "Approved" ? "blue-status" : "gray-status"}`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td>{r.publishedAt ? new Date(r.publishedAt).toLocaleString() : "Not published"}</td>
                      <td>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {["Admin", "HOD"].includes(role) && r.status === "Draft" && (
                            <button
                              type="button"
                              className="secondary small-button"
                              disabled={busyId === r._id}
                              onClick={() => handleApprove(r._id)}
                            >
                              Approve
                            </button>
                          )}
                          {!isPub && (
                            <button
                              type="button"
                              className="primary small-button"
                              disabled={busyId === r._id}
                              onClick={() => handlePublish(r._id)}
                            >
                              <Send size={13} /> Publish
                            </button>
                          )}
                        </div>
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

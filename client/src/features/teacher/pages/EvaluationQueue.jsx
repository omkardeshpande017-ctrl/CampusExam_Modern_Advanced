import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowUpDown, CheckCircle2, ClipboardList, Clock3, PenLine, RefreshCw, Tablet } from "lucide-react";
import PageHeader from "../../../components/common/PageHeader";
import StatCard from "../../../components/common/StatCard";
import EmptyState from "../../../components/common/EmptyState";
import LoadingState from "../../../components/common/LoadingState";
import SearchInput from "../../../components/common/SearchInput";
import { evaluationsApi } from "../../../api/evaluations.api";
import EvaluationWorkspace from "../../evaluation/pages/EvaluationWorkspace";

export default function EvaluationQueue() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [examFilter, setExamFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("newest"); // newest | oldest
  const [selectedAttemptId, setSelectedAttemptId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await evaluationsApi.pending();
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || "Could not load evaluation queue.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const examOptions = useMemo(() => {
    const map = new Map();
    for (const item of items) {
      if (item.exam?._id) map.set(String(item.exam._id), `${item.exam.title} (${item.exam.subject})`);
    }
    return [...map.entries()];
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (examFilter !== "all" && String(item.exam?._id) !== examFilter) return false;
      const matchesSearch =
        !q ||
        item.student?.name?.toLowerCase().includes(q) ||
        item.student?.email?.toLowerCase().includes(q) ||
        item.student?.studentCode?.toLowerCase().includes(q) ||
        String(item.student?._id || "")
          .toLowerCase()
          .includes(q) ||
        item.exam?.title?.toLowerCase().includes(q) ||
        item.exam?.subject?.toLowerCase().includes(q);
      if (!matchesSearch) return false;

      const isDone = item.status === "Evaluated" || item.evaluation?.status === "Completed";
      const isDraft = item.evaluation?.status === "In Progress";
      if (statusFilter === "pending") return !isDone && !isDraft;
      if (statusFilter === "in_progress") return isDraft;
      if (statusFilter === "evaluated") return isDone;
      return true;
    });

    list.sort((a, b) => {
      const ta = new Date(a.submittedAt || 0).getTime();
      const tb = new Date(b.submittedAt || 0).getTime();
      return sortOrder === "newest" ? tb - ta : ta - tb;
    });
    return list;
  }, [items, search, examFilter, statusFilter, sortOrder]);

  if (selectedAttemptId) {
    return (
      <EvaluationWorkspace
        attemptId={selectedAttemptId}
        onBack={() => {
          setSelectedAttemptId("");
          load();
        }}
        onEvaluated={() => load()}
      />
    );
  }

  if (loading) return <LoadingState label="Loading submitted answer scripts…" />;

  const pendingCount = items.filter((x) => x.status === "Submitted" && !x.evaluation).length;
  const inProgressCount = items.filter((x) => x.evaluation?.status === "In Progress").length;
  const completedCount = items.filter(
    (x) => x.status === "Evaluated" || x.evaluation?.status === "Completed"
  ).length;

  return (
    <section className="feature-page">
      <PageHeader
        eyebrow="TEACHER WORKSPACE · ANSWER-SHEET MANAGEMENT"
        title="Submitted answer-sheet queue"
        description="Search, filter, open, annotate and evaluate submitted student answer booklets."
        actions={
          <button type="button" className="secondary" onClick={load}>
            <RefreshCw size={15} /> Refresh Queue
          </button>
        }
      />

      <div className="stat-grid">
        <StatCard
          label="Total Scripts"
          value={items.length}
          detail="Authorized for your exams"
          icon={<ClipboardList size={18} />}
        />
        <StatCard label="Pending" value={pendingCount} detail="Not yet started" icon={<Clock3 size={18} />} />
        <StatCard
          label="In Progress"
          value={inProgressCount}
          detail="Saved drafts"
          icon={<PenLine size={18} />}
        />
        <StatCard
          label="Completed"
          value={completedCount}
          detail="Evaluated & locked"
          icon={<CheckCircle2 size={18} />}
        />
      </div>

      {error && (
        <div className="error" role="alert" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      <section className="panel">
        <div className="panel-heading" style={{ flexWrap: "wrap", gap: 12 }}>
          <div>
            <h2>Submitted Answer Booklets ({filtered.length})</h2>
            <p>Only examinations authorized for your account are accessible.</p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <SearchInput value={search} onChange={setSearch} placeholder="Search student name or ID…" />
            <select
              aria-label="Filter by examination"
              className="queue-select"
              value={examFilter}
              onChange={(e) => setExamFilter(e.target.value)}
            >
              <option value="all">All Examinations</option>
              {examOptions.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="secondary small-button"
              onClick={() => setSortOrder((o) => (o === "newest" ? "oldest" : "newest"))}
              title="Toggle submission date sort"
            >
              <ArrowUpDown size={14} /> {sortOrder === "newest" ? "Newest First" : "Oldest First"}
            </button>
            <div className="filter-pills">
              {[
                ["all", "All"],
                ["pending", "Pending"],
                ["in_progress", "In Progress"],
                ["evaluated", "Completed"],
              ].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  className={`filter-pill ${statusFilter === k ? "active" : ""}`}
                  onClick={() => setStatusFilter(k)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title="No submitted scripts match"
            description="When students submit handwritten tablet answer booklets for your assigned exams, they will appear here."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>STUDENT & ID</th>
                  <th>EXAMINATION</th>
                  <th>SUBMITTED AT</th>
                  <th>PAGES</th>
                  <th>TOTAL MARKS</th>
                  <th>EVALUATION STATUS</th>
                  <th>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => {
                  const isDone = item.status === "Evaluated" || item.evaluation?.status === "Completed";
                  const isDraft = item.evaluation?.status === "In Progress";
                  const isPub = item.result && ["Published", "Revised"].includes(item.result.status);
                  return (
                    <tr key={item._id}>
                      <td>
                        <div className="people-user">
                          <span className="avatar tiny">{item.student?.name?.[0] || "S"}</span>
                          <span>
                            <b>{item.student?.name || "Student"}</b>
                            <small>
                              <code>
                                {item.student?.studentCode ||
                                  String(item.student?._id || "")
                                    .slice(-8)
                                    .toUpperCase()}
                              </code>{" "}
                              · {item.student?.email || ""}
                            </small>
                          </span>
                        </div>
                      </td>
                      <td>
                        <b>{item.exam?.title}</b>
                        <div style={{ fontSize: 11, color: "#64748b" }}>
                          {item.exam?.subject} {item.exam?.subjectCode ? `(${item.exam.subjectCode})` : ""}
                        </div>
                      </td>
                      <td>{item.submittedAt ? new Date(item.submittedAt).toLocaleString() : "—"}</td>
                      <td>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                          <Tablet size={14} /> {item.pageCount} page(s)
                        </span>
                      </td>
                      <td>
                        <strong>
                          {item.evaluation
                            ? `${item.evaluation.totalAwarded} / ${item.evaluation.maxMarks}`
                            : `— / ${item.exam?.maxMarks || 100}`}
                        </strong>
                      </td>
                      <td>
                        <span
                          className={`status ${isPub || isDone ? "green-status" : isDraft ? "blue-status" : "gray-status"}`}
                        >
                          {isPub
                            ? `Published (${item.result.status})`
                            : isDone
                              ? "Completed"
                              : isDraft
                                ? "In Progress"
                                : "Pending"}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="primary small-button"
                          onClick={() => setSelectedAttemptId(item._id)}
                        >
                          <PenLine size={14} /> {isDone ? "View / Re-Eval" : isDraft ? "Resume" : "Evaluate"}
                        </button>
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

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  CloudOff,
  PenLine,
  Tablet,
  Wifi,
} from "lucide-react";
import PageHeader from "../../../components/common/PageHeader";
import StatCard from "../../../components/common/StatCard";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";
import { examsApi } from "../../../api/exams.api";
import { attemptsApi } from "../../../api/attempts.api";
import { resultsApi } from "../../../api/results.api";
import { getAllOfflineDrafts, getPendingSyncOps } from "../../handwriting/utils/offlineStore";

export default function StudentOverview({ onNavigate, onOpenExam }) {
  const [exams, setExams] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [results, setResults] = useState([]);
  const [recoveryInfo, setRecoveryInfo] = useState({ pendingOps: 0, localPages: 0 });
  const [online, setOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const onOn = () => setOnline(true);
    const onOff = () => setOnline(false);
    window.addEventListener("online", onOn);
    window.addEventListener("offline", onOff);
    return () => {
      window.removeEventListener("online", onOn);
      window.removeEventListener("offline", onOff);
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ex, att, res, drafts] = await Promise.all([
        examsApi.list(),
        attemptsApi.my(),
        resultsApi.list(),
        getAllOfflineDrafts(),
      ]);
      const attList = att?.attempts || [];
      setExams(Array.isArray(ex) ? ex : []);
      setAttempts(attList);
      setResults(Array.isArray(res) ? res : []);

      const active = attList.find((a) => a.status === "In Progress");
      if (active) {
        const ops = await getPendingSyncOps(active._id);
        const draft = drafts.find((d) => d.attemptId === active._id);
        setRecoveryInfo({
          pendingOps: ops.length,
          localPages: draft?.pages?.filter((p) => p.dirty).length || 0,
        });
      } else {
        setRecoveryInfo({ pendingOps: 0, localPages: 0 });
      }
    } catch {
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading student examination overview…" />;

  const upcomingCount = exams.filter((e) => ["Scheduled", "Active"].includes(e.status)).length;
  const submittedCount = attempts.filter((a) => ["Submitted", "Evaluated"].includes(a.status)).length;
  const inProgressAttempt = attempts.find((a) => a.status === "In Progress");

  return (
    <section className="feature-page">
      <PageHeader
        eyebrow="STUDENT WORKSPACE"
        title="My examination space"
        description="Track upcoming examinations, recover active tablet sessions and review published results."
        actions={
          <button type="button" className="primary" onClick={() => onNavigate?.("Tablet exam")}>
            <Tablet size={16} /> Open Tablet Exam
          </button>
        }
      />

      {inProgressAttempt && (
        <div className="panel recovery-banner-card" style={{ marginBottom: 18 }}>
          <div className="recovery-banner-head">
            <div>
              <span className="eyebrow">EXAMINATION RECOVERY DASHBOARD</span>
              <h3>{inProgressAttempt.exam?.title || "Active Examination"}</h3>
              <p>
                <span>
                  Attempt: <strong>{inProgressAttempt.status}</strong>
                </span>
                {" · "}
                <span>Rev #{inProgressAttempt.sheetRevision || 0}</span>
                {" · "}
                <span>
                  Last saved:{" "}
                  {inProgressAttempt.lastSavedAt
                    ? new Date(inProgressAttempt.lastSavedAt).toLocaleTimeString()
                    : "—"}
                </span>
                {" · "}
                <span>
                  Last synced:{" "}
                  {inProgressAttempt.lastSyncedAt
                    ? new Date(inProgressAttempt.lastSyncedAt).toLocaleTimeString()
                    : "—"}
                </span>
                {" · "}
                <span>
                  Pending changes: <strong>{recoveryInfo.pendingOps || recoveryInfo.localPages}</strong>
                </span>
                {" · "}
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  {online ? <Wifi size={13} /> : <CloudOff size={13} />} {online ? "Online" : "Offline"}
                </span>
              </p>
            </div>
            <button
              type="button"
              className="primary"
              onClick={() => onOpenExam?.(inProgressAttempt.exam?._id || inProgressAttempt.exam)}
            >
              <PenLine size={15} /> Resume Examination <ArrowUpRight size={14} />
            </button>
          </div>
        </div>
      )}

      <div className="stat-grid">
        <StatCard
          label="Scheduled Exams"
          value={String(upcomingCount).padStart(2, "0")}
          detail="Active & upcoming"
          icon={<CalendarDays size={18} />}
        />
        <StatCard
          label="In Progress"
          value={String(inProgressAttempt ? 1 : 0).padStart(2, "0")}
          detail={recoveryInfo.pendingOps > 0 ? `${recoveryInfo.pendingOps} pending sync` : "Synced"}
          icon={<Tablet size={18} />}
        />
        <StatCard
          label="Submitted Scripts"
          value={String(submittedCount).padStart(2, "0")}
          detail="Sealed answer booklets"
          icon={<CheckCircle2 size={18} />}
        />
        <StatCard
          label="Published Results"
          value={String(results.length).padStart(2, "0")}
          detail="Approved marks"
          icon={<BarChart3 size={18} />}
        />
      </div>

      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>Examination Calendar</h3>
              <p>Your scheduled and active tablet examinations</p>
            </div>
            <button type="button" className="text-action" onClick={() => onNavigate?.("Examinations")}>
              View all <ArrowUpRight size={15} />
            </button>
          </div>
          {exams.length === 0 ? (
            <EmptyState
              title="No examinations scheduled"
              description="Scheduled examinations will appear here."
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>EXAMINATION</th>
                    <th>DATE</th>
                    <th>STATUS</th>
                    <th>ACTION</th>
                  </tr>
                </thead>
                <tbody>
                  {exams.slice(0, 5).map((exam) => {
                    const att = attempts.find((a) => String(a.exam?._id || a.exam) === String(exam._id));
                    return (
                      <tr key={exam._id}>
                        <td>
                          <div className="exam-title">
                            <span className="exam-mini">
                              <BookOpen size={15} />
                            </span>
                            <span>
                              <b>{exam.title}</b>
                              <small>{exam.subject}</small>
                            </span>
                          </div>
                        </td>
                        <td>{exam.scheduledAt ? new Date(exam.scheduledAt).toLocaleDateString() : "TBA"}</td>
                        <td>
                          <span
                            className={`status ${att?.status === "Submitted" || att?.status === "Evaluated" ? "green-status" : "blue-status"}`}
                          >
                            {att?.status || exam.status}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="secondary small-button"
                            onClick={() => onOpenExam?.(exam._id)}
                          >
                            {att?.status === "In Progress" ? "Resume" : "Open"}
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

        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>Published Results</h3>
              <p>Latest released grades</p>
            </div>
            <button type="button" className="text-action" onClick={() => onNavigate?.("Results")}>
              View all <ArrowUpRight size={15} />
            </button>
          </div>
          {results.length === 0 ? (
            <EmptyState
              title="No published results yet"
              description="Results appear after evaluation and admin approval."
            />
          ) : (
            results.slice(0, 5).map((r) => (
              <div className="list-row" key={r._id}>
                <div className="row-icon green-bg">
                  <BarChart3 size={16} />
                </div>
                <div className="row-main">
                  <b>{r.exam?.title || r.subject}</b>
                  <small>
                    {r.marksObtained} / {r.maxMarks} · Grade {r.grade || "—"}
                  </small>
                </div>
                <span className="status green-status">{r.status}</span>
              </div>
            ))
          )}
        </section>
      </div>
    </section>
  );
}

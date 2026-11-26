import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock3,
  FileCheck2,
  PenLine,
  RefreshCw,
  Tablet,
} from "lucide-react";
import PageHeader from "../../../components/common/PageHeader";
import StatCard from "../../../components/common/StatCard";
import EmptyState from "../../../components/common/EmptyState";
import LoadingState from "../../../components/common/LoadingState";
import { examsApi } from "../../../api/exams.api";
import { attemptsApi } from "../../../api/attempts.api";
import { getAllOfflineDrafts } from "../../handwriting/utils/offlineStore";

function classifyExam(exam, attempt, nowMs) {
  const startMs = exam.scheduledAt ? new Date(exam.scheduledAt).getTime() : 0;
  const endMs = startMs + Number(exam.durationMinutes || 60) * 60000;

  if (attempt?.status === "In Progress") {
    if (endMs && nowMs > endMs) {
      return {
        bucket: "active",
        label: "In Progress",
        tone: "blue-status",
        actionLabel: "Finalize / Check Status",
      };
    }
    return { bucket: "active", label: "In Progress", tone: "blue-status", actionLabel: "Resume Examination" };
  }
  if (attempt?.status === "Submitted") {
    return { bucket: "submitted", label: "Submitted", tone: "green-status", actionLabel: "View Receipt" };
  }
  if (attempt?.status === "Evaluated" || ["Completed", "Published"].includes(exam.status)) {
    return {
      bucket: "completed",
      label: attempt?.status === "Evaluated" ? "Evaluated" : "Completed",
      tone: "green-status",
      actionLabel: attempt ? "View Receipt" : "View Details",
    };
  }
  if (["Scheduled", "Active"].includes(exam.status)) {
    if (startMs && nowMs < startMs) {
      return {
        bucket: "upcoming",
        label: "Scheduled",
        tone: "gray-status",
        actionLabel: "View Instructions",
      };
    }
    if (endMs && nowMs > endMs) {
      return { bucket: "missed", label: "Expired", tone: "gray-status", actionLabel: "Window Closed" };
    }
    return { bucket: "available", label: "Available", tone: "blue-status", actionLabel: "Start Examination" };
  }
  return { bucket: "missed", label: "Expired", tone: "gray-status", actionLabel: "Closed" };
}

export default function ExamSchedule({ onOpenExam }) {
  const [exams, setExams] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [draftsByAttempt, setDraftsByAttempt] = useState(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeBucket, setActiveBucket] = useState("all");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [examRes, attRes, drafts] = await Promise.all([
        examsApi.list(),
        attemptsApi.my(),
        getAllOfflineDrafts(),
      ]);
      setExams(Array.isArray(examRes) ? examRes : []);
      setAttempts(attRes?.attempts || []);
      setDraftsByAttempt(new Map((drafts || []).map((d) => [d.attemptId, d])));
    } catch (err) {
      setError(err.message || "Could not load your examination schedule.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const now = Date.now();
  const attemptByExam = useMemo(
    () => new Map(attempts.map((a) => [String(a.exam?._id || a.exam), a])),
    [attempts]
  );

  const grouped = useMemo(() => {
    const groups = {
      active: [],
      available: [],
      upcoming: [],
      submitted: [],
      completed: [],
      missed: [],
    };
    for (const exam of exams) {
      const att = attemptByExam.get(String(exam._id));
      const meta = classifyExam(exam, att, now);
      groups[meta.bucket].push({ exam, attempt: att, meta });
    }
    return groups;
  }, [exams, attemptByExam, now]);

  if (loading) return <LoadingState label="Loading your examination dashboard…" />;

  const sections = [
    ["active", "Active Examinations", "Currently in progress — resume where you left off"],
    ["available", "Available Examinations", "Open right now for starting your tablet attempt"],
    ["upcoming", "Upcoming Examinations", "Scheduled future assessments"],
    ["submitted", "Submitted Examinations", "Sealed answer booklets awaiting evaluation"],
    ["completed", "Completed & Evaluated Examinations", "Evaluated or completed assessments"],
    ["missed", "Missed / Expired Examinations", "Examination window ended without submission"],
  ].filter(([key]) => activeBucket === "all" || activeBucket === key);

  return (
    <section className="feature-page">
      <PageHeader
        eyebrow="STUDENT EXAMINATION PORTAL"
        title="My examinations"
        description="View active, available, upcoming, submitted, completed and missed examinations."
        actions={
          <button type="button" className="secondary" onClick={load}>
            <RefreshCw size={15} /> Refresh
          </button>
        }
      />

      <div className="stat-grid">
        <StatCard
          label="Available Now"
          value={grouped.available.length}
          detail="Ready to start"
          icon={<Tablet size={17} />}
        />
        <StatCard
          label="In Progress"
          value={grouped.active.length}
          detail="Active attempts"
          icon={<PenLine size={17} />}
        />
        <StatCard
          label="Upcoming"
          value={grouped.upcoming.length}
          detail="Scheduled ahead"
          icon={<Clock3 size={17} />}
        />
        <StatCard
          label="Submitted / Done"
          value={grouped.submitted.length + grouped.completed.length}
          detail="Sealed booklets"
          icon={<CheckCircle2 size={17} />}
        />
      </div>

      {error && (
        <div className="error" role="alert" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      <div className="filter-pills" style={{ marginBottom: 16 }}>
        {[
          ["all", `All (${exams.length})`],
          ["active", `Active (${grouped.active.length})`],
          ["available", `Available (${grouped.available.length})`],
          ["upcoming", `Upcoming (${grouped.upcoming.length})`],
          ["submitted", `Submitted (${grouped.submitted.length})`],
          ["completed", `Completed (${grouped.completed.length})`],
          ["missed", `Missed (${grouped.missed.length})`],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`filter-pill ${activeBucket === key ? "active" : ""}`}
            onClick={() => setActiveBucket(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {exams.length === 0 ? (
        <section className="panel">
          <EmptyState
            title="No examinations assigned yet"
            description="Scheduled examinations assigned to your cohort or account will appear here."
          />
        </section>
      ) : (
        <div style={{ display: "grid", gap: 18 }}>
          {sections.map(([bucketKey, heading, subtitle]) => {
            const list = grouped[bucketKey];
            if (activeBucket === "all" && list.length === 0) return null;
            return (
              <section key={bucketKey} className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>{heading}</h2>
                    <p>{subtitle}</p>
                  </div>
                </div>
                {list.length === 0 ? (
                  <EmptyState
                    title={`No ${heading.toLowerCase()}`}
                    description="Check another category or refresh."
                  />
                ) : (
                  <div className="exam-lobby-grid">
                    {list.map(({ exam, attempt, meta }) => {
                      const start = exam.scheduledAt ? new Date(exam.scheduledAt) : null;
                      const end = start
                        ? new Date(start.getTime() + Number(exam.durationMinutes || 60) * 60000)
                        : null;
                      const hasLocalDirty =
                        attempt && draftsByAttempt.get(attempt._id)?.pages?.some((p) => p.dirty);

                      return (
                        <article key={exam._id} className="exam-lobby-card">
                          <div className="exam-lobby-top">
                            <span className={`status ${meta.tone}`}>{meta.label}</span>
                            <small>
                              {exam.subjectCode ? `${exam.subjectCode} · ` : ""}
                              {exam.durationMinutes || 60} min
                            </small>
                          </div>
                          <h3>{exam.title}</h3>
                          <p className="exam-lobby-sub">
                            {exam.subject}
                            {exam.maxMarks ? ` · ${exam.maxMarks} marks` : ""}
                          </p>
                          <div className="exam-lobby-meta">
                            <span>
                              <Calendar size={14} /> {start ? start.toLocaleDateString() : "TBA"}
                            </span>
                            <span>
                              <Clock3 size={14} />{" "}
                              {start
                                ? start.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                                : "—"}{" "}
                              –{" "}
                              {end ? end.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}
                            </span>
                            {(exam.paperInstructions || exam.instructions) && (
                              <span className="exam-card-instr">
                                <BookOpen size={14} />{" "}
                                {(exam.paperInstructions || exam.instructions).slice(0, 72)}
                                {(exam.paperInstructions || exam.instructions).length > 72 ? "…" : ""}
                              </span>
                            )}
                            {attempt && (
                              <span>
                                <FileCheck2 size={14} /> {attempt.pageCount || 0} page(s) · Rev #
                                {attempt.sheetRevision || 0}
                                {hasLocalDirty ? " · Pending sync" : ""}
                              </span>
                            )}
                          </div>
                          <div className="exam-lobby-actions">
                            <button
                              type="button"
                              className={meta.bucket === "missed" ? "secondary" : "primary"}
                              style={{ width: "100%" }}
                              disabled={meta.bucket === "missed" && !attempt}
                              onClick={() => onOpenExam?.(exam._id)}
                            >
                              {meta.bucket === "missed" ? <AlertCircle size={15} /> : <PenLine size={15} />}
                              {meta.actionLabel}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}

import React from "react";
import { Clock3, PenLine, RefreshCw, Tablet } from "lucide-react";
import EmptyState from "../../../components/common/EmptyState";

/**
 * Student examination lobby displaying an active session recovery card
 * and assigned examinations ready to start, resume, or inspect.
 */
export default function ExamLobby({
  exams,
  attempts,
  offlineDrafts,
  lobbyError,
  onReload,
  onResumeAttempt,
  onSelectExam,
}) {
  const activeAttempt = attempts.find((a) => a.status === "In Progress");
  const matchingDraft = activeAttempt ? offlineDrafts.find((d) => d.attemptId === activeAttempt._id) : null;
  const localDirtyPages = matchingDraft?.pages?.filter((p) => p.dirty).length || 0;

  return (
    <section className="tablet-lobby">
      {activeAttempt && (
        <div className="panel recovery-banner-card" style={{ marginBottom: 16 }}>
          <div className="recovery-banner-head">
            <div>
              <span className="eyebrow">ACTIVE EXAMINATION RECOVERY</span>
              <h3>{activeAttempt.exam?.title || "In-Progress Examination"}</h3>
              <p>
                Status: <strong>{activeAttempt.status}</strong> · Server Rev #
                {activeAttempt.sheetRevision || 0} · {activeAttempt.pageCount || 0} page(s) saved
                {activeAttempt.lastSyncedAt
                  ? ` · Last synced ${new Date(activeAttempt.lastSyncedAt).toLocaleTimeString()}`
                  : ""}
                {localDirtyPages > 0 ? ` · ${localDirtyPages} pending local page(s) ready to sync` : ""}
              </p>
            </div>
            <button type="button" className="primary" onClick={() => onResumeAttempt(activeAttempt._id)}>
              <PenLine size={16} /> Resume Examination
            </button>
          </div>
        </div>
      )}

      <div className="panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">STUDENT · TABLET EXAMINATION</span>
            <h2 style={{ margin: "6px 0 4px" }}>Digital Answer Booklet Examinations</h2>
            <p>
              Select an assigned examination to read instructions, write handwritten answers, and synchronize
              reliably.
            </p>
          </div>
          <button type="button" className="secondary" onClick={onReload}>
            <RefreshCw size={15} /> Refresh
          </button>
        </div>

        {lobbyError && (
          <div className="error" role="alert" style={{ marginBottom: 14 }}>
            {lobbyError}
          </div>
        )}

        {exams.length === 0 ? (
          <EmptyState
            title="No examinations scheduled yet"
            description="Once the examination cell publishes or schedules an exam for you, it will appear here."
          />
        ) : (
          <div className="exam-lobby-grid">
            {exams.map((exam) => {
              const att = attempts.find((a) => String(a.exam?._id || a.exam) === String(exam._id));
              const nowMs = Date.now();
              const startMs = exam.scheduledAt ? new Date(exam.scheduledAt).getTime() : 0;
              const endMs = startMs + Number(exam.durationMinutes || 60) * 60000;
              const isLive =
                ["Scheduled", "Active"].includes(exam.status) && nowMs >= startMs && nowMs <= endMs;

              return (
                <article key={exam._id} className="exam-lobby-card">
                  <div className="exam-lobby-top">
                    <span
                      className={`status ${
                        att?.status === "Submitted" || att?.status === "Evaluated"
                          ? "green-status"
                          : isLive
                            ? "blue-status"
                            : "gray-status"
                      }`}
                    >
                      {att ? att.status : isLive ? "Available" : exam.status}
                    </span>
                    <small>
                      {exam.subjectCode ? `${exam.subjectCode} · ` : ""}
                      {exam.durationMinutes || 60} min
                    </small>
                  </div>
                  <h3>{exam.title}</h3>
                  <p className="exam-lobby-sub">
                    {exam.subject} {exam.maxMarks ? `· ${exam.maxMarks} marks` : ""}
                  </p>
                  <div className="exam-lobby-meta">
                    <span>
                      <Clock3 size={14} />{" "}
                      {exam.scheduledAt ? new Date(exam.scheduledAt).toLocaleString() : "TBA"}
                    </span>
                    {att && (
                      <span>
                        <Tablet size={14} /> {att.pageCount || 0} page(s) · Rev #{att.sheetRevision || 0}
                      </span>
                    )}
                  </div>
                  <div className="exam-lobby-actions">
                    <button
                      type="button"
                      className="primary"
                      style={{ width: "100%" }}
                      onClick={() => onSelectExam(exam)}
                    >
                      {att?.status === "In Progress"
                        ? "Resume Examination"
                        : att?.status === "Submitted" || att?.status === "Evaluated"
                          ? "View Submission Receipt"
                          : "View Instructions & Start"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

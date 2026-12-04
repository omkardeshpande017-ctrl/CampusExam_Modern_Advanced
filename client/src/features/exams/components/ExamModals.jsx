import React from "react";
import { AlertTriangle } from "lucide-react";
import { SYNC_LABELS } from "../utils/examHelpers";

/**
 * Expandable live progress bar and statistics strip during an active examination.
 */
export function ExamProgressBar({ stats, totalQuestions, pageCount, lastSavedAt, syncState, timerParts }) {
  return (
    <div className="progress-monitor-bar" role="region" aria-label="Examination progress monitor">
      <div className="pm-stat">
        <span>Total Qs</span>
        <strong>{totalQuestions}</strong>
      </div>
      <div className="pm-stat answered">
        <span>Answered</span>
        <strong>{stats.answeredCount}</strong>
      </div>
      <div className="pm-stat partial">
        <span>Partial</span>
        <strong>{stats.partialCount}</strong>
      </div>
      <div className="pm-stat unanswered">
        <span>Unanswered</span>
        <strong>{stats.unansweredCount}</strong>
      </div>
      <div className="pm-stat review">
        <span>Review</span>
        <strong>{stats.reviewCount}</strong>
      </div>
      <div className="pm-stat">
        <span>Pages</span>
        <strong>{pageCount}</strong>
      </div>
      <div className="pm-stat">
        <span>Last Saved</span>
        <strong>
          {lastSavedAt
            ? lastSavedAt.toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              })
            : "—"}
        </strong>
      </div>
      <div className="pm-stat">
        <span>Sync Status</span>
        <strong>{SYNC_LABELS[syncState]}</strong>
      </div>
      <div className="pm-stat">
        <span>Time Left</span>
        <strong>
          {timerParts.hrs}:{timerParts.mins}:{timerParts.secs}
        </strong>
      </div>
      <div className="pm-bar-wrap">
        <div className="pm-bar-track">
          <span style={{ width: `${stats.completionPct}%` }} />
        </div>
        <small>{stats.completionPct}% complete</small>
      </div>
    </div>
  );
}

/**
 * Final submission confirmation dialog summarizing answered, partial, review, and time remaining.
 */
export function SubmissionConfirmDialog({
  open,
  submitting,
  totalQuestions,
  stats,
  pageCount,
  timerParts,
  onClose,
  onReviewUnanswered,
  onConfirmSubmit,
}) {
  if (!open) return null;

  const remainingIncomplete = stats.unansweredCount + stats.partialCount;

  return (
    <div className="dialog-backdrop" role="presentation" onClick={() => !submitting && onClose()}>
      <section
        className="dialog submit-summary-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="submit-summary-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="submit-summary-title">Confirm Final Examination Submission</h2>
        <p>Review your examination progress before locking your digital answer booklet.</p>

        <div className="submit-summary-grid">
          <div>
            <small>Total Questions</small>
            <strong>{totalQuestions}</strong>
          </div>
          <div>
            <small>Answered</small>
            <strong style={{ color: "#15803d" }}>{stats.answeredCount}</strong>
          </div>
          <div>
            <small>Unanswered / Partial</small>
            <strong style={{ color: remainingIncomplete > 0 ? "#b45309" : "#334155" }}>
              {remainingIncomplete}
            </strong>
          </div>
          <div>
            <small>Marked for Review</small>
            <strong style={{ color: "#b45309" }}>{stats.reviewCount}</strong>
          </div>
          <div>
            <small>Answer Pages</small>
            <strong>{pageCount}</strong>
          </div>
          <div>
            <small>Remaining Time</small>
            <strong>
              {timerParts.hrs}:{timerParts.mins}:{timerParts.secs}
            </strong>
          </div>
        </div>

        {(remainingIncomplete > 0 || stats.reviewCount > 0) && (
          <div className="exam-window-banner warn" style={{ marginTop: 12 }}>
            <AlertTriangle size={16} />
            <span>
              You still have {remainingIncomplete} unanswered/partial question(s)
              {stats.reviewCount > 0 ? ` and ${stats.reviewCount} marked for review` : ""}.
            </span>
          </div>
        )}

        <div className="submit-dialog-actions">
          <button type="button" className="button button-secondary" disabled={submitting} onClick={onClose}>
            Return to Examination
          </button>
          {remainingIncomplete > 0 && (
            <button
              type="button"
              className="button button-secondary"
              disabled={submitting}
              onClick={onReviewUnanswered}
            >
              Review Unanswered Questions
            </button>
          )}
          <button
            type="button"
            className="button button-primary"
            disabled={submitting}
            onClick={onConfirmSubmit}
          >
            {submitting ? "Synchronizing & Submitting…" : "Submit Final Examination"}
          </button>
        </div>
      </section>
    </div>
  );
}

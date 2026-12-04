import React from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock3,
  CloudOff,
  Maximize2,
  Minimize2,
  RefreshCw,
  Save,
  Send,
} from "lucide-react";
import { SYNC_LABELS } from "../utils/examHelpers";

/**
 * Sticky top bar inside an active examination displaying attempt metadata,
 * autosave/sync status, server countdown clock, focus mode toggle, and submit button.
 */
export default function ExamHeader({
  user,
  attempt,
  autosave,
  timerParts,
  timerTone,
  distractionFree,
  submitting,
  onExitSession,
  onToggleDistractionFree,
  onRequestSubmit,
}) {
  return (
    <header className="exam-runner-header">
      <div className="exam-header-identity">
        <button
          type="button"
          className="header-back-btn"
          onClick={onExitSession}
          title="Synchronize and return to exam dashboard"
        >
          <ArrowLeft size={17} />
        </button>
        <div className="exam-header-titles">
          <div className="exam-header-college">CAMPUS UNIVERSITY EXAMINATION PORTAL</div>
          <h1>
            {attempt.exam?.title || "Examination"} <span>· {attempt.exam?.subject || "Subject"}</span>
          </h1>
          <small>
            {user?.name || "Student"} · Start:{" "}
            {attempt.startedAt
              ? new Date(attempt.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
              : "—"}{" "}
            · Deadline:{" "}
            {attempt.deadlineAt
              ? new Date(attempt.deadlineAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
              : "—"}{" "}
            · Rev #{autosave.sheetRevision}
          </small>
        </div>
      </div>

      <div className="exam-header-controls">
        <div
          className={`save-pill sync-${autosave.syncState}`}
          title={autosave.lastError || "Synchronization status"}
        >
          {(autosave.syncState === "saving" || autosave.syncState === "synchronizing") && (
            <RefreshCw size={14} className="spin" />
          )}
          {autosave.syncState === "saved" && <CheckCircle2 size={14} />}
          {autosave.syncState === "offline" && <CloudOff size={14} />}
          {autosave.syncState === "pending" && <Clock3 size={14} />}
          {autosave.syncState === "failed" && <AlertTriangle size={14} />}
          <span>
            {SYNC_LABELS[autosave.syncState] || "Pending synchronization"}
            {autosave.pendingCount > 0 && autosave.syncState !== "saved" ? ` (${autosave.pendingCount})` : ""}
          </span>
          {(autosave.syncState === "failed" || autosave.syncState === "pending") && autosave.online && (
            <button
              type="button"
              className="retry-save-btn"
              onClick={() => autosave.flushQueue({ isSync: true, forceResetRetries: true })}
            >
              · Retry
            </button>
          )}
        </div>

        <button
          type="button"
          className="header-action-btn"
          disabled={
            autosave.syncState === "saving" || autosave.syncState === "synchronizing" || !autosave.online
          }
          onClick={() => autosave.flushQueue({ isSync: true, forceResetRetries: true })}
          title="Save and synchronize all pending changes now"
        >
          <Save size={15} /> <span>Save</span>
        </button>

        <div
          className={`timer-pill tone-${timerTone}`}
          aria-live="polite"
          title={`Server-authoritative deadline: ${attempt.deadlineAt ? new Date(attempt.deadlineAt).toLocaleString() : ""}`}
        >
          <Clock3 size={16} />
          <div className="timer-segments">
            <span>
              <strong>{timerParts.hrs}</strong>
              <small>h</small>
            </span>
            :
            <span>
              <strong>{timerParts.mins}</strong>
              <small>m</small>
            </span>
            :
            <span>
              <strong>{timerParts.secs}</strong>
              <small>s</small>
            </span>
          </div>
        </div>

        <button
          type="button"
          className="header-action-btn icon-only"
          onClick={onToggleDistractionFree}
          title={distractionFree ? "Exit distraction-free view" : "Enter distraction-free view"}
          aria-label="Toggle distraction-free mode"
        >
          {distractionFree ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>

        <button type="button" className="submit-exam-btn" disabled={submitting} onClick={onRequestSubmit}>
          <Send size={15} /> <span>{submitting ? "Submitting…" : "Submit Exam"}</span>
        </button>
      </div>
    </header>
  );
}

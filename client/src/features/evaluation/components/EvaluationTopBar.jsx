import React from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
} from "lucide-react";

/**
 * Header toolbar inside the digital answer-sheet evaluation workspace.
 */
export default function EvaluationTopBar({
  examTitle,
  studentName,
  saveState,
  lastSavedAt,
  isPublished,
  isFinalized,
  isLocked,
  reEvalActive,
  savingBusy,
  publishing,
  evaluationStatus,
  evaluationRevision,
  resultStatus,
  hasResult,
  onBack,
  onSaveDraft,
  onOpenFinalize,
  onOpenReEvalModal,
  onActivateReEval,
  onPublishResult,
}) {
  const pillClass = saveState === "error" ? "failed" : saveState === "dirty" ? "pending" : saveState;
  const savedLabel = lastSavedAt
    ? `Saved ${lastSavedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`
    : "Saved";

  return (
    <div className="eval-top-bar">
      <div className="eval-top-left">
        {onBack && (
          <button type="button" className="secondary" onClick={onBack}>
            <ArrowLeft size={15} /> Back to Queue
          </button>
        )}
        <div>
          <span className="eyebrow">DIGITAL ANSWER-SHEET EVALUATION</span>
          <h2 style={{ margin: "4px 0 0" }}>
            {examTitle} — {studentName}
          </h2>
        </div>
      </div>

      <div className="eval-top-actions">
        <div className={`save-pill sync-${pillClass}`}>
          {saveState === "saving" && <RefreshCw size={13} className="spin" />}
          {saveState === "saved" && <CheckCircle2 size={13} />}
          {saveState === "dirty" && <Clock3 size={13} />}
          {saveState === "error" && <AlertTriangle size={13} />}
          <span>
            {saveState === "saving"
              ? "Saving…"
              : saveState === "saved"
                ? savedLabel
                : saveState === "dirty"
                  ? "Unsaved changes"
                  : "Save failed"}
          </span>
          {saveState === "error" && (
            <button type="button" className="retry-save-btn" onClick={onSaveDraft}>
              · Retry
            </button>
          )}
        </div>

        <span
          className={`status ${isPublished ? "green-status" : isFinalized ? "blue-status" : "gray-status"}`}
        >
          {isPublished
            ? `Result ${resultStatus}`
            : isFinalized
              ? `Locked (Rev #${evaluationRevision || 1})`
              : evaluationStatus || "Pending"}
        </span>

        {!isLocked ? (
          <>
            <button type="button" className="secondary" disabled={savingBusy} onClick={onSaveDraft}>
              <Save size={15} /> Save Draft
            </button>
            <button
              type="button"
              className="primary"
              disabled={savingBusy}
              onClick={reEvalActive ? onOpenReEvalModal : onOpenFinalize}
            >
              <ClipboardCheck size={15} /> {reEvalActive ? "Submit Re-Evaluation" : "Finalize Evaluation"}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="secondary" onClick={onActivateReEval}>
              <RotateCcw size={15} /> Re-Evaluate
            </button>
            {hasResult && !isPublished && (
              <button type="button" className="primary" disabled={publishing} onClick={onPublishResult}>
                <Send size={15} /> {publishing ? "Publishing…" : "Publish Result"}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

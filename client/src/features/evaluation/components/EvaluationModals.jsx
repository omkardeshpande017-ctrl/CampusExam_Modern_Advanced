import React from "react";
import { AlertTriangle } from "lucide-react";

/**
 * Confirmation modal shown before locking evaluation marks and creating a draft Result record.
 */
export function FinalizeEvaluationModal({
  open,
  savingBusy,
  questionCount,
  evaluatedCount,
  unevaluatedCount,
  missingFeedbackCount,
  totalAwarded,
  maxMarks,
  gradePreview,
  onClose,
  onSaveDraftAndClose,
  onConfirmFinalize,
}) {
  if (!open) return null;

  return (
    <div className="dialog-backdrop" role="presentation" onClick={() => !savingBusy && onClose()}>
      <section
        className="dialog submit-summary-dialog"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <h2>Finalize Evaluation &amp; Lock Marks</h2>
        <p>Review the evaluation summary before locking and generating the draft Result record.</p>
        <div className="submit-summary-grid">
          <div>
            <small>Total Questions</small>
            <strong>{questionCount}</strong>
          </div>
          <div>
            <small>Evaluated</small>
            <strong style={{ color: "#15803d" }}>{evaluatedCount}</strong>
          </div>
          <div>
            <small>Unevaluated</small>
            <strong style={{ color: unevaluatedCount > 0 ? "#b45309" : "#334155" }}>
              {unevaluatedCount}
            </strong>
          </div>
          <div>
            <small>Marks Obtained</small>
            <strong>{totalAwarded}</strong>
          </div>
          <div>
            <small>Maximum Marks</small>
            <strong>{maxMarks}</strong>
          </div>
          <div>
            <small>Grade / Status</small>
            <strong>
              {gradePreview.grade} ({gradePreview.resultStatus})
            </strong>
          </div>
        </div>

        {(unevaluatedCount > 0 || missingFeedbackCount > 0) && (
          <div className="exam-window-banner warn" style={{ marginTop: 12 }}>
            <AlertTriangle size={16} />
            <span>
              {unevaluatedCount > 0 ? `${unevaluatedCount} question(s) still marked pending. ` : ""}
              {missingFeedbackCount > 0
                ? `${missingFeedbackCount} question(s) have no written feedback.`
                : ""}
            </span>
          </div>
        )}

        <div className="submit-dialog-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={savingBusy}
            onClick={onSaveDraftAndClose}
          >
            Save as Draft
          </button>
          <button type="button" className="button button-secondary" disabled={savingBusy} onClick={onClose}>
            Continue Evaluation
          </button>
          <button
            type="button"
            className="button button-primary"
            disabled={savingBusy}
            onClick={onConfirmFinalize}
          >
            {savingBusy ? "Finalizing…" : "Finalize Evaluation"}
          </button>
        </div>
      </section>
    </div>
  );
}

/**
 * Audit-reason modal required when submitting a controlled re-evaluation revision.
 */
export function ReEvaluationModal({ open, savingBusy, reason, onChangeReason, onClose, onConfirm }) {
  if (!open) return null;

  return (
    <div className="dialog-backdrop" role="presentation" onClick={() => !savingBusy && onClose()}>
      <section
        className="dialog submit-summary-dialog"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <h2>Record Controlled Re-Evaluation</h2>
        <p>
          A new revision entry will be appended to the audit trail without overwriting prior revision history.
        </p>
        <div className="form-field" style={{ marginTop: 12 }}>
          <label htmlFor="re-eval-reason">Re-evaluation Reason (required)</label>
          <textarea
            id="re-eval-reason"
            rows={3}
            placeholder="e.g. Recounted marks for Q2b and awarded step marks for diagram…"
            value={reason}
            onChange={(e) => onChangeReason(e.target.value)}
          />
        </div>
        <div className="submit-dialog-actions">
          <button type="button" className="button button-secondary" disabled={savingBusy} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="button button-primary"
            disabled={savingBusy || reason.trim().length < 5}
            onClick={onConfirm}
          >
            {savingBusy ? "Recording…" : "Confirm Re-Evaluation"}
          </button>
        </div>
      </section>
    </div>
  );
}

import React from "react";
import { ChevronLeft, ChevronRight, History, Trash2 } from "lucide-react";
import FormattedPrompt from "../../exams/components/FormattedPrompt";

/**
 * Right-hand grading inspector for awarding marks, writing question feedback,
 * setting structured evaluation feedback, and inspecting revision history.
 */
export default function EvaluationRightPanel({
  selectedQ,
  selectedQIndex,
  questionCount,
  linkedPages,
  currentPage,
  maxMarks,
  structuredFeedback,
  revisionHistory,
  isLocked,
  onPrevQuestion,
  onNextQuestion,
  onRemoveRow,
  onJumpPage,
  onUpdateRow,
  onChangeMaxMarks,
  onChangeFeedback,
}) {
  return (
    <aside className="eval-right-panel panel">
      {selectedQ && (
        <div className="eval-active-q-box">
          <div className="eval-q-head">
            <div>
              <span className="eyebrow">{selectedQ.section || "QUESTION"}</span>
              <h3 style={{ margin: "2px 0 0" }}>{selectedQ.questionLabel}</h3>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button
                type="button"
                className="icon-button"
                disabled={selectedQIndex <= 0}
                onClick={onPrevQuestion}
                title="Previous question"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                className="icon-button"
                disabled={selectedQIndex >= questionCount - 1}
                onClick={onNextQuestion}
                title="Next question"
              >
                <ChevronRight size={16} />
              </button>
              {!isLocked && questionCount > 1 && (
                <button
                  type="button"
                  className="icon-button"
                  title="Remove question row"
                  onClick={onRemoveRow}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>

          {selectedQ.prompt && <FormattedPrompt text={selectedQ.prompt} className="eval-q-prompt-full" />}

          {linkedPages.length > 0 && (
            <div className="eval-linked-pages" style={{ marginBottom: 10 }}>
              <small style={{ color: "#64748b", marginRight: 4 }}>Answer pages:</small>
              {linkedPages.map((pNum) => (
                <button
                  key={pNum}
                  type="button"
                  className={`mini-page-jump ${currentPage === pNum ? "active" : ""}`}
                  onClick={() => onJumpPage(pNum)}
                >
                  Page {pNum}
                </button>
              ))}
            </div>
          )}

          <div className="quick-marks-row">
            <button
              type="button"
              disabled={isLocked}
              onClick={() => onUpdateRow({ awardedMarks: 0, status: "evaluated", markedForRecheck: false })}
            >
              Zero (0)
            </button>
            <button
              type="button"
              disabled={isLocked}
              onClick={() =>
                onUpdateRow({
                  awardedMarks: Math.round((selectedQ.maxMarks / 2) * 10) / 10,
                  status: "evaluated",
                  markedForRecheck: false,
                })
              }
            >
              Half ({Math.round((selectedQ.maxMarks / 2) * 10) / 10})
            </button>
            <button
              type="button"
              disabled={isLocked}
              onClick={() =>
                onUpdateRow({
                  awardedMarks: selectedQ.maxMarks,
                  status: "evaluated",
                  markedForRecheck: false,
                })
              }
            >
              Full ({selectedQ.maxMarks})
            </button>
          </div>

          <div className="eval-marks-inputs">
            <label>
              <span>Marks Awarded</span>
              <input
                type="number"
                step="0.5"
                min="0"
                max={selectedQ.maxMarks}
                disabled={isLocked}
                value={selectedQ.awardedMarks}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onUpdateRow({
                    awardedMarks: e.target.value,
                    status: Number.isFinite(val) && val >= 0 ? "evaluated" : selectedQ.status,
                  });
                }}
              />
            </label>
            <label>
              <span>Max Marks</span>
              <input
                type="number"
                step="0.5"
                min="0"
                disabled={isLocked}
                value={selectedQ.maxMarks}
                onChange={(e) => onUpdateRow({ maxMarks: e.target.value })}
              />
            </label>
          </div>

          {(Number(selectedQ.awardedMarks) > Number(selectedQ.maxMarks) ||
            Number(selectedQ.awardedMarks) < 0) && (
            <div className="error" style={{ marginTop: 6 }}>
              Marks must be between 0 and {selectedQ.maxMarks}.
            </div>
          )}

          <div className="eval-status-toggles">
            <button
              type="button"
              disabled={isLocked}
              className={selectedQ.status === "unanswered" ? "active" : ""}
              onClick={() => onUpdateRow({ awardedMarks: 0, status: "unanswered", markedForRecheck: false })}
            >
              Mark Unanswered
            </button>
            <button
              type="button"
              disabled={isLocked}
              className={selectedQ.markedForRecheck || selectedQ.status === "recheck" ? "active warn" : ""}
              onClick={() =>
                onUpdateRow({
                  markedForRecheck: !selectedQ.markedForRecheck,
                  status: !selectedQ.markedForRecheck ? "recheck" : "evaluated",
                })
              }
            >
              {selectedQ.markedForRecheck ? "Recheck Flagged" : "Flag for Recheck"}
            </button>
          </div>

          <div className="form-field" style={{ marginTop: 10, marginBottom: 0 }}>
            <label htmlFor="q-feedback">Question Feedback ({selectedQ.questionLabel})</label>
            <textarea
              id="q-feedback"
              rows={2}
              disabled={isLocked}
              placeholder={`Feedback for ${selectedQ.questionLabel}…`}
              value={selectedQ.note}
              onChange={(e) => onUpdateRow({ note: e.target.value })}
            />
          </div>
        </div>
      )}

      <div className="eval-feedback-section">
        <div className="eval-max-row" style={{ marginTop: 12 }}>
          <label htmlFor="eval-max-marks">Exam Maximum Marks</label>
          <input
            id="eval-max-marks"
            type="number"
            min="1"
            max="1000"
            disabled={isLocked}
            value={maxMarks}
            onChange={(e) => onChangeMaxMarks(Number(e.target.value) || 1)}
          />
        </div>

        <h4>Structured Examination Feedback</h4>
        <div className="form-field">
          <label>Strengths</label>
          <textarea
            rows={2}
            disabled={isLocked}
            placeholder="Key concepts explained well…"
            value={structuredFeedback.strengths}
            onChange={(e) => onChangeFeedback("strengths", e.target.value)}
          />
        </div>
        <div className="form-field">
          <label>Areas for Improvement</label>
          <textarea
            rows={2}
            disabled={isLocked}
            placeholder="Missing steps, diagrams, or derivations…"
            value={structuredFeedback.improvements}
            onChange={(e) => onChangeFeedback("improvements", e.target.value)}
          />
        </div>
        <div className="form-field">
          <label>Suggestions</label>
          <textarea
            rows={2}
            disabled={isLocked}
            placeholder="Recommended practice or study focus…"
            value={structuredFeedback.suggestions}
            onChange={(e) => onChangeFeedback("suggestions", e.target.value)}
          />
        </div>
        <div className="form-field">
          <label>Overall Remarks</label>
          <textarea
            rows={2}
            disabled={isLocked}
            placeholder="Overall assessment summary…"
            value={structuredFeedback.overallRemarks}
            onChange={(e) => onChangeFeedback("overallRemarks", e.target.value)}
          />
        </div>
      </div>

      {revisionHistory?.length > 0 && (
        <details className="eval-history-details">
          <summary>
            <History size={14} /> Revision History ({revisionHistory.length})
          </summary>
          <div className="eval-history-list">
            {[...revisionHistory].reverse().map((rev) => (
              <div key={rev.revision} className="eval-history-item">
                <div>
                  <strong>
                    Rev #{rev.revision} · {rev.action}
                  </strong>
                  <span>
                    {rev.totalAwarded}/{rev.maxMarks}
                  </span>
                </div>
                <small>{rev.reason}</small>
                {rev.changedQuestions?.length > 0 && (
                  <small>Changes: {rev.changedQuestions.join(", ")}</small>
                )}
                <small>{rev.savedAt ? new Date(rev.savedAt).toLocaleString() : ""}</small>
              </div>
            ))}
          </div>
        </details>
      )}
    </aside>
  );
}

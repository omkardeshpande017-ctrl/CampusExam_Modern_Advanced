import React from "react";
import { ChevronLeft, ChevronRight, Flag, HelpCircle, Plus } from "lucide-react";
import FormattedPrompt from "./FormattedPrompt";
import { STATUS_DISPLAY } from "../utils/examHelpers";

/**
 * Collapsible sidebar palette showing question status pills, quick jump to next
 * unanswered item, review flagging, and booklet page-to-question linking.
 */
export default function QuestionNavigationPanel({
  questions,
  questionStates,
  currentQIndex,
  currentQuestion,
  currentQState,
  currentPage,
  pageCount,
  stats,
  onSelectQuestion,
  onJumpNextUnanswered,
  onToggleReview,
  onTagCurrentPage,
  onAddPage,
}) {
  return (
    <aside className="question-nav-panel" aria-label="Question navigation">
      <div className="qnav-header">
        <div>
          <strong>Questions ({stats.completionPct}%)</strong>
          <small>
            {stats.answeredCount} ans · {stats.partialCount} partial · {stats.reviewCount} review ·{" "}
            {stats.unansweredCount} left
          </small>
        </div>
      </div>

      <div className="qnav-grid">
        {questions.map((q, idx) => {
          const qs = questionStates.find((s) => s.questionKey === q.questionKey);
          const status = qs?.status || "not_visited";
          return (
            <button
              key={q.questionKey}
              type="button"
              className={`qnav-chip status-${status} ${idx === currentQIndex ? "current" : ""}`}
              onClick={() => onSelectQuestion(idx)}
              title={`${q.label}: ${STATUS_DISPLAY[status] || status}`}
            >
              <b>{q.label}</b>
              <small>{qs?.linkedPages?.length ? qs.linkedPages.map((p) => `P${p}`).join(",") : "—"}</small>
            </button>
          );
        })}
      </div>

      <button type="button" className="qnav-unanswered-jump" onClick={onJumpNextUnanswered}>
        <HelpCircle size={14} /> Next Unanswered Question
      </button>

      {currentQuestion && (
        <div className="qnav-current-card">
          <div className="qnav-current-top">
            <span>
              Current: <strong>{currentQuestion.label}</strong>
            </span>
            {currentQuestion.marks > 0 && <small>{currentQuestion.marks} marks</small>}
          </div>
          <FormattedPrompt text={currentQuestion.prompt} className="qnav-current-prompt" />

          <div className="qnav-current-actions">
            <button
              type="button"
              className={`qnav-flag-btn ${currentQState?.markedForReview ? "active" : ""}`}
              onClick={() => onToggleReview(currentQuestion.questionKey)}
            >
              <Flag size={14} /> {currentQState?.markedForReview ? "Remove Review Mark" : "Mark for Review"}
            </button>
            <button
              type="button"
              className="qnav-link-btn"
              onClick={() =>
                onTagCurrentPage(currentPage, currentQuestion.questionId || null, currentQuestion.label)
              }
            >
              Tag Page {currentPage} as {currentQuestion.label}
            </button>
            <button type="button" className="qnav-link-btn" onClick={onAddPage} disabled={pageCount >= 40}>
              <Plus size={14} /> New Page for {currentQuestion.label}
            </button>
          </div>

          <div className="qnav-prev-next">
            <button
              type="button"
              disabled={currentQIndex <= 0}
              onClick={() => onSelectQuestion(currentQIndex - 1)}
            >
              <ChevronLeft size={15} /> Previous Q
            </button>
            <button
              type="button"
              disabled={currentQIndex >= questions.length - 1}
              onClick={() => onSelectQuestion(currentQIndex + 1)}
            >
              Next Q <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}

      <div className="qnav-legend">
        <span>
          <i className="dot answered" /> Answered
        </span>
        <span>
          <i className="dot partial" /> Partial
        </span>
        <span>
          <i className="dot review" /> Review
        </span>
        <span>
          <i className="dot visited" /> Visited
        </span>
        <span>
          <i className="dot not_visited" /> New
        </span>
      </div>
    </aside>
  );
}

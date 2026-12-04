import React from "react";
import { ExternalLink, PenLine } from "lucide-react";
import FormattedPrompt from "./FormattedPrompt";
import { STATUS_DISPLAY } from "../utils/examHelpers";

/**
 * Renders the formatted institutional question paper with interactive question selection.
 */
export default function QuestionPaperPanel({
  exam,
  parsedPaper,
  questionStates,
  currentQIndex,
  activeTab,
  compact = false,
  onSelectQuestion,
  onSwitchToBooklet,
}) {
  return (
    <article className={`official-paper-sheet ${compact ? "compact-split" : ""}`}>
      <div className="paper-sheet-header">
        <div className="paper-univ">CAMPUS UNIVERSITY · OFFICIAL QUESTION PAPER</div>
        <h2>{exam?.title}</h2>
        <div className="paper-meta-row">
          <span>
            <strong>Subject:</strong> {exam?.subject}
            {exam?.subjectCode ? ` (${exam.subjectCode})` : ""}
          </span>
          <span>
            <strong>Max Marks:</strong> {parsedPaper.totalMarks || "—"}
          </span>
          <span>
            <strong>Duration:</strong> {exam?.durationMinutes || 60} min
          </span>
          <span>
            <strong>Date:</strong> {exam?.scheduledAt ? new Date(exam.scheduledAt).toLocaleDateString() : "—"}
          </span>
        </div>
      </div>

      {(exam?.paperInstructions || exam?.instructions) && (
        <div className="paper-instructions-box">
          <h4>General Instructions</h4>
          <p>{exam?.paperInstructions || exam?.instructions}</p>
        </div>
      )}

      {exam?.questionPaperUrl && (
        <div className="paper-attachment-bar">
          <span>Official Question Paper Document:</span>
          <a href={exam.questionPaperUrl} target="_blank" rel="noreferrer">
            Open Attached PDF <ExternalLink size={14} />
          </a>
        </div>
      )}

      {exam?.questionPaperText && parsedPaper.source === "question_bank" && (
        <pre className="paper-raw-text">{exam.questionPaperText}</pre>
      )}

      <div className="paper-sections-list">
        {parsedPaper.sections.map((sec, sIdx) => (
          <section key={sIdx} className="paper-section-block">
            <div className="paper-section-head">
              <h3>{sec.title}</h3>
              {sec.optionalRule && <span className="section-rule-tag">{sec.optionalRule}</span>}
            </div>
            {sec.instructions && <p className="paper-section-instr">{sec.instructions}</p>}
            {sec.items.map((q) => {
              const qIdx = parsedPaper.questions.findIndex((x) => x.questionKey === q.questionKey);
              const qs = questionStates.find((s) => s.questionKey === q.questionKey);
              return (
                <article
                  key={q.questionKey}
                  className={`paper-question-card ${qIdx === currentQIndex ? "active-q" : ""}`}
                >
                  <div className="pq-head">
                    <div className="pq-title">
                      <span className="pq-num">{q.label}</span>
                      <span className={`pq-opt-badge ${q.optional ? "opt" : "comp"}`}>
                        {q.optional ? "Optional" : "Compulsory"}
                      </span>
                      {qs && (
                        <span className={`pq-state state-${qs.status}`}>
                          {STATUS_DISPLAY[qs.status] || qs.status}
                          {qs.linkedPages?.length > 0
                            ? ` (${qs.linkedPages.map((p) => `P${p}`).join(", ")})`
                            : ""}
                        </span>
                      )}
                    </div>
                    <span className="pq-marks">{q.marks ? `${q.marks} Marks` : ""}</span>
                  </div>

                  {q.instructions && <div className="pq-sub-instr">{q.instructions}</div>}
                  <FormattedPrompt text={q.prompt} />

                  {q.options?.length > 0 && (
                    <ol type="A" className="pq-options">
                      {q.options.map((opt, oIdx) => (
                        <li key={oIdx}>
                          {typeof opt === "string" ? opt : `${opt.label ? `${opt.label}. ` : ""}${opt.text}`}
                        </li>
                      ))}
                    </ol>
                  )}

                  <div className="pq-actions">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        if (qIdx >= 0) onSelectQuestion(qIdx);
                        if (activeTab === "paper") onSwitchToBooklet();
                      }}
                    >
                      <PenLine size={15} />{" "}
                      {activeTab === "split" ? "Select & Tag in Booklet" : "Answer in Booklet"}
                    </button>
                  </div>
                </article>
              );
            })}
          </section>
        ))}
      </div>
    </article>
  );
}

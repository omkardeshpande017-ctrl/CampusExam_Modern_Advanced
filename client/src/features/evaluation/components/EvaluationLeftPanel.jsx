import React from "react";
import { Plus } from "lucide-react";

/**
 * Left summary and question navigation sidebar in the teacher evaluation workspace.
 */
export default function EvaluationLeftPanel({
  attempt,
  totalAwarded,
  maxMarks,
  gradePreview,
  evaluatedCount,
  questionMarks,
  selectedQIndex,
  linkedPagesByQuestion,
  sectionSummary,
  isLocked,
  onSelectQuestion,
  onAddCustomRow,
}) {
  const progressPct = questionMarks.length ? Math.round((evaluatedCount / questionMarks.length) * 100) : 0;

  return (
    <aside className="eval-left-panel panel">
      <div className="eval-student-box">
        <span className="eyebrow">CANDIDATE</span>
        <h3>{attempt?.student?.name || "Student"}</h3>
        <small>{attempt?.student?.email}</small>
        <small>
          ID: <code>{attempt?.student?._id ? String(attempt.student._id).slice(-8).toUpperCase() : "—"}</code>{" "}
          · {attempt?.student?.department || "—"}
        </small>
        <small>
          Submitted: {attempt?.submittedAt ? new Date(attempt.submittedAt).toLocaleString() : "—"}
        </small>
      </div>

      <div className="eval-score-summary">
        <div>
          <small>SCORE</small>
          <strong>
            {totalAwarded}/{maxMarks}
          </strong>
        </div>
        <div>
          <small>PERCENT</small>
          <strong>{gradePreview.pct}%</strong>
        </div>
        <div>
          <small>GRADE</small>
          <strong>
            {gradePreview.grade} ({gradePreview.resultStatus})
          </strong>
        </div>
      </div>

      <div className="eval-progress-block">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 11,
            fontWeight: 700,
            color: "#475569",
          }}
        >
          <span>Evaluation Progress</span>
          <span>
            {evaluatedCount}/{questionMarks.length} Qs
          </span>
        </div>
        <div className="pm-bar-track" style={{ marginTop: 5 }}>
          <span style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      <div className="eval-list-head" style={{ marginTop: 12 }}>
        <h4>Questions</h4>
        {!isLocked && (
          <button type="button" className="text-action" onClick={onAddCustomRow}>
            <Plus size={14} /> Add Q
          </button>
        )}
      </div>

      <div className="eval-left-qlist">
        {questionMarks.map((row, idx) => {
          const linked = linkedPagesByQuestion.get(row.questionLabel) || [];
          const invalid = Number(row.awardedMarks) > Number(row.maxMarks) || Number(row.awardedMarks) < 0;
          return (
            <button
              key={row.questionKey + idx}
              type="button"
              className={`eval-left-qitem ${idx === selectedQIndex ? "active" : ""} ${invalid ? "invalid" : ""} status-${row.status}`}
              onClick={() => onSelectQuestion(idx, linked)}
            >
              <div className="elq-top">
                <strong>{row.questionLabel}</strong>
                <span>
                  {row.awardedMarks} / {row.maxMarks}
                </span>
              </div>
              <div className="elq-sub">
                <span className={`elq-status st-${row.status}`}>{row.status}</span>
                {linked.length > 0 && <small>{linked.map((p) => `P${p}`).join(",")}</small>}
              </div>
            </button>
          );
        })}
      </div>

      {sectionSummary.length > 0 && (
        <div className="eval-section-summary">
          <small className="eyebrow">SECTION SUMMARY</small>
          {sectionSummary.map((sec) => (
            <div key={sec.section} className="eval-sec-row">
              <span>{sec.section}</span>
              <strong>
                {sec.awarded} / {sec.max}
              </strong>
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}

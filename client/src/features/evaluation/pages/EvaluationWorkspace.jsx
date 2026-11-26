import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  History,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Trash2,
} from "lucide-react";
import { evaluationsApi } from "../../../api/evaluations.api";
import { resultsApi } from "../../../api/results.api";
import AnswerSheetViewer from "../../handwriting/pages/AnswerSheetViewer";
import { buildExamQuestionModel } from "../../exams/utils/paperParser";
import FormattedPrompt from "../../exams/components/FormattedPrompt";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";

function previewGrade(awarded, maxMarks) {
  if (!maxMarks || maxMarks <= 0) return { pct: 0, grade: "—", resultStatus: "Pending" };
  const pct = Math.round((awarded / maxMarks) * 10000) / 100;
  const grade =
    pct >= 90
      ? "O"
      : pct >= 80
        ? "A+"
        : pct >= 70
          ? "A"
          : pct >= 60
            ? "B+"
            : pct >= 50
              ? "B"
              : pct >= 40
                ? "C"
                : "F";
  return { pct, grade, resultStatus: pct >= 40 ? "Pass" : "Fail" };
}

export default function EvaluationWorkspace({ attemptId = "", onBack, onEvaluated }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(Boolean(attemptId));
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Evaluation state
  const [questionMarks, setQuestionMarks] = useState([]);
  const [annotations, setAnnotations] = useState([]);
  const [structuredFeedback, setStructuredFeedback] = useState({
    strengths: "",
    improvements: "",
    suggestions: "",
    overallRemarks: "",
  });
  const [generalNotes, setGeneralNotes] = useState("");
  const [maxMarks, setMaxMarks] = useState(100);
  const [selectedQIndex, setSelectedQIndex] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);

  // Autosave state
  const [saveState, setSaveState] = useState("saved"); // saved | dirty | saving | error
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [savingBusy, setSavingBusy] = useState(false);
  const autosaveTimerRef = useRef(null);
  const hydratedRef = useRef(false);

  // Finalize & Re-evaluation & Publish modals
  const [finalizeModalOpen, setFinalizeModalOpen] = useState(false);
  const [reEvalModalOpen, setReEvalModalOpen] = useState(false);
  const [reEvalReason, setReEvalReason] = useState("");
  const [reEvalActive, setReEvalActive] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const load = useCallback(async () => {
    if (!attemptId) return;
    setLoading(true);
    setError("");
    hydratedRef.current = false;
    try {
      const res = await evaluationsApi.getAttempt(attemptId);
      setData(res);
      const parsed = buildExamQuestionModel(res.exam, res.questions || []);
      const existingMarks = res.evaluation?.questionMarks || [];
      const examMax = Number(res.exam?.maxMarks || res.evaluation?.maxMarks || parsed.totalMarks || 100);
      setMaxMarks(examMax);
      setAnnotations(Array.isArray(res.evaluation?.annotations) ? res.evaluation.annotations : []);
      setStructuredFeedback({
        strengths: res.evaluation?.structuredFeedback?.strengths || "",
        improvements: res.evaluation?.structuredFeedback?.improvements || "",
        suggestions: res.evaluation?.structuredFeedback?.suggestions || "",
        overallRemarks: res.evaluation?.structuredFeedback?.overallRemarks || "",
      });
      setGeneralNotes(res.evaluation?.generalNotes || "");
      setLastSavedAt(res.evaluation?.updatedAt ? new Date(res.evaluation.updatedAt) : null);

      const promptMap = new Map(parsed.questions.map((q) => [q.questionKey, q]));
      if (existingMarks.length > 0) {
        setQuestionMarks(
          existingMarks.map((m) => ({
            questionId: m.questionId || null,
            questionKey: m.questionKey,
            questionLabel: m.questionLabel,
            section: m.section || promptMap.get(m.questionKey)?.section || "General",
            prompt: promptMap.get(m.questionKey)?.prompt || "",
            maxMarks: Number(m.maxMarks || 0),
            awardedMarks: Number(m.awardedMarks || 0),
            status: m.status || "pending",
            markedForRecheck: Boolean(m.markedForRecheck),
            note: m.note || "",
          }))
        );
      } else {
        const defaultPerQ = parsed.questions.length === 1 && !parsed.questions[0].marks ? examMax : 0;
        setQuestionMarks(
          parsed.questions.map((q) => ({
            questionId: q.questionId || null,
            questionKey: q.questionKey,
            questionLabel: q.label,
            section: q.section || "General",
            prompt: q.prompt,
            maxMarks: Number(
              q.marks || defaultPerQ || Math.round((examMax / parsed.questions.length) * 10) / 10
            ),
            awardedMarks: 0,
            status: "pending",
            markedForRecheck: false,
            note: "",
          }))
        );
      }
      setSaveState("saved");
      setTimeout(() => {
        hydratedRef.current = true;
      }, 50);
    } catch (err) {
      setError(err.message || "Could not load evaluation workspace.");
    } finally {
      setLoading(false);
    }
  }, [attemptId]);

  useEffect(() => {
    load();
    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
  }, [load]);

  const totalAwarded = useMemo(
    () =>
      Math.round(questionMarks.reduce((sum, item) => sum + Number(item.awardedMarks || 0), 0) * 100) / 100,
    [questionMarks]
  );

  const sectionSummary = useMemo(() => {
    const map = new Map();
    for (const q of questionMarks) {
      const sec = q.section || "General";
      const cur = map.get(sec) || { section: sec, awarded: 0, max: 0 };
      cur.awarded = Math.round((cur.awarded + Number(q.awardedMarks || 0)) * 100) / 100;
      cur.max = Math.round((cur.max + Number(q.maxMarks || 0)) * 100) / 100;
      map.set(sec, cur);
    }
    return [...map.values()];
  }, [questionMarks]);

  const linkedPagesByQuestion = useMemo(() => {
    const map = new Map();
    for (const qs of data?.sheet?.questionStates || []) {
      map.set(qs.questionLabel, qs.linkedPages || []);
    }
    for (const pg of data?.sheet?.pages || []) {
      if (pg.questionLabel) {
        const arr = map.get(pg.questionLabel) || [];
        if (!arr.includes(pg.pageNumber)) arr.push(pg.pageNumber);
        map.set(
          pg.questionLabel,
          arr.sort((a, b) => a - b)
        );
      }
    }
    return map;
  }, [data?.sheet]);

  const isLocked = Boolean(data?.evaluation?.locked && !reEvalActive);

  const buildPayload = useCallback(
    (extra = {}) => ({
      questionMarks: questionMarks.map(
        ({
          questionId,
          questionKey,
          questionLabel,
          section,
          maxMarks: m,
          awardedMarks: a,
          status,
          markedForRecheck,
          note,
        }) => ({
          questionId,
          questionKey,
          questionLabel,
          section: section || "General",
          maxMarks: Number(m || 0),
          awardedMarks: Number(a || 0),
          status: status || "pending",
          markedForRecheck: Boolean(markedForRecheck),
          note: note || "",
        })
      ),
      annotations,
      structuredFeedback,
      generalNotes,
      maxMarks: Number(maxMarks),
      ...extra,
    }),
    [questionMarks, annotations, structuredFeedback, generalNotes, maxMarks]
  );

  const persistDraft = useCallback(async () => {
    if (!attemptId || !hydratedRef.current || isLocked) return;
    setSaveState("saving");
    setError("");
    try {
      const res = await evaluationsApi.saveProgress(attemptId, buildPayload());
      setLastSavedAt(res.savedAt ? new Date(res.savedAt) : new Date());
      setSaveState("saved");
      setData((prev) => (prev ? { ...prev, evaluation: res.evaluation } : prev));
    } catch (err) {
      setSaveState("error");
      setError(err.message || "Autosave failed. Click Retry to save.");
    }
  }, [attemptId, buildPayload, isLocked]);

  // Debounced autosave whenever marks, annotations or feedback change
  useEffect(() => {
    if (!hydratedRef.current || isLocked) return;
    setSaveState("dirty");
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      persistDraft();
    }, 1500);
    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
  }, [questionMarks, annotations, structuredFeedback, generalNotes, maxMarks]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!attemptId) {
    return (
      <EmptyState
        title="No script selected"
        description="Choose a submitted answer script from the Evaluation Queue to open the digital correction workspace."
      />
    );
  }

  if (loading) return <LoadingState label="Loading evaluation workspace…" />;
  if (error && !data)
    return (
      <div className="error" role="alert">
        {error}
      </div>
    );
  if (!data) return null;

  const updateRow = (idx, patch) => {
    if (isLocked) return;
    setQuestionMarks((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const addCustomRow = () => {
    if (isLocked) return;
    const nextIdx = questionMarks.length + 1;
    setQuestionMarks((prev) => [
      ...prev,
      {
        questionId: null,
        questionKey: `Q${nextIdx}`,
        questionLabel: `Q${nextIdx}`,
        section: "General",
        prompt: "",
        maxMarks: 10,
        awardedMarks: 0,
        status: "pending",
        markedForRecheck: false,
        note: "",
      },
    ]);
    setSelectedQIndex(questionMarks.length);
  };

  const removeRow = (idx) => {
    if (isLocked || questionMarks.length <= 1) return;
    setQuestionMarks((prev) => prev.filter((_, i) => i !== idx));
    setSelectedQIndex((prev) => Math.max(0, Math.min(prev, questionMarks.length - 2)));
  };

  const handleFinalizeOrReEval = async (mode) => {
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    setSavingBusy(true);
    setError("");
    setMessage("");
    try {
      const payload = buildPayload(mode === "re_evaluate" ? { reason: reEvalReason } : {});
      const res =
        mode === "re_evaluate"
          ? await evaluationsApi.reEvaluate(attemptId, payload)
          : await evaluationsApi.submit(attemptId, payload);

      setFinalizeModalOpen(false);
      setReEvalModalOpen(false);
      setReEvalActive(false);
      setReEvalReason("");
      setSaveState("saved");
      setLastSavedAt(res.savedAt ? new Date(res.savedAt) : new Date());
      setData((prev) =>
        prev
          ? {
              ...prev,
              evaluation: res.evaluation,
              result: res.result || prev.result,
              attempt: { ...prev.attempt, status: res.attemptStatus },
            }
          : prev
      );
      setMessage(
        mode === "re_evaluate"
          ? `Re-evaluation recorded (Rev #${res.evaluation?.revision}).`
          : "Evaluation finalized, locked, and draft result recorded."
      );
      if (onEvaluated) onEvaluated(res);
    } catch (err) {
      setError(err.message || "Could not finalize evaluation.");
    } finally {
      setSavingBusy(false);
    }
  };

  const handlePublishResult = async () => {
    if (!data.result?._id) return;
    setPublishing(true);
    setError("");
    setMessage("");
    try {
      const updated = await resultsApi.publish(data.result._id, { showQuestionWiseMarks: true });
      setData((prev) => (prev ? { ...prev, result: updated } : prev));
      setMessage("Result published! The student can now view their marks and feedback.");
    } catch (err) {
      setError(err.message || "Could not publish result.");
    } finally {
      setPublishing(false);
    }
  };

  const selectedQ = questionMarks[selectedQIndex] || questionMarks[0];
  const gradePreview = previewGrade(totalAwarded, maxMarks);
  const evaluatedCount = questionMarks.filter((q) => q.status !== "pending").length;
  const unevaluatedCount = questionMarks.length - evaluatedCount;
  const missingFeedbackCount = questionMarks.filter((q) => !q.note?.trim()).length;
  const isFinalized = data.evaluation?.status === "Completed" || data.attempt?.status === "Evaluated";
  const isPublished = data.result && ["Published", "Revised"].includes(data.result.status);

  return (
    <section className="eval-workspace-shell">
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
              {data.exam?.title} — {data.attempt?.student?.name}
            </h2>
          </div>
        </div>

        <div className="eval-top-actions">
          <div
            className={`save-pill sync-${saveState === "error" ? "failed" : saveState === "dirty" ? "pending" : saveState}`}
          >
            {saveState === "saving" && <RefreshCw size={13} className="spin" />}
            {saveState === "saved" && <CheckCircle2 size={13} />}
            {saveState === "dirty" && <Clock3 size={13} />}
            {saveState === "error" && <AlertTriangle size={13} />}
            <span>
              {saveState === "saving"
                ? "Saving…"
                : saveState === "saved"
                  ? lastSavedAt
                    ? `Saved ${lastSavedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`
                    : "Saved"
                  : saveState === "dirty"
                    ? "Unsaved changes"
                    : "Save failed"}
            </span>
            {saveState === "error" && (
              <button type="button" className="retry-save-btn" onClick={persistDraft}>
                · Retry
              </button>
            )}
          </div>

          <span
            className={`status ${isPublished ? "green-status" : isFinalized ? "blue-status" : "gray-status"}`}
          >
            {isPublished
              ? `Result ${data.result.status}`
              : isFinalized
                ? `Locked (Rev #${data.evaluation?.revision || 1})`
                : data.evaluation?.status || "Pending"}
          </span>

          {!isLocked ? (
            <>
              <button type="button" className="secondary" disabled={savingBusy} onClick={persistDraft}>
                <Save size={15} /> Save Draft
              </button>
              <button
                type="button"
                className="primary"
                disabled={savingBusy}
                onClick={() => (reEvalActive ? setReEvalModalOpen(true) : setFinalizeModalOpen(true))}
              >
                <ClipboardCheck size={15} /> {reEvalActive ? "Submit Re-Evaluation" : "Finalize Evaluation"}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="secondary" onClick={() => setReEvalActive(true)}>
                <RotateCcw size={15} /> Re-Evaluate
              </button>
              {data.result?._id && !isPublished && (
                <button type="button" className="primary" disabled={publishing} onClick={handlePublishResult}>
                  <Send size={15} /> {publishing ? "Publishing…" : "Publish Result"}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {reEvalActive && (
        <div className="exam-alert-bar">
          <Lock size={15} />
          <span>
            Controlled Re-Evaluation Mode active. Update marks/annotations and click "Submit Re-Evaluation" to
            record a revision with reason.
          </span>
          <button
            type="button"
            onClick={() => {
              setReEvalActive(false);
              load();
            }}
          >
            Cancel Re-Eval
          </button>
        </div>
      )}

      {message && (
        <div className="success-message" role="status">
          <CheckCircle2 size={16} /> <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}

      {/* 3-Panel Responsive Teacher Evaluation Layout */}
      <div className="eval-three-panel">
        {/* LEFT PANEL: Student details, Question Navigation, Progress, Marks Summary */}
        <aside className="eval-left-panel panel">
          <div className="eval-student-box">
            <span className="eyebrow">CANDIDATE</span>
            <h3>{data.attempt?.student?.name || "Student"}</h3>
            <small>{data.attempt?.student?.email}</small>
            <small>
              ID:{" "}
              <code>
                {data.attempt?.student?._id ? String(data.attempt.student._id).slice(-8).toUpperCase() : "—"}
              </code>{" "}
              · {data.attempt?.student?.department || "—"}
            </small>
            <small>
              Submitted:{" "}
              {data.attempt?.submittedAt ? new Date(data.attempt.submittedAt).toLocaleString() : "—"}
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
              <span
                style={{
                  width: `${questionMarks.length ? Math.round((evaluatedCount / questionMarks.length) * 100) : 0}%`,
                }}
              />
            </div>
          </div>

          <div className="eval-list-head" style={{ marginTop: 12 }}>
            <h4>Questions</h4>
            {!isLocked && (
              <button type="button" className="text-action" onClick={addCustomRow}>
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
                  onClick={() => {
                    setSelectedQIndex(idx);
                    if (linked[0]) setCurrentPage(linked[0]);
                  }}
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

        {/* CENTER PANEL: Read-Only Student Handwriting + Teacher Annotation Layer */}
        <div className="eval-center-panel panel">
          <AnswerSheetViewer
            attempt={data.attempt}
            exam={data.exam}
            sheet={data.sheet}
            questions={data.questions}
            currentPage={currentPage}
            onPageChange={setCurrentPage}
            annotations={annotations}
            enableAnnotations
            readOnlyAnnotations={isLocked}
            onAnnotationsChange={(next) => !isLocked && setAnnotations(next)}
          />
        </div>

        {/* RIGHT PANEL: Selected Question Marking, Feedback & Revision History */}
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
                    onClick={() => setSelectedQIndex((i) => Math.max(0, i - 1))}
                    title="Previous question"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    disabled={selectedQIndex >= questionMarks.length - 1}
                    onClick={() => setSelectedQIndex((i) => Math.min(questionMarks.length - 1, i + 1))}
                    title="Next question"
                  >
                    <ChevronRight size={16} />
                  </button>
                  {!isLocked && questionMarks.length > 1 && (
                    <button
                      type="button"
                      className="icon-button"
                      title="Remove question row"
                      onClick={() => removeRow(selectedQIndex)}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>

              {selectedQ.prompt && <FormattedPrompt text={selectedQ.prompt} className="eval-q-prompt-full" />}

              {(linkedPagesByQuestion.get(selectedQ.questionLabel) || []).length > 0 && (
                <div className="eval-linked-pages" style={{ marginBottom: 10 }}>
                  <small style={{ color: "#64748b", marginRight: 4 }}>Answer pages:</small>
                  {(linkedPagesByQuestion.get(selectedQ.questionLabel) || []).map((pNum) => (
                    <button
                      key={pNum}
                      type="button"
                      className={`mini-page-jump ${currentPage === pNum ? "active" : ""}`}
                      onClick={() => setCurrentPage(pNum)}
                    >
                      Page {pNum}
                    </button>
                  ))}
                </div>
              )}

              {/* Quick Mark Buttons */}
              <div className="quick-marks-row">
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() =>
                    updateRow(selectedQIndex, {
                      awardedMarks: 0,
                      status: "evaluated",
                      markedForRecheck: false,
                    })
                  }
                >
                  Zero (0)
                </button>
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() =>
                    updateRow(selectedQIndex, {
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
                    updateRow(selectedQIndex, {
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
                      updateRow(selectedQIndex, {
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
                    onChange={(e) => updateRow(selectedQIndex, { maxMarks: e.target.value })}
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
                  onClick={() =>
                    updateRow(selectedQIndex, {
                      awardedMarks: 0,
                      status: "unanswered",
                      markedForRecheck: false,
                    })
                  }
                >
                  Mark Unanswered
                </button>
                <button
                  type="button"
                  disabled={isLocked}
                  className={
                    selectedQ.markedForRecheck || selectedQ.status === "recheck" ? "active warn" : ""
                  }
                  onClick={() =>
                    updateRow(selectedQIndex, {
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
                  onChange={(e) => updateRow(selectedQIndex, { note: e.target.value })}
                />
              </div>
            </div>
          )}

          {/* Structured Overall Feedback */}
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
                onChange={(e) => setMaxMarks(Number(e.target.value) || 1)}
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
                onChange={(e) => setStructuredFeedback((f) => ({ ...f, strengths: e.target.value }))}
              />
            </div>
            <div className="form-field">
              <label>Areas for Improvement</label>
              <textarea
                rows={2}
                disabled={isLocked}
                placeholder="Missing steps, diagrams, or derivations…"
                value={structuredFeedback.improvements}
                onChange={(e) => setStructuredFeedback((f) => ({ ...f, improvements: e.target.value }))}
              />
            </div>
            <div className="form-field">
              <label>Suggestions</label>
              <textarea
                rows={2}
                disabled={isLocked}
                placeholder="Recommended practice or study focus…"
                value={structuredFeedback.suggestions}
                onChange={(e) => setStructuredFeedback((f) => ({ ...f, suggestions: e.target.value }))}
              />
            </div>
            <div className="form-field">
              <label>Overall Remarks</label>
              <textarea
                rows={2}
                disabled={isLocked}
                placeholder="Overall assessment summary…"
                value={structuredFeedback.overallRemarks}
                onChange={(e) => setStructuredFeedback((f) => ({ ...f, overallRemarks: e.target.value }))}
              />
            </div>
          </div>

          {/* Evaluation Revision History */}
          {data.evaluation?.revisionHistory?.length > 0 && (
            <details className="eval-history-details">
              <summary>
                <History size={14} /> Revision History ({data.evaluation.revisionHistory.length})
              </summary>
              <div className="eval-history-list">
                {[...data.evaluation.revisionHistory].reverse().map((rev) => (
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
      </div>

      {/* Finalization Summary Modal */}
      {finalizeModalOpen && (
        <div
          className="dialog-backdrop"
          role="presentation"
          onClick={() => !savingBusy && setFinalizeModalOpen(false)}
        >
          <section
            className="dialog submit-summary-dialog"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h2>Finalize Evaluation & Lock Marks</h2>
            <p>Review the evaluation summary before locking and generating the draft Result record.</p>
            <div className="submit-summary-grid">
              <div>
                <small>Total Questions</small>
                <strong>{questionMarks.length}</strong>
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
                onClick={async () => {
                  setFinalizeModalOpen(false);
                  await persistDraft();
                }}
              >
                Save as Draft
              </button>
              <button
                type="button"
                className="button button-secondary"
                disabled={savingBusy}
                onClick={() => setFinalizeModalOpen(false)}
              >
                Continue Evaluation
              </button>
              <button
                type="button"
                className="button button-primary"
                disabled={savingBusy}
                onClick={() => handleFinalizeOrReEval("finalize")}
              >
                {savingBusy ? "Finalizing…" : "Finalize Evaluation"}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Controlled Re-Evaluation Modal */}
      {reEvalModalOpen && (
        <div
          className="dialog-backdrop"
          role="presentation"
          onClick={() => !savingBusy && setReEvalModalOpen(false)}
        >
          <section
            className="dialog submit-summary-dialog"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h2>Record Controlled Re-Evaluation</h2>
            <p>
              A new revision entry will be appended to the audit trail without overwriting prior revision
              history.
            </p>
            <div className="form-field" style={{ marginTop: 12 }}>
              <label htmlFor="re-eval-reason">Re-evaluation Reason (required)</label>
              <textarea
                id="re-eval-reason"
                rows={3}
                placeholder="e.g. Recounted marks for Q2b and awarded step marks for diagram…"
                value={reEvalReason}
                onChange={(e) => setReEvalReason(e.target.value)}
              />
            </div>
            <div className="submit-dialog-actions">
              <button
                type="button"
                className="button button-secondary"
                disabled={savingBusy}
                onClick={() => setReEvalModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button button-primary"
                disabled={savingBusy || reEvalReason.trim().length < 5}
                onClick={() => handleFinalizeOrReEval("re_evaluate")}
              >
                {savingBusy ? "Recording…" : "Confirm Re-Evaluation"}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}

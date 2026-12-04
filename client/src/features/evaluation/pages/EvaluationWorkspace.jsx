import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Lock } from "lucide-react";
import { evaluationsApi } from "../../../api/evaluations.api";
import { resultsApi } from "../../../api/results.api";
import AnswerSheetViewer from "../../handwriting/pages/AnswerSheetViewer";
import { buildExamQuestionModel } from "../../exams/utils/paperParser";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";
import EvaluationTopBar from "../components/EvaluationTopBar";
import EvaluationLeftPanel from "../components/EvaluationLeftPanel";
import EvaluationRightPanel from "../components/EvaluationRightPanel";
import { FinalizeEvaluationModal, ReEvaluationModal } from "../components/EvaluationModals";
import {
  buildEvaluationPayload,
  computeSectionSummary,
  mapInitialQuestionMarks,
  previewGrade,
} from "../utils/evaluationHelpers";

const INITIAL_FEEDBACK = {
  strengths: "",
  improvements: "",
  suggestions: "",
  overallRemarks: "",
};

/**
 * Digital evaluation workspace coordinating the left question navigator, center
 * annotated handwriting viewer, right marks/feedback inspector, and debounced autosave.
 */
export default function EvaluationWorkspace({ attemptId = "", onBack, onEvaluated }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(Boolean(attemptId));
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [questionMarks, setQuestionMarks] = useState([]);
  const [annotations, setAnnotations] = useState([]);
  const [structuredFeedback, setStructuredFeedback] = useState(INITIAL_FEEDBACK);
  const [generalNotes, setGeneralNotes] = useState("");
  const [maxMarks, setMaxMarks] = useState(100);
  const [selectedQIndex, setSelectedQIndex] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);

  const [saveState, setSaveState] = useState("saved");
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [savingBusy, setSavingBusy] = useState(false);
  const autosaveTimerRef = useRef(null);
  const hydratedRef = useRef(false);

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
      setQuestionMarks(mapInitialQuestionMarks(parsed.questions, existingMarks, examMax));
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

  const sectionSummary = useMemo(() => computeSectionSummary(questionMarks), [questionMarks]);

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
    (extra = {}) =>
      buildEvaluationPayload({
        questionMarks,
        annotations,
        structuredFeedback,
        generalNotes,
        maxMarks,
        extra,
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
    // Debounce autosave only on editable evaluation fields, not helper identity changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questionMarks, annotations, structuredFeedback, generalNotes, maxMarks]);

  if (!attemptId) {
    return (
      <EmptyState
        title="No script selected"
        description="Choose a submitted answer script from the Evaluation Queue to open the digital correction workspace."
      />
    );
  }

  if (loading) return <LoadingState label="Loading evaluation workspace…" />;
  if (error && !data) {
    return (
      <div className="error" role="alert">
        {error}
      </div>
    );
  }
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
  const isPublished = Boolean(data.result && ["Published", "Revised"].includes(data.result.status));

  return (
    <section className="eval-workspace-shell">
      <EvaluationTopBar
        examTitle={data.exam?.title}
        studentName={data.attempt?.student?.name}
        saveState={saveState}
        lastSavedAt={lastSavedAt}
        isPublished={isPublished}
        isFinalized={isFinalized}
        isLocked={isLocked}
        reEvalActive={reEvalActive}
        savingBusy={savingBusy}
        publishing={publishing}
        evaluationStatus={data.evaluation?.status}
        evaluationRevision={data.evaluation?.revision}
        resultStatus={data.result?.status}
        hasResult={Boolean(data.result?._id)}
        onBack={onBack}
        onSaveDraft={persistDraft}
        onOpenFinalize={() => setFinalizeModalOpen(true)}
        onOpenReEvalModal={() => setReEvalModalOpen(true)}
        onActivateReEval={() => setReEvalActive(true)}
        onPublishResult={handlePublishResult}
      />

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

      <div className="eval-three-panel">
        <EvaluationLeftPanel
          attempt={data.attempt}
          totalAwarded={totalAwarded}
          maxMarks={maxMarks}
          gradePreview={gradePreview}
          evaluatedCount={evaluatedCount}
          questionMarks={questionMarks}
          selectedQIndex={selectedQIndex}
          linkedPagesByQuestion={linkedPagesByQuestion}
          sectionSummary={sectionSummary}
          isLocked={isLocked}
          onSelectQuestion={(idx, linked) => {
            setSelectedQIndex(idx);
            if (linked[0]) setCurrentPage(linked[0]);
          }}
          onAddCustomRow={addCustomRow}
        />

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

        <EvaluationRightPanel
          selectedQ={selectedQ}
          selectedQIndex={selectedQIndex}
          questionCount={questionMarks.length}
          linkedPages={selectedQ ? linkedPagesByQuestion.get(selectedQ.questionLabel) || [] : []}
          currentPage={currentPage}
          maxMarks={maxMarks}
          structuredFeedback={structuredFeedback}
          revisionHistory={data.evaluation?.revisionHistory}
          isLocked={isLocked}
          onPrevQuestion={() => setSelectedQIndex((i) => Math.max(0, i - 1))}
          onNextQuestion={() => setSelectedQIndex((i) => Math.min(questionMarks.length - 1, i + 1))}
          onRemoveRow={() => removeRow(selectedQIndex)}
          onJumpPage={setCurrentPage}
          onUpdateRow={(patch) => updateRow(selectedQIndex, patch)}
          onChangeMaxMarks={setMaxMarks}
          onChangeFeedback={(field, value) => setStructuredFeedback((f) => ({ ...f, [field]: value }))}
        />
      </div>

      <FinalizeEvaluationModal
        open={finalizeModalOpen}
        savingBusy={savingBusy}
        questionCount={questionMarks.length}
        evaluatedCount={evaluatedCount}
        unevaluatedCount={unevaluatedCount}
        missingFeedbackCount={missingFeedbackCount}
        totalAwarded={totalAwarded}
        maxMarks={maxMarks}
        gradePreview={gradePreview}
        onClose={() => setFinalizeModalOpen(false)}
        onSaveDraftAndClose={async () => {
          setFinalizeModalOpen(false);
          await persistDraft();
        }}
        onConfirmFinalize={() => handleFinalizeOrReEval("finalize")}
      />

      <ReEvaluationModal
        open={reEvalModalOpen}
        savingBusy={savingBusy}
        reason={reEvalReason}
        onChangeReason={setReEvalReason}
        onClose={() => setReEvalModalOpen(false)}
        onConfirm={() => handleFinalizeOrReEval("re_evaluate")}
      />
    </section>
  );
}

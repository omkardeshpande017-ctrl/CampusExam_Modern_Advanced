import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CloudOff,
  Columns2,
  LayoutGrid,
  PenLine,
  Wifi,
} from "lucide-react";
import { examsApi } from "../../../api/exams.api";
import { attemptsApi } from "../../../api/attempts.api";
import { tabletSheetsApi } from "../../../api/tabletSheets.api";
import HandwritingWorkspace from "../../handwriting/pages/HandwritingWorkspace";
import {
  getAllOfflineDrafts,
  getOfflineDraft,
  getPendingSyncOps,
} from "../../handwriting/utils/offlineStore";
import { useExamAutosave } from "../hooks/useExamAutosave";
import { useExamTimer } from "../hooks/useExamTimer";
import ExamInstructions from "./ExamInstructions";
import ExamLobby from "../components/ExamLobby";
import SubmissionReceipt from "../components/SubmissionReceipt";
import QuestionPaperPanel from "../components/QuestionPaperPanel";
import QuestionNavigationPanel from "../components/QuestionNavigationPanel";
import ExamHeader from "../components/ExamHeader";
import { ExamProgressBar, SubmissionConfirmDialog } from "../components/ExamModals";
import {
  buildInitialQuestionStates,
  computeExamStats,
  createUuid,
  evaluateQuestionStatus,
  getTimerTone,
  normalizeAndMergePages,
  splitClock,
} from "../utils/examHelpers";
import { buildExamQuestionModel } from "../utils/paperParser";
import LoadingState from "../../../components/common/LoadingState";

/**
 * Coordinates the end-to-end student examination flow: lobby selection, instructions,
 * offline-resilient tablet handwriting session, countdown timer, and sealed submission receipt.
 */
export default function ExamRunner({ user = null, initialExamId = "", onExit }) {
  const [exams, setExams] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [offlineDrafts, setOfflineDrafts] = useState([]);
  const [loadingLobby, setLoadingLobby] = useState(true);
  const [lobbyError, setLobbyError] = useState("");
  const [briefExam, setBriefExam] = useState(null);
  const [startingExam, setStartingExam] = useState(false);

  const [attempt, setAttempt] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [activeTab, setActiveTab] = useState("paper");
  const [pages, setPages] = useState([
    {
      pageId: createUuid(),
      pageNumber: 1,
      questionId: null,
      questionLabel: "Q1",
      strokes: [],
      hasInk: false,
      contentHash: "",
      serverRevision: 0,
      localRevision: 0,
      dirty: false,
    },
  ]);
  const [currentPage, setCurrentPage] = useState(1);
  const [questionStates, setQuestionStates] = useState([]);
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [recoveredToolSettings, setRecoveredToolSettings] = useState(null);
  const [recoveryNote, setRecoveryNote] = useState("");
  const [conflictItem, setConflictItem] = useState(null);

  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [navOpen, setNavOpen] = useState(true);
  const [progressOpen, setProgressOpen] = useState(false);
  const [distractionFree, setDistractionFree] = useState(true);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lockingForSubmit, setLockingForSubmit] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [showSubmittedViewer, setShowSubmittedViewer] = useState(false);
  const [notice, setNotice] = useState("");

  const pagesRef = useRef(pages);
  const questionStatesRef = useRef(questionStates);
  const toolSettingsRef = useRef(null);
  const activeTabRef = useRef(activeTab);
  const currentQIndexRef = useRef(currentQIndex);
  const currentPageRef = useRef(currentPage);
  const submissionKeyRef = useRef("");

  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);
  useEffect(() => {
    questionStatesRef.current = questionStates;
  }, [questionStates]);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);
  useEffect(() => {
    currentQIndexRef.current = currentQIndex;
  }, [currentQIndex]);
  useEffect(() => {
    currentPageRef.current = currentPage;
  }, [currentPage]);

  const handleServerAck = useCallback((ack) => {
    if (!ack?.pageId && !ack?.pageNumber) return;
    setPages((prev) =>
      prev.map((p) => {
        const match = (ack.pageId && p.pageId === ack.pageId) || p.pageNumber === ack.pageNumber;
        if (!match) return p;
        return {
          ...p,
          serverRevision: ack.revision ?? p.serverRevision,
          dirty: false,
          lastSavedAt: ack.lastSavedAt || p.lastSavedAt,
          snapshotUrl: ack.snapshotUrl || p.snapshotUrl,
        };
      })
    );
  }, []);

  const handleConflict = useCallback((conflict) => {
    setConflictItem(conflict);
  }, []);

  const autosave = useExamAutosave({
    attemptId: attempt?._id || "",
    examId: attempt?.exam?._id || "",
    studentId: user?._id || "",
    active: Boolean(attempt?._id && attempt.status === "In Progress" && !receipt && !lockingForSubmit),
    debounceMs: 1500,
    periodicSyncMs: 30000,
    maxRetries: 4,
    onServerAck: handleServerAck,
    onConflict: handleConflict,
  });

  const buildDraftSnapshot = useCallback(
    (nextPages = pagesRef.current, nextStates = questionStatesRef.current, overrides = {}) => ({
      activeQuestionIndex: overrides.activeQuestionIndex ?? currentQIndexRef.current,
      activePageNumber: overrides.activePageNumber ?? currentPageRef.current,
      activeTab: overrides.activeTab ?? activeTabRef.current,
      toolSettings: toolSettingsRef.current,
      questionStates: nextStates,
      pages: nextPages.map((p) => ({
        pageId: p.pageId,
        pageNumber: p.pageNumber,
        questionId: p.questionId || null,
        questionLabel: p.questionLabel || "",
        strokes: p.strokes || [],
        hasInk: Boolean(p.hasInk),
        contentHash: p.contentHash || "",
        dimensions: p.dimensions || { width: 900, height: 1240 },
        canvasMeta: p.canvasMeta || {},
        serverRevision: p.serverRevision || 0,
        localRevision: p.localRevision || 0,
        lastModifiedAt: p.lastModifiedAt || null,
        lastSavedAt: p.lastSavedAt || null,
        dirty: Boolean(p.dirty),
      })),
    }),
    []
  );

  const loadLobby = useCallback(async () => {
    setLoadingLobby(true);
    setLobbyError("");
    try {
      const [examList, myAttemptsRes, drafts] = await Promise.all([
        examsApi.list(),
        attemptsApi.my(),
        getAllOfflineDrafts(),
      ]);
      const list = Array.isArray(examList) ? examList : [];
      setExams(list);
      setAttempts(myAttemptsRes?.attempts || []);
      setOfflineDrafts(drafts);

      if (initialExamId) {
        const target = list.find((e) => e._id === initialExamId);
        if (target) setBriefExam(target);
      }
    } catch (err) {
      setLobbyError(err.message || "Could not load your examinations.");
    } finally {
      setLoadingLobby(false);
    }
  }, [initialExamId]);

  useEffect(() => {
    loadLobby();
  }, [loadLobby]);

  const parsedPaper = useMemo(
    () => buildExamQuestionModel(attempt?.exam, questions),
    [attempt?.exam, questions]
  );

  const executeSubmission = useCallback(
    async ({ auto = false } = {}) => {
      if (!attempt?._id || submitting) return;
      setLockingForSubmit(true);
      setSubmitting(true);
      setConfirmSubmitOpen(false);
      try {
        const flushed = await autosave.flushQueue({ isSync: true });
        if (!flushed && !auto) {
          setLockingForSubmit(false);
          setNotice(
            "Cannot submit while pending changes have not synchronized. Verify connectivity and retry."
          );
          setSubmitting(false);
          return;
        }

        const res = await tabletSheetsApi.submit(attempt._id, {
          autoSubmitted: auto,
          idempotencyKey: submissionKeyRef.current,
          questionStates: questionStatesRef.current,
        });

        await autosave.clearAfterSubmit();
        setAttempt((prev) =>
          prev
            ? { ...prev, status: "Submitted", submittedAt: res.submittedAt, autoSubmitted: res.autoSubmitted }
            : prev
        );
        setReceipt({
          receipt: res.receipt || attempt.submissionReceipt,
          attemptId: attempt._id,
          status: "Submitted",
          submittedAt: res.submittedAt,
          autoSubmitted: res.autoSubmitted,
          pageCount: res.pageCount ?? pagesRef.current.length,
          sheetRevision: res.sheetRevision ?? autosave.sheetRevision,
          exam: attempt.exam,
          sheet: {
            attempt: attempt._id,
            revision: res.sheetRevision,
            pages: pagesRef.current,
            questionStates: questionStatesRef.current,
          },
        });
        loadLobby();
      } catch (err) {
        setLockingForSubmit(false);
        setNotice(err.message || "Could not finalize submission. Your pages remain safely preserved.");
      } finally {
        setSubmitting(false);
      }
    },
    [attempt, autosave, loadLobby, submitting]
  );

  const handleDeadlineReached = useCallback(() => {
    executeSubmission({ auto: true });
  }, [executeSubmission]);

  const { remainingSeconds, timeWarning, setTimeWarning, resetTimerFlags } = useExamTimer({
    attempt,
    serverOffsetMs,
    setServerOffsetMs,
    onDeadlineReached: handleDeadlineReached,
  });

  const hydrateAttemptSession = useCallback(
    async (attemptId, initialAttemptObj = null) => {
      setStartingExam(true);
      setLobbyError("");
      setRecoveryNote("");
      setShowSubmittedViewer(false);
      setLockingForSubmit(false);
      try {
        const [attemptRes, qsRes, sheetRes, localDraft, queuedOps] = await Promise.all([
          initialAttemptObj
            ? Promise.resolve({ attempt: initialAttemptObj, serverTime: new Date().toISOString() })
            : attemptsApi.getById(attemptId),
          attemptsApi.questions(attemptId),
          tabletSheetsApi.getSheet(attemptId),
          getOfflineDraft(attemptId),
          getPendingSyncOps(attemptId),
        ]);

        const att = attemptRes.attempt;
        const serverNow = Date.parse(
          sheetRes.serverTime || attemptRes.serverTime || new Date().toISOString()
        );
        setServerOffsetMs(Number.isFinite(serverNow) ? serverNow - Date.now() : 0);

        const qsList = Array.isArray(qsRes) ? qsRes : [];
        const parsed = buildExamQuestionModel(att.exam, qsList);
        setAttempt(att);
        setQuestions(qsList);
        submissionKeyRef.current = `sub-${att._id}-${createUuid()}`;

        const { serverPages, mergedPages, recoveredUnsyncedCount } = normalizeAndMergePages({
          attemptStatus: att.status,
          serverRawPages: sheetRes.pages,
          localDraft,
          queuedOps,
          parsed,
        });

        const useLocalStates =
          att.status === "In Progress" && localDraft?.questionStates?.length && recoveredUnsyncedCount > 0;
        const qStates = buildInitialQuestionStates(
          parsed.questions,
          useLocalStates ? localDraft.questionStates : sheetRes.questionStates,
          mergedPages
        );

        setPages(mergedPages);
        setQuestionStates(qStates);

        const restoredQIdx =
          att.status === "In Progress" && Number.isInteger(localDraft?.activeQuestionIndex)
            ? Math.min(Math.max(0, localDraft.activeQuestionIndex), Math.max(0, parsed.questions.length - 1))
            : 0;
        const restoredPage =
          att.status === "In Progress" && Number.isInteger(localDraft?.activePageNumber)
            ? Math.min(Math.max(1, localDraft.activePageNumber), mergedPages.length)
            : 1;

        setCurrentQIndex(restoredQIdx);
        setCurrentPage(restoredPage);
        if (localDraft?.toolSettings) setRecoveredToolSettings(localDraft.toolSettings);

        autosave.setSheetRevision(sheetRes.revision || 0);
        autosave.setLastSavedAt(sheetRes.lastSavedAt ? new Date(sheetRes.lastSavedAt) : null);
        autosave.setLastSyncedAt(sheetRes.lastSyncedAt ? new Date(sheetRes.lastSyncedAt) : null);
        await autosave.refreshPendingCount();
        resetTimerFlags();

        if (["Submitted", "Evaluated"].includes(att.status)) {
          setReceipt({
            receipt: att.submissionReceipt,
            attemptId: att._id,
            status: att.status,
            submittedAt: att.submittedAt,
            autoSubmitted: att.autoSubmitted,
            pageCount: mergedPages.length,
            sheetRevision: sheetRes.revision || 0,
            exam: att.exam,
            sheet: { ...sheetRes, pages: mergedPages },
          });
        } else {
          setReceipt(null);
          const restoredTab =
            localDraft?.activeTab || (mergedPages.some((p) => p.hasInk) ? "booklet" : "paper");
          setActiveTab(restoredTab);

          if (recoveredUnsyncedCount > 0 || queuedOps.length > 0) {
            setRecoveryNote(
              `Recovered ${recoveredUnsyncedCount || queuedOps.length} pending local change(s) from offline storage.`
            );
            autosave.setSyncState(navigator.onLine ? "pending" : "offline");
          } else if (serverPages.length > 0) {
            setRecoveryNote(
              `Restored ${serverPages.length} saved page(s) (Sheet Rev #${sheetRes.revision || 1}).`
            );
            autosave.setSyncState(navigator.onLine ? "saved" : "offline");
          }
        }
      } catch (err) {
        setLobbyError(err.message || "Failed to load examination session.");
      } finally {
        setStartingExam(false);
      }
    },
    // resetTimerFlags mutates refs stably and is intentionally omitted from re-hydration deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [autosave]
  );

  useEffect(() => {
    if (attempt?.status === "In Progress" && autosave.pendingCount > 0 && navigator.onLine) {
      autosave.flushQueue({ isSync: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt?._id, attempt?.status]);

  useEffect(() => {
    const handler = (e) => {
      if (attempt?.status === "In Progress" && autosave.pendingCount > 0) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [attempt?.status, autosave.pendingCount]);

  const handleStartExam = async (exam) => {
    setStartingExam(true);
    setLobbyError("");
    try {
      const res = await attemptsApi.start(exam._id);
      if (res?.attempt?._id) {
        await hydrateAttemptSession(res.attempt._id, res.attempt);
      }
    } catch (err) {
      if (err.status === 409 && err.details?.attemptId) {
        await hydrateAttemptSession(err.details.attemptId);
      } else {
        setLobbyError(err.message || "Could not start examination.");
        setStartingExam(false);
      }
    }
  };

  const handlePageChanged = useCallback(
    ({
      pageId,
      pageNumber,
      strokes,
      hasInk,
      contentHash,
      imageData,
      dimensions,
      canvasMeta,
      clientModifiedAt,
    }) => {
      if (attempt?.status !== "In Progress" || lockingForSubmit) return;

      let updatedPageObj = null;
      let nextPagesSnapshot = null;
      let nextStatesSnapshot = null;

      setPages((prev) => {
        const next = prev.map((p) => {
          if (p.pageNumber !== pageNumber && p.pageId !== pageId) return p;
          updatedPageObj = {
            ...p,
            strokes,
            hasInk,
            contentHash,
            imageData,
            dimensions,
            canvasMeta,
            localRevision: (p.localRevision || p.serverRevision || 0) + 1,
            lastModifiedAt: clientModifiedAt,
            dirty: true,
          };
          return updatedPageObj;
        });
        nextPagesSnapshot = next;
        return next;
      });

      setQuestionStates((prevQs) => {
        const changedPage = nextPagesSnapshot?.find((p) => p.pageNumber === pageNumber);
        const nextQs = prevQs.map((qs) => {
          if (changedPage?.questionLabel && qs.questionLabel === changedPage.questionLabel) {
            const linked = [...new Set([...qs.linkedPages, pageNumber])].sort((a, b) => a - b);
            const updated = { ...qs, visited: true, linkedPages: linked };
            return { ...updated, status: evaluateQuestionStatus(updated, nextPagesSnapshot) };
          }
          return qs;
        });
        nextStatesSnapshot = nextQs;
        return nextQs;
      });

      queueMicrotask(() => {
        if (updatedPageObj && nextPagesSnapshot && nextStatesSnapshot) {
          autosave.enqueuePageSave(
            updatedPageObj,
            nextStatesSnapshot,
            buildDraftSnapshot(nextPagesSnapshot, nextStatesSnapshot)
          );
        }
      });
    },
    [attempt?.status, lockingForSubmit, autosave, buildDraftSnapshot]
  );

  const handleSelectPage = (targetPage) => {
    if (targetPage === currentPage) return;
    setCurrentPage(targetPage);
    autosave.persistLocalState(
      buildDraftSnapshot(pagesRef.current, questionStatesRef.current, { activePageNumber: targetPage })
    );
    if (autosave.pendingCount > 0) autosave.flushQueue({ isSync: false });
  };

  const handleSwitchTab = (nextTab) => {
    if (nextTab === activeTab) return;
    setActiveTab(nextTab);
    autosave.persistLocalState(
      buildDraftSnapshot(pagesRef.current, questionStatesRef.current, { activeTab: nextTab })
    );
    if (autosave.pendingCount > 0) autosave.flushQueue({ isSync: false });
  };

  const handleAddPage = () => {
    if (pages.length >= 40 || attempt?.status !== "In Progress" || lockingForSubmit) return;
    if (autosave.pendingCount > 0) autosave.flushQueue({ isSync: false });

    const nextNum = pages.length + 1;
    const currQ = parsedPaper.questions[currentQIndex] || null;
    const newPage = {
      pageId: createUuid(),
      pageNumber: nextNum,
      questionId: currQ?.questionId || null,
      questionLabel: currQ?.label || "",
      strokes: [],
      hasInk: false,
      contentHash: "",
      serverRevision: 0,
      localRevision: 0,
      dirty: false,
    };
    const nextPages = [...pages, newPage];
    const nextStates = currQ
      ? questionStates.map((qs) => {
          if (qs.questionKey !== currQ.questionKey) return qs;
          const updated = {
            ...qs,
            visited: true,
            linkedPages: [...new Set([...qs.linkedPages, nextNum])].sort((a, b) => a - b),
          };
          return { ...updated, status: evaluateQuestionStatus(updated, nextPages) };
        })
      : questionStates;

    setPages(nextPages);
    setQuestionStates(nextStates);
    setCurrentPage(nextNum);
    autosave.persistLocalState(buildDraftSnapshot(nextPages, nextStates, { activePageNumber: nextNum }));
    setNotice(`Added Page ${nextNum}.`);
  };

  const handleDeletePage = async (pageNum) => {
    if (pages.length <= 1 || attempt?.status !== "In Progress" || lockingForSubmit) return;
    const target = pages.find((p) => p.pageNumber === pageNum);
    const filtered = pages
      .filter((p) => p.pageNumber !== pageNum)
      .map((p, idx) => ({ ...p, pageNumber: idx + 1 }));

    const nextStates = questionStates.map((qs) => {
      const nextLinked = qs.linkedPages.filter((n) => n !== pageNum).map((n) => (n > pageNum ? n - 1 : n));
      const updated = { ...qs, linkedPages: nextLinked };
      return { ...updated, status: evaluateQuestionStatus(updated, filtered) };
    });

    const nextActive = Math.max(1, Math.min(currentPage, filtered.length));
    setPages(filtered);
    setQuestionStates(nextStates);
    setCurrentPage(nextActive);
    await autosave.enqueuePageDelete(
      pageNum,
      target?.pageId || "",
      buildDraftSnapshot(filtered, nextStates, { activePageNumber: nextActive })
    );
  };

  const handleAssignPageQuestion = async (pageNum, questionId, questionLabel) => {
    const targetPage = pages.find((p) => p.pageNumber === pageNum);
    const nextPages = pages.map((p) =>
      p.pageNumber === pageNum
        ? { ...p, questionId, questionLabel, localRevision: (p.localRevision || 0) + 1 }
        : p
    );
    const nextStates = questionStates.map((qs) => {
      const cleaned = qs.linkedPages.filter((n) => n !== pageNum);
      const linkedPages =
        qs.questionLabel === questionLabel
          ? [...new Set([...cleaned, pageNum])].sort((a, b) => a - b)
          : cleaned;
      const updated = { ...qs, linkedPages };
      return { ...updated, status: evaluateQuestionStatus(updated, nextPages) };
    });

    setPages(nextPages);
    setQuestionStates(nextStates);
    await autosave.enqueueMetaSave(
      {
        questionStates: nextStates,
        pageAssignments: [{ pageId: targetPage?.pageId, pageNumber: pageNum, questionId, questionLabel }],
      },
      buildDraftSnapshot(nextPages, nextStates)
    );
  };

  const handleSelectQuestion = (idx) => {
    setCurrentQIndex(idx);
    const q = parsedPaper.questions[idx];
    if (!q) return;

    const nextStates = questionStates.map((qs) => {
      if (qs.questionKey !== q.questionKey) return qs;
      const updated = { ...qs, visited: true };
      return { ...updated, status: evaluateQuestionStatus(updated, pagesRef.current) };
    });
    setQuestionStates(nextStates);

    const qs = nextStates.find((s) => s.questionKey === q.questionKey);
    const nextPage =
      qs?.linkedPages?.length > 0 && !qs.linkedPages.includes(currentPage) ? qs.linkedPages[0] : currentPage;
    if (nextPage !== currentPage) setCurrentPage(nextPage);

    autosave.persistLocalState(
      buildDraftSnapshot(pagesRef.current, nextStates, {
        activeQuestionIndex: idx,
        activePageNumber: nextPage,
      })
    );
    if (autosave.pendingCount > 0) autosave.flushQueue({ isSync: false });
  };

  const handleJumpNextUnanswered = () => {
    const isUnanswered = (qs) =>
      ["not_visited", "visited", "partially_answered", "unanswered"].includes(qs.status);
    let idx = parsedPaper.questions.findIndex((q, i) => {
      if (i <= currentQIndex) return false;
      const qs = questionStates.find((s) => s.questionKey === q.questionKey);
      return qs && isUnanswered(qs);
    });
    if (idx < 0) {
      idx = parsedPaper.questions.findIndex((q) => {
        const qs = questionStates.find((s) => s.questionKey === q.questionKey);
        return qs && isUnanswered(qs);
      });
    }
    if (idx >= 0) {
      handleSelectQuestion(idx);
      if (activeTab === "paper") handleSwitchTab("booklet");
    } else {
      setNotice("All questions have meaningful handwritten answers!");
    }
  };

  const handleToggleReview = async (questionKey) => {
    const nextStates = questionStates.map((qs) => {
      if (qs.questionKey !== questionKey) return qs;
      const updated = { ...qs, visited: true, markedForReview: !qs.markedForReview };
      return { ...updated, status: evaluateQuestionStatus(updated, pagesRef.current) };
    });
    setQuestionStates(nextStates);
    await autosave.enqueueMetaSave({ questionStates: nextStates }, buildDraftSnapshot(pages, nextStates));
  };

  const handleResolveConflict = async (choice) => {
    if (!conflictItem) return;
    if (choice === "server" && conflictItem.serverPage) {
      const sp = conflictItem.serverPage;
      setPages((prev) =>
        prev.map((p) =>
          p.pageNumber === sp.pageNumber || p.pageId === sp.pageId
            ? {
                ...p,
                strokes: sp.strokes || [],
                questionLabel: sp.questionLabel || "",
                serverRevision: sp.revision,
                localRevision: sp.revision,
                dirty: false,
              }
            : p
        )
      );
      await autosave.clearAfterSubmit();
      setConflictItem(null);
      setNotice("Loaded latest server revision.");
    } else if (choice === "local" && conflictItem.serverPage) {
      const sp = conflictItem.serverPage;
      const updated = pagesRef.current.map((p) =>
        p.pageNumber === sp.pageNumber || p.pageId === sp.pageId ? { ...p, serverRevision: sp.revision } : p
      );
      setPages(updated);
      const target = updated.find((p) => p.pageNumber === sp.pageNumber || p.pageId === sp.pageId);
      setConflictItem(null);
      if (target) {
        await autosave.enqueuePageSave(
          target,
          questionStatesRef.current,
          buildDraftSnapshot(updated, questionStatesRef.current)
        );
        await autosave.flushQueue({ isSync: true, forceResetRetries: true });
      }
    } else {
      setConflictItem(null);
    }
  };

  const handleToolSettingsChange = useCallback(
    (settings) => {
      toolSettingsRef.current = settings;
      if (attempt?._id && attempt.status === "In Progress") {
        autosave.persistLocalState(buildDraftSnapshot(pagesRef.current, questionStatesRef.current));
      }
    },
    [attempt?._id, attempt?.status, autosave, buildDraftSnapshot]
  );

  const currentQuestion = parsedPaper.questions[currentQIndex] || null;
  const currentQState = questionStates.find((s) => s.questionKey === currentQuestion?.questionKey);

  if (!attempt) {
    if (loadingLobby) return <LoadingState label="Loading your tablet examinations…" />;
    if (briefExam) {
      const existingAttempt = attempts.find((a) => String(a.exam?._id || a.exam) === String(briefExam._id));
      return (
        <ExamInstructions
          user={user}
          exam={briefExam}
          attemptSummary={existingAttempt}
          loading={startingExam}
          error={lobbyError}
          onStartExam={handleStartExam}
          onResumeExam={(id) => hydrateAttemptSession(id)}
          onViewReceipt={(att) => hydrateAttemptSession(att._id)}
          onBack={() => {
            setBriefExam(null);
            setLobbyError("");
          }}
        />
      );
    }
    return (
      <ExamLobby
        exams={exams}
        attempts={attempts}
        offlineDrafts={offlineDrafts}
        lobbyError={lobbyError}
        onReload={loadLobby}
        onResumeAttempt={(id) => hydrateAttemptSession(id)}
        onSelectExam={setBriefExam}
      />
    );
  }

  if (receipt) {
    return (
      <SubmissionReceipt
        user={user}
        attempt={attempt}
        receipt={receipt}
        pages={pages}
        questions={questions}
        fallbackRevision={autosave.sheetRevision}
        showSubmittedViewer={showSubmittedViewer}
        onToggleViewer={() => setShowSubmittedViewer((v) => !v)}
        onReturnToDashboard={() => {
          setAttempt(null);
          setReceipt(null);
          setBriefExam(null);
          if (onExit) onExit();
          else loadLobby();
        }}
      />
    );
  }

  const stats = computeExamStats(questionStates);
  const timerParts =
    remainingSeconds !== null ? splitClock(remainingSeconds) : { hrs: "--", mins: "--", secs: "--" };
  const timerTone = getTimerTone(remainingSeconds);

  return (
    <div className={`exam-runner-shell ${distractionFree ? "fullscreen-mode" : ""}`}>
      <ExamHeader
        user={user}
        attempt={attempt}
        autosave={autosave}
        timerParts={timerParts}
        timerTone={timerTone}
        distractionFree={distractionFree}
        submitting={submitting}
        onExitSession={async () => {
          await autosave.flushQueue({ isSync: true });
          setAttempt(null);
          setBriefExam(null);
          loadLobby();
        }}
        onToggleDistractionFree={() => setDistractionFree((v) => !v)}
        onRequestSubmit={() => setConfirmSubmitOpen(true)}
      />

      {conflictItem && (
        <div className="exam-alert-bar urgent">
          <AlertTriangle size={16} />
          <span>
            Revision conflict on Page {conflictItem.pageNumber || conflictItem.serverPage?.pageNumber}: Server
            has revision #{conflictItem.serverRevision}. Choose how to resolve without losing work:
          </span>
          <div style={{ display: "flex", gap: 8, marginLeft: "auto" }}>
            <button type="button" onClick={() => handleResolveConflict("local")}>
              Keep My Handwriting
            </button>
            <button type="button" onClick={() => handleResolveConflict("server")}>
              Load Server Revision
            </button>
          </div>
        </div>
      )}

      {(timeWarning || notice || recoveryNote) && (
        <div
          className={`exam-alert-bar ${timerTone === "critical" || timerTone === "urgent" ? "urgent" : ""}`}
        >
          {autosave.online ? <Wifi size={15} /> : <CloudOff size={15} />}
          <span>{timeWarning || notice || recoveryNote}</span>
          <button
            type="button"
            onClick={() => {
              setTimeWarning("");
              setNotice("");
              setRecoveryNote("");
            }}
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="exam-tabs-bar">
        <div className="exam-tabs-left">
          <button
            type="button"
            className={`exam-major-tab ${activeTab === "paper" ? "active" : ""}`}
            onClick={() => handleSwitchTab("paper")}
          >
            <BookOpen size={16} />
            <span>Question Paper</span>
            <small>{parsedPaper.questions.length} Qs</small>
          </button>
          <button
            type="button"
            className={`exam-major-tab ${activeTab === "booklet" ? "active" : ""}`}
            onClick={() => handleSwitchTab("booklet")}
          >
            <PenLine size={16} />
            <span>Answer Booklet</span>
            <small>{pages.length} Page(s)</small>
          </button>
          <button
            type="button"
            className={`exam-major-tab split-tab-btn ${activeTab === "split" ? "active" : ""}`}
            onClick={() => handleSwitchTab("split")}
            title="Landscape tablet split view: Question paper alongside Answer booklet"
          >
            <Columns2 size={16} />
            <span>Split View</span>
          </button>
        </div>

        <div
          className="exam-tabs-right"
          style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}
        >
          <button
            type="button"
            className={`nav-toggle-btn ${progressOpen ? "active" : ""}`}
            onClick={() => setProgressOpen((v) => !v)}
          >
            <Activity size={15} />
            <span>Progress ({stats.completionPct}%)</span>
          </button>
          {(activeTab === "booklet" || activeTab === "split") && (
            <button
              type="button"
              className={`nav-toggle-btn ${navOpen ? "active" : ""}`}
              onClick={() => setNavOpen((v) => !v)}
            >
              <LayoutGrid size={15} />
              <span>{navOpen ? "Hide Questions" : "Show Questions"}</span>
            </button>
          )}
        </div>
      </div>

      {progressOpen && (
        <ExamProgressBar
          stats={stats}
          totalQuestions={questionStates.length}
          pageCount={pages.length}
          lastSavedAt={autosave.lastSavedAt}
          syncState={autosave.syncState}
          timerParts={timerParts}
        />
      )}

      <div className="exam-runner-body">
        {activeTab === "paper" ? (
          <div className="question-paper-view">
            <QuestionPaperPanel
              exam={attempt.exam}
              parsedPaper={parsedPaper}
              questionStates={questionStates}
              currentQIndex={currentQIndex}
              activeTab={activeTab}
              compact={false}
              onSelectQuestion={handleSelectQuestion}
              onSwitchToBooklet={() => handleSwitchTab("booklet")}
            />
          </div>
        ) : (
          <div
            className={`booklet-split-layout ${navOpen ? "with-nav" : "nav-collapsed"} ${activeTab === "split" ? "with-paper-split" : ""}`}
          >
            {navOpen && (
              <QuestionNavigationPanel
                questions={parsedPaper.questions}
                questionStates={questionStates}
                currentQIndex={currentQIndex}
                currentQuestion={currentQuestion}
                currentQState={currentQState}
                currentPage={currentPage}
                pageCount={pages.length}
                stats={stats}
                onSelectQuestion={handleSelectQuestion}
                onJumpNextUnanswered={handleJumpNextUnanswered}
                onToggleReview={handleToggleReview}
                onTagCurrentPage={handleAssignPageQuestion}
                onAddPage={handleAddPage}
              />
            )}

            {activeTab === "split" && (
              <div className="split-paper-pane">
                <QuestionPaperPanel
                  exam={attempt.exam}
                  parsedPaper={parsedPaper}
                  questionStates={questionStates}
                  currentQIndex={currentQIndex}
                  activeTab={activeTab}
                  compact
                  onSelectQuestion={handleSelectQuestion}
                  onSwitchToBooklet={() => handleSwitchTab("booklet")}
                />
              </div>
            )}

            <div className="booklet-main-pane">
              <HandwritingWorkspace
                exam={attempt.exam}
                pages={pages}
                currentPage={currentPage}
                questions={parsedPaper.questions}
                currentQuestion={currentQuestion}
                initialToolSettings={recoveredToolSettings}
                readOnly={attempt.status !== "In Progress" || submitting || lockingForSubmit}
                onSelectPage={handleSelectPage}
                onAddPage={handleAddPage}
                onDeletePage={handleDeletePage}
                onAssignPageQuestion={handleAssignPageQuestion}
                onPageChanged={handlePageChanged}
                onToolSettingsChange={handleToolSettingsChange}
              />
            </div>
          </div>
        )}
      </div>

      <SubmissionConfirmDialog
        open={confirmSubmitOpen}
        submitting={submitting}
        totalQuestions={questionStates.length}
        stats={stats}
        pageCount={pages.length}
        timerParts={timerParts}
        onClose={() => setConfirmSubmitOpen(false)}
        onReviewUnanswered={() => {
          setConfirmSubmitOpen(false);
          handleJumpNextUnanswered();
        }}
        onConfirmSubmit={() => executeSubmission({ auto: false })}
      />
    </div>
  );
}

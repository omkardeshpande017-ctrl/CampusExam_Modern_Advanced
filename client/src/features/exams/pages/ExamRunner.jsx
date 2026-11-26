import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  CloudOff,
  Columns2,
  Eye,
  ExternalLink,
  Flag,
  GraduationCap,
  HelpCircle,
  LayoutGrid,
  Maximize2,
  Minimize2,
  PenLine,
  Plus,
  RefreshCw,
  Save,
  Send,
  Tablet,
  Wifi,
} from "lucide-react";
import { examsApi } from "../../../api/exams.api";
import { attemptsApi } from "../../../api/attempts.api";
import { tabletSheetsApi } from "../../../api/tabletSheets.api";
import HandwritingWorkspace from "../../handwriting/pages/HandwritingWorkspace";
import AnswerSheetViewer from "../../handwriting/pages/AnswerSheetViewer";
import {
  getAllOfflineDrafts,
  getOfflineDraft,
  getPendingSyncOps,
} from "../../handwriting/utils/offlineStore";
import { useExamAutosave } from "../hooks/useExamAutosave";
import ExamInstructions from "./ExamInstructions";
import FormattedPrompt from "../components/FormattedPrompt";
import { buildExamQuestionModel } from "../utils/paperParser";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";

function createUuid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `pg-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function splitClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  return {
    hrs: String(Math.floor(s / 3600)).padStart(2, "0"),
    mins: String(Math.floor((s % 3600) / 60)).padStart(2, "0"),
    secs: String(s % 60).padStart(2, "0"),
  };
}

/**
 * Evaluates actual ink content on linked pages so merely visiting a question
 * never marks it as answered.
 */
function evaluateQuestionStatus(qs, pages) {
  if (qs.markedForReview) return "review";
  const linked = pages.filter(
    (pg) =>
      qs.linkedPages.includes(pg.pageNumber) || (qs.questionLabel && pg.questionLabel === qs.questionLabel)
  );
  const inkStrokes = linked.flatMap((pg) =>
    (pg.strokes || []).filter((s) => s.tool !== "eraser" && s.points?.length > 0)
  );
  const totalPoints = inkStrokes.reduce((sum, s) => sum + (s.points?.length || 0), 0);
  const hasLegacyImage = linked.some((pg) => pg.hasInk && (!pg.strokes || pg.strokes.length === 0));

  if (inkStrokes.length >= 2 || totalPoints >= 12 || hasLegacyImage) {
    return "answered";
  }
  if (inkStrokes.length === 1 || totalPoints > 0) {
    return "partially_answered";
  }
  return qs.visited ? "visited" : "not_visited";
}

const STATUS_DISPLAY = {
  not_visited: "Not visited",
  visited: "Visited",
  partially_answered: "Partially answered",
  answered: "Answered",
  review: "Marked for review",
  unanswered: "Visited",
};

const SYNC_LABELS = {
  saved: "Saved",
  saving: "Saving…",
  offline: "Offline",
  pending: "Pending synchronization",
  synchronizing: "Synchronizing…",
  failed: "Synchronization failed",
};

export default function ExamRunner({ user = null, initialExamId = "", onExit }) {
  // Lobby state
  const [exams, setExams] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [offlineDrafts, setOfflineDrafts] = useState([]);
  const [loadingLobby, setLoadingLobby] = useState(true);
  const [lobbyError, setLobbyError] = useState("");
  const [briefExam, setBriefExam] = useState(null);
  const [startingExam, setStartingExam] = useState(false);

  // Active exam state
  const [attempt, setAttempt] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [activeTab, setActiveTab] = useState("paper"); // paper | booklet | split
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

  // Timer & warnings
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(null);
  const warningsShownRef = useRef({ 30: false, 15: false, 5: false, 1: false });
  const [timeWarning, setTimeWarning] = useState("");

  // UI controls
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
  const autoSubmittedTriggeredRef = useRef(false);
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
      const myAttempts = myAttemptsRes?.attempts || [];
      setExams(list);
      setAttempts(myAttempts);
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

  const buildInitialQuestionStates = useCallback((parsedQs, savedStates = [], savedPages = []) => {
    const savedMap = new Map((savedStates || []).map((s) => [s.questionKey, s]));
    return parsedQs.map((q, idx) => {
      const existing = savedMap.get(q.questionKey);
      const linkedFromPages = savedPages
        .filter(
          (p) =>
            p.questionLabel === q.label || (q.questionId && String(p.questionId) === String(q.questionId))
        )
        .map((p) => p.pageNumber);
      const linkedPages = [...new Set([...(existing?.linkedPages || []), ...linkedFromPages])].sort(
        (a, b) => a - b
      );
      const markedForReview = Boolean(existing?.markedForReview);
      const visited = Boolean(existing?.visited || idx === 0);
      const draftState = {
        questionKey: q.questionKey,
        questionNumber: q.number,
        questionLabel: q.label,
        visited,
        markedForReview,
        linkedPages,
      };
      return {
        ...draftState,
        status: evaluateQuestionStatus(draftState, savedPages),
      };
    });
  }, []);

  // Complete recovery from Server + IndexedDB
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

        const serverPages = (Array.isArray(sheetRes.pages) ? sheetRes.pages : []).map((p) => ({
          pageId: p.pageId || createUuid(),
          pageNumber: p.pageNumber,
          questionId: p.questionId || null,
          questionLabel: p.questionLabel || "",
          strokes: Array.isArray(p.strokes) ? p.strokes : [],
          hasInk: Boolean(p.hasInk || p.strokes?.length || p.snapshotUrl),
          contentHash: p.contentHash || "",
          dimensions: p.dimensions || { width: 900, height: 1240 },
          canvasMeta: p.canvasMeta || {},
          snapshotUrl: p.snapshotUrl || "",
          serverRevision: p.revision || 1,
          localRevision: p.revision || 1,
          lastModifiedAt: p.lastModifiedAt || p.updatedAt,
          lastSavedAt: p.lastSavedAt || p.updatedAt,
          dirty: false,
        }));

        let mergedPages = serverPages;
        let recoveredUnsyncedCount = 0;

        if (att.status === "In Progress" && localDraft?.pages?.length) {
          const byId = new Map(serverPages.map((p) => [p.pageId, p]));
          const byNum = new Map(serverPages.map((p) => [p.pageNumber, p]));
          for (const dp of localDraft.pages) {
            const sp = byId.get(dp.pageId) || byNum.get(dp.pageNumber);
            const localIsNewer =
              dp.dirty ||
              (dp.localRevision && (!sp || dp.localRevision > sp.serverRevision)) ||
              (dp.lastModifiedAt &&
                sp?.lastSavedAt &&
                new Date(dp.lastModifiedAt).getTime() > new Date(sp.lastSavedAt).getTime());

            if (!sp || localIsNewer) {
              const merged = {
                ...(sp || {}),
                ...dp,
                serverRevision: sp?.serverRevision || dp.serverRevision || 0,
                dirty: Boolean(dp.dirty || queuedOps.some((q) => q.pageId === dp.pageId)),
              };
              byId.set(merged.pageId, merged);
              if (merged.dirty) recoveredUnsyncedCount++;
            }
          }
          mergedPages = [...byId.values()].sort((a, b) => a.pageNumber - b.pageNumber);
        }

        if (mergedPages.length === 0) {
          const firstQ = parsed.questions[0];
          mergedPages = [
            {
              pageId: createUuid(),
              pageNumber: 1,
              questionId: firstQ?.questionId || null,
              questionLabel: firstQ?.label || "Q1",
              strokes: [],
              hasInk: false,
              contentHash: "",
              serverRevision: 0,
              localRevision: 0,
              dirty: false,
            },
          ];
        }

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

        warningsShownRef.current = { 30: false, 15: false, 5: false, 1: false };
        autoSubmittedTriggeredRef.current = false;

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
    [autosave, buildInitialQuestionStates]
  );

  // Trigger background sync on recovery if online & queued ops exist
  useEffect(() => {
    if (attempt?.status === "In Progress" && autosave.pendingCount > 0 && navigator.onLine) {
      autosave.flushQueue({ isSync: true });
    }
  }, [attempt?._id, attempt?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // Periodic server clock resynchronization (every 60s) to prevent devtools/sleep drift
  useEffect(() => {
    if (!attempt?._id || attempt.status !== "In Progress") return;
    const interval = setInterval(async () => {
      if (!navigator.onLine) return;
      try {
        const res = await tabletSheetsApi.getStatus(attempt._id);
        if (res?.serverTime) {
          const serverNow = Date.parse(res.serverTime);
          if (Number.isFinite(serverNow)) {
            setServerOffsetMs(serverNow - Date.now());
          }
        }
      } catch {}
    }, 60000);
    return () => clearInterval(interval);
  }, [attempt?._id, attempt?.status]);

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

  // Safe submission pipeline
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

  // Server-authoritative countdown timer with 30m, 15m, 5m, 1m warnings
  useEffect(() => {
    if (!attempt?.deadlineAt || attempt.status !== "In Progress") return;

    const tick = () => {
      const serverNow = Date.now() + serverOffsetMs;
      const secs = Math.max(0, Math.floor((new Date(attempt.deadlineAt).getTime() - serverNow) / 1000));
      setRemainingSeconds(secs);

      if (secs <= 1800 && secs > 900 && !warningsShownRef.current[30]) {
        warningsShownRef.current[30] = true;
        setTimeWarning("30 minutes remaining in this examination.");
      } else if (secs <= 900 && secs > 300 && !warningsShownRef.current[15]) {
        warningsShownRef.current[15] = true;
        setTimeWarning("Important reminder: 15 minutes remaining. Review your question tags and pages.");
      } else if (secs <= 300 && secs > 60 && !warningsShownRef.current[5]) {
        warningsShownRef.current[5] = true;
        setTimeWarning("Critical warning: 5 minutes remaining! Ensure all pages are synchronized.");
      } else if (secs <= 60 && secs > 0 && !warningsShownRef.current[1]) {
        warningsShownRef.current[1] = true;
        setTimeWarning("Final warning: Less than 1 minute remaining before automatic submission!");
      }

      if (secs === 0 && !autoSubmittedTriggeredRef.current) {
        autoSubmittedTriggeredRef.current = true;
        setTimeWarning("Examination deadline reached — finalizing and submitting your booklet…");
        executeSubmission({ auto: true });
      }
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [attempt?.deadlineAt, attempt?.status, serverOffsetMs, executeSubmission]);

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

  // Handle handwriting changes from Canvas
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
      const isMatch = qs.questionLabel === questionLabel;
      const linkedPages = isMatch ? [...new Set([...cleaned, pageNum])].sort((a, b) => a - b) : cleaned;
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

  // 1. LOBBY VIEW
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

    const activeAttempt = attempts.find((a) => a.status === "In Progress");
    const matchingDraft = activeAttempt ? offlineDrafts.find((d) => d.attemptId === activeAttempt._id) : null;
    const localDirtyPages = matchingDraft?.pages?.filter((p) => p.dirty).length || 0;

    return (
      <section className="tablet-lobby">
        {activeAttempt && (
          <div className="panel recovery-banner-card" style={{ marginBottom: 16 }}>
            <div className="recovery-banner-head">
              <div>
                <span className="eyebrow">ACTIVE EXAMINATION RECOVERY</span>
                <h3>{activeAttempt.exam?.title || "In-Progress Examination"}</h3>
                <p>
                  Status: <strong>{activeAttempt.status}</strong> · Server Rev #
                  {activeAttempt.sheetRevision || 0} · {activeAttempt.pageCount || 0} page(s) saved
                  {activeAttempt.lastSyncedAt
                    ? ` · Last synced ${new Date(activeAttempt.lastSyncedAt).toLocaleTimeString()}`
                    : ""}
                  {localDirtyPages > 0 ? ` · ${localDirtyPages} pending local page(s) ready to sync` : ""}
                </p>
              </div>
              <button
                type="button"
                className="primary"
                onClick={() => hydrateAttemptSession(activeAttempt._id)}
              >
                <PenLine size={16} /> Resume Examination
              </button>
            </div>
          </div>
        )}

        <div className="panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">STUDENT · TABLET EXAMINATION</span>
              <h2 style={{ margin: "6px 0 4px" }}>Digital Answer Booklet Examinations</h2>
              <p>
                Select an assigned examination to read instructions, write handwritten answers, and
                synchronize reliably.
              </p>
            </div>
            <button type="button" className="secondary" onClick={loadLobby}>
              <RefreshCw size={15} /> Refresh
            </button>
          </div>

          {lobbyError && (
            <div className="error" role="alert" style={{ marginBottom: 14 }}>
              {lobbyError}
            </div>
          )}

          {exams.length === 0 ? (
            <EmptyState
              title="No examinations scheduled yet"
              description="Once the examination cell publishes or schedules an exam for you, it will appear here."
            />
          ) : (
            <div className="exam-lobby-grid">
              {exams.map((exam) => {
                const att = attempts.find((a) => String(a.exam?._id || a.exam) === String(exam._id));
                const nowMs = Date.now();
                const startMs = exam.scheduledAt ? new Date(exam.scheduledAt).getTime() : 0;
                const endMs = startMs + Number(exam.durationMinutes || 60) * 60000;
                const isLive =
                  ["Scheduled", "Active"].includes(exam.status) && nowMs >= startMs && nowMs <= endMs;

                return (
                  <article key={exam._id} className="exam-lobby-card">
                    <div className="exam-lobby-top">
                      <span
                        className={`status ${att?.status === "Submitted" || att?.status === "Evaluated" ? "green-status" : isLive ? "blue-status" : "gray-status"}`}
                      >
                        {att ? att.status : isLive ? "Available" : exam.status}
                      </span>
                      <small>
                        {exam.subjectCode ? `${exam.subjectCode} · ` : ""}
                        {exam.durationMinutes || 60} min
                      </small>
                    </div>
                    <h3>{exam.title}</h3>
                    <p className="exam-lobby-sub">
                      {exam.subject} {exam.maxMarks ? `· ${exam.maxMarks} marks` : ""}
                    </p>
                    <div className="exam-lobby-meta">
                      <span>
                        <Clock3 size={14} />{" "}
                        {exam.scheduledAt ? new Date(exam.scheduledAt).toLocaleString() : "TBA"}
                      </span>
                      {att && (
                        <span>
                          <Tablet size={14} /> {att.pageCount || 0} page(s) · Rev #{att.sheetRevision || 0}
                        </span>
                      )}
                    </div>
                    <div className="exam-lobby-actions">
                      <button
                        type="button"
                        className="primary"
                        style={{ width: "100%" }}
                        onClick={() => setBriefExam(exam)}
                      >
                        {att?.status === "In Progress"
                          ? "Resume Examination"
                          : att?.status === "Submitted" || att?.status === "Evaluated"
                            ? "View Submission Receipt"
                            : "View Instructions & Start"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    );
  }

  // 2. PROFESSIONAL SUBMISSION RECEIPT (with Read-Only Answer Booklet Viewer)
  if (receipt) {
    const subDate = receipt.submittedAt ? new Date(receipt.submittedAt) : null;
    return (
      <section className="exam-receipt-shell">
        <div className="panel receipt-card">
          <div className="receipt-brand">
            <GraduationCap size={20} /> <strong>CampusExam</strong> <span>· Official Examination Portal</span>
          </div>
          <div className="receipt-icon">
            <CheckCircle2 size={34} />
          </div>
          <span className="eyebrow">SUBMISSION CONFIRMATION</span>
          <h2>Your examination has been successfully submitted.</h2>
          <p className="receipt-lead">
            Your handwritten digital answer booklet is sealed, locked against further modifications, and
            queued for evaluation.
          </p>

          <div className="receipt-grid">
            <div>
              <small>Student Name</small>
              <b>{user?.name || "Authenticated Student"}</b>
            </div>
            <div>
              <small>Student ID</small>
              <b className="mono">{user?._id ? String(user._id).slice(-10).toUpperCase() : "—"}</b>
            </div>
            <div>
              <small>Examination Name</small>
              <b>{receipt.exam?.title || attempt.exam?.title}</b>
            </div>
            <div>
              <small>Subject</small>
              <b>
                {receipt.exam?.subject || attempt.exam?.subject}
                {receipt.exam?.subjectCode ? ` (${receipt.exam.subjectCode})` : ""}
              </b>
            </div>
            <div>
              <small>Attempt ID</small>
              <b className="mono">{receipt.attemptId || attempt._id}</b>
            </div>
            <div>
              <small>Submission Receipt ID</small>
              <b className="mono">{receipt.receipt || attempt.submissionReceipt}</b>
            </div>
            <div>
              <small>Submission Date</small>
              <b>{subDate ? subDate.toLocaleDateString() : "Recorded"}</b>
            </div>
            <div>
              <small>Submission Time</small>
              <b>{subDate ? subDate.toLocaleTimeString() : "Recorded"}</b>
            </div>
            <div>
              <small>Submission Status</small>
              <b>
                {receipt.status || "Submitted"}{" "}
                {receipt.autoSubmitted ? "(Auto-submitted at deadline)" : "(Finalized)"}
              </b>
            </div>
            <div>
              <small>Total Answer Pages</small>
              <b>
                {receipt.pageCount} page(s) · Rev #{receipt.sheetRevision || autosave.sheetRevision}
              </b>
            </div>
          </div>

          <div className="receipt-actions" style={{ gap: 10, flexWrap: "wrap" }}>
            <button type="button" className="secondary" onClick={() => setShowSubmittedViewer((v) => !v)}>
              <Eye size={16} />{" "}
              {showSubmittedViewer
                ? "Hide Read-Only Answer Booklet"
                : "View Submitted Answer Booklet (Read-Only)"}
            </button>
            <button
              type="button"
              className="primary"
              onClick={() => {
                setAttempt(null);
                setReceipt(null);
                setBriefExam(null);
                if (onExit) onExit();
                else loadLobby();
              }}
            >
              <ArrowLeft size={16} /> Return to Examination Dashboard
            </button>
          </div>

          {showSubmittedViewer && (
            <div style={{ marginTop: 22, textAlign: "left" }}>
              <AnswerSheetViewer
                attempt={attempt}
                exam={receipt.exam || attempt.exam}
                sheet={receipt.sheet || { attempt: attempt._id, revision: receipt.sheetRevision, pages }}
                questions={questions}
              />
            </div>
          )}
        </div>
      </section>
    );
  }

  // 3. ACTIVE TABLET EXAMINATION SCREEN
  const answeredCount = questionStates.filter((q) => q.status === "answered").length;
  const partialCount = questionStates.filter((q) => q.status === "partially_answered").length;
  const reviewCount = questionStates.filter((q) => q.status === "review").length;
  const unansweredCount = questionStates.filter((q) =>
    ["not_visited", "visited", "unanswered"].includes(q.status)
  ).length;
  const totalQs = Math.max(1, questionStates.length);
  const completionPct = Math.round((answeredCount / totalQs) * 100);

  const timerParts =
    remainingSeconds !== null ? splitClock(remainingSeconds) : { hrs: "--", mins: "--", secs: "--" };
  const timerTone =
    remainingSeconds === null
      ? "normal"
      : remainingSeconds <= 60
        ? "critical"
        : remainingSeconds <= 300
          ? "critical"
          : remainingSeconds <= 900
            ? "urgent"
            : remainingSeconds <= 1800
              ? "warning"
              : "normal";

  const renderQuestionPaperContent = (compact = false) => (
    <article className={`official-paper-sheet ${compact ? "compact-split" : ""}`}>
      <div className="paper-sheet-header">
        <div className="paper-univ">CAMPUS UNIVERSITY · OFFICIAL QUESTION PAPER</div>
        <h2>{attempt.exam?.title}</h2>
        <div className="paper-meta-row">
          <span>
            <strong>Subject:</strong> {attempt.exam?.subject}
            {attempt.exam?.subjectCode ? ` (${attempt.exam.subjectCode})` : ""}
          </span>
          <span>
            <strong>Max Marks:</strong> {parsedPaper.totalMarks || "—"}
          </span>
          <span>
            <strong>Duration:</strong> {attempt.exam?.durationMinutes || 60} min
          </span>
          <span>
            <strong>Date:</strong>{" "}
            {attempt.exam?.scheduledAt ? new Date(attempt.exam.scheduledAt).toLocaleDateString() : "—"}
          </span>
        </div>
      </div>

      {(attempt.exam?.paperInstructions || attempt.exam?.instructions) && (
        <div className="paper-instructions-box">
          <h4>General Instructions</h4>
          <p>{attempt.exam?.paperInstructions || attempt.exam?.instructions}</p>
        </div>
      )}

      {attempt.exam?.questionPaperUrl && (
        <div className="paper-attachment-bar">
          <span>Official Question Paper Document:</span>
          <a href={attempt.exam.questionPaperUrl} target="_blank" rel="noreferrer">
            Open Attached PDF <ExternalLink size={14} />
          </a>
        </div>
      )}

      {attempt.exam?.questionPaperText && parsedPaper.source === "question_bank" && (
        <pre className="paper-raw-text">{attempt.exam.questionPaperText}</pre>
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
                        if (qIdx >= 0) handleSelectQuestion(qIdx);
                        if (activeTab === "paper") handleSwitchTab("booklet");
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

  return (
    <div className={`exam-runner-shell ${distractionFree ? "fullscreen-mode" : ""}`}>
      <header className="exam-runner-header">
        <div className="exam-header-identity">
          <button
            type="button"
            className="header-back-btn"
            onClick={async () => {
              await autosave.flushQueue({ isSync: true });
              setAttempt(null);
              setBriefExam(null);
              loadLobby();
            }}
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
              {autosave.pendingCount > 0 && autosave.syncState !== "saved"
                ? ` (${autosave.pendingCount})`
                : ""}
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

          {/* Advanced Timer Display (HH:MM:SS) */}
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
            onClick={() => setDistractionFree((v) => !v)}
            title={distractionFree ? "Exit distraction-free view" : "Enter distraction-free view"}
            aria-label="Toggle distraction-free mode"
          >
            {distractionFree ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>

          <button
            type="button"
            className="submit-exam-btn"
            disabled={submitting}
            onClick={() => setConfirmSubmitOpen(true)}
          >
            <Send size={15} /> <span>{submitting ? "Submitting…" : "Submit Exam"}</span>
          </button>
        </div>
      </header>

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
            <span>Progress ({completionPct}%)</span>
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

      {/* Live Examination Progress Monitor Panel */}
      {progressOpen && (
        <div className="progress-monitor-bar" role="region" aria-label="Examination progress monitor">
          <div className="pm-stat">
            <span>Total Qs</span>
            <strong>{questionStates.length}</strong>
          </div>
          <div className="pm-stat answered">
            <span>Answered</span>
            <strong>{answeredCount}</strong>
          </div>
          <div className="pm-stat partial">
            <span>Partial</span>
            <strong>{partialCount}</strong>
          </div>
          <div className="pm-stat unanswered">
            <span>Unanswered</span>
            <strong>{unansweredCount}</strong>
          </div>
          <div className="pm-stat review">
            <span>Review</span>
            <strong>{reviewCount}</strong>
          </div>
          <div className="pm-stat">
            <span>Pages</span>
            <strong>{pages.length}</strong>
          </div>
          <div className="pm-stat">
            <span>Last Saved</span>
            <strong>
              {autosave.lastSavedAt
                ? autosave.lastSavedAt.toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  })
                : "—"}
            </strong>
          </div>
          <div className="pm-stat">
            <span>Sync Status</span>
            <strong>{SYNC_LABELS[autosave.syncState]}</strong>
          </div>
          <div className="pm-stat">
            <span>Time Left</span>
            <strong>
              {timerParts.hrs}:{timerParts.mins}:{timerParts.secs}
            </strong>
          </div>
          <div className="pm-bar-wrap">
            <div className="pm-bar-track">
              <span style={{ width: `${completionPct}%` }} />
            </div>
            <small>{completionPct}% complete</small>
          </div>
        </div>
      )}

      <div className="exam-runner-body">
        {activeTab === "paper" ? (
          <div className="question-paper-view">{renderQuestionPaperContent(false)}</div>
        ) : (
          <div
            className={`booklet-split-layout ${navOpen ? "with-nav" : "nav-collapsed"} ${activeTab === "split" ? "with-paper-split" : ""}`}
          >
            {navOpen && (
              <aside className="question-nav-panel" aria-label="Question navigation">
                <div className="qnav-header">
                  <div>
                    <strong>Questions ({completionPct}%)</strong>
                    <small>
                      {answeredCount} ans · {partialCount} partial · {reviewCount} review · {unansweredCount}{" "}
                      left
                    </small>
                  </div>
                </div>

                <div className="qnav-grid">
                  {parsedPaper.questions.map((q, idx) => {
                    const qs = questionStates.find((s) => s.questionKey === q.questionKey);
                    const status = qs?.status || "not_visited";
                    return (
                      <button
                        key={q.questionKey}
                        type="button"
                        className={`qnav-chip status-${status} ${idx === currentQIndex ? "current" : ""}`}
                        onClick={() => handleSelectQuestion(idx)}
                        title={`${q.label}: ${STATUS_DISPLAY[status] || status}`}
                      >
                        <b>{q.label}</b>
                        <small>
                          {qs?.linkedPages?.length ? qs.linkedPages.map((p) => `P${p}`).join(",") : "—"}
                        </small>
                      </button>
                    );
                  })}
                </div>

                <button type="button" className="qnav-unanswered-jump" onClick={handleJumpNextUnanswered}>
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
                        onClick={() => handleToggleReview(currentQuestion.questionKey)}
                      >
                        <Flag size={14} />{" "}
                        {currentQState?.markedForReview ? "Remove Review Mark" : "Mark for Review"}
                      </button>
                      <button
                        type="button"
                        className="qnav-link-btn"
                        onClick={() =>
                          handleAssignPageQuestion(
                            currentPage,
                            currentQuestion.questionId || null,
                            currentQuestion.label
                          )
                        }
                      >
                        Tag Page {currentPage} as {currentQuestion.label}
                      </button>
                      <button
                        type="button"
                        className="qnav-link-btn"
                        onClick={handleAddPage}
                        disabled={pages.length >= 40}
                      >
                        <Plus size={14} /> New Page for {currentQuestion.label}
                      </button>
                    </div>

                    <div className="qnav-prev-next">
                      <button
                        type="button"
                        disabled={currentQIndex <= 0}
                        onClick={() => handleSelectQuestion(currentQIndex - 1)}
                      >
                        <ChevronLeft size={15} /> Previous Q
                      </button>
                      <button
                        type="button"
                        disabled={currentQIndex >= parsedPaper.questions.length - 1}
                        onClick={() => handleSelectQuestion(currentQIndex + 1)}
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
            )}

            {activeTab === "split" && (
              <div className="split-paper-pane">{renderQuestionPaperContent(true)}</div>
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

      {/* Professional Submission Confirmation Modal */}
      {confirmSubmitOpen && (
        <div
          className="dialog-backdrop"
          role="presentation"
          onClick={() => !submitting && setConfirmSubmitOpen(false)}
        >
          <section
            className="dialog submit-summary-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="submit-summary-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="submit-summary-title">Confirm Final Examination Submission</h2>
            <p>Review your examination progress before locking your digital answer booklet.</p>

            <div className="submit-summary-grid">
              <div>
                <small>Total Questions</small>
                <strong>{questionStates.length}</strong>
              </div>
              <div>
                <small>Answered</small>
                <strong style={{ color: "#15803d" }}>{answeredCount}</strong>
              </div>
              <div>
                <small>Unanswered / Partial</small>
                <strong style={{ color: unansweredCount + partialCount > 0 ? "#b45309" : "#334155" }}>
                  {unansweredCount + partialCount}
                </strong>
              </div>
              <div>
                <small>Marked for Review</small>
                <strong style={{ color: "#b45309" }}>{reviewCount}</strong>
              </div>
              <div>
                <small>Answer Pages</small>
                <strong>{pages.length}</strong>
              </div>
              <div>
                <small>Remaining Time</small>
                <strong>
                  {timerParts.hrs}:{timerParts.mins}:{timerParts.secs}
                </strong>
              </div>
            </div>

            {(unansweredCount + partialCount > 0 || reviewCount > 0) && (
              <div className="exam-window-banner warn" style={{ marginTop: 12 }}>
                <AlertTriangle size={16} />
                <span>
                  You still have {unansweredCount + partialCount} unanswered/partial question(s)
                  {reviewCount > 0 ? ` and ${reviewCount} marked for review` : ""}.
                </span>
              </div>
            )}

            <div className="submit-dialog-actions">
              <button
                type="button"
                className="button button-secondary"
                disabled={submitting}
                onClick={() => setConfirmSubmitOpen(false)}
              >
                Return to Examination
              </button>
              {unansweredCount + partialCount > 0 && (
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={submitting}
                  onClick={() => {
                    setConfirmSubmitOpen(false);
                    handleJumpNextUnanswered();
                  }}
                >
                  Review Unanswered Questions
                </button>
              )}
              <button
                type="button"
                className="button button-primary"
                disabled={submitting}
                onClick={() => executeSubmission({ auto: false })}
              >
                {submitting ? "Synchronizing & Submitting…" : "Submit Final Examination"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  PenLine,
  ShieldCheck,
  Tablet,
  UserCheck,
  Wifi,
} from "lucide-react";
import { examsApi } from "../../../api/exams.api";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";

export default function ExamInstructions({
  user = null,
  exam: propExam = null,
  attemptSummary = null,
  onStartExam,
  onResumeExam,
  onViewReceipt,
  onBack,
  loading = false,
  error = "",
}) {
  const [fallbackExams, setFallbackExams] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [fetching, setFetching] = useState(!propExam);
  const [acknowledged, setAcknowledged] = useState(false);
  const [eligibility, setEligibility] = useState(null);
  const [checkingElig, setCheckingElig] = useState(false);

  useEffect(() => {
    if (propExam) return;
    let alive = true;
    (async () => {
      try {
        const list = await examsApi.list();
        if (alive) {
          setFallbackExams(Array.isArray(list) ? list : []);
          if (list?.[0]?._id) setSelectedId(list[0]._id);
        }
      } catch {
      } finally {
        if (alive) setFetching(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [propExam]);

  const exam = propExam || fallbackExams.find((x) => x._id === selectedId) || null;

  useEffect(() => {
    if (!exam?._id) return;
    let alive = true;
    setAcknowledged(false);
    setCheckingElig(true);
    examsApi
      .eligibility(exam._id)
      .then((res) => {
        if (alive) setEligibility(res);
      })
      .catch((err) => {
        if (alive)
          setEligibility({
            eligible: false,
            assigned: false,
            reason: err.message || "Eligibility verification failed.",
          });
      })
      .finally(() => {
        if (alive) setCheckingElig(false);
      });
    return () => {
      alive = false;
    };
  }, [exam?._id]);

  if (fetching) return <LoadingState label="Loading examination details…" />;
  if (!exam) {
    return (
      <EmptyState
        title="No examination selected"
        description="Select a scheduled or available examination from your Examination Dashboard to review instructions."
      />
    );
  }

  const now = Date.now();
  const scheduledMs = exam.scheduledAt ? new Date(exam.scheduledAt).getTime() : 0;
  const endMs = scheduledMs + Number(exam.durationMinutes || 60) * 60000;
  const isBeforeWindow = scheduledMs && now < scheduledMs;
  const isAfterWindow = scheduledMs && now > endMs;

  const attStatus = eligibility?.attemptStatus || attemptSummary?.status;
  const isSubmitted = attStatus === "Submitted" || attStatus === "Evaluated";
  const isInProgress = attStatus === "In Progress";
  const serverEligible = eligibility
    ? Boolean(eligibility.eligible)
    : ["Scheduled", "Active"].includes(exam.status) && !isBeforeWindow && !isAfterWindow;

  const instructionsText = exam.paperInstructions || exam.instructions || "";
  const questionCount = eligibility?.questionCount ?? exam.questionCount ?? 0;

  return (
    <section className="exam-instructions-page">
      <div className="panel exam-brief-card">
        <div className="exam-brief-header">
          <div>
            <span className="eyebrow">OFFICIAL UNIVERSITY EXAMINATION BRIEFING</span>
            <h2>{exam.title}</h2>
            <p className="exam-brief-sub">
              {exam.subject}
              {exam.subjectCode ? ` (${exam.subjectCode})` : ""}
              {exam.examType ? ` · ${exam.examType}` : ""}
              {exam.department ? ` · ${exam.department}` : ""}
            </p>
          </div>
          {onBack && (
            <button type="button" className="secondary" onClick={onBack}>
              <ArrowLeft size={15} /> Back to Dashboard
            </button>
          )}
        </div>

        {/* Student & Verification Strip */}
        <div className="student-brief-strip">
          <div>
            <UserCheck size={16} />
            <span>
              <strong>Candidate:</strong> {user?.name || "Student"} ({user?.email || "—"})
            </span>
          </div>
          <div>
            <span>
              <strong>Student ID:</strong>{" "}
              <code>{user?._id ? String(user._id).slice(-8).toUpperCase() : "—"}</code>
            </span>
          </div>
          <div>
            <span>
              <strong>Department:</strong> {user?.department || "Assigned Cohort"}
            </span>
          </div>
          <div>
            <span className={`status ${eligibility?.assigned === false ? "gray-status" : "green-status"}`}>
              {checkingElig
                ? "Verifying assignment…"
                : eligibility?.assigned === false
                  ? "Not Assigned"
                  : "Assignment Verified"}
            </span>
          </div>
        </div>

        <div className="exam-meta-grid">
          <div className="exam-meta-box">
            <Calendar size={18} />
            <div>
              <small>Start Time</small>
              <b>{scheduledMs ? new Date(scheduledMs).toLocaleString() : "Not scheduled"}</b>
            </div>
          </div>
          <div className="exam-meta-box">
            <Clock size={18} />
            <div>
              <small>End Time & Duration</small>
              <b>
                {endMs
                  ? `${new Date(endMs).toLocaleTimeString()} · ${exam.durationMinutes || 60} min`
                  : `${exam.durationMinutes || 60} min`}
              </b>
            </div>
          </div>
          <div className="exam-meta-box">
            <FileText size={18} />
            <div>
              <small>Total Marks & Questions</small>
              <b>
                {exam.maxMarks ? `${exam.maxMarks} marks` : "As per paper"}
                {questionCount ? ` · ${questionCount} Qs` : ""}
              </b>
            </div>
          </div>
          <div className="exam-meta-box">
            <ShieldCheck size={18} />
            <div>
              <small>Current Status</small>
              <b>{attStatus || (isBeforeWindow ? "Scheduled" : isAfterWindow ? "Expired" : "Available")}</b>
            </div>
          </div>
        </div>

        <div className="exam-rules-split">
          <div className="exam-rules-box">
            <h3>
              <BookOpen size={17} /> Examination Rules & Instructions
            </h3>
            {instructionsText ? (
              <p className="instructions-body">{instructionsText}</p>
            ) : (
              <p className="instructions-body">
                Read every question carefully before writing in the digital answer booklet. Attempt compulsory
                questions as specified in each section. Do not refresh unnecessarily, and verify your
                question-to-page tags before submission.
              </p>
            )}
            <ul className="guidelines-list" style={{ marginTop: 12 }}>
              <li>
                <CheckCircle2 size={15} /> The examination timer is server-authoritative and cannot be paused
                or reset by refreshing.
              </li>
              <li>
                <CheckCircle2 size={15} /> Unanswered or unsubmitted booklets are finalized automatically when
                the server deadline expires.
              </li>
            </ul>
          </div>

          <div className="exam-rules-box">
            <h3>
              <Tablet size={17} /> Handwriting, Submission & Connectivity
            </h3>
            <ul className="guidelines-list">
              <li>
                <CheckCircle2 size={15} /> Write cleanly inside the ruled writing area using Apple Pencil,
                Samsung S Pen, or finger touch.
              </li>
              <li>
                <CheckCircle2 size={15} /> Tag every answer page with its corresponding question number and
                mark uncertain questions for review.
              </li>
              <li>
                <CheckCircle2 size={15} /> Every stroke autosaves automatically (1.5 s debounce) and is backed
                up locally in IndexedDB if Wi-Fi drops.
              </li>
              <li>
                <Wifi size={15} /> <strong>Connectivity Warning:</strong> Maintain stable campus Wi-Fi so
                changes synchronize before final submission.
              </li>
            </ul>
          </div>
        </div>

        {error && (
          <div className="error" role="alert" style={{ marginTop: 14 }}>
            <AlertCircle size={16} style={{ verticalAlign: "middle", marginRight: 6 }} />
            {error}
          </div>
        )}

        {eligibility && !eligibility.eligible && !isSubmitted && (
          <div className={`exam-window-banner ${isBeforeWindow ? "info" : "warn"}`}>
            <AlertCircle size={16} />
            <span>{eligibility.reason}</span>
          </div>
        )}

        {!isSubmitted && (
          <label className="ack-checkbox-row">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
            />
            <span>I have read and understood all examination instructions.</span>
          </label>
        )}

        <div className="exam-brief-actions">
          {isSubmitted ? (
            <button
              type="button"
              className="primary"
              onClick={() => onViewReceipt?.(attemptSummary || { _id: eligibility?.attemptId })}
            >
              <CheckCircle2 size={17} /> View Submission Receipt
            </button>
          ) : isInProgress ? (
            <button
              type="button"
              className="primary"
              disabled={loading || !acknowledged}
              onClick={() =>
                onResumeExam?.(
                  eligibility?.attemptId || attemptSummary?._id || attemptSummary?.attemptId,
                  exam
                )
              }
            >
              <PenLine size={17} /> {loading ? "Restoring booklet…" : "Resume Examination"}
            </button>
          ) : (
            <button
              type="button"
              className="primary"
              disabled={loading || checkingElig || !acknowledged || !serverEligible || !onStartExam}
              onClick={() => onStartExam?.(exam)}
            >
              <PenLine size={17} /> {loading ? "Starting attempt…" : "Start Examination"}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

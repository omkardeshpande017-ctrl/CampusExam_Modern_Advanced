import React from "react";
import { ArrowLeft, CheckCircle2, Eye, GraduationCap } from "lucide-react";
import AnswerSheetViewer from "../../handwriting/pages/AnswerSheetViewer";

/**
 * Displays the sealed examination submission receipt and optional read-only answer booklet viewer.
 */
export default function SubmissionReceipt({
  user,
  attempt,
  receipt,
  pages,
  questions,
  fallbackRevision,
  showSubmittedViewer,
  onToggleViewer,
  onReturnToDashboard,
}) {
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
          Your handwritten digital answer booklet is sealed, locked against further modifications, and queued
          for evaluation.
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
              {receipt.pageCount} page(s) · Rev #{receipt.sheetRevision || fallbackRevision}
            </b>
          </div>
        </div>

        <div className="receipt-actions" style={{ gap: 10, flexWrap: "wrap" }}>
          <button type="button" className="secondary" onClick={onToggleViewer}>
            <Eye size={16} />{" "}
            {showSubmittedViewer
              ? "Hide Read-Only Answer Booklet"
              : "View Submitted Answer Booklet (Read-Only)"}
          </button>
          <button type="button" className="primary" onClick={onReturnToDashboard}>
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

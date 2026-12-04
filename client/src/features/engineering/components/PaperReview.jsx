import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, Users } from "lucide-react";
import { examsApi, paperSubmissionsApi } from "../../../api/exams.api";
import {
  WorkflowHeading,
  WorkflowNotice,
  buttonStyle,
  fieldStyle,
  panelStyle,
} from "./EngineeringShared.jsx";

const REVIEW_ACTIONS = [
  ["Under Review", "#eef2ff", "#3730a3"],
  ["Changes Requested", "#fff7ed", "#c2410c"],
  ["Rejected", "#fff1f2", "#be123c"],
  ["Approved", "#dcfce7", "#166534"],
];

/**
 * Admin / HOD workflow to inspect submitted question papers, record review decisions,
 * and schedule approved papers with automatic student cohort allocation.
 */
export function PaperReview() {
  const [items, setItems] = useState([]);
  const [note, setNote] = useState({});
  const [schedule, setSchedule] = useState({});
  const [autoAssign, setAutoAssign] = useState({});
  const [eligiblePreview, setEligiblePreview] = useState({});
  const [scheduled, setScheduled] = useState({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await paperSubmissionsApi.list();
      setItems(Array.isArray(list) ? list : []);
    } catch (e) {
      setMessage(e.message || "Could not load submissions");
      setError(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function previewEligible(submission) {
    try {
      const res = await examsApi.eligibleStudentsPreview({
        department: submission.course?.department?.name || "",
        course: submission.course?.name || "",
        semester: submission.semester,
        section: submission.section,
      });
      setEligiblePreview((prev) => ({ ...prev, [submission._id]: res }));
    } catch (e) {
      setMessage(e.message || "Could not preview eligible students");
      setError(true);
    }
  }

  async function scheduleExam(submission) {
    try {
      if (!schedule[submission._id]) {
        setMessage("Choose an exam date and time first.");
        setError(true);
        return;
      }
      const res = await examsApi.fromApprovedPaper(submission._id, {
        scheduledAt: schedule[submission._id],
        autoAssignEligible: autoAssign[submission._id] !== false,
      });
      setMessage(
        `Scheduled exam "${res.title}" (${res.assignedStudents?.length || 0} student(s) allocated).`
      );
      setError(false);
      setScheduled((prev) => ({ ...prev, [submission._id]: true }));
      await load();
    } catch (e) {
      setMessage(e.message || "Could not schedule exam");
      setError(true);
    }
  }

  async function review(id, status) {
    try {
      await paperSubmissionsApi.review(id, { status, reviewNote: note[id] || "" });
      setMessage(`Paper marked ${status}.`);
      setError(false);
      await load();
    } catch (e) {
      setMessage(e.message || "Review action failed");
      setError(true);
    }
  }

  return (
    <div>
      <WorkflowHeading
        eyebrow="ADMIN / HOD · EXAMINATION CELL"
        title="Question paper approval"
        description="Review department-scoped teacher-submitted papers, request revisions with reasons, or approve and schedule examinations with student auto-allocation."
      />
      <WorkflowNotice message={message} error={error} />
      {items.length ? (
        items.map((x) => {
          const preview = eligiblePreview[x._id];
          return (
            <section key={x._id} style={{ ...panelStyle, marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <h3 style={{ margin: "0 0 5px" }}>{x.examTitle}</h3>
                  <p style={{ margin: 0, color: "#64748b", fontSize: 13 }}>
                    {x.subject?.code} · {x.subject?.name} · {x.course?.name || ""} · Sem {x.semester} /{" "}
                    {x.section} · {x.teacher?.name}
                  </p>
                </div>
                <b
                  style={{
                    color:
                      x.status === "Approved" ? "#047857" : x.status === "Rejected" ? "#be123c" : "#4338ca",
                  }}
                >
                  {x.status}
                </b>
              </div>

              <p style={{ fontSize: 13 }}>
                Type: {x.examType} · Duration: {x.durationMinutes} min · Maximum marks: {x.maxMarks}
              </p>

              {x.instructions && (
                <p>
                  <b>Instructions:</b> {x.instructions}
                </p>
              )}

              {x.paperText && (
                <details>
                  <summary style={{ cursor: "pointer", fontWeight: 700 }}>Preview question paper</summary>
                  <pre
                    style={{
                      whiteSpace: "pre-wrap",
                      background: "#f8fafc",
                      padding: 14,
                      borderRadius: 8,
                      fontFamily: "inherit",
                    }}
                  >
                    {x.paperText}
                  </pre>
                </details>
              )}

              {x.attachmentUrl && (
                <p>
                  <a href={x.attachmentUrl} target="_blank" rel="noreferrer">
                    Open attached paper
                  </a>
                </p>
              )}

              {x.status === "Approved" && !scheduled[x._id] && (
                <div
                  style={{
                    marginTop: 12,
                    padding: 12,
                    borderRadius: 10,
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                  }}
                >
                  <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                    <input
                      aria-label="Examination date and time"
                      type="datetime-local"
                      style={{ ...fieldStyle, maxWidth: 250, margin: 0 }}
                      value={schedule[x._id] || ""}
                      onChange={(e) => setSchedule({ ...schedule, [x._id]: e.target.value })}
                    />
                    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                      <input
                        type="checkbox"
                        checked={autoAssign[x._id] !== false}
                        onChange={(e) => setAutoAssign({ ...autoAssign, [x._id]: e.target.checked })}
                      />
                      Auto-allocate eligible cohort
                    </label>
                    <button
                      type="button"
                      onClick={() => previewEligible(x)}
                      style={{ ...buttonStyle, background: "#eef2ff", color: "#3730a3", padding: "8px 12px" }}
                    >
                      <Users size={14} /> Preview Eligible
                    </button>
                    <button
                      type="button"
                      onClick={() => scheduleExam(x)}
                      style={{ ...buttonStyle, background: "#2448d8", color: "white" }}
                    >
                      <CheckCircle2 size={15} /> Schedule Approved Paper
                    </button>
                  </div>
                  {preview && (
                    <div style={{ marginTop: 8, fontSize: 12, color: "#475569" }}>
                      Matched <b>{preview.count}</b> active student(s) in cohort
                      {preview.students?.length
                        ? `: ${preview.students
                            .slice(0, 5)
                            .map((s) => s.name)
                            .join(", ")}${preview.count > 5 ? "…" : ""}`
                        : ""}
                      .
                    </div>
                  )}
                </div>
              )}

              {scheduled[x._id] && (
                <p style={{ color: "#047857", fontSize: 13 }}>✓ Scheduled from this approved paper</p>
              )}

              <textarea
                style={{ ...fieldStyle, minHeight: 65, marginTop: 12 }}
                placeholder="Review notes (required when requesting changes or rejecting)"
                value={note[x._id] || ""}
                onChange={(e) => setNote({ ...note, [x._id]: e.target.value })}
              />

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {REVIEW_ACTIONS.map(([statusLabel, bg, color]) => (
                  <button
                    key={statusLabel}
                    onClick={() => review(x._id, statusLabel)}
                    style={{ ...buttonStyle, background: bg, color }}
                  >
                    {statusLabel}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={load}
                  style={{ ...buttonStyle, background: "#f8fafc", color: "#475569" }}
                >
                  <RefreshCw size={14} /> Refresh
                </button>
              </div>
            </section>
          );
        })
      ) : (
        <section style={panelStyle}>
          <p style={{ color: "#64748b" }}>No teacher papers have been submitted for your scope yet.</p>
        </section>
      )}
    </div>
  );
}

import React, { useCallback, useEffect, useState } from "react";
import { CloudUpload, Edit3, FilePlus2, FileText } from "lucide-react";
import { facultyAssignmentsApi, paperSubmissionsApi, questionBankApi } from "../../../api/exams.api";
import {
  WorkflowHeading,
  WorkflowNotice,
  buttonStyle,
  fieldStyle,
  panelStyle,
} from "./EngineeringShared.jsx";

const EXAM_TYPES = [
  "Internal Assessment",
  "Mid-Semester",
  "End-Semester",
  "Practical",
  "Supplementary",
  "Quiz",
];

const INITIAL_PAPER_FORM = {
  assignment: "",
  examTitle: "",
  examType: "Internal Assessment",
  durationMinutes: 60,
  maxMarks: 30,
  instructions: "",
  paperText: "",
  attachmentUrl: "",
  status: "Submitted",
};

function getSubmissionStatusColors(status) {
  if (status === "Approved") return { bg: "#dcfce7", color: "#166534" };
  if (status === "Changes Requested") return { bg: "#fff7ed", color: "#c2410c" };
  return { bg: "#eef2ff", color: "#3730a3" };
}

/**
 * Teacher workflow for preparing, assembling from the Question Bank, and submitting papers.
 */
export function PaperSubmission() {
  const [assignments, setAssignments] = useState([]);
  const [items, setItems] = useState([]);
  const [bankQuestions, setBankQuestions] = useState([]);
  const [pickedIds, setPickedIds] = useState([]);
  const [editingPaperId, setEditingPaperId] = useState("");
  const [form, setForm] = useState(INITIAL_PAPER_FORM);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    try {
      const [allocations, submissions, bank] = await Promise.all([
        facultyAssignmentsApi.list(),
        paperSubmissionsApi.list(),
        questionBankApi.list({ limit: 50 }).catch(() => ({ items: [] })),
      ]);
      const assignmentList = Array.isArray(allocations) ? allocations : [];
      setAssignments(assignmentList);
      setItems(Array.isArray(submissions) ? submissions : []);
      setBankQuestions(Array.isArray(bank) ? bank : bank?.items || []);
      setForm((f) => (!f.assignment && assignmentList[0] ? { ...f, assignment: assignmentList[0]._id } : f));
    } catch (e) {
      setMessage(e.message || "Could not load your assigned subjects.");
      setError(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const activeAssignment = assignments.find((x) => x._id === form.assignment);

  async function importFromQuestionBank() {
    if (!pickedIds.length) return;
    try {
      const built = await questionBankApi.buildPaper({
        title: form.examTitle || "Examination Question Paper",
        questionIds: pickedIds,
      });
      setForm((f) => ({
        ...f,
        maxMarks: built.totalMarks || f.maxMarks,
        paperText: built.compiledPaperText || f.paperText,
      }));
      setMessage(
        `Inserted ${built.questionCount} question(s) from Question Bank (${built.totalMarks} marks).`
      );
      setError(false);
    } catch (err) {
      setMessage(err.message || "Could not compile selected questions.");
      setError(true);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    try {
      if (editingPaperId) {
        await paperSubmissionsApi.update(editingPaperId, {
          examTitle: form.examTitle,
          examType: form.examType,
          durationMinutes: Number(form.durationMinutes),
          maxMarks: Number(form.maxMarks),
          instructions: form.instructions,
          paperText: form.paperText,
          attachmentUrl: form.attachmentUrl,
          status: "Submitted",
        });
        setMessage("Revised question paper resubmitted for review.");
      } else {
        if (!activeAssignment) return;
        await paperSubmissionsApi.create({
          subject: activeAssignment.subject?._id || activeAssignment.subject,
          course: activeAssignment.course?._id || activeAssignment.course,
          semester: activeAssignment.semester,
          section: activeAssignment.section,
          examTitle: form.examTitle,
          examType: form.examType,
          durationMinutes: Number(form.durationMinutes),
          maxMarks: Number(form.maxMarks),
          instructions: form.instructions,
          paperText: form.paperText,
          attachmentUrl: form.attachmentUrl,
          status: form.status,
        });
        setMessage("Question paper sent to the examination cell for review.");
      }
      setError(false);
      setEditingPaperId("");
      setForm((f) => ({ ...f, examTitle: "", paperText: "", instructions: "", attachmentUrl: "" }));
      await load();
    } catch (e) {
      setMessage(e.message || "Paper submission failed");
      setError(true);
    }
  }

  return (
    <div>
      <WorkflowHeading
        eyebrow="TEACHER · PAPER SETTING"
        title="Prepare & submit question paper"
        description="Create the exam paper for your allotted subject (from Question Bank or custom text) and send it to Admin/HOD for approval."
      />
      <WorkflowNotice message={message} error={error} />
      <div style={{ display: "grid", gridTemplateColumns: "minmax(280px,1fr) minmax(300px,1.1fr)", gap: 18 }}>
        <section style={panelStyle}>
          <h3 style={{ marginTop: 0 }}>{editingPaperId ? "Revise & resubmit paper" : "Paper details"}</h3>
          <form onSubmit={handleSubmit}>
            {!editingPaperId && (
              <>
                <label>Assigned subject</label>
                <select
                  required
                  style={fieldStyle}
                  value={form.assignment}
                  onChange={(e) => setForm({ ...form, assignment: e.target.value })}
                >
                  <option value="">Choose an allotted subject</option>
                  {assignments.map((x) => (
                    <option key={x._id} value={x._id}>
                      {x.subject?.code} · {x.subject?.name} — Sem {x.semester} / {x.section}
                    </option>
                  ))}
                </select>
              </>
            )}
            <label>Examination title</label>
            <input
              required
              style={fieldStyle}
              placeholder="e.g. 5th Semester IA-2"
              value={form.examTitle}
              onChange={(e) => setForm({ ...form, examTitle: e.target.value })}
            />
            <label>Exam type</label>
            <select
              style={fieldStyle}
              value={form.examType}
              onChange={(e) => setForm({ ...form, examType: e.target.value })}
            >
              {EXAM_TYPES.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label>Duration (minutes)</label>
                <input
                  type="number"
                  min="1"
                  max="600"
                  required
                  style={fieldStyle}
                  value={form.durationMinutes}
                  onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })}
                />
              </div>
              <div>
                <label>Maximum marks</label>
                <input
                  type="number"
                  min="1"
                  max="1000"
                  required
                  style={fieldStyle}
                  value={form.maxMarks}
                  onChange={(e) => setForm({ ...form, maxMarks: e.target.value })}
                />
              </div>
            </div>
            <label>Instructions for students</label>
            <textarea
              style={{ ...fieldStyle, minHeight: 80 }}
              value={form.instructions}
              onChange={(e) => setForm({ ...form, instructions: e.target.value })}
              placeholder="Answer all questions; use diagrams where required…"
            />
            <label>Paper document URL (optional)</label>
            <input
              type="url"
              style={fieldStyle}
              value={form.attachmentUrl}
              onChange={(e) => setForm({ ...form, attachmentUrl: e.target.value })}
              placeholder="https://secure-storage/your-paper.pdf"
            />
            <div style={{ display: "flex", gap: 8 }}>
              <button style={{ ...buttonStyle, background: "#2448d8", color: "white" }}>
                <CloudUpload size={16} />
                {editingPaperId ? "Resubmit Revised Paper" : "Send to examination cell"}
              </button>
              {editingPaperId && (
                <button
                  type="button"
                  style={{ ...buttonStyle, background: "#f1f5f9", color: "#334155" }}
                  onClick={() => setEditingPaperId("")}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>

        <section style={panelStyle}>
          <h3 style={{ marginTop: 0 }}>Question paper editor</h3>
          <p style={{ fontSize: 13, color: "#64748b", marginTop: -4 }}>
            Assemble questions from the institutional Question Bank or write structured text below.
          </p>
          {bankQuestions.length > 0 && (
            <details style={{ marginBottom: 12, border: "1px solid #e2e8f0", borderRadius: 10, padding: 10 }}>
              <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 13 }}>
                <FilePlus2 size={14} style={{ verticalAlign: "middle", marginRight: 6 }} />
                Pick questions from Question Bank ({pickedIds.length} selected)
              </summary>
              <div style={{ maxHeight: 160, overflowY: "auto", marginTop: 8 }}>
                {bankQuestions.map((q) => (
                  <label key={q._id} style={{ display: "flex", gap: 8, padding: "4px 0", fontSize: 12 }}>
                    <input
                      type="checkbox"
                      checked={pickedIds.includes(q._id)}
                      onChange={(e) =>
                        setPickedIds((prev) =>
                          e.target.checked ? [...prev, q._id] : prev.filter((id) => id !== q._id)
                        )
                      }
                    />
                    <span>
                      <b>{q.marks ?? q.maxMarks}m</b> · {q.prompt}
                    </span>
                  </label>
                ))}
              </div>
              <button
                type="button"
                onClick={importFromQuestionBank}
                style={{
                  ...buttonStyle,
                  marginTop: 8,
                  background: "#eef2ff",
                  color: "#3730a3",
                  padding: "7px 12px",
                  fontSize: 12,
                }}
              >
                Insert Selected Questions
              </button>
            </details>
          )}
          <label>Question paper content</label>
          <textarea
            style={{
              ...fieldStyle,
              minHeight: 280,
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
              lineHeight: 1.65,
            }}
            value={form.paperText}
            onChange={(e) => setForm({ ...form, paperText: e.target.value })}
            placeholder={
              "ENGINEERING EXAMINATION\nSubject: [Subject]\n\nPART A — Short answers (5 x 2 = 10 marks)\n1. ..."
            }
          />
        </section>
      </div>

      <section style={{ ...panelStyle, marginTop: 18 }}>
        <h3 style={{ marginTop: 0 }}>Submission tracker</h3>
        {items.length ? (
          items.map((x) => {
            const colors = getSubmissionStatusColors(x.status);
            return (
              <div
                key={x._id}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: 12,
                  padding: "13px 0",
                  borderBottom: "1px solid #eef0f5",
                }}
              >
                <FileText color="#4758c7" />
                <div style={{ flex: 1, minWidth: 170 }}>
                  <b>{x.examTitle}</b>
                  <div style={{ fontSize: 12, color: "#64748b" }}>
                    {x.subject?.code} · {x.examType} · {x.maxMarks} marks ·{" "}
                    {new Date(x.updatedAt).toLocaleString()}
                  </div>
                </div>
                <span
                  style={{
                    padding: "5px 10px",
                    borderRadius: 20,
                    fontSize: 12,
                    fontWeight: 700,
                    background: colors.bg,
                    color: colors.color,
                  }}
                >
                  {x.status}
                </span>
                {["Changes Requested", "Submitted", "Under Review"].includes(x.status) && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPaperId(x._id);
                      setForm((f) => ({
                        ...f,
                        examTitle: x.examTitle,
                        examType: x.examType,
                        durationMinutes: x.durationMinutes,
                        maxMarks: x.maxMarks,
                        instructions: x.instructions || "",
                        paperText: x.paperText || "",
                        attachmentUrl: x.attachmentUrl || "",
                      }));
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    style={{
                      ...buttonStyle,
                      background: "#f1f5f9",
                      color: "#334155",
                      padding: "6px 10px",
                      fontSize: 12,
                    }}
                  >
                    <Edit3 size={13} /> Revise
                  </button>
                )}
                {x.reviewNote && (
                  <small style={{ width: "100%", color: "#64748b" }}>Reviewer: {x.reviewNote}</small>
                )}
              </div>
            );
          })
        ) : (
          <p style={{ color: "#64748b" }}>Your submitted papers and approval status will appear here.</p>
        )}
      </section>
    </div>
  );
}
